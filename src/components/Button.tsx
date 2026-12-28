import type { ButtonHTMLAttributes } from "react";

import { cx } from "../lib/cx";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "danger-ghost";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "lg";
}

export function Button({
  variant = "secondary",
  size,
  className,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        "ui-button",
        `ui-button--${variant}`,
        size && `ui-button--${size}`,
        className,
      )}
      {...rest}
    />
  );
}
