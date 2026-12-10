# Security and privacy

TurboSave Desktop downloads locally through yt-dlp and FFmpeg. Public downloads do not require downloader API keys, a VPS or a TurboSave account. Optional YouTube and Instagram sessions are described below. History, settings, duplicate-file hashes and file locations are stored on this PC. Source sites still receive normal network requests.

## Optional account connections

Settings → Account connections presents a privacy and account-risk notice before showing the provider's sign-in page. Each sign-in window uses a separate in-memory Electron partition with HTTPS host restrictions, sandboxing, context isolation and web security. Remote content has no Node access or preload bridge. The window clears browser storage and cache when saved or closed. The native **Save session** menu action queries only the chosen domain's cookies. The browser partition and password field contents are separate from the app's saved session.

TurboSave encrypts YouTube and Instagram sessions separately with Electron safeStorage under the current Windows account. The app has no session server, telemetry or developer access to cookies. The relevant site receives its own cookies during authenticated requests. Cookie values stay out of renderer IPC, history, diagnostics and command-line arguments. A single yt-dlp command receives a temporary Netscape cookie file in the app profile with mode `0o600`. Windows file access is governed by the profile's filesystem permissions. TurboSave deletes the jar in `finally` and cleans leftovers on startup. **Disconnect** removes the encrypted session from this PC. Malware already running as the same Windows user can access data available to that user.

Google may reject embedded sign-in. The optional Firefox path still asks for native consent and reads only YouTube cookies from the selected regular profile in the standard Firefox directory. Firefox imports can refresh once from that profile after a challenge. Continued YouTube verification failures pause the affected playlist. Instagram post details can be fetched with a saved session. TurboSave rejects known private, restricted and DRM-protected content. If metadata omits visibility, it verifies that an anonymous request can see the same post or carousel entry before offering it for download. A signed-in account used with a downloader may violate the provider's terms and can trigger temporary locks or suspension. Platform sign-in, verification and access decisions remain with the provider.

The main interface uses a sandboxed Electron renderer with context isolation, no Node access, local content and a narrow preload bridge. Public-source validation and a DNS-pinned proxy reject private network destinations. Download commands use fixed argument arrays and do not invoke a shell. Engine updates use official release endpoints and SHA-256 verification.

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
