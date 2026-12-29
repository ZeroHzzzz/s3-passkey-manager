# S3 Passkey Manager

[![CI](https://github.com/ZeroHzzzz/s3-passkey-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/ZeroHzzzz/s3-passkey-manager/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/ZeroHzzzz/s3-passkey-manager?include_prereleases)](https://github.com/ZeroHzzzz/s3-passkey-manager/releases)
![status: alpha](https://img.shields.io/badge/status-alpha-orange)
![license: MIT](https://img.shields.io/badge/license-MIT-green)

[English](README.en.md) · [简体中文](README.md)

A native, cross-platform desktop manager for
[pico-fido](https://github.com/polhenarejos/pico-fido) on an ESP32-S3 SuperMini
(ESP32-S3FH4R2, 4 MB flash).

![S3 Passkey Manager](docs/screenshot.webp)

| Item | Detail |
|---|---|
| Status | Alpha |
| Target hardware | ESP32-S3 SuperMini (pico-fido 8.4) |
| Desktop platforms | Linux, Windows, macOS; unsigned builds |
| License | MIT (host application) |

## Features

- **Firmware bootstrap and update**: resolve the latest official pico-fido
  release or pick a local `.bin`; inspect the ESP32-S3 image header and partition
  table; refuse images that would overwrite `part0`; back up `part0` by default;
  flash the merged image at `0x0` with `espflash` and verify re-enumeration.
- **Device dashboard**: firmware version, CTAP versions, AAGUID, PIN state, and
  connection details.
- **PIN management**: set the device PIN on first use, change it later through
  `authenticatorClientPIN`, and use it to unlock the resident inventory.
- **Resident passkey inventory (read-only)**: enumerate discoverable credentials
  through CTAP2 `authenticatorCredentialManagement`, grouped by relying party;
  the unlocked session is app-wide and has a configurable inactivity lock.
- **Backup and restore**: create, list, verify, and restore the `part0`
  credential partition; check the live layout and device serial before writing,
  then read the range back and hash it.
- **Security state**: read and display Secure Boot / Flash Encryption state in
  DFU mode.

## Quick start

This is alpha and the release package is unsigned. Download it from
[Releases](https://github.com/ZeroHzzzz/s3-passkey-manager/releases), or run from
source. Release and signing status is documented in
[docs/releasing.md](docs/releasing.md).

Prerequisites: [mise](https://mise.jdx.dev/), plus the platform WebView
dependencies for Tauri 2.

```bash
mise install       # Rust stable and Node 24
mise run setup     # install frontend dependencies and fetch Rust crates
mise run check     # fmt, clippy, lint, Rust + frontend tests, frontend build
mise run dev       # run the desktop app in development mode
```

First use:

1. Connect the device. A blank board needs BOOT held while plugging USB so it
   enumerates in DFU; then flash the official firmware from the app.
2. After the firmware boots and the device reconnects, if `clientPin: false` the
   app guides you through setting a PIN.
3. After the PIN is set, unlock the Passkeys page to inspect resident
   credentials.

On Linux, Tauri 2 needs `webkit2gtk-4.1`, `gtk3`, `libsoup3`, `librsvg`,
`libudev`, and the usual build tools. The device itself needs no vendor driver;
see [docs/platform-support.md](docs/platform-support.md) for the OS matrix.

Install the device rules once:

```bash
sudo cp udev/99-picokey.rules /etc/udev/rules.d/
sudo udevadm control --reload-rules
sudo udevadm trigger
```

With the AppImage, install the desktop entry first. Wayland needs the `.desktop`
file to show the app icon in the taskbar:

```bash
./scripts/install-appimage.sh ./S3.Passkey.Manager_0.1.0_amd64.AppImage
```

The deb and rpm packages already install the entry and icon.

Preview the UI only, with demo data and no device access:

```bash
npm run dev        # http://127.0.0.1:1420
```

## Safety model

Firmware updates are the risky part, so the defaults are conservative:

1. Write only an official pico-fido GitHub release image or a local file the
   user selected; never modify or re-sign firmware.
2. Parse the image header and partition table; abort if the image overlaps
   `part0`.
3. Show the SHA-256 before writing and bind the confirmed hash to the bytes that
   are actually written.
4. Back up `part0` by default and keep the backup locally with `0600`
   permissions; blank devices skip the nonexistent backup.
5. Never run `erase_flash` unless the user explicitly asks for a destructive
   reinstall.
6. Read Secure Boot / Flash Encryption state in DFU; refuse an unsigned image on
   a hardened target.
7. Never persist the device PIN. It stays in memory only while the session is
   unlocked and is cleared on lock, idle timeout, window hide, device removal,
   or exit.

> **Backups are sensitive files.** `part0` backups contain PIN state and
> resident credentials and are not encrypted. Treat them as sensitive files and
> not as a portable key export.

## Stack

| Layer | Choice |
|---|---|
| Desktop shell | Tauri 2 |
| UI | React 19 + TypeScript + Vite |
| Core / USB / flashing | Rust |
| CTAP2 | `ctap-hid-fido2` |
| ESP32-S3 DFU | `espflash` |
| Release | GitHub REST API via `reqwest` |

The host application is MIT-licensed. pico-fido itself is AGPL-3.0; it is
downloaded as a separate artifact and is not linked into this application.

## Architecture and repository

```text
.
├── crates/passkey-core/     # CTAP, image, release, flashing, and backup logic
├── src-tauri/               # Tauri commands, jobs, and desktop binary
├── src/                     # React UI
├── docs/                    # architecture, firmware update, inventory, releasing
├── assets/                  # brand source image and attribution
├── scripts/                 # AppImage desktop integration
└── udev/                    # Linux device permissions
```

Dangerous decisions live in pure planners in `crates/passkey-core`:
`plan_update` / `plan_restore` are unit-tested without hardware. The Tauri
command layer uses `OperationGate` to allow one destructive operation at a time
and blocks closing the window while a job is active. See
[docs/architecture.md](docs/architecture.md) for details.

## Known limitations

- The device does not leave DFU automatically after an update or restore;
  replug USB. The app reports this.
- Only resident (discoverable) credentials can be listed. Non-resident
  credentials are held by relying parties and are not enumerable by any
  authenticator.
- macOS builds are not signed or notarized, and Windows installers are not
  signed.
- The passkey inventory is read-only: it can list and inspect credentials but
  cannot edit or delete them.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| No response; serial log says `invalid header` | Blank board with no firmware | Hold BOOT while plugging USB into DFU; flash the official image |
| The app cannot open the device | Missing udev permission or busy HID | Install the udev rules; close programs using the device |
| Update/restore finished but the device is still in DFU | The board does not auto-reset | Replug USB without pressing BOOT |
| PIN forgotten | The PIN cannot be recovered | CTAP reset, which erases resident credentials |

## Documentation

- [Architecture](docs/architecture.md)
- [Firmware update and backups](docs/firmware-update.md)
- [Passkey inventory](docs/passkey-inventory.md)
- [Platform support](docs/platform-support.md)
- [Releasing](docs/releasing.md)

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Commits follow
[Conventional Commits](https://www.conventionalcommits.org/), for example:

```text
feat: add firmware release resolver
fix: preserve part0 when flashing an update
docs: document the DFU recovery flow
```

## Security

Report security issues privately as described in [SECURITY.md](SECURITY.md). Do
not post vulnerability details, device credentials, or `part0` backups in a
public issue.

## License

MIT. See [LICENSE](LICENSE). The Pico Keys mark in `assets/` is used with
attribution and is not covered by the MIT license; see
[assets/README.md](assets/README.md).

pico-fido is a separate project by Pol Henarejos and is licensed under AGPL-3.0.
This repository does not redistribute pico-fido firmware; it downloads official
release artifacts at the user's request.
