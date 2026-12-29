# English documentation

The default project README is Chinese: [../../README.md](../../README.md). The
English README is [../../README.en.md](../../README.en.md).

Most design documents in this repository are written in English. Start here:

- [Architecture](../architecture.md)
- [Firmware update and backup](../firmware-update.md)
- [Passkey inventory](../passkey-inventory.md)
- [Platform support](../platform-support.md)
- [Product logic](product-logic.md) — English translation
- [Releasing](../releasing.md)
- [Hardware verification record](../verification/2026-12-29.md)
- [ADR 0001: Tauri 2, React, and Rust](../decisions/0001-stack.md)
- [ADR 0002: Core boundaries](../decisions/0002-core-boundaries.md)

The Chinese product-logic document remains at
[../product-logic.md](../product-logic.md).

## Reading the code

| Path | Responsibility |
|---|---|
| `crates/passkey-core` | CTAP, ESP image parsing, update/restore planners, DFU, backups |
| `src-tauri` | Tauri commands, `OperationGate`, job lifecycle, close guard |
| `src` | React UI, app-wide unlocked session, firmware flow |
| `docs` | Design notes and decisions |
| `udev` | Linux device permissions |

## Safety notes

- `part0` contains PIN state and resident credentials. Backups are device-bound
  snapshots, not portable key exports.
- Updates and restores only write the application region or the exact `part0`
  range; they never run a full-chip erase by default.
- A restore rejects a layout change and, when both sides know it, a serial-number
  mismatch.
- The host never persists the PIN.
