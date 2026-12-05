# Windows release readiness

Repository description: Free, open-source Windows media downloader with quality selection, playlists and local processing.

The 0.8.0-beta.9 release targets Windows 10/11 x64. Its installer and portable builds fetch standalone engines from their publishers during first setup. See the [beta.8 release audit](RELEASE_AUDIT-0.8.0-beta.8.md) for the previous release checks and [VALIDATION-0.8.md](VALIDATION-0.8.md) for earlier builds.

Required before public binary publication:

- Validate the optional YouTube connection manually with an explicitly authorized real account. Synthetic session checks verify handling and isolation, not YouTube acceptance. Current support is regular Firefox profiles in the standard Windows Firefox folder; no universal browser or no-verification guarantee.
- Package the matching TurboSave source, licenses and Electron notices. Review `DEPENDENCY_SOURCES.md` before distributing any optional binary bundle.
- Test the installer on a separate clean Windows account/device/VM with no Python, yt-dlp or FFmpeg on PATH; test upgrade preservation there. An isolated profile on this developer PC is not a clean machine.
- Decide whether to distribute the clearly labelled unsigned beta or obtain signing credentials. Do not tell users to disable antivirus or browser protection.
- Check the release draft, source/archive checksums and exact packaged verification reports. App update discovery reads `The-Open-Source-Dev/TurboSave` and only offers a newer `desktop-v<version>` release containing a matching Windows setup or portable executable. Source-only and Android releases are excluded.
- Review secret scan findings and distribution content. Runtime profiles, downloaded media, private keys and signing credentials do not belong in source/releases.
- Provision the Ed25519 release key and ship its pinned public record in a trusted build. Verify the signed installer update from that build to a newer version.
- Run the Windows CI job on GitHub and confirm the clean-runner smoke checks. Enable GitHub private vulnerability reporting if the maintainer approves, then update `SECURITY.md`.

This Windows security update does not rebuild Android, redeploy Web or change the live Telegram service. Local installation after validation is separate from public publication.
