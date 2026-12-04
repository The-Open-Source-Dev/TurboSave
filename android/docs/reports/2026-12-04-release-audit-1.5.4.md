# Android 1.5.4 release audit

Reviewed on December 4, 2026. The Android source release is version `1.5.4+14`, tagged [`android-v1.5.4-source`](https://github.com/The-Open-Source-Dev/TurboSave/releases/tag/android-v1.5.4-source) at [`b323649`](https://github.com/The-Open-Source-Dev/TurboSave/commit/b32364995e938174c6fe2c95004a2b39ff0ff802). The ZIP's SHA-256 matched the published checksum. The release contains source and checksums only.

## Checks

| Check | Result |
| --- | --- |
| Flutter analysis and widgets | GitHub Actions passed analysis, 203 Flutter tests and two Open-edition policy checks. |
| Python extractor | GitHub Actions passed 47 tests. |
| Restricted and Open native JVM suites | Both passed on the [GitHub Actions rerun](https://github.com/The-Open-Source-Dev/TurboSave/actions/runs/47078754046/job/145019421996). Gradle completed `:app:testRestrictedDebugUnitTest` and `:app:testUnrestrictedDebugUnitTest`. |
| Signed APK or AAB and Android device testing | No signed package or device test in this audit. |

[Release commit CI](https://github.com/The-Open-Source-Dev/TurboSave/actions/runs/47078754046). The first attempt stopped before the JVM tests when Maven Central returned HTTP 429 during Kotlin dependency resolution.

## Source review

- The [native relay](../../android/app/src/main/kotlin/com/turbosave/videodownloader/DownloadRelayService.kt) registers downloads with Android DownloadManager over loopback. [PublicHttpStream](../../android/app/src/main/kotlin/com/turbosave/videodownloader/PublicHttpStream.kt) connects to a validated address, verifies the TLS hostname and checks each redirect. It strips cookies, authorization and referrer headers on hostname changes. JVM tests cover redirect handling and incomplete or ambiguous HTTP responses.
- The [clip reader](../../android/app/src/main/kotlin/com/turbosave/videodownloader/VideoClip.kt) checks requested byte ranges, duration, and H.264/AAC tracks. [Accurate Trim](../../android/app/src/main/kotlin/com/turbosave/videodownloader/AccurateClip.kt) also checks the encoded duration and dimensions. The JVM tests cover range and duration validation. Android's encoder and media muxer still need on-device checks.
- [Verified artwork](../../lib/widgets/verified_image.dart) uses native image bytes and falls back when a preview fails. Widget tests cover failure and reload.

## Open finding

**Clip preparation failures can lose their cause.** The relay returns a generic HTTP 503 for failures before it sends headers. That includes a source without byte-range support and a device encoder that cannot produce the selected quality. Activity can display Android's numeric DownloadManager failure code, leaving the user without the reason or a suitable fallback. Retain a sanitized failure reason per download and surface it in Activity. This finding comes from the relay and [native snapshot mapping](../../android/app/src/main/kotlin/com/turbosave/videodownloader/MainActivity.kt).

## Device checks still open

Test a fresh install and an upgrade on ARM32 and ARM64. Check Fast Trim and Accurate Trim for cut points, sound, and dimensions. Check share-to-download, adaptive merging, Wi-Fi changes, low storage, and background download recovery on both sides of Android 14's transfer-job boundary. [Release readiness](../../RELEASE_READINESS.md) lists the full device checks.
