import * as React from 'react';
import { ConfigurationSchema } from 'config/configSchema';
import { AppState } from 'main/types';
import { getLocalePhrase } from 'localisation/translations';
import { setConfigValues } from './useSettings';
import Switch from './components/Switch/Switch';
import Label from './components/Label/Label';
import { Dispatch, SetStateAction, useEffect, useRef } from 'react';
import { Phrase } from 'localisation/phrases';
import SettingsInfo from './SettingsInfo';

const ipc = window.electron.ipcRenderer;

interface IProps {
  appState: AppState;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
}

const WindowsSettings = (props: IProps) => {
  const { appState, config, setConfig } = props;

  const effect1 = useRef(false);
  const effect2 = useRef(false);

  useEffect(() => {
    // Don't fire on the initial render.
    if (!effect1.current) {
      effect1.current = true;
      return;
    }

    setConfigValues({
      startUp: config.startUp,
      startMinimized: config.startMinimized,
      minimizeOnQuit: config.minimizeOnQuit,
      minimizeToTray: config.minimizeToTray,
      hideEmptyCategories: config.hideEmptyCategories,
      hardwareAcceleration: config.hardwareAcceleration,
    });
  }, [
    config.minimizeOnQuit,
    config.minimizeToTray,
    config.startMinimized,
    config.startUp,
    config.hideEmptyCategories,
    config.hardwareAcceleration,
  ]);

  useEffect(() => {
    // Seperate effect here as we need to reconfigure base after changing
    // the validateNtfs option to avoid the user needing to restart.
    if (!effect2.current) {
      effect2.current = true;
      return;
    }

    setConfigValues({ validateNtfs: config.validateNtfs });
    ipc.reconfigureBase();
  }, [config.validateNtfs]);

  const getSwitch = (
    preference: keyof ConfigurationSchema,
    changeFn: (checked: boolean) => void,
  ) => (
    <Switch
      checked={Boolean(config[preference])}
      id={preference}
      name={preference}
      onCheckedChange={changeFn}
    />
  );

  const getSwitchForm = (
    preference: keyof ConfigurationSchema,
    label: Phrase,
    changeFn: (checked: boolean) => void,
    info: Phrase | undefined = undefined,
    help: Phrase | undefined = undefined,
  ) => {
    const labelText = getLocalePhrase(appState.language, label);
    const infoText = info
      ? getLocalePhrase(appState.language, info)
      : undefined;
    const helpText = help
      ? getLocalePhrase(appState.language, help)
      : undefined;

    return (
      <div className="settings-wrow">
        <Label
          htmlFor={preference}
          className="settings-label settings-wlabel flex items-center"
        >
          {labelText}
          {infoText && <SettingsInfo content={infoText} />}
        </Label>
        <div className="settings-wctl">{getSwitch(preference, changeFn)}</div>
        {helpText && <p className="settings-help settings-whelp">{helpText}</p>}
      </div>
    );
  };

  const setRunOnStartup = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        startUp: checked,
      };
    });
  };

  const setStartMinimized = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        startMinimized: checked,
      };
    });
  };

  const setMinimizeOnQuit = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        minimizeOnQuit: checked,
      };
    });
  };

  const setMinimizeToTray = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        minimizeToTray: checked,
      };
    });
  };

  const setHardwareAcceleration = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        hardwareAcceleration: checked,
      };
    });
  };

  const setValidateNtfs = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        validateNtfs: checked,
      };
    });
  };

  return (
    <div className="settings-win-grid">
      {getSwitchForm('startUp', Phrase.RunOnStartupLabel, setRunOnStartup)}
      {getSwitchForm(
        'startMinimized',
        Phrase.StartMinimizedLabel,
        setStartMinimized,
      )}
      {getSwitchForm(
        'minimizeOnQuit',
        Phrase.MinimizeOnQuitLabel,
        setMinimizeOnQuit,
      )}
      {getSwitchForm(
        'minimizeToTray',
        Phrase.MinimizeToTrayLabel,
        setMinimizeToTray,
      )}
      {getSwitchForm(
        'hardwareAcceleration',
        Phrase.HardwareAccelerationLabel,
        setHardwareAcceleration,
        Phrase.HardwareAccelerationDescription,
        Phrase.SettingsHardwareAccelerationHelp,
      )}
      {getSwitchForm(
        'validateNtfs',
        Phrase.ValidateNtfsLabel,
        setValidateNtfs,
        Phrase.ValidateNtfsDescription,
        Phrase.SettingsValidateNtfsHelp,
      )}
    </div>
  );
};

export default WindowsSettings;
