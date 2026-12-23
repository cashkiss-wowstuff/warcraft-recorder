import { MemoryRouter as Router, Routes, Route } from 'react-router-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ErrorReport,
  MicStatus,
  Pages,
  RecStatus,
  SaveStatus,
  AppState,
  RendererVideo,
  CloudStatus,
  DiskStatus,
  StorageFilter,
  ActivityStatus,
  CombatLoggingStatus,
  InstantReplayState,
  InstantReplayData,
} from 'main/types';
import Box from '@mui/material/Box';
import { getLocalePhrase, Language } from 'localisation/translations';
import Layout from './Layout';
import RendererTitleBar from './RendererTitleBar';
import './App.css';
import { setConfigValue, useSettings } from './useSettings';
import { clampSidebarWidth } from 'main/constants';
import {
  getCategoryFromConfig,
  getCategoryIndex,
  videoMatch,
  videoMatchName,
} from './rendererutils';
import { TooltipProvider } from './components/Tooltip/Tooltip';
import Toaster from './components/Toast/Toaster';
import SideMenu from './SideMenu';
import { useToast } from './components/Toast/useToast';
import { Button } from './components/Button/Button';
import { ErrorBoundary } from 'react-error-boundary';
import { RotateCcw } from 'lucide-react';
import { VideoCategory } from 'types/VideoCategory';
import { Phrase } from 'localisation/phrases';
import _ from 'lodash';
import { playAudio } from './sounds';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import KillVideoProgress from './KillVideoProgress';
import type {
  CueCard as CueCardData,
  LatestPullResponse,
} from 'main/cues/types';
import CueTakeover from './CueTakeover';
import { findAttachedVideo, type CueSurfaceControls } from './cueJump';
import {
  OPEN_DEATH_PANEL_EVENT,
  type DeathPanelJumpDetail,
} from './deathPanelJump';
import { CUE_CARD_FEATURE_ENABLED } from '../types/featureFlags';

const ipc = window.electron.ipcRenderer;
const queryClient = new QueryClient();

