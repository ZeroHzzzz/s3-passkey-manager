import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeviceInfo, PasskeyCredential, PresenceState } from "./types";

vi.mock("./api", () => ({
  api: {
    listCredentials: vi.fn(),
    setPin: vi.fn(),
  },
}));

import { api } from "./api";
import {
  autoLockExpired,
  parseAutoLockMinutes,
  useAutoLockMinutes,
  usePasskeySession,
} from "./session";

const device: DeviceInfo = {
  path: "/dev/hidraw2",
  product: "Pico Key",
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

const credential: PasskeyCredential = {
  credentialId: "credential-id",
  rpId: "example.com",
  rpName: "Example",
  userId: "user-id",
  userName: "alice",
  userDisplayName: "Alice",
  algorithm: "ES256",
  credProtect: 1,
};

function makePresence(kind: PresenceState["kind"] = "fido"): PresenceState {
  return {
    kind,
    device: kind === "fido" ? device : null,
    lastDevice: kind === "fido" ? device : null,
    ports: [],
    dfuPort: null,
    serialPort: null,
    error: null,
    loading: false,
    refresh: vi.fn(),
  };
}

describe("auto-lock settings", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("persists the selected timeout", () => {
    localStorage.setItem("s3pm.autoLockMinutes", "15");
    const { result } = renderHook(() => useAutoLockMinutes());

    expect(result.current[0]).toBe(15);
    act(() => result.current[1](0));
    expect(localStorage.getItem("s3pm.autoLockMinutes")).toBe("0");
  });

  it("defaults to five minutes without a stored value", () => {
    expect(parseAutoLockMinutes(null)).toBe(5);
    expect(parseAutoLockMinutes("")).toBe(5);
    expect(parseAutoLockMinutes("not-a-number")).toBe(5);
  });

  it("accepts only the offered values", () => {
    expect(parseAutoLockMinutes("0")).toBe(0);
    expect(parseAutoLockMinutes("1")).toBe(1);
    expect(parseAutoLockMinutes("15")).toBe(15);
    expect(parseAutoLockMinutes("30")).toBe(30);
    expect(parseAutoLockMinutes("7")).toBe(5);
  });

  it("computes expiry and treats zero as never", () => {
    expect(autoLockExpired(1_000, 1_000 + 299_999, 5)).toBe(false);
    expect(autoLockExpired(1_000, 1_000 + 300_000, 5)).toBe(true);
    expect(autoLockExpired(0, Number.MAX_SAFE_INTEGER, 0)).toBe(false);
  });
});

