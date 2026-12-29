import { ArrowRight, Loader2, ShieldCheck } from "lucide-react";

import { api } from "../lib/api";
import { formatBytes, formatOffset, shortHex } from "../lib/format";
import type { FirmwareImageInfo, ReleaseInfo, SecurityReport } from "../lib/types";
import { Badge } from "./Badge";
import { Banner } from "./Banner";
import { Button } from "./Button";
import { CopyButton } from "./CopyButton";

interface FirmwareDetailsProps {
  image: FirmwareImageInfo | null;
  release: ReleaseInfo | null;
  hasPort: boolean;
  running: boolean;
  security: SecurityReport | null;
  securityBusy: boolean;
  securityError: string | null;
  onCheckSecurity: () => void;
}

export function FirmwareDetails({
  image,
  release,
  hasPort,
  running,
  security,
  securityBusy,
  securityError,
  onCheckSecurity,
}: FirmwareDetailsProps) {
  return (
    <details className="advanced">
      <summary>镜像详情、备份与安全</summary>
      <div className="advanced__body">
        {image ? (
          <div className="image-meta">
            <div className="image-meta__row">
              <span className="image-meta__label">大小</span>
              <span className="image-meta__value">{formatBytes(image.size)}</span>
            </div>
            <div className="image-meta__row">
              <span className="image-meta__label">Flash</span>
              <span className="image-meta__value">
                {image.flashSizeText}、{image.flashMode}、{image.flashFreq}
              </span>
            </div>
            <div className="image-meta__row">
              <span className="image-meta__label">SHA-256</span>
              <CopyButton value={image.sha256} display={shortHex(image.sha256, 10, 8)} />
            </div>
            {image.credentialPartition && (
              <div className="image-meta__row">
                <span className="image-meta__label">part0</span>
                <span className="image-meta__value">
                  {formatOffset(image.credentialPartition.offset)}（
                  {formatBytes(image.credentialPartition.size)}）
                </span>
              </div>
            )}
          </div>
        ) : (
          <p className="ui-muted text-12">
            还没有选择镜像。下载官方 release，或从本地选择一个 ESP32-S3 合并 bin。
          </p>
        )}

        {image && image.warnings.length > 0 && (
          <Banner tone="warning" title="镜像带有警告">
            {image.warnings.join("；")}
          </Banner>
        )}

        <div className="ui-inline ui-inline--between">
          <span className="ui-muted">eFuse 安全状态</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={onCheckSecurity}
            disabled={!hasPort || securityBusy || running}
          >
            {securityBusy ? <Loader2 size={13} className="ui-spin" /> : "检测"}
          </Button>
        </div>
        {securityError && <div className="ui-hint">{securityError}</div>}
        {security && (
          <div className="stack">
            <div className="ui-inline">
              <Badge tone={security.secureBoot ? "warning" : "neutral"}>
                Secure Boot {security.secureBoot ? "on" : "off"}
              </Badge>
              <Badge tone={security.flashEncryption ? "warning" : "neutral"}>
                Flash Encryption {security.flashEncryption ? "on" : "off"}
              </Badge>
            </div>
            {security.secureBoot && (
              <Banner tone="danger">
                Secure Boot 已启用。更新器会拒绝未签名镜像；请使用匹配 eFuse 的设备密钥签名。
              </Banner>
            )}
            {security.flashEncryption && (
              <Banner tone="warning">
                Flash Encryption 已启用。明文镜像可能无法启动，请确认镜像已按设备方式处理。
              </Banner>
            )}
          </div>
        )}

        <div className="ui-inline">
          <ShieldCheck size={14} className="ui-muted" />
          <span className="ui-hint">更新不会整片 erase；part0 会先备份。</span>
        </div>
        {release?.body && (
          <p className="ui-hint" style={{ whiteSpace: "pre-wrap" }}>
            {release.body}
          </p>
        )}
        {release?.htmlUrl && (
          <button
            type="button"
            className="ui-copy"
            onClick={() => void api.openUrl(release.htmlUrl)}
          >
            <span>release notes</span>
            <ArrowRight size={12} />
          </button>
        )}
      </div>
    </details>
  );
}
