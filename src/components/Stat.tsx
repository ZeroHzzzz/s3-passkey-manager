import type { ReactNode } from "react";

import { cx } from "../lib/cx";

type StatTone = "accent" | "success" | "warning" | "danger";

interface StatProps {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  icon?: ReactNode;
  tone?: StatTone;
}

export function Stat({ label, value, note, icon, tone }: StatProps) {
  return (
    <div className="ui-stat">
      <div className="ui-stat__top">
        <span>{label}</span>
        {icon}
      </div>
      <div className={cx("ui-stat__value", tone && `stat-tone-${tone}`)}>{value}</div>
      {note && <div className="ui-stat__note">{note}</div>}
    </div>
  );
}
