import { Monitor, Moon, Sun } from "lucide-react";

import { cx } from "../lib/cx";
import type { ThemeMode } from "../lib/types";

const options: Array<{ mode: ThemeMode; label: string; icon: typeof Sun }> = [
  { mode: "light", label: "浅色", icon: Sun },
  { mode: "dark", label: "深色", icon: Moon },
  { mode: "system", label: "跟随系统", icon: Monitor },
];

interface ThemeSwitchProps {
  mode: ThemeMode;
  onChange: (mode: ThemeMode) => void;
}

export function ThemeSwitch({ mode, onChange }: ThemeSwitchProps) {
  return (
    <div className="ui-segmented" role="group" aria-label="主题">
      {options.map((option) => {
        const Icon = option.icon;
        return (
          <button
            key={option.mode}
            type="button"
            className={cx("ui-segmented__item", mode === option.mode && "is-active")}
            aria-pressed={mode === option.mode}
            onClick={() => onChange(option.mode)}
          >
            <Icon size={13} />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function ThemeCycleButton({ mode, onChange }: ThemeSwitchProps) {
  const index = options.findIndex((option) => option.mode === mode);
  const next = options[(index + 1) % options.length];
  const Icon = options[Math.max(index, 0)].icon;

  return (
    <button
      type="button"
      className="ui-button ui-button--ghost ui-button--icon"
      title={`主题：${options[Math.max(index, 0)].label}（点击切换）`}
      aria-label={`切换主题，当前${options[Math.max(index, 0)].label}`}
      onClick={() => onChange(next.mode)}
    >
      <Icon size={15} />
    </button>
  );
}
