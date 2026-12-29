import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FirmwareImageInfo } from "../lib/types";
import { FirmwareActions } from "./FirmwareActions";

type Props = ComponentProps<typeof FirmwareActions>;

const image: FirmwareImageInfo = {
  path: "/tmp/pico-fido.bin",
  size: 1_000_000,
  sha256: "a".repeat(64),
  flashSize: 4 * 1024 * 1024,
  flashSizeText: "4 MB",
  flashMode: "dio",
  flashFreq: "80 MHz",
  partitions: [],
  credentialPartition: null,
  appPartition: null,
  warnings: [],
  releaseTag: "v8.0",
};

function renderActions(overrides: Partial<Props> = {}) {
  const props: Props = {
    image: null,
    ports: [],
    port: null,
    hasFirmware: true,
    running: false,
    imageBusy: false,
    blockedBySecurity: false,
    canStart: false,
    canDownload: true,
    upToDate: true,
    newer: false,
    backup: true,
    backupRequired: false,
    onStart: vi.fn(),
    onDownload: vi.fn(),
    onBackupChange: vi.fn(),
    onPortChange: vi.fn(),
    ...overrides,
  };
  render(<FirmwareActions {...props} />);
  return props;
}

afterEach(cleanup);

describe("FirmwareActions", () => {
  it("labels the up-to-date download action accurately", () => {
    const props = renderActions();
    fireEvent.click(screen.getByRole("button", { name: "下载并重新安装" }));
    expect(props.onDownload).toHaveBeenCalledOnce();
  });

  it("forces and locks the part0 backup when the version is unknown", () => {
    renderActions({
      image,
      port: "/dev/ttyACM0",
      canStart: true,
      backupRequired: true,
    });

    const checkbox = screen.getByRole("checkbox") as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    expect(checkbox.disabled).toBe(true);
    expect(screen.getByText("版本读取失败，已强制备份 part0")).toBeTruthy();
  });

  it("lets a known firmware opt out of the backup", () => {
    const props = renderActions({
      image,
      port: "/dev/ttyACM0",
      canStart: true,
    });

    const checkbox = screen.getByRole("checkbox") as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    expect(checkbox.disabled).toBe(false);

    fireEvent.click(checkbox);
    expect(props.onBackupChange).toHaveBeenCalledWith(false);
  });
});
