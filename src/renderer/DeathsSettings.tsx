import { useEffect, useState } from 'react';
import type {
  DeathsSettingsResult,
  DeathsSettingsState,
} from 'main/deaths/types';
import { Button } from './components/Button/Button';
import { Input } from './components/Input/Input';
import Label from './components/Label/Label';

const WCL_API_CLIENTS_URL = 'https://www.warcraftlogs.com/api/clients/';
const ipc = window.electron.ipcRenderer;

type FormMessage = { tone: 'success' | 'error'; text: string };
type BusySection = 'clip' | 'wcl' | 'credentials' | undefined;

function parseWholeSeconds(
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
  if (!message) {
    return null;
  }
  return (
    <div
      className={`text-xs ${
        message.tone === 'error' ? 'text-error' : 'text-success'
      }`}
    >
      {message.text}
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
  const [busy, setBusy] = useState<BusySection>();
  const [clipMessage, setClipMessage] = useState<FormMessage>();
  const [wclMessage, setWclMessage] = useState<FormMessage>();
  const [credentialsMessage, setCredentialsMessage] = useState<FormMessage>();

  const applySettings = (next: DeathsSettingsState) => {
    setSettings(next);
    setClipBefore(String(next.clipBeforeSec));
    setClipAfter(String(next.clipAfterSec));
    setWclUrl(next.wclReportUrl ?? '');
  };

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
      applySettings(result.settings);
    }
    if (result.error || !result.settings) {
      return result.error ?? 'Could not save settings.';
    }
    dispatchChanged();
    onSuccess(result.settings);
    return undefined;
  };

  const saveClipTiming = async () => {
    const before = parseWholeSeconds(clipBefore, 0, 120);
    const after = parseWholeSeconds(clipAfter, 0, 60);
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

  return (
    <div className="flex max-w-4xl flex-col gap-y-8">
      <div className="flex flex-col gap-y-3">
        <h3 className="text-sm font-semibold text-foreground-lighter">
          Death clip timing
        </h3>
        <p className="text-xs leading-5 text-muted-foreground">
          How much video each Clip button includes around a death. Clips are
          clamped to the start and end of the pull recording.
        </p>
        <div className="flex flex-wrap items-end gap-4">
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
              className="h-9 w-36"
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
              className="h-9 w-36"
            />
          </div>
          <Button
            type="button"
            size="sm"
            onClick={saveClipTiming}
            disabled={busy !== undefined}
          >
            Save clip timing
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Before: 0–120 seconds. After: 0–60 seconds. Clip length must be at
          least 1 second.
        </p>
        <Message message={clipMessage} />
      </div>

      <div className="flex flex-col gap-y-3 border-t border-border pt-6">
        <h3 className="text-sm font-semibold text-foreground-lighter">
          Warcraft Logs reports
        </h3>
        <p className="text-xs leading-5 text-muted-foreground">
          Paste any one of your uploaded Warcraft Logs report URLs to connect
          your account. The app remembers the guild or uploader and finds the
          matching report for each pull automatically. Leave blank and save to
          disconnect auto-detection.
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
            spellCheck={false}
            onChange={(e) => setWclUrl(e.target.value)}
            placeholder="https://www.warcraftlogs.com/reports/..."
            className="h-9 min-w-[18rem] flex-1"
          />
          <Button
            type="button"
            size="sm"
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

      <div className="flex flex-col gap-y-3 border-t border-border pt-6">
        <h3 className="text-sm font-semibold text-foreground-lighter">
          Warcraft Logs API client
        </h3>
        <p className="text-xs leading-5 text-muted-foreground">
          A free Warcraft Logs API client lets the panel find reports and link
          each death.{' '}
          <button
            type="button"
            className="text-foreground-lighter underline underline-offset-2 hover:text-popover-foreground"
            onClick={() => ipc.sendMessage('openURL', [WCL_API_CLIENTS_URL])}
          >
            Create a client
          </button>
          {settings?.hasWclCredentials
            ? ' Credentials are saved; enter new values to replace them.'
            : ''}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id="deaths-wcl-client-id"
            type="text"
            value={wclClientId}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => setWclClientId(e.target.value)}
            placeholder="Client ID"
            className="h-9 w-72"
          />
          <Input
            id="deaths-wcl-client-secret"
            type="password"
            value={wclClientSecret}
            autoComplete="new-password"
            onChange={(e) => setWclClientSecret(e.target.value)}
            placeholder="Client secret"
            className="h-9 w-72"
          />
          <Button
            type="button"
            size="sm"
            onClick={saveWclCredentials}
            disabled={busy !== undefined}
          >
            Save credentials
          </Button>
        </div>
        <Message message={credentialsMessage} />
      </div>
    </div>
  );
};

export default DeathsSettings;
