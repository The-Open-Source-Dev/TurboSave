import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/guide_targets.dart';
import '../providers/download_provider.dart';
import '../theme/app_theme.dart';
import '../widgets/turbosave_logo.dart';
import '../widgets/welcome_photo.dart';
import 'downloader_screen.dart';
import 'legal_screen.dart';
import 'main_navigation_screen.dart';

class OnboardingScreen extends StatefulWidget {
  static const preferenceKey = 'onboarding_complete_v2';
  final bool isReplay;

  const OnboardingScreen({super.key, this.isReplay = false});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen>
    with WidgetsBindingObserver {
  final _targets = GuideTargets();
  final _guideArea = GlobalKey();
  final _name = TextEditingController();
  ThemeMode? _appearance;
  bool _showWelcome = false;
  late bool _showGuide = widget.isReplay;
  int _step = 0;
  bool _finishing = false;
  Rect? _highlightedTarget;

  static const _steps = [
    _GuideStep(
      'Paste a link',
      'Tap Paste to use a copied link, or choose TurboSave from another app’s Share menu.',
    ),
    _GuideStep(
      'Get details',
      'Tap the arrow to fetch the title, thumbnail and available files. Then choose Video or Audio, select a quality, and tap Start download.',
      showDownloadChoices: true,
    ),
    _GuideStep(
      'Use the bottom bar',
      'Home starts downloads. Downloads shows progress. Library opens saved files. Settings lets you change appearance and replay this guide.',
    ),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (_showGuide) _refreshTarget();
  }

  @override
  void didChangeMetrics() {
    if (_showGuide) _refreshTarget();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _name.dispose();
    super.dispose();
  }

  GlobalKey get _target => switch (_step) {
    0 => _targets.linkField,
    1 => _targets.fetchButton,
    _ => _targets.navigation,
  };

  void _refreshTarget() {
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      final step = _step;
      final targetContext = _target.currentContext;
      if (targetContext == null) return;
      if (step < 2) {
        await Scrollable.ensureVisible(targetContext, alignment: .15);
      }
      if (!mounted || _step != step || !targetContext.mounted) return;
      final renderObject = targetContext.findRenderObject();
      final area = _guideArea.currentContext?.findRenderObject();
      if (renderObject is! RenderBox || !renderObject.hasSize) return;
      if (area is! RenderBox || !area.hasSize) return;
      final rect =
          (renderObject.localToGlobal(Offset.zero, ancestor: area) &
                  renderObject.size)
              .intersect(Offset.zero & area.size);
      final visibleTarget = rect.isEmpty ? null : rect;
      if (_highlightedTarget != visibleTarget) {
        setState(() => _highlightedTarget = visibleTarget);
      }
    });
  }

  void _next() {
    if (_step == _steps.length - 1) {
      _finish();
      return;
    }
    setState(() {
      _step++;
      _highlightedTarget = null;
    });
    _refreshTarget();
  }

  Future<void> _finish() async {
    if (_finishing) return;
    if (widget.isReplay) {
      Navigator.of(context).maybePop();
      return;
    }
    setState(() => _finishing = true);
    try {
      if (_showWelcome && _name.text.trim().isNotEmpty) {
        await context.read<DownloadProvider>().setDisplayName(_name.text);
      }
      final preferences = await SharedPreferences.getInstance();
      if (!await preferences.setBool(OnboardingScreen.preferenceKey, true)) {
        throw StateError('Could not save onboarding preference');
      }
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(builder: (_) => const MainNavigationScreen()),
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _finishing = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Could not save your preference. Please try again.'),
        ),
      );
    }
  }

  void _legal(bool privacy) => Navigator.of(context).push(
    MaterialPageRoute<void>(builder: (_) => LegalScreen(privacy: privacy)),
  );

  @override
  Widget build(BuildContext context) {
    if (!_showGuide) return _setup(context);
    return Stack(
      key: _guideArea,
      children: [
        AbsorbPointer(
          child: ExcludeFocus(
            child: ExcludeSemantics(child: _GuideBackground(targets: _targets)),
          ),
        ),
        Positioned.fill(
          child: _GuideOverlay(
            target: _highlightedTarget,
            step: _step,
            total: _steps.length,
            data: _steps[_step],
            finishing: _finishing,
            replay: widget.isReplay,
            onSkip: _finish,
            onNext: _next,
            onPrivacy: () => _legal(true),
            onTerms: () => _legal(false),
          ),
        ),
      ],
    );
  }

  Widget _setup(BuildContext context) {
    final name = _name.text.trim();
    final theme = Theme.of(context);
    return Scaffold(
      backgroundColor: AppTheme.canvas(context),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      const Expanded(child: TurboSaveLogo(showText: true)),
                      TextButton(
                        onPressed: _finishing ? null : _finish,
                        child: const Text('Skip'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  const WelcomePhoto(),
                  const SizedBox(height: 24),
                  AnimatedSwitcher(
                    duration: MediaQuery.disableAnimationsOf(context)
                        ? Duration.zero
                        : const Duration(milliseconds: 180),
                    switchInCurve: Curves.easeOut,
                    layoutBuilder: (current, previous) =>
                        current ?? const SizedBox.shrink(),
                    child: Column(
                      key: ValueKey(_showWelcome),
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          _showWelcome
                              ? (name.isEmpty
                                    ? 'Welcome to TurboSave'
                                    : 'Welcome, $name')
                              : 'Set up TurboSave',
                          style: theme.textTheme.headlineMedium,
                        ),
                        const SizedBox(height: 8),
                        Text(
                          _showWelcome
                              ? 'Take a short tour of the link box and the bottom bar.'
                              : 'Choose a name and appearance, or skip straight to Home.',
                          style: theme.textTheme.bodyLarge,
                        ),
                        const SizedBox(height: 20),
                        if (!_showWelcome) ...[
                          TextField(
                            controller: _name,
                            maxLength: 40,
                            textCapitalization: TextCapitalization.words,
                            decoration: const InputDecoration(
                              labelText: 'What should we call you?',
                              hintText: 'Name or nickname (optional)',
                            ),
                          ),
                          const SizedBox(height: 8),
                          DropdownButtonFormField<ThemeMode>(
                            initialValue:
                                _appearance ??
                                context.read<DownloadProvider>().themeMode,
                            isExpanded: true,
                            decoration: const InputDecoration(
                              labelText: 'Which look do you prefer?',
                            ),
                            items: const [
                              DropdownMenuItem(
                                value: ThemeMode.system,
                                child: Text('Follow device'),
                              ),
                              DropdownMenuItem(
                                value: ThemeMode.light,
                                child: Text('Light'),
                              ),
                              DropdownMenuItem(
                                value: ThemeMode.dark,
                                child: Text('Dark'),
                              ),
                            ],
                            onChanged: (mode) => _appearance = mode,
                          ),
                          const SizedBox(height: 20),
                        ],
                        FilledButton.icon(
                          onPressed: _finishing
                              ? null
                              : () {
                                  if (_showWelcome) {
                                    setState(() => _showGuide = true);
                                    _refreshTarget();
                                    return;
                                  }
                                  FocusScope.of(context).unfocus();
                                  final mode = _appearance;
                                  if (mode != null) {
                                    context
                                        .read<DownloadProvider>()
                                        .setThemeMode(mode);
                                  }
                                  setState(() => _showWelcome = true);
                                },
                          icon: const Icon(Icons.arrow_forward_rounded),
                          label: Text(
                            _showWelcome ? 'Show me around' : 'Continue',
                          ),
                        ),
                        if (!_showWelcome)
                          Wrap(
                            alignment: WrapAlignment.center,
                            children: [
                              TextButton(
                                onPressed: () => _legal(true),
                                child: const Text('Privacy'),
                              ),
                              TextButton(
                                onPressed: () => _legal(false),
                                child: const Text('Terms'),
                              ),
                            ],
                          ),
                      ],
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

class _GuideBackground extends StatelessWidget {
  final GuideTargets targets;

  const _GuideBackground({required this.targets});

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: AppTheme.canvas(context),
    body: DownloaderScreen(onNavigateToDownloads: () {}, guideTargets: targets),
    bottomNavigationBar: TurboSaveTabBar(
      key: targets.navigation,
      selectedIndex: 0,
      onSelected: (_) {},
    ),
  );
}

class _GuideOverlay extends StatelessWidget {
  final Rect? target;
  final int step;
  final int total;
  final _GuideStep data;
  final bool finishing;
  final bool replay;
  final VoidCallback onSkip;
  final VoidCallback onNext;
  final VoidCallback onPrivacy;
  final VoidCallback onTerms;

  const _GuideOverlay({
    required this.target,
    required this.step,
    required this.total,
    required this.data,
    required this.finishing,
    required this.replay,
    required this.onSkip,
    required this.onNext,
    required this.onPrivacy,
    required this.onTerms,
  });

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final size = constraints.biggest;
      final highlighted = target?.inflate(7);
      final padding = MediaQuery.paddingOf(context);
      final safeTop = padding.top + 60;
      final safeBottom = size.height - padding.bottom - 12;
      final above = (highlighted?.top ?? safeTop) - safeTop - 8;
      final below = safeBottom - (highlighted?.bottom ?? safeTop) - 8;
      final bubbleAbove = highlighted != null && below < 270 && above > below;
      final top = bubbleAbove
          ? safeTop
          : math.max(safeTop, (highlighted?.bottom ?? safeTop) + 8);
      final bottom = bubbleAbove ? highlighted.top - 8 : safeBottom;
      final inset = math.max(16.0, (size.width - 480) / 2);
      final reduceMotion = MediaQuery.disableAnimationsOf(context);

      return Material(
        type: MaterialType.transparency,
        child: Stack(
          children: [
            Positioned.fill(
              child: CustomPaint(painter: _SpotlightPainter(highlighted)),
            ),
            Positioned(
              left: inset,
              right: inset,
              top: bottom > top + 100 ? top : safeTop,
              bottom: math.max(0.0, size.height - bottom),
              child: Align(
                alignment: bubbleAbove
                    ? Alignment.bottomCenter
                    : Alignment.topCenter,
                child: SingleChildScrollView(
                  child: AnimatedSwitcher(
                    duration: reduceMotion
                        ? Duration.zero
                        : const Duration(milliseconds: 180),
                    transitionBuilder: (child, animation) => FadeTransition(
                      opacity: animation,
                      child: SlideTransition(
                        position: Tween(
                          begin: const Offset(0, .04),
                          end: Offset.zero,
                        ).animate(animation),
                        child: child,
                      ),
                    ),
                    child: _GuideCard(
                      key: ValueKey(step),
                      step: step,
                      total: total,
                      data: data,
                      arrowDown: bubbleAbove,
                      finishing: finishing,
                      onNext: onNext,
                      onPrivacy: onPrivacy,
                      onTerms: onTerms,
                    ),
                  ),
                ),
              ),
            ),
            SafeArea(
              child: Align(
                alignment: Alignment.topRight,
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: TextButton(
                    onPressed: finishing ? null : onSkip,
                    style: TextButton.styleFrom(foregroundColor: Colors.white),
                    child: Text(replay ? 'Close' : 'Skip'),
                  ),
                ),
              ),
            ),
          ],
        ),
      );
    },
  );
}

