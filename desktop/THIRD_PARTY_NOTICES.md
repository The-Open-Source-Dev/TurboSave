# Third-party software

The original TurboSave Desktop code is GPL-3.0-only. Third-party projects retain their own copyrights and licenses. Bundling does not relicense them.

| Component | Role | Upstream and license |
| --- | --- | --- |
| Electron 45.0.0 | Desktop runtime | https://github.com/electron/electron — MIT plus Chromium/Node and other notices included by Electron |
| yt-dlp 2026.12.06 | Media extraction and download | [Pinned source](https://github.com/yt-dlp/yt-dlp/tree/2026.12.06), [publisher release](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.06) and [binary notices](https://github.com/yt-dlp/yt-dlp/blob/2026.12.06/THIRD_PARTY_LICENSES.txt). Unlicense source and GPLv3+ combined executable. |
| FFmpeg / FFprobe 9.1 | Local merging, conversion and verification | [Gyan publisher release](https://github.com/GyanD/codexffmpeg/releases/tag/9.1). The GPL-enabled essentials ZIP includes the build’s license and source information. |
| Node.js v24.24.0 | JavaScript runtime for yt-dlp | [Upstream repository](https://github.com/nodejs/node), [pinned source and license](https://github.com/nodejs/node/tree/v24.24.0) and [publisher distribution](https://nodejs.org/dist/v24.24.0/). MIT with third-party notices. |
| electron-builder / NSIS | Build and installer tools | https://github.com/electron-userland/electron-builder — MIT; https://nsis.sourceforge.io/License |

`engines.lock.json` records the exact downloader/runtime versions, checksums and publisher URLs. No external fonts, stock images or borrowed application artwork are used; the interface icon is original geometric artwork.

## Binary redistribution checklist

Distribute TurboSave's complete matching source, build scripts and license. Preserve the Electron runtime notices shipped beside the application. Starting in beta.6 the installer and portable package exclude external engines. First-launch setup downloads their pinned releases directly from the respective publishers. See the exact versions, hashes and source references in `engines.lock.json`.

For the first-run files, compute SHA-256 over the original executable or ZIP and compare with the lockfile. The same check applies to files supplied offline. For Electron, preserve the npm lockfile integrity record and the packaged `LICENSE.electron.txt` and `LICENSES.chromium.html`. NSIS contributes the installer and uninstaller stub under its upstream license. Review the linked component notices and matching source before redistributing separate engine binaries.
