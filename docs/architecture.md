# Architecture

## Goals

- A native desktop application for Linux, Windows, and macOS.
- Direct USB HID access for CTAP2 and direct USB Serial/JTAG access for ESP32-S3 DFU.
- No Python, no bundled interpreter, no local web server exposed to the network.
- A testable Rust core that can be exercised without a physical device.

## Components

```mermaid
flowchart LR
  UI["React + TypeScript UI"] -->|"Tauri invoke / events"| CMD["src-tauri commands"]
  CMD --> CORE["crates/passkey-core"]
  CORE --> CTAP["ctap-hid-fido2"]
  CORE --> FLASH["espflash"]
  CORE --> REL["reqwest + GitHub API"]
  CORE --> DB[("SQLite metadata")]
  CTAP --> HID["pico-fido USB HID"]
  FLASH --> DFU["ESP32-S3 ROM DFU"]
```

### UI

- Device dashboard.
- Passkey inventory.
- Firmware bootstrap/update.
- Backups.
- Settings and logs.

The UI never touches USB directly. It invokes Tauri commands and listens for
progress events.

### Tauri command layer

- Validates and serializes requests.
- Runs long operations as background jobs, emitting progress events.
- Keeps the session token for state-changing commands.
- Holds no PIN after a command completes.

### `passkey-core`

A plain Rust library with no Tauri dependency:

| Module | Responsibility |
|---|---|
| `ctap` | device discovery, GetInfo, PIN, credential management |
| `image` | ESP32-S3 image header and partition-table validation |
| `release` | GitHub release lookup and asset download |
| `flash` | DFU port discovery, `part0` read/write, image flashing |
| `service` | update/backup orchestration and safety policy |
| `store` | local SQLite metadata for labels, notes, and history |

Keeping this layer independent makes it possible to unit-test the dangerous
parts (partition overlap, flash refusal, backup verification) without hardware.

## Firmware update data flow

1. UI asks for the latest release (or the user selects a local `.bin`).
2. `release` resolves the ESP32-S3 asset and downloads it to the app cache.
3. `image` parses the image header and partition table.
4. `service` refuses the image if it overlaps `part0`, exceeds 4 MB, or omits
   `part0`.
5. UI shows the image digest and asks the user to enter DFU mode.
6. UI polls for an ESP32-S3 USB Serial/JTAG port.
7. `flash` reads `part0` and writes a backup with metadata.
8. `flash` writes the merged image at `0x0`.
9. `ctap` waits for the HID device and reads GetInfo again.
10. UI reports the new firmware version and the backup location.

## Passkey inventory data flow

1. UI asks for device info.
2. `ctap` opens the HID device and sends `authenticatorGetInfo`.
3. UI prompts for the PIN when the user opens the passkey page.
4. `ctap` obtains a PIN/UV auth token with the `cm` permission.
5. `ctap` enumerates relying parties and discoverable credentials.
6. `store` merges the result into the local metadata cache.
7. UI displays the list, grouped by relying party.

## Security boundaries

- The device is the only holder of private keys.
- The host stores metadata and backups, never PINs or plaintext private keys.
- The local database contains labels, notes, first/last seen timestamps, and
  firmware/backup history.
- Backups are sensitive even when the credential partition is encrypted; they
  are stored with `0600` permissions and are never uploaded.

## Planned crate layout

```text
crates/passkey-core/
  src/ctap.rs
  src/image.rs
  src/release.rs
  src/flash.rs
  src/service.rs
  src/store.rs
src-tauri/
  src/main.rs
  src/lib.rs
  src/commands.rs
src/
  App.tsx
  api.ts
  pages/
```
