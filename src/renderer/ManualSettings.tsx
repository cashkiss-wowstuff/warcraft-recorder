import { configSchema, ConfigurationSchema } from 'config/configSchema';
import React, { Dispatch, SetStateAction, useEffect, useRef } from 'react';
import { ActivityStatus, AppState } from 'main/types';
import { VideoCategory } from 'types/VideoCategory';
import { getLocalePhrase } from 'localisation/translations';
import { setConfigValues } from './useSettings';
import Switch from './components/Switch/Switch';
import Label from './components/Label/Label';
import { Phrase } from 'localisation/phrases';
import HotKeyInput from './HotKeyInput';
import TextBanner from './components/TextBanner/TextBanner';
import SettingsInfo from './SettingsInfo';

interface IProps {
  activityStatus: ActivityStatus | null;
  appState: AppState;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
}

const ManualSettings = (props: IProps) => {
  const { activityStatus, appState, config, setConfig } = props;
  const initialRender = useRef(true);

  useEffect(() => {
    // Don't fire on the initial render.
    if (initialRender.current) {
      initialRender.current = false;
      return;
    }

    setConfigValues({
      manualRecord: config.manualRecord,
      manualRecordHotKey: config.manualRecordHotKey,
      manualRecordHotKeyModifiers: config.manualRecordHotKeyModifiers,
      manualRecordSoundAlert: config.manualRecordSoundAlert,
    });
  }, [
    config.manualRecord,
    config.manualRecordHotKey,
    config.manualRecordHotKeyModifiers,
    config.manualRecordSoundAlert,
  ]);

  const isComponentDisabled = () => {
    return activityStatus?.category === VideoCategory.Manual;
  };

  const getSwitch = (
    preference: keyof ConfigurationSchema,
    changeFn: (checked: boolean) => void,
  ) => (
    <Switch
      checked={Boolean(config[preference])}
      name={preference}
      onCheckedChange={changeFn}
    />
  );

  const getSwitchForm = (
    preference: keyof ConfigurationSchema,
    label: Phrase,
    changeFn: (checked: boolean) => void,
  ) => {
    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor={preference}
            className="settings-label flex items-center"
          >
            {getLocalePhrase(appState.language, label)}
            <SettingsInfo
              content={getLocalePhrase(
                appState.language,
                configSchema[preference].description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">{getSwitch(preference, changeFn)}</div>
      </div>
    );
  };

  const setRecordManual = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        manualRecord: checked,
      };
    });
  };

  const setSoundAlert = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        manualRecordSoundAlert: checked,
      };
    });
  };

  if (isComponentDisabled()) {
    return (
      <TextBanner>
        {getLocalePhrase(appState.language, Phrase.SettingsDisabledText)}
      </TextBanner>
    );
  }

  return (
    <div className="settings-form">
      {getSwitchForm(
        'manualRecord',
        Phrase.ManualRecordSwitchLabel,
        setRecordManual,
      )}

      {config.manualRecord &&
        getSwitchForm(
          'manualRecordSoundAlert',
          Phrase.ManualRecordSoundAlertLabel,
          setSoundAlert,
        )}

      {config.manualRecord && (
        <>
          <div className="settings-frow">
            <div className="settings-copy">
              <Label
                htmlFor="manualRecordHotKey"
                className="settings-label flex items-center"
              >
                {getLocalePhrase(
                  appState.language,
                  Phrase.ManualRecordHotKeyLabel,
                )}
                <SettingsInfo
                  content={getLocalePhrase(
                    appState.language,
                    Phrase.ManualRecordHotKeyDescription,
                  )}
                />
              </Label>
            </div>
            <div className="settings-ctl settings-ctl-hotkey">
              <HotKeyInput
                appState={appState}
                config={config}
                setConfig={setConfig}
                keyField="manualRecordHotKey"
                modifiersField="manualRecordHotKeyModifiers"
                label={Phrase.ManualRecordHotKeyLabel}
                description={Phrase.ManualRecordHotKeyDescription}
                settingsStyled
              />
            </div>
          </div>
          <div className="settings-frow">
            <div className="settings-copy">
              <Label
                htmlFor="startFromReplayBufferHotKey"
                className="settings-label flex items-center"
              >
                {getLocalePhrase(
                  appState.language,
                  Phrase.StartFromReplayBufferHotKeyLabel,
                )}
                <SettingsInfo
                  content={getLocalePhrase(
                    appState.language,
                    Phrase.StartFromReplayBufferHotKeyDescription,
                  )}
                />
              </Label>
            </div>
            <div className="settings-ctl settings-ctl-hotkey">
              <HotKeyInput
                appState={appState}
                config={config}
                setConfig={setConfig}
                keyField="startFromReplayBufferHotKey"
                modifiersField="startFromReplayBufferHotKeyModifiers"
                label={Phrase.StartFromReplayBufferHotKeyLabel}
                description={Phrase.StartFromReplayBufferHotKeyDescription}
                settingsStyled
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default ManualSettings;
