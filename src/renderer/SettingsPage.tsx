import React, { Dispatch, SetStateAction, useState } from 'react';
import {
  CombatLoggingStatus,
  AppState,
  RecStatus,
  RendererVideo,
  ActivityStatus,
} from 'main/types';
import { ConfigurationSchema } from 'config/configSchema';
import { getLocalePhrase } from 'localisation/translations';
import {
  Cloud,
  Crown,
  FileText,
  Gamepad2,
  HardDrive,
  HeartPulse,
  History,
  Keyboard,
  Languages,
  Monitor,
  Settings as SettingsGlyph,
  Shield,
  Swords,
} from 'lucide-react';
import GeneralSettings from './GeneralSettings';
import DeathsSettings from './DeathsSettings';
import DiscordUploadLog from './DiscordUploadLog';
import ReplayBufferSettings from './ReplayBufferSettings';
import FlavourSettings, { FlavourHeaderToggles } from './FlavourSettings';
import PVESettings from './PVESettings';
import PVPSettings from './PVPSettings';
import CloudSettings from './CloudSettings';
import {
  Tabs,
  TabsList,
  TabsContent,
  TabsTrigger,
} from './components/Tabs/Tabs';
import { ScrollArea } from './components/ScrollArea/ScrollArea';
import LocaleSettings from './LocaleSettings';
import WindowsSettings from './WindowsSettings';
import { Phrase } from 'localisation/phrases';
import ManualSettings from './ManualSettings';
import {
  computeDiskUsage,
  computeReplayBufferUsage,
  DiskUsageReadout,
  ReplayBufferUsageReadout,
} from './settingsUsage';

interface IProps {
  recorderStatus: RecStatus;
  replayBufferSeconds: number;
  replayBufferSizeMb: number;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  combatLoggingStatus: CombatLoggingStatus;
  videoState: RendererVideo[];
  activityStatus: ActivityStatus | null;
}

const DIAL_RADIUS = 18;
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS;

