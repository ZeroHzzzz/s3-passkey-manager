import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SerialPortInfo } from "../lib/types";

vi.mock("../lib/api", () => ({
  api: {
    listBackups: vi.fn(),
    backupDir: vi.fn(),
    pickDirectory: vi.fn(),
    setBackupDir: vi.fn(),
    pickBackupFile: vi.fn(),
    createBackup: vi.fn(),
    restoreBackup: vi.fn(),
  },
}));

import { api } from "../lib/api";
import { Backups } from "./Backups";

const dfuPort: SerialPortInfo = {
  device: "/dev/ttyACM0",
  vid: 0x303a,
  pid: 0x1001,
  description: "USB JTAG/serial debug unit",
  isDfu: true,
};

beforeEach(() => {
  localStorage.clear();
  vi.mocked(api.listBackups).mockReset().mockResolvedValue([]);
  vi.mocked(api.backupDir).mockReset().mockResolvedValue("/tmp/backups");
  vi.mocked(api.pickDirectory).mockReset();
  vi.mocked(api.setBackupDir).mockReset();
  vi.mocked(api.pickBackupFile).mockReset();
  vi.mocked(api.createBackup).mockReset();
  vi.mocked(api.restoreBackup).mockReset();
});

afterEach(cleanup);

describe("Backups", () => {
  it("shows the empty state and blocks creation without a DFU port", async () => {
    render(<Backups device={null} ports={[]} />);

    expect(await screen.findByText("还没有备份")).toBeTruthy();
    const create = screen.getByRole("button", { name: "创建 part0 备份" });
    expect((create as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("创建前会弹出保存对话框。")).toBeTruthy();
  });

  it("enables creation with a DFU port and follows the saved dialog preference", async () => {
    localStorage.setItem("s3pm.askBackupPath", "false");
    render(<Backups device={null} ports={[dfuPort]} />);

    await screen.findByText("还没有备份");
    const create = screen.getByRole("button", { name: "创建 part0 备份" });
    await waitFor(() => expect((create as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByText("直接保存到默认备份目录。")).toBeTruthy();
    expect(screen.queryByText("创建前会弹出保存对话框。")).toBeNull();
  });
});
