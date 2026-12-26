import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_platform_interface.dart';
import 'package:videodownloader/providers/download_provider.dart';
import 'package:videodownloader/screens/library_screen.dart';
import 'package:videodownloader/screens/settings_screen.dart';

class LibraryStore extends InMemorySharedPreferencesStore {
  LibraryStore([Map<String, Object> data = const {}])
    : super.withData({...data});
  bool reject = false;
  bool throwOnWrite = false;
  String? rejectOnce;
  Completer<void>? hold;
  final writeAttempted = Completer<void>();
  @override
  Future<bool> setValue(String type, String key, Object value) async {
    await hold?.future;
    if (!writeAttempted.isCompleted) writeAttempted.complete();
    if (key == rejectOnce) {
      rejectOnce = null;
      return false;
    }
    if (throwOnWrite) throw StateError('Storage unavailable');
    if (reject) return false;
    return super.setValue(type, key, value);
  }
}

class FailingClearProvider extends DownloadProvider {
  @override
  Future<void> clearPrivateRecords() async =>
      throw StateError('Storage unavailable');
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'preference changes made before restore completes are persisted',
    () async {
      SharedPreferences.setMockInitialValues({
        'theme_mode': 'light',
        'wifi_only': false,
        'remember_history_v2': false,
        'website_icons_v2': false,
      });
      final provider = DownloadProvider();
      addTearDown(provider.dispose);
      await Future.wait([
        provider.setThemeMode(ThemeMode.dark),
        provider.toggleWifiOnly(true),
        provider.toggleHistory(true),
        provider.toggleWebsiteIcons(true),
      ]);
      final prefs = await SharedPreferences.getInstance();
      expect(provider.themeMode, ThemeMode.dark);
      expect(prefs.getString('theme_mode'), 'dark');
      expect(prefs.getBool('wifi_only'), isTrue);
      expect(prefs.getBool('remember_history_v2'), isTrue);
      expect(prefs.getBool('website_icons_v2'), isTrue);
    },
  );

  test(
    'failed private-record clearing keeps data and permits a durable retry',
    () async {
      final library = jsonEncode([
        {
          'id': 'saved',
          'nativeId': 7,
          'title': 'Saved audio',
          'sourceUrl': 'https://example.com/file.mp3',
          'ext': 'mp3',
          'size': '1 MB',
          'status': 'completed',
          'createdAt': '2026-11-01T00:00:00Z',
          'filePath': 'content://downloads/7',
        },
      ]);
      const playlist = '{"Music":["saved"]}';
      const history = ['https://example.com/file.mp3'];
      final initial = <String, Object>{
        'library_v2': library,
        'audio_playlists_v1': playlist,
        'remember_history_v2': true,
        'recent_links_v2': history,
      };
      SharedPreferences.setMockInitialValues(initial);
      final previous = SharedPreferencesStorePlatform.instance;
      final store = LibraryStore({
        for (final entry in initial.entries)
          'flutter.${entry.key}': entry.value,
      })..rejectOnce = 'flutter.audio_playlists_v1';
      SharedPreferencesStorePlatform.instance = store;
      final provider = DownloadProvider();
      try {
        await provider.ready;
        await expectLater(provider.clearPrivateRecords(), throwsStateError);
        expect(provider.completedTasks.single.id, 'saved');
        expect(provider.playlists['Music'], ['saved']);
        expect(provider.recentLinks, history);
        expect((await store.getAll())['flutter.library_v2'], library);
        expect((await store.getAll())['flutter.audio_playlists_v1'], playlist);
        expect(await provider.deleteCompletedTask('saved'), isTrue);
        expect(provider.playlists['Music'], isEmpty);
        expect(
          jsonDecode(
            (await store.getAll())['flutter.audio_playlists_v1'] as String,
          ),
          {'Music': []},
        );
        await provider.clearPrivateRecords();
        expect(provider.playlists, isEmpty);
        expect(provider.recentLinks, isEmpty);
        expect((await store.getAll())['flutter.library_v2'], '[]');
        expect(
          (await store.getAll()).containsKey('flutter.recent_links_v2'),
          isFalse,
        );
      } finally {
        provider.dispose();
        SharedPreferencesStorePlatform.instance = previous;
      }
    },
  );
  testWidgets('Settings shows a failed private-record clear', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final provider = FailingClearProvider();
    await provider.ready;
    try {
      await tester.pumpWidget(
        ChangeNotifierProvider<DownloadProvider>.value(
          value: provider,
          child: const MaterialApp(home: Scaffold(body: SettingsScreen())),
        ),
      );
      final clear = find.text('Clear history and library records');
      await tester.ensureVisible(clear);
      await tester.pumpAndSettle();
      await tester.tap(clear);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Clear records'));
      await tester.pumpAndSettle();
      expect(
        find.text(
          'Could not clear local records. Check device storage and try again.',
        ),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    } finally {
      await tester.pumpWidget(const SizedBox());
      provider.dispose();
    }
  });

  testWidgets('Library shows a save failure and retains the card', (
    tester,
  ) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.windows;
    SharedPreferences.setMockInitialValues({
      'library_v2': jsonEncode([
        {
          'id': 'saved',
          'nativeId': 7,
          'title': 'Saved clip',
          'sourceUrl': 'https://example.com/clip.mp4',
          'ext': 'mp4',
          'size': '1 MB',
          'status': 'completed',
          'createdAt': '2026-11-01T00:00:00Z',
          'filePath': 'content://downloads/7',
        },
      ]),
    });
    final provider = DownloadProvider();
    await provider.ready;
    final previous = SharedPreferencesStorePlatform.instance;
    final store = LibraryStore()..reject = true;
    SharedPreferencesStorePlatform.instance = store;
    try {
      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: provider,
          child: MaterialApp(
            home: Scaffold(body: LibraryScreen(onNavigateToHome: () {})),
          ),
        ),
      );
      await tester.tap(find.byType(PopupMenuButton<String>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Remove library record'));
      await tester.pump();
      await tester.runAsync(() async {
        await store.writeAttempted.future;
        await pumpEventQueue(times: 20);
      });
      await tester.pump();
      expect(find.text('Saved clip'), findsOneWidget);
      expect(
        find.text(
          'Could not remove this Library entry. Check device storage and try again.',
        ),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    } finally {
      await tester.pumpWidget(const SizedBox());
      provider.dispose();
      SharedPreferencesStorePlatform.instance = previous;
      debugDefaultTargetPlatformOverride = null;
    }
  });
  for (final failure in ['none', 'false', 'exception']) {
    test(
      'Library removal handles $failure storage result and permits retry',
      () async {
        SharedPreferences.setMockInitialValues({
          'library_v2': jsonEncode([
            {
              'id': 'saved',
              'nativeId': 7,
              'title': 'Clip',
              'sourceUrl': 'https://example.com/clip.mp4',
              'ext': 'mp4',
              'size': '1 MB',
              'status': 'completed',
              'createdAt': '2026-11-01T00:00:00Z',
              'filePath': 'content://downloads/7',
            },
          ]),
        });
        final provider = DownloadProvider();
        await provider.ready;
        final previous = SharedPreferencesStorePlatform.instance;
        final store = LibraryStore()
          ..reject = failure == 'false'
          ..throwOnWrite = failure == 'exception'
          ..hold = Completer<void>();
        SharedPreferencesStorePlatform.instance = store;
        try {
          final removal = provider.deleteCompletedTask('saved');
          await pumpEventQueue();
          expect(
            provider.completedTasks,
            hasLength(1),
            reason: 'Keep entry until saving succeeds',
          );
          store.hold!.complete();
          expect(await removal, failure == 'none');
          if (failure != 'none') {
            expect(provider.completedTasks.single.id, 'saved');
            expect(provider.errorMessage, contains('Check device storage'));
            store.reject = false;
            store.throwOnWrite = false;
            expect(await provider.deleteCompletedTask('saved'), isTrue);
          }
          expect(provider.completedTasks, isEmpty);
          expect(
            jsonDecode((await store.getAll())['flutter.library_v2'] as String),
            isEmpty,
          );
          // A later queued save must not resurrect the removed record.
          await provider.clearPrivateRecords();
          expect(
            jsonDecode((await store.getAll())['flutter.library_v2'] as String),
            isEmpty,
          );
        } finally {
          provider.dispose();
          SharedPreferencesStorePlatform.instance = previous;
        }
      },
    );
  }
}