class _GuideCard extends StatelessWidget {
  final int step;
  final int total;
  final _GuideStep data;
  final bool arrowDown;
  final bool finishing;
  final VoidCallback onNext;
  final VoidCallback onPrivacy;
  final VoidCallback onTerms;

  const _GuideCard({
    super.key,
    required this.step,
    required this.total,
    required this.data,
    required this.arrowDown,
    required this.finishing,
    required this.onNext,
    required this.onPrivacy,
    required this.onTerms,
  });

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(18),
    decoration: BoxDecoration(
      color: AppTheme.surface(context),
      borderRadius: BorderRadius.circular(22),
      border: Border.all(color: AppTheme.border(context)),
      boxShadow: const [
        BoxShadow(
          color: Color(0x33000000),
          blurRadius: 24,
          offset: Offset(0, 10),
        ),
      ],
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          children: [
            Icon(
              arrowDown
                  ? Icons.arrow_downward_rounded
                  : Icons.arrow_upward_rounded,
              color: AppTheme.primary(context),
            ),
            const SizedBox(width: 10),
            Text(
              'Step ${step + 1} of $total',
              style: TextStyle(
                color: AppTheme.textMut(context),
                fontSize: 12,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Text(data.title, style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 7),
        Text(
          data.body,
          style: TextStyle(color: AppTheme.textSec(context), height: 1.45),
        ),
        if (data.showDownloadChoices) ...[
          const SizedBox(height: 12),
          const Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _GuidePill('Video'),
              _GuidePill('Audio'),
              _GuidePill('Start download'),
            ],
          ),
        ],
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          child: FilledButton(
            onPressed: finishing ? null : onNext,
            child: Text(
              finishing
                  ? 'Opening…'
                  : step == total - 1
                  ? 'Done'
                  : 'Continue',
            ),
          ),
        ),
        if (step == total - 1)
          Wrap(
            alignment: WrapAlignment.center,
            children: [
              TextButton(onPressed: onPrivacy, child: const Text('Privacy')),
              TextButton(onPressed: onTerms, child: const Text('Terms')),
            ],
          ),
      ],
    ),
  );
}