const UsageDial = ({
  label,
  value,
  detail,
  perc,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  perc: number;
  icon: React.ReactNode;
}) => {
  const dash = (Math.min(100, Math.max(0, perc)) / 100) * DIAL_CIRCUMFERENCE;

  return (
    <div
      className="settings-gauge"
      role="img"
      aria-label={
        detail ? `${label}: ${value}, ${detail}` : `${label}: ${value}`
      }
    >
      <div className="settings-dial" aria-hidden="true">
        <svg viewBox="0 0 44 44">
          <circle
            className="settings-dial-track"
            cx="22"
            cy="22"
            r={DIAL_RADIUS}
            fill="none"
            strokeWidth="4"
          />
          <circle
            className="settings-dial-arc"
            cx="22"
            cy="22"
            r={DIAL_RADIUS}
            fill="none"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${DIAL_CIRCUMFERENCE}`}
            transform="rotate(-90 22 22)"
            style={{ opacity: dash > 0 ? 1 : 0 }}
          />
        </svg>
        <span className="settings-dial-icon">{icon}</span>
      </div>
      <div className="settings-g-copy">
        <div className="settings-g-label">{label}</div>
        <div className="settings-g-value">{value}</div>
        <div className="settings-g-sub">{detail}</div>
      </div>
    </div>
  );
};

const SettingsPage: React.FC<IProps> = (props: IProps) => {
  const {
    recorderStatus,
    replayBufferSeconds,
    replayBufferSizeMb,
    config,
    setConfig,
    appState,
    setAppState,
    combatLoggingStatus,
    videoState,
    activityStatus,
  } = props;
  const { language } = appState;

  // The dials live in the page header, while the values are computed by the
  // settings sections that own the live data. The sections report changes up
  // through these setters, so no extra IPC listeners are created.
  const [diskUsage, setDiskUsage] = useState<DiskUsageReadout>(() =>
    computeDiskUsage(appState.diskStatus),
  );
  const [replayUsage, setReplayUsage] = useState<ReplayBufferUsageReadout>(() =>
    computeReplayBufferUsage(config, replayBufferSeconds, replayBufferSizeMb),
  );

  const diskDetail = diskUsage.unbounded
    ? ''
    : `${diskUsage.percent}% ${getLocalePhrase(language, Phrase.OfStorageLimit)}`;
  const replayDetail = `${replayUsage.megabytes} MB ${getLocalePhrase(
    language,
    Phrase.BufferedSuffix,
  )}`;

  return (
    <div className="settings-page w-full h-full bg-background-higher pt-[32px] px-4">
      <Tabs defaultValue="application" className="w-full">
        <TabsList>
          <TabsTrigger value="application">
            {getLocalePhrase(
              appState.language,
              Phrase.SettingsPageApplicationHeader,
            )}
          </TabsTrigger>
          <TabsTrigger value="game">
            {getLocalePhrase(appState.language, Phrase.SettingsPageGameHeader)}
          </TabsTrigger>
          <TabsTrigger value="pro">
            {getLocalePhrase(appState.language, Phrase.SettingsPageProHeader)}
          </TabsTrigger>
          <TabsTrigger value="system" className="ml-auto">
            {getLocalePhrase(
              appState.language,
              Phrase.SettingsPageSystemHeader,
            )}
          </TabsTrigger>
        </TabsList>
        <ScrollArea
          withScrollIndicators={false}
          className="h-[calc(100svh-48px)] pb-8"
        >
          <TabsContent value="application">
            <div className="settings-deck">
              <div className="settings-grid">
                <header className="settings-hero">
                  <div className="settings-hero-icon">
                    <SettingsGlyph size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="settings-title">
                      {getLocalePhrase(
                        language,
                        Phrase.ApplicationSettingsHeading,
                      )}
                    </h1>
                    <p className="settings-subtitle">
                      {getLocalePhrase(
                        language,
                        Phrase.ApplicationSettingsDescription,
                      )}
                    </p>
                  </div>
                </header>
                <UsageDial
                  label={getLocalePhrase(language, Phrase.DiskUsageDescription)}
                  value={diskUsage.text}
                  detail={diskDetail}
                  perc={diskUsage.perc}
                  icon={<HardDrive size={12} aria-hidden="true" />}
                />
                <UsageDial
                  label={getLocalePhrase(
                    language,
                    Phrase.ActiveReplayBufferLabel,
                  )}
                  value={replayUsage.text}
                  detail={replayDetail}
                  perc={replayUsage.perc}
                  icon={<History size={12} aria-hidden="true" />}
                />

                <section className="settings-card settings-span-primary">
                  <div className="settings-card-head">
                    <div className="settings-card-title">
                      <SettingsGlyph size={16} aria-hidden="true" />
                      <h2>
                        {getLocalePhrase(language, Phrase.GeneralSettingsLabel)}
                      </h2>
                    </div>
                    <p className="settings-card-desc">
                      {getLocalePhrase(
                        language,
                        Phrase.GeneralSettingsDescription,
                      )}
                    </p>
                  </div>
                  <div className="settings-card-body">
                    <GeneralSettings
                      recorderStatus={recorderStatus}
                      appState={appState}
                      onDiskUsageChange={setDiskUsage}
                    />
                  </div>
                </section>

                <section className="settings-card settings-span-secondary">
                  <div className="settings-card-head">
                    <div className="settings-card-title">
                      <History size={16} aria-hidden="true" />
                      <h2>
                        {getLocalePhrase(
                          language,
                          Phrase.ReplayBufferSettingsLabel,
                        )}
                      </h2>
                    </div>
                    <p className="settings-card-desc">
                      {getLocalePhrase(
                        language,
                        Phrase.ReplayBufferSettingsDescription,
                      )}
                    </p>
                  </div>
                  <div className="settings-card-body">
                    <ReplayBufferSettings
                      recorderStatus={recorderStatus}
                      replayBufferSeconds={replayBufferSeconds}
                      replayBufferSizeMb={replayBufferSizeMb}
                      appState={appState}
                      onReplayUsageChange={setReplayUsage}
                    />
                  </div>
                </section>

                <section className="settings-card settings-span-primary">
                  <div className="settings-card-head">
                    <div className="settings-card-title">
                      <HeartPulse size={16} aria-hidden="true" />
                      <h2>Deaths panel</h2>
                    </div>
                    <p className="settings-card-desc">
                      {getLocalePhrase(language, Phrase.DeathsPanelDescription)}
                    </p>
                  </div>
                  <div className="settings-card-body">
                    <DeathsSettings />
                  </div>
                </section>

                <section className="settings-card settings-span-secondary settings-log-panel">
                  <div className="settings-card-head">
                    <div className="settings-card-title">
                      <FileText size={16} aria-hidden="true" />
                      <h2>Discord upload log</h2>
                    </div>
                    <p className="settings-card-desc">
                      Kept 90 days or 1000 rows; unresolved failures stay.
                    </p>
                  </div>
                  <div className="settings-card-body settings-log-card-body">
                    <DiscordUploadLog />
                  </div>
                </section>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="system">
            <div className="settings-deck settings-system-deck">
              <div className="settings-grid">
                <header className="settings-hero settings-hero-system">
                  <div className="settings-hero-icon">
                    <Monitor size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="settings-title">
                      {getLocalePhrase(language, Phrase.SystemSettingsHeading)}
                    </h1>
                    <p className="settings-subtitle">
                      {getLocalePhrase(
                        language,
                        Phrase.SystemSettingsDescription,
                      )}
                    </p>
                  </div>
                </header>

                <section className="settings-card settings-span-primary">
                  <div className="settings-card-head">
                    <div className="settings-card-title">
                      <Monitor size={16} aria-hidden="true" />
                      <h2>
                        {getLocalePhrase(language, Phrase.WindowsSettingsLabel)}
                      </h2>
                    </div>
                  </div>
                  <div className="settings-card-body settings-system-card-body">
                    <WindowsSettings
                      appState={appState}
                      config={config}
                      setConfig={setConfig}
                    />
                  </div>
                </section>

                <section className="settings-card settings-span-secondary">
                  <div className="settings-card-head">
                    <div className="settings-card-title">
                      <Languages size={16} aria-hidden="true" />
                      <h2>
                        {getLocalePhrase(language, Phrase.LocaleSettingsLabel)}
                      </h2>
                    </div>
                  </div>
                  <div className="settings-card-body settings-system-card-body">
                    <LocaleSettings
                      config={config}
                      setConfig={setConfig}
                      appState={appState}
                      setAppState={setAppState}
                    />
                  </div>
                </section>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="game">
            <div className="settings-deck">
              <div className="settings-grid">
                <header className="settings-hero settings-hero-full">
                  <div className="settings-hero-icon">
                    <Gamepad2 size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="settings-title">
                      {getLocalePhrase(language, Phrase.SettingsPageGameHeader)}
                    </h1>
                  </div>
                </header>

                <section className="settings-card settings-span-primary">
                  <div className="settings-card-head settings-card-head-row">
                    <div className="settings-card-title">
                      <Gamepad2 size={16} aria-hidden="true" />
                      <h2>
                        {getLocalePhrase(language, Phrase.GameSettingsLabel)}
                      </h2>
                    </div>
                    <FlavourHeaderToggles
                      recorderStatus={recorderStatus}
                      config={config}
                      setConfig={setConfig}
                      appState={appState}
                    />
                  </div>
                  <div className="settings-card-body">
                    <FlavourSettings
                      recorderStatus={recorderStatus}
                      config={config}
                      setConfig={setConfig}
                      appState={appState}
                      combatLoggingStatus={combatLoggingStatus}
                    />
                  </div>
                </section>

                <section className="settings-card settings-span-secondary">
                  <div className="settings-card-head">
                    <div className="settings-card-title">
                      <Shield size={16} aria-hidden="true" />
                      <h2>
                        {getLocalePhrase(language, Phrase.PVPSettingsLabel)}
                      </h2>
                    </div>
                  </div>
                  <div className="settings-card-body">
                    <PVPSettings appState={appState} />
                  </div>
                </section>

                <section className="settings-card settings-span-primary">
                  <div className="settings-card-head">
                    <div className="settings-card-title">
                      <Swords size={16} aria-hidden="true" />
                      <h2>
                        {getLocalePhrase(language, Phrase.PVESettingsLabel)}
                      </h2>
                    </div>
                  </div>
                  <div className="settings-card-body">
                    <PVESettings appState={appState} />
                  </div>
                </section>

                <section className="settings-card settings-span-secondary">
                  <div className="settings-card-head">
                    <div className="settings-card-title">
                      <Keyboard size={16} aria-hidden="true" />
                      <h2>
                        {getLocalePhrase(
                          language,
                          Phrase.ManualRecordSettingsLabel,
                        )}
                      </h2>
                    </div>
                  </div>
                  <div className="settings-card-body">
                    <ManualSettings
                      activityStatus={activityStatus}
                      appState={appState}
                      config={config}
                      setConfig={setConfig}
                    />
                  </div>
                </section>
              </div>
            </div>
          </TabsContent>
          <TabsContent value="pro">
            <div className="settings-deck">
              <div className="settings-grid">
                <header className="settings-hero settings-hero-full">
                  <div className="settings-hero-icon">
                    <Crown size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="settings-title">
                      {getLocalePhrase(language, Phrase.SettingsPageProHeader)}
                    </h1>
                  </div>
                </header>

                <section className="settings-card settings-span-primary">
                  <div className="settings-card-head">
                    <div className="settings-card-title">
                      <Cloud size={16} aria-hidden="true" />
                      <h2>
                        {getLocalePhrase(language, Phrase.CloudSettingsLabel)}
                      </h2>
                    </div>
                  </div>
                  <div className="settings-card-body">
                    <CloudSettings
                      appState={appState}
                      config={config}
                      setConfig={setConfig}
                      videoState={videoState}
                    />
                  </div>
                </section>
              </div>
            </div>
          </TabsContent>
        </ScrollArea>
      </Tabs>
    </div>
  );
};

export default SettingsPage;
