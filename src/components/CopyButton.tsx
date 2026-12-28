import { Check, Copy } from "lucide-react";
import { useState } from "react";

interface CopyButtonProps {
  value: string;
  display?: string;
  label?: string;
}

export function CopyButton({ value, display, label = "复制" }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <button type="button" className="ui-copy" onClick={copy} title={label}>
      <span>{display ?? value}</span>
      {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  );
}
