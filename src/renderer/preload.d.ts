import ElectronStore from 'electron-store';
import { Channels } from 'main/preload';
import {
  AudioSourceType,
  KillVideoAudio,
  KillVideoSegment,
  RendererVideo,
  SceneItem,
} from 'main/types';
import { ObsProperty, SceneItemPosition, SourceDimensions } from 'noobs';
import { TChatMessageWithId } from 'types/api';
import type {
  DeathClipLogRow,
  DeathsSettingsResult,
  DeathsSettingsState,
  DiscordClipActionResult,
  DiscordDeathUploadFilter,
  DiscordDeathClipStatus,
  PullAnnotations,
  SpellInfo,
  WclState,
} from 'main/deaths/types';
import type {
  CharacterProfile,
  CueFeedbackResult,
  CueSelfTestResult,
  CueSettings,
  DamageSequenceKey,
  FindingKey,
  LatestPullResponse,
  PlanScope,
  StoredPlan,
} from 'main/cues/types';
import type { DiscordUploadResult } from 'main/discord/types';
import type { CopyFileToClipboardResult } from 'main/fileClipboard';

declare global {
  interface Window {
    electron: {
      store: ElectronStore;
      ipcRenderer: {
        sendMessage(channel: Channels, args: unknown[]): void;
        sendSync(channel: Channels, args: unknown[]): any;
        invoke(channel: Channels, args: unknown[]): Promise<any>;
        on(
          channel: string,
          func: (...args: unknown[]) => void,
        ): (() => void) | undefined;
        once(channel: string, func: (...args: unknown[]) => void): void;
        removeAllListeners(channel: string): void;

        getDisplayInfo(): Promise<{
          canvasWidth: number;
          canvasHeight: number;
          previewWidth: number;
          previewHeight: number;
        }>;

        configurePreview(
          x: number,
          y: number,
          width: number,
          height: number,
        ): void;
        showPreview(): void;
        hidePreview(): void;
        disablePreview(): void;

        getSourcePosition(
          src: SceneItem,
        ): Promise<SceneItemPosition & SourceDimensions>;
        resetSourcePosition(src: SceneItem): void;
        setSourcePosition(
          src: SceneItem,
          target: {
            x: number;
            y: number;
            width: number;
            height: number;
            cropLeft: number;
            cropRight: number;
            cropTop: number;
            cropBottom: number;
          },
        ): void;

        audioSettingsOpen(): Promise<void>;
        audioSettingsClosed(): Promise<void>;
        createAudioSource(id: string, type: AudioSourceType): Promise<string>;
        getAudioSourceProperties(id: string): Promise<ObsProperty[]>;
        deleteAudioSource(id: string): void;
        setAudioSourceDevice(id: string, device: string): void;
        setAudioSourceWindow(id: string, window: string): void;
        setAudioSourceTracks(id: string, tracks: number): void;
        setAudioSourceVolume(id: string, volume: number): void;
        setForceMono(enabled: boolean): void;
        setAudioSuppression(enabled: boolean): void;

        reconfigureBase(): void;
        reconfigureVideo(): void;
        reconfigureAudio(): void;
        reconfigureOverlay(): void;
        reconfigureCloud(): void;

        getSensibleEncoderDefault(): Promise<string>;
        refreshCloudGuilds(): void;
        getOrCreateChatCorrelator(video: RendererVideo): Promise<string>;
        getChatMessages(correlator: string): Promise<TChatMessageWithId[]>;
        postChatMessage(correlator: string, message: string): void;
        deleteChatMessage(id: number): void;
        toggleManualRecording(): void;
        saveReplayBuffer(): void;
        startManualFromReplayBuffer(): void;
        forceStopRecording(): void;

        createKillVideo(
          width: number,
          height: number,
          fps: number,
          sources: KillVideoSegment[],
          audio: KillVideoAudio,
        ): void;

        getAudioPeaks(videoPath: string): Promise<number[] | null>;

        getPathForFile(file: File): string;

        clipVideo(video: RendererVideo, offset: number, duration: number): void;
        getDeaths(video: RendererVideo): Promise<PullAnnotations>;
        getSpellInfo(ids: number[]): Promise<Record<string, SpellInfo>>;
        getWcl(video: RendererVideo): Promise<WclState>;
        getDeathsSettings(): Promise<DeathsSettingsState>;
        setDeathsClip(
          clipBeforeSec: number,
          clipAfterSec: number,
        ): Promise<DeathsSettingsResult>;
        setDeathsWclReport(url: string): Promise<DeathsSettingsResult>;
        setDeathsWclCredentials(
          clientId: string,
          clientSecret: string,
        ): Promise<DeathsSettingsResult>;
        setDiscordWebhook(url: string): Promise<DeathsSettingsResult>;
        testDiscordWebhook(): Promise<DiscordUploadResult>;
        setDiscordAutoUpload(enabled: boolean): Promise<DeathsSettingsResult>;
        setDiscordDebug(enabled: boolean): Promise<DeathsSettingsResult>;
        setDiscordMaxUploads(maxDeaths: number): Promise<DeathsSettingsResult>;
        setDiscordDeathUploadFilter(
          filter: DiscordDeathUploadFilter,
        ): Promise<DeathsSettingsResult>;
        getDiscordClipLog(): Promise<DeathClipLogRow[]>;
        getDiscordDeathClipStatuses(
          video: RendererVideo,
        ): Promise<DiscordDeathClipStatus[]>;
        retryDiscordJob(jobId: string): Promise<DiscordClipActionResult>;
        uploadClipToDiscord(video: RendererVideo): Promise<DiscordUploadResult>;
        clipAndUploadToDiscord(
          video: RendererVideo,
          offset: number,
          duration: number,
        ): Promise<DiscordUploadResult>;
        getLatestCue(): Promise<LatestPullResponse>;
        runCueSelfTest(): Promise<CueSelfTestResult>;
        submitCueFeedback(
          pullKey: string,
          cardId: string,
        ): Promise<CueFeedbackResult>;
        getCuePlan(scope: PlanScope): Promise<StoredPlan>;
        saveCuePlan(
          scope: PlanScope,
          nsrtText: string,
          priorityText: string,
        ): Promise<{ ok: boolean; errors: string[]; plan?: StoredPlan }>;
        getCueSettings(): Promise<{ settings: CueSettings; warning?: string }>;
        setCuePrecedence(
          precedence: FindingKey[],
        ): Promise<{ ok: boolean; settings?: CueSettings; errors?: string[] }>;
        setCueDamageSequence(
          damageSequence: DamageSequenceKey[],
        ): Promise<{ ok: boolean; settings?: CueSettings; errors?: string[] }>;
        resetCueSettings(): Promise<{
          ok: boolean;
          settings?: CueSettings;
          errors?: string[];
        }>;
        getCueProfile(
          playerGuid: string,
        ): Promise<CharacterProfile | undefined>;
        saveCueProfile(
          playerGuid: string,
          race: string,
          characterName?: string,
        ): Promise<{
          ok: boolean;
          profile?: CharacterProfile;
          error?: string;
        }>;
        copyFileToClipboard(
          filePath: string,
        ): Promise<CopyFileToClipboardResult>;
        getHardwareAcceleration(): boolean;
        createDiagsBundle(): Promise<string>;
        openSystemExplorer(path: string): void;
        setOpenInstantReplayFile(path: string | null): void;
        refreshCombatLogStatus(): void;
        refreshDiskStatus(): void;
      };
    };
  }
}

export {};
