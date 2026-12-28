import {
  Clapperboard,
  ClockArrowDown,
  Cog,
  Dice2,
  Dice3,
  Dice5,
  FileText,
  Goal,
  HardHat,
  CircleFadingPlay,
  MonitorCog,
  Radio,
  CircleStop,
  Sword,
  Swords,
  CirclePlay,
  ChevronRight,
} from 'lucide-react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDungeon, faDragon } from '@fortawesome/free-solid-svg-icons';
import {
  ActivityStatus,
  CombatLoggingStatus,
  AppState,
  ErrorReport,
  InstantReplayState,
  MicStatus,
  Pages,
  RecStatus,
  SaveStatus,
} from 'main/types';
import {
  Dispatch,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
  SetStateAction,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  clampSidebarWidth,
  sidebarDefaultWidth,
  sidebarMaxWidth,
  sidebarMinWidth,
} from 'main/constants';
import { ConfigurationSchema } from 'config/configSchema';
import {
  getLocaleCategoryLabel,
  getLocalePhrase,
} from 'localisation/translations';
import { VideoCategory } from '../types/VideoCategory';
import { setConfigValue } from './useSettings';
import { getCategoryIndex } from './rendererutils';
import Menu from './components/Menu';
import Separator from './components/Separator/Separator';
import TestButton from './TestButton';
import ApplicationStatusCard from './containers/ApplicationStatusCard/ApplicationStatusCard';
import { ScrollArea } from './components/ScrollArea/ScrollArea';
import UpdateNotifier from './containers/UpdateNotifier/UpdateNotifier';
import CloudStatusCard from './containers/ApplicationStatusCard/CloudStatusCard';
import { Phrase } from 'localisation/phrases';
import { Button } from './components/Button/Button';
import { Tooltip } from './components/Tooltip/Tooltip';
import DiagnosticsDialog from './DiagnosticsDialog';
import { cn } from './components/utils';
import { ResizeHandle } from './components/ResizeHandle/ResizeHandle';

const ipc = window.electron.ipcRenderer;

const SIDEBAR_ICON_SIZE = 18;

interface IProps {
  recorderStatus: RecStatus;
  replayBufferSeconds: number;
  videoCounters: Record<VideoCategory, number>;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  persistentProgressRef: RefObject<number>;
  error: string;
  micStatus: MicStatus;
  errorReports: ErrorReport[];
  savingStatus: SaveStatus;
  config: ConfigurationSchema;
  updateAvailable: boolean;
  recorderCategory: VideoCategory | undefined;
  activityStatus: ActivityStatus | null;
  combatLoggingStatus: CombatLoggingStatus;
  setPreviewEnabled: Dispatch<SetStateAction<boolean>>;
  instantReplayState: InstantReplayState;
  setInstantReplayState: Dispatch<SetStateAction<InstantReplayState>>;
  sidebarWidth: number;
  sidebarCollapsed: boolean;
  onSidebarWidthChange: (width: number, commit?: boolean) => void;
}

