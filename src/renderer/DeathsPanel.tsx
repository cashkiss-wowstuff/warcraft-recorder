/**
 * Deaths panel shown alongside the video player.
 *
 * Deaths stay in chronological order; consecutive deaths clumped close in
 * time (usually from the same event and ability) are folded under one
 * collapsible incident header. Each death is a compact record:
 * who and when, the killing blow, a slim health bar (details on hover),
 * defensive / debuff status at death, and a clip action. Clicking a record
 * plays from a few seconds before the death so the lead-up context shows.
 */

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Link2,
  Scissors,
} from 'lucide-react';
import type { RendererVideo } from 'main/types';
import type {
  DeathFacts,
  DiscordDeathClipStatus,
  PullAnnotations,
  SpellInfo,
  WclState,
} from 'main/deaths/types';
import { loadSpellInfos } from './spellInfoClient';
import { Button } from './components/Button/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './components/Dialog/Dialog';
import { Input } from './components/Input/Input';
import { Tooltip } from './components/Tooltip/Tooltip';
import DefensiveIcon from './DefensiveIcon';
import DefensiveTooltipContent from './DefensiveTooltipContent';
import NoDefensiveWarning from './NoDefensiveWarning';
import { buildDeathDefensives, type DefensiveItem } from './defensiveDisplay';
import DebuffChip from './DebuffChip';
import DebuffTooltipContent from './DebuffTooltipContent';
import { buildDeathDebuffs, type DebuffItem } from './debuffDisplay';

/** WCR videos start ~2s before the combat log's encounter start. */
export const VIDEO_SYNC_OFFSET_SEC = 2;
/** Defaults; configurable in Settings > Application > Deaths panel. */
export const CLIP_BEFORE_SEC = 20;
export const CLIP_AFTER_SEC = 4;
/** Lead-in before a chosen death so playback shows what led up to it. */
export const SEEK_BEFORE_SEC = 5;

const DEFAULT_CLIP_SETTINGS = {
  clipBeforeSec: CLIP_BEFORE_SEC,
  clipAfterSec: CLIP_AFTER_SEC,
};

/** Max gap (seconds) between consecutive deaths in one incident cluster. */
const EVENT_GAP_SEC = 3;

interface IProps {
  video?: RendererVideo;
  /** Seek the video player to an absolute video time in seconds and play. */
  onSeek: (seconds: number) => void;
  /** Ask WCR to clip the video. */
  onClip: (offset: number, duration: number) => void;
  cueJump?: {
    requestId: number;
    videoName: string;
    guid: string;
    timestamp: number;
  } | null;
  onCueJumpHandled?: () => void;
}

type DeathGroup = {
  key: string;
  deaths: DeathFacts[];
  /** Whole-second span from first to last death in the cluster. */
  spanSec: number;
  /** Short header label: the main killing ability, noting mixed causes. */
  label: string;
  /** Full breakdown of causes in this cluster, for the header title. */
  title: string;
};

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

/** Stable DOM id for locating a death row inside the scrollable list. */
function deathDomId(death: DeathFacts): string {
  return `${death.guid}-${death.timestamp}`;
}

function causeKey(death: DeathFacts): string {
  if (!death.killingBlow) {
    return 'none';
  }
  return death.killingBlow.abilityId
    ? `spell:${death.killingBlow.abilityId}`
    : `name:${death.killingBlow.abilityName}`;
}

/**
 * Cluster consecutive deaths that fall within a few seconds of each other,
 * which is how a raid event (one mechanic, one soft enrage tick, one chain
 * pull) shows up in the log. Deaths and clusters both stay in timestamp
 * order; the local player's death is highlighted in place, not pinned.
 */
