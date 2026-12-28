import { AlertTriangle, Info, ShieldAlert, Sparkles } from "lucide-react";
import type { ReactNode } from "react";

import { cx } from "../lib/cx";

type BannerTone = "accent" | "warning" | "danger" | "info";

interface BannerProps {
  tone?: BannerTone;
  title?: string;
  icon?: ReactNode;
  children: ReactNode;
}

const defaultIcon = {
  accent: <Sparkles size={15} />,
  warning: <AlertTriangle size={15} />,
  danger: <ShieldAlert size={15} />,
  info: <Info size={15} />,
};

export function Banner({ tone = "info", title, icon, children }: BannerProps) {
  return (
    <div className={cx("ui-banner", `ui-banner--${tone}`)}>
      {icon ?? defaultIcon[tone]}
      <div>
        {title && <div className="ui-banner__title">{title}</div>}
        <div>{children}</div>
      </div>
    </div>
  );
}
