# Security policy

S3 Passkey Manager handles a hardware authenticator, its PIN, and backups of the
credential partition. Treat security reports seriously.

## Supported versions

The project is alpha and has no stable releases yet. Security fixes are applied
to the `main` branch.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting for this repository. Do not open a
public issue with exploit details, PINs, firmware dumps, or backup contents.

Include:

- affected version or commit
- operating system and device model
- a minimal reproduction
- impact and any known mitigations

## Security scope

In scope:

- host-side USB HID / serial handling
- PIN lifetime and memory handling
- firmware download and image validation
- `part0` backup and restore logic
- local metadata and backup file permissions
- the local Tauri command surface

Out of scope:

- vulnerabilities in pico-fido firmware itself; report those to
  [polhenarejos/pico-fido](https://github.com/polhenarejos/pico-fido)
- physical attacks that require opening the ESP32-S3 board
- relying-party behavior on websites where passkeys are registered

## Threat model notes

- The ESP32-S3 has no dedicated secure element. The default pico-fido build does
  not encrypt the credential partition at rest. A stolen device can be dumped
  unless Secure Boot and Flash Encryption are provisioned. This application warns
  about that state but cannot make an unprovisioned board equivalent to a
  commercial security key.
- The production UI is a Tauri WebView, not a local HTTP server. It has no network
  listener; the capability file limits core/plugin permissions, the custom command surface
  is registered explicitly in `src-tauri/src/lib.rs`, and the CSP blocks remote
  scripts, objects, and frames. The Vite dev server binds to `127.0.0.1` only; do not
  expose it to a network.
- PINs are never written to disk or logs. They live in memory only while the session
  is unlocked and are cleared on lock, idle timeout, window hide, device removal, or
  process exit.
- Backups contain the credential partition and are sensitive even when the
  partition is encrypted. Store them with restrictive permissions and never
  attach them to an issue.
