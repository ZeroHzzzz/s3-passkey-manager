# Platform support and drivers

The device is deliberately driverless in normal use. It exposes standard USB
classes:

- **pico-fido running**: FIDO HID (usage page `0xF1D0`), the same class as a
  YubiKey.
- **ESP32-S3 ROM download mode**: USB Serial/JTAG, a CDC-ACM serial port.

Neither class needs a vendor kernel driver on current operating systems. The
manager application is only needed for firmware updates, backups, and the
resident-passkey inventory. Using the key as a passkey does not require the
manager or any driver.

## Matrix

| Platform | Passkey use (FIDO HID) | DFU / serial (updates) | Manager app |
|---|---|---|---|
| Windows 10/11 | In-box HID driver | In-box USB Serial (CDC-ACM) | Installer; no driver |
| macOS 13+ | Built-in HID | Built-in CDC-ACM | DMG; no driver; may ask for Input Monitoring |
| Linux | `usbhid` / `hidraw` + udev | `cdc_acm` + udev | AppImage/deb/rpm; udev rule |
| ChromeOS | Browser WebAuthn | Not a primary target | Not packaged |
| Android 10+ | USB-C OTG in Chrome | Not supported | Not packaged |
| iOS 16+ / iPadOS | USB-C external security key | Not supported | Not packaged |

## Linux permissions

The kernel drivers are already present. The only setup is device permissions.
The repository ships `udev/99-picokey.rules`:

```bash
sudo cp udev/99-picokey.rules /etc/udev/rules.d/
sudo udevadm control --reload-rules
sudo udevadm trigger
```

`TAG+="uaccess"` grants access to the currently logged-in seat. This covers the
normal desktop case. A system service or a remote SSH session does not have that
ACL; run the manager from the desktop session, or add an explicit group rule.

Do not install a WinUSB/libusb driver for the FIDO interface. If a tool such as
Zadig replaced the HID driver, remove the device in Device Manager and rescan.

## Windows

- The FIDO HID interface uses the in-box `hidusb` driver.
- The ESP32-S3 USB Serial/JTAG port usually appears as a standard
  "USB Serial Device" (CDC-ACM) with the in-box `usbser` driver.
- No CP210x/CH340 driver is involved: the SuperMini uses the ESP32-S3 native USB
  peripheral.
- Do not install Zadig/WinUSB for this device. It is not needed and can break HID
  access.
- A data-capable USB cable is still required; charge-only cables are the most
  common "not detected" cause.

## macOS

- HID and CDC-ACM are built in.
- Raw HID access from a third-party manager may trigger an Input Monitoring
  prompt under System Settings → Privacy & Security. Grant it if asked; browser
  WebAuthn use does not need the manager.
- Distributed builds need signing and notarization for a smooth Gatekeeper
  experience. This repository does not configure that yet.

## Android and iOS

Both platforms support external FIDO2 security keys over USB-C, but they are not
targets for the manager application in this project. Use the key directly from a
browser or the platform's passkey UI.

Older Lightning-based iPhones need a Camera Adapter; USB-C iPhones and iPads work
directly. Android needs USB host/OTG support, which most current devices provide.

## Physical convenience

The ESP32-S3 SuperMini has a **female USB-C** connector. To use it on another
computer, carry a short USB-C male-to-male cable or a male USB-C/A adapter. A
3D-printed case with cutouts for BOOT/RESET and the connector (for example,
MiniKey) makes it much more practical as a keychain device.

## Distribution status

The repository has an unsigned release workflow for Linux, Windows, and macOS
(`.github/workflows/release.yml`). Code signing and notarization are not configured
yet. To make the manager convenient on other computers, the remaining work is:

1. Windows MSI/NSIS installer, Authenticode-signed.
2. macOS DMG, signed and notarized.
3. Linux AppImage/deb/rpm with the udev rule installed by the package.
4. A short first-run help panel that explains DFU mode and permissions.
