# ADR 0001: Tauri 2, React, and Rust

## Status

Accepted.

## Context

The application must:

- access USB HID devices directly for CTAP2
- access USB Serial/JTAG devices for ESP32-S3 DFU
- run natively on Linux, Windows, and macOS
- avoid a bundled Python runtime
- keep the dangerous firmware logic testable without a GUI

The repository owner already uses Tauri 2 and React for a desktop application,
so the team is familiar with the build and packaging model.

## Decision

Use Tauri 2 with a React + TypeScript frontend and a Rust backend.

- `crates/passkey-core` contains all device, image, release, flashing, and
  storage logic.
- `src-tauri` exposes a narrow command surface and typed job status.
- The UI is a normal Vite application.

Key Rust crates:

| Concern | Crate |
|---|---|
| CTAP2 / HID / PIN / credential management | `ctap-hid-fido2` |
| ESP32-S3 DFU / flash read-write / security info | `espflash` |
| Local metadata (planned) | `rusqlite` |
| GitHub releases | `reqwest` |
| Serialization | `serde` |
| Errors | `thiserror` |

## Alternatives considered

### Python + FastAPI + local web UI

Rejected. It requires a Python runtime or a frozen interpreter, makes USB HID
and serial access platform-specific, and the repository owner explicitly asked
for a non-Python implementation.

### Electron + Node

Rejected. It bundles a large Chromium runtime, and native USB HID/serial modules
add another native build surface. Tauri gives the same React UI model with a
smaller shell and a Rust core.

### Rust CLI only

Rejected for the first version. The firmware update flow benefits from an
interactive UI: image details, digest confirmation, DFU instructions, progress,
and backup history. A CLI can be added later on top of the same core crate.

### Go + Wails

Viable, but the CTAP and ESP flashing ecosystems are stronger in Rust, and the
existing project conventions are Tauri + Rust.

## Consequences

- The application needs platform WebView dependencies (WebKitGTK on Linux,
  WebView2 on Windows, WKWebView on macOS).
- Cross-platform packaging and code signing remain separate work.
- The Rust core can be tested with `cargo test` without launching the UI.
- The Tauri command surface must be reviewed carefully because it can write
  firmware and read credential metadata.
