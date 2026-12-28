import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type {
  CueRecapIncoming,
  CueRecapTimeline as CueRecapTimelineData,
  CueRecapTimelineDefensive,
  CueTimingEvidence,
} from 'main/cues/types';
import type { SpellInfo } from 'main/deaths/types';
import { formatCompactAmount, formatCueTime } from 'main/cues/formatCue';
import CueAbilityIcon from './CueAbilityIcon';
import {
  TIMELINE_SERIES_BUCKETS,
  buildTimelineSeries,
  incomingChunkRangeAt,
} from './cueTimelineSeries';

interface IProps {
  timeline: CueRecapTimelineData;
  incoming: CueRecapIncoming;
  spellInfos: Record<string, SpellInfo>;
  earlierCoverage?: CueTimingEvidence;
  earlierLinked?: boolean;
  onEarlierHoverChange?: (hovered: boolean) => void;
  onEarlierFocusChange?: (focused: boolean) => void;
  overlay?: boolean;
}

const LANE_LABEL = 'w-9 shrink-0 text-[10px] text-muted-foreground';
const INCOMING_CHUNK_SEC = 1.5;

function formatTenths(atSec: number): string {
  const rounded = Math.round(Math.max(0, atSec) * 10) / 10;
  const minutes = Math.floor(rounded / 60);
  const seconds = (rounded - minutes * 60).toFixed(1).padStart(4, '0');
  return `${minutes}:${seconds}`;
}

function percentAt(at: number, startAt: number, endAt: number): number {
  const span = Math.max(0.001, endAt - startAt);
  const pct = Math.max(0, Math.min(1, (at - startAt) / span)) * 100;
  return Math.round(pct * 100) / 100;
}

function incomingSummary(incoming: CueRecapIncoming): string {
  if (incoming.hitCount === 0) {
    return `No damage in last ${incoming.windowSec}s`;
  }
  const hits = incoming.hitCount === 1 ? 'hit' : 'hits';
  return `Last ${incoming.windowSec}s: ${incoming.hitCount} ${hits}, ${formatCompactAmount(
    incoming.totalAmount,
  )} damage`;
}

function activeTitle(entry: CueRecapTimelineDefensive): string {
  if (entry.activeFrom === undefined || entry.activeTo === undefined) {
    return '';
  }
  const from = formatCueTime(entry.activeFrom);
  const to = formatCueTime(entry.activeTo);
  return entry.activeCertainty === 'estimated'
    ? `${entry.abilityName} active ${from}–${to} (estimated from cast duration)`
    : `${entry.abilityName} active ${from}–${to} (aura logged)`;
}

function TimelineGrid() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {[0, 25, 50, 75, 100].map((tick) => (
        <span
          key={tick}
          className={`absolute inset-y-0 w-px ${
            tick === 100 ? 'bg-red-400/40' : 'bg-border opacity-40'
          }`}
          style={{ left: `${tick}%` }}
        />
      ))}
    </div>
  );
}

