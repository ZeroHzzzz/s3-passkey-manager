import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PinGate } from "./PinGate";

afterEach(cleanup);

describe("PinGate", () => {
  it("clears the submitted PIN immediately", () => {
    const onUnlock = vi.fn();
    render(
      <PinGate
        mode="set"
        minLength={4}
        retries={8}
        loading={false}
        error={null}
        demo={false}
        onUnlock={onUnlock}
        onSetPin={vi.fn()}
      />,
    );

    const input = screen.getByLabelText("设备 PIN") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: /解锁并读取/ }));

    expect(onUnlock).toHaveBeenCalledWith("1234");
    expect(input.value).toBe("");
  });
});
