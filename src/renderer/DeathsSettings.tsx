import { useEffect, useRef, useState } from 'react';
import { Check, CircleAlert, ExternalLink } from 'lucide-react';
import type {
  DeathClipJobStatus,
  DeathClipLogRow,
  DeathsSettingsResult,
  DeathsSettingsState,
  DiscordDeathUploadFilter,
  DiscordDeathUploadMode,
} from 'main/deaths/types';
import { Button } from './components/Button/Button';
import { Input } from './components/Input/Input';
import Label from './components/Label/Label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './components/Select/Select';
import Switch from './components/Switch/Switch';
import { Tooltip } from './components/Tooltip/Tooltip';
import { requestDeathPanelJump } from './deathPanelJump';

const WCL_API_CLIENTS_URL = 'https://www.warcraftlogs.com/api/clients/';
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

type FormMessage = { tone: 'success' | 'error'; text: string };
type BusySection = 'clip' | 'wcl' | 'credentials' | 'discord' | undefined;

const MAX_AUTO_UPLOADS_PER_PULL = 50;
const MIN_AUTO_UPLOADS_PER_PULL = 1;
const MAX_FILTER_PLAYERS = 100;

function parsePlayerNames(value: string): string[] {
  const seen = new Set<string>();
  const players: string[] = [];
  for (const part of value.split(/[,;\n]+/)) {
    const name = part.trim();
    if (!name || name === '!') {
      continue;
    }
    const key = name.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    players.push(name);
  }
  return players;
}

function parseWholeNumber(
  value: string,
  min: number,
  max: number,
): number | undefined {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return undefined;
  }
  const parsed = Number(trimmed);
  return parsed >= min && parsed <= max ? parsed : undefined;
}

const Message = ({ message }: { message?: FormMessage }) => {
  const isError = message?.tone === 'error';
  return (
    <div
      className="settings-status-slot"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {message && (
        <span
          className={`settings-status ${isError ? 'settings-status-error' : 'settings-status-success'}`}
        >
          {isError ? (
            <CircleAlert size={14} aria-hidden="true" />
          ) : (
            <Check size={14} aria-hidden="true" />
          )}
          <span>{message.text}</span>
        </span>
      )}
    </div>
  );
};

