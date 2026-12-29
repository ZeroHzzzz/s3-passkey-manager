# Releasing

This project is still alpha. A release is a tagged build with a reviewed
changelog. Hardware acceptance for CTAP and the core DFU update/restore path is
recorded in [verification/2026-12-29.md](verification/2026-12-29.md).

## Before the first GitHub release

- Enable **Private vulnerability reporting** in the repository security settings;
  SECURITY.md points reports there.
- Add a branch protection rule for `main` that requires the `CI` check.
- Set repository topics such as `tauri`, `passkey`, `fido2`, `esp32-s3`, and
  `pico-fido`.
- Confirm the license and the brand-asset note in `assets/README.md`.

## Version bump

Keep the version in sync in three places:

- `Cargo.toml` → `[workspace.package].version`
- `src-tauri/tauri.conf.json` → `version`
- `package.json` → `version`

Then refresh the lockfiles and changelog:

```bash
cargo check --workspace
npm install --package-lock-only
```

Move the relevant `CHANGELOG.md` entries out of `Unreleased` into a dated
`## [x.y.z]` section.

## Preflight

```bash
mise run check
```

Also run the hardware acceptance checks when the change touches CTAP, DFU, or
backup code:

1. Enumerate a pico-fido device; read firmware, CTAP versions, and PIN state.
2. Set PIN on a blank device; unlock, change PIN, and confirm retry reporting.
3. Create a resident test credential, enumerate it, lock the app, and unlock again.
4. On a disposable board, test DFU backup, image validation, write, read-back, and
   re-enumeration.
5. Test a refused image: wrong partition layout, overlapping `part0`, or an
   unknown hardened target.
6. Test an interrupted write by unplugging during DFU; confirm the board can
   re-enter DFU and reflash.

Never publish a serial number, PIN, credential ID from a real account, or a
`part0` backup. Remove test credentials before returning a device to normal use.

## Build locally

```bash
npm run tauri build
```

The bundle targets are configured in `src-tauri/tauri.conf.json`. Linux needs the
Tauri WebKitGTK/GTK dependencies; macOS needs Xcode command-line tools; Windows
needs the WebView2 and MSVC build tools.

Builds are currently **unsigned**:

- macOS: not notarized; Gatekeeper will warn. Signing requires an Apple Developer
  ID and a notarization workflow.
- Windows: installers are not Authenticode-signed.
- Linux: no repository signing or distro package review.

Do not imply that a release is signed or reproducible across platforms until
those pipelines exist.

## Tag and publish

```bash
git tag -a v0.1.0 -m "v0.1.0"
git push origin main --tags
```

The `Release` workflow builds Ubuntu, Windows, and macOS artifacts and creates a
**draft** GitHub release. Review the draft, confirm the changelog and artifact
names, then publish it. The workflow marks releases as prereleases; remove that
flag only after the hardware acceptance record exists.

## Verification record

The 2026-12-29 run is recorded in
[verification/2026-12-29.md](verification/2026-12-29.md). It covers the core
DFU path with pico-fido 8.4 and a disposable ESP32-S3 SuperMini.

Record the device model, firmware version, host OS, app commit, and the checks
that were actually run. Do not record the device serial number or PIN. Add the
record to the release notes or a `docs/verification/` file.
