# Security and privacy

TurboSave Desktop downloads locally through yt-dlp and FFmpeg. Public downloads do not require downloader API keys, a VPS or a TurboSave account. Optional YouTube session access is described below. History, settings, duplicate-file hashes and file locations are stored on this PC. Source sites still receive normal network requests.

## Optional YouTube connection

Settings → YouTube connection opens a guide for signing in in Firefox. A native permission prompt appears before copying a session. Only cookies for `youtube.com` and its subdomains in the selected regular Firefox profile are queried, read-only; other sites, container sessions and passwords are excluded. Chrome/Edge cookie encryption is not disabled or bypassed. Custom Firefox profiles outside the standard Firefox folder are currently unsupported.

The session is optional, encrypted with Electron safeStorage/Windows DPAPI in the app profile, and never placed in history, diagnostics, source archives or release files. DPAPI protects against other Windows users; it does not protect against malware already running as the same user. During a YouTube engine request a temporary Netscape cookie file is required in the private app profile; it is removed in `finally`, with startup cleanup after interruption. It is not written into the download folder. Cookie values are never passed through renderer IPC or command-line arguments.

Only explicit HTTPS YouTube/youtu.be requests use the session. The native consent prompt authorizes refreshing YouTube cookies from the same Firefox profile when needed, until Disconnect. A rejected/expired session gets at most one refresh and authenticated retry; unchanged cookies are not retried. Continued verification failures suspend authenticated attempts and pause the affected playlist, preserving later entries. Reconnect after completing verification, then resume or retry; Disconnect removes TurboSave's copy and leaves Firefox signed in. Connection/Disconnect requires idle engines. No Google login form is hosted inside Electron. An account can still be challenged or restricted by YouTube; remembering cookies does not guarantee access. Automated tests use synthetic cookies, not a personal account.

The interface uses a sandboxed Electron renderer with context isolation, no Node access, no remote content and a narrow preload bridge. Public-source validation and a DNS-pinned proxy reject private network destinations. Download commands use fixed argument arrays and do not invoke a shell. Engine updates use official release endpoints and SHA-256 verification.

Missing-engine repair downloads into TurboSave's own data directory, without modifying system tools. Archives are unpacked by selecting only bounded, uniquely matched binary entries into generated destinations, not by extracting arbitrary archive paths. Every selected engine is verified before execution, including version probes. Bundled expectations live inside app.asar. Each unchanged engine is fully hashed once per session; subsequent checks compare identity, size, modification/change times and path containment. Changed files are rehashed; redirected files/directories are rejected. yt-dlp's companion engines are checked before extraction/downloads too. Packaging fails if bundled engines differ from the trusted manifest generated from publisher-verified archives.

Normal upgrades require a click and cannot replace a running engine. Daily publisher metadata checks are enabled by default and can be disabled in Settings. An altered yt-dlp cache file is quarantined rather than executed. Updated FFmpeg/Node records are checked again at startup, and rollback uses the same execution verification gate.

Version-2 local state stores playlist selections separately from the bounded working-job history. Groups restore paused after an app restart. Thumbnail bytes stay in the transient metadata cache; preview failures are independent of format/download selection.

Production Electron fuses disable RunAsNode, NODE_OPTIONS and CLI inspection. Only app.asar loads, with its header hash pinned in the executable and content integrity enforced at runtime. Child processes use absolute executable paths, fixed argument arrays, shell=false, a reduced environment and controlled working directories. PowerShell/taskkill resolve through absolute Windows system paths. The loopback proxy requires random per-session credentials, bounds connections and does not forward proxy credentials to source sites. Preview byte/time/redirect limits are supplemented by raster pixel limits before native decoding. Local output probes allow only file/pipe protocols. Cleanup refuses redirected working folders and checks ownership before deletion.

Diagnostics export saves only versions, platform, readiness flags and job status counts. It never uploads anything or includes source links, titles, filenames, local paths or raw errors. Exporting is voluntary and uses a Save dialog.

## Release authentication and boundaries

Desktop update discovery links to the canonical GitHub release page. In-app installation additionally requires Ed25519-signed metadata matching an embedded maintainer public key, the repository, the release version and the expiry. TurboSave checks the installer size and SHA-256 before handing it to Windows Setup after native confirmation. With the current empty trust store, use the release page. Tool repair checks pinned publisher hashes during first setup. Engine updates trust the publisher's HTTPS and checksum metadata.

Saved tool hashes are in the user's writable profile. They detect corruption and changed binaries, but are not an independent trust anchor against malware able to rewrite both binaries and records. ASAR integrity and hashes do not replace Windows code signing, OS permissions or antivirus. FFmpeg, yt-dlp and Node are separate processes outside the renderer sandbox. A hostile administrator or already-compromised user account is outside this application's protection boundary.

Keep the app, bundled engines and Windows updated. Media parsers are third-party software; these safeguards do not guarantee that every source or file is safe. The beta is unsigned. A trusted Authenticode certificate/service and a privately provisioned release key remain maintainer setup tasks; see SIGNING.md. Clean-machine validation remains separate from local automated checks.

Windows CI runs npm advisory checks, high-confidence secret scanning, and packaged checks. Review native-engine advisories separately.

Follow the [repository's private reporting procedure](../SECURITY.md). Ordinary bugs can be filed in Issues after redacting personal data.
