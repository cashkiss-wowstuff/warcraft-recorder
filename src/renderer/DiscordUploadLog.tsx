import { useEffect, useState } from 'react';
import { CircleAlert, ExternalLink } from 'lucide-react';
import type { DeathClipJobStatus, DeathClipLogRow } from 'main/deaths/types';
import { Button } from './components/Button/Button';
import { Tooltip } from './components/Tooltip/Tooltip';
import { requestDeathPanelJump } from './deathPanelJump';

const ipc = window.electron.ipcRenderer;

const STATUS_LABELS: Record<DeathClipJobStatus, string> = {
  pending: 'Pending',
  available: 'Cloud POV ready',
  clipping: 'Cutting clip',
  uploading: 'Uploading',
  uploaded: 'Uploaded',
  failed: 'Failed',
  'needs-check': 'Needs check',
};

function povLabel(row: DeathClipLogRow): string {
  return row.povSource === 'cloud'
    ? `Cloud POV (${row.povOwnerName})`
    : `Local POV (${row.povOwnerName})`;
}

const DiscordUploadLog = () => {
  const [discordLog, setDiscordLog] = useState<DeathClipLogRow[]>([]);
  const [retryingJobId, setRetryingJobId] = useState<string>();
  const [retryError, setRetryError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    const loadLog = () => {
      ipc
        .getDiscordClipLog()
        .then((rows) => {
          if (!cancelled) {
            setDiscordLog(rows);
          }
        })
        .catch(() => {
          // The settings page remains usable if the log cannot be read.
        });
    };
    loadLog();
    const unsubscribe = ipc.on('discordClipJobsChanged', loadLog);
    return () => {
      cancelled = true;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, []);

  const retryDiscordJob = async (jobId: string) => {
    setRetryError(undefined);
    setRetryingJobId(jobId);
    try {
      const result = await ipc.retryDiscordJob(jobId);
      if (!result.ok) {
        setRetryError(
          result.message ?? `Could not retry the upload (${result.code}).`,
        );
      }
    } catch (err) {
      setRetryError(
        err instanceof Error ? err.message : 'Could not retry the upload.',
      );
    } finally {
      setRetryingJobId(undefined);
    }
  };

  return (
    <div className="settings-log-card">
      <div className="settings-logscroll deaths-scrollbar">
        {discordLog.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No Discord death clips yet.
          </p>
        ) : (
          discordLog.map((row) => {
            const actionLabel =
              row.povSource === 'cloud' && row.status === 'available'
                ? 'Upload cloud POV'
                : row.status === 'needs-check'
                  ? 'Retry after check'
                  : 'Retry';
            return (
              <div key={row.id} className="settings-logrow">
                <div className="flex min-w-0 flex-1 flex-col gap-y-0.5">
                  <div className="text-xs font-semibold text-foreground tabular-nums break-words">
                    {row.fightTime} - {row.playerName} - {povLabel(row)}
                  </div>
                  <div className="text-[11px] text-muted-foreground tabular-nums break-words">
                    {STATUS_LABELS[row.status]}
                    {row.completedAt
                      ? ` · Finished ${new Date(
                          row.completedAt,
                        ).toLocaleString()}`
                      : ''}
                    {row.encounterName ? ` · ${row.encounterName}` : ''}
                  </div>
                  {row.error && (
                    <div className="text-[11px] text-error break-words">
                      {row.error}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Tooltip content="Open in death panel" side="top">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="settings-icon-btn shrink-0"
                      aria-label="Open in death panel"
                      onClick={() =>
                        requestDeathPanelJump({
                          videoName: row.pullVideoName,
                          guid: row.playerGuid,
                          timestamp: row.deathTimestamp,
                        })
                      }
                    >
                      <ExternalLink size={16} aria-hidden="true" />
                    </Button>
                  </Tooltip>
                  {row.canRetry && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="settings-btn shrink-0"
                      onClick={() => void retryDiscordJob(row.id)}
                      disabled={retryingJobId === row.id}
                    >
                      {actionLabel}
                    </Button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
      {retryError && (
        <div
          className="settings-status-slot"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <span className="settings-status settings-status-error">
            <CircleAlert size={14} aria-hidden="true" />
            <span>{retryError}</span>
          </span>
        </div>
      )}
    </div>
  );
};

export default DiscordUploadLog;
