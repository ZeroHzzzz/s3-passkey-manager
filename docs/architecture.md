# Architecture

## Goals

- A native desktop application for Linux, Windows, and macOS.
- Direct USB HID access for CTAP2 and direct USB Serial/JTAG access for ESP32-S3 DFU.
- No Python, no bundled interpreter, no local web server exposed to the network.
- A testable Rust core; dangerous update/restore decisions run without hardware.

## Components

```mermaid
flowchart LR
  UI["React + TypeScript UI"] -->|"typed invoke / job status"| CMD["src-tauri commands"]
  CMD --> GATE["OperationGate\nsingle device lease + jobs"]
  GATE --> CORE["crates/passkey-core"]
  CORE --> PLAN["domain planners\nupdate / restore"]
  PLAN --> CTAP["ctap-hid-fido2"]
  PLAN --> FLASH["espflash (one DfuSession per operation)"]
  CORE --> REL["reqwest + GitHub API"]
  CTAP --> HID["pico-fido USB HID"]
  FLASH --> DFU["ESP32-S3 ROM DFU"]
```

### UI

- Device dashboard, passkey inventory, firmware/backup, settings.
- A pure `firmwareFlow` module derives every “can start / needs backup / busy” flag;
  the page does not assemble safety decisions from scattered booleans.
- The UI never touches USB directly.

### Tauri command layer

- Arguments and errors are typed. A command error is
  `{ code, message }`; the UI switches on `code`, never on English text.
- Every explicit CTAP/DFU command takes one `OperationGate` lease. A second
  destructive operation is rejected instead of racing the serial port.
- `start_update` spawns one job; job state is an enum and the job carries a
  stable error code. Closing the window while a job or lease is active is
  blocked and reported to the UI.
- Presence polling uses cheap HID/serial enumeration every 3 seconds; CTAP is opened
  only on a device change, an explicit refresh, a 30-second interval, or after an
  operation.

### `passkey-core`

A plain Rust library with no Tauri dependency:

| Module | Responsibility |
|---|---|
| `profile` | single source of truth for USB IDs, flash size, offsets |
| `ctap` | device discovery, GetInfo, PIN, credential management |
| `image` | ESP image header, MD5-checked partition table, hard flash validation |
| `plan` | pure `plan_update` / `plan_restore` safety decisions |
| `flash` | one `DfuSession` per operation: read, write, security, app version |
| `release` | GitHub release lookup, digest check, atomic download |
| `service` | update/backup orchestration, atomic preferences, backups |

The planner layer is the important boundary:

- `plan_update(image, live_partitions, security, profile)` rejects images without
  an app partition, images that overlap or move `part0`, oversized images, and
  hardened targets.
- `plan_restore(backup, data, live_partitions, live_device, profile)` verifies
  size, SHA-256, live `part0` offset/size, and device serial before writing.
- Plans carry the exact image bytes and SHA, so the file cannot change between
  confirmation, validation, and flashing.

## Device states and PIN sessions

The device exposes one of three mutually exclusive USB identities, which decide
what the app can do:

| Identity | VID:PID | Available operations |
|---|---|---|
| pico-fido running | `2e8a:10fe` FIDO HID | Read device info, enumerate resident credentials |
| ROM download mode | `303a:1001` USB Serial/JTAG | Flash firmware, read/write `part0`, read security state |
| Other serial port | any | Not the target device; show a hint |

```mermaid
stateDiagram-v2
    [*] --> NoDevice
    NoDevice --> ForeignSerial: non-target serial inserted
    NoDevice --> Dfu: BOOT held while plugging in
    NoDevice --> FidoNoPin: flashed board inserted
    NoDevice --> FidoReady: board with PIN inserted
    ForeignSerial --> NoDevice: unplug
    Dfu --> FidoNoPin: firmware written and reset
    FidoNoPin --> FidoReady: PIN set
    FidoReady --> FidoLocked: PIN retries reach 0
    FidoLocked --> FidoNoPin: CTAP reset (credentials erased)
    FidoReady --> Dfu: physical BOOT + RESET
    FidoNoPin --> Dfu: physical BOOT + RESET
    FidoReady --> NoDevice: unplug
```

`FidoNoPin` (`clientPin: false` in GetInfo) is a normal state for a freshly
flashed board, not an error. Access failures (permission, busy, multiple HID
devices) are orthogonal and must not hide a discovered DFU or serial identity.

The PIN is managed through `authenticatorClientPIN`: set once after flashing,
then used to unlock or change it. Unlock creates an app-wide session, so switching
pages does not ask again. The session locks on manual lock, idle timeout (1 / 5 /
15 / 30 minutes, default 5, or disabled), window hide, device removal, PIN
change, and process exit. The PIN exists only in memory and is never written to
disk or logs.

### Safety invariants

- The device is the only holder of private keys.
- The host stores metadata and backups, never PINs or plaintext private keys.
- `part0` is not enumerated from the live device during an update by guesswork:
  the live partition table is parsed and MD5-verified.
- A backup is not a portable key export; restore requires matching layout and,
  when both sides know it, matching serial.
- Backups are written with `create_new`, `0600` permissions, and an atomic
  config file; the displayed SHA-256 is bound to the copied bytes.
- Failed downloads and interrupted writes do not leave a trusted partial file.

## Data flow

### Firmware update

1. Resolve the latest release or accept a local `.bin`.
2. Read the image once; parse the header, partition table, and MD5.
3. `plan_update` compares it with the live partition table and security state.
4. Back up live `part0` (or skip on a blank, valid layout) and write the exact
   planned bytes at `0x0` with espflash read-back verification.
5. Reset, wait for CTAP re-enumeration, record before/after device info.

### Restore

1. Load and SHA-256 verify the backup file.
2. Read the live partition table; `plan_restore` requires the same `part0`
   offset and size and, when known, the same serial.
3. Create a safety backup, write `part0`, read it back, and verify the hash.
4. Reset and report the safety backup.

### Passkey inventory

1. Cheaply enumerate HID devices for presence.
2. On a device change, refresh, or a 30-second interval, open CTAP and read
   `authenticatorGetInfo`.
3. Prompt for PIN only when the user opens the inventory.
4. Obtain a PIN/UV token with `cm` permission and enumerate relying parties and
   discoverable credentials.

## Non-goals

- Cloud sync, private-key or credential export, and non-resident credential
  listing.
- OTA / A/B partitions, Secure Boot or Flash Encryption provisioning, and eFuse
  work.
- Local labels, notes, tags, or first/last-seen metadata; the inventory shows
  only what the device returns.
