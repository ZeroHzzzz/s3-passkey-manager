# S3 Passkey Manager

A native, cross-platform desktop manager for [pico-fido](https://github.com/polhenarejos/pico-fido) running on an ESP32-S3 SuperMini (ESP32-S3FH4R2, 4 MB flash).

![S3 Passkey Manager](docs/screenshot.webp)

> **Status: alpha.** The Tauri application, Rust core, and UI are implemented. Bring-up on an
> ESP32-S3 SuperMini (2026-12-29) verified the blank-flash path end to end: the erased board
> enumerated as ROM USB Serial/JTAG (`303a:1001`), the official pico-fido 8.4 image was written
> at `0x0` and hash-verified, and the device re-enumerated as a FIDO HID key
> (`2e8a:10fe`). The in-app DFU backup/restore and update job still need hardware verification.

## What it does

- **Firmware bootstrap and update** for pico-fido on ESP32-S3:
  - resolve the latest official pico-fido release, or pick a local `.bin`
  - inspect the ESP32-S3 image header and partition table
  - refuse images that would overwrite the credential partition (`part0`)
  - back up `part0` before flashing
  - guide the device into ROM DFU mode
  - flash the merged image at `0x0` with `espflash`
  - verify that the device re-enumerates as a CTAP2 HID device
  - read and display Secure Boot / Flash Encryption state from eFuse in DFU mode
- **Device dashboard**: firmware version, CTAP versions, AAGUID, PIN state, and connection details.
- **PIN management**: set the device PIN on first use and change it later through `authenticatorClientPIN`; unlock the resident passkey inventory with it.
- **Resident passkey inventory (read-only)**: enumerate discoverable credentials through CTAP2 `authenticatorCredentialManagement`, grouped by relying party, with an app-wide unlocked session and a configurable inactivity lock.
- **Backups**: create, list, verify, and restore the `part0` credential partition.

## What it deliberately does not do

- Modify, patch, or re-sign the pico-fido firmware.
- Import or export private keys. Hardware passkeys stay on the device.
- Show non-resident (non-discoverable) credentials: FIDO2 does not store an enumerable list of them on the authenticator.
- Sync anything to the cloud.
- Erase the whole flash by default.
- Provision Secure Boot, Flash Encryption, or eFuse keys.

## Safety model

Firmware updates are the risky part, so the defaults are conservative:

1. Download only from the official pico-fido GitHub release, or use a file the user selected.
2. Parse the image header and partition table; abort if the image overlaps `part0`.
3. Show the SHA-256 before writing.
4. Back up `part0` before flashing and keep the backup locally with `0600` permissions.
5. Never run `erase_flash` unless the user explicitly asks for a destructive reinstall.
6. Read Secure Boot / Flash Encryption state in DFU; refuse an unsigned image on a hardened target.
7. Never persist the device PIN. It is kept in memory for the current operation only.

## Stack

| Layer | Choice |
|---|---|
| Desktop shell | Tauri 2 |
| UI | React 19 + TypeScript + Vite |
| Core / USB / flashing | Rust |
| CTAP2 | `ctap-hid-fido2` |
| ESP32-S3 DFU | `espflash` |
| Releases | GitHub REST API via `reqwest` |

The host application is MIT-licensed. pico-fido itself is AGPL-3.0; it is downloaded as a separate artifact and is not linked into this application.

## Repository layout

```text
.
├── crates/passkey-core/     # CTAP, image, release, flashing, and backup logic
├── src-tauri/               # Tauri commands, jobs, and desktop binary
├── src/                     # React UI
├── docs/                    # architecture, firmware update, passkey inventory, ADR
└── udev/                    # Linux device permissions
```

## Development

Prerequisites: [mise](https://mise.jdx.dev/), plus the platform WebView dependencies for Tauri 2.

```bash
mise install       # Rust stable and Node 24
mise run setup     # install frontend dependencies and fetch Rust crates
mise run check     # fmt, clippy, Rust + frontend tests, frontend build
mise run dev       # run the desktop app in development mode
```

The UI can also run in a browser against demo data:

```bash
npm run dev        # http://127.0.0.1:1420
```

On Linux, Tauri 2 needs `webkit2gtk-4.1`, `gtk3`, `libsoup3`, `librsvg`, `libudev`, and the
usual build tools. The device itself needs no vendor driver; see
[docs/platform-support.md](docs/platform-support.md) for the OS matrix.

Install the device rules once:

```bash
sudo cp udev/99-picokey.rules /etc/udev/rules.d/
sudo udevadm control --reload-rules
sudo udevadm trigger
```

## Current verification

| Area | State |
|---|---|
| Image header / MD5 / partition overlap checks | Unit tested (`cargo test -p passkey-core`) |
| Update/restore safety plans and device mismatch | Unit tested with synthetic images, tables, and device info |
| Tauri operation gate, job lifecycle, close guard | Unit tested; UI build + browser demo verified |
| Release metadata and asset selection | Unit tested; live v8.4 lookup verified |
| Real CTAP2 device enumeration | Not hardware-verified in this repository |
| Real DFU backup / flash / restore | Not hardware-verified in this repository |

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Commits follow [Conventional Commits](https://www.conventionalcommits.org/), for example:

```text
feat: add firmware release resolver
fix: preserve part0 when flashing an update
docs: document the DFU recovery flow
```

## License

MIT. See [LICENSE](LICENSE).

pico-fido is a separate project by Pol Henarejos and is licensed under AGPL-3.0. This repository does not redistribute pico-fido firmware; it downloads official release artifacts at the user's request.
