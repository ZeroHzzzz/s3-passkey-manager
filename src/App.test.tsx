import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "";
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.location.hash = "";
});

async function renderReadyApp() {
  render(<App />);
  await screen.findAllByText("已连接");
  return within(screen.getByRole("navigation"));
}

describe("App", () => {
  it("moves between overview, device, and settings", async () => {
    const nav = await renderReadyApp();
    expect(screen.getByRole("heading", { name: "概览" })).toBeTruthy();

    fireEvent.click(nav.getByRole("button", { name: "设备" }));
    expect(await screen.findByRole("heading", { name: "设备" })).toBeTruthy();

    fireEvent.click(nav.getByRole("button", { name: "设置" }));
    expect(await screen.findByRole("heading", { name: "设置" })).toBeTruthy();
  });

  it("unlocks, searches, filters, and locks the passkey session", async () => {
    const nav = await renderReadyApp();
    fireEvent.click(nav.getByRole("button", { name: "通行密钥" }));

    expect(await screen.findByRole("heading", { name: "输入 PIN" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("设备 PIN"), {
      target: { value: "1234" },
    });
    fireEvent.click(screen.getByRole("button", { name: /解锁并读取/ }));

    expect(await screen.findByText("GitHub")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "详情" })).toHaveLength(6);

    fireEvent.change(screen.getByLabelText("搜索通行密钥"), {
      target: { value: "vault" },
    });
    expect(screen.getByText("1 / 6")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "已导入" }));
    expect(screen.getByText("1 / 6")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "锁定" }));
    expect(await screen.findByRole("heading", { name: "输入 PIN" })).toBeTruthy();
  });
});
