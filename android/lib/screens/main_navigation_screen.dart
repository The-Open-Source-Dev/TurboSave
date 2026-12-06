import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../providers/download_provider.dart';
import '../services/media_policy.dart';
import '../services/shared_link_service.dart';
import '../theme/app_theme.dart';
import '../widgets/turbosave_logo.dart';
import 'downloader_screen.dart';
import 'downloads_screen.dart';
import 'library_screen.dart';
import 'settings_screen.dart';

class MainNavigationScreen extends StatefulWidget {
  const MainNavigationScreen({super.key});
  @override
  State<MainNavigationScreen> createState() => _MainNavigationScreenState();
}

class _MainNavigationScreenState extends State<MainNavigationScreen>
    with WidgetsBindingObserver {
  int _index = 0;
  int _shareRevision = 0;
  int _handledShareRevision = 0;
  String? _sharedSource;
  String _draftLink = '';
  late final SharedLinkService _inbox;
  static const _labels = ['Home', 'Downloads', 'Library', 'Settings'];
  static const _icons = [
    Icons.space_dashboard_outlined,
    Icons.download_for_offline_outlined,
    Icons.collections_outlined,
    Icons.settings_outlined,
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _inbox = SharedLinkService(onLink: _receive, onError: _shareError);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(_inbox.start());
    });
  }

  void _shareError(String text) {
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        content: Text(text, maxLines: 2, overflow: TextOverflow.ellipsis),
      ),
    );
  }

  Future<void> _receive(String link) async {
    if (!mounted) return;
    Navigator.of(context).popUntil((route) => route.isFirst);
    setState(() {
      _index = 0;
      _sharedSource = link;
      _draftLink = link;
    });
    final provider = context.read<DownloadProvider>();
    await provider.fetchVideoMetadata(link);
    if (!mounted || provider.currentVideo == null) return;
    setState(() {
      _index = 0;
      _shareRevision++;
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(_inbox.resume());
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _inbox.dispose();
    super.dispose();
  }

  void _select(int index) {
    if (_index != index) setState(() => _index = index);
  }

  @override
  Widget build(BuildContext context) {
    final active = context.select<DownloadProvider, int>(
      (provider) => provider.activeCount,
    );
    final wide = MediaQuery.sizeOf(context).width >= 980;
    // Hidden tabs are unmounted, so their lists cannot rebuild on progress updates.
    final Widget page = switch (_index) {
      0 => DownloaderScreen(
        onNavigateToDownloads: () => _select(1),
        draftLink: _draftLink,
        onDraftChanged: (value) => _draftLink = value,
        sharedLink: _sharedSource,
        shareRevision: _shareRevision > _handledShareRevision
            ? _shareRevision
            : 0,
        onShareHandled: () {
          _handledShareRevision = _shareRevision;
        },
      ),
      1 => DownloadsScreen(onNavigateToHome: () => _select(0)),
      2 => LibraryScreen(onNavigateToHome: () => _select(0)),
      _ => const SettingsScreen(),
    };
    return Scaffold(
      backgroundColor: AppTheme.canvas(context),
      body: Row(
        children: [
          if (wide)
            SafeArea(
              child: NavigationRail(
                extended: true,
                backgroundColor: AppTheme.surface(context),
                selectedIndex: _index,
                onDestinationSelected: _select,
                leading: Padding(
                  padding: const EdgeInsets.fromLTRB(18, 18, 18, 30),
                  child: Column(
                    children: [
                      const TurboSaveLogo(size: 42),
                      const SizedBox(height: 12),
                      Text(
                        MediaPolicy.restricted ? 'TurboSave' : 'TurboSave Open',
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ],
                  ),
                ),
                destinations: List.generate(
                  4,
                  (i) => NavigationRailDestination(
                    icon: TurboSaveTabBar.icon(i, active),
                    label: Text(_labels[i]),
                  ),
                ),
              ),
            ),
          Expanded(
            child: KeyedSubtree(key: ValueKey(_index), child: page),
          ),
        ],
      ),
      bottomNavigationBar: wide
          ? null
          : TurboSaveTabBar(
              selectedIndex: _index,
              onSelected: _select,
              active: active,
            ),
    );
  }
}

class TurboSaveTabBar extends StatelessWidget {
  const TurboSaveTabBar({
    super.key,
    required this.selectedIndex,
    required this.onSelected,
    this.active = 0,
  });

  final int selectedIndex;
  final ValueChanged<int> onSelected;
  final int active;

  static Widget icon(int index, int active) {
    final glyph = Icon(_MainNavigationScreenState._icons[index], size: 23);
    if (index != 1 || active == 0) return glyph;
    return Badge(label: Text(active > 99 ? '99+' : '$active'), child: glyph);
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final radius = BorderRadius.circular(24);
    return SafeArea(
      top: false,
      minimum: const EdgeInsets.fromLTRB(12, 4, 12, 8),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: Color.alphaBlend(
            AppTheme.surface(context).withValues(alpha: .84),
            colors.primaryContainer,
          ),
          borderRadius: radius,
          border: Border.all(color: AppTheme.border(context)),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(
                alpha: AppTheme.isDark(context) ? .22 : .08,
              ),
              blurRadius: 18,
              offset: const Offset(0, 5),
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: radius,
          child: NavigationBarTheme(
            data: NavigationBarThemeData(
              iconTheme: WidgetStateProperty.resolveWith(
                (states) => IconThemeData(
                  color: states.contains(WidgetState.selected)
                      ? colors.onPrimaryContainer
                      : AppTheme.textSec(context),
                ),
              ),
              labelTextStyle: WidgetStateProperty.resolveWith(
                (states) => TextStyle(
                  fontSize: 12,
                  fontWeight: states.contains(WidgetState.selected)
                      ? FontWeight.w800
                      : FontWeight.w600,
                  color: states.contains(WidgetState.selected)
                      ? AppTheme.text(context)
                      : AppTheme.textSec(context),
                ),
              ),
            ),
            child: NavigationBar(
              backgroundColor: Colors.transparent,
              surfaceTintColor: Colors.transparent,
              indicatorColor: colors.primaryContainer,
              height: 70,
              elevation: 0,
              animationDuration: MediaQuery.disableAnimationsOf(context)
                  ? Duration.zero
                  : const Duration(milliseconds: 150),
              selectedIndex: selectedIndex,
              onDestinationSelected: onSelected,
              destinations: List.generate(
                4,
                (index) => NavigationDestination(
                  icon: icon(index, active),
                  label: _MainNavigationScreenState._labels[index],
                  tooltip: index == 1 && active > 0
                      ? 'Downloads, $active active'
                      : null,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
