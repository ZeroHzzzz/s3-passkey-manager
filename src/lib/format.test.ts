import { describe, expect, it } from "vitest";

import {
  backupFileName,
  compareFirmwareVersions,
  credProtectLabel,
  ctapVersionLabel,
  displayFirmwareVersion,
  firmwareVersionNumber,
  pinByteLength,
  pinErrorMessage,
} from "./format";

describe("firmwareVersionNumber", () => {
  it("normalizes release tags and descriptor strings", () => {
    expect(firmwareVersionNumber("v8.4")).toBe("8.4");
    expect(firmwareVersionNumber("v8.0-dirty")).toBe("8.0");
    expect(firmwareVersionNumber(" 8.4.1 ")).toBe("8.4.1");
    expect(firmwareVersionNumber(null)).toBeNull();
    expect(firmwareVersionNumber("")).toBeNull();
  });
});

describe("displayFirmwareVersion", () => {
  it("drops only the release prefix", () => {
    expect(displayFirmwareVersion("v8.4")).toBe("8.4");
    expect(displayFirmwareVersion("v8.0-dirty")).toBe("8.0-dirty");
    expect(displayFirmwareVersion(" 8.4 ")).toBe("8.4");
    expect(displayFirmwareVersion(null)).toBeNull();
  });
});

describe("compareFirmwareVersions", () => {
  it("compares numeric components", () => {
    expect(compareFirmwareVersions("8.10", "8.4")).toBeGreaterThan(0);
    expect(compareFirmwareVersions("8.4", "8.4.0")).toBe(0);
    expect(compareFirmwareVersions("8.0", "8.4")).toBeLessThan(0);
  });
});

describe("credProtectLabel", () => {
  it("uses Chinese protection labels", () => {
    expect(credProtectLabel(1)).toBe("UV 可选");
    expect(credProtectLabel(2)).toBe("UV 可选 + 清单");
    expect(credProtectLabel(3)).toBe("UV 必需");
    expect(credProtectLabel(null)).toBe("默认");
  });
});

describe("ctapVersionLabel", () => {
  it("turns CTAP constants into readable labels", () => {
    expect(ctapVersionLabel("U2F_V2")).toBe("U2F");
    expect(ctapVersionLabel("FIDO_2_0")).toBe("CTAP 2.0");
    expect(ctapVersionLabel("FIDO_2_1")).toBe("CTAP 2.1");
    expect(ctapVersionLabel("FIDO_2_3")).toBe("CTAP 2.3");
    expect(ctapVersionLabel("unknown")).toBe("unknown");
  });
});

describe("backupFileName", () => {
  it("uses a unique timestamped bin name", () => {
    expect(backupFileName()).toMatch(/^part0-\d{8}-\d{6}\.bin$/);
  });
});

describe("pinByteLength", () => {
  it("counts UTF-8 bytes, not characters", () => {
    expect(pinByteLength("1234")).toBe(4);
    expect(pinByteLength("密密密密")).toBe(12);
  });
});

describe("pinErrorMessage", () => {
  it("keeps set and unlock context apart", () => {
    const authInvalid = { code: "pin_auth_invalid", message: "" };
    expect(pinErrorMessage(authInvalid, 4, "set")).toContain("无法再次设置");
    expect(pinErrorMessage(authInvalid, 4, "unlock")).toContain("认证失败");
  });

  it("distinguishes a wrong current PIN when changing", () => {
    const invalid = { code: "pin_invalid", message: "" };
    expect(pinErrorMessage(invalid, 4, "unlock")).toBe("PIN 错误。");
    expect(pinErrorMessage(invalid, 4, "change")).toBe("当前 PIN 错误。");
  });

  it("reports the length policy", () => {
    expect(
      pinErrorMessage({ code: "pin_length", message: "" }, 6, "set"),
    ).toContain("4–63");
    expect(
      pinErrorMessage({ code: "pin_policy", message: "" }, 6, "set"),
    ).toContain("至少 6 位");
  });
});
