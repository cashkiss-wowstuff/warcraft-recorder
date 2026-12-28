import { configSchema, ConfigurationSchema } from 'config/configSchema';
import React from 'react';
import { getLocalePhrase } from 'localisation/translations';
import { AppState } from 'main/types';
import { setConfigValues, useSettings } from './useSettings';
import Switch from './components/Switch/Switch';
import Label from './components/Label/Label';
import SettingsInfo from './SettingsInfo';
import { Input } from './components/Input/Input';
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from './components/Select/Select';
import { Phrase } from 'localisation/phrases';

const raidDifficultyOptions = [
  { name: 'LFR', phrase: Phrase.LFR },
  { name: 'Normal', phrase: Phrase.Normal },
  { name: 'Heroic', phrase: Phrase.Heroic },
  { name: 'Mythic', phrase: Phrase.Mythic },
];

interface IProps {
  appState: AppState;
}

const PVESettings = (props: IProps) => {
  const { appState } = props;
  const [config, setConfig] = useSettings();
  const initialRender = React.useRef(true);

  React.useEffect(() => {
    // Don't fire on the initial render.
    if (initialRender.current) {
      initialRender.current = false;
      return;
    }

    const toSet: Record<string, boolean | string | number> = {
      recordRaids: config.recordRaids,
      minRaidDifficulty: config.minRaidDifficulty,
      recordDungeons: config.recordDungeons,
      recordChallengeModes: config.recordChallengeModes,
      recordCurrentRaidEncountersOnly: config.recordCurrentRaidEncountersOnly,
      recordCalibrationChamber: config.recordCalibrationChamber,
    };

    // Only set these if they are valid values. We allow -1 set in the
    // frontend to represent temporarily unset values in the Input fields.
    if (config.minEncounterDuration >= 0) {
      toSet.minEncounterDuration = config.minEncounterDuration;
    }

    if (config.raidOverrun >= 0) {
      toSet.raidOverrun = config.raidOverrun;
    }

    if (config.minKeystoneLevel >= 0) {
      toSet.minKeystoneLevel = config.minKeystoneLevel;
    }

    if (config.dungeonOverrun >= 0) {
      toSet.dungeonOverrun = config.dungeonOverrun;
    }

    setConfigValues(toSet);
  }, [
    config.dungeonOverrun,
    config.minEncounterDuration,
    config.minKeystoneLevel,
    config.minRaidDifficulty,
    config.raidOverrun,
    config.recordDungeons,
    config.recordChallengeModes,
    config.recordRaids,
    config.recordCurrentRaidEncountersOnly,
    config.recordCalibrationChamber,
  ]);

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

  const setRecordRaids = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        recordRaids: checked,
      };
    });
  };

  const getRecordRaidSwitch = () => {
    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="recordRaids"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(appState.language, Phrase.RecordRaidsLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                appState.language,
                configSchema.recordRaids.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          {getSwitch('recordRaids', setRecordRaids)}
        </div>
      </div>
    );
  };

  const setRecordCurrentRaidEncountersOnly = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        recordCurrentRaidEncountersOnly: checked,
      };
    });
  };

  const getRecordCurrentEncountersOnlySwitch = () => {
    if (!config.recordRaids) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="recordCurrentRaidEncountersOnly"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(
              appState.language,
              Phrase.RecordCurrentRaidsOnlyLabel,
            )}
            <SettingsInfo
              content={getLocalePhrase(
                appState.language,
                configSchema.recordCurrentRaidEncountersOnly.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          {getSwitch(
            'recordCurrentRaidEncountersOnly',
            setRecordCurrentRaidEncountersOnly,
          )}
        </div>
      </div>
    );
  };

  const setRecordCalibrationChamber = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        recordCalibrationChamber: checked,
      };
    });
  };

  const getRecordCalibrationChamberRow = () => {
    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="recordCalibrationChamber"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(
              appState.language,
              Phrase.RecordCalibrationChamberLabel,
            )}
            <SettingsInfo
              content={getLocalePhrase(
                appState.language,
                configSchema.recordCalibrationChamber.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          {getSwitch('recordCalibrationChamber', setRecordCalibrationChamber)}
        </div>
      </div>
    );
  };

  const setMinEncounterDuration = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    if (!event.target.value) {
      // Allow setting empty as midpoint.
      setConfig((prev) => ({ ...prev, minEncounterDuration: -1 }));
      return;
    }

    const minEncounterDuration = parseInt(event.target.value, 10);

    if (Number.isNaN(minEncounterDuration)) {
      return;
    }

    setConfig((prevState) => {
      return {
        ...prevState,
        minEncounterDuration,
      };
    });
  };

  const getMinEncounterDurationField = () => {
    if (!config.recordRaids) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="minEncounterDuration"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(
              appState.language,
              Phrase.MinimumEncounterDurationLabel,
            )}
            <SettingsInfo
              content={getLocalePhrase(
                appState.language,
                configSchema.minEncounterDuration.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          <Input
            className="settings-input settings-input-num"
            value={
              config.minEncounterDuration >= 0
                ? config.minEncounterDuration
                : ''
            }
            name="minEncounterDuration"
            disabled={!config.recordRaids}
            onChange={setMinEncounterDuration}
            type="numeric"
          />
        </div>
      </div>
    );
  };

  const setMinRaidDifficulty = (value: string) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        minRaidDifficulty: value,
      };
    });
  };

  const getMinRaidDifficultySelect = () => {
    if (!config.recordRaids) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="minRaidDifficulty"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(
              appState.language,
              Phrase.MinimumRaidDifficultyLabel,
            )}
            <SettingsInfo
              content={getLocalePhrase(
                appState.language,
                configSchema.minRaidDifficulty.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl settings-ctl-select">
          <Select
            onValueChange={setMinRaidDifficulty}
            disabled={!config.recordRaids}
            value={config.minRaidDifficulty}
          >
            <SelectTrigger className="settings-select-trigger">
              <SelectValue
                placeholder={getLocalePhrase(
                  appState.language,
                  Phrase.SelectDifficulty,
                )}
              />
            </SelectTrigger>
            <SelectContent>
              {raidDifficultyOptions.map((difficulty) => (
                <SelectItem key={difficulty.name} value={difficulty.name}>
                  {getLocalePhrase(appState.language, difficulty.phrase)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    );
  };

  const setRaidOverrun = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.value) {
      // Allow setting empty as midpoint.
      setConfig((prev) => ({ ...prev, raidOverrun: -1 }));
      return;
    }

    const raidOverrun = parseInt(event.target.value, 10);

    if (Number.isNaN(raidOverrun) || raidOverrun < 0 || raidOverrun > 60) {
      // Don't allow invalid config to go further.
      return;
    }

    setConfig((prevState) => {
      return {
        ...prevState,
        raidOverrun,
      };
    });
  };

  const getRaidOverrunField = () => {
    if (!config.recordRaids) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="raidOverrun"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(appState.language, Phrase.RaidOverrunLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                appState.language,
                configSchema.raidOverrun.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          <Input
            className="settings-input settings-input-num"
            value={config.raidOverrun >= 0 ? config.raidOverrun : ''}
            name="raidOverrun"
            disabled={!config.recordRaids}
            onChange={setRaidOverrun}
            type="numeric"
          />
        </div>
      </div>
    );
  };

  const setDungeonOverrun = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.value) {
      // Allow setting empty as midpoint.
      setConfig((prev) => ({ ...prev, dungeonOverrun: -1 }));
      return;
    }

    const dungeonOverrun = parseInt(event.target.value, 10);

    if (
      Number.isNaN(dungeonOverrun) ||
      dungeonOverrun < 0 ||
      dungeonOverrun > 60
    ) {
      // Don't allow invalid config to go further.
      return;
    }

    setConfig((prevState) => {
      return {
        ...prevState,
        dungeonOverrun,
      };
    });
  };

  const getDungeonOverrunField = () => {
    if (!config.recordDungeons) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="dungeonOverrun"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(appState.language, Phrase.MythicPlusOverrunLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                appState.language,
                configSchema.dungeonOverrun.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          <Input
            className="settings-input settings-input-num"
            value={config.dungeonOverrun >= 0 ? config.dungeonOverrun : ''}
            name="dungeonOverrun"
            disabled={!config.recordDungeons}
            onChange={setDungeonOverrun}
            type="numeric"
          />
        </div>
      </div>
    );
  };

  const setRecordDungeons = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        recordDungeons: checked,
      };
    });
  };

  const setRecordChallengeModes = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        recordChallengeModes: checked,
      };
    });
  };

  const getRecordDungeonSwitch = () => {
    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="recordDungeons"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(appState.language, Phrase.RecordMythicPlusLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                appState.language,
                configSchema.recordDungeons.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          {getSwitch('recordDungeons', setRecordDungeons)}
        </div>
      </div>
    );
  };

  const setMinKeystoneLevel = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.value) {
      // Allow setting empty as midpoint.
      setConfig((prev) => ({ ...prev, minKeystoneLevel: -1 }));
      return;
    }

    const minKeystoneLevel = parseInt(event.target.value, 10);

    if (Number.isNaN(minKeystoneLevel)) {
      return;
    }

    setConfig((prevState) => {
      return {
        ...prevState,
        minKeystoneLevel,
      };
    });
  };

  const getMinKeystoneLevelField = () => {
    if (!config.recordDungeons) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="minKeystoneLevel"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(
              appState.language,
              Phrase.MinimumKeystoneLevelLabel,
            )}
            <SettingsInfo
              content={getLocalePhrase(
                appState.language,
                configSchema.minKeystoneLevel.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          <Input
            className="settings-input settings-input-num"
            value={config.minKeystoneLevel >= 0 ? config.minKeystoneLevel : ''}
            name="minKeystoneLevel"
            disabled={!config.recordDungeons}
            onChange={setMinKeystoneLevel}
            type="numeric"
            min={2}
          />
        </div>
      </div>
    );
  };

  const getChallengeModeField = () => {
    if (!config.recordClassic) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="recordChallengeModes"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(appState.language, Phrase.ChallengeModeLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                appState.language,
                configSchema.recordChallengeModes.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          {getSwitch('recordChallengeModes', setRecordChallengeModes)}
        </div>
      </div>
    );
  };

  return (
    <div className="settings-form">
      {getRecordRaidSwitch()}
      {getRecordCurrentEncountersOnlySwitch()}
      {getMinEncounterDurationField()}
      {getRaidOverrunField()}
      {getMinRaidDifficultySelect()}
      {getRecordCalibrationChamberRow()}
      {getRecordDungeonSwitch()}
      {getChallengeModeField()}
      {getMinKeystoneLevelField()}
      {getDungeonOverrunField()}
    </div>
  );
};

export default PVESettings;
