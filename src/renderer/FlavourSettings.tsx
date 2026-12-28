import { ConfigurationSchema, configSchema } from 'config/configSchema';
import React, { Dispatch, FC, SetStateAction, useEffect, useRef } from 'react';
import { AppState, CombatLoggingStatus, RecStatus } from 'main/types';
import { FolderOpen, X } from 'lucide-react';
import { getLocalePhrase } from 'localisation/translations';
import { setConfigValues } from './useSettings';
import { pathSelect } from './rendererutils';
import Switch from './components/Switch/Switch';
import Label from './components/Label/Label';
import { Input } from './components/Input/Input';
import { Tooltip } from './components/Tooltip/Tooltip';
import TextBanner from './components/TextBanner/TextBanner';
import { Phrase } from 'localisation/phrases';
import { Button } from './components/Button/Button';
import SettingsInfo from './SettingsInfo';

interface IProps {
  recorderStatus: RecStatus;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
  appState: AppState;
  combatLoggingStatus: CombatLoggingStatus;
}

type LogPathKey =
  | 'retailLogPath'
  | 'classicLogPath'
  | 'eraLogPath'
  | 'retailPtrLogPath'
  | 'classicPtrLogPath'
  | 'foreverLogPath';

type RecordFlagKey =
  | 'recordRetail'
  | 'recordClassic'
  | 'recordEra'
  | 'recordRetailPtr'
  | 'recordClassicPtr'
  | 'recordForever';

const ipc = window.electron.ipcRenderer;

export const FlavourHeaderToggles: FC<
  Pick<IProps, 'recorderStatus' | 'config' | 'setConfig' | 'appState'>
> = ({ recorderStatus, config, setConfig, appState }) => {
  const { language } = appState;

  if (
    recorderStatus === RecStatus.Recording ||
    recorderStatus === RecStatus.Overrunning
  ) {
    return null;
  }

  return (
    <div className="settings-card-toggles">
      <div className="settings-card-toggle">
        <Label
          htmlFor="validateLogPaths"
          className="settings-label flex items-center"
        >
          {getLocalePhrase(language, Phrase.ValidateLogPathLabel)}
          <SettingsInfo
            content={getLocalePhrase(
              language,
              configSchema.validateLogPaths.description,
            )}
          />
        </Label>
        <Switch
          id="validateLogPaths"
          name="validateLogPaths"
          checked={Boolean(config.validateLogPaths)}
          onCheckedChange={(checked) =>
            setConfig((prevState) => ({
              ...prevState,
              validateLogPaths: checked,
            }))
          }
        />
      </div>
    </div>
  );
};

