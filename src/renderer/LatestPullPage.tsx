import {
  Dispatch,
  SetStateAction,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Siren,
} from 'lucide-react';
import type { AppState, RendererVideo } from 'main/types';
import { Pages } from 'main/types';
import { VideoCategory } from 'types/VideoCategory';
import type {
  CueCard as CueCardData,
  CueSelfTestResult,
  CueSettings,
  DamageSequenceKey,
  FindingKey,
  LatestPullResponse,
  PlanScope,
} from 'main/cues/types';
import CueCard from './CueCard';
import { findAttachedVideo } from './cueJump';

interface IProps {
  videoState: RendererVideo[];
  setAppState: Dispatch<SetStateAction<AppState>>;
  refreshToken: number;
}

const FINDING_LABELS: Record<FindingKey, string> = {
  missedCover: 'Missed cover',
  cooldownSpentTooEarly: 'Cooldown spent too early',
  insufficientCover: 'Insufficient cover',
  repeatTiming: 'Repeat timing',
  damageSequence: 'Damage-sequence fallback',
};

const SEQUENCE_LABELS: Record<DamageSequenceKey, string> = {
  setupHit: 'Setup hit',
  lowHp: 'Low HP entering the hit',
  debuff: 'Hostile debuff',
  castLock: 'Unfinished cast',
};

const RACE_OPTIONS = ['Dwarf', 'Dark Iron Dwarf'];

