# Android validation — 27 November 2026

Scope is source version 1.5.3+13. This update adds root CI configuration to the combined repository, implements checked full Android transfer connections and native previews, and corrects the current release documentation.

## Implemented

- The root GitHub Actions workflow configures Windows tests/packaging, Flutter analysis/tests, Python tests and both native Kotlin flavors. Nested desktop workflows are historical standalone-repository configuration.
- PublicHttpStream is shared by preflight, complete relay transfers and previews. It pins validated DNS addresses, verifies TLS hostnames and validates each redirect. Cross-host redirects drop cookies, authorization and referrer headers.
- DownloadManager receives private loopback routes. Android 14+ uses a persisted user-initiated job; earlier versions use a foreground service with boot restoration. The relay retains encrypted source/header records and supports ranges. Unknown-length responses are re-chunked and receive a terminating chunk only after a clean upstream completion. Adaptive merging is synchronized across the activity and service.
- Source artwork uses bounded native image bytes. Failed previews retain local fallback artwork.
- Unfinished legacy direct transfers are stopped and require explicit retry through the checked transport. Completed files remain available.
- Recovery and earlier audit documents are labelled historical. Current release readiness consistently identifies 1.5.3+13.

## PC checks

| Check | Result |
| --- | --- |
| Root workflow syntax (`actionlint 1.7.12`) | Passed; shellcheck/pyflakes were unavailable and disabled. |
| Delegated Windows `npm test` and unsigned directory build | 120 tests passed; directory build passed. No Windows application source changed in this patch. |
| Windows secret scan | Passed high-confidence patterns; not proof that no secret exists. |
| Windows `npm audit --audit-level=high` | Passed the high-severity gate; six moderate build-dependency advisories remain. |
| Flutter analysis (`flutter analyze --no-pub`) | Passed without issues. |
| Flutter tests (`flutter test --no-pub`) | 200 passed. |
| Open edition policy/variant tests | Two passed with `--flavor unrestricted --dart-define=EXPECT_OPEN=true`. |
| Python (`python -m unittest discover -s test -p '*_test.py'`) | 47 passed. |
| Restricted native JVM tests | 75 passed; one opt-in live-network probe skipped. |
| Open native JVM tests | 75 passed; one opt-in live-network probe skipped. |
| Open debug APK build | Passed through Flutter; APK signature verification passed. Includes ARM32 and ARM64. |

### Test package

Built with `flutter build apk --debug --flavor unrestricted --no-pub --build-name=1.5.3 --build-number=13`.

- Output: `build/app/outputs/flutter-apk/app-unrestricted-debug.apk` (151,631,699 bytes).
- Package: `com.turbosave.mobile.open.test`, version `1.5.3-test`, code `13`.
- Minimum Android API 24; target/compile API 36; `armeabi-v7a` and `arm64-v8a` included.
- Signed with the Android debug certificate; verified using SDK `apksigner verify` and `aapt dump badging`.
- SHA-256: `e4bfdde3ac2ae5578b4e9db8a259fa2c7c25741e17995f2ad215bd6ea52d8971`.

The separate `.test` package permits testing alongside the installed release. The initial direct Gradle assembly used its default version metadata; the final Flutter build above corrected it to match the source. This test APK is not a public release artifact.

Native verification uses `:app:testUnrestrictedDebugUnitTest :app:testRestrictedDebugUnitTest` with Java 21 and the app's Python 3.11 build interpreter. On this PC, the inherited Gradle cache points at an unavailable D: drive; the verification process used `%USERPROFILE%\.gradle` and the existing SDK under `%LOCALAPPDATA%\TurboSaveBuildTools\android-sdk`. No global environment settings were changed.

An incomplete generated Flutter test asset bundle caused `ink_sparkle.frag` failures on the first reruns. Renaming the generated cached asset manifest forced Flutter to rebuild both framework shaders; the final full suite passed. The production theme and test assertions were retained.

The new regression tests exercise complete bodies beyond the preflight prefix, chunked framing, truncated bodies, ambiguous content lengths, redirect revalidation, cross-host credential removal, changed DNS addresses, and native-image fallback/reload behavior. These are source/JVM/widget checks, not Android platform integration tests.

The root workflow becomes active after the changed source is pushed to GitHub. No hosted CI execution or public release is established by these local results.

## Pending device and publication checks

No phone or emulator was attached. The maintainer selected PC checks and recording physical-device testing as pending. Installation/update, complete real transfers, background service restart, Wi-Fi transitions, low storage, Android DownloadManager loopback policy, adaptive merge/playback and ARM32/ARM64 device coverage remain unverified for this source.

No new release-signed APK or AAB was built or approved for publication by this report. Existing beta downloads are earlier builds. The debug-signed test APK above still requires the listed device checks.
