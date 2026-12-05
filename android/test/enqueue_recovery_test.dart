import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_platform_interface.dart';
import 'package:videodownloader/models/download_task.dart';
import 'package:videodownloader/providers/download_provider.dart';
import 'package:videodownloader/services/android_download_service.dart';
import 'package:videodownloader/services/media_policy.dart';

class FailingQueueStore extends InMemorySharedPreferencesStore {
  FailingQueueStore(Map<String, Object> data) : super.withData(data);
  int remainingFailures = 0;

  @override
  Future<bool> setValue(String type, String key, Object value) async {
    if (key == 'flutter.queue_v2' && remainingFailures > 0) {
      remainingFailures--;
      return false;
    }
    return super.setValue(type, key, value);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const source = 'https://example.com/clip.mp4';
  testWidgets(
    'start is saved before native handoff and late Android ID survives disposal',
    (tester) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      SharedPreferences.setMockInitialValues({});
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      final accepted = Completer<Object?>();
      var called = false;
      String? localId;
      messenger.setMockMethodCallHandler(AndroidDownloadService.channel, (
        call,
      ) async {
        if (call.method == 'inspect') return {'bytes': 1024};
        if (call.method == 'enqueue') {
          final prefs = await SharedPreferences.getInstance();
          final saved =
              (jsonDecode(prefs.getString('queue_v2')!) as List).single;
          expectSync(saved['status'], 'enqueuing');
          expectSync(saved['nativeId'], isNull);
          localId = saved['id'];
          expectSync(localId, startsWith('local_'));
          called = true;
          return accepted.future;
        }
        if (call.method == 'query') return [];
        return null;
      });
      final provider = DownloadProvider();
      try {
        await provider.ready;
        await provider.fetchVideoMetadata(source);
        final start = provider.startDownload(rightsConfirmed: true);
        for (var attempt = 0; attempt < 10 && !called; attempt++) {
          await tester.pump();
        }
        expect(
          called,
          isTrue,
          reason:
              'Native handoff not reached: ${provider.errorMessage}; tasks: ${provider.activeTasks.map((task) => task.status.name).toList()}',
        );
        expect(provider.isPolling, isFalse);
        provider.dispose();
        accepted.complete(777);
        expect(await start, isTrue);
        final prefs = await SharedPreferences.getInstance();
        final saved = (jsonDecode(prefs.getString('queue_v2')!) as List).single;
        expect(saved['id'], localId);
        expect(saved['nativeId'], 777);
        expect(saved['status'], 'queued');
      } finally {
        messenger.setMockMethodCallHandler(
          AndroidDownloadService.channel,
          null,
        );
        debugDefaultTargetPlatformOverride = null;
      }
    },
  );

