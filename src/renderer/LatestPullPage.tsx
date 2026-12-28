import { useEffect, useRef, useState } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import type { CueSelfTestResult, LatestPullResponse } from 'main/cues/types';
import CueCard from './CueCard';

interface IProps {
  refreshToken: number;
}

const RACE_OPTIONS = ['Dwarf', 'Dark Iron Dwarf'];

const LatestPullPage = ({ refreshToken }: IProps) => {
  const [latest, setLatest] = useState<LatestPullResponse | undefined>(
    undefined,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>(undefined);
  const [selfTestPending, setSelfTestPending] = useState(false);
  const [selfTest, setSelfTest] = useState<CueSelfTestResult | undefined>(
    undefined,
  );

  const [race, setRace] = useState('');
  const loadedProfileGuid = useRef('');
  const [racePending, setRacePending] = useState(false);
  const [raceMessage, setRaceMessage] = useState<string | undefined>(undefined);

  const identity = latest?.record?.identity;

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

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadLatest();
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

  return (
    <div className="h-full w-full overflow-y-auto bg-background px-6 py-5 text-foreground">
      <div className="mx-auto flex max-w-4xl flex-col gap-4">
        <header className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">Pull cue settings</h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Character race and the cue self-test. Cues appear on the Raids
              page.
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
            No raid pull recorded yet. Finish a raid pull in WCR and its cue
            will appear on the Raids page as soon as the combat log settles.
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
            </div>
            {latest.warning && (
              <p className="mt-2 text-[11px] text-amber-400">
                {latest.warning}
              </p>
            )}
          </section>
        )}

        {latest?.record && identity && (
          <div className="rounded-md border border-border bg-card p-4">
            <h2 className="text-sm font-semibold">Character race profile</h2>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Combat logs do not record race. The race adds racial defensive
              abilities to the death recap when it has one; an unknown race or
              missing cast history is shown as unknown, never as ready.
            </p>
            <label className="mt-2 block max-w-sm text-xs font-medium text-foreground-lighter">
              Race for{' '}
              {identity.characterName ||
                identity.playerName ||
                'this character'}
              <select
                aria-label="Character race"
                value={race}
                disabled={racePending}
                onChange={(e) => void handleRaceChange(e.target.value)}
                className="mt-1 h-7 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
              >
                <option value="">Select race…</option>
                {[...new Set([...RACE_OPTIONS, ...(race ? [race] : [])])].map(
                  (option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ),
                )}
              </select>
            </label>
            {raceMessage && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                {raceMessage}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default LatestPullPage;
