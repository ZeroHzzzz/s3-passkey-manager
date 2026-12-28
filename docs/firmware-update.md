# Firmware bootstrap and update

## Why this is not a normal OTA update

pico-fido's ESP32-S3 build uses this partition table:

```text
nvs        data nvs   0x11000  0x6000
phy_init   data phy   0x17000  0x1000
factory    app  factory 0x20000 1M
part0      0x40 0x01  0x200000 1M
```

There is no `otadata`, no `ota_0`, and no `ota_1` partition. The running
application cannot stage a second image.

The firmware also has no software path into the ROM download mode:

- `CTAPHID_REBOOT` is defined in the HID header but is not handled.
- The rescue APDU's reboot command is compiled only for the Raspberry Pi Pico
  platform.
- While pico-fido runs, the USB OTG controller owns the PHY, so the ESP32-S3 USB
  Serial/JTAG interface is not available.

Consequences:

- Updating requires the ESP32-S3 ROM bootloader.
- The user must enter DFU mode physically: hold **BOOT**, plug in USB (or press
  **RESET**), then release **BOOT**.
- The host must write a merged image or a signed application image through
  `espflash`.

This project does not modify, patch, or re-sign pico-fido. It only writes
official release artifacts or a file the user selected.

## Image layout

The official ESP32-S3 asset is a merged image written at `0x0`:

```text
0x00000  bootloader
0x08000  partition table
0x20000  application
```

`part0` starts at `0x200000`. The official images are under 1 MB (8.0:
751,344 bytes; 8.4: 821,312 bytes), so they end well before `part0`;
flashing them does not touch resident credentials.

Asset names changed between releases: 8.0 used
`pico_fido_esp32-s3_8.0.bin`, while 8.4 uses
`pico_fido_esp32s3-8.4.bin`. The resolver accepts both spellings.

The updater still validates this on every image:

- ESP image magic `0xE9`
- flash-size code in the image header
- partition-table magic `0xAA50`
- presence of a `part0` partition
- image end does not overlap `part0`
- image end stays inside the app partition
- image fits the 4 MB target

If any check fails, the update is refused.

## Update flow

1. Resolve the latest official pico-fido release, or accept a local `.bin`.
2. Download the ESP32-S3 asset to the application cache.
3. Parse and validate the image.
4. Show the SHA-256 and the partition layout.
5. Ask the user to enter DFU mode.
6. Poll for an ESP32-S3 USB Serial/JTAG port (`303A:1001`).
7. Read the live partition table and locate `part0`.
8. Back up `part0` to the application data directory with a JSON sidecar.
9. Write the merged image at `0x0` with `espflash`.
10. Wait for the HID device to re-enumerate.
11. Compare the new firmware version reported by `authenticatorGetInfo`.

Whole-flash erase is not part of the normal flow. A destructive reinstall is a
separate, explicitly confirmed action.

## Secure Boot and Flash Encryption

`espflash` can read the target's security information. Two states change the
update rules:

- **Secure Boot enabled**: the ROM verifies the application signature against a
  key digest burned into eFuse. An official pico-fido image is not signed with
  the user's key, so it will not boot. The updater must refuse or require an
  explicit override and a correctly signed image.
- **Flash Encryption enabled**: writing plaintext through the ROM bootloader may
  not produce a bootable image depending on the provisioning mode. The updater
  must detect the state and warn rather than silently writing.

The first implementation reads and displays this state. It does not attempt to
provision or re-key a device.

## Backups

`part0` contains the resident credential store. The updater reads exactly the
partition size reported by the live partition table and verifies the resulting
file size before writing the image.

Backups are written to a path chosen in a save dialog (the prompt can be turned
off), or to the configured backup directory with a unique name. Chosen paths
outside that directory are indexed so they stay in the backup list. Default
location:

```text
backups/part0-YYYYMMDD-HHMMSS-<sha256-prefix>.bin
backups/part0-YYYYMMDD-HHMMSS-<sha256-prefix>.json
```

The JSON sidecar records the offset, size, SHA-256, creation time, device serial
(if known), and firmware version. Files are created with `0600` permissions.

A backup is not a portable key export. It is a device-bound credential partition
snapshot; restoring it on another board is not supported.

## Future work (not in scope)

- A firmware patch that handles a vendor HID "reboot to DFU" command would allow
  one-click updates. This project deliberately stays compatible with the
  official firmware, so that remains a future proposal rather than a dependency.
- OTA would require a new partition table with A/B slots and a rollback-aware
  update protocol, which is a firmware project rather than a host tool.
