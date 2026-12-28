import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type {
  CueRecapIncoming,
  CueRecapTimeline as CueRecapTimelineData,
  CueRecapTimelineDefensive,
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
}

const LANE_LABEL = 'w-[92px] shrink-0 text-[10px] text-muted-foreground';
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

function IncomingRail({
  timeline,
  hoverRatio,
  onHoverFocus,
  onHoverBlur,
  trackRef,
}: {
  timeline: CueRecapTimelineData;
  hoverRatio: number | null;
  onHoverFocus: () => void;
  onHoverBlur: () => void;
  trackRef: RefObject<HTMLDivElement | null>;
}) {
  const damage = timeline.damage;
  const healing = timeline.healing;
  const initialDamage = buildTimelineSeries(
    damage,
    timeline.startAt,
    timeline.endAt,
  );
  const initialHealing = buildTimelineSeries(
    healing,
    timeline.startAt,
    timeline.endAt,
  );
  const sharedPeak = Math.max(initialDamage.peak, initialHealing.peak);
  const damageSeries = buildTimelineSeries(
    damage,
    timeline.startAt,
    timeline.endAt,
    TIMELINE_SERIES_BUCKETS,
    sharedPeak,
  );
  const healingSeries = buildTimelineSeries(
    healing,
    timeline.startAt,
    timeline.endAt,
    TIMELINE_SERIES_BUCKETS,
    sharedPeak,
  );
  const totalDamage = damage.reduce((sum, event) => sum + event.amount, 0);
  const totalHealing = healing.reduce((sum, event) => sum + event.amount, 0);
  const hasVisibleSeries = damage.length > 0 || healing.length > 0;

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
  const tooltipLeft = hoverRatio === null ? 0 : hoverRatio * 100;

  return (
    <div
      className="relative flex items-center gap-2 border-t border-border/30 pt-1.5"
      data-timeline-rail="damage-healing"
      data-series-peak={sharedPeak}
      role="group"
      aria-label="Damage and healing taken rail"
      aria-expanded={hoverWindow !== undefined}
      tabIndex={0}
      onFocus={onHoverFocus}
      onBlur={onHoverBlur}
    >
      <span className={LANE_LABEL}>Damage + healing</span>
      <div className="relative h-6 min-w-0 flex-1">
        <div
          ref={trackRef}
          className="relative mx-3 h-full cursor-crosshair"
          data-timeline-hover-track="damage-healing"
        >
          <TimelineGrid />
          {!hasVisibleSeries ? (
            <span className="absolute inset-0 flex items-center pl-1 text-[10px] text-muted-foreground/70">
              No damage or healing logged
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
              }; healing taken: ${formatCompactAmount(
                totalHealing,
              )} across ${healing.length} ${
                healing.length === 1 ? 'event' : 'events'
              }`}
            >
              <path
                data-series-area="healing"
                d={healingSeries.areaD}
                className="fill-emerald-300/10"
              />
              <path
                data-series-line="healing"
                d={healingSeries.lineD}
                className="stroke-emerald-300/60"
                fill="none"
                strokeWidth={1}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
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
            <>
              <span
                data-hover-cursor
                aria-hidden
                className="pointer-events-none absolute inset-y-0 z-20 w-px bg-foreground/50"
                style={{ left: `${hoverRatio * 100}%` }}
              />
              <div
                role="tooltip"
                data-incoming-tooltip
                data-hover-start={hoverWindow.startAt}
                data-hover-end={hoverWindow.endAt}
                style={{
                  left: `${tooltipLeft}%`,
                  transform: `translateX(-${tooltipLeft}%)`,
                }}
                onPointerMove={(event) => event.stopPropagation()}
                className="absolute bottom-full z-30 max-h-56 w-60 overflow-y-auto rounded border border-border bg-popover p-2 text-left text-[11px] text-popover-foreground shadow-2xl"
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DefensiveLane({
  entries,
  timeline,
  spellInfos,
  hoverRatio,
}: {
  entries: CueRecapTimelineDefensive[];
  timeline: CueRecapTimelineData;
  spellInfos: Record<string, SpellInfo>;
  hoverRatio: number | null;
}) {
  return (
    <div
      className="flex items-start gap-2 border-t border-border/30 pt-1.5"
      data-timeline-rail="defensives"
    >
      <span className={`${LANE_LABEL} pt-1`}>Defensives</span>
      <div className="relative min-w-0 flex-1">
        <div
          className="relative mx-3 cursor-crosshair"
          data-timeline-hover-track="defensives"
          style={{
            height: entries.length > 0 ? entries.length * 22 : 24,
          }}
        >
          <TimelineGrid />
          {entries.length === 0 && (
            <span className="absolute inset-0 flex items-center pl-1 text-[10px] text-muted-foreground/70">
              No defensives pressed
            </span>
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
                      className={`truncate pr-1 ${
                        entry.pressedAt !== undefined ? 'pl-4' : 'pl-1'
                      }`}
                    >
                      {entry.abilityName}
                    </span>
                  </span>
                )}
                {entry.pressedAt !== undefined && xPress !== undefined && (
                  <span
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

const CueRecapTimeline = ({ timeline, incoming, spellInfos }: IProps) => {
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
      aria-label="Before the lethal hit"
      data-recap-timeline
      className="rounded border border-border bg-background/40 p-2.5"
      onMouseLeave={clearHover}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <h4 className="text-[10px] font-semibold text-muted-foreground">
          Before the lethal hit
        </h4>
        <span
          className="text-[10px] tabular-nums text-muted-foreground"
          title={incoming.text}
        >
          {incomingSummary(incoming)}
        </span>
      </div>

      <div className="mt-1.5 flex gap-2 text-[9px] tabular-nums text-muted-foreground">
        <span className={LANE_LABEL} />
        <div className="mx-3 flex min-w-0 flex-1 justify-between">
          <span>-{timeline.windowSec}s</span>
          <span>-{timeline.windowSec / 2}s</span>
          <span>lethal</span>
        </div>
      </div>

      <div
        className="flex flex-col"
        data-timeline-hover-area
        onPointerMove={handleHoverMove}
        onPointerLeave={clearHover}
        onPointerCancel={clearHover}
      >
        <IncomingRail
          timeline={timeline}
          hoverRatio={hoverRatio}
          onHoverFocus={() => setHoverRatio((ratio) => ratio ?? 1)}
          onHoverBlur={clearHover}
          trackRef={chartTrackRef}
        />
        <DefensiveLane
          entries={timeline.defensives}
          timeline={timeline}
          spellInfos={spellInfos}
          hoverRatio={hoverRatio}
        />
      </div>
    </section>
  );
};

export default CueRecapTimeline;
