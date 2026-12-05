# Windows desktop audit and release validation

For checks on beta.8, see the [0.8.0-beta.8 release audit](RELEASE_AUDIT-0.8.0-beta.8.md).

Baseline: combined repository `The-Open-Source-Dev/TurboSave`, default branch `main`, local source based on `31579fd` with existing worktree edits. The Android tree was excluded except for checking the named contributor document for exposure. The tested Windows package version remains `0.8.0-beta.6`; these local artifacts are distinct from the published beta.6.

## Findings and repairs

| Area | Evidence and cause | Repair and files | Status |
| --- | --- | --- | --- |
| Authenticode | Published packaging defaults to unsigned. The signed command existed without a release CI job or signature gate. | Protected manual Windows signing job in `../.github/workflows/ci.yml`; explicit nonpublishing builds in `scripts/build-signed.mjs` and `scripts/build.mjs`; instructions in `SIGNING.md`. Verify signatures and timestamps before creating signed update metadata. | BLOCKED for real signing. Maintainer certificate and protected environment secrets are required. |
| Verified app update | `UpdateService.check('app')` discovered release assets and only returned a browser link. The Ed25519 verifier was disconnected from app delivery. | `src/release-auth.mjs`, `src/updates.mjs`, `src/main.mjs`, `src/preload.cjs`, `ui/app.js` verify expiry, repository, version, signature, installer size and digest. Windows Setup opens after native confirmation. `scripts/sign-release.mjs` accepts the protected CI secret. | FIXED for tested signature and download gates. BLOCKED for a real installed-to-installed upgrade until a legitimate public key is pinned and two test versions exist. |
| Offline tools | First-run repair could only retrieve pinned files over HTTPS. | The setup panel and Settings can import the original publisher files from a folder chosen in a native dialog. SHA-256 is verified before install. See `BUILD_GUIDE.md`; code shares `UpdateService.repair` and existing managed-tool activation. | FIXED for corrupt-file rejection. Packaged result below. |
| Windows CI | The only artifact check was an unpacked directory build. On a clean checkout several engine tests skipped. | Existing Windows job prepares checksum-pinned tools, runs the test suite, builds NSIS and portable, checks packaged fuses and ASAR integrity, and runs the portable offline and installed online paths. `scripts/test-windows-package.ps1` and `scripts/security-smoke.mjs` provide local/CI checks. | NEEDS TESTING on GitHub's hosted runner. |
| Build dependencies | npm reported high-severity tar and critical cross-spawn advisories, plus minimatch advisories. These are development dependencies. | Updated `package-lock.json`; `package.json` pins patched tar and minimatch through overrides. Verified an actual Windows build with the updated dependency tree. | FIXED. npm audit returned zero advisories at audit time. |
| Dependency provenance | Historical bundled beta.5 records were mixed with the current publisher-download model. | `THIRD_PARTY_NOTICES.md`, `DEPENDENCY_SOURCES.md`, `BUILD_GUIDE.md` and `RELEASE_READINESS.md` identify the distribution model, source references, licenses and exact lockfile hashes. | PASS for documenting the current model. A separately redistributed engine bundle still needs complete matching-source review. |
| Ownership and attribution | Live default branch, canonical remote and About release link already use the current owner. The old desktop repository was found as a historical reference. | Added maintainer and repository history notes to `../README.md`. Kept the historical beta.5 reference in `DEPENDENCY_SOURCES.md`. | FIXED for current attribution and navigation. |
| Security reporting | GitHub API reported private vulnerability reporting disabled. Desktop docs incorrectly said it was enabled. The profile had no public email. | `../SECURITY.md` provides a single private-channel request process and `SECURITY.md` links to it. | FIXED for written instructions. Native GitHub private reporting requires a repository settings change. |
| Public tracking and exposure | GitHub listed no issues at audit time. The scoped documentation search found no personal Windows paths in current root or desktop docs. `../android/docs/plans/2026-10-30-mobile-bug-fixing-roadmap.md` matched internal-instruction indicators. | Prepared the issue drafts below. Flagged the Android document for separately scoped cleanup. | NEEDS TESTING for independent repository-wide exposure review. |

## Security boundaries and remaining validation

- The renderer uses context isolation, sandboxing, disabled Node integration, local CSP, denied permissions and a main-frame sender guard. The preload exposes explicit handlers. Engine arguments are built in the main process and tools are verified before launch.
- The public proxy pins resolved addresses. Thumbnail redirects are revalidated. Staging checks ownership and refuses redirected work folders. Optional browser session data is encrypted locally and scoped to YouTube. Package and test evidence below covers selected controls.
- The previous checkpoint identified unverified conditions around disk exhaustion with unknown-size sources, a shared-folder stage cleanup race and authority over generated build hashes. Those conditions remain validation items. Static analysis and routine regression tests do not establish exploitability. The Cloudflare security workflow remains incomplete because a Windows containment environment with its required controls and independent finding verification were unavailable.
- Engine-update trust rests on the official publishers and their checksum metadata. User-writable saved engine records are outside the protection boundary against a compromised same-user account.

