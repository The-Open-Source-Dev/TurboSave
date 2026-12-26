import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:videodownloader/models/video_clip.dart';
import 'package:videodownloader/providers/download_provider.dart';
import 'package:videodownloader/screens/video_clipper_screen.dart';
import 'package:videodownloader/services/android_download_service.dart';

void main() {
  test('timestamps support hours, minutes and fractional seconds', () {
    expect(parseClipTimestamp('00:02:15'), 135000);
    expect(parseClipTimestamp('03:40.250'), 220250);
    expect(parseClipTimestamp('6'), 6000);
    expect(clipTimestamp(220250), '00:03:40.250');
    for (final invalid in ['', '-1', '1:75', '1:2:3:4', '2.9999']) {
      expect(parseClipTimestamp(invalid), isNull);
    }
  });

  test('clip state round trips and rejects a malformed history value', () {
    const range = VideoClip(0, 10000);
    expect(VideoClip.fromJson(range.toJson())?.sameAs(range), isTrue);
    expect(
      range.sameAs(VideoClip(range.startMs, range.endMs, mode: 'accurate')),
      isFalse,
    );
    expect(VideoClip.fromJson(null), isNull);
    expect(VideoClip.fromJson(const VideoClip(10, 5).toJson()), isNull);
    expect(VideoClip.fromJson(const VideoClip(0, 120001).toJson()), isNull);
    expect(
      VideoClip.fromJson(const VideoClip(0, 2000, mode: 'accurate').toJson())
          ?.mode,
      'accurate',
    );
    expect(
      VideoClip.fromJson(const VideoClip(0, 2000, mode: 'unknown').toJson()),
      isNull,
    );
  });

  testWidgets(
    'clipper fetches metadata, validates the timeline and queues through Android',
    (tester) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      addTearDown(() => debugDefaultTargetPlatformOverride = null);
      SharedPreferences.setMockInitialValues({});
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      const channel = AndroidDownloadService.channel;
      var enqueues = 0;
      Map<dynamic, dynamic>? clip;
      messenger.setMockMethodCallHandler(channel, (call) async {
        switch (call.method) {
          case 'supportsClipping':
            return true;
          case 'extract':
            return jsonEncode({
              'title': 'Test film',
              'duration': 42,
              'formats': [
                {
                  'id': 'hd',
                  'url': 'https://example.com/video.mp4',
                  'ext': 'mp4',
                  'width': 1280,
                  'height': 720,
                  'size': 1024048,
                },
              ],
            });
          case 'enqueue':
            enqueues++;
            clip = (call.arguments as Map)['clip'] as Map?;
            return 51;
          case 'query':
            return [];
          default:
            return null;
        }
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      final provider = DownloadProvider();
      await provider.ready;
      addTearDown(provider.dispose);
      tester.view.physicalSize = const Size(420, 1800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: provider,
          child: const MaterialApp(
            home: VideoClipperScreen(initialUrl: 'https://vimeo.com/123456'),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Fetch video'));
      await tester.pumpAndSettle();
      expect(find.byType(RangeSlider), findsOneWidget);
      expect(enqueues, 0);
      final fields = find.byType(TextField);
      await tester.enterText(fields.at(1), '00:08.500');
      await tester.enterText(fields.at(2), '00:06');
      await tester.pump();
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Download selected clip'),
            )
            .onPressed,
        isNull,
      );
      await tester.enterText(fields.at(2), '00:11');
      await tester.pump();
      final slider = tester.widget<RangeSlider>(find.byType(RangeSlider));
      expect(slider.values.start, 8500);
      expect(slider.values.end, 11000);
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pump();
      await tester.tap(find.text('Download selected clip'));
      for (var index = 0; enqueues == 0 && index < 15; index++) {
        await tester.pump(const Duration(milliseconds: 30));
      }
      expect(enqueues, 1);
      expect(clip, {'startMs': 8500, 'endMs': 11000, 'mode': 'fast'});
      provider.didChangeAppLifecycleState(AppLifecycleState.paused);
      debugDefaultTargetPlatformOverride = null;
    },
  );
}
