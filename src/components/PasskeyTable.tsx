import {
  credProtectLabel,
  credProtectTone,
  formatRelative,
  initialOf,
  shortCredential,
} from "../lib/format";
import type { PasskeyCredential } from "../lib/types";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { CopyButton } from "./CopyButton";

interface PasskeyTableProps {
  credentials: PasskeyCredential[];
  onSelect: (credential: PasskeyCredential) => void;
}

export function PasskeyTable({ credentials, onSelect }: PasskeyTableProps) {
  return (
    <div className="ui-table-wrap">
      <table className="ui-table">
        <thead>
          <tr>
            <th>网站</th>
            <th>账号</th>
            <th>凭证</th>
            <th>保护</th>
            <th>最近</th>
            <th aria-label="操作" />
          </tr>
        </thead>
        <tbody>
          {credentials.map((credential) => (
            <tr key={credential.credentialId}>
              <td>
                <div className="passkey-rp">
                  <div className="ui-avatar">{initialOf(credential.rpName ?? credential.rpId)}</div>
                  <div className="passkey-rp__copy">
                    <div className="passkey-rp__name">
                      {credential.rpName ?? credential.rpId}
                    </div>
                    <div className="passkey-rp__id">{credential.rpId}</div>
                  </div>
                </div>
              </td>
              <td>
                <div className="passkey-user">{credential.userName ?? "未提供"}</div>
                <div className="passkey-user__display">
                  {credential.userDisplayName ?? "—"}
                </div>
              </td>
              <td>
                <CopyButton
                  value={credential.credentialId}
                  display={shortCredential(credential.credentialId)}
                  label="复制 credential ID"
                />
                <div className="ui-table__muted">{credential.algorithm ?? "—"}</div>
              </td>
              <td>
                <div className="passkey-badges">
                  <Badge tone={credProtectTone(credential.credProtect)}>
                    {credProtectLabel(credential.credProtect)}
                  </Badge>
                  {credential.imported && <Badge tone="info">imported</Badge>}
                </div>
              </td>
              <td>
                <span className="ui-table__muted">
                  {formatRelative(credential.lastSeen)}
                </span>
              </td>
              <td>
                <div className="passkey-actions">
                  <Button variant="ghost" size="sm" onClick={() => onSelect(credential)}>
                    详情
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
