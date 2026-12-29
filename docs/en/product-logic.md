# Product logic (PM view)

Status: implementation baseline. Device states, page responsibilities, and the
PIN lifecycle follow this document; remaining product questions are tracked in
section 8 as a regression checklist.

## 1. One-line positioning

Turn a bare ESP32-S3 into a usable FIDO2 security key, and manage its firmware,
backups, and resident passkeys (read-only) from the host.

## 2. Users and tasks (by priority)

| User | Task | Frequency |
|---|---|---|
| New-board user | Blank board → usable passkey | Once |
| Daily user | Confirm the key is present; see what is stored | Every plug-in |
| Maintenance user | Upgrade/roll back firmware; back up/restore `part0` | Low |
| Troubleshooting user | Board does not light up, is not recognized, or PIN is forgotten | Exceptional |

There is one main product path: **blank board → firmware → PIN → passkey**. Every
page should answer “where am I on this path?”.

## 3. Core concepts and invariants

The device has three mutually exclusive USB identities, which determine what the
application can do:

| Identity | VID:PID | Capability |
|---|---|---|
| pico-fido running | `2e8a:10fe` FIDO HID | Read device info, enumerate resident passkeys, act as a key |
| ROM download mode | `303a:1001` USB Serial/JTAG | Flash firmware, read/write `part0`, read security state |
| Other serial port | Any | Not the target device; show a hint only |

Invariants:

- The PIN exists only on the device. The application does not persist or log it.
- Resident passkeys can be enumerated; private keys cannot be exported.
- A backup is a device-bound snapshot of `part0`, not a portable key export.
- Firmware writes require DFU. Running firmware has no software path into DFU
  (see `firmware-update.md`).
- A blank board (flash all `0xFF`) reboots endlessly as a ROM device; the serial
  log says `invalid header: 0xffffffff`. This is the usual truth behind “it does
  nothing when plugged in”.

## 4. Device state machine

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

Key point: `FidoNoPin` is a **normal and common** state. Every freshly flashed
board starts there. It does not mean “broken” or “not ready” — only that PIN
initialization is still missing. The UI already maps `clientPin: false` to the
“set PIN” branch.

`Error` (insufficient permission, device busy, multiple FIDO devices) is
orthogonal to the table above: it is an access failure, not a device state. It
must not hide information such as “the device is actually in DFU mode”.

## 5. PIN lifecycle

```mermaid
stateDiagram-v2
    [*] --> Unset
    Unset --> Set: setPIN (one-time, at least 4 chars, ≤63 UTF-8 bytes)
    Set --> Set: correct PIN unlocks this session
    Set --> Set: changePIN (current PIN + new PIN)
    Set --> Set: wrong PIN, retries decrease
    Set --> Locked: retries = 0
    Locked --> Unset: CTAP reset (credentials erased)
```

Product decisions (recommended):

- PIN setup is part of the first-use path; the manager must support it,
  otherwise the `Passkeys` page can never be coherent for a new board.
- `setPIN` is a side-effecting write and needs explicit confirmation and a
  strength hint (at least 4 characters; 6+ recommended).
- PIN state is a first-class state, derived from the `clientPin` option in
  `authenticatorGetInfo`, not from an error after the user types.

### 5.1 Unlocked session

A correct PIN creates an application-level session, not a page-level state:

- Unlock once; switching pages (Overview / Device / Settings) does not ask again.
- Idle timeout locks automatically; default 5 minutes. Settings offers 1 / 5 /
  15 / 30 minutes or disables idle locking.
- Minimizing or hiding the window locks immediately; closing the window or
  exiting the process drops the PIN with memory.
- Manual “Lock” clears the session immediately.
- Device removal, PIN set/change, and a PIN-invalid response from sync lock
  immediately.
- The PIN lives only in application memory; it is cleared on lock, timeout, or
  exit and is never written to disk or logs.

## 6. First-use flow (blank board → first passkey)

| Step | User action | System decision | Failure message |
|---|---|---|---|
| 1 | Plug in the board | Sees `303a:1001` and repeated reboots / serial `invalid header` | Board has no firmware; this is a normal blank board |
| 2 | Choose firmware | Official release or local file; validation passes | Reason for validation failure + use a local file |
| 3 | Confirm impact | `part0` is empty or already backed up | Credentials require a backup first |
| 4 | Enter DFU | Physical BOOT; port is stable and does not reset | Hold BOOT while plugging USB |
| 5 | Flash | Write + verify + re-enumerate as `2e8a:10fe` | On failure, stay in DFU for retry |
| 6 | Set PIN | `clientPin: false` → setup guidance | PIN rules and no recovery |
| 7 | Create first passkey | Hand off to browser/system WebAuthn | The app does not create credentials; it makes the device usable |

The `Passkeys` page becomes meaningful only after step 6.

## 7. Page responsibilities and entry conditions

Pages are organized by user task, not by implementation module:

| Page | Responsibility | No device | DFU | FIDO no PIN | FIDO with PIN |
|---|---|---|---|---|---|
| Overview | Status and one primary action | Insert guidance | Flash CTA | Set PIN CTA | Open passkeys |
| Passkeys | Enumerate resident credentials | Explain why | Explain why | Inline PIN setup | List after unlock |
| Device | PIN management, firmware, backups (tabs) | PIN unavailable; firmware/backups browsable | Firmware tab writable | PIN can be set | PIN can be changed |
| Settings | Theme, data directory, about, diagnostics | Fully available | Fully available | Fully available | Fully available |

Rule: **each page has exactly one primary CTA per state**; disabled buttons must
explain in place “why it is disabled and how to enable it”.

## 8. Implementation status

| Item | Status |
|---|---|
| 8.1 `FidoNoPin` state | Implemented: `clientPin: false` shows PIN setup instead of asking for a PIN |
| 8.2 First-use path | Implemented: flash → set PIN → open passkeys |
| 8.3 Overview PIN state | Implemented: shows unset/set/remaining attempts with one CTA |
| 8.4 Disabled-button explanations | Partial: firmware/backup pages explain the DFU port requirement; can be refined per control |
| 8.5 Polling interval and copy | Implemented: cheap 3-second enumeration; CTAP GetInfo only on local change, refresh, 30-second interval, or after an operation |
| 8.6 Error state hiding device state | Implemented: permission/busy errors no longer erase a discovered DFU/serial identity |
| 8.7 Recovery after PIN lockout | Open: backups contain `part0` (including PIN state), but cross-device restore and credential recovery after lockout are not supported product paths |

A `part0` backup is a device-bound snapshot, not a key export. The default copy
after PIN lockout remains “the PIN cannot be recovered; reset erases
credentials” until recovery has explicit safety boundaries and tests.

## 9. Copy rules

1. Every empty state = current state + reason + one next action; all three.
2. Headings use plain language; technical names go in secondary text
   (`credentialManagement` does not belong in a heading).
3. Every disabled control explains: “why it cannot be clicked now / how to make
   it clickable”.
4. Do not promise what the app cannot do: no private-key export, no cloud sync,
   no cross-device restore.
5. “No response” must distinguish: no power / enumeration failed / blank-board
   reboot / insufficient permission / busy.

## 10. Future work

1. Give every disabled firmware/backup control an in-place reason and DFU steps.
2. Define an explicit “no promises” boundary for recovery after PIN lockout, or
   implement supported same-device recovery after validation.
3. Promote application-level task state to a global surface (sidebar/title bar)
   so leaving the firmware page does not hide an active job.
4. Hardware acceptance for real DFU backup, flash, and restore — **done
   2026-12-29**; see `firmware-update.md` for the observed behavior.
