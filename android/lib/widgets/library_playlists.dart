import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../providers/download_provider.dart';

class LibraryPlaylists extends StatelessWidget {
  const LibraryPlaylists({super.key, required this.provider});

  final DownloadProvider provider;

  Future<void> _edit(BuildContext context, {String? existing}) async {
    final tracks = provider.playlistTracks;
    final selected = {...?provider.playlists[existing]};
    var name = existing ?? '';
    var saving = false;
    String? error;
    await showDialog<void>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, update) => AlertDialog(
          title: Text(existing == null ? 'Create playlist' : 'Edit playlist'),
          scrollable: true,
          content: SizedBox(
            width: 440,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextFormField(
                  initialValue: name,
                  enabled: !saving,
                  maxLength: 60,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: InputDecoration(
                    labelText: 'Playlist name',
                    errorText: error,
                  ),
                  onChanged: (value) => name = value,
                ),
                const SizedBox(height: 8),
                if (tracks.isEmpty)
                  const Text('Download audio to add tracks to this playlist.')
                else ...[
                  const Text('Tap tracks in the order you want them to play.'),
                  const SizedBox(height: 8),
                  SizedBox(
                    height: (MediaQuery.sizeOf(context).height * .32).clamp(
                      0.0,
                      tracks.length * 72.0,
                    ),
                    child: ListView.builder(
                      primary: false,
                      itemCount: tracks.length,
                      itemBuilder: (context, index) {
                        final track = tracks[index];
                        final order = selected.toList().indexOf(track.id);
                        return CheckboxListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text(track.video.title),
                          subtitle: order < 0
                              ? null
                              : Text('Track ${order + 1}'),
                          value: order >= 0,
                          onChanged: saving
                              ? null
                              : (checked) => update(() {
                                  if (checked == true) {
                                    selected.add(track.id);
                                  } else {
                                    selected.remove(track.id);
                                  }
                                }),
                        );
                      },
                    ),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: saving ? null : () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: saving
                  ? null
                  : () async {
                      update(() {
                        saving = true;
                        error = null;
                      });
                      try {
                        await provider.savePlaylist(
                          name,
                          selected,
                          previousName: existing,
                        );
                        if (context.mounted) Navigator.pop(context);
                      } catch (failure) {
                        if (!context.mounted) return;
                        update(() {
                          saving = false;
                          error = failure is FormatException
                              ? failure.message.toString()
                              : 'Could not save the playlist. Try again.';
                        });
                      }
                    },
              child: Text(saving ? 'Saving…' : 'Save playlist'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _play(BuildContext context, String name) async {
    try {
      await provider.playPlaylist(name);
    } on PlatformException catch (error) {
      if (context.mounted)
        _message(context, error.message ?? 'A track could not be opened.');
    } on MissingPluginException {
      if (context.mounted)
        _message(context, 'Playlist playback is available in the Android app.');
    } on StateError catch (error) {
      if (context.mounted) _message(context, error.message);
    }
  }

  Future<void> _remove(BuildContext context, String name) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Remove playlist?'),
        content: Text(
          'Remove “$name” from Library. Your audio files will stay in Downloads.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Remove'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await provider.removePlaylist(name);
    } catch (_) {
      if (context.mounted) _message(context, 'Could not remove this playlist.');
    }
  }

  void _message(BuildContext context, String text) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Wrap(
        spacing: 12,
        runSpacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        alignment: WrapAlignment.spaceBetween,
        children: [
          Text('Playlists', style: Theme.of(context).textTheme.titleMedium),
          OutlinedButton.icon(
            onPressed: () => _edit(context),
            icon: const Icon(Icons.playlist_add_rounded),
            label: const Text('Create playlist'),
          ),
        ],
      ),
      for (final name in provider.playlists.keys) _playlist(context, name),
    ],
  );

  Widget _playlist(BuildContext context, String name) {
    final count = provider.tracksForPlaylist(name).length;
    return Material(
      type: MaterialType.transparency,
      child: ListTile(
        contentPadding: EdgeInsets.zero,
        leading: IconButton(
          icon: const Icon(Icons.play_circle_outline_rounded),
          tooltip: 'Play $name',
          onPressed: count == 0 ? null : () => _play(context, name),
        ),
        title: Text(name),
        subtitle: Text(count == 1 ? '1 track' : '$count tracks'),
        onTap: () => _edit(context, existing: name),
        trailing: PopupMenuButton<String>(
          tooltip: 'Options for $name',
          itemBuilder: (_) => const [
            PopupMenuItem(value: 'edit', child: Text('Edit playlist')),
            PopupMenuItem(value: 'remove', child: Text('Remove playlist')),
          ],
          onSelected: (action) {
            if (action == 'edit') {
              _edit(context, existing: name);
            } else {
              _remove(context, name);
            }
          },
        ),
      ),
    );
  }
}
