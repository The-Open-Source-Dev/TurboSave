# TurboSave Android release readiness

Current source version is **1.5.5+15**, matching `pubspec.yaml` and the Android README. Android source is maintained in the `android/` folder of the combined TurboSave repository.

## Current source

The native Android bridge and editable Python extractor are present. Restricted and Open editions target ARM32 and ARM64 phones. Adaptive MP4 video plus AAC audio merging requires Android 10 or newer.

New transfers use DownloadManager through a private loopback relay. The relay connects to validated public IP addresses, verifies the original HTTPS hostname, and revalidates every redirect for the complete transfer. Remote source URLs and headers are encrypted with Android Keystore while waiting for a transfer. Thumbnails and favicons use the same pinned HTTPS transport through the native bridge, with byte and pixel limits.

Android 14+ runs the relay in a persisted user-initiated transfer job. Earlier Android versions use a foreground data-sync service and restore pending routes after boot. A download notification keeps the background work visible. The system can still stop work for network, memory or user actions; reopening TurboSave retries restoration. A failed transfer can be retried from Activity. Existing unfinished downloads from the earlier direct-connection implementation are stopped on upgrade and shown as failed with an explanation to retry. Completed media remains available.

The [1.5.4 release audit](docs/reports/2026-12-04-release-audit-1.5.4.md) records the previous release checks. The [November 27 validation report](docs/reports/2026-11-27-release-validation.md) records checks for `1.5.3+13`.

Video Clipper is available on Android 10 or newer for compatible direct MP4 with audio. Native trimming and queue integration are present. Cut points, audio sync and restart recovery still need testing on physical devices.

## Physical-device checks still required

The signed Open 1.5.5 APK installed successfully on a Samsung SM-M022G. The Restricted edition passed package and signing checks on the PC. The following checks are still pending:

- Check the Restricted install and both editions on ARM64. Test a future same-key upgrade that retains settings, history and completed media.
- Save real single-file video and audio. Confirm duration, sound, seek and playback in another player.
- On Android 10+, save separate MP4/AAC tracks and verify the merged file contains both streams.
- Background the app, turn the screen off, and check completion and the foreground notification. Exercise process death, relay restart, cancellation and retry.
- Test Wi-Fi-only downloads across Wi-Fi loss, mobile-data availability and reconnect, plus slow networks and expired source links.
- Test storage permissions on Android 7–9, low disk space, file open/share and cold/warm share intents.
- Verify the loopback cleartext exception on supported Android versions and confirm remote cleartext and private destinations remain blocked.
- Test thumbnail redirects, corrupt/oversized images and thumbnail failures without blocking download selection.

PC source tests and a successful APK build cannot close these checks.

## Publication

APK distribution requires a newly built signed release and its exact source and hashes. Google Play additionally requires a signed AAB, developer identity, support contact, public privacy policy and store-policy review. Signing configuration and keys remain outside source control. The Open and Restricted editions need separate distribution decisions.

Earlier signed `1.5.2+12` APK checks are recorded in [the November 3 report](docs/reports/2026-11-03-release-1.5.2.md). Those results describe that earlier package.

## Historical records

[Recovery](RECOVERY.md), [pipeline audit](PIPELINE_AUDIT.md) and [repair report](REPAIR_REPORT.md) retain their original milestone evidence. The recovered `1.4.1+9` version and missing-native-layer descriptions belong to that historical recovery stage.
