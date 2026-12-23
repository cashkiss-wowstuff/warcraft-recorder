import * as React from 'react';
import {
  CombatLoggingStatus,
  Pages,
  RecStatus,
  AppState,
  RendererVideo,
  InstantReplayState,
  ActivityStatus,
} from 'main/types';
import { Dispatch, RefObject, SetStateAction } from 'react';
import { ConfigurationSchema } from 'config/configSchema';
import SceneEditor from './SceneEditor';
import SettingsPage from './SettingsPage';
import CategoryPage from './CategoryPage';
import InstantReplay from './InstantReplay';
import LatestPullPage from './LatestPullPage';
import type { CueSurfaceControls } from './cueJump';
import { CUE_CARD_FEATURE_ENABLED } from '../types/featureFlags';

interface IProps {
  recorderStatus: RecStatus;
  replayBufferSeconds: number;
  replayBufferSizeMb: number;
  videoState: RendererVideo[];
  setVideoState: Dispatch<SetStateAction<RendererVideo[]>>;
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
  persistentProgressRef: RefObject<number>;
  playerHeightRef: RefObject<number>;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
  combatLoggingStatus: CombatLoggingStatus;
  previewEnabled: boolean;
  setPreviewEnabled: Dispatch<SetStateAction<boolean>>;
  instantReplayState: InstantReplayState;
  setInstantReplayState: Dispatch<SetStateAction<InstantReplayState>>;
  activityStatus: ActivityStatus | null;
  cueRefreshToken: number;
  cue?: CueSurfaceControls;
}

/**
 * The main window, minus the top and bottom bars.
 */
const Layout = (props: IProps) => {
  const {
    recorderStatus,
    replayBufferSeconds,
    replayBufferSizeMb,
    videoState,
    setVideoState,
    appState,
    setAppState,
    persistentProgressRef,
    playerHeightRef,
    config,
    setConfig,
    combatLoggingStatus,
    previewEnabled,
    setPreviewEnabled,
    instantReplayState,
    setInstantReplayState,
    activityStatus,
    cueRefreshToken,
    cue,
  } = props;
  const { category } = appState;
  const page =
    !CUE_CARD_FEATURE_ENABLED && appState.page === Pages.LatestPull
      ? Pages.None
      : appState.page;

  const renderCategoryPage = () => {
    return (
      <CategoryPage
        key={category}
        category={category}
        videoState={videoState}
        setVideoState={setVideoState}
        appState={appState}
        setAppState={setAppState}
        persistentProgressRef={persistentProgressRef}
        playerHeightRef={playerHeightRef}
        cue={cue}
      />
    );
  };

  const renderSettingsPage = () => {
    return (
      <SettingsPage
        recorderStatus={recorderStatus}
        replayBufferSeconds={replayBufferSeconds}
        replayBufferSizeMb={replayBufferSizeMb}
        config={config}
        setConfig={setConfig}
        appState={appState}
        setAppState={setAppState}
        combatLoggingStatus={combatLoggingStatus}
        videoState={videoState}
        activityStatus={activityStatus}
      />
    );
  };

  const renderSceneEditor = () => {
    return (
      <SceneEditor
        recorderStatus={recorderStatus}
        appState={appState}
        config={config}
        setConfig={setConfig}
        previewEnabled={previewEnabled}
        setPreviewEnabled={setPreviewEnabled}
      />
    );
  };

  const renderLatestPullPage = () => {
    return <LatestPullPage refreshToken={cueRefreshToken} />;
  };

  const renderInstantReplay = () => {
    return (
      <InstantReplay
        instantReplayState={instantReplayState}
        setInstantReplayState={setInstantReplayState}
        appState={appState}
        setAppState={setAppState}
        persistentProgressRef={persistentProgressRef}
        config={config}
      />
    );
  };

  return (
    <>
      {page === Pages.Settings && renderSettingsPage()}
      {page === Pages.SceneEditor && renderSceneEditor()}
      {page === Pages.InstantReplay && renderInstantReplay()}
      {CUE_CARD_FEATURE_ENABLED &&
        page === Pages.LatestPull &&
        renderLatestPullPage()}
      {page === Pages.None && renderCategoryPage()}
    </>
  );
};

export default Layout;
