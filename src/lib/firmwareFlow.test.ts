import { describe, expect, it } from "vitest";

import { deriveFirmwareView, type FirmwareViewInput } from "./firmwareFlow";
import type { DeviceInfo, FirmwareImageInfo, JobInfo, ReleaseInfo } from "./types";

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

const image: FirmwareImageInfo = {
  path: "/tmp/firmware.bin",
  size: 800_000,
  sha256: "a".repeat(64),
  flashSize: 4 * 1024 * 1024,
  flashSizeText: "4 MB",
  flashMode: "dio",
  flashFreq: "80 MHz",
  partitions: [],
  credentialPartition: null,
  appPartition: null,
  warnings: [],
  releaseTag: "v8.4",
};

const release: ReleaseInfo = {
  tag: "v8.4",
  name: "Pico FIDO 8.4",
  htmlUrl: "https://example.invalid",
  body: null,
  publishedAt: "2026-01-01T00:00:00Z",
  asset: { name: "pico_fido_esp32s3-8.4.bin", url: "x", size: 1, digest: null },
};

function input(overrides: Partial<FirmwareViewInput> = {}): FirmwareViewInput {
  return {
    device,
    flashVersion: { data: null, loading: false, error: null },
    release,
    image,
    backup: true,
    port: "/dev/ttyACM0",
    jobId: null,
    job: null,
    jobError: null,
    starting: false,
    blockedBySecurity: false,
    ...overrides,
  };
}

describe("deriveFirmwareView", () => {
  it("marks a matching firmware as up to date", () => {
    const view = deriveFirmwareView(input());
    expect(view.upToDate).toBe(true);
    expect(view.statusLabel).toBe("已是最新");
    expect(view.canStart).toBe(true);
  });

  it("forces a part0 backup when the flash version is unreadable", () => {
    const view = deriveFirmwareView(
      input({
        device: null,
        flashVersion: { data: null, loading: false, error: "read failed" },
        release: null,
      }),
    );
    expect(view.firmwareUnknown).toBe(true);
    expect(view.wantsBackup).toBe(true);
    expect(view.statusLabel).toBe("版本未知");
  });

  it("does not force a backup on a confirmed blank flash", () => {
    const view = deriveFirmwareView(
      input({
        device: null,
        flashVersion: { data: null, loading: false, error: null },
        release: null,
        backup: false,
      }),
    );
    expect(view.hasFirmware).toBe(false);
    expect(view.wantsBackup).toBe(false);
  });

  it("stays busy when job status is unknown", () => {
    const view = deriveFirmwareView(
      input({ jobId: "job-1", job: null, jobError: "network down" }),
    );
    expect(view.resuming).toBe(true);
    expect(view.updateBusy).toBe(true);
    expect(view.canStart).toBe(false);
  });

  it("unlocks after a finished job, not while it is running", () => {
    const running: JobInfo = {
      id: "job-1",
      kind: "firmware-update",
      state: "running",
      progress: 40,
      message: "writing",
      log: [],
      result: null,
      error: null,
      errorCode: null,
    };
    expect(deriveFirmwareView(input({ jobId: "job-1", job: running })).updateBusy).toBe(
      true,
    );
    const done: JobInfo = { ...running, state: "done", progress: 100 };
    const view = deriveFirmwareView(input({ jobId: "job-1", job: done }));
    expect(view.updateBusy).toBe(false);
    expect(view.canStart).toBe(true);
  });

  it("blocks starting while security refuses the target", () => {
    const view = deriveFirmwareView(input({ blockedBySecurity: true }));
    expect(view.canStart).toBe(false);
  });
});