const DeathsSettings = () => {
  const [settings, setSettings] = useState<DeathsSettingsState>();
  const [clipBefore, setClipBefore] = useState('20');
  const [clipAfter, setClipAfter] = useState('4');
  const [wclUrl, setWclUrl] = useState('');
  const [wclClientId, setWclClientId] = useState('');
  const [wclClientSecret, setWclClientSecret] = useState('');
  const [discordWebhook, setDiscordWebhook] = useState('');
  const [busy, setBusy] = useState<BusySection>();
  const [clipMessage, setClipMessage] = useState<FormMessage>();
  const [wclMessage, setWclMessage] = useState<FormMessage>();
  const [credentialsMessage, setCredentialsMessage] = useState<FormMessage>();
  const [discordMessage, setDiscordMessage] = useState<FormMessage>();
  const [discordFilterMessage, setDiscordFilterMessage] =
    useState<FormMessage>();
  const [discordLog, setDiscordLog] = useState<DeathClipLogRow[]>([]);
  const [discordMaxUploads, setDiscordMaxUploads] = useState('3');
  const [discordFilterMode, setDiscordFilterMode] =
    useState<DiscordDeathUploadMode>('everyone');
  const [discordFilterPlayers, setDiscordFilterPlayers] = useState('');
  const [retryingJobId, setRetryingJobId] = useState<string>();
  const filterSaveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const filterRequestIdRef = useRef(0);

  const applySettings = (next: DeathsSettingsState, syncFilter = true) => {
    setSettings(next);
    setClipBefore(String(next.clipBeforeSec));
    setClipAfter(String(next.clipAfterSec));
    setDiscordMaxUploads(String(next.maxAutoUploadsPerPull));
    if (syncFilter) {
      setDiscordFilterMode(next.deathUploadFilter.mode);
      setDiscordFilterPlayers(next.deathUploadFilter.players.join(', '));
    }
    setWclUrl(next.wclReportUrl ?? '');
  };

  useEffect(
    () => () => {
      if (filterSaveTimerRef.current) {
        clearTimeout(filterSaveTimerRef.current);
      }
      filterRequestIdRef.current += 1;
    },
    [],
  );

  const dispatchChanged = () => {
    window.dispatchEvent(new Event('deaths-settings-changed'));
  };

  useEffect(() => {
    let cancelled = false;
    ipc
      .getDeathsSettings()
      .then((loaded) => {
        if (!cancelled) {
          applySettings(loaded);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setClipMessage({
            tone: 'error',
            text: `Could not load deaths settings: ${
              err instanceof Error ? err.message : String(err)
            }`,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

  const handleResult = (
    result: DeathsSettingsResult,
    onSuccess: (saved: DeathsSettingsState) => void,
  ) => {
    if (result.settings) {
      applySettings(result.settings, false);
    }
    if (result.error || !result.settings) {
      return result.error ?? 'Could not save settings.';
    }
    dispatchChanged();
    onSuccess(result.settings);
    return undefined;
  };

  const saveClipTiming = async () => {
    const before = parseWholeNumber(clipBefore, 0, 120);
    const after = parseWholeNumber(clipAfter, 0, 60);
    if (before === undefined || after === undefined) {
      setClipMessage({
        tone: 'error',
        text: 'Use whole seconds: 0–120 before death and 0–60 after death.',
      });
      return;
    }
    if (before + after < 1) {
      setClipMessage({
        tone: 'error',
        text: 'Clip length must be at least 1 second.',
      });
      return;
    }

    setBusy('clip');
    try {
      const result = await ipc.setDeathsClip(before, after);
      const error = handleResult(result, (saved) => {
        setClipMessage({
          tone: 'success',
          text: `Saved: each clip includes ${saved.clipBeforeSec}s before and ${saved.clipAfterSec}s after the death.`,
        });
      });
      if (error) {
        setClipMessage({ tone: 'error', text: error });
      }
    } catch (err) {
      setClipMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(undefined);
    }
  };

  const saveWclReport = async () => {
    setBusy('wcl');
    try {
      const trimmed = wclUrl.trim();
      const result = await ipc.setDeathsWclReport(trimmed);
      const error = handleResult(result, () => {
        setWclMessage({
          tone: 'success',
          text: trimmed
            ? 'Connected. Each pull will find its Warcraft Logs report automatically.'
            : 'Warcraft Logs report removed and auto-detection disconnected.',
        });
      });
      if (error) {
        setWclMessage({ tone: 'error', text: error });
      }
    } catch (err) {
      setWclMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(undefined);
    }
  };

  const saveWclCredentials = async () => {
    if (!wclClientId.trim() || !wclClientSecret.trim()) {
      setCredentialsMessage({
        tone: 'error',
        text: 'Enter both the WCL client ID and client secret.',
      });
      return;
    }
    setBusy('credentials');
    try {
      const result = await ipc.setDeathsWclCredentials(
        wclClientId.trim(),
        wclClientSecret.trim(),
      );
      const error = handleResult(result, () => {
        setWclClientSecret('');
        setCredentialsMessage({
          tone: 'success',
          text: 'Warcraft Logs API credentials saved.',
        });
      });
      if (error) {
        setCredentialsMessage({ tone: 'error', text: error });
      }
    } catch (err) {
      setCredentialsMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(undefined);
    }
  };

  const saveDiscordWebhook = async () => {
    const trimmed = discordWebhook.trim();
    if (!trimmed) {
      setDiscordMessage({
        tone: 'error',
        text: 'Enter a Discord webhook URL, or use Remove to clear the saved one.',
      });
      return;
    }
    setBusy('discord');
    try {
      const result = await ipc.setDiscordWebhook(trimmed);
      const error = handleResult(result, () => {
        setDiscordWebhook('');
        setDiscordMessage({
          tone: 'success',
          text: 'Discord webhook saved.',
        });
      });
      if (error) {
        setDiscordMessage({ tone: 'error', text: error });
      }
    } catch (err) {
      setDiscordMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(undefined);
    }
  };

  const removeDiscordWebhook = async () => {
    setBusy('discord');
    try {
      const result = await ipc.setDiscordWebhook('');
      const error = handleResult(result, () => {
        setDiscordWebhook('');
        setDiscordMessage({
          tone: 'success',
          text: 'Discord webhook removed. Auto-uploading is off.',
        });
      });
      if (error) {
        setDiscordMessage({ tone: 'error', text: error });
      }
    } catch (err) {
      setDiscordMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(undefined);
    }
  };

  const testDiscordWebhook = async () => {
    if (!settings?.hasDiscordWebhook) {
      setDiscordMessage({
        tone: 'error',
        text: 'Save a webhook before sending a test message.',
      });
      return;
    }
    setBusy('discord');
    try {
      const result = await ipc.testDiscordWebhook();
      if (result.ok) {
        setDiscordMessage({
          tone: 'success',
          text: 'Test message sent to Discord.',
        });
      } else {
        setDiscordMessage({
          tone: 'error',
          text: result.message ?? `Test message failed (${result.code}).`,
        });
      }
    } catch (err) {
      setDiscordMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(undefined);
    }
  };

  const setAutoUpload = async (enabled: boolean) => {
    if (enabled && !settings?.hasDiscordWebhook) {
      setDiscordMessage({
        tone: 'error',
        text: 'Save a valid webhook before enabling auto uploads.',
      });
      return;
    }
    setBusy('discord');
    try {
      const result = await ipc.setDiscordAutoUpload(enabled);
      const error = handleResult(result, () => {
        setDiscordMessage({
          tone: 'success',
          text: enabled
            ? 'Automatic raid death clip uploads are on.'
            : 'Automatic raid death clip uploads are off.',
        });
      });
      if (error) {
        setDiscordMessage({ tone: 'error', text: error });
      }
    } catch (err) {
      setDiscordMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(undefined);
    }
  };

  const setDebugLogging = async (enabled: boolean) => {
    setBusy('discord');
    try {
      const result = await ipc.setDiscordDebug(enabled);
      const error = handleResult(result, () => {
        setDiscordMessage({
          tone: 'success',
          text: enabled
            ? 'Discord debug logging enabled.'
            : 'Discord debug logging disabled.',
        });
      });
      if (error) {
        setDiscordMessage({ tone: 'error', text: error });
      }
    } catch (err) {
      setDiscordMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(undefined);
    }
  };

  const saveMaxUploads = async () => {
    const maxDeaths = parseWholeNumber(
      discordMaxUploads,
      MIN_AUTO_UPLOADS_PER_PULL,
      MAX_AUTO_UPLOADS_PER_PULL,
    );
    if (maxDeaths === undefined) {
      setDiscordMessage({
        tone: 'error',
        text: `Use a whole number from ${MIN_AUTO_UPLOADS_PER_PULL} to ${MAX_AUTO_UPLOADS_PER_PULL}.`,
      });
      return;
    }

    setBusy('discord');
    try {
      const result = await ipc.setDiscordMaxUploads(maxDeaths);
      const error = handleResult(result, (saved) => {
        setDiscordMessage({
          tone: 'success',
          text: `Saved: automatic uploads queue up to ${saved.maxAutoUploadsPerPull} deaths per pull.`,
        });
      });
      if (error) {
        setDiscordMessage({ tone: 'error', text: error });
      }
    } catch (err) {
      setDiscordMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(undefined);
    }
  };

  const saveDeathUploadFilter = async (
    mode: DiscordDeathUploadMode,
    playersText: string,
  ) => {
    const requestId = ++filterRequestIdRef.current;
    const players = parsePlayerNames(playersText);
    if (players.length > MAX_FILTER_PLAYERS) {
      setDiscordFilterMessage({
        tone: 'error',
        text: `Use at most ${MAX_FILTER_PLAYERS} player entries.`,
      });
      return;
    }
    const filter: DiscordDeathUploadFilter = { mode, players };

    try {
      const result = await ipc.setDiscordDeathUploadFilter(filter);
      if (requestId !== filterRequestIdRef.current) {
        return;
      }
      if (result.error || !result.settings) {
        setDiscordFilterMessage({
          tone: 'error',
          text: result.error ?? 'Could not save the auto upload audience.',
        });
        return;
      }
      const savedFilter = result.settings.deathUploadFilter;
      setSettings(result.settings);
      setDiscordFilterMode(savedFilter.mode);
      setDiscordFilterPlayers(savedFilter.players.join(', '));
      dispatchChanged();
      const text =
        savedFilter.mode === 'everyone'
          ? "Saved: everyone's deaths will auto upload."
          : savedFilter.mode === 'own'
            ? 'Saved: only your own deaths will auto upload.'
            : savedFilter.players.length === 0
              ? 'Saved: no players listed, so no deaths will auto upload.'
              : `Saved: deaths matching ${savedFilter.players.join(', ')} will auto upload.`;
      setDiscordFilterMessage({ tone: 'success', text });
    } catch (err) {
      if (requestId !== filterRequestIdRef.current) {
        return;
      }
      setDiscordFilterMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const changeDiscordFilterMode = (mode: DiscordDeathUploadMode) => {
    setDiscordFilterMode(mode);
    setDiscordFilterMessage(undefined);
    if (filterSaveTimerRef.current) {
      clearTimeout(filterSaveTimerRef.current);
      filterSaveTimerRef.current = undefined;
    }
    void saveDeathUploadFilter(mode, discordFilterPlayers);
  };

  const changeDiscordFilterPlayers = (value: string) => {
    setDiscordFilterPlayers(value);
    setDiscordFilterMessage(undefined);
    filterRequestIdRef.current += 1;
    if (filterSaveTimerRef.current) {
      clearTimeout(filterSaveTimerRef.current);
    }
    filterSaveTimerRef.current = setTimeout(() => {
      filterSaveTimerRef.current = undefined;
      void saveDeathUploadFilter(discordFilterMode, value);
    }, 500);
  };

  const blurDiscordFilterPlayers = () => {
    if (filterSaveTimerRef.current) {
      clearTimeout(filterSaveTimerRef.current);
      filterSaveTimerRef.current = undefined;
    }
    void saveDeathUploadFilter(discordFilterMode, discordFilterPlayers);
  };

  const retryDiscordJob = async (jobId: string) => {
    setRetryingJobId(jobId);
    try {
      const result = await ipc.retryDiscordJob(jobId);
      if (!result.ok) {
        setDiscordMessage({
          tone: 'error',
          text:
            result.message ?? `Could not retry the upload (${result.code}).`,
        });
      }
    } catch (err) {
      setDiscordMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRetryingJobId(undefined);
    }
  };

  return (
    <div className="settings-deaths-stack">
      <div className="settings-subgrid">
        <div className="settings-subcard">
          <div className="flex flex-col gap-y-2">
            <h3 className="settings-subcard-title">Death clip timing</h3>
            <p className="settings-subdesc">
              Video around each death, clamped to the pull.
            </p>
            <div className="flex flex-wrap items-end gap-3 mt-1">
              <div className="grid gap-1.5">
                <Label htmlFor="deaths-clip-before">Seconds before death</Label>
                <Input
                  id="deaths-clip-before"
                  type="number"
                  min={0}
                  max={120}
                  step={1}
                  value={clipBefore}
                  onChange={(e) => setClipBefore(e.target.value)}
                  className="settings-input settings-input-num w-32"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="deaths-clip-after">Seconds after death</Label>
                <Input
                  id="deaths-clip-after"
                  type="number"
                  min={0}
                  max={60}
                  step={1}
                  value={clipAfter}
                  onChange={(e) => setClipAfter(e.target.value)}
                  className="settings-input settings-input-num w-32"
                />
              </div>
              <Button
                type="button"
                size="sm"
                className="settings-btn"
                onClick={saveClipTiming}
                disabled={busy !== undefined}
              >
                Save clip timing
              </Button>
            </div>
            <p className="settings-subdesc mt-1">
              Before 0–120s, after 0–60s; clips must be at least 1s.
            </p>
            <Message message={clipMessage} />
          </div>
        </div>

        <div className="settings-subcard">
          <div className="flex flex-col gap-y-2">
            <h3 className="settings-subcard-title">Warcraft Logs reports</h3>
            <p className="settings-subdesc">
              Report URL auto-matches pulls. Clear and save to disconnect.
            </p>
            {settings?.wclSourceLabel && (
              <p className="text-xs text-foreground-lighter">
                Auto-detecting from {settings.wclSourceLabel}.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="deaths-wcl-report"
                type="text"
                value={wclUrl}
                title={wclUrl}
                spellCheck={false}
                aria-label="Warcraft Logs report URL"
                onChange={(e) => setWclUrl(e.target.value)}
                placeholder="https://www.warcraftlogs.com/reports/..."
                className="settings-input settings-input-readonly min-w-[18rem] flex-1"
              />
              <Button
                type="button"
                size="sm"
                className="settings-btn"
                onClick={saveWclReport}
                disabled={busy !== undefined}
              >
                Save report
              </Button>
              {settings?.wclReportUrl && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="settings-btn"
                  onClick={() => {
                    if (settings.wclReportUrl) {
                      ipc.sendMessage('openURL', [settings.wclReportUrl]);
                    }
                  }}
                >
                  Open report
                </Button>
              )}
            </div>
            <Message message={wclMessage} />
          </div>
        </div>

        <div className="settings-subcard settings-subcard-wide">
          <div className="flex flex-col gap-y-2">
            <h3 className="settings-subcard-title">Warcraft Logs API client</h3>
            <p className="settings-subdesc">
              API client links deaths to reports.{' '}
              <button
                type="button"
                className="settings-link"
                onClick={() =>
                  ipc.sendMessage('openURL', [WCL_API_CLIENTS_URL])
                }
              >
                Create a client
              </button>
              .
              {settings?.hasWclCredentials
                ? ' Saved; enter new values to replace.'
                : ''}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="deaths-wcl-client-id"
                type="text"
                value={wclClientId}
                spellCheck={false}
                autoComplete="off"
                aria-label="Client ID"
                onChange={(e) => setWclClientId(e.target.value)}
                placeholder="Client ID"
                className="settings-input min-w-[12rem] flex-1"
              />
              <Input
                id="deaths-wcl-client-secret"
                type="password"
                value={wclClientSecret}
                autoComplete="new-password"
                aria-label="Client secret"
                onChange={(e) => setWclClientSecret(e.target.value)}
                placeholder="Client secret"
                className="settings-input min-w-[12rem] flex-1"
              />
              <Button
                type="button"
                size="sm"
                className="settings-btn"
                onClick={saveWclCredentials}
                disabled={busy !== undefined}
              >
                Save credentials
              </Button>
            </div>
            <Message message={credentialsMessage} />
          </div>
        </div>
      </div>

      <div className="settings-discord-grid">
        <div className="settings-subcard">
          <h3 className="settings-subcard-title">Discord death clips</h3>
          <p className="settings-subdesc">
            Encrypted on this PC; never shown again.
            {settings?.hasDiscordWebhook
              ? ' Saved; enter a new URL to replace it.'
              : ''}
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <Input
              id="deaths-discord-webhook"
              type="password"
              value={discordWebhook}
              autoComplete="new-password"
              aria-label="Discord webhook URL"
              onChange={(e) => setDiscordWebhook(e.target.value)}
              placeholder="https://discord.com/api/webhooks/..."
              className="settings-input settings-webhook-input min-w-[18rem] flex-1"
            />
            <div className="settings-webhook-actions flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="settings-btn"
                onClick={saveDiscordWebhook}
                disabled={busy !== undefined}
              >
                {settings?.hasDiscordWebhook
                  ? 'Change webhook'
                  : 'Save webhook'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="settings-btn"
                onClick={testDiscordWebhook}
                disabled={busy !== undefined || !settings?.hasDiscordWebhook}
              >
                Test webhook
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="settings-btn"
                onClick={removeDiscordWebhook}
                disabled={busy !== undefined || !settings?.hasDiscordWebhook}
              >
                Remove
              </Button>
            </div>
          </div>

          <div className="settings-trow mt-3">
            <div className="settings-copy">
              <Label
                htmlFor="deaths-discord-auto-upload"
                className="settings-label"
              >
                Auto-upload raid death clips
              </Label>
              <p className="settings-help">
                Local POVs upload; cloud POVs stay manual. Max{' '}
                {settings?.maxAutoUploadsPerPull ?? 3} per pull.
                {!settings?.hasDiscordWebhook
                  ? ' Save a valid webhook first to enable.'
                  : ''}
              </p>
            </div>
            <div className="settings-wctl">
              <Switch
                id="deaths-discord-auto-upload"
                checked={!!settings?.autoUploadEnabled}
                onCheckedChange={(checked) => void setAutoUpload(checked)}
                disabled={busy !== undefined || !settings?.hasDiscordWebhook}
                aria-label="Auto-upload raid death clips"
              />
            </div>
          </div>

          <div className="settings-inline-row mt-3">
            <div className="grid gap-1.5">
              <Label htmlFor="deaths-discord-max-uploads">
                Auto uploads per pull
              </Label>
              <Input
                id="deaths-discord-max-uploads"
                type="number"
                min={MIN_AUTO_UPLOADS_PER_PULL}
                max={MAX_AUTO_UPLOADS_PER_PULL}
                step={1}
                value={discordMaxUploads}
                onChange={(event) => setDiscordMaxUploads(event.target.value)}
                disabled={busy !== undefined}
                className="settings-input settings-input-num w-28"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="settings-btn"
              onClick={() => void saveMaxUploads()}
              disabled={busy !== undefined}
            >
              Save limit
            </Button>
            <p className="text-xs leading-5 text-muted-foreground">
              {MIN_AUTO_UPLOADS_PER_PULL}–{MAX_AUTO_UPLOADS_PER_PULL}; applies
              to new pulls (default 3).
            </p>
          </div>

          <div className="mt-4 border-t border-border pt-4">
            <div className="flex flex-col gap-y-2">
              <Label
                htmlFor="deaths-discord-filter-mode"
                className="settings-label"
              >
                Deaths to auto upload
              </Label>
              <p className="settings-help">
                Filtered before the per-pull limit, so excluded deaths do not
                use upload slots.
              </p>
            </div>

            <div className="mt-2 grid gap-1.5">
              <div className="flex flex-wrap items-end gap-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="deaths-discord-filter-mode">Audience</Label>
                  <Select
                    value={discordFilterMode}
                    onValueChange={(value) =>
                      changeDiscordFilterMode(value as DiscordDeathUploadMode)
                    }
                    disabled={busy !== undefined}
                  >
                    <SelectTrigger
                      id="deaths-discord-filter-mode"
                      className="settings-select-trigger w-52"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="everyone">
                        Everyone&apos;s deaths
                      </SelectItem>
                      <SelectItem value="own">Only my deaths</SelectItem>
                      <SelectItem value="specific">Specific players</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {discordFilterMode === 'specific' && (
                  <div className="grid min-w-64 flex-1 gap-1.5">
                    <Label htmlFor="deaths-discord-filter-players">
                      Player names
                    </Label>
                    <Input
                      id="deaths-discord-filter-players"
                      value={discordFilterPlayers}
                      onChange={(event) =>
                        changeDiscordFilterPlayers(event.target.value)
                      }
                      onBlur={blurDiscordFilterPlayers}
                      placeholder="me, Thrall, !Jaina"
                      disabled={busy !== undefined}
                      aria-describedby="deaths-discord-filter-help"
                      className="settings-input w-full"
                    />
                  </div>
                )}
              </div>

              <Message message={discordFilterMessage} />

              {discordFilterMode === 'specific' && (
                <p
                  id="deaths-discord-filter-help"
                  className="text-xs leading-5 text-muted-foreground"
                >
                  Comma or line separated. Prefix a name with ! to exclude it.
                  Use me for your own character. Realm suffixes are optional and
                  names are case-insensitive. Up to {MAX_FILTER_PLAYERS}{' '}
                  entries.
                </p>
              )}
            </div>
          </div>

          <div className="settings-inline-row mt-3">
            <div className="flex items-center gap-3">
              <Switch
                id="deaths-discord-debug"
                checked={!!settings?.debugLogging}
                onCheckedChange={(checked) => void setDebugLogging(checked)}
                disabled={busy !== undefined}
                aria-label="Discord debug logging"
              />
              <div className="text-xs text-muted-foreground">
                Extra local log lines for troubleshooting.
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="settings-btn"
              onClick={() => ipc.sendMessage('logPath', ['open'])}
            >
              Open logs folder
            </Button>
          </div>

          <Message message={discordMessage} />
        </div>

        <div className="settings-subcard settings-logcard">
          <div className="settings-logcard-inner">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="settings-subcard-title">Discord upload log</h3>
              <span className="text-[11px] text-muted-foreground">
                Kept 90 days or 1000 rows; unresolved failures stay.
              </span>
            </div>
            <div className="settings-logscroll deaths-scrollbar flex min-h-0 flex-1 flex-col gap-y-2 overflow-y-auto pr-1">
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
                          {row.fightTime} — {row.playerName} — {povLabel(row)}
                        </div>
                        <div className="text-[11px] text-muted-foreground tabular-nums break-words">
                          {STATUS_LABELS[row.status]}
                          {row.completedAt
                            ? ` • Finished ${new Date(
                                row.completedAt,
                              ).toLocaleString()}`
                            : ''}
                          {row.encounterName ? ` • ${row.encounterName}` : ''}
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
                            disabled={
                              retryingJobId === row.id || busy !== undefined
                            }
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
          </div>
        </div>
      </div>
    </div>
  );
};

export default DeathsSettings;