const SideMenu = (props: IProps) => {
  const {
    recorderStatus,
    replayBufferSeconds,
    recorderCategory,
    videoCounters,
    appState,
    setAppState,
    persistentProgressRef,
    error,
    micStatus,
    errorReports,
    savingStatus,
    config,
    updateAvailable,
    activityStatus,
    combatLoggingStatus,
    setPreviewEnabled,
    instantReplayState,
    setInstantReplayState,
    sidebarWidth,
    sidebarCollapsed,
    onSidebarWidthChange,
  } = props;

  const [appVersion, setAppVersion] = useState<string>();
  const [isFork, setIsFork] = useState(false);
  const [replayExpanded, setReplayExpanded] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const resizeDragRef = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
    width: number;
  } | null>(null);
  const { category, language } = appState;
  const lastManualStartStopClickRef = useRef(0);
  const lastSaveReplayClickRef = useRef(0);

  // Counts videos saved to each category while the app is open, so its
  // badge can briefly animate and make it clear where the video went.
  const [videoPulses, setVideoPulses] = useState<
    Partial<Record<VideoCategory, number>>
  >({});

  useEffect(() => {
    return ipc.on('videoSaved', (category: unknown) => {
      const cat = category as VideoCategory;

      setVideoPulses((prev) => {
        return { ...prev, [cat]: (prev[cat] ?? 0) + 1 };
      });
    });
  }, []);

  useEffect(() => {
    return ipc.on('updateVersionDisplay', (payload: unknown) => {
      if (typeof payload === 'string') {
        setAppVersion(payload.split('v')[1] as string);
        setIsFork(false);
        return;
      }

      if (typeof payload !== 'object' || payload === null) {
        return;
      }

      const { version, isFork: forkBuild } = payload as {
        version?: unknown;
        isFork?: unknown;
      };

      if (typeof version === 'string') {
        setAppVersion(version);
        setIsFork(forkBuild === true);
      }
    });
  }, []);

  useEffect(() => {
    // If the recording status changes, reset the last manual start/stop click time.
    lastManualStartStopClickRef.current = 0;
  }, [recorderStatus]);

  const renderManualStopStartButton = () => {
    const recordingOrReady =
      recorderStatus !== RecStatus.Recording &&
      recorderStatus !== RecStatus.ReadyToRecord;

    const recordingNonManual =
      recorderCategory && recorderCategory !== VideoCategory.Manual;

    const disabled =
      !config.manualRecord || // Disable the buttons if manual recording is disabled.
      recordingOrReady || // Disable if not recording or ready to record.
      recordingNonManual; // If recording something else don't show the stop button.

    if (disabled) {
      return <></>;
    }

    let icon = <CirclePlay size={SIDEBAR_ICON_SIZE} />;
    let tooltip = getLocalePhrase(language, Phrase.StartManualRecordingTooltip);

    if (recorderStatus === RecStatus.Recording) {
      icon = <CircleStop size={SIDEBAR_ICON_SIZE} />;
      tooltip = getLocalePhrase(language, Phrase.StopManualRecordingTooltip);
    }

    return (
      <Tooltip content={tooltip}>
        <Button
          size="sm"
          variant="ghost"
          className="ml-2 mr-1 p-1 h-6 w-6 hover:bg-secondary"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            // Drops spam clicks, only let one click per second.
            // Gets reset on recorder status change.
            const now = Date.now();
            if (now - lastManualStartStopClickRef.current < 1000) return;
            lastManualStartStopClickRef.current = now;
            ipc.toggleManualRecording();
          }}
        >
          {icon}
        </Button>
      </Tooltip>
    );
  };

  const renderStartFromBufferButton = () => {
    // Only shown while buffering with nothing being recorded, as otherwise
    // the buffer has already been converted to a recording.
    const hidden =
      !config.manualRecord || recorderStatus !== RecStatus.ReadyToRecord;

    if (hidden) {
      return <></>;
    }

    return (
      <Tooltip
        content={getLocalePhrase(language, Phrase.StartFromBufferTooltip)}
      >
        <Button
          size="sm"
          variant="ghost"
          className="mr-1 p-1 h-6 w-6 hover:bg-secondary"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            // Shares the debounce with the start/stop button, so a quick
            // double click can't start from the buffer and then stop.
            const now = Date.now();
            if (now - lastManualStartStopClickRef.current < 1000) return;
            lastManualStartStopClickRef.current = now;
            ipc.startManualFromReplayBuffer();
          }}
        >
          <CircleFadingPlay size={SIDEBAR_ICON_SIZE} />
        </Button>
      </Tooltip>
    );
  };

  // Always MM:SS, e.g. "00:45" or "01:30".
  const formatBufferDuration = (secs: number) => {
    const mins = String(Math.floor(secs / 60)).padStart(2, '0');
    const rem = String(secs % 60).padStart(2, '0');
    return `${mins}:${rem}`;
  };

  const renderSaveBufferButton = () => {
    const recording =
      recorderStatus === RecStatus.Recording ||
      recorderStatus === RecStatus.Overrunning;

    const disabled = recorderStatus !== RecStatus.ReadyToRecord;

    let tooltip: string;

    if (recording) {
      tooltip = getLocalePhrase(language, Phrase.SaveReplayBufferDisabled);
    } else if (disabled) {
      // Not recording, but the buffer isn't running, e.g. WoW is closed.
      tooltip = getLocalePhrase(language, Phrase.SaveReplayBufferInactive);
    } else {
      tooltip = getLocalePhrase(
        language,
        Phrase.SaveReplayBufferTooltip,
      ).replace('{seconds}', String(replayBufferSeconds));
    }

    return (
      <Tooltip content={tooltip}>
        <div className="w-full h-full min-w-0">
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            className={cn(
              // Match the sidebar menu items while keeping the replay-buffer
              // glow and pulse when saving is available.
              'justify-start gap-x-3 w-full h-auto min-w-0 rounded-md px-3 py-2 whitespace-normal transition-all',
              'text-foreground font-semibold font-sans',
              '[text-shadow:_0px_1px_1px_rgba(0,0,0,66)]',
              !disabled &&
                cn(
                  // Same glow and pulse as the active instant replay tab.
                  'hover:bg-card/60 cursor-pointer',
                  'text-[#bb4420] hover:text-[#bb4420]',
                  'drop-shadow-[0_0_6px_rgba(187,68,32,0.35)]',
                ),
            )}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              // Drops spam clicks, only let one click per second.
              const now = Date.now();
              if (now - lastSaveReplayClickRef.current < 1000) return;
              lastSaveReplayClickRef.current = now;
              ipc.saveReplayBuffer();
            }}
          >
            {/* Duration sits under the icon to leave the width for the label. */}
            <span className="flex flex-col items-center shrink-0 w-6">
              <ClockArrowDown size={SIDEBAR_ICON_SIZE} />
              {!disabled && (
                <span className="text-[10px] leading-none opacity-75 font-mono tabular-nums mt-0.5">
                  {formatBufferDuration(replayBufferSeconds)}
                </span>
              )}
            </span>
            <span className="min-w-0 text-left leading-tight break-words">
              {getLocalePhrase(language, Phrase.SaveBufferLabel)}
            </span>
          </Button>
        </div>
      </Tooltip>
    );
  };

  const renderCategoryTab = (
    tabCategory: VideoCategory,
    tabIcon: string | React.ReactNode,
  ) => {
    const numTotalVideos = Object.values(videoCounters).reduce((t, v) => t + v);
    const numCategoryVideos = videoCounters[tabCategory];

    const forceShowManual =
      tabCategory === VideoCategory.Manual && config.manualRecord;

    if (
      config.hideEmptyCategories && // Hide empty categories is enabled.
      numTotalVideos > 0 && // Only hide categories if there are atleast some videos.
      !forceShowManual && // Always show manual if manual recording is enabled, it has buttons on it.
      numCategoryVideos < 1 // If this category has no videos, so hide it.
    ) {
      return <></>;
    }

    return (
      <Menu.Item value={tabCategory} className="py-[4px]">
        <Menu.Item.Icon>
          <span className="flex h-full w-full items-center justify-center">
            {typeof tabIcon === 'string' ? (
              <img
                src={tabIcon}
                alt={tabCategory}
                width={SIDEBAR_ICON_SIZE}
                height={SIDEBAR_ICON_SIZE}
              />
            ) : (
              tabIcon
            )}
          </span>
        </Menu.Item.Icon>
        {getLocaleCategoryLabel(language, tabCategory)}
        {tabCategory === VideoCategory.Manual && renderManualStopStartButton()}
        {tabCategory === VideoCategory.Manual && renderStartFromBufferButton()}
        <Menu.Item.Badge
          value={numCategoryVideos}
          pulse={videoPulses[tabCategory]}
        />
      </Menu.Item>
    );
  };

  const renderInstantReplayTab = () => {
    const disabled = !(
      instantReplayState.current || appState.page === Pages.InstantReplay
    );

    let radioClassName = '';
    let textClassName =
      'font-semibold min-w-0 text-left leading-tight break-words ';

    if (!disabled) {
      radioClassName = 'text-[#bb4420]';
      textClassName += ' text-[#bb4420]';
      textClassName += ' drop-shadow-[0_0_6px_rgba(187,68,32,0.35)]';
    }

    const tooltip = disabled
      ? getLocalePhrase(language, Phrase.InstantReplayDisabled)
      : getLocalePhrase(language, Phrase.InstantReplayLabel);

    return (
      <Menu.Item
        value={Pages.InstantReplay}
        className="py-[4px] px-3"
        disabled={disabled}
      >
        <Tooltip content={tooltip}>
          <span className="flex min-w-0 flex-1 items-center">
            <span className="mr-4 flex h-6 w-6 shrink-0 items-center justify-center">
              <Radio
                size={SIDEBAR_ICON_SIZE}
                className={cn('shrink-0', radioClassName)}
              />
            </span>
            <span className={textClassName}>
              {getLocalePhrase(language, Phrase.InstantReplayLabel)}
            </span>
          </span>
        </Tooltip>
      </Menu.Item>
    );
  };

  const handleChangeCategory = (value: VideoCategory) => {
    const index = getCategoryIndex(value);
    setConfigValue('selectedCategory', index);
    persistentProgressRef.current = 0;

    setAppState((prevState) => {
      return {
        ...prevState,
        videoFilterTags: [],
        page: Pages.None,
        category: value,
        selectedVideos: [],
        multiPlayerMode: false,
        playing: false,
      };
    });
  };

  const handleChangePage = (newPage: Pages) => {
    persistentProgressRef.current = 0;

    if (
      newPage === Pages.InstantReplay &&
      appState.page !== Pages.InstantReplay
    ) {
      setInstantReplayState((prev) => {
        return {
          ...prev,
          open: prev.current,
        };
      });
    }

    setAppState((prevState) => {
      return {
        ...prevState,
        page: newPage,
      };
    });
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: sidebarWidth,
      width: sidebarWidth,
    };
    setIsResizing(true);
  };

  const handleResizeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = resizeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    const width = clampSidebarWidth(
      drag.startWidth + event.clientX - drag.startX,
    );
    drag.width = width;
    onSidebarWidthChange(width, false);
  };

  const finishResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = resizeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    resizeDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setIsResizing(false);
    onSidebarWidthChange(drag.width, true);
  };

  const handleResizeKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 50 : 10;
    let nextWidth: number | undefined;

    switch (event.key) {
      case 'ArrowLeft':
        nextWidth = sidebarWidth - step;
        break;
      case 'ArrowRight':
        nextWidth = sidebarWidth + step;
        break;
      case 'Home':
        nextWidth = sidebarMinWidth;
        break;
      case 'End':
        nextWidth = sidebarMaxWidth;
        break;
      default:
        return;
    }

    event.preventDefault();
    event.stopPropagation();
    const clampedWidth = clampSidebarWidth(nextWidth);
    if (clampedWidth !== sidebarWidth) {
      onSidebarWidthChange(clampedWidth, true);
    }
  };

  const resetSidebarWidth = () => {
    onSidebarWidthChange(sidebarDefaultWidth, true);
  };

  const mythicPlusIcon = (
    <FontAwesomeIcon
      icon={faDungeon}
      style={{ width: SIDEBAR_ICON_SIZE, height: SIDEBAR_ICON_SIZE }}
    />
  );
  const raidsIcon = (
    <FontAwesomeIcon
      icon={faDragon}
      style={{ width: SIDEBAR_ICON_SIZE, height: SIDEBAR_ICON_SIZE }}
    />
  );
  const resizeLabel = getLocalePhrase(language, Phrase.ResizeSidebarTooltip);
  const generalSettingsLabel = getLocalePhrase(
    language,
    Phrase.GeneralButtonText,
  );
  const sceneSettingsLabel = getLocalePhrase(language, Phrase.SceneButtonText);

  return (
    <div
      id="side-menu"
      aria-hidden={sidebarCollapsed || undefined}
      className={cn(
        'relative h-full shrink-0',
        sidebarCollapsed ? 'hidden' : 'block',
      )}
      style={{ width: sidebarWidth }}
    >
      <div className="flex h-full w-full flex-col items-center overflow-hidden bg-background px-4 pb-2 pt-8">
        <ApplicationStatusCard
          recorderStatus={recorderStatus}
          activityStatus={activityStatus}
          error={error}
          micStatus={micStatus}
          errorReports={errorReports}
          savingStatus={savingStatus}
          config={config}
          appState={appState}
          combatLoggingStatus={combatLoggingStatus}
          setPreviewEnabled={setPreviewEnabled}
        />
        <CloudStatusCard
          appState={appState}
          setPreviewEnabled={setPreviewEnabled}
        />

        <ScrollArea
          className="w-full h-[calc(100%-80px)]"
          withScrollIndicators={false}
        >
          <>
            <Separator />
            <button
              type="button"
              aria-expanded={replayExpanded}
              aria-controls="sidebar-replay-options"
              onClick={() => setReplayExpanded((expanded) => !expanded)}
              className="flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-left text-xs font-extrabold text-foreground transition-colors hover:bg-card/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
            >
              <ChevronRight
                size={14}
                strokeWidth={2.5}
                aria-hidden="true"
                className={cn(
                  'shrink-0 transition-transform duration-150 motion-reduce:transition-none',
                  replayExpanded && 'rotate-90',
                )}
              />
              <span>
                {getLocalePhrase(language, Phrase.ReplaySectionLabel)}
              </span>
            </button>
            {replayExpanded && (
              <div
                id="sidebar-replay-options"
                className="mt-1 flex w-full flex-col gap-y-1"
              >
                <Menu
                  className="min-w-0 w-full"
                  initialValue={
                    appState.page === Pages.InstantReplay
                      ? appState.page
                      : false
                  }
                  onChange={handleChangePage}
                >
                  {renderInstantReplayTab()}
                </Menu>
                {renderSaveBufferButton()}
              </div>
            )}
            <Separator className="mb-4" />
          </>

          <Menu
            initialValue={appState.page === Pages.None ? category : false}
            onChange={handleChangeCategory}
          >
            <Menu.Label>
              {getLocalePhrase(language, Phrase.RecordingsHeading)}
            </Menu.Label>
            {renderCategoryTab(
              VideoCategory.TwoVTwo,
              <Dice2 size={SIDEBAR_ICON_SIZE} />,
            )}
            {renderCategoryTab(
              VideoCategory.ThreeVThree,
              <Dice3 size={SIDEBAR_ICON_SIZE} />,
            )}
            {renderCategoryTab(
              VideoCategory.FiveVFive,
              <Dice5 size={SIDEBAR_ICON_SIZE} />,
            )}
            {renderCategoryTab(
              VideoCategory.Skirmish,
              <Sword size={SIDEBAR_ICON_SIZE} />,
            )}
            {renderCategoryTab(
              VideoCategory.SoloShuffle,
              <Swords size={SIDEBAR_ICON_SIZE} />,
            )}
            {renderCategoryTab(VideoCategory.MythicPlus, mythicPlusIcon)}
            {renderCategoryTab(VideoCategory.Raids, raidsIcon)}
            {renderCategoryTab(
              VideoCategory.Battlegrounds,
              <Goal size={SIDEBAR_ICON_SIZE} />,
            )}
            {renderCategoryTab(
              VideoCategory.Manual,
              <HardHat size={SIDEBAR_ICON_SIZE} />,
            )}
            {renderCategoryTab(
              VideoCategory.Clips,
              <Clapperboard size={SIDEBAR_ICON_SIZE} />,
            )}
          </Menu>
        </ScrollArea>
        <div className="mt-auto w-full">
          <Separator className="mb-4" />
          <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 [&_svg]:h-[18px] [&_svg]:w-[18px]">
            <UpdateNotifier
              updateAvailable={updateAvailable}
              appState={appState}
            />
            <DiagnosticsDialog
              appState={appState}
              setPreviewEnabled={setPreviewEnabled}
            >
              <Button
                variant="ghost"
                size="icon"
                aria-label={getLocalePhrase(language, Phrase.Diagnostics)}
              >
                <FileText size={SIDEBAR_ICON_SIZE} />
              </Button>
            </DiagnosticsDialog>
            <TestButton recorderStatus={recorderStatus} appState={appState} />
            <Tooltip content={generalSettingsLabel}>
              <Button
                variant="ghost"
                size="icon"
                aria-label={generalSettingsLabel}
                aria-current={
                  appState.page === Pages.Settings ? 'page' : undefined
                }
                onClick={() => handleChangePage(Pages.Settings)}
              >
                <Cog size={SIDEBAR_ICON_SIZE} />
              </Button>
            </Tooltip>
            <Tooltip content={sceneSettingsLabel}>
              <Button
                variant="ghost"
                size="icon"
                aria-label={sceneSettingsLabel}
                aria-current={
                  appState.page === Pages.SceneEditor ? 'page' : undefined
                }
                onClick={() => handleChangePage(Pages.SceneEditor)}
              >
                <MonitorCog size={SIDEBAR_ICON_SIZE} />
              </Button>
            </Tooltip>
          </div>
          {!!appVersion && (
            <div className="w-full mt-1 flex items-center justify-center gap-1.5 font-sans text-[11px] font-bold text-foreground opacity-75">
              <span>
                {getLocalePhrase(language, Phrase.Version)} {appVersion}
              </span>
              {isFork && (
                <span
                  className="rounded-full border border-primary/40 bg-primary/15 px-1.5 py-px text-[9px] font-bold uppercase leading-none tracking-wide text-primary"
                  title="Warcraft Recorder fork build, updated from this fork"
                >
                  Fork
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      <ResizeHandle
        id="sidebar-resize-handle"
        orientation="vertical"
        active={isResizing}
        aria-label={resizeLabel}
        aria-valuemin={sidebarMinWidth}
        aria-valuemax={sidebarMaxWidth}
        aria-valuenow={sidebarWidth}
        tabIndex={0}
        title={resizeLabel}
        className="absolute right-0 top-0 z-20 translate-x-1/2"
        onPointerDown={startResize}
        onPointerMove={handleResizeMove}
        onPointerUp={finishResize}
        onPointerCancel={finishResize}
        onDoubleClick={resetSidebarWidth}
        onKeyDown={handleResizeKeyDown}
      />
    </div>
  );
};

export default SideMenu;
