import { CheckCircle2, Loader2 } from "lucide-react";

import { cx } from "../lib/cx";
import { errorMessage, jobMessage } from "../lib/format";
import type { JobInfo, UpdateOutcome } from "../lib/types";
import { Banner } from "./Banner";
import { LogPanel } from "./LogPanel";

interface FirmwareProgressProps {
  job: JobInfo | null;
  running: boolean;
}

export function FirmwareProgress({ job, running }: FirmwareProgressProps) {
  if (!job) return null;
  const progress = job.progress ?? 0;
  const outcome = job.result as UpdateOutcome | null;
  const backup = outcome?.backup ?? null;

  return (
    <div className="update-simple">
      <div className="update-simple__row">
        <span className="update-simple__message">
          {job.state === "done" ? (
            <CheckCircle2 size={15} />
          ) : running ? (
            <Loader2 size={15} className="ui-spin" />
          ) : null}
          {jobMessage(job.message)}
        </span>
        <span className="update-simple__percent">{progress}%</span>
      </div>
      <div className="ui-progress">
        <div
          className={cx(
            "ui-progress__bar",
            running && progress === 0 && "ui-progress__bar--indeterminate",
          )}
          style={{ width: `${progress}%` }}
        />
      </div>
      {running && (
        <p className="ui-hint">更新期间不要拔掉 USB，也不要离开此页。</p>
      )}
      {job.state === "error" && job.error && (
        <Banner tone="danger">
          {errorMessage({ code: job.errorCode ?? undefined, message: job.error })}
        </Banner>
      )}
      {job.state === "done" && (
        <Banner tone="accent">
          写入完成。若设备没有重新出现，请拔插 USB 或按 RESET。
        </Banner>
      )}
      {job.state === "done" &&
        (backup ? (
          <p className="ui-hint">
            part0 备份已保存：<code>{backup.path}</code>
          </p>
        ) : (
          <p className="ui-hint">未创建 part0 备份（空片或已取消勾选）。</p>
        ))}
      {job.log.length > 0 && (
        <details className="advanced advanced--log" open={running}>
          <summary>查看日志</summary>
          <LogPanel lines={job.log} />
        </details>
      )}
    </div>
  );
}
