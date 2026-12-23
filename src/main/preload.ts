import {
  contextBridge,
  ipcRenderer,
  IpcRendererEvent,
  webUtils,
} from 'electron';
import { ObsProperty, SceneItemPosition, SourceDimensions } from 'noobs';
import {
  AudioSourceType,
  KillVideoAudio,
  KillVideoSegment,
  RendererVideo,
  SceneItem,
} from './types';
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
} from './deaths/types';
import type { DiscordUploadResult } from './discord/types';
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
} from './cues/types';
import type { CopyFileToClipboardResult } from './fileClipboard';

export type Channels =
  | 'window'
  | 'videoButtonDisk'
  | 'videoButtonCloud'
  | 'videoActionDisk'
  | 'videoActionCloud'
  | 'logPath'
  | 'openURL'
  | 'test'
  | 'getAllDisplays'
  | 'videoPlayerSettings'
  | 'recorder'
  | 'config'
  | 'getEncoders'
  | 'selectPath'
  | 'selectImage'
  | 'selectFile'
  | 'getNextKeyPress'
  | 'clip'
  | 'deaths:analyze'
  | 'deaths:spellInfo'
  | 'deaths:wcl'
  | 'deaths:getSettings'
  | 'deaths:setClipSettings'
  | 'deaths:setWclReport'
  | 'deaths:setWclCredentials'
  | 'deaths:setDiscordWebhook'
  | 'deaths:testDiscordWebhook'
  | 'deaths:setDiscordAutoUpload'
  | 'deaths:setDiscordDebug'
  | 'deaths:setDiscordMaxUploads'
  | 'deaths:setDiscordDeathUploadFilter'
  | 'deaths:getDiscordClipLog'
  | 'deaths:getDiscordDeathClipStatuses'
  | 'deaths:retryDiscordJob'
  | 'discordClipJobsChanged'
  | 'discordClipFailed'
  | 'discordClipNotice'
  | 'discord:uploadClip'
  | 'discord:clipAndUpload'
  | 'cueUpdated'
  | 'cueGenerated'
  | 'cues:latest'
  | 'cues:getPlan'
  | 'cues:savePlan'
  | 'cues:getSettings'
  | 'cues:setPrecedence'
  | 'cues:setDamageSequence'
  | 'cues:resetSettings'
  | 'cues:getProfile'
  | 'cues:saveProfile'
  | 'cues:selfTest'
  | 'cues:feedback'
  | 'copyFileToClipboard'
  | 'writeClipboard'
  | 'getShareableLink'
  | 'doAppUpdate'
  | 'volmeter'
  | 'audioSettingsOpen'
  | 'audioSettingsClosed'
  | 'updateSourcePos'
  | 'createAudioSource'
  | 'getAudioSourceProperties'
  | 'deleteAudioSource'
  | 'setAudioSourceDevice'
  | 'setAudioSourceWindow'
  | 'setAudioSourceTracks'
  | 'getDisplayInfo'
  | 'configurePreview'
  | 'showPreview'
  | 'hidePreview'
  | 'disablePreview'
  | 'getSourcePosition'
  | 'setSourcePosition'
  | 'resetSourcePosition'
  | 'setForceMono'
  | 'setAudioSuppression'
  | 'setCaptureCursor'
  | 'reconfigureBase'
  | 'reconfigureVideo'
  | 'reconfigureAudio'
  | 'reconfigureOverlay'
  | 'reconfigureCloud'
  | 'getSensibleEncoderDefault'
  | 'refreshCloudGuilds';

