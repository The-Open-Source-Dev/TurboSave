import 'format_option.dart';

bool supportsRangeFormat(FormatOption format) =>
    format.ext == 'mp4' &&
    !format.isAudioOnly &&
    !format.isImage &&
    !format.requiresMerge &&
    format.audioUrl == null &&
    format.downloadUrl != null;

class VideoClip {
  final int startMs;
  final int endMs;
  final String mode;

  const VideoClip(this.startMs, this.endMs, {this.mode = 'fast'});

  bool get isValid =>
      startMs >= 0 &&
      endMs <= 86400000 &&
      endMs - startMs >= 100 &&
      endMs - startMs <= 120000 &&
      (mode == 'fast' || mode == 'accurate');

  Map<String, Object> toJson() => {
    'startMs': startMs,
    'endMs': endMs,
    'mode': mode,
  };

  static VideoClip? fromJson(Object? value) {
    if (value is! Map ||
        value['startMs'] is! int ||
        value['endMs'] is! int ||
        value['mode'] is! String) {
      return null;
    }
    final clip = VideoClip(
      value['startMs'] as int,
      value['endMs'] as int,
      mode: value['mode'] as String,
    );
    return clip.isValid ? clip : null;
  }

  bool sameAs(VideoClip? other) =>
      other != null &&
      other.startMs == startMs &&
      other.endMs == endMs &&
      other.mode == mode;
  String get label =>
      'Clip · ${clipTimestamp(startMs)}–${clipTimestamp(endMs)} · ${mode == 'accurate' ? 'Accurate' : 'Fast'} Trim';
}

String clipTimestamp(int milliseconds) {
  final seconds = milliseconds ~/ 1000;
  final parts = [seconds ~/ 3600, (seconds ~/ 60) % 60, seconds % 60];
  final base = parts.map((part) => part.toString().padLeft(2, '0')).join(':');
  final fraction = milliseconds % 1000;
  return fraction == 0 ? base : '$base.${fraction.toString().padLeft(3, '0')}';
}

int? parseClipTimestamp(String value) {
  final fields = value.trim().split(':');
  if (fields.length > 3 ||
      !RegExp(r'^\d+(\.\d{1,3})?$').hasMatch(fields.last) ||
      fields
          .take(fields.length - 1)
          .any((part) => !RegExp(r'^\d+$').hasMatch(part)))
    return null;
  final numbers = fields.map(double.parse).toList();
  if (numbers.any((part) => !part.isFinite) ||
      numbers.skip(1).any((part) => part >= 60))
    return null;
  final seconds = numbers.fold<double>(0, (total, part) => total * 60 + part);
  return seconds <= 86400 ? (seconds * 1000).round() : null;
}
