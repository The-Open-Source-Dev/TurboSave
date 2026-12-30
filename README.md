# TurboSave

<p align="center"><img src="docs/images/turbosave-preview.gif" width="1120" alt="TurboSave for Windows and Android. Animated preview of the desktop download screen and Android home screen."></p>

**Save videos and audio for offline playback.** Paste a link, pick a format and quality, and save the file on your device. TurboSave is free and open source. No TurboSave account required.

[Official TurboSave website](https://turbosave-app.pages.dev/)

**[Download for Windows](https://github.com/The-Open-Source-Dev/TurboSave/releases/download/desktop-v0.8.3/TurboSave-Desktop-0.8.3-setup.exe)** · [Portable Windows app](https://github.com/The-Open-Source-Dev/TurboSave/releases/download/desktop-v0.8.3/TurboSave-Desktop-0.8.3-portable.exe) · [Android APKs](https://github.com/The-Open-Source-Dev/TurboSave/releases/tag/android-v1.5.8)

## Get TurboSave

| Platform | Published version | What’s available |
| --- | --- | --- |
| **Windows 10/11 x64** | `0.8.3` | [Installer, portable app, source, and checksums](https://github.com/The-Open-Source-Dev/TurboSave/releases/tag/desktop-v0.8.3) |
| **Android Open** | `1.5.8+18` | [Open APK](https://github.com/The-Open-Source-Dev/TurboSave/releases/download/android-v1.5.8/TurboSave-Open-1.5.8.apk) · [Build instructions](android/README.md) |
| **Android Restricted** | `1.5.8+18` | [Restricted APK](https://github.com/The-Open-Source-Dev/TurboSave/releases/download/android-v1.5.8/TurboSave-Restricted-1.5.8.apk) |

The Windows executables are unsigned. First-time setup needs internet to download and verify the required tools. The Android APKs are signed for this public release. An older APK signed with a different key requires a fresh install.

Current source versions are Windows `0.8.3` and Android `1.5.8+18`.

## What you can do

- **Windows** — Choose a save folder per download, queue multiple links, or preview a public YouTube playlist and pick the videos you want. Pause and resume supported downloads. Check for possible duplicate videos before starting the full download. Use Video Clipper to save a selected section.
- **Android** — Share a link from another app or paste it into TurboSave. Review available formats and quality, then find your saved media in the local library. Video Clipper supports compatible MP4 files on Android 10 or newer.

<details>
<summary>View full-size app screenshots</summary>

**Windows**

![TurboSave Windows download screen with save destination, link input and format search](docs/images/windows-source-ui.png)

**Android**

<img src="docs/images/android-source-ui.png" alt="TurboSave Android home screen with link input and Library tab" width="280">

These previews show example data.

</details>

Available formats and qualities depend on the source. Sign-in, DRM and site restrictions can affect availability. Save only media you have permission to download. TurboSave Web is maintained separately.

## Previous release audits

- [Windows 0.8.0-beta.8](desktop/RELEASE_AUDIT-0.8.0-beta.8.md)
- [Android 1.5.4+14](android/docs/reports/2026-12-04-release-audit-1.5.4.md)

## Build from source

```sh
git clone https://github.com/The-Open-Source-Dev/TurboSave.git
cd TurboSave
```

<details>
<summary>Windows build · Node.js 24 and Electron</summary>

```powershell
cd desktop
npm ci
npm run tools:prepare
npm test
npm run build
```

See the [Windows build guide](desktop/BUILD_GUIDE.md) and [dependency source review](desktop/DEPENDENCY_SOURCES.md).

</details>

<details>
<summary>Android build · Flutter and Android SDK</summary>

```powershell
cd android
flutter pub get
flutter analyze --no-pub lib test
flutter test --no-pub
```

See the [Android build instructions](android/README.md) for the APK build and local signing setup.

</details>

## Contributing

[The-Open-Source-Dev](https://github.com/The-Open-Source-Dev) maintains this repository. Windows development previously used a standalone desktop repository. The current Windows source lives in [desktop/](desktop/). Individual contributions are recorded in the Git history.

[Report a bug](https://github.com/The-Open-Source-Dev/TurboSave/issues) with the platform, version, and steps to reproduce it. Remove private links and local file paths from examples. Follow the [security reporting instructions](SECURITY.md) for vulnerabilities.

[Windows contribution guide](desktop/CONTRIBUTING.md) · [Android contribution guide](android/CONTRIBUTING.md) · [GPL-3.0-only license](LICENSE)

Third-party components keep their own licenses and notices in each platform folder.

### Acknowledgments

Thanks to everyone who contributes code, tests the apps, or reports issues. TurboSave’s maintainer used OpenAI’s ChatGPT and Codex to help develop features, debug issues, test builds, and write documentation. [ChatGPT](https://chatgpt.com/overview/) · [OpenAI Codex](https://openai.com/codex/)
