import { useEffect, useRef, useState } from 'react';
import { Check, CircleAlert } from 'lucide-react';
import type {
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

const WCL_API_CLIENTS_URL = 'https://www.warcraftlogs.com/api/clients/';
const ipc = window.electron.ipcRenderer;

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
  const [discordMaxUploads, setDiscordMaxUploads] = useState('3');
  const [discordFilterMode, setDiscordFilterMode] =
    useState<DiscordDeathUploadMode>('everyone');
  const [discordFilterPlayers, setDiscordFilterPlayers] = useState('');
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

  return (
    <div className="settings-deaths-stack">
      <section className="settings-deaths-group">
        <div className="settings-deaths-group-head">
          <h3 className="settings-deaths-group-title">Death clip timing</h3>
          <p className="settings-deaths-group-desc">
            Video around each death, clamped to the pull.
          </p>
        </div>
        <div className="settings-form settings-deaths-tiles">
          <div className="settings-frow settings-deaths-span2">
            <div className="settings-deaths-connected">
              <div className="settings-field-stack settings-deaths-field-num">
                <Label htmlFor="deaths-clip-before" className="settings-label">
                  Seconds before death
                </Label>
                <Input
                  id="deaths-clip-before"
                  type="number"
                  min={0}
                  max={120}
                  step={1}
                  value={clipBefore}
                  onChange={(e) => setClipBefore(e.target.value)}
                  className="settings-input settings-input-num"
                />
              </div>
              <div className="settings-field-stack settings-deaths-field-num">
                <Label htmlFor="deaths-clip-after" className="settings-label">
                  Seconds after death
                </Label>
                <Input
                  id="deaths-clip-after"
                  type="number"
                  min={0}
                  max={60}
                  step={1}
                  value={clipAfter}
                  onChange={(e) => setClipAfter(e.target.value)}
                  className="settings-input settings-input-num"
                />
              </div>
              <div className="settings-deaths-connected-action">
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
            </div>
          </div>
        </div>
        <p className="settings-help settings-deaths-note">
          Before 0–120s, after 0–60s; clips must be at least 1s.
        </p>
        <Message message={clipMessage} />
      </section>

      <section className="settings-deaths-group">
        <div className="settings-deaths-group-head">
          <h3 className="settings-deaths-group-title">Warcraft Logs reports</h3>
          <p className="settings-deaths-group-desc">
            Report URL auto-matches pulls. Clear and save to disconnect.
          </p>
          {settings?.wclSourceLabel && (
            <p className="settings-help">
              Auto-detecting from {settings.wclSourceLabel}.
            </p>
          )}
        </div>
        <div className="settings-form settings-deaths-tiles">
          <div className="settings-frow settings-deaths-span2">
            <div className="settings-copy">
              <Label htmlFor="deaths-wcl-report" className="settings-label">
                Report URL
              </Label>
            </div>
            <div className="settings-ctl settings-deaths-ctl-column">
              <Input
                id="deaths-wcl-report"
                type="text"
                value={wclUrl}
                title={wclUrl}
                spellCheck={false}
                aria-label="Warcraft Logs report URL"
                onChange={(e) => setWclUrl(e.target.value)}
                placeholder="https://www.warcraftlogs.com/reports/..."
                className="settings-input settings-input-readonly"
              />
              <div className="settings-deaths-ctl-actions">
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
            </div>
          </div>
        </div>
        <Message message={wclMessage} />
      </section>

      <section className="settings-deaths-group">
        <div className="settings-deaths-group-head">
          <h3 className="settings-deaths-group-title">
            Warcraft Logs API client
          </h3>
          <p className="settings-deaths-group-desc">
            API client links deaths to reports.{' '}
            <button
              type="button"
              className="settings-link"
              onClick={() => ipc.sendMessage('openURL', [WCL_API_CLIENTS_URL])}
            >
              Create a client
            </button>
            .
            {settings?.hasWclCredentials
              ? ' Saved; enter new values to replace.'
              : ''}
          </p>
        </div>
        <div className="settings-form settings-deaths-tiles">
          <div className="settings-frow settings-deaths-span2">
            <div className="settings-deaths-connected">
              <div className="settings-field-stack settings-deaths-field-grow">
                <Label
                  htmlFor="deaths-wcl-client-id"
                  className="settings-label"
                >
                  Client ID
                </Label>
                <Input
                  id="deaths-wcl-client-id"
                  type="text"
                  value={wclClientId}
                  spellCheck={false}
                  autoComplete="off"
                  aria-label="Client ID"
                  onChange={(e) => setWclClientId(e.target.value)}
                  placeholder="Client ID"
                  className="settings-input"
                />
              </div>
              <div className="settings-field-stack settings-deaths-field-grow">
                <Label
                  htmlFor="deaths-wcl-client-secret"
                  className="settings-label"
                >
                  Client secret
                </Label>
                <Input
                  id="deaths-wcl-client-secret"
                  type="password"
                  value={wclClientSecret}
                  autoComplete="new-password"
                  aria-label="Client secret"
                  onChange={(e) => setWclClientSecret(e.target.value)}
                  placeholder="Client secret"
                  className="settings-input"
                />
              </div>
              <div className="settings-deaths-connected-action">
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
            </div>
          </div>
        </div>
        <Message message={credentialsMessage} />
      </section>

      <section className="settings-deaths-group">
        <div className="settings-deaths-group-head">
          <h3 className="settings-deaths-group-title">Discord death clips</h3>
          <p className="settings-deaths-group-desc">
            Encrypted on this PC; never shown again.
            {settings?.hasDiscordWebhook
              ? ' Saved; enter a new URL to replace it.'
              : ''}
          </p>
        </div>
        <div className="settings-form settings-deaths-tiles">
          <div className="settings-frow settings-deaths-span2">
            <div className="settings-copy">
              <Label
                htmlFor="deaths-discord-webhook"
                className="settings-label"
              >
                Webhook URL
              </Label>
            </div>
            <div className="settings-ctl settings-deaths-ctl-column">
              <Input
                id="deaths-discord-webhook"
                type="password"
                value={discordWebhook}
                autoComplete="new-password"
                aria-label="Discord webhook URL"
                onChange={(e) => setDiscordWebhook(e.target.value)}
                placeholder="https://discord.com/api/webhooks/..."
                className="settings-input"
              />
              <div className="settings-deaths-ctl-actions">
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
          </div>

          <div className="settings-frow">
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
            <div className="settings-ctl">
              <Switch
                id="deaths-discord-auto-upload"
                checked={!!settings?.autoUploadEnabled}
                onCheckedChange={(checked) => void setAutoUpload(checked)}
                disabled={busy !== undefined || !settings?.hasDiscordWebhook}
                aria-label="Auto-upload raid death clips"
              />
            </div>
          </div>

          <div className="settings-frow">
            <div className="settings-copy">
              <Label
                htmlFor="deaths-discord-max-uploads"
                className="settings-label"
              >
                Auto uploads per pull
              </Label>
              <p className="settings-help">
                {MIN_AUTO_UPLOADS_PER_PULL}–{MAX_AUTO_UPLOADS_PER_PULL}; applies
                to new pulls (default 3).
              </p>
            </div>
            <div className="settings-ctl settings-deaths-inline-ctl">
              <Input
                id="deaths-discord-max-uploads"
                type="number"
                min={MIN_AUTO_UPLOADS_PER_PULL}
                max={MAX_AUTO_UPLOADS_PER_PULL}
                step={1}
                value={discordMaxUploads}
                onChange={(event) => setDiscordMaxUploads(event.target.value)}
                disabled={busy !== undefined}
                className="settings-input settings-input-num"
              />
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
            </div>
          </div>

          <div className="settings-frow">
            <div className="settings-copy">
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
            <div className="settings-deaths-filter">
              <div className="settings-deaths-row">
                <div className="settings-field-stack">
                  <Label
                    htmlFor="deaths-discord-filter-mode"
                    className="settings-label"
                  >
                    Audience
                  </Label>
                  <Select
                    value={discordFilterMode}
                    onValueChange={(value) =>
                      changeDiscordFilterMode(value as DiscordDeathUploadMode)
                    }
                    disabled={busy !== undefined}
                  >
                    <SelectTrigger
                      id="deaths-discord-filter-mode"
                      className="settings-select-trigger"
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
                  <div className="settings-field-stack">
                    <Label
                      htmlFor="deaths-discord-filter-players"
                      className="settings-label"
                    >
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
                <p id="deaths-discord-filter-help" className="settings-help">
                  Comma or line separated. Prefix a name with ! to exclude it.
                  Use me for your own character. Realm suffixes are optional and
                  names are case-insensitive. Up to {MAX_FILTER_PLAYERS}{' '}
                  entries.
                </p>
              )}
            </div>
          </div>

          <div className="settings-frow settings-deaths-debug-tile">
            <div className="settings-copy">
              <Label htmlFor="deaths-discord-debug" className="settings-label">
                Extra local log lines for troubleshooting.
              </Label>
            </div>
            <div className="settings-ctl">
              <Switch
                id="deaths-discord-debug"
                checked={!!settings?.debugLogging}
                onCheckedChange={(checked) => void setDebugLogging(checked)}
                disabled={busy !== undefined}
                aria-label="Discord debug logging"
              />
            </div>
            <div className="settings-deaths-tile-actions">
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
          </div>
        </div>

        <Message message={discordMessage} />
      </section>
    </div>
  );
};

export default DeathsSettings;
