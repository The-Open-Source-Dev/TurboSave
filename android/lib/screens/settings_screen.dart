import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../data/legal_content.dart';
import '../services/github_updates.dart';
import '../services/media_policy.dart';
import '../providers/download_provider.dart';
import '../theme/app_theme.dart';
import 'legal_screen.dart';
import 'onboarding_screen.dart';
import 'supported_sites_screen.dart';
import 'video_clipper_screen.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  @override
  void initState() {
    super.initState();
    context.read<DownloadProvider>().loadDownloadFolder();
  }

  Future<void> _downloadFolder(
    BuildContext context,
    DownloadProvider provider,
  ) async {
    final change = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Download location'),
        content: Text(
          'Current folder: ${provider.storagePath}\n\nChanges apply to new downloads.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          if (provider.storagePath != 'Downloads/TurboSave')
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Use default'),
            ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Change folder'),
          ),
        ],
      ),
    );
    if (change == null || !context.mounted) return;
    try {
      await provider.changeDownloadFolder(reset: !change);
    } catch (_) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Could not change the folder. Choose a writable folder in Android Files.',
          ),
        ),
      );
    }
  }

  Future<void> _editName(
    BuildContext context,
    DownloadProvider provider,
  ) async {
    var name = provider.displayName;
    var saving = false;
    String? error;
    await showDialog<void>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, update) => AlertDialog(
          title: const Text('Edit name'),
          scrollable: true,
          content: TextFormField(
            initialValue: name,
            enabled: !saving,
            maxLength: 40,
            textCapitalization: TextCapitalization.words,
            decoration: InputDecoration(
              labelText: 'Name or nickname',
              helperText: 'Leave blank to remove your name.',
              errorText: error,
            ),
            onChanged: (value) => name = value,
          ),
          actions: [
            TextButton(
              onPressed: saving ? null : () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: saving
                  ? null
                  : () async {
                      update(() {
                        saving = true;
                        error = null;
                      });
                      try {
                        await provider.setDisplayName(name);
                        if (context.mounted) Navigator.pop(context);
                      } catch (_) {
                        if (!context.mounted) return;
                        update(() {
                          saving = false;
                          error = 'Could not save your name. Try again.';
                        });
                      }
                    },
              child: Text(saving ? 'Saving…' : 'Save'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _checkUpdates(BuildContext context) async {
    Future<({String installed, String edition, String? available})?>? check;
    final version = await showDialog<String>(
      context: context,
      builder: (context) => FutureBuilder(
        future: check ??= GitHubUpdates.check(),
        builder: (context, snapshot) {
          final checking = snapshot.connectionState != ConnectionState.done;
          final update = snapshot.data;
          final available = update?.available;
          final String message;
          if (snapshot.hasError) {
            message =
                'Could not check GitHub. Check your connection and try again.';
          } else if (update == null) {
            message =
                'Update downloads are available in the GitHub release edition.';
          } else if (available == null) {
            message =
                'You have the latest ${update.edition} release (version ${update.installed}).';
          } else {
            message =
                'Download the ${update.edition} APK from GitHub, then open it and confirm the update in Android.';
          }
          return AlertDialog(
            title: Text(
              available == null
                  ? 'Check for updates'
                  : 'TurboSave $available is available',
            ),
            content: checking
                ? const LinearProgressIndicator(
                    semanticsLabel: 'Checking GitHub for updates',
                  )
                : Text(message),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Close'),
              ),
              if (available != null)
                FilledButton(
                  onPressed: () => Navigator.pop(context, available),
                  child: const Text('Download APK'),
                ),
            ],
          );
        },
      ),
    );
    if (version == null || !context.mounted) return;
    try {
      await GitHubUpdates.openDownload(version);
    } catch (_) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Could not open the GitHub download in your browser.'),
        ),
      );
    }
  }

  void _legal(BuildContext context, bool privacy) => Navigator.push(
    context,
    MaterialPageRoute<void>(builder: (_) => LegalScreen(privacy: privacy)),
  );

  Future<void> _clear(BuildContext context, DownloadProvider provider) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Clear private records?'),
        content: const Text(
          'Remove recent links, playlists, and library records from TurboSave. '
          'Your saved files and Android download records will remain. Active transfers continue.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Keep records'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Clear records'),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    var message = 'Local history cleared. Saved files were kept.';
    try {
      await provider.clearPrivateRecords();
    } catch (_) {
      message =
          'Could not clear local records. Check device storage and try again.';
    }
    if (context.mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<DownloadProvider>();
    return ColoredBox(
      color: AppTheme.canvas(context),
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 28),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 760),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Settings',
                    style: Theme.of(context).textTheme.headlineMedium,
                  ),
                  const SizedBox(height: 5),
                  Text(
                    '${MediaPolicy.variantLabel} edition · Local downloads',
                    style: Theme.of(context).textTheme.bodyMedium,
                  ),
                  const SizedBox(height: 30),
                  const _Label('PROFILE'),
                  _Panel(
                    children: [
                      _ActionRow(
                        icon: Icons.person_outline_rounded,
                        title: 'Edit name',
                        onTap: () => _editName(context, provider),
                      ),
                    ],
                  ),
                  const SizedBox(height: 24),
                  const _Label('APPEARANCE'),
                  _Panel(
                    children: [
                      _ThemePicker(
                        mode: provider.themeMode,
                        onChanged: provider.setThemeMode,
                      ),
                    ],
                  ),
                  const SizedBox(height: 24),
                  const _Label('DOWNLOADS'),
                  Padding(
                    padding: const EdgeInsets.only(bottom: 14),
                    child: Text(
                      'Battery-friendly by default: Android handles transfers, progress checks stop in the background, and the library keeps up to 100 local records.',
                      style: TextStyle(
                        fontSize: 12,
                        color: AppTheme.textMut(context),
                      ),
                    ),
                  ),
                  _Panel(
                    children: [
                      _SwitchRow(
                        icon: Icons.wifi_rounded,
                        title: 'Wi-Fi only',
                        subtitle: 'Applies to new Android downloads',
                        value: provider.wifiOnly,
                        onChanged: provider.toggleWifiOnly,
                      ),
                      const _Divider(),
                      if (!kIsWeb &&
                          defaultTargetPlatform == TargetPlatform.android) ...[
                        InkWell(
                          onTap: () => _downloadFolder(context, provider),
                          child: _InfoRow(
                            icon: Icons.folder_outlined,
                            title: 'Download location',
                            value: provider.storagePath,
                          ),
                        ),
                        const _Divider(),
                        _ActionRow(
                          icon: Icons.content_cut_rounded,
                          title: 'Video Clipper',
                          onTap: () => Navigator.push(
                            context,
                            MaterialPageRoute<void>(
                              builder: (_) => const VideoClipperScreen(),
                            ),
                          ),
                        ),
                      ] else
                        _InfoRow(
                          icon: Icons.folder_outlined,
                          title: 'Download location',
                          value: provider.storagePath,
                        ),
                      const _Divider(),
                      _ActionRow(
                        icon: Icons.article_outlined,
                        title: 'Open-source licenses',
                        onTap: () => showLicensePage(
                          context: context,
                          applicationName: 'TurboSave',
                          applicationVersion: LegalContent.version,
                        ),
                      ),
                      const _Divider(),
                      const _InfoRow(
                        icon: Icons.high_quality_outlined,
                        title: 'File quality',
                        value: 'Original, unchanged',
                      ),
                    ],
                  ),
                  const SizedBox(height: 24),
                  const _Label('PRIVACY'),
                  _Panel(
                    children: [
                      _SwitchRow(
                        icon: Icons.history_rounded,
                        title: 'Remember recent links',
                        subtitle: 'Store up to 5 links locally; links with query parameters are excluded',
                        value: provider.rememberHistory,
                        onChanged: provider.toggleHistory,
                      ),
                      const _Divider(),
                      _SwitchRow(
                        icon: Icons.language_rounded,
                        title: 'Website favicons',
                        subtitle: 'Google receives directory domains and your IP to retrieve icons',
                        value: provider.websiteIcons,
                        onChanged: provider.toggleWebsiteIcons,
                      ),
                      const _Divider(),
                      _ActionRow(
                        icon: Icons.cleaning_services_outlined,
                        title: 'Clear history and library records',
                        onTap: () => _clear(context, provider),
                      ),
                      const _Divider(),
                      _ActionRow(
                        icon: Icons.privacy_tip_outlined,
                        title: 'Privacy policy',
                        onTap: () => _legal(context, true),
                      ),
                      const _Divider(),
                      _ActionRow(
                        icon: Icons.description_outlined,
                        title: 'Terms of use',
                        onTap: () => _legal(context, false),
                      ),
                    ],
                  ),
                  const SizedBox(height: 24),
                  const _Label('ABOUT'),
                  _Panel(
                    children: [
                      _ActionRow(
                        icon: Icons.menu_book_outlined,
                        title: 'User guide',
                        onTap: () => Navigator.push(
                          context,
                          MaterialPageRoute<void>(
                            builder: (_) =>
                                const OnboardingScreen(isReplay: true),
                          ),
                        ),
                      ),
                      const _Divider(),
                      _ActionRow(
                        icon: Icons.apps_rounded,
                        title: 'Explore sources',
                        onTap: () => Navigator.push(
                          context,
                          MaterialPageRoute<void>(
                            builder: (_) => const SupportedSitesScreen(),
                          ),
                        ),
                      ),
                      const _Divider(),
                      const _InfoRow(
                        icon: Icons.info_outline_rounded,
                        title: 'Version',
                        value: LegalContent.version,
                      ),
                      if (!kIsWeb &&
                          defaultTargetPlatform == TargetPlatform.android) ...[
                        const _Divider(),
                        _ActionRow(
                          icon: Icons.system_update_outlined,
                          title: 'Check for updates',
                          onTap: () => _checkUpdates(context),
                        ),
                      ],
                      if (LegalContent.supportEmail.isNotEmpty) ...[
                        const _Divider(),
                        const _InfoRow(
                          icon: Icons.mail_outline,
                          title: 'Support and copyright contact',
                          value: LegalContent.supportEmail,
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 22),
                  Text(
                    'Save only media you own or have permission to download. A public link does not establish copyright permission. '
                    'TurboSave is independent of the listed source organisations.',
                    style: TextStyle(
                      color: AppTheme.textSec(context),
                      fontSize: 12,
                      height: 1.5,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Label extends StatelessWidget {
  final String text;
  const _Label(this.text);
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(left: 4, bottom: 9),
    child: Text(
      text,
      style: TextStyle(
        color: AppTheme.textMut(context),
        fontSize: 10,
        fontWeight: FontWeight.w800,
        letterSpacing: 1.3,
      ),
    ),
  );
}

class _Panel extends StatelessWidget {
  final List<Widget> children;
  const _Panel({required this.children});
  @override
  Widget build(BuildContext context) => Container(
    decoration: BoxDecoration(
      color: AppTheme.surface(context),
      borderRadius: BorderRadius.circular(18),
      border: Border.all(color: AppTheme.border(context)),
    ),
    child: Column(children: children),
  );
}

class _Divider extends StatelessWidget {
  const _Divider();
  @override
  Widget build(BuildContext context) =>
      Divider(height: 1, indent: 58, color: AppTheme.border(context));
}

class _ThemePicker extends StatelessWidget {
  final ThemeMode mode;
  final ValueChanged<ThemeMode> onChanged;
  const _ThemePicker({required this.mode, required this.onChanged});
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(10),
    child: Row(
      children: ThemeMode.values
          .map(
            (item) => Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 3),
                child: Semantics(
                  selected: mode == item,
                  child: TextButton(
                    onPressed: () => onChanged(item),
                    style: TextButton.styleFrom(
                      minimumSize: const Size(0, 48),
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      backgroundColor: mode == item
                          ? Theme.of(context).colorScheme.primaryContainer
                          : Colors.transparent,
                      foregroundColor: mode == item
                          ? Theme.of(context).colorScheme.onPrimaryContainer
                          : AppTheme.textSec(context),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                    child: Text(
                      item.name[0].toUpperCase() + item.name.substring(1),
                      textAlign: TextAlign.center,
                    ),
                  ),
                ),
              ),
            ),
          )
          .toList(),
    ),
  );
}

class _SwitchRow extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final bool value;
  final ValueChanged<bool> onChanged;
  const _SwitchRow({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.value,
    required this.onChanged,
  });
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(16, 11, 10, 11),
    child: Row(
      children: [
        Icon(icon, size: 21, color: AppTheme.textSec(context)),
        const SizedBox(width: 16),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: TextStyle(
                  color: AppTheme.text(context),
                  fontWeight: FontWeight.w700,
                ),
              ),
              Text(
                subtitle,
                style: TextStyle(
                  color: AppTheme.textMut(context),
                  fontSize: 11,
                ),
              ),
            ],
          ),
        ),
        Switch(
          value: value,
          onChanged: onChanged,
          activeTrackColor: AppTheme.text(context),
          activeThumbColor: AppTheme.canvas(context),
        ),
      ],
    ),
  );
}

class _InfoRow extends StatelessWidget {
  final IconData icon;
  final String title;
  final String value;
  const _InfoRow({
    required this.icon,
    required this.title,
    required this.value,
  });
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(16),
    child: Row(
      children: [
        Icon(icon, size: 21, color: AppTheme.textSec(context)),
        const SizedBox(width: 16),
        Expanded(
          child: Text(
            title,
            style: TextStyle(
              color: AppTheme.text(context),
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
        Flexible(
          child: Text(
            value,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.right,
            style: TextStyle(color: AppTheme.textMut(context), fontSize: 12),
          ),
        ),
      ],
    ),
  );
}

class _ActionRow extends StatelessWidget {
  final IconData icon;
  final String title;
  final VoidCallback onTap;
  const _ActionRow({
    required this.icon,
    required this.title,
    required this.onTap,
  });
  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(18),
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Row(
        children: [
          Icon(icon, size: 21, color: AppTheme.textSec(context)),
          const SizedBox(width: 16),
          Expanded(
            child: Text(
              title,
              style: TextStyle(
                color: AppTheme.text(context),
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
          Icon(Icons.chevron_right_rounded, color: AppTheme.textMut(context)),
        ],
      ),
    ),
  );
}