const WarcraftRecorder = () => {
  const [config, setConfig] = useSettings();
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    config.sidebarCollapsed,
  );
  const [sidebarWidth, setSidebarWidth] = useState<number>(() =>
    clampSidebarWidth(config.sidebarWidth),
  );
  const [error, setError] = useState<string>('');
  const [micStatus, setMicStatus] = useState<MicStatus>(MicStatus.NONE);
  const [errorReports, setErrorReports] = useState<ErrorReport[]>([]);
  const updateNotified = useRef(false);
  const { toast } = useToast();
  const [combatLoggingStatus, setCombatLoggingStatus] =
    useState<CombatLoggingStatus>({
      retail: { advanced: true, latestLogAgeMs: -1 },
      classic: { advanced: true, latestLogAgeMs: -1 },
      era: { advanced: true, latestLogAgeMs: -1 },
      retailPtr: { advanced: true, latestLogAgeMs: -1 },
      classicPtr: { advanced: true, latestLogAgeMs: -1 },
      forever: { advanced: true, latestLogAgeMs: -1 },
    });
  const [previewEnabled, setPreviewEnabled] = useState(true);
  const [cueRefreshToken, setCueRefreshToken] = useState(0);
  const [latestCue, setLatestCue] = useState<LatestPullResponse | null>(null);
  const [cueTakeoverPullKey, setCueTakeoverPullKey] = useState<string | null>(
    null,
  );
  const [hiddenCuePullKey, setHiddenCuePullKey] = useState<string | null>(null);

  const [recorderStatus, setRecorderStatus] = useState<RecStatus>(
    RecStatus.WaitingForWoW,
  );

  const [replayBufferSeconds, setReplayBufferSeconds] = useState(0);
  const [replayBufferSizeMb, setReplayBufferSizeMb] = useState(0);

  const [activityStatus, setActivityStatus] = useState<ActivityStatus | null>(
    null,
  );

  const [savingStatus, setSavingStatus] = useState<SaveStatus>(
    SaveStatus.NotSaving,
  );

  const [updateAvailable, setUpdateAvailable] = useState(false);

  const [appState, setAppState] = useState<AppState>({
    // Navigation.
    page: Pages.None,
    category: getCategoryFromConfig(config),
    selectedVideos: [],
    multiPlayerMode: false,
    viewpointSelectionOpen: false,

    // Any text applied in the filter bar gets translated into a filter here.
    videoFilterTags: [],

    // Date range filter.
    dateRangeFilter: {
      startDate: null,
      endDate: null,
    },

    // The storage filter.
    storageFilter: StorageFilter.BOTH,

    // We use this to conditionally hide the recording preview.
    videoFullScreen: false,

    // This allows us to retain the playing state of the video when switching viewpoints.
    playing: false,

    // The language the client is in.
    language: config.language as Language,

    // The cloud storage status.
    cloudStatus: {
      enabled: false,
      authenticated: false,
      authorized: false,
      guild: '',
      available: [],
      read: false,
      write: false,
      del: false,
      usage: 0,
      limit: 0,
      migrated: false,
    },

    // The disk storage status.
    diskStatus: { usage: 0, limit: 0 },

    // The chat panel state.
    chatOpen: false,

    // The preferred viewpoint for activities with multiple viewpoints.
    // This is updated when a user switches viewpoint to in the viewpoint
    // selector to remember their preference when changing rows in the table.
    preferredViewpoint: '',
  });

  // The video state contains most of the frontend state.
  const [videoState, setVideoState] = useState<RendererVideo[]>([]);

  const appStateRef = useRef(appState);
  const videoStateRef = useRef(videoState);
  const latestFetchRef = useRef(0);
  const seenTakeoversRef = useRef<Set<string>>(new Set());
  const cueJumpSeqRef = useRef(0);

  useEffect(() => {
    appStateRef.current = appState;
  }, [appState]);

  useEffect(() => {
    videoStateRef.current = videoState;
  }, [videoState]);

  useEffect(() => {
    const handleDeathPanelJump = (event: Event) => {
      const detail = (event as CustomEvent<DeathPanelJumpDetail>).detail;
      if (!detail?.videoName) {
        return;
      }
      const attachedVideo = findAttachedVideo(
        videoStateRef.current,
        detail.videoName,
      );
      if (!attachedVideo) {
        toast({
          title: 'Death panel unavailable',
          description:
            'The video for this upload is no longer attached to Warcraft Recorder.',
          variant: 'destructive',
          duration: 6000,
        });
        return;
      }
      cueJumpSeqRef.current += 1;
      setCueTakeoverPullKey(null);
      setAppState((prev) => ({
        ...prev,
        page: Pages.None,
        category: VideoCategory.Raids,
        selectedVideos: [attachedVideo],
        videoFilterTags: [],
        multiPlayerMode: false,
        playing: false,
        cueJump: {
          requestId: cueJumpSeqRef.current,
          videoName: detail.videoName,
          guid: detail.guid,
          timestamp: detail.timestamp,
        },
      }));
    };
    window.addEventListener(OPEN_DEATH_PANEL_EVENT, handleDeathPanelJump);
    return () => {
      window.removeEventListener(OPEN_DEATH_PANEL_EVENT, handleDeathPanelJump);
    };
  }, [toast]);

  // Fragmented MP4 path.
  const [instantReplayState, setInstantReplayState] =
    useState<InstantReplayState>({
      current: null,
      open: null,
    });

  // The counters for display on the side menu. It's convient to keep these
  // seperate to the video state so we can apply filtering without changing the
  // counters.
  const videoCounters = useMemo<Record<VideoCategory, number>>(() => {
    const counts = {
      [VideoCategory.TwoVTwo]: 0,
      [VideoCategory.ThreeVThree]: 0,
      [VideoCategory.FiveVFive]: 0,
      [VideoCategory.Skirmish]: 0,
      [VideoCategory.SoloShuffle]: 0,
      [VideoCategory.MythicPlus]: 0,
      [VideoCategory.Raids]: 0,
      [VideoCategory.Battlegrounds]: 0,
      [VideoCategory.Manual]: 0,
      [VideoCategory.Clips]: 0,
    };

    // Don't count the same video with different storage types twice. Still
    // count different points of view of the same activity multiple times.
    const seen: string[] = [];

    videoState.forEach((rv) => {
      if (seen.includes(rv.videoName)) return;
      counts[rv.category]++;
      seen.push(rv.videoName);
    });

    return counts;
  }, [videoState]);

  // Used to allow for hot switching of video players when moving between POVs.
  const persistentProgressRef = useRef(0);

  // Used to remember the player height when switching categories.
  const playerHeightRef = useRef(500);

  const updateRecStatus = (status: unknown, err: unknown) => {
    setRecorderStatus(status as RecStatus);

    if (status === RecStatus.InvalidConfig || status === RecStatus.FatalError) {
      setError(err as string);
    }
  };

  const updateReplayBufferSeconds = (value: unknown) => {
    setReplayBufferSeconds(typeof value === 'number' ? value : 0);
  };

  const updateReplayBufferSizeMb = (value: unknown) => {
    setReplayBufferSizeMb(typeof value === 'number' ? value : 0);
  };

  const updateActivityStatus = (status: unknown) => {
    setActivityStatus(status as ActivityStatus);
  };

  const updateSaveStatus = (status: unknown) => {
    setSavingStatus(status as SaveStatus);
  };

  const updateMicStatus = (status: unknown) => {
    setMicStatus(status as MicStatus);
  };

  const updateErrorReports = (report: unknown) => {
    setErrorReports((prevArray) => [...prevArray, report as ErrorReport]);
  };

  const updateDiskStatus = (status: unknown) => {
    setAppState((prevState) => {
      return {
        ...prevState,
        diskStatus: status as DiskStatus,
      };
    });
  };

  const updateCloudStatus = (status: unknown) => {
    setAppState((prevState) => {
      return {
        ...prevState,
        cloudStatus: status as CloudStatus,
      };
    });
  };

  const onUpdateAvailable = () => {
    setUpdateAvailable(true);

    if (updateNotified.current) {
      // We already told the user. Don't bother them again.
      return;
    }

    const title = getLocalePhrase(
      appState.language,
      Phrase.UpdateAvailableTitle,
    );

    const description = getLocalePhrase(
      appState.language,
      Phrase.UpdateAvailableText,
    );

    const installButtonText = getLocalePhrase(
      appState.language,
      Phrase.UpdateAvailableInstallButtonText,
    );

    const remindButtonText = getLocalePhrase(
      appState.language,
      Phrase.UpdateAvailableRemindButtonText,
    );

    const updateToast = toast({
      title,
      description,
      duration: 60000,
      action: (
        <div className="flex gap-2">
          <Button
            onClick={() => {
              updateToast.dismiss();
              ipc.sendMessage('doAppUpdate', []);
            }}
          >
            {installButtonText}
          </Button>
          <Button variant="secondary" onClick={() => updateToast.dismiss()}>
            {remindButtonText}
          </Button>
        </div>
      ),
    });

    // Don't show this prompt again.
    updateNotified.current = true;
  };

  const updateCombatLoggingStatus = (status: unknown) => {
    setCombatLoggingStatus(status as CombatLoggingStatus);
  };

  const setCloudVideos = (videos: unknown) => {
    setVideoState((prev) => {
      const disk = prev.filter((video) => !video.cloud);
      return [...disk, ...(videos as RendererVideo[])];
    });

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const setDiskVideos = (videos: unknown) => {
    setVideoState((prev) => {
      const cloud = prev.filter((video) => video.cloud);
      return [...cloud, ...(videos as RendererVideo[])];
    });

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  // Incrementally add a new cloud video to the frontend, or update
  // it if it exists already.
  const displayAddCloudVideo = (video: unknown) => {
    const rv = video as RendererVideo;

    const match = videoState.find((v) => videoMatch(v, rv));

    if (match && _.isEqual(match, rv)) {
      // Video already exact match, no need to re-render.
      return;
    }

    setVideoState((prev) => [...prev.filter((v) => !videoMatch(v, rv)), rv]);

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const displayRemoveCloudVideos = (videoNames: unknown) => {
    const names = videoNames as string[];

    setVideoState((prev) => {
      const updated = prev.filter(
        (video) => !video.cloud || !names.includes(video.videoName),
      );

      return updated;
    });

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const displayProtectCloudVideos = (videoNames: unknown) => {
    const names = videoNames as string[];

    setVideoState((prev) =>
      prev.map((rv) => {
        if (!rv.cloud || !names.includes(rv.videoName)) {
          return rv;
        }

        // Pretty sure only one of these matters.
        return { ...rv, protected: true, isProtected: true };
      }),
    );

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const displayUnprotectCloudVideos = (videoNames: unknown) => {
    const names = videoNames as string[];

    setVideoState((prev) =>
      prev.map((rv) => {
        if (!rv.cloud || !names.includes(rv.videoName)) {
          return rv;
        }

        // Pretty sure only one of these matters.
        return { ...rv, protected: false, isProtected: false };
      }),
    );

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const displayTagCloudVideo = (videoName: unknown, tag: unknown) => {
    const name = videoName as string;

    setVideoState((prev) =>
      prev.map((rv) => {
        if (!rv.cloud || !videoMatchName(rv, name)) {
          return rv;
        }

        return { ...rv, tag: tag as string };
      }),
    );

    setAppState((prevState) => {
      return {
        ...prevState,
        // Fixes issue 410 which caused the preview not to re-appear if
        // refreshState triggered when full screen.
        videoFullScreen: false,
      };
    });
  };

  const updateInstantReplayState = (value: unknown) => {
    setInstantReplayState((prev) => {
      const incoming = value as InstantReplayData | null;

      if (!incoming) {
        return { ...prev, current: null };
      }

      if (prev.open && incoming.path === prev.open.path) {
        return { open: incoming, current: incoming };
      }

      return { ...prev, current: incoming };
    });
  };

  const fetchLatestCue = async (): Promise<LatestPullResponse | null> => {
    if (!CUE_CARD_FEATURE_ENABLED) {
      return null;
    }
    const requestId = latestFetchRef.current + 1;
    latestFetchRef.current = requestId;
    try {
      const latest = await ipc.getLatestCue();
      if (requestId === latestFetchRef.current) {
        setLatestCue(latest);
      }
      return latest;
    } catch (err) {
      console.warn('[Cues] Could not load latest pull cue:', err);
      return null;
    }
  };

  const handleCueUpdated = () => {
    if (!CUE_CARD_FEATURE_ENABLED) {
      return;
    }
    setCueRefreshToken((token) => token + 1);
    void fetchLatestCue();
  };

  const handleCueGenerated = async (payload: unknown) => {
    if (!CUE_CARD_FEATURE_ENABLED) {
      return;
    }
    setCueRefreshToken((token) => token + 1);
    const latest = await fetchLatestCue();
    const current = appStateRef.current;
    if (
      current.page !== Pages.None ||
      current.category !== VideoCategory.Raids
    ) {
      return;
    }
    const record = latest?.record;
    if (!record || !latest || latest.cards.length === 0) {
      return;
    }
    const eventPullKey =
      payload && typeof payload === 'object' && 'pullKey' in payload
        ? String((payload as { pullKey?: unknown }).pullKey ?? '')
        : '';
    if (eventPullKey && eventPullKey !== record.pullKey) {
      return;
    }
    const storageKey = (card: CueCardData) =>
      `cueTakeoverSeen:${record.pullKey}:${card.id}`;
    const seenLocally = (card: CueCardData) => {
      if (seenTakeoversRef.current.has(storageKey(card))) {
        return true;
      }
      try {
        return window.localStorage.getItem(storageKey(card)) === '1';
      } catch {
        return false;
      }
    };
    if (latest.cards.every(seenLocally)) {
      return;
    }
    for (const card of latest.cards) {
      seenTakeoversRef.current.add(storageKey(card));
      try {
        window.localStorage.setItem(storageKey(card), '1');
      } catch {
        // Still marked in-memory for this session.
      }
    }
    setHiddenCuePullKey(null);
    setCueTakeoverPullKey(record.pullKey);
  };

  const handleCueJump = (card: CueCardData) => {
    if (!CUE_CARD_FEATURE_ENABLED || !latestCue?.videoName) {
      return;
    }
    const attachedVideo = findAttachedVideo(videoState, latestCue.videoName);
    if (!attachedVideo) {
      return;
    }
    cueJumpSeqRef.current += 1;
    setCueTakeoverPullKey(null);
    setAppState((prev) => ({
      ...prev,
      page: Pages.None,
      category: VideoCategory.Raids,
      selectedVideos: [attachedVideo],
      videoFilterTags: [],
      multiPlayerMode: false,
      playing: false,
      cueJump: {
        requestId: cueJumpSeqRef.current,
        videoName: latestCue.videoName as string,
        guid: card.guid,
        timestamp: card.timestamp,
      },
    }));
  };

  useEffect(() => {
    if (CUE_CARD_FEATURE_ENABLED) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void fetchLatestCue();
    }
    ipc.on('updateRecStatus', updateRecStatus);
    ipc.on('updateReplayBufferSeconds', updateReplayBufferSeconds);
    ipc.on('updateReplayBufferSizeMb', updateReplayBufferSizeMb);
    ipc.on('updateActivityStatus', updateActivityStatus);
    ipc.on('updateSaveStatus', updateSaveStatus);
    ipc.on('updateMicStatus', updateMicStatus);
    ipc.on('updateErrorReport', updateErrorReports);
    ipc.on('updateDiskStatus', updateDiskStatus);
    ipc.on('updateCloudStatus', updateCloudStatus);
    ipc.on('updateAvailable', onUpdateAvailable);
    ipc.on('playAudio', playAudio);
    ipc.on('setCloudVideos', setCloudVideos);
    ipc.on('setDiskVideos', setDiskVideos);
    ipc.on('displayAddCloudVideo', displayAddCloudVideo);
    ipc.on('displayRemoveCloudVideos', displayRemoveCloudVideos);
    ipc.on('displayProtectCloudVideos', displayProtectCloudVideos);
    ipc.on('displayUnprotectCloudVideos', displayUnprotectCloudVideos);
    ipc.on('displayTagCloudVideo', displayTagCloudVideo);
    ipc.on('updateCombatLoggingStatus', updateCombatLoggingStatus);
    ipc.on('updateInstantReplayState', updateInstantReplayState);
    if (CUE_CARD_FEATURE_ENABLED) {
      ipc.on('cueUpdated', handleCueUpdated);
      ipc.on('cueGenerated', handleCueGenerated);
    }
    ipc.on('discordClipFailed', (...args: unknown[]) => {
      const data = (args[0] ?? {}) as { title?: string; message?: string };
      toast({
        title: data.title ?? 'Discord clip upload failed',
        description: data.message,
        variant: 'destructive',
        duration: 8000,
      });
    });
    ipc.on('discordClipNotice', (...args: unknown[]) => {
      const data = (args[0] ?? {}) as {
        title?: string;
        message?: string;
        tone?: 'info' | 'error';
      };
      toast({
        title: data.title ?? 'Discord death clips',
        description: data.message,
        variant: data.tone === 'error' ? 'destructive' : 'default',
        duration: data.tone === 'error' ? 10000 : 8000,
      });
    });

    return () => {
      ipc.removeAllListeners('updateRecStatus');
      ipc.removeAllListeners('updateReplayBufferSeconds');
      ipc.removeAllListeners('updateReplayBufferSizeMb');
      ipc.removeAllListeners('updateActivityStatus');
      ipc.removeAllListeners('updateSaveStatus');
      ipc.removeAllListeners('updateMicStatus');
      ipc.removeAllListeners('updateErrorReport');
      ipc.removeAllListeners('updateDiskStatus');
      ipc.removeAllListeners('updateCloudStatus');
      ipc.removeAllListeners('updateAvailable');
      ipc.removeAllListeners('playAudio');
      ipc.removeAllListeners('setCloudVideos');
      ipc.removeAllListeners('setDiskVideos');
      ipc.removeAllListeners('displayAddCloudVideo');
      ipc.removeAllListeners('displayRemoveCloudVideos');
      ipc.removeAllListeners('displayProtectCloudVideos');
      ipc.removeAllListeners('displayUnprotectCloudVideos');
      ipc.removeAllListeners('displayTagCloudVideo');
      ipc.removeAllListeners('updateCombatLoggingStatus');
      ipc.removeAllListeners('updateInstantReplayState');
      if (CUE_CARD_FEATURE_ENABLED) {
        ipc.removeAllListeners('cueUpdated');
        ipc.removeAllListeners('cueGenerated');
      }
      ipc.removeAllListeners('discordClipFailed');
      ipc.removeAllListeners('discordClipNotice');
    };
  }, []);

  useEffect(() => {
    if (
      cueTakeoverPullKey &&
      (appState.page !== Pages.None ||
        appState.category !== VideoCategory.Raids)
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCueTakeoverPullKey(null);
    }
  }, [appState.page, appState.category, cueTakeoverPullKey]);

  const cueBossName =
    latestCue?.record?.identity.encounterName ?? 'Latest pull';
  const cueSurface: CueSurfaceControls | undefined =
    CUE_CARD_FEATURE_ENABLED &&
    latestCue?.record &&
    latestCue.cards.length > 0 &&
    appState.page === Pages.None &&
    appState.category === VideoCategory.Raids
      ? {
          cards: latestCue.cards,
          bossName: cueBossName,
          videoAttached: Boolean(latestCue.videoName),
          hidden: hiddenCuePullKey === latestCue.record.pullKey,
          onHide: () => setHiddenCuePullKey(latestCue.record?.pullKey ?? null),
          onShow: () => setHiddenCuePullKey(null),
          onJump: handleCueJump,
        }
      : undefined;

  const showTakeover = Boolean(
    CUE_CARD_FEATURE_ENABLED &&
      cueTakeoverPullKey &&
      latestCue?.record &&
      latestCue.record.pullKey === cueTakeoverPullKey &&
      latestCue.cards.length > 0 &&
      appState.page === Pages.None &&
      appState.category === VideoCategory.Raids,
  );

  const handleSidebarWidthChange = (width: number, commit = false) => {
    const clampedWidth = clampSidebarWidth(width);
    setSidebarWidth(clampedWidth);

    if (commit) {
      setConfigValue('sidebarWidth', clampedWidth);
    }
  };

  const handleToggleSidebar = () => {
    const nextCollapsed = !sidebarCollapsed;
    setSidebarCollapsed(nextCollapsed);
    setConfigValue('sidebarCollapsed', nextCollapsed);
  };

  const handleTitleBarSelectCategory = (newCategory: VideoCategory) => {
    if (appState.page === Pages.None && appState.category === newCategory) {
      return;
    }

    persistentProgressRef.current = 0;
    setConfigValue('selectedCategory', getCategoryIndex(newCategory));

    setAppState((prevState) => {
      return {
        ...prevState,
        videoFilterTags: [],
        page: Pages.None,
        category: newCategory,
        selectedVideos: [],
        multiPlayerMode: false,
        playing: false,
      };
    });
  };

  const handleTitleBarSelectPage = (newPage: Pages) => {
    if (appState.page === newPage) {
      return;
    }

    persistentProgressRef.current = 0;

    setAppState((prevState) => {
      return {
        ...prevState,
        page: newPage,
      };
    });
  };

  return (
    <ErrorBoundary fallbackRender={renderErrorPage}>
      <Box
        id="main-box"
        sx={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          width: '100%',
        }}
      >
        <Toaster />
        <KillVideoProgress language={appState.language} />
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <RendererTitleBar
              language={appState.language}
              sidebarWidth={sidebarWidth}
              sidebarCollapsed={sidebarCollapsed}
              onToggleSidebar={handleToggleSidebar}
              page={appState.page}
              category={appState.category}
              onSelectCategory={handleTitleBarSelectCategory}
              onSelectPage={handleTitleBarSelectPage}
            />
            <div className="flex flex-row items-center h-full w-full font-sans">
              <SideMenu
                sidebarWidth={sidebarWidth}
                sidebarCollapsed={sidebarCollapsed}
                onSidebarWidthChange={handleSidebarWidthChange}
                recorderStatus={recorderStatus}
                replayBufferSeconds={replayBufferSeconds}
                videoCounters={videoCounters}
                appState={appState}
                setAppState={setAppState}
                persistentProgressRef={persistentProgressRef}
                error={error}
                micStatus={micStatus}
                errorReports={errorReports}
                savingStatus={savingStatus}
                config={config}
                updateAvailable={updateAvailable}
                recorderCategory={activityStatus?.category}
                activityStatus={activityStatus}
                combatLoggingStatus={combatLoggingStatus}
                setPreviewEnabled={setPreviewEnabled}
                instantReplayState={instantReplayState}
                setInstantReplayState={setInstantReplayState}
              />
              <Layout
                recorderStatus={recorderStatus}
                replayBufferSeconds={replayBufferSeconds}
                replayBufferSizeMb={replayBufferSizeMb}
                videoState={videoState}
                setVideoState={setVideoState}
                appState={appState}
                setAppState={setAppState}
                persistentProgressRef={persistentProgressRef}
                playerHeightRef={playerHeightRef}
                config={config}
                setConfig={setConfig}
                combatLoggingStatus={combatLoggingStatus}
                previewEnabled={previewEnabled}
                setPreviewEnabled={setPreviewEnabled}
                instantReplayState={instantReplayState}
                setInstantReplayState={setInstantReplayState}
                activityStatus={activityStatus}
                cueRefreshToken={cueRefreshToken}
                cue={cueSurface}
              />
              {showTakeover && latestCue && (
                <CueTakeover
                  cards={latestCue.cards}
                  bossName={cueBossName}
                  videoAttached={Boolean(latestCue.videoName)}
                  onJump={handleCueJump}
                  onDismiss={() => setCueTakeoverPullKey(null)}
                />
              )}
            </div>
          </TooltipProvider>
        </QueryClientProvider>
      </Box>
    </ErrorBoundary>
  );
};

const renderErrorPage = () => {
  return (
    <div className="flex flex-col items-center justify-center h-screen bg-background">
      <h1 className="text-2xl font-bold text-secondary-foreground">
        It&apos;s a wipe, blame the <s>healer</s> programmer.
      </h1>
      <h2 className="text-md font-semibold text-foreground">
        You hit a bug in the code. Please try refreshing.
      </h2>
      <Button className="m-2" onClick={() => window.location.reload()}>
        <RotateCcw />
      </Button>
    </div>
  );
};

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<WarcraftRecorder />} />
      </Routes>
    </Router>
  );
}