const FlavourSettings: FC<IProps> = (props: IProps) => {
  const { recorderStatus, config, setConfig, appState, combatLoggingStatus } =
    props;
  const { language } = appState;

  const initialRender1 = useRef(true);

  useEffect(() => {
    if (initialRender1.current) {
      // Refresh the combat log status on the initial render of this component.
      // There is no mechanism to refresh that live, unlike the advanced combat
      // logging status because I can't be bothered to implement that.
      ipc.refreshCombatLogStatus();

      // Don't change config on the initial render.
      initialRender1.current = false;
      return;
    }

    setConfigValues({
      validateLogPaths: config.validateLogPaths,
      recordRetail: config.recordRetail,
      retailLogPath: config.retailLogPath,
      recordClassic: config.recordClassic,
      classicLogPath: config.classicLogPath,
      recordForever: config.recordForever,
      foreverLogPath: config.foreverLogPath,
      recordRetailPtr: config.recordRetailPtr,
      retailPtrLogPath: config.retailPtrLogPath,
      recordClassicPtr: config.recordClassicPtr,
      classicPtrLogPath: config.classicPtrLogPath,
      recordEra: config.recordEra,
      eraLogPath: config.eraLogPath,
    });

    ipc.reconfigureBase();
  }, [
    config.recordRetail,
    config.recordClassic,
    config.recordClassicPtr,
    config.retailLogPath,
    config.classicLogPath,
    config.classicPtrLogPath,
    config.recordEra,
    config.eraLogPath,
    config.recordRetailPtr,
    config.retailPtrLogPath,
    config.validateLogPaths,
    config.recordForever,
    config.foreverLogPath,
  ]);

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

  const getLastLogAgeDisplay = (
    path: string,
    key: keyof CombatLoggingStatus,
  ) => {
    if (!path) {
      return null;
    }

    let ageDays;

    if (combatLoggingStatus[key].latestLogAgeMs === -1) {
      ageDays = -1;
    } else {
      ageDays = Math.floor(
        (Date.now() - combatLoggingStatus[key].latestLogAgeMs) /
          (1000 * 60 * 60 * 24),
      );
    }

    let ageHumanReadable;
    let ageClassName;

    if (ageDays === -1) {
      ageClassName = 'text-warning opacity-80';
      ageHumanReadable = getLocalePhrase(
        language,
        Phrase.LatestCombatLogFileNotFound,
      );
    } else if (ageDays > 31) {
      ageClassName = 'text-warning opacity-80';
      ageHumanReadable = getLocalePhrase(
        language,
        Phrase.LatestCombatLogFileOverAMonthOld,
      );
    } else if (ageDays > 1) {
      ageClassName = 'text-success opacity-80';

      ageHumanReadable = `${ageDays} ${getLocalePhrase(
        language,
        Phrase.LatestCombatLogFileDaysOld,
      )}`;
    } else if (ageDays === 1) {
      ageClassName = 'text-success opacity-80';

      ageHumanReadable = getLocalePhrase(
        language,
        Phrase.LatestCombatLogFileDayOld,
      );
    } else {
      ageClassName = 'text-success opacity-80';

      ageHumanReadable = getLocalePhrase(
        language,
        Phrase.LatestCombatLogFileLessThanADayOld,
      );
    }

    return (
      <>
        <span>{getLocalePhrase(language, Phrase.LatestCombatLogFileText)}</span>
        <span className={ageClassName}>{ageHumanReadable}</span>
      </>
    );
  };

  const setFlavourLogPath = (
    pathKey: LogPathKey,
    recordKey: RecordFlagKey,
    value: string,
  ) => {
    setConfig(
      (prevState) =>
        ({
          ...prevState,
          [pathKey]: value,
          [recordKey]: value.trim() !== '',
        }) as ConfigurationSchema,
    );
  };

  const pickFlavourLogPath = async (
    pathKey: LogPathKey,
    recordKey: RecordFlagKey,
    currentPath: string,
  ) => {
    if (isComponentDisabled()) {
      return;
    }
    const newPath = await pathSelect(currentPath);
    if (newPath === '') {
      return;
    }
    setFlavourLogPath(pathKey, recordKey, newPath);
  };

  const clearFlavourLogPath = (
    pathKey: LogPathKey,
    recordKey: RecordFlagKey,
  ) => {
    if (isComponentDisabled()) {
      return;
    }
    setFlavourLogPath(pathKey, recordKey, '');
  };

  const renderFlavourSetting = ({
    pathLabel,
    pathDescription,
    pathId,
    pathValue,
    statusKey,
    onPickPath,
    onClearPath,
  }: {
    pathLabel: Phrase;
    pathDescription: string;
    pathId: string;
    pathValue: string;
    statusKey: keyof CombatLoggingStatus;
    onPickPath: () => Promise<void>;
    onClearPath: () => void;
  }) => {
    const hasPath = pathValue.trim() !== '';

    return (
      <div className="settings-frow settings-frow-connected">
        <div className="settings-connected-head">
          <div className="settings-copy">
            <Label
              htmlFor={pathId}
              className="settings-label flex items-center"
            >
              {getLocalePhrase(language, pathLabel)}
              <SettingsInfo content={pathDescription} />
            </Label>
            <div className="settings-flavour-status">
              {hasPath ? (
                getLastLogAgeDisplay(pathValue, statusKey)
              ) : (
                <span className="settings-flavour-inactive">
                  {getLocalePhrase(language, Phrase.NotRecordingLabel)}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="settings-connected-body">
          {hasPath && !combatLoggingStatus[statusKey].advanced && (
            <span className="settings-help settings-field-error">
              {getLocalePhrase(
                language,
                Phrase.AdvancedCombatLoggingDisabledWarning,
              )}
            </span>
          )}
          <div className="settings-ctl settings-ctl-path">
            <div className="settings-path-group">
              <Input
                id={pathId}
                className="settings-input settings-input-readonly"
                value={pathValue}
                placeholder={getLocalePhrase(
                  language,
                  Phrase.LogPathPlaceholder,
                )}
                title={pathValue}
                onClick={() => void onPickPath()}
                readOnly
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
                  disabled={!hasPath}
                  onClick={() => ipc.openSystemExplorer(pathValue)}
                >
                  <FolderOpen size={18} aria-hidden="true" />
                </Button>
              </Tooltip>
              <Tooltip
                content={getLocalePhrase(language, Phrase.RemoveLogPathTooltip)}
                side="top"
              >
                <Button
                  variant="ghost"
                  size="icon"
                  className="settings-icon-btn"
                  aria-label={getLocalePhrase(
                    language,
                    Phrase.RemoveLogPathTooltip,
                  )}
                  disabled={!hasPath || isComponentDisabled()}
                  onClick={onClearPath}
                >
                  <X size={18} aria-hidden="true" />
                </Button>
              </Tooltip>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const getRetailSettings = () => {
    if (isComponentDisabled()) return <></>;
    return renderFlavourSetting({
      pathLabel: Phrase.RetailLogPathLabel,
      pathDescription: getLocalePhrase(
        language,
        configSchema.retailLogPath.description,
      ),
      pathId: 'retailLogPath',
      pathValue: config.retailLogPath,
      statusKey: 'retail',
      onPickPath: () =>
        pickFlavourLogPath(
          'retailLogPath',
          'recordRetail',
          config.retailLogPath,
        ),
      onClearPath: () => clearFlavourLogPath('retailLogPath', 'recordRetail'),
    });
  };

  const getClassicSettings = () => {
    if (isComponentDisabled()) return <></>;
    return renderFlavourSetting({
      pathLabel: Phrase.ClassicLogPathLabel,
      pathDescription: getLocalePhrase(
        language,
        configSchema.classicLogPath.description,
      ),
      pathId: 'classicLogPath',
      pathValue: config.classicLogPath,
      statusKey: 'classic',
      onPickPath: () =>
        pickFlavourLogPath(
          'classicLogPath',
          'recordClassic',
          config.classicLogPath,
        ),
      onClearPath: () => clearFlavourLogPath('classicLogPath', 'recordClassic'),
    });
  };

  const getEraSettings = () => {
    if (isComponentDisabled()) return <></>;
    return renderFlavourSetting({
      pathLabel: Phrase.ClassicEraLogPathLabel,
      pathDescription: getLocalePhrase(
        language,
        configSchema.eraLogPath.description,
      ),
      pathId: 'eraLogPath',
      pathValue: config.eraLogPath,
      statusKey: 'era',
      onPickPath: () =>
        pickFlavourLogPath('eraLogPath', 'recordEra', config.eraLogPath),
      onClearPath: () => clearFlavourLogPath('eraLogPath', 'recordEra'),
    });
  };

  const getRetailPtrSettings = () => {
    if (isComponentDisabled()) return <></>;
    return renderFlavourSetting({
      pathLabel: Phrase.RetailPtrLogPathLabel,
      pathDescription: getLocalePhrase(
        language,
        configSchema.retailPtrLogPath.description,
      ),
      pathId: 'retailPtrLogPath',
      pathValue: config.retailPtrLogPath,
      statusKey: 'retailPtr',
      onPickPath: () =>
        pickFlavourLogPath(
          'retailPtrLogPath',
          'recordRetailPtr',
          config.retailPtrLogPath,
        ),
      onClearPath: () =>
        clearFlavourLogPath('retailPtrLogPath', 'recordRetailPtr'),
    });
  };

  const getClassicPtrSettings = () => {
    if (isComponentDisabled()) return <></>;
    return renderFlavourSetting({
      pathLabel: Phrase.ClassicPtrLogPathLabel,
      pathDescription: getLocalePhrase(
        language,
        configSchema.classicPtrLogPath.description,
      ),
      pathId: 'classicPtrLogPath',
      pathValue: config.classicPtrLogPath,
      statusKey: 'classicPtr',
      onPickPath: () =>
        pickFlavourLogPath(
          'classicPtrLogPath',
          'recordClassicPtr',
          config.classicPtrLogPath,
        ),
      onClearPath: () =>
        clearFlavourLogPath('classicPtrLogPath', 'recordClassicPtr'),
    });
  };

  const getForeverSettings = () => {
    if (isComponentDisabled()) return <></>;
    return renderFlavourSetting({
      pathLabel: Phrase.ForeverLogPathLabel,
      pathDescription: getLocalePhrase(
        language,
        configSchema.foreverLogPath.description,
      ),
      pathId: 'foreverLogPath',
      pathValue: config.foreverLogPath,
      statusKey: 'forever',
      onPickPath: () =>
        pickFlavourLogPath(
          'foreverLogPath',
          'recordForever',
          config.foreverLogPath,
        ),
      onClearPath: () => clearFlavourLogPath('foreverLogPath', 'recordForever'),
    });
  };

  return (
    <div className="settings-form">
      {getDisabledText()}
      {getRetailSettings()}
      {getForeverSettings()}
      {getClassicSettings()}
      {getEraSettings()}
      {getRetailPtrSettings()}
      {getClassicPtrSettings()}
    </div>
  );
};

export default FlavourSettings;
