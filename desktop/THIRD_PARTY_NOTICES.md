# Third-party software

The original TurboSave Desktop code is GPL-3.0-only. Third-party projects retain their own copyrights and licenses. Bundling does not relicense them.

| Component | Role | Upstream and license |
| --- | --- | --- |
| Electron 45.0.0 | Desktop runtime | https://github.com/electron/electron — MIT plus Chromium/Node and other notices included by Electron |
| yt-dlp 2026.10.26 | Media extraction and download | [Publisher release](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.10.26) and [binary notices](https://github.com/yt-dlp/yt-dlp/blob/2026.10.26/THIRD_PARTY_LICENSES.txt). Unlicense source, GPLv3+ combined executable. Downloaded from publisher. |
| FFmpeg / FFprobe 9.0.2 | Local merging, conversion and verification | [FFmpeg source](https://github.com/FFmpeg/FFmpeg/tree/946fcce07b), [Gyan release](https://github.com/GyanD/codexffmpeg/releases/tag/9.0.2). GPL-enabled essentials ZIP with its license. Downloaded from publisher. |
| Node.js 24.22.1 | JavaScript runtime for yt-dlp | [Node source and license](https://github.com/nodejs/node/tree/v24.22.1), [publisher distribution](https://nodejs.org/dist/v24.22.1/). MIT with third-party notices. Downloaded from publisher. |
| electron-builder / NSIS | Build and installer tools | https://github.com/electron-userland/electron-builder — MIT; https://nsis.sourceforge.io/License |

`engines.lock.json` records the exact downloader/runtime versions, checksums and publisher URLs. No external fonts, stock images or borrowed application artwork are used; the interface icon is original geometric artwork.

## Binary redistribution checklist

Distribute TurboSave's complete matching source, build scripts and license. Preserve the Electron runtime notices shipped beside the application. Starting in beta.6 the installer and portable package exclude external engines. First-launch setup downloads their pinned releases directly from the respective publishers. See the exact versions, hashes and source references in `engines.lock.json`.

For the first-run files, compute SHA-256 over the original executable or ZIP and compare with the lockfile. The same check applies to files supplied offline. For Electron, preserve the npm lockfile integrity record and the packaged `LICENSE.electron.txt` and `LICENSES.chromium.html`. NSIS contributes the installer and uninstaller stub under its upstream license. Review the linked component notices and matching source before redistributing separate engine binaries.
