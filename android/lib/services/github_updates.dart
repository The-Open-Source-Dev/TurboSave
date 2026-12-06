import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

class GitHubUpdates {
  static const _channel = MethodChannel('turbosave/updates');
  static const _repo = 'The-Open-Source-Dev/TurboSave';
  static final _version = RegExp(
    r'^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$',
  );

  static int? _versionOrder(String version) {
    final match = _version.firstMatch(version);
    if (match == null || match.end != version.length) return null;
    return int.parse(match[1]!) * 1000000000000 +
        int.parse(match[2]!) * 1000000 +
        int.parse(match[3]!);
  }

  static Future<({String installed, String edition, String? available})?>
  check() async {
    final app = await _channel.invokeMapMethod<String, String>('releaseInfo');
    if (app == null) return null;
    final installed = app['version']!;
    final edition = app['edition']!;
    final installedOrder = _versionOrder(installed);
    if (installedOrder == null ||
        (edition != 'Open' && edition != 'Restricted')) {
      throw const FormatException('Invalid installed release information.');
    }

    final client = http.Client();
    try {
      final payload = await _fetchReleases(client)
          .timeout(const Duration(seconds: 12));
      var highest = installedOrder;
      String? available;
      for (final release in payload) {
        if (release is! Map || release['draft'] != false) continue;
        final tag = release['tag_name'];
        if (tag is! String || !tag.startsWith('android-v')) continue;
        final version = tag.substring('android-v'.length);
        final order = _versionOrder(version);
        if (order == null || order <= highest) continue;
        final file = 'TurboSave-$edition-$version.apk';
        final url = 'https://github.com/$_repo/releases/download/$tag/$file';
        final assets = release['assets'];
        if (assets is! List ||
            !assets.any(
              (asset) =>
                  asset is Map &&
                  asset['name'] == file &&
                  asset['state'] == 'uploaded' &&
                  asset['size'] is int &&
                  (asset['size'] as int) > 0 &&
                  asset['browser_download_url'] == url,
            )) {
          continue;
        }
        highest = order;
        available = version;
      }
      return (installed: installed, edition: edition, available: available);
    } finally {
      client.close();
    }
  }

  static Future<List<dynamic>> _fetchReleases(http.Client client) async {
    final request =
        http.Request(
            'GET',
            Uri.https('api.github.com', '/repos/$_repo/releases', {
              'per_page': '30',
            }),
          )
          ..followRedirects = false
          ..headers['Accept'] = 'application/vnd.github+json';
    final response = await client.send(request);
    if (response.statusCode != 200) {
      throw StateError('GitHub release lookup failed.');
    }
    final bytes = <int>[];
    await for (final chunk in response.stream) {
      if (bytes.length + chunk.length > 1024 * 1024) {
        throw const FormatException('GitHub release list is too large.');
      }
      bytes.addAll(chunk);
    }
    final value = jsonDecode(utf8.decode(bytes));
    if (value is! List) {
      throw const FormatException('Invalid GitHub release list.');
    }
    return value;
  }

  static Future<void> openDownload(String version) =>
      _channel.invokeMethod<void>('openDownload', version);
}
