# ADR 0002: pure safety planners, one DFU session, typed IPC

## Status

Accepted.

## Context

The first implementation validated images, but update and restore safety was
spread across command handlers, service methods, and UI booleans. Hardware
operations opened a new serial connection several times per update, errors
crossed the IPC boundary as strings, and the UI could unlock its start button
on a transient job-status error.

## Decision

- Keep the Tauri/React/Rust stack.
- Put update and restore policy in pure `plan_update` / `plan_restore` functions
  returning a stable `SafetyError` code. They take a `BoardProfile` and do not
  perform I/O.
- Carry the validated image bytes in `UpdatePlan`; flash those bytes rather than
  re-reading a path.
- Expose one `DfuSession` per operation so security checks, the live partition
  table, the `part0` backup, and the image write share one ROM handshake.
- Use one `OperationGate` lease plus a typed job state machine. The frontend
  treats an unknown job status as busy.
- Serialize command errors as `{ code, message }`; localize in the UI.
- Treat presence as cheap enumeration. Open CTAP on change, explicit refresh, a
  30-second interval, or after an operation.

## Consequences

- Dangerous decisions are unit-testable with synthetic images/tables/devices.
- The live `part0` layout and backup provenance are checked before writes.
- A second concurrent flash is impossible through the supported command surface.
- The command layer must keep the operation gate and job state in sync; the
  frontend must keep “unknown” distinct from “idle”.
