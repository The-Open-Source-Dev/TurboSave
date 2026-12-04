# Windows 0.8.0-beta.8 release audit

Reviewed on December 4, 2026. [`desktop-v0.8.0-beta.8`](https://github.com/The-Open-Source-Dev/TurboSave/releases/tag/desktop-v0.8.0-beta.8) points to [`b323649`](https://github.com/The-Open-Source-Dev/TurboSave/commit/b32364995e938174c6fe2c95004a2b39ff0ff802). The source ZIP's SHA-256 matched the published checksum. GitHub's stored digests for the unsigned Windows x64 installer and portable app matched the same checksum list.

## Checks

| Check | Result |
| --- | --- |
| Source suite | GitHub Actions passed 136 tests with zero failures or skips, including the FFmpeg proxy challenge regression. |
| Windows packaging | GitHub Actions built both unsigned packages and passed its packaged checks for integrity configuration, tool setup, transfer recovery, and IPC. |
| Dependencies and credential patterns | The December 4 lockfile audit reported zero npm advisories. The repository's high-confidence credential scan passed. |
| Published EXEs | Checked GitHub's recorded digests. A clean-machine install of the published binaries and an installed-to-installed signed upgrade remain open. |

[Release commit CI](https://github.com/The-Open-Source-Dev/TurboSave/actions/runs/47078754046/attempts/1). The lockfile audit covers npm registry advisories. The standalone engines have separate [source and version records](DEPENDENCY_SOURCES.md).

## Source review

- The [loopback proxy](src/public-proxy.mjs) sends a Basic authentication challenge on HTTPS CONNECT. It authenticates the client before resolving and validating a destination. The FFmpeg regression uses the pinned executable and stops at destination validation.
- [Video Clipper](src/clip.mjs) validates the selected duration and format. The [download engine](src/engine.mjs) uses FFprobe to check the produced streams and duration before saving a completed clip. The new Instagram error uses fixed copy, with a [regression check](tests/core.test.mjs) for redaction.
- The [Electron main process](src/main.mjs) keeps the renderer sandboxed with context isolation on and Node integration off. Privileged IPC checks its sender against the local window and document. The packaged IPC test ran in CI.

## Open findings and checks

- **Preview cleanup failures are hidden.** Clipper preview cleanup catches failures without reporting them. Windows can leave a staging folder behind when another process holds a file open. The normal download path already shows a cleanup warning. Apply the same reporting to failed preview cleanup. See the `clipPreview` and download finalization paths in [the engine](src/engine.mjs).
- **Release signing and private reporting are pending.** The signed packaging and update path still needs a maintainer certificate, a pinned release key, and an end-to-end upgrade test. GitHub private vulnerability reporting is disabled. Use the [security policy](../SECURITY.md) to arrange a private channel.
- **Live source and clean-machine checks are open.** Verify both trim modes on a supported public video with audio, including playback and output position. Verify first launch and upgrade on a clean Windows 10/11 x64 profile. Optional Firefox YouTube session acceptance requires a separate authorized account test. [Release readiness](RELEASE_READINESS.md)