function DamageRail({
  timeline,
  hoverRatio,
  onHoverFocus,
  onHoverBlur,
  onHoverRatioChange,
  trackRef,
}: {
  timeline: CueRecapTimelineData;
  hoverRatio: number | null;
  onHoverFocus: () => void;
  onHoverBlur: () => void;
  onHoverRatioChange: (ratio: number | null) => void;
  trackRef: RefObject<HTMLDivElement | null>;
}) {
  const instructionId = useId();
  const damage = timeline.damage;
  const damageSeries = buildTimelineSeries(
    damage,
    timeline.startAt,
    timeline.endAt,
    TIMELINE_SERIES_BUCKETS,
  );
  const totalDamage = damage.reduce((sum, event) => sum + event.amount, 0);
  const hasVisibleSeries = damage.length > 0;

  const hoverAt =
    hoverRatio === null
      ? undefined
      : timeline.startAt + hoverRatio * (timeline.endAt - timeline.startAt);
  const hoverWindow =
    hoverAt === undefined
      ? undefined
      : incomingChunkRangeAt(
          hoverAt,
          timeline.startAt,
          timeline.endAt,
          INCOMING_CHUNK_SEC,
        );
  const hoverDamage =
    hoverWindow === undefined
      ? []
      : damage
          .filter(
            (hit) =>
              hit.at >= hoverWindow.startAt - 1e-6 &&
              hit.at <= hoverWindow.endAt + 1e-6,
          )
          .sort((a, b) => a.at - b.at);
  const hoverValueText =
    hoverWindow === undefined
      ? 'Use the arrow keys to inspect incoming damage.'
      : `${formatTenths(hoverWindow.startAt)} to ${formatTenths(
          hoverWindow.endAt,
        )}: ${
          hoverDamage.length === 0
            ? 'no incoming damage'
            : hoverDamage
                .map(
                  (hit) =>
                    `${hit.abilityName} ${formatCompactAmount(hit.amount)} damage`,
                )
                .join(', ')
        }`;

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 0.1 : 0.05;
    const current = hoverRatio ?? 1;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      onHoverRatioChange(Math.max(0, current - step));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      onHoverRatioChange(Math.min(1, current + step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onHoverRatioChange(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      onHoverRatioChange(1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onHoverRatioChange(null);
    }
  };

  return (
    <div
      className="relative flex items-center gap-2 rounded-sm border-t border-border/30 pt-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
      data-timeline-rail="damage"
      data-series-peak={damageSeries.peak}
      role="slider"
      aria-label="Incoming damage timeline"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round((hoverRatio ?? 1) * 100)}
      aria-valuetext={hoverValueText}
      aria-describedby={instructionId}
      tabIndex={0}
      onFocus={onHoverFocus}
      onBlur={onHoverBlur}
      onKeyDown={handleKeyDown}
    >
      <span id={instructionId} className="sr-only text-foreground-lighter">
        Use the left and right arrow keys to inspect incoming damage over time.
      </span>
      <span className={LANE_LABEL} aria-hidden="true">
        Dmg
      </span>
      <div className="relative h-6 min-w-0 flex-1">
        <div
          ref={trackRef}
          className="relative mx-3 h-full cursor-crosshair"
          data-timeline-hover-track="damage"
        >
          <TimelineGrid />
          {!hasVisibleSeries ? (
            <span className="absolute inset-0 flex items-center ps-1 text-[10px] text-muted-foreground">
              No damage logged
            </span>
          ) : (
            <svg
              viewBox="0 0 100 24"
              preserveAspectRatio="none"
              className="relative z-10 h-full w-full overflow-visible"
              role="img"
              aria-label={`Damage taken: ${formatCompactAmount(
                totalDamage,
              )} across ${damage.length} ${
                damage.length === 1 ? 'event' : 'events'
              }`}
            >
              <path
                data-series-area="damage"
                d={damageSeries.areaD}
                className="fill-orange-400/15"
              />
              <path
                data-series-line="damage"
                d={damageSeries.lineD}
                className="stroke-orange-400"
                fill="none"
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          )}

          {hoverRatio !== null && hoverWindow && (
            <span
              data-hover-cursor
              aria-hidden
              className="pointer-events-none absolute inset-y-0 z-20 w-px bg-foreground/50"
              style={{ left: `${hoverRatio * 100}%` }}
            />
          )}
        </div>
        {hoverRatio !== null && hoverWindow && (
          <div
            role="tooltip"
            data-incoming-tooltip
            data-hover-start={hoverWindow.startAt}
            data-hover-end={hoverWindow.endAt}
            className="pointer-events-none absolute bottom-full start-0 z-30 mb-1 max-h-40 w-48 max-w-full overflow-y-auto rounded border border-border bg-background p-2 text-left text-[11px] text-foreground-lighter shadow-2xl"
          >
            <div className="mb-1 text-[10px] font-semibold text-muted-foreground">
              Incoming damage
            </div>
            {hoverDamage.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                No incoming damage.
              </p>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {hoverDamage.map((hit, index) => (
                  <li
                    key={`${hit.at}-${hit.abilityName}-${index}`}
                    data-damage-event
                    className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-2"
                  >
                    <span className="tabular-nums text-muted-foreground">
                      {formatTenths(hit.at)}
                    </span>
                    <span className="truncate text-foreground-lighter">
                      {hit.abilityName}
                    </span>
                    <span className="tabular-nums text-foreground-lighter">
                      -{formatCompactAmount(hit.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function DefensiveLane({
  entries,
  timeline,
  spellInfos,
  hoverRatio,
  earlierCoverage,
  earlierLinked,
  onEarlierHoverChange,
  onEarlierFocusChange,
}: {
  entries: CueRecapTimelineDefensive[];
  timeline: CueRecapTimelineData;
  spellInfos: Record<string, SpellInfo>;
  hoverRatio: number | null;
  earlierCoverage?: CueTimingEvidence;
  earlierLinked: boolean;
  onEarlierHoverChange?: (hovered: boolean) => void;
  onEarlierFocusChange?: (focused: boolean) => void;
}) {
  const hasEarlier =
    earlierCoverage?.earlierCoverageBeforeHitSec !== undefined &&
    earlierCoverage?.earlierCoverageAfterHitSec !== undefined;
  const earlierFrom = hasEarlier
    ? Math.max(
        timeline.startAt,
        timeline.endAt - (earlierCoverage?.earlierCoverageBeforeHitSec ?? 0),
      )
    : undefined;
  const earlierTo = hasEarlier
    ? Math.min(
        timeline.endAt,
        timeline.endAt + (earlierCoverage?.earlierCoverageAfterHitSec ?? 0),
      )
    : undefined;
  const rowCount = Math.max(1, entries.length) + (hasEarlier ? 1 : 0);
  const xEarlierFrom =
    earlierFrom !== undefined
      ? percentAt(earlierFrom, timeline.startAt, timeline.endAt)
      : undefined;
  const xEarlierTo =
    earlierTo !== undefined
      ? percentAt(earlierTo, timeline.startAt, timeline.endAt)
      : undefined;
  const earlierPullNumber = earlierCoverage?.earlierPullNumber ?? '?';
  const earlierLabel = earlierCoverage
    ? `Pull #${earlierPullNumber}: ${earlierCoverage.abilityName} covered the hit.`
    : '';

  return (
    <div
      className="flex items-start gap-2 border-t border-border/30 pt-1.5"
      data-timeline-rail="defensives"
      role="group"
      aria-label="Defensives"
    >
      <span className={`${LANE_LABEL} pt-1`} aria-hidden="true">
        Defs
      </span>
      <div className="relative min-w-0 flex-1">
        <div
          className="relative mx-3 cursor-crosshair"
          data-timeline-hover-track="defensives"
          style={{
            height: rowCount * 22,
          }}
        >
          <TimelineGrid />
          {entries.length === 0 && (
            <div className="relative flex h-[22px] items-center ps-1 text-[10px] text-muted-foreground">
              No defensives pressed
            </div>
          )}
          {entries.map((entry, index) => {
            const hasActive =
              entry.activeFrom !== undefined && entry.activeTo !== undefined;
            const xPress =
              entry.pressedAt !== undefined
                ? percentAt(entry.pressedAt, timeline.startAt, timeline.endAt)
                : undefined;
            const xFrom = hasActive
              ? percentAt(entry.activeFrom!, timeline.startAt, timeline.endAt)
              : undefined;
            const xTo = hasActive
              ? percentAt(entry.activeTo!, timeline.startAt, timeline.endAt)
              : undefined;
            const observed = entry.activeCertainty === 'observed';
            return (
              <div
                key={`${entry.abilityId}-${index}`}
                className="relative h-[22px]"
                data-timeline-defense={entry.abilityId}
              >
                {hasActive && xFrom !== undefined && xTo !== undefined && (
                  <span
                    role="note"
                    aria-label={activeTitle(entry)}
                    title={activeTitle(entry)}
                    data-timeline-event="defensive-active"
                    data-at={entry.activeFrom}
                    data-certainty={entry.activeCertainty}
                    className={`absolute top-1/2 flex h-4 -translate-y-1/2 items-center overflow-hidden rounded-sm border text-[9px] leading-none ${
                      observed
                        ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-200'
                        : 'border-amber-400/50 border-dashed bg-amber-400/10 text-amber-200'
                    }`}
                    style={{
                      left: `${xFrom}%`,
                      width: `${Math.max(1.5, xTo - xFrom)}%`,
                    }}
                  >
                    <span
                      className={`truncate pe-1 ${
                        entry.pressedAt !== undefined ? 'ps-4' : 'ps-1'
                      }`}
                    >
                      {entry.abilityName}
                    </span>
                  </span>
                )}
                {entry.pressedAt !== undefined && xPress !== undefined && (
                  <span
                    role="note"
                    aria-label={`Pressed ${entry.abilityName} · ${formatCueTime(
                      entry.pressedAt,
                    )}`}
                    title={`Pressed ${entry.abilityName} · ${formatCueTime(
                      entry.pressedAt,
                    )}`}
                    data-timeline-event="defensive-press"
                    data-at={entry.pressedAt}
                    className="absolute top-1/2 z-10 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1"
                    style={{ left: `${xPress}%` }}
                  >
                    <CueAbilityIcon
                      abilityId={entry.abilityId}
                      abilityName={entry.abilityName}
                      spellInfos={spellInfos}
                      className="h-3.5 w-3.5"
                    />
                    {!hasActive && (
                      <span className="whitespace-nowrap text-[9px] text-muted-foreground">
                        {entry.abilityName}
                      </span>
                    )}
                  </span>
                )}
              </div>
            );
          })}
          {hasEarlier &&
            earlierCoverage &&
            xEarlierFrom !== undefined &&
            xEarlierTo !== undefined && (
              <div
                className="relative h-[22px]"
                data-timeline-earlier-pull
                data-ability-id={earlierCoverage.abilityId}
              >
                <span
                  tabIndex={0}
                  role="note"
                  aria-label={earlierLabel}
                  data-earlier-certainty={
                    earlierCoverage.earlierCoverageCertainty
                  }
                  data-earlier-linked={earlierLinked ? 'true' : 'false'}
                  onMouseEnter={() => onEarlierHoverChange?.(true)}
                  onMouseLeave={() => onEarlierHoverChange?.(false)}
                  onFocus={() => onEarlierFocusChange?.(true)}
                  onBlur={() => onEarlierFocusChange?.(false)}
                  className={`absolute top-1/2 flex h-4 -translate-y-1/2 items-center rounded-sm border border-dashed border-sky-400/60 bg-sky-400/10 text-[9px] leading-none text-sky-200 outline-none transition-shadow focus-visible:ring-1 focus-visible:ring-sky-300 ${
                    earlierLinked ? 'ring-1 ring-sky-300/80' : ''
                  }`}
                  style={{
                    left: `${xEarlierFrom}%`,
                    width: `${Math.max(1.5, xEarlierTo - xEarlierFrom)}%`,
                  }}
                >
                  <span className="flex h-full min-w-0 flex-1 items-center overflow-hidden">
                    <CueAbilityIcon
                      abilityId={earlierCoverage.abilityId}
                      abilityName={earlierCoverage.abilityName}
                      spellInfos={spellInfos}
                      className="ms-0.5 h-3 w-3"
                    />
                    <span className="truncate px-1">
                      Pull #{earlierPullNumber} · {earlierCoverage.abilityName}
                    </span>
                  </span>
                </span>
              </div>
            )}
          {hoverRatio !== null && (
            <span
              data-hover-cursor
              aria-hidden
              className="pointer-events-none absolute inset-y-0 z-20 w-px bg-foreground/50"
              style={{ left: `${hoverRatio * 100}%` }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

const CueRecapTimeline = ({
  timeline,
  incoming,
  spellInfos,
  earlierCoverage,
  earlierLinked = false,
  onEarlierHoverChange,
  onEarlierFocusChange,
  overlay = false,
}: IProps) => {
  const headingId = useId();
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const chartTrackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const clearHover = () => setHoverRatio(null);
    window.addEventListener('blur', clearHover);
    window.addEventListener('pointercancel', clearHover);
    return () => {
      window.removeEventListener('blur', clearHover);
      window.removeEventListener('pointercancel', clearHover);
    };
  }, []);

  const clearHover = () => setHoverRatio(null);

  const handleHoverMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = chartTrackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) {
      return;
    }
    const ratio = Math.max(
      0,
      Math.min(1, (event.clientX - rect.left) / rect.width),
    );
    setHoverRatio(ratio);
  };

  return (
    <section
      aria-labelledby={headingId}
      data-recap-timeline
      className={
        overlay
          ? 'rounded-md bg-background-higher p-3'
          : 'rounded border border-border bg-background/40 p-2.5'
      }
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <h4
          id={headingId}
          className="text-[10px] font-semibold text-muted-foreground"
        >
          Before the lethal hit
        </h4>
        <span
          className="text-[10px] tabular-nums text-muted-foreground"
          title={incoming.text}
        >
          {incomingSummary(incoming)}
        </span>
      </div>

      <div
        className="mt-1.5 flex gap-2 text-[9px] tabular-nums text-muted-foreground"
        aria-hidden="true"
      >
        <span className={LANE_LABEL} />
        <div className="mx-3 flex min-w-0 flex-1 justify-between">
          <span>-{timeline.windowSec}s</span>
          <span>-{timeline.windowSec / 2}s</span>
          <span>lethal</span>
        </div>
      </div>

      <div className="flex flex-col">
        <div
          className="-m-1 rounded-sm p-1"
          data-timeline-hover-area
          onPointerMove={handleHoverMove}
          onPointerLeave={clearHover}
          onPointerCancel={clearHover}
        >
          <DamageRail
            timeline={timeline}
            hoverRatio={hoverRatio}
            onHoverFocus={() => setHoverRatio((ratio) => ratio ?? 1)}
            onHoverBlur={clearHover}
            onHoverRatioChange={setHoverRatio}
            trackRef={chartTrackRef}
          />
        </div>
        <DefensiveLane
          entries={timeline.defensives}
          timeline={timeline}
          spellInfos={spellInfos}
          hoverRatio={hoverRatio}
          earlierCoverage={earlierCoverage}
          earlierLinked={earlierLinked}
          onEarlierHoverChange={onEarlierHoverChange}
          onEarlierFocusChange={onEarlierFocusChange}
        />
      </div>
    </section>
  );
};

export default CueRecapTimeline;