describe("passkey session", () => {
  beforeEach(() => {
    vi.mocked(api.listCredentials).mockReset();
    vi.mocked(api.setPin).mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("unlocks once and clears on lock", async () => {
    vi.mocked(api.listCredentials).mockResolvedValue([credential]);
    const { result } = renderHook(() => usePasskeySession(makePresence(), 5));

    await act(async () => {
      await result.current.unlock("1234");
    });
    expect(result.current.unlocked).toBe(true);
    expect(result.current.credentials).toHaveLength(1);

    act(() => result.current.lock());
    expect(result.current.unlocked).toBe(false);
    expect(result.current.credentials).toHaveLength(0);
  });

  it("ignores a read that resolves after lock", async () => {
    const read = Promise.withResolvers<PasskeyCredential[]>();
    vi.mocked(api.listCredentials).mockReturnValue(read.promise);
    const { result } = renderHook(() => usePasskeySession(makePresence(), 5));

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.unlock("1234");
    });
    act(() => result.current.lock());
    await act(async () => {
      read.resolve([credential]);
      await pending;
    });

    expect(result.current.unlocked).toBe(false);
    expect(result.current.credentials).toHaveLength(0);
  });

  it("locks after the inactivity timeout", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    vi.mocked(api.listCredentials).mockResolvedValue([credential]);
    const { result } = renderHook(() => usePasskeySession(makePresence(), 1));

    await act(async () => {
      await result.current.unlock("1234");
    });
    expect(result.current.unlocked).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(65_000);
    });
    expect(result.current.unlocked).toBe(false);
  });

  it("locks on focus after the timeout expired", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    vi.mocked(api.listCredentials).mockResolvedValue([credential]);
    const { result } = renderHook(() => usePasskeySession(makePresence(), 1));

    await act(async () => {
      await result.current.unlock("1234");
    });
    vi.setSystemTime(new Date("2026-01-01T00:01:01Z"));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    expect(result.current.unlocked).toBe(false);
  });

  it("does not auto-lock when the timeout is disabled", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    vi.mocked(api.listCredentials).mockResolvedValue([credential]);
    const { result } = renderHook(() => usePasskeySession(makePresence(), 0));

    await act(async () => {
      await result.current.unlock("1234");
    });
    await act(async () => {
      vi.advanceTimersByTime(3_600_000);
    });

    expect(result.current.unlocked).toBe(true);
  });

  it("locks immediately when the window becomes hidden", async () => {
    vi.mocked(api.listCredentials).mockResolvedValue([credential]);
    const { result } = renderHook(() => usePasskeySession(makePresence(), 5));

    await act(async () => {
      await result.current.unlock("1234");
    });
    expect(result.current.unlocked).toBe(true);

    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    Object.defineProperty(document, "hidden", { configurable: true, value: false });

    expect(result.current.unlocked).toBe(false);
  });

  it("locks when the device disappears", async () => {
    vi.mocked(api.listCredentials).mockResolvedValue([credential]);
    const { result, rerender } = renderHook(
      ({ current }: { current: PresenceState }) => usePasskeySession(current, 5),
      { initialProps: { current: makePresence() } },
    );

    await act(async () => {
      await result.current.unlock("1234");
    });
    expect(result.current.unlocked).toBe(true);

    rerender({ current: makePresence("none") });
    expect(result.current.unlocked).toBe(false);
  });

  it("sets a PIN and unlocks with it", async () => {
    vi.mocked(api.setPin).mockResolvedValue(undefined);
    vi.mocked(api.listCredentials).mockResolvedValue([credential]);
    const current = makePresence();
    const { result } = renderHook(() => usePasskeySession(current, 5));

    await act(async () => {
      await result.current.setup("4321");
    });

    expect(api.setPin).toHaveBeenCalledWith("4321");
    expect(result.current.unlocked).toBe(true);
    expect(current.refresh).toHaveBeenCalled();
  });

  it("locks when a sync fails with a PIN error", async () => {
    vi.mocked(api.listCredentials).mockResolvedValueOnce([credential]);
    const { result } = renderHook(() => usePasskeySession(makePresence(), 5));
    await act(async () => {
      await result.current.unlock("1234");
    });

    vi.mocked(api.listCredentials).mockRejectedValue({
      code: "pin_invalid",
      message: "0x31 CTAP2_ERR_PIN_INVALID PIN Invalid.",
    });
    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.unlocked).toBe(false);
    expect(result.current.unlockError).toContain("PIN 错误");
  });

  it("keeps the session on a transient sync error", async () => {
    vi.mocked(api.listCredentials).mockResolvedValueOnce([credential]);
    const { result } = renderHook(() => usePasskeySession(makePresence(), 5));
    await act(async () => {
      await result.current.unlock("1234");
    });

    vi.mocked(api.listCredentials).mockRejectedValue("network down");
    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.unlocked).toBe(true);
    expect(result.current.error).toContain("network down");
    expect(result.current.credentials).toHaveLength(1);
  });

  it("maps a wrong PIN and refreshes the device state", async () => {
    const current = makePresence();
    vi.mocked(api.listCredentials).mockRejectedValue({
      code: "pin_invalid",
      message: "0x31 CTAP2_ERR_PIN_INVALID PIN Invalid.",
    });
    const { result } = renderHook(() => usePasskeySession(current, 5));

    await act(async () => {
      await result.current.unlock("0000");
    });

    expect(result.current.unlocked).toBe(false);
    expect(result.current.unlockError).toContain("PIN 错误");
    expect(current.refresh).toHaveBeenCalled();
  });
});