## Build and test record

| Check | Result |
| --- | --- |
| Full `npm test` | PASS. 131 passed, zero failed or skipped on both runs. Includes real FFmpeg, yt-dlp, partial transfer recovery, queue state, directory handling, thumbnails, duplicate detection and sessions using synthetic data. |
| Focused update, IPC sender and security tests | PASS. 21 passed. Covers invalid signature, expired metadata, tampered bytes, interrupted transfer and unverified offline input. |
| Build dependency and secret checks | PASS. Zero npm advisories after the update. High-confidence secret scan passed. |
| Publisher files | PASS. `npm run tools:prepare` verified the pinned assets and reproduced the tracked manifest. |
| Installer and portable builds | PASS. Both unsigned executables were built locally with the final lockfile. |
| Packaged security checks | PASS. The production fuses were verified, the executable's embedded ASAR hash matched, and five packaged application source files matched the working source. |
| Portable runtime | PASS. Clean-profile offline setup installed the four verified executables. The packaged app recovered a partial HTTP transfer, reused the tools on restart, and passed three live renderer/preload IPC checks. |
| Installed runtime on GitHub runner | NEEDS TESTING. CI now defines a clean-profile NSIS installation and online tool setup test. |
| Real Authenticode and public-key upgrade | BLOCKED. Requires release credentials and two test versions. |
| Real Windows 10/11 clean install and upgrade, nonstandard Windows paths, low disk, current live source coverage | NEEDS TESTING. Require fresh Windows environments and representative media with permission. |

SHA-256 of the local unsigned builds in `release/`:

| Artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| `TurboSave-Desktop-0.8.0-beta.6-setup.exe` | 126,735,502 | `6c546658af312975df20cda3a44d20624ad2a82ebe6b7e4f6a99a42719fbb317` |
| `TurboSave-Desktop-0.8.0-beta.6-portable.exe` | 126,499,855 | `a09d050bb0eaa3845dcab5d76ee6c853c51515a9b99dbfb002f41b83ba4a7ddc` |

## GitHub issue drafts

| Priority and title | Acceptance criteria |
| --- | --- |
| High · Provision and validate Windows signing | Configure protected signing secrets. Confirm app, NSIS installer, uninstaller and portable signatures and timestamps. Retain reports for exact artifacts. |
| High · Exercise the signed upgrade end to end | Pin the real Ed25519 public key in a trusted build, publish test metadata and verify the upgrade from an older installed build. Invalid, unavailable or expired metadata and failed fetches leave the browser fallback usable. |
| High · Capture Windows clean-machine reports | Run the current CI job and a separate upgrade across clean Windows 10/11 profiles. Test slow or interrupted setup, retry, long and Unicode paths, denied directories, limited disk space and preservation of jobs/settings. |
| Medium · Enable GitHub private vulnerability reporting | Enable reporting as a maintainer and verify the advisory entry point before changing the canonical reporting guide. |
| Medium · Review historical documentation exposure | Sanitize the specifically flagged historical roadmap in a separately scoped change. Review contribution guides for unnecessary local development details. |
| Medium · Close the remaining Windows audit leads | Use an OS-enforced disposable Windows test environment with dummy inputs, independent review and audit evidence. Record confirmed effects and reopen unsupported claims as research tasks. |

## Changed files

- `../.github/workflows/ci.yml` extends Windows CI and adds the protected signing job.
- `../README.md` notes maintenance and history. `../SECURITY.md` establishes the canonical report process.
- `BUILD_GUIDE.md`, `DEPENDENCY_SOURCES.md`, `THIRD_PARTY_NOTICES.md`, `SECURITY.md`, `SIGNING.md`, and `RELEASE_READINESS.md` describe current Windows release and setup.
- `package.json` and `package-lock.json` patch development dependencies.
- `scripts/build.mjs` and `scripts/build-signed.mjs` explicitly disable electron-builder publishing. `scripts/sign-release.mjs` takes the secret directly from CI.
- `scripts/security-smoke.mjs` adds packaged static checks for the engine-free layout. New `scripts/test-windows-package.ps1` verifies packaged first-run and reuse.
- `src/release-auth.mjs` validates signed records and exact installer bytes. `src/updates.mjs` integrates it and adds offline setup.
- `src/main.mjs` and `src/preload.cjs` expose the verified update and offline actions through narrow IPC. `ui/app.js` exposes those actions in setup and Settings. `tests/updates.test.mjs` covers verification failures.
- `WINDOWS_AUDIT.md` records the audit, verification results and issue drafts.
- The worktree already contained fast-preview edits in `src/engine.mjs`, `src/main.mjs`, `ui/app.js`, and `tests/workflow-ui.test.mjs`. The local build includes them.

## Release decision

Hold the next public Windows release candidate until clean-machine setup and upgrades pass, real signing credentials are configured, and matching source and SHA-256 assets are prepared for a new release version.
