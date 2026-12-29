# Releasing

This project is still alpha. A release is a tagged build with a reviewed
changelog.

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

For changes that touch CTAP, DFU, or backup code, run the hardware checks:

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
flag once the release is stable.
