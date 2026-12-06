# TurboSave Android

Flutter Android app with local yt-dlp/Python extraction and Android-managed downloads. Current source version: **1.5.7+17**.

Get the signed Restricted or Open APK for ARM32 and ARM64 from [GitHub Releases](https://github.com/The-Open-Source-Dev/TurboSave/releases). Open 1.5.7 installs over the signed Open 1.5.6 APK. The last published Restricted APK is 1.5.6. Older copies signed with a different key need a fresh install.

From 1.5.6 onward, open **Settings → About → Check for updates**. TurboSave checks GitHub when you tap the button. If a newer build for your edition is available, tap **Download APK**, open the downloaded file, and confirm the update in Android. The download stays in the browser and Android verifies the APK before installation. See [release readiness](RELEASE_READINESS.md) for device testing.

In 1.5.7, open **Settings → Downloads → Download location** to choose a writable folder in Android Files. The choice applies to new downloads, and **Use default** returns to `Downloads/TurboSave`. The lake photo used on Home and during setup is credited in [the asset notice](assets/images/welcome-lake-credit.txt).

Restricted and Open editions install side by side and support ARM 32-bit and ARM 64-bit phones. Restricted blocks identified YouTube/adult sources; Open has no such domain filter. Access permissions, DRM and source availability still apply. Share a text link, review details/quality, then explicitly start downloading. Browser previews cannot verify Android extraction, sharing or background behavior.

Adaptive HD support in the current source is limited to Android 10 or newer and direct HTTPS MP4 video tracks paired with compatible AAC audio tracks. Android downloads both parts, merges them locally, and saves one MP4 to the selected folder. Complete single-file formats remain available. Fragmented streams, DRM, sign-in-only media, unsupported codecs and other container combinations are not offered as merged choices. Adaptive merging still needs a transfer and playback check on a phone.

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

See the [historical recovery record](RECOVERY.md) for the origin of the Android source.
