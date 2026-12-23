import * as React from 'react';
import { configSchema } from 'config/configSchema';
import { AppState, RecStatus } from 'main/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getLocalePhrase } from 'localisation/translations';
import { setConfigValues, useSettings } from './useSettings';
import { Input } from './components/Input/Input';
import Label from './components/Label/Label';
import Switch from './components/Switch/Switch';
import { Phrase } from 'localisation/phrases';
import HotKeyInput from './HotKeyInput';
import SettingsInfo from './SettingsInfo';
import {
  computeReplayBufferUsage,
  ReplayBufferUsageReadout,
} from './settingsUsage';

interface IProps {
  recorderStatus: RecStatus;
  replayBufferSeconds: number;
  replayBufferSizeMb: number;
  appState: AppState;
  onReplayUsageChange?: (usage: ReplayBufferUsageReadout) => void;
}

const ipc = window.electron.ipcRenderer;
let debounceTimeout: NodeJS.Timeout | null;

const minReplayBufferSecs = configSchema.customReplayBufferLength.minimum;
const maxReplayBufferSecs = configSchema.customReplayBufferLength.maximum;

const ReplayBufferSettings: React.FC<IProps> = (props: IProps) => {
  const {
    recorderStatus,
    replayBufferSeconds,
    replayBufferSizeMb,
    appState,
    onReplayUsageChange,
  } = props;
  const { language } = appState;
  const [config, setConfig] = useSettings();
  const initialRender = useRef(true);
  const replayUsage = useMemo(
    () =>
      computeReplayBufferUsage(config, replayBufferSeconds, replayBufferSizeMb),
    [config, replayBufferSeconds, replayBufferSizeMb],
  );

  useEffect(() => {
    onReplayUsageChange?.(replayUsage);
  }, [replayUsage, onReplayUsageChange]);

  const [innerBufferSecs, setInnerBufferSecs] = useState<string>(
    String(config.customReplayBufferLength),
  );

  useEffect(() => {
    if (initialRender.current) {
      initialRender.current = false;
      return;
    }

    setConfigValues({
      customReplayBuffer: config.customReplayBuffer,
      customReplayBufferLength: config.customReplayBufferLength,
    });

    // The buffer length is applied when OBS is configured.
    if (debounceTimeout) {
      clearTimeout(debounceTimeout);
    }

    debounceTimeout = setTimeout(() => {
      ipc.reconfigureBase();
    }, 500);
  }, [config.customReplayBuffer, config.customReplayBufferLength]);

  const isComponentDisabled = () => {
    const isRecording = recorderStatus === RecStatus.Recording;
    const isOverrunning = recorderStatus === RecStatus.Overrunning;
    return isRecording || isOverrunning;
  };

  const parseBufferSecs = (value: string) => {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = parseInt(trimmed, 10);
    const valid =
      parsed >= minReplayBufferSecs && parsed <= maxReplayBufferSecs;
    return valid ? parsed : null;
  };

  const onBlurBufferSecs = () => {
    const secs = parseBufferSecs(innerBufferSecs);

    if (secs === null) {
      setInnerBufferSecs(String(config.customReplayBufferLength));
      return;
    }

    setInnerBufferSecs(String(secs));

    setConfig((prevState) => {
      return { ...prevState, customReplayBufferLength: secs };
    });
  };

  const onKeyDownBufferSecs = (
    event: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    }
  };

  const getReplayBufferField = () => {
    if (isComponentDisabled() || !config.customReplayBuffer) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="replayBufferSecs"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.ReplayBufferLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.customReplayBufferLength.description,
              )}
            />
          </Label>
          <p className="settings-help">
            {getLocalePhrase(language, Phrase.SettingsReplayBufferSecondsHelp)}
          </p>
        </div>
        <div className="settings-ctl">
          <Input
            id="replayBufferSecs"
            name="replayBufferSecs"
            value={innerBufferSecs}
            title={innerBufferSecs}
            onChange={(e) => setInnerBufferSecs(e.target.value)}
            onBlur={onBlurBufferSecs}
            onKeyDown={onKeyDownBufferSecs}
            inputMode="numeric"
            required
            disabled={isComponentDisabled()}
            className="settings-input settings-input-num"
          />
        </div>
      </div>
    );
  };

  const setCustomReplayBuffer = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        customReplayBuffer: checked,
      };
    });
  };

  const getCustomReplayBufferSwitch = () => {
    if (isComponentDisabled()) {
      return <></>;
    }

    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="customReplayBuffer"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.CustomReplayBufferLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.customReplayBuffer.description,
              )}
            />
          </Label>
          <p className="settings-help">
            {getLocalePhrase(language, Phrase.SettingsCustomReplayBufferHelp)}
          </p>
        </div>
        <div className="settings-ctl">
          <Switch
            checked={Boolean(config.customReplayBuffer)}
            id="customReplayBuffer"
            name="customReplayBuffer"
            onCheckedChange={setCustomReplayBuffer}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="settings-form">
      {getCustomReplayBufferSwitch()}
      {getReplayBufferField()}
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="saveReplayBufferHotKey"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.SaveReplayBufferHotKeyLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                Phrase.SaveReplayBufferHotKeyDescription,
              )}
            />
          </Label>
          <p className="settings-help">
            {getLocalePhrase(
              language,
              Phrase.SettingsSaveReplayBufferHotKeyHelp,
            )}
          </p>
        </div>
        <div className="settings-ctl settings-ctl-hotkey">
          <HotKeyInput
            appState={appState}
            config={config}
            setConfig={setConfig}
            keyField="saveReplayBufferHotKey"
            modifiersField="saveReplayBufferHotKeyModifiers"
            label={Phrase.SaveReplayBufferHotKeyLabel}
            description={Phrase.SaveReplayBufferHotKeyDescription}
            settingsStyled
          />
        </div>
      </div>
    </div>
  );
};

export default ReplayBufferSettings;