const LatestPullPage = ({ videoState, setAppState, refreshToken }: IProps) => {
  const [latest, setLatest] = useState<LatestPullResponse | undefined>(
    undefined,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>(undefined);
  const [selfTestPending, setSelfTestPending] = useState(false);
  const [selfTest, setSelfTest] = useState<CueSelfTestResult | undefined>(
    undefined,
  );

  const [nsrtText, setNsrtText] = useState('');
  const [priorityText, setPriorityText] = useState('');
  const dirtyNsrt = useRef(false);
  const dirtyPriority = useRef(false);
  const loadedPlanScope = useRef('');
  const [planErrors, setPlanErrors] = useState<string[]>([]);
  const [planPending, setPlanPending] = useState(false);
  const [planSaved, setPlanSaved] = useState(false);

  const [settings, setSettings] = useState<CueSettings | undefined>(undefined);
  const [settingsWarning, setSettingsWarning] = useState<string | undefined>(
    undefined,
  );
  const [settingsError, setSettingsError] = useState<string | undefined>(
    undefined,
  );

  const [race, setRace] = useState('');
  const loadedProfileGuid = useRef('');
  const [racePending, setRacePending] = useState(false);
  const [raceMessage, setRaceMessage] = useState<string | undefined>(undefined);

  const identity = latest?.record?.identity;
  const identityPlayerGuid = identity?.playerGuid;
  const identityEncounterId = identity?.encounterId;
  const identityDifficultyId = identity?.difficultyId;
  const scope = useMemo<PlanScope | undefined>(
    () =>
      identityPlayerGuid !== undefined &&
      identityEncounterId !== undefined &&
      identityDifficultyId !== undefined
        ? {
            playerGuid: identityPlayerGuid,
            encounterId: identityEncounterId,
            difficultyId: identityDifficultyId,
          }
        : undefined,
    [identityPlayerGuid, identityEncounterId, identityDifficultyId],
  );
  const scopeKey = scope
    ? `${scope.playerGuid}|${scope.encounterId}|${scope.difficultyId}`
    : '';

  const loadLatest = async () => {
    try {
      const result = await window.electron.ipcRenderer.getLatestCue();
      setLatest(result);
      setError(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRunSelfTest = async () => {
    setSelfTestPending(true);
    setSelfTest(undefined);
    try {
      const result = await window.electron.ipcRenderer.runCueSelfTest();
      setSelfTest(result);
    } catch (err) {
      setSelfTest({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        cards: [],
      });
    } finally {
      setSelfTestPending(false);
    }
  };

  const loadSettings = async () => {
    try {
      const result = await window.electron.ipcRenderer.getCueSettings();
      setSettings(result.settings);
      setSettingsWarning(result.warning);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadLatest();
    void loadSettings();
  }, []);

  const firstRefreshRef = useRef(true);

  useEffect(() => {
    if (firstRefreshRef.current) {
      firstRefreshRef.current = false;
      return;
    }
    void loadLatest();
  }, [refreshToken]);

  useEffect(() => {
    if (!scope || !scopeKey || loadedPlanScope.current === scopeKey) {
      return;
    }
    loadedPlanScope.current = scopeKey;
    dirtyNsrt.current = false;
    dirtyPriority.current = false;
    setPlanErrors([]);
    setPlanSaved(false);
    window.electron.ipcRenderer
      .getCuePlan(scope)
      .then((plan) => {
        setNsrtText(plan.nsrtText ?? '');
        setPriorityText(plan.priorityText ?? '');
      })
      .catch((err) => {
        setPlanErrors([err instanceof Error ? err.message : String(err)]);
      });
  }, [scope, scopeKey]);

  useEffect(() => {
    if (!identity || loadedProfileGuid.current === identity.playerGuid) {
      return;
    }
    loadedProfileGuid.current = identity.playerGuid;
    setRace('');
    setRaceMessage(undefined);
    window.electron.ipcRenderer
      .getCueProfile(identity.playerGuid)
      .then((profile) => {
        setRace(profile?.race ?? '');
      })
      .catch((err) => {
        setRaceMessage(err instanceof Error ? err.message : String(err));
      });
  }, [identity]);

  const handleSavePlan = async () => {
    if (!scope) {
      return;
    }
    setPlanPending(true);
    setPlanSaved(false);
    setPlanErrors([]);
    try {
      const result = await window.electron.ipcRenderer.saveCuePlan(
        scope,
        nsrtText,
        priorityText,
      );
      if (!result.ok) {
        setPlanErrors(
          result.errors.length ? result.errors : ['Plan was not saved.'],
        );
        return;
      }
      setNsrtText(result.plan?.nsrtText ?? nsrtText);
      setPriorityText(result.plan?.priorityText ?? priorityText);
      dirtyNsrt.current = false;
      dirtyPriority.current = false;
      setPlanSaved(true);
    } catch (err) {
      setPlanErrors([err instanceof Error ? err.message : String(err)]);
    } finally {
      setPlanPending(false);
    }
  };

  const handleRaceChange = async (nextRace: string) => {
    if (!identity) {
      return;
    }
    const previous = race;
    setRace(nextRace);
    setRacePending(true);
    setRaceMessage(undefined);
    try {
      const result = await window.electron.ipcRenderer.saveCueProfile(
        identity.playerGuid,
        nextRace,
        identity.characterName,
      );
      if (!result.ok) {
        setRace(previous);
        setRaceMessage(result.error ?? 'Race was not saved.');
        return;
      }
      setRace(result.profile?.race ?? nextRace);
      setRaceMessage('Saved');
    } catch (err) {
      setRace(previous);
      setRaceMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setRacePending(false);
    }
  };

  const applyPrecedence = async (next: FindingKey[]) => {
    setSettingsError(undefined);
    try {
      const result = await window.electron.ipcRenderer.setCuePrecedence(next);
      if (!result.ok) {
        setSettingsError(result.errors?.join(' ') ?? 'Order was not saved.');
        return;
      }
      if (result.settings) {
        setSettings(result.settings);
      }
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : String(err));
    }
  };

  const applySequence = async (next: DamageSequenceKey[]) => {
    setSettingsError(undefined);
    try {
      const result =
        await window.electron.ipcRenderer.setCueDamageSequence(next);
      if (!result.ok) {
        setSettingsError(result.errors?.join(' ') ?? 'Order was not saved.');
        return;
      }
      if (result.settings) {
        setSettings(result.settings);
      }
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleResetSettings = async () => {
    setSettingsError(undefined);
    try {
      const result = await window.electron.ipcRenderer.resetCueSettings();
      if (!result.ok) {
        setSettingsError(result.errors?.join(' ') ?? 'Reset failed.');
        return;
      }
      setSettings(result.settings);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : String(err));
    }
  };

  const move = <T,>(list: T[], index: number, delta: number): T[] => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= list.length) {
      return list;
    }
    const copy = [...list];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, item);
    return copy;
  };

  const attachedVideo = findAttachedVideo(videoState, latest?.videoName);
  const hasCards = (latest?.cards.length ?? 0) > 0;
  const isUnavailable = latest?.record?.logStatus === 'unavailable';

  const handleJump = (card: CueCardData) => {
    if (!attachedVideo || !latest?.videoName) {
      return;
    }
    setAppState((prev) => ({
      ...prev,
      page: Pages.None,
      category: VideoCategory.Raids,
      selectedVideos: [attachedVideo],
      videoFilterTags: [],
      multiPlayerMode: false,
      playing: false,
      cueJump: {
        requestId: Date.now() + Math.floor(Math.random() * 100000),
        videoName: latest.videoName as string,
        guid: card.guid,
        timestamp: card.timestamp,
      },
    }));
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-background px-6 py-5 text-foreground">
      <div className="mx-auto flex max-w-4xl flex-col gap-4">
        <header className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">Latest pull cues</h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              One cue per own death for the next pull. Log data lands before
              video processing finishes.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRunSelfTest()}
              disabled={selfTestPending}
              className="inline-flex h-7 items-center gap-1 rounded border border-border px-2 text-[11px] font-medium text-foreground-lighter hover:bg-card disabled:opacity-50"
            >
              <Play size={12} />{' '}
              {selfTestPending ? 'Running cue test…' : 'Run cue test'}
            </button>
            <button
              type="button"
              onClick={() => void loadLatest()}
              className="inline-flex h-7 items-center gap-1 rounded border border-border px-2 text-[11px] font-medium text-foreground-lighter hover:bg-card"
            >
              <RefreshCw size={12} /> Refresh
            </button>
          </div>
        </header>

        {selfTest && (
          <section
            aria-label="Cue test result"
            className={`rounded-md border p-4 ${
              selfTest.ok
                ? 'border-emerald-500/50 bg-emerald-500/[0.05]'
                : 'border-red-500/50 bg-red-500/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Cue card self-test</h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  selfTest.ok
                    ? 'bg-emerald-500/10 text-emerald-400'
                    : 'bg-red-500/10 text-red-400'
                }`}
              >
                {selfTest.ok ? 'Passed' : 'Failed'}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {selfTest.message}
            </p>
            {selfTest.cards.length > 0 && (
              <div className="mt-3 flex flex-col gap-2">
                {selfTest.cards.map((card) => (
                  <CueCard
                    key={`self-test-${card.id}`}
                    card={card}
                    videoAttached={false}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {loading && (
          <p className="text-sm text-muted-foreground">Loading latest pull…</p>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="rounded-md border border-red-500/50 bg-red-500/[0.06] p-3 text-sm text-red-400"
          >
            {error}
          </div>
        )}

        {!loading && !error && !latest?.record && (
          <div className="rounded-md border border-border bg-card p-4 text-sm text-muted-foreground">
            No raid pull recorded yet. Finish a raid pull in WCR and its cues
            will appear here as soon as the combat log settles.
          </div>
        )}

        {latest?.record && (
          <section className="rounded-md border border-border bg-card p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">
                  {identity?.encounterName ?? 'Raid encounter'}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {identity?.characterName ||
                    identity?.playerName ||
                    'Character'}
                  {identity?.playerName ? ` (${identity.playerName})` : ''} ·{' '}
                  {identity?.characterName
                    ? identity?.characterName
                    : `${identity?.encounterId} / difficulty ${identity?.difficultyId}`}
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  attachedVideo
                    ? 'bg-emerald-500/10 text-emerald-400'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {attachedVideo
                  ? 'Video attached'
                  : latest.videoName
                    ? 'No local video'
                    : 'Video not attached yet'}
              </span>
            </div>

            {settingsWarning && (
              <p className="mt-2 text-[11px] text-amber-400">
                {settingsWarning}
              </p>
            )}

            <div className="mt-4">
              {isUnavailable && (
                <div className="mb-3 flex items-start gap-2 rounded border border-amber-500/40 bg-amber-500/[0.06] p-2.5 text-xs text-amber-300">
                  <Siren size={14} className="mt-0.5 shrink-0" />
                  <span>
                    Log unavailable. No diagnosis or plan gap is guessed; only
                    observed-time fallbacks are shown.
                  </span>
                </div>
              )}

              {hasCards ? (
                <div className="flex flex-col gap-2">
                  {latest.cards.map((card) => (
                    <CueCard
                      key={card.id}
                      card={card}
                      videoAttached={!!attachedVideo}
                      onJump={handleJump}
                    />
                  ))}
                </div>
              ) : isUnavailable ? (
                <div className="rounded border border-border p-3 text-sm text-amber-300">
                  Log unavailable
                </div>
              ) : (
                <div className="rounded border border-border p-3 text-sm text-muted-foreground">
                  No own death in this pull. Nothing to fix for the next pull.
                </div>
              )}
            </div>
          </section>
        )}

        {latest?.record && scope && (
          <section className="grid gap-4 md:grid-cols-[1.3fr_1fr]">
            <div className="rounded-md border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Encounter plan inputs</h2>
                <span className="text-[11px] text-muted-foreground">
                  Optional · applies to this character and boss
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Log evidence wins over the plan. Reminder times are baselines
                only; phase is ignored.
              </p>

              <label className="mt-3 block text-xs font-medium text-foreground-lighter">
                NSRT reminders
                <textarea
                  aria-label="NSRT reminders"
                  value={nsrtText}
                  onChange={(e) => {
                    setNsrtText(e.target.value);
                    dirtyNsrt.current = true;
                    setPlanSaved(false);
                  }}
                  rows={4}
                  placeholder="time:65;ph:1;tag:YourName;spellid:186265;"
                  className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5 font-mono text-[11px] text-foreground outline-none focus-visible:ring-1 focus-visible:ring-primary"
                />
              </label>

              <label className="mt-3 block text-xs font-medium text-foreground-lighter">
                Priority abilities (one exact ability name or spell ID per line,
                max 2)
                <textarea
                  aria-label="Priority abilities"
                  value={priorityText}
                  onChange={(e) => {
                    setPriorityText(e.target.value);
                    dirtyPriority.current = true;
                    setPlanSaved(false);
                  }}
                  rows={3}
                  placeholder={'Ice Block\n45438'}
                  className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5 font-mono text-[11px] text-foreground outline-none focus-visible:ring-1 focus-visible:ring-primary"
                />
              </label>

              {planErrors.length > 0 && (
                <div
                  role="alert"
                  className="mt-2 rounded border border-red-500/40 bg-red-500/[0.06] p-2 text-[11px] text-red-400"
                >
                  {planErrors.map((message) => (
                    <p key={message}>{message}</p>
                  ))}
                </div>
              )}

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  disabled={planPending}
                  onClick={() => void handleSavePlan()}
                  className="inline-flex h-7 items-center gap-1 rounded bg-primary px-2.5 text-[11px] font-medium text-primary-foreground disabled:opacity-50"
                >
                  <Save size={12} />
                  {planPending ? 'Saving…' : 'Save plan'}
                </button>
                {planSaved && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                    <Check size={12} /> Plan saved
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <div className="rounded-md border border-border bg-card p-4">
                <h2 className="text-sm font-semibold">
                  Character race profile
                </h2>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Combat logs do not record race. Unknown race keeps confident
                  diagnoses disabled.
                </p>
                <label className="mt-2 block text-xs font-medium text-foreground-lighter">
                  Race for{' '}
                  {identity?.characterName ||
                    identity?.playerName ||
                    'this character'}
                  <select
                    aria-label="Character race"
                    value={race}
                    disabled={racePending}
                    onChange={(e) => void handleRaceChange(e.target.value)}
                    className="mt-1 h-7 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                  >
                    <option value="">Select race…</option>
                    {[
                      ...new Set([...RACE_OPTIONS, ...(race ? [race] : [])]),
                    ].map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
                {raceMessage && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {raceMessage}
                  </p>
                )}
              </div>

              <div className="rounded-md border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">Diagnosis order</h2>
                  <button
                    type="button"
                    onClick={() => void handleResetSettings()}
                    className="inline-flex h-6 items-center gap-1 rounded border border-border px-1.5 text-[11px] text-foreground-lighter hover:bg-background"
                  >
                    <RotateCcw size={11} /> Reset defaults
                  </button>
                </div>
                {settingsError && (
                  <p role="alert" className="mt-1 text-[11px] text-red-400">
                    {settingsError}
                  </p>
                )}
                {settings && (
                  <>
                    <p className="mt-2 text-[11px] font-medium text-muted-foreground">
                      Finding precedence
                    </p>
                    <ol className="mt-1 flex flex-col gap-1">
                      {settings.precedence.map((key, index) => (
                        <li
                          key={key}
                          className="flex items-center justify-between gap-2 rounded border border-border bg-background px-2 py-1 text-[11px]"
                        >
                          <span>
                            {index + 1}. {FINDING_LABELS[key]}
                          </span>
                          <span className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Move ${FINDING_LABELS[key]} up`}
                              disabled={index === 0}
                              onClick={() =>
                                void applyPrecedence(
                                  move(settings.precedence, index, -1),
                                )
                              }
                              className="rounded border border-border p-0.5 disabled:opacity-30"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${FINDING_LABELS[key]} down`}
                              disabled={
                                index === settings.precedence.length - 1
                              }
                              onClick={() =>
                                void applyPrecedence(
                                  move(settings.precedence, index, 1),
                                )
                              }
                              className="rounded border border-border p-0.5 disabled:opacity-30"
                            >
                              <ArrowDown size={11} />
                            </button>
                          </span>
                        </li>
                      ))}
                    </ol>

                    <p className="mt-3 text-[11px] font-medium text-muted-foreground">
                      Damage-sequence fallback
                    </p>
                    <ol className="mt-1 flex flex-col gap-1">
                      {settings.damageSequence.map((key, index) => (
                        <li
                          key={key}
                          className="flex items-center justify-between gap-2 rounded border border-border bg-background px-2 py-1 text-[11px]"
                        >
                          <span>
                            {index + 1}. {SEQUENCE_LABELS[key]}
                          </span>
                          <span className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Move ${SEQUENCE_LABELS[key]} up`}
                              disabled={index === 0}
                              onClick={() =>
                                void applySequence(
                                  move(settings.damageSequence, index, -1),
                                )
                              }
                              className="rounded border border-border p-0.5 disabled:opacity-30"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${SEQUENCE_LABELS[key]} down`}
                              disabled={
                                index === settings.damageSequence.length - 1
                              }
                              onClick={() =>
                                void applySequence(
                                  move(settings.damageSequence, index, 1),
                                )
                              }
                              className="rounded border border-border p-0.5 disabled:opacity-30"
                            >
                              <ArrowDown size={11} />
                            </button>
                          </span>
                        </li>
                      ))}
                    </ol>
                  </>
                )}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export default LatestPullPage;
