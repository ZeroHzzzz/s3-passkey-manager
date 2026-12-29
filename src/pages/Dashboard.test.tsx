import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DeviceInfo, PresenceState } from "../lib/types";
import { Dashboard } from "./Dashboard";

const baseDevice: DeviceInfo = {
  path: "/dev/hidraw2",
  product: "pico-fido",
  serial: "S3-TEST",
  firmwareVersion: "8.4",
  firmwareVersionRaw: 0x0804,
  ctapVersions: ["U2F_V2", "FIDO_2_3"],
  extensions: [],
  aaguid: "test-aaguid",
  options: { clientPin: true },
  transports: ["usb"],
  clientPin: true,
  pinMinLength: 4,
  pinRetries: 8,
  lastSeen: null,
};

function makePresence(device: DeviceInfo): PresenceState {
  return {
    kind: "fido",
    device,
    lastDevice: device,
    ports: [],
    dfuPort: null,
    serialPort: null,
    error: null,
    loading: false,
    refresh: vi.fn(),
  };
}

afterEach(cleanup);

describe("Dashboard PIN action", () => {
  it("routes an unset PIN to the device PIN tab", () => {
    const navigate = vi.fn();
    render(
      <Dashboard
        presence={makePresence({ ...baseDevice, clientPin: false })}
        onNavigate={navigate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "设置 PIN" }));
    expect(navigate).toHaveBeenCalledWith("device", "pin");
  });

  it("opens passkeys when the PIN is ready", () => {
    const navigate = vi.fn();
    render(
      <Dashboard presence={makePresence(baseDevice)} onNavigate={navigate} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "打开通行密钥" }));
    expect(navigate).toHaveBeenCalledWith("passkeys");
  });

  it("sends a locked PIN to the PIN status tab", () => {
    const navigate = vi.fn();
    render(
      <Dashboard
        presence={makePresence({ ...baseDevice, pinRetries: 0 })}
        onNavigate={navigate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "查看 PIN 状态" }));
    expect(navigate).toHaveBeenCalledWith("device", "pin");
  });
});
