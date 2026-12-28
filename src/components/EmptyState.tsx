import type { ReactNode } from "react";

import { cx } from "../lib/cx";

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className={cx("ui-empty")}>
      <div className="ui-empty__icon">{icon}</div>
      <div className="ui-empty__title">{title}</div>
      {description && <div className="ui-empty__description">{description}</div>}
      {action}
    </div>
  );
}
