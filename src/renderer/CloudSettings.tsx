import { configSchema, ConfigurationSchema } from 'config/configSchema';
import {
  AppState,
  Character,
  CharacterFilter,
  RendererVideo,
} from 'main/types';
import {
  Check,
  Cloud,
  Eraser,
  MonitorPlay,
  Pencil,
  PlusIcon,
  RefreshCcw,
  Trash,
  X,
} from 'lucide-react';
import { getLocalePhrase } from 'localisation/translations';
import { setConfigValue, setConfigValues } from './useSettings';
import Switch from './components/Switch/Switch';
import Label from './components/Label/Label';
import { Tooltip } from './components/Tooltip/Tooltip';
import SettingsInfo from './SettingsInfo';
import { Input } from './components/Input/Input';
import Progress from './components/Progress/Progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './components/Select/Select';
import { Phrase } from 'localisation/phrases';
import {
  ChangeEvent,
  Dispatch,
  SetStateAction,
  useEffect,
  useRef,
} from 'react';
import { Button } from './components/Button/Button';
import { classImages, specImages } from './images';
import {
  formatRealmNameForDisplay,
  getSpecClass,
  getWoWClassColor,
} from './rendererutils';
import CharacterFilterDialog from './CharacterFilterDialog';

const ipc = window.electron.ipcRenderer;

const raidDifficultyOptions = [
  { name: 'LFR', phrase: Phrase.LFR },
  { name: 'Normal', phrase: Phrase.Normal },
  { name: 'Heroic', phrase: Phrase.Heroic },
  { name: 'Mythic', phrase: Phrase.Mythic },
];

let debounceTimer: NodeJS.Timeout | undefined;

interface IProps {
  appState: AppState;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
  videoState: RendererVideo[];
}

