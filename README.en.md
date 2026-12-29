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

*Screenshot from the hardware verification run; the device serial number is redacted.*

| Item | Detail |
|---|---|
| Status | Alpha |
| Target hardware | ESP32-S3 SuperMini; verified with pico-fido 8.4 |
| Desktop platforms | Linux verified; Windows / macOS builds are unsigned |
| License | MIT (host application) |

> **Project status.** The Tauri application, Rust core, and UI are implemented,
> and the core paths have been verified on hardware.
>
> - **Blank-board bring-up**: the erased board enumerates as ROM USB
>   Serial/JTAG (`303a:1001`); the official pico-fido 8.4 image is written at
>   `0x0` and hash-verified, then the device re-enumerates as FIDO HID
>   (`2e8a:10fe`).
> - **CTAP**: device enumeration, in-app PIN unlock, PIN change through the
>   core, resident-credential enumeration, and app-wide session locking.
> - **DFU**: part0 backup, official-image update, restore with write-back
>   verification, and serial-mismatch rejection; a resident credential survived
>   both update and restore.
>
> The device does not auto-reset after a write; the app tells the user to
> replug. Test credentials were removed after the run. This is still alpha and
> no signed release package is available yet.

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

Preview the UI only, with demo data and no device access:

```bash
npm run dev        # http://127.0.0.1:1420
```

## Safety model

Firmware updates are the risky part, so the defaults are conservative:

1. Download only from the official pico-fido GitHub release, or use a file the
   user selected.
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

## What it deliberately does not do

- Modify, patch, or re-sign pico-fido firmware.
- Import or export private keys. Hardware passkeys stay on the device.
- Show non-resident (non-discoverable) credentials: FIDO2 does not store an
  enumerable list of them on the authenticator.
- Sync anything to the cloud.
- Erase the whole flash by default.
- Provision Secure Boot, Flash Encryption, or eFuse keys.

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
├── docs/                    # architecture, firmware update, passkey inventory, ADR, releasing
├── assets/                  # brand source image and attribution
└── udev/                    # Linux device permissions
```

Dangerous decisions live in pure planners in `crates/passkey-core`:
`plan_update` / `plan_restore` are unit-tested without hardware. The Tauri
command layer uses `OperationGate` to allow one destructive operation at a time
and blocks closing the window while a job is active. See
[docs/architecture.md](docs/architecture.md) for details.

## Verification status

| Area | State |
|---|---|
| Image header / MD5 / partition overlap checks | Unit tested (`cargo test -p passkey-core`) |
| Update/restore safety plans and device mismatch | Unit tested with synthetic images, tables, and device info |
| Tauri operation gate, job lifecycle, close guard | Unit tested; UI build + browser demo verified |
| Release metadata and asset selection | Unit tested; live v8.4 lookup verified |
| Real CTAP2 enumeration, PIN unlock/change, resident inventory, session lock | Verified on a Pico Key 8.4 (2026-12-29) |
| Real DFU backup / flash / restore (core path) | Verified on an ESP32-S3 SuperMini with pico-fido 8.4 (2026-12-29) |
| Firmware update/restore through the UI dialogs | Core verified; a full end-to-end UI run is still recommended |

Hardware verification used an ESP32-S3 SuperMini running pico-fido 8.4. The
device reported `2e8a:10fe`, CTAP 2.0–2.3, `clientPin: true`, `credMgmt: true`,
and `pinRetries: 8`. Resident test credentials were created over CTAP,
enumerated in the app, and then deleted; no real account credentials were used.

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
- `part0` backups contain PIN state and resident credentials and are not
  encrypted; treat them as sensitive files.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| No response; serial log says `invalid header` | Blank board with no firmware | Hold BOOT while plugging USB into DFU; flash the official image |
| The app cannot open the device | Missing udev permission or busy HID | Install the udev rules; close programs using the device |
| Update/restore finished but the device is still in DFU | The board does not auto-reset | Replug USB without pressing BOOT |
| PIN forgotten | The PIN cannot be recovered | CTAP reset, which erases resident credentials |

## Documentation

- [English documentation index](docs/en/README.md)
- [Product logic (PM view)](docs/en/product-logic.md)
- [Architecture](docs/architecture.md)
- [Firmware update](docs/firmware-update.md)
- [Passkey inventory](docs/passkey-inventory.md)
- [Platform support](docs/platform-support.md)
- [Releasing](docs/releasing.md)
- [Hardware verification record (2026-12-29)](docs/verification/2026-12-29.md)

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