  testWidgets(
    'interrupted idless start is retained, failed, removable and never queried',
    (tester) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      SharedPreferences.setMockInitialValues({
        'queue_v2': jsonEncode([
          {
            'id': 'local_interrupted',
            'nativeId': null,
            'status': 'enqueuing',
            'title': 'Interrupted clip',
            'sourceUrl': source,
            'ext': 'mp4',
            'formatId': 'original',
            'size': '1 MB',
            'createdAt': '2026-10-29T00:00:00Z',
          },
        ]),
      });
      final calls = <String>[];
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(AndroidDownloadService.channel, (
        call,
      ) async {
        calls.add(call.method);
        return null;
      });
      final provider = DownloadProvider();
      try {
        await provider.ready;
        expect(provider.activeTasks.single.status, TaskStatus.failed);
        expect(
          provider.activeTasks.single.error,
          contains('Check Android Downloads before retrying'),
        );
        final prefs = await SharedPreferences.getInstance();
        expect(
          (jsonDecode(prefs.getString('queue_v2')!) as List).single['status'],
          'failed',
        );
        expect(provider.isPolling, isFalse);
        await provider.cancelTask('local_interrupted');
        expect(provider.activeTasks, isEmpty);
        expect(calls, isEmpty);
      } finally {
        provider.dispose();
        messenger.setMockMethodCallHandler(
          AndroidDownloadService.channel,
          null,
        );
        debugDefaultTargetPlatformOverride = null;
      }
    },
  );

  for (final retry in [false, true]) {
    testWidgets(
      'an accepted ${retry ? 'retry' : 'download'} stays tracked after a queue write fails',
      (tester) async {
        debugDefaultTargetPlatformOverride = TargetPlatform.android;
        final previousStore = SharedPreferencesStorePlatform.instance;
        final store = FailingQueueStore({
          if (retry)
            'flutter.queue_v2': jsonEncode([
              {
                'id': 'previous',
                'nativeId': 123,
                'status': 'failed',
                'title': 'Retry clip',
                'sourceUrl': source,
                'ext': 'mp4',
                'size': '1 MB',
                'createdAt': '2026-12-04T00:00:00Z',
              },
            ]),
        });
        SharedPreferences.setMockInitialValues({});
        SharedPreferencesStorePlatform.instance = store;
        final messenger =
            TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
        final polled = <int>[];
        messenger.setMockMethodCallHandler(AndroidDownloadService.channel, (
          call,
        ) async {
          if (call.method == 'inspect') return {'bytes': 1024};
          if (call.method == 'enqueue') {
            store.remainingFailures = 2;
            return 777;
          }
          if (call.method == 'query') {
            polled.addAll(List<int>.from(call.arguments['ids'] as List));
            return [
              {
                'id': 777,
                'status': 'completed',
                'uri': 'content://downloads/777',
              },
            ];
          }
          return null;
        });
        final provider = DownloadProvider();
        try {
          await provider.ready;
          if (retry) {
            await provider.retryTask('previous');
          } else {
            await provider.fetchVideoMetadata(source);
            expect(await provider.startDownload(rightsConfirmed: true), isTrue);
          }
          expect(store.remainingFailures, 0);
          expect(provider.activeTasks.single.nativeDownloadId, 777);
          expect(provider.activeTasks.single.status, TaskStatus.queued);
          expect(provider.isPolling, isTrue);
          await tester.pump(const Duration(seconds: 2));
          await tester.pump();
          expect(polled, [777]);
          expect(provider.completedTasks.single.nativeDownloadId, 777);
          expect(
            (await store.getAll())['flutter.library_v2'],
            contains('content://downloads/777'),
          );
        } finally {
          provider.dispose();
          messenger.setMockMethodCallHandler(
            AndroidDownloadService.channel,
            null,
          );
          SharedPreferencesStorePlatform.instance = previousStore;
          debugDefaultTargetPlatformOverride = null;
        }
      },
    );
  }

  test(
    'Library restores public video IDs and disables copying redacted links',
    () async {
      final records = [
        'https://www.facebook.com/watch/?v=123456&token=private',
        'https://example.com/video.mp4?media=private',
        'https://example.com/video.mp4?#',
        'https://www.tiktok.com/@creator/video/123?token=private',
      ];
      SharedPreferences.setMockInitialValues({
        'library_v2': jsonEncode([
          for (final (index, link) in records.indexed)
            {
              'id': 'saved_$index',
              'nativeId': index + 1,
              'title': 'Saved video',
              'sourceUrl': link,
              'ext': 'mp4',
              'size': '1 MB',
              'status': 'completed',
              'createdAt': '2026-12-04T00:00:00Z',
            },
        ]),
      });
      final provider = DownloadProvider();
      try {
        await provider.ready;
        final tasks = provider.completedTasks;
        expect(tasks.map((task) => task.sourceLinkAvailable), [
          true,
          false,
          true,
          true,
        ]);
        expect(
          tasks[0].video.sourceUrl,
          'https://www.facebook.com/watch/?v=123456',
        );
        expect(tasks[2].video.sourceUrl, 'https://example.com/video.mp4');
        expect(
          tasks[3].video.sourceUrl,
          'https://www.tiktok.com/@creator/video/123',
        );
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getString('library_v2'), isNot(contains('private')));
        expect(
          prefs.getString('library_v2'),
          contains('"sourceLinkAvailable":false'),
        );
        expect(
          MediaPolicy.librarySourceLink(
            Uri.parse(
              'https://www.youtube.com/watch?v=aB0-xyZ_123&list=discard',
            ),
          ),
          ('https://www.youtube.com/watch?v=aB0-xyZ_123', true),
        );
      } finally {
        provider.dispose();
      }
    },
  );
}