class _GuidePill extends StatelessWidget {
  final String text;
  const _GuidePill(this.text);

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
    decoration: BoxDecoration(
      color: AppTheme.canvas(context),
      borderRadius: BorderRadius.circular(99),
      border: Border.all(color: AppTheme.border(context)),
    ),
    child: Text(
      text,
      style: TextStyle(
        color: AppTheme.text(context),
        fontSize: 11,
        fontWeight: FontWeight.w700,
      ),
    ),
  );
}

class _SpotlightPainter extends CustomPainter {
  final Rect? target;
  const _SpotlightPainter(this.target);

  @override
  void paint(Canvas canvas, Size size) {
    final overlay = Path()..addRect(Offset.zero & size);
    if (target != null) {
      overlay.addRRect(
        RRect.fromRectAndRadius(target!, const Radius.circular(18)),
      );
      overlay.fillType = PathFillType.evenOdd;
    }
    canvas.drawPath(overlay, Paint()..color = const Color(0xB8000000));
    if (target != null) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(target!, const Radius.circular(18)),
        Paint()
          ..color = Colors.white
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _SpotlightPainter oldDelegate) =>
      oldDelegate.target != target;
}

class _GuideStep {
  final String title;
  final String body;
  final bool showDownloadChoices;

  const _GuideStep(this.title, this.body, {this.showDownloadChoices = false});
}