contextBridge.exposeInMainWorld('electron', {
  ipcRenderer: {
    sendMessage(channel: Channels, args: unknown[]) {
      ipcRenderer.send(channel, args);
    },

    sendSync(channel: Channels, args: unknown[]) {
      return ipcRenderer.sendSync(channel, args);
    },

    invoke(channel: Channels, args: unknown[]) {
      return ipcRenderer.invoke(channel, args);
    },

    on(channel: Channels, func: (...args: unknown[]) => void) {
      const subscription = (_event: IpcRendererEvent, ...args: unknown[]) =>
        func(...args);
      ipcRenderer.on(channel, subscription);

      return () => ipcRenderer.removeListener(channel, subscription);
    },

    once(channel: Channels, func: (...args: unknown[]) => void) {
      ipcRenderer.once(channel, (_event, ...args) => func(...args));
    },

    removeAllListeners(channel: Channels) {
      ipcRenderer.removeAllListeners(channel);
    },

    getDisplayInfo(): Promise<{
      canvasWidth: number;
      canvasHeight: number;
      previewWidth: number;
      previewHeight: number;
    }> {
      return ipcRenderer.invoke('getDisplayInfo');
    },

    // This is async as it's useful to wait for the configuration to complete
    // before triggering frontend updates.
    configurePreview(x: number, y: number, width: number, height: number) {
      ipcRenderer.send('configurePreview', x, y, width, height);
    },

    showPreview() {
      ipcRenderer.send('showPreview');
    },

    hidePreview() {
      ipcRenderer.send('hidePreview');
    },

    disablePreview() {
      ipcRenderer.send('disablePreview');
    },

    getSourcePosition(
      src: SceneItem,
    ): Promise<SourceDimensions & SceneItemPosition> {
      return ipcRenderer.invoke('getSourcePosition', src);
    },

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
    ) {
      ipcRenderer.send('setSourcePosition', src, target);
    },

    resetSourcePosition(src: SceneItem) {
      ipcRenderer.send('resetSourcePosition', src);
    },

    audioSettingsOpen(): Promise<void> {
      return ipcRenderer.invoke('audioSettingsOpen');
    },

    audioSettingsClosed(): Promise<void> {
      return ipcRenderer.invoke('audioSettingsClosed');
    },

    // Also returns the properties.
    createAudioSource(id: string, type: AudioSourceType): Promise<string> {
      return ipcRenderer.invoke('createAudioSource', id, type);
    },

    getAudioSourceProperties(id: string): Promise<ObsProperty[]> {
      return ipcRenderer.invoke('getAudioSourceProperties', id);
    },

    deleteAudioSource(id: string): void {
      ipcRenderer.send('deleteAudioSource', id);
    },

    setAudioSourceDevice(id: string, device: string): void {
      ipcRenderer.send('setAudioSourceDevice', id, device);
    },

    setAudioSourceWindow(id: string, window: string): void {
      ipcRenderer.send('setAudioSourceWindow', id, window);
    },

    setAudioSourceTracks(id: string, tracks: number): void {
      ipcRenderer.send('setAudioSourceTracks', id, tracks);
    },

    setAudioSourceVolume(id: string, volume: number): void {
      ipcRenderer.send('setAudioSourceVolume', id, volume);
    },

    setForceMono(enabled: boolean) {
      ipcRenderer.send('setForceMono', enabled);
    },

    setAudioSuppression(enabled: boolean) {
      ipcRenderer.send('setAudioSuppression', enabled);
    },

    reconfigureBase() {
      ipcRenderer.send('reconfigureBase');
    },

    reconfigureVideo() {
      ipcRenderer.send('reconfigureVideo');
    },

    reconfigureAudio() {
      ipcRenderer.send('reconfigureAudio');
    },

    reconfigureOverlay() {
      ipcRenderer.send('reconfigureOverlay');
    },

    reconfigureCloud() {
      ipcRenderer.send('reconfigureCloud');
    },

    getSensibleEncoderDefault(): Promise<string> {
      return ipcRenderer.invoke('getSensibleEncoderDefault');
    },

    refreshCloudGuilds() {
      ipcRenderer.send('refreshCloudGuilds');
    },

    getOrCreateChatCorrelator(video: RendererVideo): Promise<string> {
      return ipcRenderer.invoke('getOrCreateChatCorrelator', video);
    },

    getChatMessages(correlator: string): Promise<TChatMessageWithId[]> {
      return ipcRenderer.invoke('getChatMessages', correlator);
    },

    postChatMessage(correlator: string, message: string) {
      ipcRenderer.send('postChatMessage', correlator, message);
    },

    deleteChatMessage(id: number) {
      ipcRenderer.send('deleteChatMessage', id);
    },

    toggleManualRecording() {
      ipcRenderer.send('toggleManualRecording');
    },

    saveReplayBuffer() {
      ipcRenderer.send('saveReplayBuffer');
    },

    startManualFromReplayBuffer() {
      ipcRenderer.send('startManualFromReplayBuffer');
    },

    forceStopRecording() {
      ipcRenderer.send('forceStopRecording');
    },

    createKillVideo(
      width: number,
      height: number,
      fps: number,
      sources: KillVideoSegment[],
      audio: KillVideoAudio,
    ) {
      ipcRenderer.send('createKillVideo', width, height, fps, sources, audio);
    },

    getAudioPeaks(videoPath: string): Promise<number[] | null> {
      return ipcRenderer.invoke('getAudioPeaks', videoPath);
    },

    // Files dropped onto the page no longer carry a path property, this is
    // how Electron exposes it now.
    getPathForFile(file: File) {
      return webUtils.getPathForFile(file);
    },

    clipVideo(video: RendererVideo, offset: number, duration: number) {
      ipcRenderer.send('clip', video, offset, duration);
    },

    getDeaths(video: RendererVideo): Promise<PullAnnotations> {
      return ipcRenderer.invoke('deaths:analyze', video);
    },

    getSpellInfo(ids: number[]): Promise<Record<string, SpellInfo>> {
      return ipcRenderer.invoke('deaths:spellInfo', ids);
    },

    getWcl(video: RendererVideo): Promise<WclState> {
      return ipcRenderer.invoke('deaths:wcl', video);
    },

    getDeathsSettings(): Promise<DeathsSettingsState> {
      return ipcRenderer.invoke('deaths:getSettings');
    },

    setDeathsClip(
      clipBeforeSec: number,
      clipAfterSec: number,
    ): Promise<DeathsSettingsResult> {
      return ipcRenderer.invoke(
        'deaths:setClipSettings',
        clipBeforeSec,
        clipAfterSec,
      );
    },

    setDeathsWclReport(url: string): Promise<DeathsSettingsResult> {
      return ipcRenderer.invoke('deaths:setWclReport', url);
    },

    setDeathsWclCredentials(
      clientId: string,
      clientSecret: string,
    ): Promise<DeathsSettingsResult> {
      return ipcRenderer.invoke(
        'deaths:setWclCredentials',
        clientId,
        clientSecret,
      );
    },

    getLatestCue(): Promise<LatestPullResponse> {
      return ipcRenderer.invoke('cues:latest');
    },

    runCueSelfTest(): Promise<CueSelfTestResult> {
      return ipcRenderer.invoke('cues:selfTest');
    },

    submitCueFeedback(
      pullKey: string,
      cardId: string,
    ): Promise<CueFeedbackResult> {
      return ipcRenderer.invoke('cues:feedback', pullKey, cardId);
    },

    getCuePlan(scope: PlanScope): Promise<StoredPlan> {
      return ipcRenderer.invoke('cues:getPlan', scope);
    },

    saveCuePlan(
      scope: PlanScope,
      nsrtText: string,
      priorityText: string,
    ): Promise<{ ok: boolean; errors: string[]; plan?: StoredPlan }> {
      return ipcRenderer.invoke('cues:savePlan', scope, nsrtText, priorityText);
    },

    getCueSettings(): Promise<{ settings: CueSettings; warning?: string }> {
      return ipcRenderer.invoke('cues:getSettings');
    },

    setCuePrecedence(
      precedence: FindingKey[],
    ): Promise<{ ok: boolean; settings?: CueSettings; errors?: string[] }> {
      return ipcRenderer.invoke('cues:setPrecedence', precedence);
    },

    setCueDamageSequence(
      damageSequence: DamageSequenceKey[],
    ): Promise<{ ok: boolean; settings?: CueSettings; errors?: string[] }> {
      return ipcRenderer.invoke('cues:setDamageSequence', damageSequence);
    },

    resetCueSettings(): Promise<{
      ok: boolean;
      settings?: CueSettings;
      errors?: string[];
    }> {
      return ipcRenderer.invoke('cues:resetSettings');
    },

    getCueProfile(playerGuid: string): Promise<CharacterProfile | undefined> {
      return ipcRenderer.invoke('cues:getProfile', playerGuid);
    },

    saveCueProfile(
      playerGuid: string,
      race: string,
      characterName?: string,
    ): Promise<{ ok: boolean; profile?: CharacterProfile; error?: string }> {
      return ipcRenderer.invoke(
        'cues:saveProfile',
        playerGuid,
        race,
        characterName,
      );
    },

    setDiscordWebhook(url: string): Promise<DeathsSettingsResult> {
      return ipcRenderer.invoke('deaths:setDiscordWebhook', url);
    },

    testDiscordWebhook(): Promise<DiscordUploadResult> {
      return ipcRenderer.invoke('deaths:testDiscordWebhook');
    },

    setDiscordAutoUpload(enabled: boolean): Promise<DeathsSettingsResult> {
      return ipcRenderer.invoke('deaths:setDiscordAutoUpload', enabled);
    },

    setDiscordDebug(enabled: boolean): Promise<DeathsSettingsResult> {
      return ipcRenderer.invoke('deaths:setDiscordDebug', enabled);
    },

    setDiscordMaxUploads(maxDeaths: number): Promise<DeathsSettingsResult> {
      return ipcRenderer.invoke('deaths:setDiscordMaxUploads', maxDeaths);
    },

    setDiscordDeathUploadFilter(
      filter: DiscordDeathUploadFilter,
    ): Promise<DeathsSettingsResult> {
      return ipcRenderer.invoke('deaths:setDiscordDeathUploadFilter', filter);
    },

    getDiscordClipLog(): Promise<DeathClipLogRow[]> {
      return ipcRenderer.invoke('deaths:getDiscordClipLog');
    },

    getDiscordDeathClipStatuses(
      video: RendererVideo,
    ): Promise<DiscordDeathClipStatus[]> {
      return ipcRenderer.invoke('deaths:getDiscordDeathClipStatuses', video);
    },

    retryDiscordJob(jobId: string): Promise<DiscordClipActionResult> {
      return ipcRenderer.invoke('deaths:retryDiscordJob', jobId);
    },

    uploadClipToDiscord(video: RendererVideo): Promise<DiscordUploadResult> {
      return ipcRenderer.invoke('discord:uploadClip', video);
    },

    clipAndUploadToDiscord(
      video: RendererVideo,
      offset: number,
      duration: number,
    ): Promise<DiscordUploadResult> {
      return ipcRenderer.invoke(
        'discord:clipAndUpload',
        video,
        offset,
        duration,
      );
    },

    copyFileToClipboard(filePath: string): Promise<CopyFileToClipboardResult> {
      return ipcRenderer.invoke('copyFileToClipboard', filePath);
    },

    getHardwareAcceleration() {
      return ipcRenderer.invoke('getHardwareAcceleration');
    },

    createDiagsBundle(): Promise<string> {
      return ipcRenderer.invoke('createDiagsBundle');
    },

    openSystemExplorer(path: string) {
      ipcRenderer.send('systemExplorer', path);
    },

    setOpenInstantReplayFile(path: string | null) {
      ipcRenderer.send('setOpenInstantReplayFile', path);
    },

    refreshCombatLogStatus() {
      ipcRenderer.send('refreshCombatLogStatus');
    },

    refreshDiskStatus() {
      ipcRenderer.send('refreshDiskStatus');
    },
  },
});
