import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

class WelcomePhoto extends StatelessWidget {
  const WelcomePhoto({
    super.key,
    this.height = 166,
    this.fullResolution = false,
  });

  final double height;
  final bool fullResolution;

  @override
  Widget build(BuildContext context) => Container(
    height: height,
    width: double.infinity,
    clipBehavior: Clip.antiAlias,
    decoration: BoxDecoration(
      color: AppTheme.surfaceElevated(context),
      borderRadius: BorderRadius.circular(22),
    ),
    child: LayoutBuilder(
      builder: (context, constraints) => Image.asset(
        fullResolution
            ? 'assets/images/home-lake-4k.webp'
            : 'assets/images/welcome-lake.webp',
        cacheWidth: fullResolution
            ? (constraints.maxWidth * MediaQuery.devicePixelRatioOf(context))
                  .ceil()
                  .clamp(1, 3840)
            : null,
        fit: BoxFit.cover,
        alignment: const Alignment(0, -.12),
        excludeFromSemantics: true,
      ),
    ),
  );
}
