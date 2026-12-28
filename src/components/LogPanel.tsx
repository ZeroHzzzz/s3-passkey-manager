import { useEffect, useRef } from "react";

import { cx } from "../lib/cx";

interface LogPanelProps {
  lines: string[];
}

export function LogPanel({ lines }: LogPanelProps) {
  const ref = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [lines]);

  return (
    <pre ref={ref} className="ui-log">
      {lines.map((line, index) => {
        const lower = line.toLowerCase();
        const tone =
          lower.includes("error") || lower.includes("失败") || lower.includes("错误")
            ? "error"
            : lower.includes("warn") || lower.includes("警告")
              ? "warn"
              : null;
        return (
          <div key={`${index}-${line}`} className={cx(tone && `ui-log__line--${tone}`)}>
            {line}
          </div>
        );
      })}
    </pre>
  );
}
