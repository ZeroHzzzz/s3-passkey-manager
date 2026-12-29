# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-29

### Added

- Tauri 2 desktop shell with a React 19 + TypeScript UI and a CSS design system.
- Device dashboard backed by CTAP2 `authenticatorGetInfo`, including whether a
  PIN is set, the device minimum PIN length, and remaining retries.
- First-run PIN initialization through CTAP2 `authenticatorClientPIN` setPIN,
  with separate set, unlock, and locked states in the passkey inventory.
- PIN change through `authenticatorClientPIN` changePIN, including current-PIN
  verification and new-PIN confirmation.
- App-wide passkey unlock session: unlock once, keep it across pages, lock
  manually or after a configurable inactivity timeout, and lock on device
  removal or PIN change.
- Four-page navigation (Overview, Passkeys, Device, Settings); PIN, firmware, and
  backups share one Device page with tabs, and Settings is limited to app
  preferences, data location, and version info.
- Read-only resident passkey inventory through `authenticatorCredentialManagement`.
- Firmware bootstrap/update flow: GitHub release resolution, image header and
  partition-table validation, `part0` backup, ROM DFU flashing, and version
  verification. Blank flash is detected and skips the (nonexistent) `part0`
  backup instead of failing the install.
- `part0` backup history and restore. Each backup can be saved through a file
  dialog (prompt toggleable) or written to the configured directory with a
  unique, non-overwriting name; external paths are indexed, and the full path is
  shown after each backup.
- Secure Boot / Flash Encryption detection in DFU mode; the updater refuses
  unsigned images on hardened targets.
- Linux udev rules for pico-fido HID and ESP32-S3 USB Serial/JTAG.
- ESLint with React Hooks rules, wired into local checks and CI.
- CI for formatting, clippy, Rust tests, frontend lint, frontend tests, and the frontend build.
- Typed command errors with stable codes, and a single-device operation gate.
- Hardware verification of CTAP enumeration, PIN unlock/change, resident inventory,
  and session lock on a Pico Key 8.4 (2026-12-29).
- Hardware verification of in-app DFU `part0` backup, update, restore with
  write-back verification, serial-mismatch rejection, and a resident credential
  surviving both update and restore (2026-12-29).

### Changed

- Update and restore safety moved into pure planners that reject missing app
  partitions, moved/overlapping `part0`, unstable layouts, wrong device serials, and
  hardened targets before any write.
- Update writes the exact byte sequence whose SHA-256 was confirmed instead of
  re-reading the image path.
- One `DfuSession` now covers security checks, live partition reading, backup, and
  flashing instead of reopening the serial port for each step.
- The passkey session locks when the window is hidden or minimized, in addition to the
  configurable idle timeout and manual lock.
- Preferences and backup metadata use atomic writes; backups use `create_new` and
  `0600` permissions.
- The UI uses stable error codes and no longer matches English error text.
- Linux udev rules now cover the upstream `2e8a:10fe` identity, with the legacy
  `feff:fcfd` identity retained.

### Fixed

- A second device operation is rejected instead of racing the same USB device.
- A transient job-status failure no longer re-enables the update button while a
  write may still be running.
- Submitting a PIN clears it from the DOM, including after a failed attempt.
- Closing the window during an active device operation is blocked and reported.
- Release downloads verify the asset digest and replace the cached file atomically.
- The app icon and favicon now use the Pico Keys mark instead of the Tauri default;
  attribution and licensing are recorded in `assets/README.md`.

### Security

- Strict production CSP and an explicit Tauri capability list.
- GitHub release assets are selected by platform and checked against the release
  digest when present.
- PIN length is validated by UTF-8 byte length, matching the CTAP limit.
