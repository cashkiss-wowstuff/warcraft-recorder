import * as React from 'react';
import { configSchema } from 'config/configSchema';
import { AppState, RecStatus } from 'main/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import { getLocalePhrase } from 'localisation/translations';
import { setConfigValues, useSettings } from './useSettings';
import { pathSelect } from './rendererutils';
import { Input } from './components/Input/Input';
import Label from './components/Label/Label';
import Switch from './components/Switch/Switch';
import { Tooltip } from './components/Tooltip/Tooltip';
import { Button } from './components/Button/Button';
import TextBanner from './components/TextBanner/TextBanner';
import { Phrase } from 'localisation/phrases';
import SettingsInfo from './SettingsInfo';
import { computeDiskUsage, DiskUsageReadout } from './settingsUsage';

interface IProps {
  recorderStatus: RecStatus;
  appState: AppState;
  onDiskUsageChange?: (usage: DiskUsageReadout) => void;
}

const ipc = window.electron.ipcRenderer;
let debounceTimeout: NodeJS.Timeout | null;

const GeneralSettings: React.FC<IProps> = (props: IProps) => {
  const { recorderStatus, appState, onDiskUsageChange } = props;
  const { language } = appState;
  const [config, setConfig] = useSettings();
  const diskUsage = useMemo(
    () => computeDiskUsage(appState.diskStatus),
    [appState.diskStatus],
  );

  useEffect(() => {
    onDiskUsageChange?.(diskUsage);
  }, [diskUsage, onDiskUsageChange]);

  const initialRender = useRef(true);

  // Local string state so the user can freely edit the field (e.g. clear it
  // to retype), only committed to the config on blur.
  const [innerMaxStorage, setInnerMaxStorage] = useState<string>(
    String(config.maxStorage),
  );

  useEffect(() => {
    if (initialRender.current) {
      // Drop out if initial render, we don't care about settings
      // changes until the user has had a chance to make some.
      initialRender.current = false;
      return;
    }

    setConfigValues({
      storagePath: config.storagePath,
      bufferStoragePath: config.bufferStoragePath,
      separateBufferPath: config.separateBufferPath,
      maxStorage: config.maxStorage,
      storageLimit: config.storageLimit,
    });

    if (debounceTimeout) {
      clearTimeout(debounceTimeout);
    }

    debounceTimeout = setTimeout(() => {
      ipc.reconfigureBase();
    }, 500);
  }, [
    config.separateBufferPath,
    config.storagePath,
    config.bufferStoragePath,
    config.maxStorage,
    config.storageLimit,
  ]);

  const setSeparateBufferPath = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        bufferStoragePath: '',
        separateBufferPath: checked,
      };
    });
  };

  const isComponentDisabled = () => {
    const isRecording = recorderStatus === RecStatus.Recording;
    const isOverrunning = recorderStatus === RecStatus.Overrunning;
    return isRecording || isOverrunning;
  };

  const getDisabledText = () => {
    if (!isComponentDisabled()) {
      return <></>;
    }

    return (
      <TextBanner>
        {getLocalePhrase(language, Phrase.SettingsDisabledText)}
      </TextBanner>
    );
  };

  const setStoragePath = async () => {
    const newPath = await pathSelect(config.storagePath);

    if (newPath === '') {
      return;
    }

    setConfig((prevState) => {
      return {
        ...prevState,
        storagePath: newPath,
      };
    });
  };

  const getStoragePathField = () => {
    if (isComponentDisabled()) {
      return <></>;
    }

    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="storagePath"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.DiskStorageFolderLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.storagePath.description,
              )}
            />
          </Label>
          <p className="settings-help">
            {getLocalePhrase(language, Phrase.SettingsStoragePathHelp)}
          </p>
        </div>
        <div className="settings-ctl settings-ctl-path">
          <div className="settings-path-group">
            <Input
              id="storagePath"
              name="storagePath"
              title={config.storagePath}
              aria-label={getLocalePhrase(
                language,
                Phrase.DiskStorageFolderLabel,
              )}
              value={config.storagePath}
              onClick={setStoragePath}
              required
              disabled={isComponentDisabled()}
              readOnly
              className="settings-input settings-input-readonly"
            />
            <Tooltip
              content={getLocalePhrase(
                language,
                Phrase.OpenFolderButtonTooltip,
              )}
              side="top"
            >
              <Button
                variant="ghost"
                size="icon"
                className="settings-icon-btn"
                aria-label={getLocalePhrase(
                  language,
                  Phrase.OpenFolderButtonTooltip,
                )}
                title={getLocalePhrase(
                  language,
                  Phrase.OpenFolderButtonTooltip,
                )}
                disabled={!config.storagePath}
                onClick={() => ipc.openSystemExplorer(config.storagePath)}
              >
                <FolderOpen size={18} aria-hidden="true" />
              </Button>
            </Tooltip>
          </div>
          {config.storagePath === '' && (
            <span className="settings-field-error">
              {getLocalePhrase(language, Phrase.MustNotBeEmpty)}
            </span>
          )}
        </div>
      </div>
    );
  };

  const setBufferPath = async () => {
    if (isComponentDisabled()) {
      return;
    }

    const newPath = await pathSelect(config.bufferStoragePath);

    if (newPath === '') {
      return;
    }

    setConfig((prevState) => {
      return {
        ...prevState,
        bufferStoragePath: newPath,
      };
    });
  };

  const getBufferSwitch = () => {
    if (isComponentDisabled()) {
      return <></>;
    }

    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="separateBufferPath"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.SeparateBufferFolderLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.separateBufferPath.description,
              )}
            />
          </Label>
          <p className="settings-help">
            {getLocalePhrase(language, Phrase.SettingsSeparateBufferPathHelp)}
          </p>
        </div>
        <div className="settings-ctl">
          <Switch
            checked={Boolean(config.separateBufferPath)}
            id="separateBufferPath"
            name="separateBufferPath"
            onCheckedChange={setSeparateBufferPath}
          />
        </div>
      </div>
    );
  };

  const getBufferPathField = () => {
    if (isComponentDisabled()) {
      return <></>;
    }

    if (!config.separateBufferPath) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="bufferStoragePath"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.BufferFolderLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.bufferStoragePath.description,
              )}
            />
          </Label>
          <p className="settings-help">
            {getLocalePhrase(language, Phrase.SettingsBufferStoragePathHelp)}
          </p>
        </div>
        <div className="settings-ctl settings-ctl-path">
          <div className="settings-path-group">
            <Input
              id="bufferStoragePath"
              name="bufferStoragePath"
              title={config.bufferStoragePath}
              aria-label={getLocalePhrase(language, Phrase.BufferFolderLabel)}
              value={config.bufferStoragePath}
              onClick={setBufferPath}
              required
              disabled={isComponentDisabled()}
              readOnly
              className="settings-input settings-input-readonly"
            />
          </div>
        </div>
      </div>
    );
  };

  const parseMaxStorage = (value: string) => {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = parseInt(trimmed, 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  };

  const setMaxStorage = (event: React.ChangeEvent<HTMLInputElement>) => {
    setInnerMaxStorage(event.target.value);
  };

  const onBlurMaxStorage = () => {
    const maxStorage = parseMaxStorage(innerMaxStorage);

    if (maxStorage === null) {
      // Invalid input, revert to the last committed value.
      setInnerMaxStorage(String(config.maxStorage));
      return;
    }

    setConfig((prevState) => {
      return { ...prevState, maxStorage };
    });
  };

  const onKeyDownMaxStorage = (
    event: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    }
  };

  const getMaxStorageField = () => {
    if (isComponentDisabled() || !config.storageLimit) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="maxDiskStorage"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.MaxDiskStorageLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.maxStorage.description,
              )}
            />
          </Label>
          <p className="settings-help">
            {getLocalePhrase(language, Phrase.SettingsMaxStorageHelp)}
          </p>
        </div>
        <div className="settings-ctl">
          <Input
            id="maxDiskStorage"
            name="maxDiskStorage"
            title={String(innerMaxStorage)}
            value={innerMaxStorage}
            onChange={setMaxStorage}
            onBlur={onBlurMaxStorage}
            onKeyDown={onKeyDownMaxStorage}
            inputMode="numeric"
            required
            disabled={isComponentDisabled()}
            className="settings-input settings-input-num"
          />
        </div>
      </div>
    );
  };

  const setStorageLimit = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        storageLimit: checked,
      };
    });
  };

  const getStorageLimitSwitch = () => {
    if (isComponentDisabled()) {
      return <></>;
    }

    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="storageLimit"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.StorageLimitLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.storageLimit.description,
              )}
            />
          </Label>
          <p className="settings-help">
            {getLocalePhrase(language, Phrase.SettingsStorageLimitHelp)}
          </p>
        </div>
        <div className="settings-ctl">
          <Switch
            checked={Boolean(config.storageLimit)}
            id="storageLimit"
            name="storageLimit"
            onCheckedChange={setStorageLimit}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="settings-form">
      {getDisabledText()}
      {getStoragePathField()}
      {getStorageLimitSwitch()}
      {getMaxStorageField()}
      {getBufferSwitch()}
      {getBufferPathField()}
    </div>
  );
};

export default GeneralSettings;
