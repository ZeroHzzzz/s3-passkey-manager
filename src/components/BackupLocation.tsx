import { Banner } from "./Banner";
import { Button } from "./Button";

interface BackupLocationProps {
  path: string | null;
  onChange: () => void;
  disabled?: boolean;
  error?: string | null;
}

export function BackupLocation({ path, onChange, disabled, error }: BackupLocationProps) {
  return (
    <div className="ui-field">
      <span className="ui-label">备份目录</span>
      <div className="settings-path-group">
        <code className="settings-path">{path ?? "读取中…"}</code>
        <Button size="sm" variant="ghost" onClick={onChange} disabled={disabled}>
          更改
        </Button>
      </div>
      {error && <Banner tone="danger">{error}</Banner>}
    </div>
  );
}
