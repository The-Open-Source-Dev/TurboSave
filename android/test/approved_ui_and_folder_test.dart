import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:videodownloader/providers/download_provider.dart';
import 'package:videodownloader/screens/main_navigation_screen.dart';
import 'package:videodownloader/screens/settings_screen.dart';
import 'package:videodownloader/theme/app_theme.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('turbosave/folders');
  final messages =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });
  tearDown(() {
    messages.setMockMethodCallHandler(channel, null);
  });

  testWidgets('dark Home includes the approved lake artwork and gear', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(720, 1520);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final provider = DownloadProvider();
    addTearDown(provider.dispose);
    await provider.ready;
    await provider.setDisplayName('Taylor');
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: provider,
        child: MaterialApp(
          theme: AppTheme.darkTheme,
          home: const MainNavigationScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      tester.widget<Scaffold>(find.byType(Scaffold).first).backgroundColor,
      const Color(0xff000000),
    );
    expect(find.textContaining('Taylor'), findsOneWidget);
    expect(
      find.byWidgetPredicate((widget) {
        if (widget is! Image) return false;
        final image = widget.image;
        final asset = image is ResizeImage ? image.imageProvider : image;
        return asset is AssetImage &&
            asset.assetName == 'assets/images/home-lake-4k.webp';
      }),
      findsOneWidget,
    );
    expect(find.byIcon(Icons.settings_outlined), findsOneWidget);
    expect(find.text('Downloads'), findsOneWidget);
    expect(find.text('Try an open movie trailer'), findsNothing);
  });

  testWidgets('Settings reflects folder choice, cancellation and reset', (
    tester,
  ) async {
    var cancel = false;
    messages.setMockMethodCallHandler(channel, (call) async {
      return switch (call.method) {
        'downloadFolder' => 'Downloads/TurboSave',
        'chooseDownloadFolder' => cancel ? null : 'My videos',
        'resetDownloadFolder' => 'Downloads/TurboSave',
        _ => throw StateError('Unexpected folder call: ${call.method}'),
      };
    });
    final provider = DownloadProvider();
    addTearDown(provider.dispose);
    await provider.ready;
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: provider,
        child: const MaterialApp(home: Scaffold(body: SettingsScreen())),
      ),
    );
    final row = find.text('Download location');
    await tester.scrollUntilVisible(row, 200);
    await tester.tap(row);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Change folder'));
    await tester.pumpAndSettle();
    expect(provider.storagePath, 'My videos');

    cancel = true;
    await tester.tap(row);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Change folder'));
    await tester.pumpAndSettle();
    expect(provider.storagePath, 'My videos');

    await tester.tap(row);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Use default'));
    await tester.pumpAndSettle();
    expect(provider.storagePath, 'Downloads/TurboSave');
  });
}
