/**
 * Deaths panel shown alongside the video player.
 *
 * Lists every player death in the pull, pinned/highlighted for the local
 * player, with the killing blow, HP, defensives, debuffs, cascade deaths and
 * boss HP. Clicking a row seeks the player to the death; the Clip button asks
 * WCR to cut a clip around it.
 */

import { useEffect, useMemo, useState } from 'react';
import type { RendererVideo } from 'main/types';
import type { DeathFacts, PullAnnotations } from 'main/deaths/types';

/** WCR videos start ~2s before the combat log's encounter start. */
export const VIDEO_SYNC_OFFSET_SEC = 2;
export const CLIP_BEFORE_SEC = 20;
export const CLIP_AFTER_SEC = 4;

interface IProps {
  video?: RendererVideo;
  /** Seek the video player to an absolute video time in seconds. */
  onSeek: (seconds: number) => void;
  /** Ask WCR to clip the video. */
  onClip: (offset: number, duration: number) => void;
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(2)}M`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1)}K`;
  }
  return `${Math.round(n)}`;
}

function formatPercent(part: number, whole: number): string {
  if (!whole) {
    return '';
  }
  return `${((part / whole) * 100).toFixed(1)}%`;
}

function DeathRow({
  death,
  videoDuration,
  onSeek,
  onClip,
}: {
  death: DeathFacts;
  videoDuration: number;
  onSeek: (seconds: number) => void;
  onClip: (offset: number, duration: number) => void;
}) {
  const videoTime = death.timestamp + VIDEO_SYNC_OFFSET_SEC;
  const clipOffset = Math.max(0, videoTime - CLIP_BEFORE_SEC);
  const clipDuration = Math.min(
    CLIP_BEFORE_SEC + CLIP_AFTER_SEC,
    Math.max(0, videoDuration - clipOffset),
  );

  const kb = death.killingBlow;
  const cascadeCount = death.nearbyDeaths.length;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSeek(videoTime)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSeek(videoTime);
        }
      }}
      className={`cursor-pointer border-b border-border px-3 py-2 text-left text-xs transition-colors hover:bg-muted ${
        death.isOwn ? 'border-l-2 border-l-primary bg-primary/10' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="font-mono tabular-nums text-muted-foreground">
            {formatClock(videoTime)}
          </span>
          <span
            className={`truncate font-semibold ${death.isOwn ? 'text-primary' : ''}`}
          >
            {death.name}
          </span>
          {death.isOwn && (
            <span className="shrink-0 rounded bg-primary px-1 text-[10px] font-bold uppercase text-primary-foreground">
              you
            </span>
          )}
        </div>
        {death.bossPercent !== undefined && (
          <span className="shrink-0 text-muted-foreground">
            boss {death.bossPercent.toFixed(0)}%
          </span>
        )}
      </div>

      {kb ? (
        <div className="mt-1">
          <span className="font-medium">{kb.abilityName}</span>
          {kb.sourceName && (
            <span className="text-muted-foreground"> · {kb.sourceName}</span>
          )}
          <span className="text-muted-foreground">
            {' '}
            · {formatNumber(kb.amount)}
          </span>
        </div>
      ) : (
        <div className="mt-1 italic text-muted-foreground">
          No killing blow recorded
        </div>
      )}

      {death.hpBefore !== undefined && death.maxHp !== undefined && (
        <div className="mt-0.5 text-muted-foreground">
          HP {formatNumber(death.hpBefore)} / {formatNumber(death.maxHp)} (
          {formatPercent(death.hpBefore, death.maxHp)})
        </div>
      )}

      {death.defensives.length > 0 && (
        <div className="mt-0.5">
          <span className="text-muted-foreground">Defensives: </span>
          {death.defensives.map((a) => a.name).join(', ')}
        </div>
      )}
      {death.defensives.length === 0 && (
        <div className="mt-0.5 text-muted-foreground">
          No defensive running
          {death.lastDefensiveCast
            ? ` (last: ${death.lastDefensiveCast.name} ${Math.round(
                death.lastDefensiveCast.beforeDeath,
              )}s before)`
            : ''}
        </div>
      )}
      {death.defensives.length > 0 && death.lastDefensiveCast && (
        <div className="mt-0.5 text-muted-foreground">
          Last defensive cast: {death.lastDefensiveCast.name}{' '}
          {Math.round(death.lastDefensiveCast.beforeDeath)}s before
        </div>
      )}

      {death.debuffs.length > 0 && (
        <div className="mt-0.5">
          <span className="text-muted-foreground">Debuffs: </span>
          {death.debuffs.map((a) => a.name).join(', ')}
        </div>
      )}

      {cascadeCount > 0 && (
        <div className="mt-0.5 text-muted-foreground">
          +{cascadeCount} other{death.isOwn ? '' : 's'} died within 3s
        </div>
      )}

      <div className="mt-1.5 flex gap-1.5">
        <button
          type="button"
          className="rounded border border-border px-2 py-0.5 hover:bg-muted"
          onClick={(e) => {
            e.stopPropagation();
            onClip(clipOffset, clipDuration);
          }}
          title="Clip this death with context"
        >
          Clip {Math.round(clipDuration)}s
        </button>
      </div>
    </div>
  );
}

export default function DeathsPanel({ video, onSeek, onClip }: IProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [result, setResult] = useState<{
    key: string;
    annotations?: PullAnnotations;
    error?: string;
  }>();

  const requestKey = video
    ? `${video.videoName}|${video.start ?? ''}|${video.duration ?? ''}|${
        video.player?._GUID ?? ''
      }`
    : '';

  useEffect(() => {
    let cancelled = false;

    if (!video || !video.start || !video.encounterID) {
      return () => {
        cancelled = true;
      };
    }

    window.electron.ipcRenderer
      .getDeaths(video)
      .then((res) => {
        if (!cancelled) {
          setResult({ key: requestKey, annotations: res, error: res.error });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setResult({
            key: requestKey,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const isCurrent = result?.key === requestKey;
  const annotations = isCurrent ? result?.annotations : undefined;
  const error = isCurrent ? result?.error : undefined;
  const loading = !!video?.encounterID && !!video.start && !isCurrent;

  const deaths = useMemo(() => {
    const list = annotations?.deaths ?? [];
    return [...list].sort((a, b) => {
      if (a.isOwn !== b.isOwn) {
        return a.isOwn ? -1 : 1;
      }
      return a.timestamp - b.timestamp;
    });
  }, [annotations]);

  if (!video) {
    return null;
  }

  if (collapsed) {
    return (
      <div className="flex h-full w-8 shrink-0 flex-col items-center border-l border-border bg-background">
        <button
          type="button"
          className="mt-2 rounded p-1 text-xs hover:bg-muted"
          onClick={() => setCollapsed(false)}
          title="Show deaths"
        >
          ‹
        </button>
        <span
          className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
          style={{ writingMode: 'vertical-rl' }}
        >
          Deaths{deaths.length > 0 ? ` (${deaths.length})` : ''}
        </span>
      </div>
    );
  }

  return (
    <div className="flex h-full w-80 shrink-0 flex-col border-l border-border bg-background text-foreground">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <div className="text-sm font-semibold">
          Deaths
          {deaths.length > 0 && (
            <span className="ml-1 font-normal text-muted-foreground">
              ({deaths.length})
            </span>
          )}
        </div>
        <button
          type="button"
          className="rounded px-1.5 py-0.5 text-xs hover:bg-muted"
          onClick={() => setCollapsed(true)}
          title="Collapse deaths panel"
        >
          ›
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!video.encounterID && (
          <div className="p-3 text-xs text-muted-foreground">
            Not an encounter recording.
          </div>
        )}
        {video.encounterID && loading && (
          <div className="p-3 text-xs text-muted-foreground">
            Analyzing deaths…
          </div>
        )}
        {video.encounterID && !loading && error && (
          <div className="p-3 text-xs text-muted-foreground">{error}</div>
        )}
        {video.encounterID && !loading && !error && deaths.length === 0 && (
          <div className="p-3 text-xs text-muted-foreground">
            No deaths in this pull.
          </div>
        )}
        {deaths.map((death, idx) => (
          <DeathRow
            key={`${death.guid}-${death.timestamp}-${idx}`}
            death={death}
            videoDuration={video.duration}
            onSeek={onSeek}
            onClip={onClip}
          />
        ))}
      </div>
    </div>
  );
}
