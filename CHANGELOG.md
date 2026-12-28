# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
- CI for formatting, clippy, Rust tests, and the frontend build.
