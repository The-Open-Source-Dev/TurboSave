# TurboSave Android

Flutter Android app with local yt-dlp/Python extraction and Android-managed downloads. Current source version: **1.5.5+15**. Original recovery files are preserved in `_private-backups/`; current source includes repairs and a reconstructed native bridge.

The [Android 1.5.5 release](https://github.com/The-Open-Source-Dev/TurboSave/releases/tag/android-v1.5.5) improves download tracking after a storage-write failure, restores supported public source links in Library, and limits gallery image decoding. The release includes signed Restricted and Open APKs for ARM32 and ARM64. If an older copy was signed with a different key, Android requires a fresh install of this release. See [release readiness](RELEASE_READINESS.md) for device testing.

Restricted and Open editions install side by side and support ARM 32-bit and ARM 64-bit phones. Restricted blocks identified YouTube/adult sources; Open has no such domain filter. Access permissions, DRM and source availability still apply. Share a text link, review details/quality, then explicitly start downloading. Browser previews cannot verify Android extraction, sharing or background behavior.

Adaptive HD support in the current source is limited to Android 10 or newer and direct HTTPS MP4 video tracks paired with compatible AAC audio tracks. Android downloads both parts, merges them locally, and publishes one MP4 under `Downloads/TurboSave`. Complete single-file formats remain available. Fragmented streams, DRM, sign-in-only media, unsupported codecs and other container combinations are not offered as merged choices. Adaptive merging still needs a transfer and playback check on a phone.

Downloads pass through a local relay that checks public addresses, TLS hostnames and redirects. Preview artwork uses the same native transport. Android 14 and newer use a user-initiated transfer job. Earlier releases use a foreground service. Retry any unfinished direct downloads carried over from older builds.

Video Clipper requires Android 10 or newer and a direct MP4 with H.264 video, AAC audio and byte-range support. Fast Trim starts at a nearby keyframe. Accurate Trim uses the device encoder and can fail at qualities it cannot encode.

From this folder with the matching Flutter SDK:

```powershell
flutter pub get
flutter analyze --no-pub lib test
flutter test --no-pub
python -m unittest discover -s test -p '*test.py' -v
powershell.exe -NoProfile -File scripts/build-apks.ps1 -Variant both
```

The Windows build script requires the configured local SDK, JBR, Python 3.11 build host and private signing configuration outside the repository. No downloader API key or server is required. [Source provenance](SOURCE_ORIGIN.md) documents how the source and license were recovered.

Original APKs and recovery archives are in `_private-backups/`, excluded from Git. Do not publish them as a new rebuilt release. Keep the existing font and dependency license notices.
