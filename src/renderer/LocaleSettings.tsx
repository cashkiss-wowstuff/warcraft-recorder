import * as React from 'react';
import { configSchema, ConfigurationSchema } from 'config/configSchema';
import { Dispatch, SetStateAction } from 'react';
import { getLocalePhrase, Language } from 'localisation/translations';
import { AppState } from 'main/types';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './components/Select/Select';
import { setConfigValues } from './useSettings';
import Label from './components/Label/Label';
import Switch from './components/Switch/Switch';
import { Phrase } from 'localisation/phrases';
import SettingsInfo from './SettingsInfo';

interface IProps {
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
}

const WindowsSettings = (props: IProps) => {
  const { config, setConfig, appState, setAppState } = props;
  const initialRender = React.useRef(true);

  React.useEffect(() => {
    // Don't fire on the initial render.
    if (initialRender.current) {
      initialRender.current = false;
      return;
    }

    setConfigValues({
      language: config.language,
    });
  }, [config.language]);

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
  ) => {
    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor={preference}
            className="settings-label flex items-center"
          >
            {getLocalePhrase(appState.language, label)}
          </Label>
          <p className="settings-help">
            {getLocalePhrase(
              appState.language,
              Phrase.SettingsHideEmptyCategoriesHelp,
            )}
          </p>
        </div>
        <div className="settings-ctl">{getSwitch(preference, changeFn)}</div>
      </div>
    );
  };

  const mapLanguageToSelectItem = (lang: string) => {
    return (
      <SelectItem key={lang} value={lang}>
        {lang}
      </SelectItem>
    );
  };

  const setLanguage = (value: Language) => {
    setAppState((prevState) => {
      return {
        ...prevState,
        language: value,
      };
    });

    setConfig((prevState) => {
      return {
        ...prevState,
        language: value,
      };
    });
  };

  const setHideEmptyCategories = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        hideEmptyCategories: checked,
      };
    });
  };

  const getLangaugeSelect = () => {
    return (
      <div className="settings-form">
        <div className="settings-frow">
          <div className="settings-copy">
            <Label
              htmlFor="language"
              className="settings-label flex items-center"
            >
              {getLocalePhrase(appState.language, Phrase.LanguageLabel)}
              <SettingsInfo
                content={getLocalePhrase(
                  appState.language,
                  configSchema.language.description,
                )}
              />
            </Label>
            <p className="settings-help">
              {getLocalePhrase(appState.language, Phrase.SettingsLanguageHelp)}
            </p>
          </div>
          <div className="settings-ctl settings-ctl-select">
            <Select value={String(config.language)} onValueChange={setLanguage}>
              <SelectTrigger
                id="language"
                className="settings-select-trigger w-full"
              >
                <SelectValue
                  placeholder={getLocalePhrase(
                    appState.language,
                    Phrase.SelectLanguage,
                  )}
                />
              </SelectTrigger>
              <SelectContent>
                {Object.values(Language).map(mapLanguageToSelectItem)}
              </SelectContent>
            </Select>
          </div>
        </div>
        {getSwitchForm(
          'hideEmptyCategories',
          Phrase.HideEmptyCategoriesLabel,
          setHideEmptyCategories,
        )}
      </div>
    );
  };

  return <div className="settings-form-wrap">{getLangaugeSelect()}</div>;
};

export default WindowsSettings;
