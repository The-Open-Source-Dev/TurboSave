import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:videodownloader/providers/download_provider.dart';
import 'package:videodownloader/screens/settings_screen.dart';
import 'package:videodownloader/services/github_updates.dart';

Map<String, Object> release(
  String version, {
  String edition = 'Open',
  bool draft = false,
  String? downloadUrl,
  String state = 'uploaded',
}) {
  final file = 'TurboSave-$edition-$version.apk';
  return {
    'tag_name': 'android-v$version',
    'draft': draft,
    'prerelease': true,
    'assets': [
      {
        'name': file,
        'state': state,
        'size': 100,
        'browser_download_url':
            downloadUrl ??
            'https://github.com/The-Open-Source-Dev/TurboSave/releases/download/android-v$version/$file',
      },
    ],
  };
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('turbosave/updates');
  final messages =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;

  setUp(() {
    messages.setMockMethodCallHandler(channel, (call) async {
      expect(call.method, 'releaseInfo');
      return {'version': '1.5.6', 'edition': 'Open'};
    });
  });
  tearDown(() => messages.setMockMethodCallHandler(channel, null));

  testWidgets('Settings opens the confirmed update in the browser', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    final provider = DownloadProvider();
    addTearDown(provider.dispose);
    await provider.ready;
    tester.view.physicalSize = const Size(800, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final opened = <String>[];
    messages.setMockMethodCallHandler(channel, (call) async {
      if (call.method == 'releaseInfo') {
        return {'version': '1.5.6', 'edition': 'Restricted'};
      }
      expect(call.method, 'openDownload');
      opened.add(call.arguments as String);
      return null;
    });

    await http.runWithClient(
      () async {
        await tester.pumpWidget(
          ChangeNotifierProvider.value(
            value: provider,
            child: const MaterialApp(home: Scaffold(body: SettingsScreen())),
          ),
        );
        await tester.scrollUntilVisible(find.text('Check for updates'), 200);
        await tester.tap(find.text('Check for updates'));
        await tester.pumpAndSettle();
        expect(find.text('TurboSave 1.5.7 is available'), findsOneWidget);
        expect(
          find.textContaining('Download the Restricted APK'),
          findsOneWidget,
        );
        expect(opened, isEmpty);
        await tester.tap(find.text('Download APK'));
        await tester.pumpAndSettle();
        expect(opened, ['1.5.7']);
      },
      () => MockClient(
        (_) async => http.Response(
          jsonEncode([release('1.5.7', edition: 'Restricted')]),
          200,
        ),
      ),
    );
  });

  test(
    'finds the highest newer published APK for the installed edition',
    () async {
      final result = await http.runWithClient(
        GitHubUpdates.check,
        () => MockClient((req) async {
          expect(req.url.host, 'api.github.com');
          expect(req.url.path, '/repos/The-Open-Source-Dev/TurboSave/releases');
          return http.Response(
            jsonEncode([
              release('9.0.0', draft: true),
              release('8.0.0', edition: 'Restricted'),
              release(
                '7.0.0',
                downloadUrl: 'https://elsewhere.example/file.apk',
              ),
              release('6.0.0', state: 'new'),
              release('1.6.0'),
              release('1.10.0'),
              release('1.5.5'),
            ]),
            200,
          );
        }),
      );
      expect(result, (
        installed: '1.5.6',
        edition: 'Open',
        available: '1.10.0',
      ));
    },
  );

  test('does not offer the installed version or older releases', () async {
    final result = await http.runWithClient(
      GitHubUpdates.check,
      () => MockClient(
        (_) async => http.Response(
          jsonEncode([release('1.5.6'), release('1.5.5')]),
          200,
        ),
      ),
    );
    expect(result?.available, isNull);
  });

  test('reports a GitHub failure separately from being up to date', () async {
    await expectLater(
      http.runWithClient(
        GitHubUpdates.check,
        () => MockClient((_) async => http.Response('', 429)),
      ),
      throwsStateError,
    );
  });

  test('a test build does not query GitHub', () async {
    messages.setMockMethodCallHandler(channel, (_) async => null);
    expect(
      await http.runWithClient(
        GitHubUpdates.check,
        () => MockClient((_) async {
          fail('Test builds must not request a public APK');
        }),
      ),
      isNull,
    );
  });
}
