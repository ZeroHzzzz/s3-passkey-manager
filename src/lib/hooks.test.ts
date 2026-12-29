import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeviceInfo, SerialPortInfo } from "./types";

vi.mock("./api", () => ({
  api: {
    deviceInfo: vi.fn(),
    listFidoDevices: vi.fn(),
    listPorts: vi.fn(),
  },
}));

import { api } from "./api";
import { useAskBackupPath, useDfuPort, usePresence } from "./hooks";

const device: DeviceInfo = {
  path: "/dev/hidraw2",
  product: "pico-fido",
  serial: "S3-TEST",
  firmwareVersion: "8.4",
  firmwareVersionRaw: 0x0804,
  ctapVersions: ["FIDO_2_3"],
  extensions: [],
  aaguid: "test-aaguid",
  options: { clientPin: true },
  transports: ["usb"],
  clientPin: true,
  pinMinLength: 4,
  pinRetries: 8,
  lastSeen: null,
};

const dfuPort: SerialPortInfo = {
  device: "/dev/ttyACM0",
  vid: 0x303a,
  pid: 0x1001,
  description: "USB JTAG/serial debug unit",
  isDfu: true,
};

const serialPort: SerialPortInfo = {
  device: "/dev/ttyACM1",
  vid: 0x303a,
  pid: 0x1001,
  description: "USB serial",
  isDfu: false,
};

afterEach(cleanup);

describe("usePresence", () => {
  beforeEach(() => {
    vi.mocked(api.deviceInfo).mockReset();
    vi.mocked(api.listFidoDevices).mockReset();
    vi.mocked(api.listPorts).mockReset();
  });

  it("reports a FIDO key and keeps it ahead of a DFU port", async () => {
    vi.mocked(api.deviceInfo).mockResolvedValue(device);
    vi.mocked(api.listFidoDevices).mockResolvedValue([
      { path: device.path, product: device.product, serial: device.serial, vid: 0x2e8a, pid: 0x10fe },
    ]);
    vi.mocked(api.listPorts).mockResolvedValue([dfuPort]);

    const { result } = renderHook(() => usePresence(false));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.kind).toBe("fido");
    expect(result.current.device).toEqual(device);
    expect(result.current.dfuPort).toEqual(dfuPort);
  });

  it("reports DFU when the device is not running pico-fido", async () => {
    vi.mocked(api.listFidoDevices).mockResolvedValue([]);
    vi.mocked(api.listPorts).mockResolvedValue([dfuPort]);

    const { result } = renderHook(() => usePresence(false));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.kind).toBe("dfu");
    expect(result.current.dfuPort?.device).toBe("/dev/ttyACM0");
  });

  it("reports a serial port that is not FIDO", async () => {
    vi.mocked(api.listFidoDevices).mockResolvedValue([]);
    vi.mocked(api.listPorts).mockResolvedValue([serialPort]);

    const { result } = renderHook(() => usePresence(false));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.kind).toBe("serial");
    expect(result.current.serialPort?.device).toBe("/dev/ttyACM1");
  });

  it("keeps the previous device on a transient CTAP failure", async () => {
    vi.mocked(api.deviceInfo).mockResolvedValueOnce(device);
    vi.mocked(api.listFidoDevices).mockResolvedValue([
      { path: device.path, product: device.product, serial: device.serial, vid: 0x2e8a, pid: 0x10fe },
    ]);
    vi.mocked(api.listPorts).mockResolvedValue([]);

    const { result } = renderHook(() => usePresence(false));
    await waitFor(() => expect(result.current.kind).toBe("fido"));

    vi.mocked(api.deviceInfo).mockRejectedValue(new Error("busy"));
    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.device).toEqual(device);
    expect(result.current.kind).toBe("fido");
    expect(result.current.error).toContain("busy");
  });

  it("surfaces device access errors", async () => {
    vi.mocked(api.deviceInfo).mockRejectedValue(new Error("permission denied"));
    vi.mocked(api.listFidoDevices).mockResolvedValue([
      { path: device.path, product: device.product, serial: device.serial, vid: 0x2e8a, pid: 0x10fe },
    ]);
    vi.mocked(api.listPorts).mockResolvedValue([]);

    const { result } = renderHook(() => usePresence(false));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.kind).toBe("error");
    expect(result.current.error).toContain("permission denied");
  });
});

describe("useDfuPort", () => {
  const second: SerialPortInfo = { ...dfuPort, device: "/dev/ttyACM2" };

  it("selects the only DFU port automatically", async () => {
    const { result } = renderHook(() => useDfuPort([dfuPort]));
    await waitFor(() => expect(result.current[0]).toBe(dfuPort.device));
  });

  it("clears instead of retargeting when a second board is present", async () => {
    const { result, rerender } = renderHook(
      ({ ports }: { ports: SerialPortInfo[] }) => useDfuPort(ports),
      { initialProps: { ports: [dfuPort] } },
    );
    await waitFor(() => expect(result.current[0]).toBe(dfuPort.device));

    rerender({ ports: [second] });
    await waitFor(() => expect(result.current[0]).toBeNull());
  });
});

describe("useAskBackupPath", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("asks by default and persists a disabled preference", () => {
    const { result } = renderHook(() => useAskBackupPath());
    expect(result.current[0]).toBe(true);

    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    expect(localStorage.getItem("s3pm.askBackupPath")).toBe("false");
  });

  it("restores a saved preference", () => {
    localStorage.setItem("s3pm.askBackupPath", "false");
    const { result } = renderHook(() => useAskBackupPath());
    expect(result.current[0]).toBe(false);
  });
});
