# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Tauri 2 desktop shell with a React 19 + TypeScript UI and a CSS design system.
- Device dashboard backed by CTAP2 `authenticatorGetInfo`.
- Read-only resident passkey inventory through `authenticatorCredentialManagement`.
- Firmware bootstrap/update flow: GitHub release resolution, image header and
  partition-table validation, `part0` backup, ROM DFU flashing, and version
  verification.
- `part0` backup history and restore.
- Secure Boot / Flash Encryption detection in DFU mode; the updater refuses
  unsigned images on hardened targets.
- Linux udev rules for pico-fido HID and ESP32-S3 USB Serial/JTAG.
- CI for formatting, clippy, Rust tests, and the frontend build.
