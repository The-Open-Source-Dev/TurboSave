import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../models/format_option.dart';
import '../models/video_clip.dart';
import '../models/video_item.dart';
import '../providers/download_provider.dart';
import '../services/android_download_service.dart';
import '../widgets/media_artwork.dart';

class VideoClipperScreen extends StatefulWidget {
  const VideoClipperScreen({super.key, this.initialUrl});

  final String? initialUrl;

  @override
  State<VideoClipperScreen> createState() => _VideoClipperScreenState();
}

class _VideoClipperScreenState extends State<VideoClipperScreen> {
  final _url = TextEditingController();
  final _start = TextEditingController();
  final _end = TextEditingController();
  late final Future<bool> _available;
  VideoItem? _video;
  FormatOption? _format;
  String? _error;
  bool _working = false;
  bool _permission = false;
  String _mode = 'fast';

  @override
  void initState() {
    super.initState();
    _url.text = widget.initialUrl ?? '';
    _available = AndroidDownloadService.supportsClipping();
  }

  @override
  void dispose() {
    _url.dispose();
    _start.dispose();
    _end.dispose();
    super.dispose();
  }

  VideoClip? get _range {
    final start = parseClipTimestamp(_start.text);
    final end = parseClipTimestamp(_end.text);
    if (start == null || end == null || end > (_video?.durationMs ?? 0))
      return null;
    final clip = VideoClip(start, end, mode: _mode);
    return clip.isValid ? clip : null;
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_working) return;
    setState(() {
      _working = true;
      _error = null;
    });
    try {
      await action();
    } on PlatformException catch (error) {
      if (mounted)
        setState(
          () => _error = error.message ?? 'This action could not finish.',
        );
    } on FormatException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _working = false);
    }
  }

  Future<void> _fetch() => _run(() async {
    final provider = context.read<DownloadProvider>();
    setState(() {
      _video = null;
      _format = null;
      _permission = false;
    });
    await provider.fetchVideoMetadata(_url.text.trim());
    if (!mounted) return;
    final video = provider.currentVideo;
    if (video == null)
      throw FormatException(provider.errorMessage ?? 'Check the video link.');
    final formats = video.formats.where(supportsRangeFormat).toList();
    if (video.durationMs == null || formats.isEmpty) {
      throw const FormatException(
        'Clipping needs a video duration and an MP4 format with sound.',
      );
    }
    setState(() {
      _video = video;
      _format = formats.first;
      _start.text = clipTimestamp(0);
      _end.text = clipTimestamp(min(video.durationMs!, 30000));
    });
  });

  Future<void> _preview() => _run(() async {
    final clip = _range!;
    final format = _format!;
    await AndroidDownloadService.previewClip(
      format.downloadUrl!,
      format.httpHeaders,
      VideoClip(clip.startMs, min(clip.endMs, clip.startMs + 6000)),
    );
  });

  Future<void> _download() => _run(() async {
    final provider = context.read<DownloadProvider>();
    if (!identical(_video, provider.currentVideo))
      throw const FormatException('Fetch this link again.');
    final saved = await provider.startDownloads(
      [_format!],
      rightsConfirmed: _permission,
      clip: _range,
    );
    if (!mounted) return;
    if (saved)
      Navigator.of(context).pop(true);
    else
      throw FormatException(
        provider.errorMessage ?? 'The clip could not be queued.',
      );
  });

  @override
  Widget build(BuildContext context) {
    final video = _video;
    final max = video?.durationMs ?? 0;
    final clip = _range;
    final markerStart = (parseClipTimestamp(_start.text) ?? 0).clamp(0, max);
    final markerEnd = (parseClipTimestamp(_end.text) ?? min(max, 30000)).clamp(
      markerStart,
      max,
    );
    return Scaffold(
      appBar: AppBar(title: const Text('Video Clipper')),
      body: FutureBuilder<bool>(
        future: _available,
        builder: (context, capability) {
          if (capability.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (capability.data != true) {
            return const Padding(
              padding: EdgeInsets.all(24),
              child: Text('Video Clipper requires Android 10 or newer.'),
            );
          }
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              TextField(
                controller: _url,
                enabled: !_working,
                keyboardType: TextInputType.url,
                decoration: InputDecoration(
                  labelText: 'Video link',
                  suffixIcon: IconButton(
                    tooltip: 'Paste link',
                    icon: const Icon(Icons.content_paste),
                    onPressed: _working
                        ? null
                        : () async {
                            final text = (await Clipboard.getData(
                              Clipboard.kTextPlain,
                            ))?.text;
                            if (mounted && !_working && text != null) {
                              setState(() {
                                _url.text = text.trim();
                                _video = null;
                              });
                            }
                          },
                  ),
                ),
                onChanged: (_) => setState(() {
                  _video = null;
                  _error = null;
                }),
                onSubmitted: (_) => _fetch(),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: _working ? null : _fetch,
                child: const Text('Fetch video'),
              ),
              if (_working)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: LinearProgressIndicator(),
                ),
              if (_error != null)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Text(
                    _error!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ),
              if (video != null) ...[
                const SizedBox(height: 20),
                MediaArtwork(
                  thumbnailUrl: video.thumbnailUrl,
                  width: 200,
                  height: 112,
                ),
                const SizedBox(height: 12),
                Text(
                  video.title,
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                Text('${video.platformName} · ${clipTimestamp(max)}'),
                RangeSlider(
                  values: RangeValues(
                    markerStart.toDouble(),
                    markerEnd.toDouble(),
                  ),
                  max: max.toDouble(),
                  semanticFormatterCallback: (number) =>
                      clipTimestamp(number.round()),
                  onChanged: _working
                      ? null
                      : (range) {
                          setState(() {
                            _start.text = clipTimestamp(range.start.round());
                            _end.text = clipTimestamp(range.end.round());
                          });
                        },
                ),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _start,
                        enabled: !_working,
                        decoration: const InputDecoration(
                          labelText: 'Start time',
                        ),
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: TextField(
                        controller: _end,
                        enabled: !_working,
                        decoration: const InputDecoration(
                          labelText: 'End time',
                        ),
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  clip == null
                      ? 'Choose between 0.1 seconds and two minutes.'
                      : 'Selected duration · ${clipTimestamp(clip.endMs - clip.startMs)}',
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<FormatOption>(
                  initialValue: _format,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Quality'),
                  items: video.formats
                      .where(supportsRangeFormat)
                      .map(
                        (format) => DropdownMenuItem(
                          value: format,
                          child: Text(
                            format.label,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      )
                      .toList(),
                  onChanged: _working
                      ? null
                      : (format) => setState(() => _format = format),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _mode,
                  decoration: const InputDecoration(labelText: 'Trim mode'),
                  items: const [
                    DropdownMenuItem(value: 'fast', child: Text('Fast Trim')),
                    DropdownMenuItem(
                      value: 'accurate',
                      child: Text('Accurate Trim'),
                    ),
                  ],
                  onChanged: _working
                      ? null
                      : (value) => setState(() => _mode = value ?? 'fast'),
                ),
                Text(
                  _mode == 'accurate'
                      ? 'Processes the range for closer boundaries. Your device must support the selected quality.'
                      : 'Fast Trim uses nearby keyframes.',
                ),
                OutlinedButton.icon(
                  onPressed: _working || clip == null || _format == null
                      ? null
                      : _preview,
                  icon: const Icon(Icons.play_arrow),
                  label: const Text('Preview near start'),
                ),
                const Text(
                  'If playback is unavailable, use the timeline and timestamps to choose a range.',
                ),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _permission,
                  onChanged: _working
                      ? null
                      : (value) => setState(() => _permission = value == true),
                  title: const Text(
                    'I have permission to download this video.',
                  ),
                ),
                FilledButton(
                  onPressed:
                      _working ||
                          clip == null ||
                          _format == null ||
                          !_permission
                      ? null
                      : _download,
                  child: const Text('Download selected clip'),
                ),
              ],
            ],
          );
        },
      ),
    );
  }
}
