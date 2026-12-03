import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:videodownloader/widgets/verified_image.dart';

void main() {
  const channel = MethodChannel('turbosave/downloads');
  TestWidgetsFlutterBinding.ensureInitialized();

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  testWidgets(
    'previews use bounded native bytes and refetch only when inputs change',
    (tester) async {
      final urls = <String>[];
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
            expect(call.method, 'thumbnail');
            urls.add((call.arguments as Map)['url'] as String);
            return Uint8List(0);
          });
      Widget preview(String url) => MaterialApp(
        home: VerifiedImage(
          url: url,
          fallback: const Text('Preview unavailable'),
        ),
      );
      await tester.pumpWidget(preview('https://example.com/one.jpg'));
      await tester.pumpAndSettle();
      expect(find.text('Preview unavailable'), findsOneWidget);
      await tester.pumpWidget(preview('https://example.com/one.jpg'));
      await tester.pumpAndSettle();
      expect(urls.length, 1);
      await tester.pumpWidget(preview('https://example.com/two.jpg'));
      await tester.pumpAndSettle();
      expect(urls.length, 2);
    },
  );

  testWidgets('blocked native requests show local artwork', (tester) async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (_) async {
          throw PlatformException(code: 'MEDIA_ERROR');
        });
    await tester.pumpWidget(
      const MaterialApp(
        home: VerifiedImage(
          url: 'https://example.com/blocked.jpg',
          fallback: Text('Preview unavailable'),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Preview unavailable'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
