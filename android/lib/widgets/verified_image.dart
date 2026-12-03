import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Native requests validate and pin every HTTPS hop before returning bounded bytes.
class VerifiedImage extends StatefulWidget {
  final String url;
  final Map<String, String> headers;
  final Widget fallback;
  final double? width;
  final double? height;

  const VerifiedImage({
    super.key,
    required this.url,
    required this.fallback,
    this.headers = const {},
    this.width,
    this.height,
  });

  @override
  State<VerifiedImage> createState() => _VerifiedImageState();
}

class _VerifiedImageState extends State<VerifiedImage> {
  static const _channel = MethodChannel('turbosave/downloads');
  late Future<Uint8List?> _bytes;

  Future<Uint8List?> _load() async {
    try {
      return await _channel.invokeMethod<Uint8List>('thumbnail', {
        'url': widget.url,
        'headers': widget.headers,
      });
    } on PlatformException {
      return null;
    } on MissingPluginException {
      return null;
    }
  }

  @override
  void initState() {
    super.initState();
    _bytes = _load();
  }

  @override
  void didUpdateWidget(covariant VerifiedImage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url ||
        !mapEquals(oldWidget.headers, widget.headers)) {
      _bytes = _load();
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Uint8List?>(
    future: _bytes,
    builder: (context, snapshot) {
      final bytes = snapshot.data;
      if (bytes == null || bytes.isEmpty) return widget.fallback;
      return Image.memory(
        bytes,
        width: widget.width,
        height: widget.height,
        fit: BoxFit.cover,
        cacheWidth: 320,
        errorBuilder: (_, _, _) => widget.fallback,
      );
    },
  );
}