function groupDeaths(deaths: DeathFacts[]): DeathGroup[] {
  const chronological = [...deaths].sort((a, b) => a.timestamp - b.timestamp);
  const buckets: DeathFacts[][] = [];

  for (const death of chronological) {
    const current = buckets[buckets.length - 1];
    const prev = current?.[current.length - 1];
    if (current && prev && death.timestamp - prev.timestamp <= EVENT_GAP_SEC) {
      current.push(death);
      continue;
    }
    buckets.push([death]);
  }

  return buckets.map((bucket, idx) => {
    const start = bucket[0].timestamp;
    const end = bucket[bucket.length - 1].timestamp;
    const byCause = new Map<string, { name: string; count: number }>();
    for (const death of bucket) {
      const key = causeKey(death);
      const entry = byCause.get(key);
      if (entry) {
        entry.count += 1;
      } else {
        byCause.set(key, {
          name: death.killingBlow?.abilityName ?? 'No killing blow',
          count: 1,
        });
      }
    }
    const causes = [...byCause.values()].sort((a, b) => b.count - a.count);
    const [main, ...rest] = causes;
    return {
      key: `${bucket[0].guid}-${start}-${idx}`,
      deaths: bucket,
      spanSec: Math.max(1, Math.round(end - start)),
      label: rest.length > 0 ? `${main.name} +${rest.length} more` : main.name,
      title: causes.map((c) => `${c.name} (${c.count})`).join(', '),
    };
  });
}

function DefensiveIconTooltip({
  item,
  spellInfo,
}: {
  item: DefensiveItem;
  spellInfo?: SpellInfo;
}) {
  return (
    <Tooltip
      side="top"
      maxWidth={230}
      content={<DefensiveTooltipContent item={item} />}
    >
      <DefensiveIcon
        item={item}
        spellInfo={spellInfo}
        variant="death"
        onClick={(e) => e.stopPropagation()}
      />
    </Tooltip>
  );
}

function DefensiveIcons({
  items,
  spellInfos,
  playerName,
  lastCast,
}: {
  items: DefensiveItem[];
  spellInfos: Record<string, SpellInfo>;
  playerName: string;
  lastCast?: DeathFacts['lastDefensiveCast'];
}) {
  const hasActive = items.some((item) => item.state === 'active');

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {!hasActive && (
        <NoDefensiveWarning
          playerName={playerName}
          onClick={(e) => e.stopPropagation()}
        />
      )}
      {items.map((item) => (
        <DefensiveIconTooltip
          key={`${item.abilityId}-${item.abilityName}`}
          item={item}
          spellInfo={spellInfos[String(item.abilityId)]}
        />
      ))}
      {items.length === 0 && lastCast && (
        <Tooltip
          side="top"
          maxWidth={220}
          content={
            <div>
              <div className="font-semibold">Last defensive cast</div>
              <div className="mt-0.5 text-muted-foreground">
                {lastCast.name} · {Math.round(lastCast.beforeDeath)}s before
                death
              </div>
            </div>
          }
        >
          <span
            tabIndex={0}
            aria-label={`Last defensive cast: ${lastCast.name}, ${Math.round(lastCast.beforeDeath)}s before death`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground outline-none transition-[transform,color,background-color] duration-150 ease-out hover:bg-background-higher hover:text-popover-foreground active:scale-90 focus-visible:ring-1 focus-visible:ring-primary motion-reduce:transform-none motion-reduce:transition-none"
          >
            <Clock size={12} />
          </span>
        </Tooltip>
      )}
    </div>
  );
}

function DebuffChipTooltip({
  debuff,
  deathTimestamp,
  spellInfo,
  spellInfoLoading,
}: {
  debuff: DebuffItem;
  deathTimestamp: number;
  spellInfo?: SpellInfo;
  spellInfoLoading: boolean;
}) {
  return (
    <Tooltip
      side="top"
      maxWidth={280}
      content={
        <DebuffTooltipContent
          item={debuff}
          atTimestamp={deathTimestamp}
          spellInfo={spellInfo}
          spellInfoLoading={spellInfoLoading}
        />
      }
    >
      <DebuffChip item={debuff} onClick={(e) => e.stopPropagation()} />
    </Tooltip>
  );
}

