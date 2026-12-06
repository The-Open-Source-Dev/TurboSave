# How TurboSave Desktop is built

TurboSave Desktop is a Windows app made with **Electron** and plain HTML, CSS and JavaScript. The packaged app fetches its media tools on first launch. Users need internet for setup.

## What each part does

| Part | Job |
| --- | --- |
| `ui/` | Independent Single/Batch/Playlist workspaces, destinations, tutorial, progress and duplicate warnings |
| Electron main process | Native folder picker, local settings, queue, safe file access and starting the media tools |
| Isolated preload | A small bridge exposing only specific actions to the interface |
| yt-dlp | Fetches source information and downloads the selected streams directly to this PC |
| FFmpeg | Combines video and audio, converts MP3/thumbnails, and decodes local frames for duplicate comparisons |
| FFprobe | Checks that output files contain the requested video/audio streams and reads duration |
| App-managed Node.js | Supports yt-dlp's JavaScript processing when a source requires it |
| electron-builder / NSIS | Packages the app into a portable executable and a per-user Windows installer |

## What happens when somebody uses it

1. The workspace opens while TurboSave verifies its tools locally. If a required tool is missing, setup shows progress and offers Retry if it fails. Once the tools are ready, first-time onboarding asks for a download folder.
2. A pasted public HTTPS link is checked by yt-dlp on the PC. Available formats, duration, views, creator and other reported metadata are returned to the interface. The main process fetches a bounded thumbnail preview; a failed preview does not block formats. File-size estimates use source bytes or duration and bitrate, adding both tracks for merged video.
3. A single item enters the queue immediately. A bulk item stays in the review list with its chosen quality until **Download batch** is pressed.
4. The app checks saved source identities before adding/downloading the item. New or unknown reuploads require a content check after downloading into a temporary staging folder.
5. FFprobe verifies the output. Duplicate checks compare exact file hashes and, for videos, duration plus five small frame signatures. A possible match pauses the job for a decision.
6. The app keeps the existing file, or saves a new copy with a unique filename. It does not overwrite the original file.
7. The final chosen output is placed with an exclusive same-volume link where supported, or an exclusive copy as fallback. The job's own temporary streams and partial files are removed after completion, failure or cancellation. Paused/interrupted parts intentionally remain for resume. For an MP4 With sound choice, FFprobe must confirm both video and audio before the file is saved. Separate Audio and Thumbnail choices remain available.

Playlist entries are persisted separately from working-job history and resolve formats just before transfer. Engine repair/updates live under the application's user-data directory and never replace the user's system tools. Publisher metadata checks run in the background once a day by default. yt-dlp and FFmpeg update notices offer Install update and Later.

The website and VPS are not involved in this Windows download flow. File hashes, frame signatures, the queue and history stay on this PC. The selected media source still receives normal download requests and sees the PC's public IP.

## Reproduce a Windows build

From this folder, using Node.js 24 LTS and npm:

```powershell
npm ci
npm run tools:prepare
npm test
npm run build
```

Allow at least 3 GB of free disk space. `tools:prepare` verifies the publisher SHA-256 hashes listed in `engines.lock.json` before using the downloaded engines. The original app source is covered by GPLv3, with separate notices and source obligations for bundled third-party components.

Build outputs go into `release/` as `TurboSave-Desktop-<version>-portable.exe` and `TurboSave-Desktop-<version>-setup.exe`. The installer folder is separate from the media download folder chosen on first launch.

The official logo is `build-resources/icon.png`, with multi-size Windows icons in `icon.ico`. Windows resource editing stays enabled so the actual executable and shortcuts use TurboSave's icon; unsigned development builds disable signing separately. The signed build overrides that setting only when signing credentials are supplied.

The app source and matching build scripts can be archived with:

```powershell
powershell.exe -NoProfile -File scripts/package-source.ps1
```

Current test builds are unsigned. Generating a build does not publish it to GitHub. A public release still needs the redistribution/source checklist in `THIRD_PARTY_NOTICES.md` and a clean-PC installation check.

## Security builds and verification

`tools:prepare` re-extracts binaries from checksum-verified publisher archives and writes `build-resources/engines-manifest.json`. Review that manifest with lock-file changes. The packaging hook validates the manifest against the lockfile. The manifest is embedded inside integrity-checked app.asar. The build omits `vendor/`. Use `tools:prepare` for source runs and real-engine integration tests.

Run `node scripts/security-smoke.mjs --static-only` after the release build to check the Electron fuses, embedded ASAR hash, and absence of self-test files. Run `npm run build:self-test` followed by `pwsh -File scripts/test-windows-package.ps1` to check portable setup, download recovery, and IPC in a fresh test profile. Add `-IncludeInstaller` to run the same checks with the separately named test installer. The older bundled-engine tamper smoke requires a package containing those engines.

`npm run build:signed` fails without configured Authenticode credentials. `SIGNING.md` describes separate Ed25519 release metadata provisioning. No private signing material is included in the source or this beta.

## Set up download tools offline

On an internet-connected PC, download the three files from the publisher URLs in [engines.lock.json](engines.lock.json). Keep the original filenames, including the two ZIP archives. Transfer the folder and the matching TurboSave installer or portable app to the offline PC. In the download-tools setup panel or Settings, select **Use offline tool files** and choose the folder. If online setup is already in progress, wait for it to finish or restart TurboSave with the internet disconnected. TurboSave checks each missing tool file against the packaged SHA-256 before installing it. For a manual check, run `Get-FileHash -Algorithm SHA256 -LiteralPath <file>` and compare with the lockfile. The same installer supports online and offline tool setup.