const CloudSettings = (props: IProps) => {
  const { appState, config, setConfig, videoState } = props;
  const { language } = appState;
  const initialRender1 = useRef(true);
  const initialRender2 = useRef(true);

  useEffect(() => {
    if (initialRender1.current) {
      initialRender1.current = false;
      return;
    }

    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }

    debounceTimer = setTimeout(() => {
      setConfigValues({
        cloudStorage: config.cloudStorage,
        cloudAccountName: config.cloudAccountName,
        cloudAccountPassword: config.cloudAccountPassword,
        cloudGuildName: config.cloudGuildName,
        cloudUpload: config.cloudUpload,
      });

      ipc.reconfigureCloud();

      if (!config.cloudStorage) {
        // If the user has disabled cloud storage, also
        // disable custom image overlays and reconfigure it.
        setConfig((prev) => ({ ...prev, chatOverlayOwnImage: false }));
        setConfigValues({ chatOverlayOwnImage: false });
        ipc.reconfigureOverlay();
      }
    }, 2000); // Want to be long enough that it doesn't trigger mid-typing.
  }, [
    config.cloudStorage,
    config.cloudAccountName,
    config.cloudAccountPassword,
    config.cloudGuildName,
    config.cloudUpload,
    setConfig,
  ]);

  useEffect(() => {
    if (initialRender2.current) {
      initialRender2.current = false;
      return;
    }

    setConfigValues({
      characterUploadFilters: config.characterUploadFilters,
    });
  }, [config.characterUploadFilters]);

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
    fitLabel = false,
  ) => {
    const changeFn = (checked: boolean) => {
      setConfigValue(preference, checked);
      setConfig((prevState) => {
        return {
          ...prevState,
          [preference]: checked,
        };
      });
    };

    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor={preference}
            className={
              fitLabel
                ? 'settings-label flex items-center whitespace-nowrap'
                : 'settings-label flex items-center'
            }
          >
            {getLocalePhrase(language, label)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema[preference].description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">{getSwitch(preference, changeFn)}</div>
      </div>
    );
  };

  const setMinRaidThreshold = (value: string) => {
    setConfigValue('cloudUploadRaidMinDifficulty', value);

    setConfig((prevState) => {
      return {
        ...prevState,
        cloudUploadRaidMinDifficulty: value,
      };
    });
  };

  const getMinRaidDifficultySelect = () => {
    if (!config.cloudUploadRaids) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="cloudUploadRaidMinDifficulty"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.UploadDifficultyThresholdLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudUploadRaidMinDifficulty.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl settings-ctl-select">
          <Select
            onValueChange={setMinRaidThreshold}
            disabled={!config.cloudUploadRaids}
            value={config.cloudUploadRaidMinDifficulty}
          >
            <SelectTrigger className="settings-select-trigger">
              <SelectValue
                placeholder={getLocalePhrase(language, Phrase.SelectDifficulty)}
              />
            </SelectTrigger>
            <SelectContent>
              {raidDifficultyOptions.map((difficulty) => (
                <SelectItem key={difficulty.name} value={difficulty.name}>
                  {getLocalePhrase(language, difficulty.phrase)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    );
  };

  const setMinKeystoneLevel = (event: ChangeEvent<HTMLInputElement>) => {
    if (!event.target.value) {
      // Allow setting empty as midpoint.
      setConfig((prev) => ({ ...prev, cloudUploadDungeonMinLevel: -1 }));
      return;
    }

    const cloudUploadDungeonMinLevel = parseInt(event.target.value, 10);

    if (Number.isNaN(cloudUploadDungeonMinLevel)) {
      // Block invalid config.
      return;
    }

    setConfigValue('cloudUploadDungeonMinLevel', cloudUploadDungeonMinLevel);

    setConfig((prevState) => {
      return {
        ...prevState,
        cloudUploadDungeonMinLevel,
      };
    });
  };

  const getMinKeystoneLevelField = () => {
    if (!config.cloudUploadDungeons) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="cloudUploadDungeonMinLevel"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.UploadLevelThresholdLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudUploadDungeonMinLevel.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          <Input
            className="settings-input settings-input-num"
            value={
              config.cloudUploadDungeonMinLevel >= 0
                ? config.cloudUploadDungeonMinLevel
                : ''
            }
            name="cloudUploadDungeonMinLevel"
            disabled={!config.cloudUploadDungeons}
            onChange={setMinKeystoneLevel}
            type="numeric"
            min={2}
          />
        </div>
      </div>
    );
  };

  const setCloudStorage = (checked: boolean) => {
    setConfig((prevState) => {
      const cloudStorage = checked;

      const newState = {
        ...prevState,
        cloudStorage,
      };

      if (!cloudStorage) {
        // Can't have upload on if cloud storage is off so also set that
        // to false if we're disabling cloud storage.
        newState.cloudUpload = false;
      }

      return newState;
    });
  };

  const setCloudUpload = (checked: boolean) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        cloudUpload: checked,
      };
    });
  };

  const setCloudUploadRetail = (checked: boolean) => {
    setConfigValue('cloudUploadRetail', checked);

    setConfig((prevState) => {
      return {
        ...prevState,
        cloudUploadRetail: checked,
      };
    });
  };

  const setCloudUploadClassic = (checked: boolean) => {
    setConfigValue('cloudUploadClassic', checked);

    setConfig((prevState) => {
      return {
        ...prevState,
        cloudUploadClassic: checked,
      };
    });
  };

  const setCloudUploadForever = (checked: boolean) => {
    setConfigValue('cloudUploadForever', checked);

    setConfig((prevState) => {
      return {
        ...prevState,
        cloudUploadForever: checked,
      };
    });
  };

  const getCloudSwitch = () => {
    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="cloudStorage"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.CloudPlaybackLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudStorage.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          {getSwitch('cloudStorage', setCloudStorage)}
        </div>
      </div>
    );
  };

  const getCloudUploadSwitch = () => {
    if (!config.cloudStorage) {
      return <></>;
    }

    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="cloudUpload"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.CloudUploadLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudUpload.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          {getSwitch('cloudUpload', setCloudUpload)}
        </div>
      </div>
    );
  };

  const getRetailUploadSwitch = () => {
    if (!config.cloudUpload) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="cloudUploadRetail"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.CloudUploadRetailLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudUploadRetail.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          {getSwitch('cloudUploadRetail', setCloudUploadRetail)}
        </div>
      </div>
    );
  };

  const getClassicUploadSwitch = () => {
    if (!config.cloudUpload) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="cloudUploadClassic"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.CloudUploadClassicLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudUploadClassic.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          {getSwitch('cloudUploadClassic', setCloudUploadClassic)}
        </div>
      </div>
    );
  };

  const getForeverUploadSwitch = () => {
    if (!config.cloudUpload) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="cloudUploadForever"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.CloudUploadForeverLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudUploadForever.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          {getSwitch('cloudUploadForever', setCloudUploadForever)}
        </div>
      </div>
    );
  };

  const setCloudUploadRateLimit = (checked: boolean) => {
    setConfigValue('cloudUploadRateLimit', checked);

    setConfig((prevState) => {
      return {
        ...prevState,
        cloudUploadRateLimit: checked,
      };
    });
  };

  const getCloudUploadRateLimitSwitch = () => {
    if (!config.cloudUpload) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="cloudUploadRateLimit"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.UploadRateLimitToggleLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudUploadRateLimit.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl">
          {getSwitch('cloudUploadRateLimit', setCloudUploadRateLimit)}
        </div>
      </div>
    );
  };

  const setCloudAccountName = async (event: ChangeEvent<HTMLInputElement>) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        cloudAccountName: event.target.value.toLowerCase(),
      };
    });
  };

  const getCloudAccountNameField = () => {
    if (!config.cloudStorage) {
      return <></>;
    }

    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="cloudAccountName"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.UserEmailLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudAccountName.description,
              )}
            />
          </Label>
          {config.cloudAccountName === '' && (
            <span className="settings-help settings-field-error">
              {getLocalePhrase(language, Phrase.CannotBeEmpty)}
            </span>
          )}
        </div>
        <div className="settings-ctl">
          <Input
            className="settings-input"
            name="cloudAccountName"
            value={config.cloudAccountName}
            onChange={setCloudAccountName}
            spellCheck={false}
            required
          />
        </div>
      </div>
    );
  };

  const setCloudPassword = async (event: ChangeEvent<HTMLInputElement>) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        cloudAccountPassword: event.target.value,
      };
    });
  };

  const getCloudAccountPasswordField = () => {
    if (!config.cloudStorage) {
      return <></>;
    }

    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="cloudAccountPassword"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.PasswordLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudAccountPassword.description,
              )}
            />
          </Label>
          {config.cloudAccountPassword === '' && (
            <span className="settings-help settings-field-error">
              {getLocalePhrase(language, Phrase.CannotBeEmpty)}
            </span>
          )}
        </div>
        <div className="settings-ctl">
          <Input
            className="settings-input"
            name="cloudAccountPassword"
            value={config.cloudAccountPassword}
            onChange={setCloudPassword}
            spellCheck={false}
            type="password"
            required
          />
        </div>
      </div>
    );
  };

  const setCloudGuild = (value: string) => {
    setConfig((prevState) => {
      return {
        ...prevState,
        cloudGuildName: value,
      };
    });
  };

  const refreshGuildList = () => {
    ipc.refreshCloudGuilds();
  };

  const getCloudGuildField = () => {
    const { available, authenticated } = appState.cloudStatus;

    if (!config.cloudStorage || !authenticated) {
      return <></>;
    }

    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label
            htmlFor="cloudGuildName"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.GuildNameLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudGuildName.description,
              )}
            />
          </Label>
        </div>
        <div className="settings-ctl settings-path-group">
          <Select onValueChange={setCloudGuild} value={config.cloudGuildName}>
            <SelectTrigger className="settings-select-trigger">
              <SelectValue
                placeholder={getLocalePhrase(language, Phrase.SelectGuild)}
              />
            </SelectTrigger>
            <SelectContent>
              {available.map((guild) => (
                <SelectItem key={guild} value={guild}>
                  {guild}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Tooltip
            content={getLocalePhrase(language, Phrase.CloudRefreshGuildTooltip)}
          >
            <Button
              variant="ghost"
              size="icon"
              className="settings-icon-btn"
              onClick={refreshGuildList}
              disabled={!authenticated}
            >
              <RefreshCcw size={16} />
            </Button>
          </Tooltip>
        </div>
      </div>
    );
  };

  const renderPermissionIcon = (enabled: boolean) =>
    enabled ? (
      <Check size={20} className="inline-flex ml-2" color="green" />
    ) : (
      <X size={20} className="inline-flex ml-2" color="red" />
    );

  const getPermissionDetails = (phrase: Phrase, enabled: boolean) => {
    let icon = (
      <MonitorPlay
        size={20}
        className="inline-flex mr-2 text-foreground-lighter"
      />
    );

    if (phrase === Phrase.PermissionWriteLabel) {
      icon = (
        <Pencil
          size={20}
          className="inline-flex mr-2 text-foreground-lighter"
        />
      );
    } else if (phrase === Phrase.PermissionDeleteLabel) {
      icon = (
        <Trash size={20} className="inline-flex mr-2 text-foreground-lighter" />
      );
    }

    return (
      <div>
        {icon}
        <span className="text-xs text-foreground font-semibold whitespace-nowrap">
          {getLocalePhrase(language, phrase)}
          {renderPermissionIcon(enabled)}
        </span>
      </div>
    );
  };

  const getCloudPermissions = () => {
    const { read, write, del } = appState.cloudStatus;

    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label className="settings-label flex items-center">
            {getLocalePhrase(language, Phrase.PermissionLabel)}
            <SettingsInfo
              content={getLocalePhrase(language, Phrase.PermissionDescription)}
            />
          </Label>
        </div>

        <div className="settings-ctl">
          <div className="flex flex-row gap-x-4 items-center">
            <Tooltip
              content={getLocalePhrase(
                language,
                Phrase.PermissionReadDescription,
              )}
            >
              {getPermissionDetails(Phrase.PermissionReadLabel, read)}
            </Tooltip>
            <Tooltip
              content={getLocalePhrase(
                language,
                Phrase.PermissionWriteDescription,
              )}
            >
              {getPermissionDetails(Phrase.PermissionWriteLabel, write)}
            </Tooltip>
            <Tooltip
              content={getLocalePhrase(
                language,
                Phrase.PermissionDeleteDescription,
              )}
            >
              {getPermissionDetails(Phrase.PermissionDeleteLabel, del)}
            </Tooltip>
          </div>
        </div>
      </div>
    );
  };

  const getCloudUsageBar = () => {
    const { usage, limit } = appState.cloudStatus;
    const usageGB = usage / 1024 ** 3;
    const limitGB = limit / 1024 ** 3;
    const perc = Math.round((100 * usage) / limit);

    return (
      <div className="settings-frow">
        <div className="settings-copy">
          <Label className="settings-label flex items-center">
            {getLocalePhrase(language, Phrase.CloudUsageDescription)}
          </Label>
        </div>

        <div className="settings-ctl">
          <div className="settings-cloud-usage">
            <Tooltip
              content={getLocalePhrase(language, Phrase.CloudUsageDescription)}
            >
              <Cloud size={24} className="text-foreground-lighter" />
            </Tooltip>
            <Progress value={perc} className="h-3" />
            <span className="text-[11px] text-foreground font-semibold whitespace-nowrap">
              {Math.round(usageGB)}GB / {Math.round(limitGB)}GB
            </span>
          </div>
        </div>
      </div>
    );
  };

  const getCloudUploadCategorySettings = () => {
    return (
      <>
        {getSwitchForm('cloudUploadRaids', Phrase.UploadRaidsLabel)}
        {config.cloudUploadRaids &&
          getSwitchForm(
            'uploadCurrentRaidEncountersOnly',
            Phrase.UploadCurrentRaidsOnlyLabel,
          )}
        {getMinRaidDifficultySelect()}
        {getSwitchForm('cloudUploadDungeons', Phrase.UploadMythicPlusLabel)}
        {getMinKeystoneLevelField()}
        {getSwitchForm('cloudUpload2v2', Phrase.Upload2v2Label)}
        {getSwitchForm('cloudUpload3v3', Phrase.Upload3v3Label)}
        {getSwitchForm('cloudUpload5v5', Phrase.Upload5v5Label)}
        {getSwitchForm('cloudUploadSkirmish', Phrase.UploadSkirmishLabel)}
        {getSwitchForm('cloudUploadSoloShuffle', Phrase.UploadSoloShuffleLabel)}
        {getSwitchForm(
          'cloudUploadBattlegrounds',
          Phrase.UploadBattlgroundsLabel,
        )}
        {getSwitchForm('manualRecordUpload', Phrase.ManualRecordUploadLabel)}
        {getSwitchForm(
          'cloudUploadCalibrationChamber',
          Phrase.UploadCalibrationChamberLabel,
        )}
        {getSwitchForm('cloudUploadClips', Phrase.UploadClipsLabel)}
      </>
    );
  };

  const setUploadRateLimit = (event: ChangeEvent<HTMLInputElement>) => {
    const cloudUploadRateLimitMbps = parseInt(event.target.value, 10);

    if (Number.isNaN(cloudUploadRateLimitMbps)) {
      // Block invalid config.
      return;
    }

    setConfigValue('cloudUploadRateLimitMbps', cloudUploadRateLimitMbps);

    setConfig((prevState) => {
      return {
        ...prevState,
        cloudUploadRateLimitMbps,
      };
    });
  };

  const getRateLimitField = () => {
    if (!config.cloudUpload || !config.cloudUploadRateLimit) {
      return <></>;
    }

    return (
      <div className="settings-frow settings-frow-cond">
        <div className="settings-copy">
          <Label
            htmlFor="cloudUploadRateLimitMbps"
            className="settings-label flex items-center"
          >
            {getLocalePhrase(language, Phrase.UploadRateLimitValueLabel)}
            <SettingsInfo
              content={getLocalePhrase(
                language,
                configSchema.cloudUploadRateLimitMbps.description,
              )}
            />
          </Label>
          {config.cloudUploadRateLimitMbps < 1 && (
            <span className="settings-help settings-field-error">
              {getLocalePhrase(language, Phrase.OneOrGreater)}
            </span>
          )}
        </div>
        <div className="settings-ctl">
          <Input
            className="settings-input settings-input-num"
            name="cloudUploadRateLimitMbps"
            value={config.cloudUploadRateLimitMbps}
            onChange={setUploadRateLimit}
            spellCheck={false}
            type="numeric"
          />
        </div>
      </div>
    );
  };

  const getPossiblyHiddenFields = () => {
    return (
      <>
        {getCloudAccountNameField()}
        {getCloudAccountPasswordField()}
        {getCloudGuildField()}
      </>
    );
  };

  const renderCharacterFilterRow = (
    filter: CharacterFilter,
    known: Map<string, Character>,
  ) => {
    const character = known.get(`${filter.name}:${filter.realm}`);
    let specIcon = specImages[0];
    let playerClassColor = 'gray';

    if (character) {
      const knownSpec = Object.hasOwnProperty.call(
        specImages,
        character.specID as keyof typeof specImages,
      );

      const playerClass = getSpecClass(character.specID);

      if (knownSpec) {
        specIcon = specImages[character.specID as keyof typeof specImages];
        playerClassColor = getWoWClassColor(playerClass);
      } else {
        specIcon = classImages[getSpecClass(character.specID)];
        playerClassColor = getWoWClassColor(playerClass);
      }
    }

    return (
      <tr
        key={`${filter.name}-${filter.realm}`}
        className="settings-filter-row"
      >
        <td>
          <div className="flex items-center gap-x-1">
            <img
              src={specIcon}
              className="bg-background-higher h-6 w-6 rounded-[15%] border border-black object-cover"
            />
            <span
              className="font-sans font-semibold text-md text-shadow-instance truncate "
              style={{ color: playerClassColor }}
            >
              {filter.name}
            </span>
          </div>
        </td>
        <td>
          <span>{formatRealmNameForDisplay(filter.realm)}</span>
        </td>
        <td>
          <div className="flex items-center justify-center">
            <Button
              variant="ghost"
              size="icon"
              className="settings-icon-btn h-7 w-7"
            >
              <X
                className="text-red-500 opacity-70"
                onClick={() => clearCharacterFilter(index)}
              />
            </Button>
          </div>
        </td>
      </tr>
    );
  };

  const renderCharacterFilterHelpText = () => {
    if (config.characterUploadFilters.length > 0) {
      return (
        <div className="settings-help">
          {getLocalePhrase(language, Phrase.CharacterFilterActive)}
        </div>
      );
    }

    return (
      <div className="settings-help">
        {getLocalePhrase(language, Phrase.CharacterFilterNone)}
      </div>
    );
  };

  const knownPlayers = new Map<string, Character>();

  videoState.forEach((rv) => {
    if (!rv.player) {
      return;
    }

    const { _name, _realm, _specID } = rv.player;

    if (!_name || !_realm || !_specID) {
      return;
    }

    knownPlayers.set(`${_name}:${_realm}`, {
      name: _name,
      realm: _realm,
      specID: _specID,
    });
  });

  const clearCharacterFilters = () => {
    setConfig((prev) => ({ ...prev, characterUploadFilters: [] }));
  };

  const clearCharacterFilter = (index: number) => {
    setConfig((prev) => {
      const newFilters = [...prev.characterUploadFilters];
      newFilters.splice(index, 1);
      return { ...prev, characterUploadFilters: newFilters };
    });
  };

  const getCharacterFilterSettings = () => {
    return (
      <div className="settings-cloud-filters">
        {renderCharacterFilterHelpText()}
        {config.characterUploadFilters.length > 0 && (
          <table className="settings-filter-table">
            <thead>
              <tr>
                <th className="text-left w-[250px]">
                  {getLocalePhrase(language, Phrase.Character)}
                </th>
                <th className="text-left w-[250px]">
                  {getLocalePhrase(language, Phrase.Realm)}
                </th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {config.characterUploadFilters.map((filter) =>
                renderCharacterFilterRow(filter, knownPlayers),
              )}
            </tbody>
          </table>
        )}

        <div className="flex flex-wrap gap-2">
          <CharacterFilterDialog
            appState={appState}
            videoState={videoState}
            config={config}
            setConfig={setConfig}
          >
            <Button variant="outline" className="settings-btn">
              <PlusIcon className="mr-1" />
              {getLocalePhrase(language, Phrase.CharacterAdd)}
            </Button>
          </CharacterFilterDialog>
          <Button
            onClick={clearCharacterFilters}
            variant="outline"
            className="settings-btn"
          >
            <Eraser className="mr-2" size={20} />
            {getLocalePhrase(language, Phrase.Clear)}
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="settings-form">
      {getCloudSwitch()}
      {getPossiblyHiddenFields()}

      {config.cloudStorage && (
        <>
          {getCloudUsageBar()}
          {getCloudPermissions()}

          <div className="settings-group-title">
            {getLocalePhrase(language, Phrase.CloudUploadSettingsLabel)}
          </div>
          {getCloudUploadSwitch()}
          {getRetailUploadSwitch()}
          {getForeverUploadSwitch()}
          {getClassicUploadSwitch()}
          {getCloudUploadRateLimitSwitch()}
          {getRateLimitField()}

          {config.cloudUpload && (
            <>
              <div className="settings-group-title">
                {getLocalePhrase(language, Phrase.CloudFilterSettingsLabel)}
              </div>
              {getCloudUploadCategorySettings()}
              <div className="settings-group-title">
                {getLocalePhrase(
                  language,
                  Phrase.CloudAdvancedFilterSettingsLabel,
                )}
              </div>
              {getCharacterFilterSettings()}
            </>
          )}
        </>
      )}
    </div>
  );
};

export default CloudSettings;