function DeathRow({
  death,
  videoDuration,
  clipBeforeSec,
  clipAfterSec,
  wclUrl,
  spellInfos,
  spellInfoLoading,
  onSeek,
  onClip,
  discordStatus,
}: {
  death: DeathFacts;
  videoDuration: number;
  clipBeforeSec: number;
  clipAfterSec: number;
  wclUrl?: string;
  spellInfos: Record<string, SpellInfo>;
  spellInfoLoading: boolean;
  onSeek: (seconds: number) => void;
  onClip: (offset: number, duration: number) => void;
  discordStatus?: DiscordDeathClipStatus;
}) {
  const videoTime = death.timestamp + VIDEO_SYNC_OFFSET_SEC;
  const playFrom = Math.max(0, videoTime - SEEK_BEFORE_SEC);
  const clipOffset = Math.max(0, videoTime - clipBeforeSec);
  const clipDuration = Math.min(
    clipBeforeSec + clipAfterSec,
    Math.max(0, videoDuration - clipOffset),
  );

  const kb = death.killingBlow;
  const kbSpellInfo = kb ? spellInfos[String(kb.abilityId)] : undefined;
  const hasHp =
    death.hpBefore !== undefined &&
    death.maxHp !== undefined &&
    death.maxHp > 0;
  const hpPct = hasHp ? (death.hpBefore! / death.maxHp!) * 100 : 0;
  const hpPctRounded = Math.round(hpPct);

  const defensiveItems = buildDeathDefensives(death);
  const visibleDebuffs = buildDeathDebuffs(death, spellInfos);

  return (
    <div
      data-death-id={deathDomId(death)}
      role="button"
      tabIndex={0}
      aria-label={`Play from before ${death.name}'s death at ${formatClock(videoTime)}`}
      onClick={() => onSeek(playFrom)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) {
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSeek(playFrom);
        }
      }}
      className={`group cursor-pointer border-b border-border py-2.5 text-left outline-none transition-colors last:border-b-0 hover:bg-background-higher focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary ${
        death.isOwn
          ? 'border-l-2 border-l-primary bg-primary/[0.06] pl-[14px] pr-2'
          : 'pl-4 pr-2'
      }`}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold leading-5 text-popover-foreground">
              {death.name}
            </span>
            {death.isOwn && (
              <span className="shrink-0 rounded-sm bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground">
                You
              </span>
            )}
            <span
              className="shrink-0 text-[10px] tabular-nums text-muted-foreground"
              title="Time of death in video"
            >
              {formatClock(videoTime)}
            </span>
          </div>

          <div className="mt-0.5 flex min-w-0 items-center gap-1">
            <span className="shrink-0 text-[10px] leading-[18px] text-muted-foreground">
              killed by
            </span>
            {kb ? (
              <Tooltip
                side="top"
                maxWidth={240}
                content={
                  <div>
                    <div className="font-semibold">
                      {kbSpellInfo?.name || kb.abilityName}
                    </div>
                    {kbSpellInfo?.description ? (
                      <div className="mt-1 whitespace-pre-line leading-4">
                        {kbSpellInfo.description}
                      </div>
                    ) : (
                      <div className="mt-1 text-muted-foreground">
                        {spellInfoLoading
                          ? 'Loading description.'
                          : 'No description available.'}
                      </div>
                    )}
                  </div>
                }
              >
                <span
                  tabIndex={0}
                  aria-label={`${kb.abilityName}: killing blow details`}
                  className="group/kb inline-flex min-w-0 items-baseline gap-1 rounded text-[12px] leading-[18px] outline-none focus-visible:ring-1 focus-visible:ring-primary"
                >
                  <span className="truncate font-medium text-popover-foreground underline-offset-2 transition-colors duration-150 ease-out group-hover/kb:underline group-hover/kb:decoration-popover-foreground">
                    {kb.abilityName}
                  </span>
                  <span className="shrink-0 text-[10px] font-medium tabular-nums text-foreground-lighter transition-colors duration-150 ease-out group-hover/kb:text-popover-foreground">
                    {formatNumber(kb.amount)}
                  </span>
                </span>
              </Tooltip>
            ) : (
              <span className="truncate text-[11px] italic leading-[18px] text-muted-foreground">
                unknown
              </span>
            )}
          </div>

          {discordStatus &&
            (discordStatus.clipped || discordStatus.uploadedToDiscord) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                {discordStatus.clipped && (
                  <span
                    title="A Discord death clip has already been clipped for this death"
                    className="inline-flex items-center gap-1 rounded-sm bg-white/10 px-1.5 text-[10px] font-medium leading-4 text-foreground-lighter"
                  >
                    <Scissors size={10} />
                    Clipped
                  </span>
                )}
                {discordStatus.uploadedToDiscord && (
                  <span
                    title="This death clip has been uploaded to Discord"
                    className="inline-flex items-center gap-1 rounded-sm bg-primary/15 px-1.5 text-[10px] font-semibold leading-4 text-primary"
                  >
                    Uploaded to Discord
                  </span>
                )}
              </div>
            )}

          <div className="mt-4 flex min-w-0 flex-wrap items-center gap-1">
            <DefensiveIcons
              items={defensiveItems}
              spellInfos={spellInfos}
              playerName={death.name}
              lastCast={death.lastDefensiveCast}
            />
          </div>

          {visibleDebuffs.length > 0 && (
            <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1">
              <span className="mr-0.5 text-[10px] leading-4 text-muted-foreground">
                Debuffs
              </span>
              {visibleDebuffs.map((a, idx) => (
                <DebuffChipTooltip
                  key={`${a.abilityId}-${a.sourceName}-${a.appliedAt ?? idx}`}
                  debuff={a}
                  deathTimestamp={death.timestamp}
                  spellInfo={spellInfos[String(a.abilityId)]}
                  spellInfoLoading={spellInfoLoading}
                />
              ))}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-start gap-3">
          {hasHp && (
            <span className="inline-flex shrink-0 flex-col items-end gap-0.5 pt-1.5">
              <span className="h-1.5 w-14 overflow-hidden rounded-full bg-white/10">
                <span
                  className="block h-full rounded-full bg-error-text"
                  style={{
                    width: `${Math.min(100, Math.max(0, hpPct))}%`,
                    minWidth: death.hpBefore! > 0 ? 2 : 0,
                  }}
                />
              </span>
              <span className="flex flex-col items-end text-[9px] leading-[11px] tabular-nums text-muted-foreground">
                <span className="whitespace-nowrap text-foreground-lighter">
                  {formatNumber(death.hpBefore!)}
                </span>
                <span className="whitespace-nowrap">{hpPctRounded}%</span>
              </span>
            </span>
          )}
          <div className="flex flex-col items-center gap-0.5">
            <button
              type="button"
              aria-label={`Create clip for ${death.name}'s death`}
              disabled={clipDuration <= 0}
              className="inline-flex h-5 w-5 items-center justify-center rounded border border-transparent text-muted-foreground outline-none transition-colors hover:border-border hover:bg-card hover:text-popover-foreground focus-visible:ring-1 focus-visible:ring-primary disabled:cursor-default disabled:opacity-40 disabled:hover:border-transparent disabled:hover:bg-transparent"
              onClick={(e) => {
                e.stopPropagation();
                onClip(clipOffset, clipDuration);
              }}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <Scissors size={12} />
            </button>
            {wclUrl && (
              <button
                type="button"
                aria-label={`Open ${death.name}'s death on Warcraft Logs`}
                className="inline-flex h-5 w-5 items-center justify-center rounded border border-transparent text-muted-foreground outline-none transition-colors hover:border-border hover:bg-card hover:text-popover-foreground focus-visible:ring-1 focus-visible:ring-primary"
                onClick={(e) => {
                  e.stopPropagation();
                  window.electron.ipcRenderer.sendMessage('openURL', [wclUrl]);
                }}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <ExternalLink size={12} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

type WclLinkDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function WclLinkDialog({ open, onOpenChange }: WclLinkDialogProps) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) {
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      const result =
        await window.electron.ipcRenderer.setDeathsWclReport(trimmed);
      if (result.error) {
        setError(result.error);
        return;
      }
      setUrl('');
      onOpenChange(false);
      window.dispatchEvent(new Event('deaths-settings-changed'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving) {
          onOpenChange(next);
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Link Warcraft Logs report</DialogTitle>
          <DialogDescription>
            Paste a Warcraft Logs report URL to link this pull.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-2">
          <label
            htmlFor="deaths-wcl-link-url"
            className="text-xs text-foreground-lighter"
          >
            Report URL
          </label>
          <Input
            id="deaths-wcl-link-url"
            type="text"
            value={url}
            spellCheck={false}
            aria-label="Warcraft Logs report URL"
            placeholder="https://www.warcraftlogs.com/reports/..."
            onChange={(event) => setUrl(event.target.value)}
          />
          {error && <p className="text-xs text-error">{error}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving || !url.trim()}>
              {saving ? 'Linking...' : 'Link report'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function DeathsPanel({
  video,
  onSeek,
  onClip,
  cueJump,
  onCueJumpHandled,
}: IProps) {
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [wclLinkOpen, setWclLinkOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<{
    key: string;
    ids: Set<string>;
  }>();
  const [result, setResult] = useState<{
    key: string;
    annotations?: PullAnnotations;
    error?: string;
  }>();
  const [ownSeek, setOwnSeek] = useState<{ key: string; index: number }>();
  const [jumpTick, setJumpTick] = useState(0);
  const [spellInfoResult, setSpellInfoResult] = useState<{
    key: string;
    spells: Record<string, SpellInfo>;
  }>();
  const [wclResult, setWclResult] = useState<{
    key: string;
    state?: WclState;
    error?: string;
  }>();
  const [clipSettings, setClipSettings] = useState(DEFAULT_CLIP_SETTINGS);
  const [settingsVersion, setSettingsVersion] = useState(0);
  const [discordStatusResult, setDiscordStatusResult] = useState<{
    key: string;
    statuses: Record<string, DiscordDeathClipStatus>;
  }>();
  const listRef = useRef<HTMLDivElement>(null);
  const pendingScrollRef = useRef<string | undefined>(undefined);
  const cueJumpHandledRef = useRef<number | null>(null);

  const requestKey = video
    ? `${video.videoName}|${video.start ?? ''}|${video.duration ?? ''}|${
        video.player?._GUID ?? ''
      }`
    : '';

  // Load clip timing from the settings page, and refresh if settings change
  // while the panel is mounted.
  useEffect(() => {
    let cancelled = false;

    const loadSettings = () => {
      window.electron.ipcRenderer
        .getDeathsSettings()
        .then((settings) => {
          if (cancelled) {
            return;
          }
          setClipSettings({
            clipBeforeSec: settings.clipBeforeSec,
            clipAfterSec: settings.clipAfterSec,
          });
        })
        .catch((err) => {
          console.warn('[Deaths] Could not load settings:', err);
        });
    };

    const onSettingsChanged = () => {
      loadSettings();
      setSettingsVersion((v) => v + 1);
    };

    loadSettings();
    window.addEventListener('deaths-settings-changed', onSettingsChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('deaths-settings-changed', onSettingsChanged);
    };
  }, []);

  // Keep per-death clip / Discord upload indicators in sync with the pipeline.
  useEffect(() => {
    let cancelled = false;
    if (!video || !requestKey) {
      return () => {
        cancelled = true;
      };
    }

    const loadStatuses = () => {
      window.electron.ipcRenderer
        .getDiscordDeathClipStatuses(video)
        .then((list) => {
          if (cancelled) {
            return;
          }
          const statuses: Record<string, DiscordDeathClipStatus> = {};
          for (const status of list) {
            statuses[`${status.playerGuid}|${status.deathTimestamp}`] = status;
          }
          setDiscordStatusResult({ key: requestKey, statuses });
        })
        .catch((err) => {
          console.warn('[Deaths] Could not load Discord clip states:', err);
        });
    };

    loadStatuses();
    const unsubscribe = window.electron.ipcRenderer.on(
      'discordClipJobsChanged',
      loadStatuses,
    );
    return () => {
      cancelled = true;
      if (unsubscribe) {
        unsubscribe();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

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

  // Fetch plain-text descriptions for the debuffs in this pull once.
  useEffect(() => {
    let cancelled = false;
    if (
      !requestKey ||
      !result ||
      result.key !== requestKey ||
      result.error ||
      !result.annotations
    ) {
      return () => {
        cancelled = true;
      };
    }
    const ids = [
      ...new Set(
        result.annotations.deaths.flatMap((d) => [
          ...d.debuffs.map((a) => a.id),
          ...d.defensives.map((a) => a.id),
          ...(d.defensiveOptions ?? []).map((o) => o.id),
          ...(d.killingBlow?.abilityId ? [d.killingBlow.abilityId] : []),
        ]),
      ),
    ].filter((id) => id > 0);
    if (ids.length === 0) {
      return () => {
        cancelled = true;
      };
    }
    loadSpellInfos(ids)
      .then((spells) => {
        if (!cancelled) {
          setSpellInfoResult({ key: requestKey, spells });
        }
      })
      .catch((err) => {
        console.warn('[Deaths] Could not load spell descriptions:', err);
        if (!cancelled) {
          setSpellInfoResult({ key: requestKey, spells: {} });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [requestKey, result]);

  const spellInfos =
    spellInfoResult?.key === requestKey ? spellInfoResult.spells : {};
  const spellInfoLoading = spellInfoResult?.key !== requestKey;

  const deaths = useMemo(() => annotations?.deaths ?? [], [annotations]);
  const groups = useMemo(() => groupDeaths(deaths), [deaths]);
  const discordStatuses =
    discordStatusResult?.key === requestKey ? discordStatusResult.statuses : {};
  const wclRequestKey = `${requestKey}|${settingsVersion}`;

  // Warcraft Logs report/fight matching happens after the deaths are known.
  useEffect(() => {
    let cancelled = false;

    if (!video || !requestKey || !result || result.key !== requestKey) {
      return () => {
        cancelled = true;
      };
    }
    if (result.error || !result.annotations) {
      return () => {
        cancelled = true;
      };
    }

    window.electron.ipcRenderer
      .getWcl(video)
      .then((state) => {
        if (!cancelled) {
          setWclResult({ key: wclRequestKey, state });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setWclResult({
            key: wclRequestKey,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [requestKey, result, video, wclRequestKey]);

  const wclCurrent = wclResult?.key === wclRequestKey ? wclResult : undefined;
  const wclState = wclCurrent?.state;
  const wclError = wclState?.error ?? wclCurrent?.error;
  const wclNoGuildReport = Boolean(
    wclError && /no guild report/i.test(wclError),
  );
  const wclHasReport = Boolean(wclState?.reportUrl);
  const wclShowButton = wclHasReport || wclNoGuildReport;
  const wclButtonTitle = wclNoGuildReport
    ? 'no guild report found'
    : wclState?.fightMatched
      ? `Open Warcraft Logs report${
          wclState.reportTitle ? `: ${wclState.reportTitle}` : ''
        }`
      : 'Open Warcraft Logs report';
  const wclLinks = wclState?.links ?? {};
  const ownDeaths = useMemo(
    () =>
      deaths.filter((d) => d.isOwn).sort((a, b) => a.timestamp - b.timestamp),
    [deaths],
  );
  const ownIndex =
    ownSeek?.key === requestKey && ownDeaths.length > 0
      ? ownSeek.index % ownDeaths.length
      : 0;
  const nextOwnDeath = ownDeaths[ownIndex];

  const jumpToTargetDeath = (guid: string, timestamp: number): boolean => {
    const target = deaths.find(
      (death) => death.guid === guid && death.timestamp === timestamp,
    );
    if (!target) {
      return false;
    }
    const targetId = deathDomId(target);
    const targetGroup = groups.find((g) =>
      g.deaths.some(
        (d) => d.guid === target.guid && d.timestamp === target.timestamp,
      ),
    );
    onSeek(
      Math.max(0, target.timestamp + VIDEO_SYNC_OFFSET_SEC - SEEK_BEFORE_SEC),
    );
    if (
      targetGroup &&
      targetGroup.deaths.length > 1 &&
      collapsedGroups?.key === requestKey &&
      collapsedGroups.ids.has(targetGroup.key)
    ) {
      setCollapsedGroups((prev) => {
        if (!prev || prev.key !== requestKey) {
          return prev;
        }
        const next = new Set(prev.ids);
        next.delete(targetGroup.key);
        return { key: requestKey, ids: next };
      });
    }
    pendingScrollRef.current = targetId;
    setJumpTick((t) => t + 1);
    return true;
  };

  const jumpToOwnDeath = () => {
    if (!nextOwnDeath) {
      return;
    }
    const targetId = deathDomId(nextOwnDeath);
    const targetGroup = groups.find((g) =>
      g.deaths.some(
        (d) =>
          d.guid === nextOwnDeath.guid &&
          d.timestamp === nextOwnDeath.timestamp,
      ),
    );
    onSeek(
      Math.max(
        0,
        nextOwnDeath.timestamp + VIDEO_SYNC_OFFSET_SEC - SEEK_BEFORE_SEC,
      ),
    );
    setOwnSeek({
      key: requestKey,
      index: (ownIndex + 1) % ownDeaths.length,
    });
    if (
      targetGroup &&
      targetGroup.deaths.length > 1 &&
      collapsedGroups?.key === requestKey &&
      collapsedGroups.ids.has(targetGroup.key)
    ) {
      setCollapsedGroups((prev) => {
        if (!prev || prev.key !== requestKey) {
          return prev;
        }
        const next = new Set(prev.ids);
        next.delete(targetGroup.key);
        return { key: requestKey, ids: next };
      });
    }
    pendingScrollRef.current = targetId;
    setJumpTick((t) => t + 1);
  };

  // Scroll the list to the own death after a jump, once its row is rendered
  // (a collapsed group may have just been expanded above).
  useEffect(() => {
    const id = pendingScrollRef.current;
    if (!id || !listRef.current) {
      return;
    }
    const row = listRef.current.querySelector(`[data-death-id="${id}"]`);
    if (!row) {
      return;
    }
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    pendingScrollRef.current = undefined;
  }, [jumpTick, collapsedGroups, requestKey]);

  useEffect(() => {
    if (!cueJump || cueJumpHandledRef.current === cueJump.requestId) {
      return;
    }
    if (!video || video.videoName !== cueJump.videoName) {
      return;
    }
    if (!result || result.key !== requestKey) {
      return;
    }
    cueJumpHandledRef.current = cueJump.requestId;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    jumpToTargetDeath(cueJump.guid, cueJump.timestamp);
    onCueJumpHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cueJump, video, result, requestKey]);

  const closedGroupIds =
    collapsedGroups?.key === requestKey
      ? collapsedGroups.ids
      : new Set<string>();

  const toggleGroup = (groupKey: string) => {
    setCollapsedGroups((prev) => {
      const next =
        prev && prev.key === requestKey ? new Set(prev.ids) : new Set<string>();
      if (next.has(groupKey)) {
        next.delete(groupKey);
      } else {
        next.add(groupKey);
      }
      return { key: requestKey, ids: next };
    });
  };

  if (!video) {
    return null;
  }

  if (panelCollapsed) {
    const label = 'Deaths';
    return (
      <button
        type="button"
        className="group flex h-full w-8 shrink-0 flex-col items-center border-l border-border bg-background pt-1.5 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary"
        onClick={() => setPanelCollapsed(false)}
        title="Show deaths"
        aria-label={label}
      >
        <span className="rounded p-1 text-muted-foreground transition-colors group-hover:bg-muted group-hover:text-foreground">
          <ChevronLeft size={14} />
        </span>
        <span
          className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
          style={{ writingMode: 'vertical-rl' }}
        >
          {label}
        </span>
      </button>
    );
  }

  return (
    <div className="flex h-full w-[22rem] shrink-0 flex-col border-l border-border bg-background text-foreground">
      <div className="flex h-7 items-center border-b border-border hover:bg-background-higher">
        <button
          type="button"
          className="flex h-full min-w-0 flex-1 items-center gap-1 pl-1.5 pr-2 text-left outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary"
          onClick={() => setPanelCollapsed(true)}
          title="Collapse deaths panel"
        >
          <span className="rounded p-1 text-muted-foreground">
            <ChevronRight size={14} />
          </span>
          <span className="text-sm font-semibold text-foreground-lighter">
            Deaths
            {deaths.length > 0 && (
              <span className="ml-1 font-normal text-muted-foreground">
                ({deaths.length})
              </span>
            )}
          </span>
        </button>
        {wclShowButton && (
          <button
            type="button"
            onClick={() => {
              if (wclNoGuildReport) {
                setWclLinkOpen(true);
                return;
              }
              if (wclState?.reportUrl) {
                window.electron.ipcRenderer.sendMessage('openURL', [
                  wclState.reportUrl,
                ]);
              }
            }}
            title={wclButtonTitle}
            aria-label={wclButtonTitle}
            className={`mr-1.5 inline-flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-[10px] font-medium outline-none transition-colors focus-visible:ring-1 focus-visible:ring-primary ${
              wclNoGuildReport
                ? 'text-red-400 hover:bg-red-500/10'
                : 'text-foreground-lighter hover:bg-muted'
            }`}
          >
            <Link2 size={11} />
            WCL
          </button>
        )}
      </div>

      <div
        ref={listRef}
        className="deaths-scrollbar min-h-0 flex-1 overflow-y-auto"
      >
        {nextOwnDeath && (
          <button
            type="button"
            onClick={jumpToOwnDeath}
            title={
              ownDeaths.length > 1
                ? 'Jump to your next death in this pull'
                : 'Jump to your death in this pull'
            }
            className="sticky top-0 z-10 flex w-full items-center gap-2 border-b border-border bg-background px-4 py-2 text-left text-[11px] font-medium text-foreground-lighter outline-none transition-colors hover:bg-background-higher hover:text-popover-foreground focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary"
          >
            <span>Jump to your death</span>
            <span className="text-[10px] tabular-nums text-muted-foreground">
              {formatClock(nextOwnDeath.timestamp + VIDEO_SYNC_OFFSET_SEC)}
            </span>
            {ownDeaths.length > 1 && (
              <span className="ml-auto shrink-0 text-[10px] tabular-nums text-muted-foreground">
                {ownIndex + 1} of {ownDeaths.length}
              </span>
            )}
          </button>
        )}
        {!video.encounterID && (
          <div className="p-4 text-[11px] text-muted-foreground">
            Not an encounter recording.
          </div>
        )}
        {video.encounterID && loading && (
          <div className="p-4 text-[11px] text-muted-foreground">
            Analyzing deaths…
          </div>
        )}
        {video.encounterID && !loading && error && (
          <div className="p-4 text-[11px] text-muted-foreground">{error}</div>
        )}
        {video.encounterID && !loading && !error && deaths.length === 0 && (
          <div className="p-4 text-[11px] text-muted-foreground">
            No deaths in this pull.
          </div>
        )}
        {groups.map((group) => {
          const grouped = group.deaths.length > 1;
          const groupCollapsed = closedGroupIds.has(group.key);
          return (
            <section
              key={group.key}
              className={
                grouped
                  ? 'border-b border-border bg-[#111111] last:border-b-0'
                  : 'border-b border-border last:border-b-0'
              }
            >
              {grouped && (
                <button
                  type="button"
                  aria-expanded={!groupCollapsed}
                  onClick={() => toggleGroup(group.key)}
                  className={`relative flex w-full items-center px-4 py-1.5 text-left outline-none transition-colors hover:bg-[#1a1a1a] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary bg-[#111111] ${
                    groupCollapsed ? '' : 'border-b border-border'
                  }`}
                >
                  <ChevronDown
                    size={12}
                    className={`absolute left-1 top-1/2 -translate-y-1/2 shrink-0 text-foreground-lighter transition-transform ${
                      groupCollapsed ? '-rotate-90' : ''
                    }`}
                  />
                  <span
                    className="truncate text-[12px] font-semibold text-popover-foreground"
                    title={group.title}
                  >
                    {group.label}
                  </span>
                  <span className="ml-auto shrink-0 text-[10px] tabular-nums text-foreground-lighter">
                    {group.deaths.length} deaths in {group.spanSec}s
                  </span>
                </button>
              )}
              {!groupCollapsed &&
                group.deaths.map((death, idx) => (
                  <DeathRow
                    key={`${death.guid}-${death.timestamp}-${idx}`}
                    death={death}
                    videoDuration={video.duration}
                    clipBeforeSec={clipSettings.clipBeforeSec}
                    clipAfterSec={clipSettings.clipAfterSec}
                    wclUrl={wclLinks[`${death.guid}|${death.timestamp}`]}
                    spellInfos={spellInfos}
                    spellInfoLoading={spellInfoLoading}
                    onSeek={onSeek}
                    onClip={onClip}
                    discordStatus={
                      discordStatuses[
                        `${death.guid || death.name}|${death.timestamp}`
                      ]
                    }
                  />
                ))}
            </section>
          );
        })}
      </div>
      {wclLinkOpen && <WclLinkDialog open onOpenChange={setWclLinkOpen} />}
    </div>
  );
}
