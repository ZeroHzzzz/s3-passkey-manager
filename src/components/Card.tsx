import type { ReactNode } from "react";

import { cx } from "../lib/cx";

interface CardProps {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  flush?: boolean;
  className?: string;
  children: ReactNode;
}

export function Card({
  title,
  description,
  actions,
  footer,
  flush,
  className,
  children,
}: CardProps) {
  return (
    <section className={cx("ui-card", className)}>
      {(title || actions) && (
        <header className="ui-card__header">
          <div>
            {title && <h2 className="ui-card__title">{title}</h2>}
            {description && <p className="ui-card__description">{description}</p>}
          </div>
          {actions && <div className="ui-inline">{actions}</div>}
        </header>
      )}
      <div className={cx("ui-card__body", flush && "ui-card__body--flush")}>{children}</div>
      {footer && <footer className="ui-card__footer">{footer}</footer>}
    </section>
  );
}
