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

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Link2,
  Scissors,
  TriangleAlert,
} from 'lucide-react';
import type { RendererVideo } from 'main/types';
import type {
  DeathFacts,
  DiscordDeathClipStatus,
  PullAnnotations,
  SpellInfo,
  WclState,
} from 'main/deaths/types';
import { loadSpellInfos, spellIconUrl } from './spellInfoClient';
import { Tooltip } from './components/Tooltip/Tooltip';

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

function formatCooldown(seconds: number | undefined): string {
  const s = Math.max(0, Math.round(seconds ?? 0));
  if (s < 60) {
    return `${s}s`;
  }
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r === 0 ? `${m}m` : `${m}m ${r}s`;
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

function formatAgo(seconds: number): string {
  const s = Math.max(0, seconds);
  return s >= 10 ? `${Math.round(s)}s` : `${s.toFixed(1)}s`;
}

type DefensiveState = 'active' | 'available' | 'cooldown';

type DefensiveDisplay = {
  id: number;
  name: string;
  state: DefensiveState;
  cooldownSec?: number;
  remainingSec?: number;
  sourceName?: string;
  selfApplied?: boolean;
};

const DEFENSIVE_STATE_ORDER: Record<DefensiveState, number> = {
  active: 0,
  available: 1,
  cooldown: 2,
};

const DEFENSIVE_ICON_STYLE: Record<DefensiveState, string> = {
  active: 'border-success bg-success/20 ring-2 ring-success',
  available: 'border-border',
  cooldown: 'border-border/40',
};

const DEFENSIVE_IMAGE_STYLE: Record<DefensiveState, string> = {
  active: '',
  available: '',
  cooldown:
    'opacity-25 grayscale transition-opacity duration-150 ease-out group-hover/defensive:opacity-70',
};

function defensiveStateLabel(item: DefensiveDisplay): string {
  if (item.state === 'active') {
    return 'Active at death';
  }
  if (item.state === 'available') {
    return item.cooldownSec
      ? `Ready at death · ${formatCooldown(item.cooldownSec)} cooldown`
      : 'Ready at death';
  }
  return `On cooldown · ${formatCooldown(item.remainingSec)}`;
}

function defensiveAriaLabel(item: DefensiveDisplay): string {
  return `${item.name}: ${defensiveStateLabel(item)}`;
}

function DefensiveIcon({
  item,
  spellInfo,
}: {
  item: DefensiveDisplay;
  spellInfo?: SpellInfo;
}) {
  const active = item.state === 'active';

  return (
    <Tooltip
      side="top"
      maxWidth={230}
      content={
        <div>
          <div className="font-semibold">{item.name}</div>
          <div className="mt-0.5 text-muted-foreground">
            {defensiveStateLabel(item)}
          </div>
          {item.state === 'active' && item.sourceName && !item.selfApplied && (
            <div className="mt-0.5 text-muted-foreground">
              From {item.sourceName}
            </div>
          )}
        </div>
      }
    >
      <span
        tabIndex={0}
        aria-label={defensiveAriaLabel(item)}
        onClick={(e) => e.stopPropagation()}
        style={
          active
            ? {
                boxShadow:
                  '0 0 0 1px hsl(var(--success)), 0 0 10px 2px hsla(var(--success), 0.65)',
              }
            : undefined
        }
        className={`group/defensive inline-flex ${
          active ? 'h-6 w-6 border-2' : 'h-5 w-5 border'
        } shrink-0 items-center justify-center overflow-hidden rounded-[3px] bg-card outline-none transition-[transform,filter,border-color] duration-150 ease-out hover:border-foreground/50 hover:brightness-110 active:scale-95 focus-visible:ring-1 focus-visible:ring-primary motion-reduce:transform-none motion-reduce:transition-none ${DEFENSIVE_ICON_STYLE[item.state]}`}
      >
        {spellInfo?.icon ? (
          <img
            src={spellIconUrl(spellInfo.icon)}
            alt=""
            draggable={false}
            className={`h-full w-full object-cover transition-transform duration-150 ease-out group-hover/defensive:scale-110 group-focus-visible/defensive:scale-110 motion-reduce:transform-none ${DEFENSIVE_IMAGE_STYLE[item.state]}`}
          />
        ) : (
          <span className="text-[10px] font-semibold text-muted-foreground">
            ?
          </span>
        )}
      </span>
    </Tooltip>
  );
}

function DefensiveIcons({
  items,
  spellInfos,
  playerName,
  lastCast,
}: {
  items: DefensiveDisplay[];
  spellInfos: Record<string, SpellInfo>;
  playerName: string;
  lastCast?: DeathFacts['lastDefensiveCast'];
}) {
  const hasActive = items.some((item) => item.state === 'active');

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {!hasActive && (
        <Tooltip
          side="top"
          maxWidth={210}
          content={
            <div>
              <div className="font-semibold">No defensive active</div>
              <div className="mt-0.5 text-muted-foreground">
                None were running when {playerName} died.
              </div>
            </div>
          }
        >
          <span
            tabIndex={0}
            aria-label="No defensive active at death"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-warning outline-none transition-transform duration-150 ease-out hover:bg-warning/10 active:scale-90 focus-visible:ring-1 focus-visible:ring-primary motion-reduce:transform-none motion-reduce:transition-none"
          >
            <TriangleAlert size={12} />
          </span>
        </Tooltip>
      )}
      {items.map((item) => (
        <DefensiveIcon
          key={`${item.id}-${item.name}`}
          item={item}
          spellInfo={spellInfos[String(item.id)]}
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

function DebuffChip({
  debuff,
  deathTimestamp,
  spellInfo,
  spellInfoLoading,
}: {
  debuff: DeathFacts['debuffs'][number];
  deathTimestamp: number;
  spellInfo?: SpellInfo;
  spellInfoLoading: boolean;
}) {
  const expired = debuff.removedAt !== undefined;
  const appliedBefore =
    debuff.appliedAt !== undefined
      ? deathTimestamp - debuff.appliedAt
      : undefined;
  const endedBefore = expired ? deathTimestamp - debuff.removedAt! : undefined;
  const description = spellInfo?.description;

  return (
    <Tooltip
      side="top"
      maxWidth={280}
      content={
        <div>
          <div className="font-semibold">{spellInfo?.name || debuff.name}</div>
          {debuff.sourceName && (
            <div className="mt-0.5 text-muted-foreground">
              From {debuff.sourceName}
            </div>
          )}
          {description ? (
            <div className="mt-1 whitespace-pre-line leading-4">
              {description}
            </div>
          ) : (
            <div className="mt-1 text-muted-foreground">
              {spellInfoLoading
                ? 'Loading description…'
                : 'No description available.'}
            </div>
          )}
          <div className="mt-1 text-muted-foreground">
            <div>
              {expired
                ? `Ended ${formatAgo(endedBefore!)} before death`
                : 'Active at death'}
            </div>
            {appliedBefore !== undefined && (
              <div>Applied {formatAgo(appliedBefore)} before death</div>
            )}
          </div>
        </div>
      }
    >
      <span
        tabIndex={0}
        aria-label={`${debuff.name} debuff details`}
        onClick={(e) => e.stopPropagation()}
        className={`inline-flex max-w-full items-center rounded px-1.5 py-px text-[10px] leading-4 outline-none transition-[transform,color,background-color,border-color] duration-150 ease-out active:scale-[0.98] focus-visible:ring-1 focus-visible:ring-primary motion-reduce:transform-none motion-reduce:transition-none ${
          expired
            ? 'border border-dashed border-border bg-transparent text-foreground-lighter hover:border-foreground-lighter hover:bg-background-higher hover:text-popover-foreground'
            : 'bg-card text-card-foreground hover:bg-secondary hover:text-popover-foreground'
        }`}
      >
        <span className="truncate">{debuff.name}</span>
      </span>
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

  const defOptions = death.defensiveOptions ?? [];
  const activeById = new Map<number, DeathFacts['defensives'][number]>();
  for (const aura of death.defensives) {
    if (!activeById.has(aura.id)) {
      activeById.set(aura.id, aura);
    }
  }
  const seenDefIds = new Set<number>();
  const defensiveItems: DefensiveDisplay[] = [];
  for (const option of defOptions) {
    if (seenDefIds.has(option.id)) {
      continue;
    }
    seenDefIds.add(option.id);
    const aura = activeById.get(option.id);
    defensiveItems.push({
      id: option.id,
      name: option.name,
      state: option.state,
      cooldownSec: option.cooldownSec,
      remainingSec: option.remainingSec,
      sourceName: aura?.sourceName,
      selfApplied: aura?.selfApplied,
    });
  }
  for (const aura of death.defensives) {
    if (seenDefIds.has(aura.id)) {
      continue;
    }
    seenDefIds.add(aura.id);
    defensiveItems.push({
      id: aura.id,
      name: aura.name,
      state: 'active',
      sourceName: aura.sourceName,
      selfApplied: aura.selfApplied,
    });
  }
  defensiveItems.sort(
    (a, b) => DEFENSIVE_STATE_ORDER[a.state] - DEFENSIVE_STATE_ORDER[b.state],
  );
  const visibleDebuffs = death.debuffs.filter(
    (a) => spellInfos[String(a.id)]?.hasDuration !== false,
  );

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
                <DebuffChip
                  key={`${a.id}-${a.sourceName}-${a.appliedAt ?? idx}`}
                  debuff={a}
                  deathTimestamp={death.timestamp}
                  spellInfo={spellInfos[String(a.id)]}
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

export default function DeathsPanel({
  video,
  onSeek,
  onClip,
  cueJump,
  onCueJumpHandled,
}: IProps) {
  const [panelCollapsed, setPanelCollapsed] = useState(false);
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
    return (
      <div className="flex h-full w-8 shrink-0 flex-col items-center border-l border-border bg-background pt-12">
        <button
          type="button"
          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => setPanelCollapsed(false)}
          title="Show deaths"
        >
          <ChevronLeft size={14} />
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
    <div className="flex h-full w-[22rem] shrink-0 flex-col border-l border-border bg-background text-foreground">
      <div className="flex items-center gap-1 border-b border-border py-2 pl-2 pr-10">
        <button
          type="button"
          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => setPanelCollapsed(true)}
          title="Collapse deaths panel"
        >
          <ChevronRight size={14} />
        </button>
        <div className="text-sm font-semibold text-foreground-lighter">
          Deaths
          {deaths.length > 0 && (
            <span className="ml-1 font-normal text-muted-foreground">
              ({deaths.length})
            </span>
          )}
        </div>
        {wclState?.reportUrl && (
          <button
            type="button"
            onClick={() => {
              if (wclState.reportUrl) {
                window.electron.ipcRenderer.sendMessage('openURL', [
                  wclState.reportUrl,
                ]);
              }
            }}
            title={
              wclState.fightMatched
                ? `Open Warcraft Logs report${
                    wclState.reportTitle ? `: ${wclState.reportTitle}` : ''
                  }`
                : (wclError ?? 'Open Warcraft Logs report')
            }
            className={`ml-auto inline-flex h-6 items-center gap-1 rounded px-1.5 text-[10px] font-medium outline-none transition-colors focus-visible:ring-1 focus-visible:ring-primary ${
              wclState.fightMatched && !wclError
                ? 'text-primary hover:bg-primary/10'
                : wclError
                  ? 'text-warning hover:bg-muted'
                  : 'text-foreground-lighter hover:bg-muted hover:text-foreground'
            }`}
          >
            <Link2 size={11} />
            WCL
          </button>
        )}
      </div>

      {wclError && video.encounterID && !loading && !error && (
        <div className="border-b border-border bg-card/30 px-4 py-1.5 text-[10px] leading-4 text-warning">
          {wclError}
        </div>
      )}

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
    </div>
  );
}
