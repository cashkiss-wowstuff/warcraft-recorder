import * as React from 'react';
import {
  AppState,
  DialogType,
  RendererClip,
  RendererVideo,
  StorageFilter,
} from 'main/types';
import {
  Dispatch,
  RefObject,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  LockKeyhole,
  Trash,
  LockOpen,
  CloudUpload,
  CloudDownload,
  Clapperboard,
  Copy,
  ExternalLink,
  MessageSquare,
  MessageSquareMore,
} from 'lucide-react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDiscord } from '@fortawesome/free-brands-svg-icons';
import { getLocalePhrase } from 'localisation/translations';
import { VideoCategory } from '../types/VideoCategory';
import SearchBar from './SearchBar';
import VideoMarkerToggles from './VideoMarkerToggles';
import { useSettings } from './useSettings';
import {
  findClipParent,
  getKillVideoSources,
  getVideoCategoryFilter,
  getVideoParent,
  getVideoStorageFilter,
  povDiskFirstNameSort,
} from './rendererutils';
import Separator from './components/Separator/Separator';
import { Button } from './components/Button/Button';
import VideoSelectionTable from './components/Tables/VideoSelectionTable';
import DeleteDialog from './DeleteDialog';
import MultiPovPlaybackToggles from './MultiPovPlaybackToggles';
import VideoFilter from './VideoFilter';
import { Resizable, ResizeCallback } from 're-resizable';
import { Direction } from 're-resizable/lib/resizer';
import VideoPlayer, { VideoPlayerRef } from './VideoPlayer';
import { FilterLabel } from './components/Label/Label';
import { ResizeHandle } from './components/ResizeHandle/ResizeHandle';
import useVideoSelectionTable from './components/Tables/useVideoSelectionTable';
import { Tooltip } from './components/Tooltip/Tooltip';
import DateRangePicker from './DateRangePicker';
import StorageFilterToggle from './StorageFilterToggle';
import VideoCorrelator from './VideoCorrelator';
import { Phrase } from 'localisation/phrases';
import BulkTransferDialog from './BulkTransferDialog';
import VideoChatDialog from './VideoChatDialog';
import LockDialog from './LockDialog';
import TagDialog from './TagDialog';
import KillVideoDialog from './components/KillVideo/KillVideoDialog';
import useVideoActions from './useVideoActions';
import CircularProgress from '@mui/material/CircularProgress';
import type { CueSurfaceControls } from './cueJump';
import type { RowContextMenuAction } from './components/Tables/RowContextMenu';
import {
  copyClipToClipboard,
  isLocalCopyClip,
  uploadClipToDiscord,
} from './clipActions';
import { isLocalDiscordClip } from './discord';

interface IProps {
  category: VideoCategory;
  videoState: RendererVideo[];
  setVideoState: Dispatch<SetStateAction<RendererVideo[]>>;
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
  persistentProgressRef: RefObject<number>;
  playerHeightRef: RefObject<number>;
  cue?: CueSurfaceControls;
}

/**
 * A page representing a video category.
 */
const CategoryPage = (props: IProps) => {
  const {
    category,
    videoState,
    setVideoState,
    appState,
    setAppState,
    persistentProgressRef,
    playerHeightRef,
    cue,
  } = props;

  const {
    selectedVideos,
    videoFilterTags,
    language,
    dateRangeFilter,
    cloudStatus,
    storageFilter,
    chatOpen,
  } = appState;

  const { write, del } = cloudStatus;
  const { run, isPending } = useVideoActions(setVideoState, language);
  const [config, setConfig] = useSettings();
  const [dialog, setDialog] = useState<DialogType>(DialogType.NONE);

  const setLockDialog = (open: boolean) =>
    setDialog(open ? DialogType.LOCK : DialogType.NONE);

  const setTagDialog = (open: boolean) =>
    setDialog(open ? DialogType.TAG : DialogType.NONE);

  const setDeleteDialog = (open: boolean) =>
    setDialog(open ? DialogType.DELETE : DialogType.NONE);

  const setKillVideoDialog = (open: boolean) =>
    setDialog(open ? DialogType.KILL : DialogType.NONE);

  const [lockDialogVideoTargetId, setLockDialogVideoTargetId] = useState<
    string | null
  >(null);

  const [tagDialogVideoTargetId, setTagDialogVideoTargetId] = useState<
    string | null
  >(null);

  const [killDialogVideoTargetId, setKillDialogVideoTargetId] = useState<
    string | null
  >(null);
  const [deleteDialogTargetIds, setDeleteDialogTargetIds] = useState<string[]>(
    [],
  );
  const [isResizingPlayer, setIsResizingPlayer] = useState(false);
  const [viewpointsOpen, setViewpointsOpen] = useState(false);
  const [, setPlayerResizeTick] = useState(0);

  // The category state, recalculated only when required.
  const categoryState = useMemo<RendererVideo[]>(() => {
    const categoryFilter = getVideoCategoryFilter(category);
    return videoState.filter(categoryFilter);
  }, [videoState, category]);

  // Filter by storage type before we apply grouping.
  const correlatedState = useMemo(() => {
    const storageFilterFn = getVideoStorageFilter(storageFilter);
    const storageFilteredState = categoryState.filter(storageFilterFn);
    return VideoCorrelator.correlate(storageFilteredState);
  }, [categoryState, storageFilter]);

  // Now apply filtering based on search tags and date range. Build a lookup
  // map here for efficient finding of the parent row of a video, which is a
  // generally useful thing to have for downstream components.
  const { filteredState, parentLookupMap } = useMemo(() => {
    const queryFilter = (rv: RendererVideo) =>
      new VideoFilter(rv, videoFilterTags, dateRangeFilter, language).filter();

    const filteredState = correlatedState.filter(queryFilter);
    const parentLookupMap = new Map<string, RendererVideo>();

    for (let i = 0; i < filteredState.length; i++) {
      const parent = filteredState[i];
      parentLookupMap.set(parent.uniqueId, parent);

      for (let j = 0; j < parent.multiPov.length; j++) {
        const child = parent.multiPov[j];
        parentLookupMap.set(child.uniqueId, parent);
      }
    }

    return { filteredState, parentLookupMap };
  }, [correlatedState, dateRangeFilter, videoFilterTags, language]);

  // Tanstack table relies on stable references, so while we have the React
  // compiler enabled we still need useCallback here or weird stuff will happen.
  const getClipParent = useCallback(
    (clip: RendererClip) => {
      return findClipParent(clip, videoState);
    },
    [videoState],
  );

  const goToClipParent = useCallback(
    (clip: RendererClip) => {
      const parent = getClipParent(clip);

      if (parent) {
        persistentProgressRef.current =
          clip.parentVideoOffset && clip.parentVideoOffset > 0
            ? clip.parentVideoOffset
            : 0;

        setAppState((prevState) => ({
          ...prevState,
          category: parent.category,
          selectedVideos: [parent],
          multiPlayerMode: false,
          playing: false,
          videoFilterTags: [],
          storageFilter: StorageFilter.DISK,
          dateRangeFilter: {
            startDate: null,
            endDate: null,
          },
        }));
      }
    },
    [getClipParent, persistentProgressRef, setAppState],
  );

  const table = useVideoSelectionTable(
    filteredState,
    parentLookupMap,
    appState,
    setAppState,
  );

  const getRowActions = (video: RendererVideo): RowContextMenuAction[] => {
    const group = [video, ...video.multiPov];
    const isGroup = group.length > 1;
    const allProtected = group.every((v) => v.isProtected);
    const lock = !allProtected;
    const lockNoPermission = isGroup
      ? false
      : (!write && Boolean(video.cloud)) ||
        (!del && Boolean(video.cloud) && video.isProtected);
    const lockPending = isPending(isGroup ? group : [video]);
    const foundTag = group.map((v) => v.tag).find((t) => t);
    const tagNoPermission = !isGroup && !write && Boolean(video.cloud);
    const tagTitle = foundTag
      ? foundTag.length > 50
        ? `${foundTag.slice(0, 50)}...`
        : foundTag
      : getLocalePhrase(language, Phrase.TagButtonTooltip);
    const sources = getKillVideoSources(group);
    const killDisabled = sources.length < 2;
    const deleteNoPermission = !del && group.some((v) => v.cloud);

    const clipActions: RowContextMenuAction[] = [];

    if (video.category === VideoCategory.Clips) {
      const clip = video as RendererClip;
      const sourceDisabled = getClipParent(clip) === undefined;
      const copyDisabled = !isLocalCopyClip(clip);
      const discordDisabled = !isLocalDiscordClip(clip);

      const copyLabel = getLocalePhrase(language, Phrase.CopyClipTooltip);
      const sourceLabel = getLocalePhrase(language, Phrase.ClipSourceTooltip);
      const discordLabel = getLocalePhrase(
        language,
        Phrase.DiscordUploadTooltip,
      );

      clipActions.push(
        {
          key: 'copy-clip',
          label: copyLabel,
          icon: <Copy size={14} aria-hidden="true" />,
          disabled: copyDisabled,
          title: copyDisabled
            ? getLocalePhrase(language, Phrase.CopyClipUnavailableTooltip)
            : copyLabel,
          onSelect: () => {
            void copyClipToClipboard(clip);
          },
        },
        {
          key: 'go-to-source',
          label: sourceLabel,
          icon: <ExternalLink size={14} aria-hidden="true" />,
          disabled: sourceDisabled,
          title: sourceDisabled
            ? getLocalePhrase(language, Phrase.ClipSourceUnavailableTooltip)
            : sourceLabel,
          onSelect: () => goToClipParent(clip),
        },
        {
          key: 'upload-to-discord',
          label: discordLabel,
          icon: (
            <FontAwesomeIcon
              icon={faDiscord}
              className="h-3.5 w-3.5"
              aria-hidden="true"
            />
          ),
          disabled: discordDisabled,
          title: discordDisabled
            ? getLocalePhrase(language, Phrase.DiscordUploadUnavailableTooltip)
            : discordLabel,
          onSelect: () => {
            void uploadClipToDiscord(clip);
          },
        },
      );
    }

    return [
      ...clipActions,
      {
        key: 'lock',
        label: getLocalePhrase(
          language,
          lock ? Phrase.StarSelected : Phrase.UnstarSelected,
        ),
        icon: lock ? (
          <LockKeyhole size={14} aria-hidden="true" />
        ) : (
          <LockOpen size={14} aria-hidden="true" />
        ),
        disabled: lockNoPermission || lockPending,
        title: lockNoPermission
          ? getLocalePhrase(language, Phrase.GuildNoPermission)
          : undefined,
        onSelect: () => {
          if (isGroup) {
            setLockDialogVideoTargetId(video.uniqueId);
            setDialog(DialogType.LOCK);
          } else {
            run({ type: 'protect', value: lock }, [video]);
          }
        },
      },
      {
        key: 'tag',
        label: getLocalePhrase(language, Phrase.TableHeaderTag),
        icon: foundTag ? (
          <MessageSquareMore size={14} aria-hidden="true" />
        ) : (
          <MessageSquare size={14} aria-hidden="true" />
        ),
        disabled: tagNoPermission,
        title: tagNoPermission
          ? getLocalePhrase(language, Phrase.GuildNoPermission)
          : tagTitle,
        onSelect: () => {
          setTagDialogVideoTargetId(video.uniqueId);
          setDialog(DialogType.TAG);
        },
      },
      {
        key: 'video-editor',
        label: getLocalePhrase(language, Phrase.KillVideoCreatorTitle),
        icon: <Clapperboard size={14} aria-hidden="true" />,
        disabled: killDisabled,
        title: getLocalePhrase(
          language,
          killDisabled
            ? Phrase.KillVideoCreatorTooltipNotEnoughPov
            : Phrase.KillVideoCreatorTooltip,
        ),
        onSelect: () => {
          setKillDialogVideoTargetId(video.uniqueId);
          setDialog(DialogType.KILL);
        },
      },
      {
        key: 'delete',
        label: getLocalePhrase(language, Phrase.DeleteButtonTooltip),
        icon: <Trash size={14} aria-hidden="true" />,
        disabled: deleteNoPermission,
        title: deleteNoPermission
          ? getLocalePhrase(language, Phrase.GuildNoPermission)
          : getLocalePhrase(language, Phrase.DeleteButtonTooltip),
        variant: 'destructive',
        onSelect: () => {
          setDeleteDialogTargetIds([video.uniqueId]);
          setDialog(DialogType.DELETE);
        },
      },
    ];
  };

  const selectedRows = table.getSelectedRowModel().rows;
  const activeParentVideo =
    selectedRows[0]?.original ?? filteredState[0] ?? undefined;

  // Only try to find a chat video if we have a video with cloud storage,
  // a start time and a hash, else we cannot find the chat correlator.
  const chatVideo = activeParentVideo
    ? [activeParentVideo, ...activeParentVideo.multiPov].find(
        (rv) => rv.cloud && rv.uniqueHash && rv.start,
      )
    : undefined;

  const haveVideos = categoryState.length > 0;
  const isClips = category === VideoCategory.Clips;

  // Handle to reset the video player height.
  const resizableRef = useRef<Resizable>(null);
  const videoPlayerRef = useRef<VideoPlayerRef>(null);

  useEffect(() => {
    const handleWindowResize = () => {
      if (!resizableRef.current) {
        // Could on only happen if we're resizing in the
        // middle of the initial mount.
        return;
      }

      // 96px = 32 (top bar) + 40 (video controls) + 24 (grip)
      if (playerHeightRef.current + 96 > window.innerHeight) {
        // The video is bigger than the window. Reset it
        // to the original size. Could probably check that
        // 500 is smaller than the window but who resizes
        // their window to be smaller than 500px?
        resizableRef.current.updateSize({ height: 500 });
        playerHeightRef.current = 500;
      }
    };

    window.addEventListener('resize', handleWindowResize);

    return () => {
      window.removeEventListener('resize', handleWindowResize);
    };
  }, [playerHeightRef]);

  /**
   * Handle a resize event.
   */
  const onResize: ResizeCallback = (
    event: MouseEvent | TouchEvent,
    direction: Direction,
    element: HTMLElement,
  ) => {
    const height = element.clientHeight;
    playerHeightRef.current = height;
  };

  /**
   * Render the video player. Safe to assume we have videos at this point
   * as we don't call this if haveVideos isn't true.
   *
   * If there is no selected videos (because we've just launched, or just
   * changed category) then just play the first video in the table.
   */
  const getVideoPlayer = () => {
    const toShow = filteredState[0] ? filteredState[0] : categoryState[0];
    const povs = [toShow, ...toShow.multiPov].sort(povDiskFirstNameSort);

    const videosToPlay =
      selectedVideos.length > 0 ? selectedVideos : povs.slice(0, 1);

    const resizeLabel = getLocalePhrase(language, Phrase.ResizePlayerTooltip);
    const minPlayerHeight = 160;
    const maxPlayerHeight = Math.max(minPlayerHeight, window.innerHeight - 96);

    const applyPlayerHeight = (height: number) => {
      const clamped = Math.min(
        maxPlayerHeight,
        Math.max(minPlayerHeight, Math.round(height)),
      );

      if (clamped === playerHeightRef.current) {
        return;
      }

      playerHeightRef.current = clamped;
      resizableRef.current?.updateSize({ height: clamped });
      setPlayerResizeTick((tick) => tick + 1);
    };

    const handlePlayerResizeKeyDown = (
      event: React.KeyboardEvent<HTMLDivElement>,
    ) => {
      const step = event.shiftKey ? 50 : 10;
      let nextHeight: number | undefined;

      switch (event.key) {
        case 'ArrowUp':
          nextHeight = playerHeightRef.current - step;
          break;
        case 'ArrowDown':
          nextHeight = playerHeightRef.current + step;
          break;
        case 'Home':
          nextHeight = minPlayerHeight;
          break;
        case 'End':
          nextHeight = maxPlayerHeight;
          break;
        default:
          return;
      }

      event.preventDefault();
      event.stopPropagation();
      applyPlayerHeight(nextHeight);
    };

    const resetPlayerHeight = () => {
      applyPlayerHeight(500);
    };

    return (
      <Resizable
        ref={resizableRef}
        defaultSize={{
          height: `${playerHeightRef.current}px`,
          width: '100%',
        }}
        enable={{
          top: false,
          right: false,
          bottom: true,
          left: false,
          topRight: false,
          bottomRight: false,
          bottomLeft: false,
          topLeft: false,
        }}
        bounds="parent"
        minHeight={minPlayerHeight}
        onResize={onResize}
        onResizeStart={() => setIsResizingPlayer(true)}
        onResizeStop={() => {
          setIsResizingPlayer(false);
          setPlayerResizeTick((tick) => tick + 1);
        }}
        handleStyles={{
          bottom: {
            width: '100%',
            left: 0,
            top: 'auto',
            height: '6px',
            bottom: '-3px',
            position: 'absolute',
            zIndex: 30,
          },
        }}
        handleComponent={{
          bottom: (
            <ResizeHandle
              orientation="horizontal"
              active={isResizingPlayer}
              aria-label={resizeLabel}
              aria-valuemin={minPlayerHeight}
              aria-valuemax={maxPlayerHeight}
              aria-valuenow={Math.round(playerHeightRef.current)}
              tabIndex={0}
              title={resizeLabel}
              onKeyDown={handlePlayerResizeKeyDown}
              onDoubleClick={resetPlayerHeight}
            />
          ),
        }}
      >
        <VideoPlayer
          ref={videoPlayerRef}
          instantReplay={null}
          key={videosToPlay.map((rv) => rv.videoName + rv.cloud).join(', ')}
          videos={videosToPlay}
          filteredState={filteredState}
          persistentProgressRef={persistentProgressRef}
          config={config}
          appState={appState}
          setAppState={setAppState}
          cue={cue}
          viewpointVideo={activeParentVideo}
          viewpointsOpen={viewpointsOpen}
          onViewpointsOpenChange={setViewpointsOpen}
          onOpenChat={() =>
            setAppState((prev) => ({ ...prev, chatOpen: true }))
          }
        />
      </Resizable>
    );
  };

  const getAllSelectedViewpoints = () => {
    const { rows } = table.getSelectedRowModel();

    if (rows.length > 0) {
      const parents = rows.map((r) => r.original);
      const children = parents.flatMap((v) => v.multiPov);
      return parents.concat(children);
    }

    const first = filteredState[0] ? filteredState[0] : categoryState[0];
    return [first, ...first.multiPov];
  };

  const getVideoSelection = () => {
    const selectedRows = table.getSelectedRowModel().rows;
    const selectedViewpoints = getAllSelectedViewpoints();

    // We don't want multi player mode to be accessible if there isn't
    // multiple viewpoints, so check for that. Important to filter by
    // unique name here so we don't allow multi player mode for two
    // identical videos with different storage (i.e. disk/cloud).
    //
    // Handle the case where no row is selected yet but we do have atleast
    // an entry in the video selection table so default to the first to
    // decide if we can do multi player mode or not.
    //
    // The dedup function here removes videos with matching names, but
    // possibly alternative storage. We don't want to load a disk and cloud
    // pov of the same video.
    const dedup = (rv: RendererVideo, idx: number, arr: RendererVideo[]) =>
      arr.findIndex((i) => i.videoName === rv.videoName) === idx;

    const selectedRow = selectedRows[0];

    const multiPlayerOpts = (
      selectedRow
        ? [selectedRow.original, ...selectedRow.original.multiPov]
        : filteredState[0]
          ? [filteredState[0], ...filteredState[0].multiPov]
          : [categoryState[0], ...categoryState[0].multiPov]
    )
      .sort(povDiskFirstNameSort)
      .filter(dedup);

    const names = multiPlayerOpts.map((rv) => rv.videoName);
    const unique = [...new Set(names)];
    const allowMultiPlayer = unique.length > 1;

    const renderBulkLockButton = () => {
      const toLock = selectedViewpoints;

      // If any videos in our selection are not protected, then the button's
      // action is to lock.
      const lock = !toLock.every((v) => v.isProtected);

      // Disable the lock button if there are no selected viewpoints, if we
      // don't have write permissions, or if the action is to unlock and we
      // don't have delete permissions.
      const noPermission =
        (!write && toLock.some((v) => v.cloud)) || // Some in the selection are cloud videos and no write permission.
        (!del && !lock && toLock.some((v) => v.cloud)); // Some in the selection are locked cloud videos no delete permission.

      const pending = isPending(toLock);
      const disabled = noPermission || toLock.length < 1 || pending;
      const icon = lock ? <LockKeyhole size={13} /> : <LockOpen size={13} />;

      let tooltip = '';

      if (noPermission) {
        tooltip = getLocalePhrase(language, Phrase.GuildNoPermission);
      } else if (lock) {
        tooltip = getLocalePhrase(language, Phrase.StarSelected);
      } else {
        tooltip = getLocalePhrase(language, Phrase.UnstarSelected);
      }

      return (
        <Tooltip content={tooltip}>
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() => run({ type: 'protect', value: lock }, toLock)}
              aria-label={getLocalePhrase(
                language,
                lock ? Phrase.StarSelected : Phrase.UnstarSelected,
              )}
              className={bulkButtonClass}
            >
              {pending ? (
                <CircularProgress color="inherit" size={12} />
              ) : (
                <span aria-hidden="true">{icon}</span>
              )}
            </Button>
          </div>
        </Tooltip>
      );
    };

    const renderBulkDeleteButton = () => {
      const toDelete = selectedViewpoints;
      const noPermission = !del && toDelete.some((v) => v.cloud);
      const disabled = toDelete.length < 1 || noPermission;

      const tooltip = noPermission
        ? getLocalePhrase(language, Phrase.GuildNoPermission)
        : getLocalePhrase(language, Phrase.BulkDeleteButtonTooltip);

      // Only want to pass the parent IDs into the delete dialog.
      const ids = [
        ...new Set(
          toDelete
            .map((rv) => rv.uniqueId)
            .map((id) => getVideoParent(id, parentLookupMap))
            .filter((rv): rv is RendererVideo => Boolean(rv))
            .map((rv) => rv.uniqueId),
        ),
      ];

      return (
        <Tooltip content={tooltip}>
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={disabled}
              aria-label={getLocalePhrase(language, Phrase.DeleteButtonTooltip)}
              className={bulkButtonClass}
              onClick={() => {
                setDeleteDialogTargetIds(ids);
                setDialog(DialogType.DELETE);
              }}
            >
              <Trash size={13} aria-hidden="true" />
            </Button>
          </div>
        </Tooltip>
      );
    };

    const renderBulkTransferButton = (upload: boolean) => {
      const toTransfer = selectedViewpoints
        .filter((rv) => rv.cloud === !upload)
        .filter(
          (rv) =>
            selectedViewpoints.filter((v) => v.videoName === rv.videoName)
              .length < 2, // If we have 2 or more viewpoints with the same name then one must be disk and one cloud.
        );

      const noPermission = upload && !write;

      const disabled =
        storageFilter !== StorageFilter.BOTH ||
        toTransfer.length < 1 ||
        noPermission ||
        !cloudStatus.authorized;

      let tooltip = upload
        ? getLocalePhrase(language, Phrase.BulkUploadButtonTooltip)
        : getLocalePhrase(language, Phrase.BulkDownloadButtonTooltip);

      if (storageFilter !== StorageFilter.BOTH) {
        tooltip = getLocalePhrase(language, Phrase.DisabledDueToFilter);
      } else if (noPermission) {
        tooltip = getLocalePhrase(language, Phrase.GuildNoPermission);
      }

      const icon = upload ? (
        <CloudUpload size={13} />
      ) : (
        <CloudDownload size={13} />
      );

      return (
        <Tooltip content={tooltip}>
          <div>
            <BulkTransferDialog
              key={toTransfer.map((v) => v.videoName).join(',')} // Forces a remount on selection change.
              inScope={toTransfer}
              appState={appState}
              upload={upload}
            >
              <Button
                variant="secondary"
                size="sm"
                disabled={disabled}
                aria-label={getLocalePhrase(
                  language,
                  upload
                    ? Phrase.UploadButtonTooltip
                    : Phrase.DownloadButtonTooltip,
                )}
                className={bulkButtonClass}
              >
                <span aria-hidden="true">{icon}</span>
              </Button>
            </BulkTransferDialog>
          </div>
        </Tooltip>
      );
    };

    const renderSelectionLabel = () => {
      const { language } = appState;
      let text = getLocalePhrase(language, Phrase.Selection);

      if (selectedRows.length > 1) {
        text += ` (${selectedRows.length})`;
      }

      if (!config.cloudStorage || (write && del)) {
        // Cloud storage if off, or we have full permission. No need
        // to render the disk only switch.
        return <FilterLabel>{text}</FilterLabel>;
      }

      return <FilterLabel>{text}</FilterLabel>;
    };

    const bulkButtonClass =
      'h-6 w-6 border border-popover-border/60 bg-card p-0 text-foreground-lighter shadow-sm hover:border-popover-border hover:bg-secondary hover:text-popover-foreground';

    return (
      <>
        <div className="relative z-20 flex w-full flex-wrap items-end gap-x-2 gap-y-1 border-y border-video-border/70 bg-background px-4 py-0.5">
          <div className="flex shrink-0 flex-col">
            {renderSelectionLabel()}
            <div className="flex h-6 items-center gap-x-1">
              {config.cloudUpload && renderBulkTransferButton(true)}
              {config.cloudStorage && renderBulkTransferButton(false)}
              {renderBulkLockButton()}
              {renderBulkDeleteButton()}
            </div>
          </div>

          <div className="flex min-w-[260px] flex-[2] items-end gap-x-1.5">
            <div className="min-w-[180px] flex-1">
              <SearchBar
                key={category}
                appState={appState}
                setAppState={setAppState}
                filteredState={filteredState}
              />
            </div>
            <div className="shrink-0">
              <FilterLabel htmlFor="date-filter">
                {getLocalePhrase(language, Phrase.DateFilter)}
              </FilterLabel>
              <DateRangePicker appState={appState} setAppState={setAppState} />
            </div>
            <div className="shrink-0">
              <FilterLabel>
                {getLocalePhrase(language, Phrase.StorageFilterLabel)}
              </FilterLabel>
              <StorageFilterToggle
                categoryState={categoryState}
                appState={appState}
                setAppState={setAppState}
              />
            </div>
          </div>

          <div className="ml-auto flex shrink-0 items-end gap-x-2">
            <MultiPovPlaybackToggles
              appState={appState}
              setAppState={setAppState}
              allowMultiPlayer={allowMultiPlayer}
              opts={multiPlayerOpts}
            />
            {!isClips && (
              <VideoMarkerToggles
                category={category}
                config={config}
                setConfig={setConfig}
                appState={appState}
              />
            )}
          </div>
        </div>
        <div className="w-full h-full overflow-hidden">
          <LockDialog
            open={dialog === DialogType.LOCK}
            onOpenChange={setLockDialog}
            targetVideoId={lockDialogVideoTargetId}
            parentLookupMap={parentLookupMap}
            setVideoState={setVideoState}
            language={language}
            cloudStatus={cloudStatus}
          />
          <TagDialog
            open={dialog === DialogType.TAG}
            onOpenChange={setTagDialog}
            targetVideoId={tagDialogVideoTargetId}
            parentLookupMap={parentLookupMap}
            setVideoState={setVideoState}
            language={language}
            cloudStatus={cloudStatus}
          />
          <KillVideoDialog
            open={dialog === DialogType.KILL}
            onOpenChange={setKillVideoDialog}
            targetVideoId={killDialogVideoTargetId}
            parentLookupMap={parentLookupMap}
            language={language}
          />
          <DeleteDialog
            open={dialog === DialogType.DELETE}
            onOpenChange={setDeleteDialog}
            targetVideoIds={deleteDialogTargetIds}
            parentLookupMap={parentLookupMap}
            setVideoState={setVideoState}
            language={language}
            appState={appState}
          />
          <VideoSelectionTable
            table={table}
            appState={appState}
            setAppState={setAppState}
            persistentProgressRef={persistentProgressRef}
            dialogOpen={dialog !== DialogType.NONE}
            getRowActions={getRowActions}
          />
        </div>
      </>
    );
  };

  const openSetupInstructions = () => {
    window.electron.ipcRenderer.sendMessage('openURL', [
      'https://www.warcraftrecorder.com/setup',
    ]);
  };

  const renderFirstTimeUserPrompt = () => {
    return (
      <div className="flex items-center justify-center flex-col w-1/2 h-1/2 text-center font-sans text-foreground gap-y-6">
        <h1 className="text-xl font-bold">
          {getLocalePhrase(language, Phrase.NoVideosSaved)}
        </h1>
        <Separator className="my-2" />
        <h2 className="text-foreground font-sans text-lg">
          {getLocalePhrase(language, Phrase.FirstTimeHere)}
        </h2>
        <Button onClick={openSetupInstructions}>
          {getLocalePhrase(language, Phrase.SetupInstructions)}
        </Button>
      </div>
    );
  };

  const renderFirstTimeClipPrompt = () => {
    return (
      <div className="flex items-center justify-center flex-col w-1/2 h-1/2 text-center font-sans text-foreground gap-y-6">
        <h1 className="text-xl font-bold">
          {getLocalePhrase(language, Phrase.NoClipsSaved)}
        </h1>
        <Separator className="my-2" />
        <h2 className="text-foreground font-sans text-lg">
          {getLocalePhrase(language, Phrase.ClipsDisplayedHere)}
        </h2>
      </div>
    );
  };

  const renderVideoPage = () => {
    return (
      <div className="flex flex-col h-full w-full bg-background-higher pt-[32px]">
        {getVideoPlayer()}
        {getVideoSelection()}
        <VideoChatDialog
          open={chatOpen}
          onOpenChange={(open) =>
            setAppState((prev) => ({ ...prev, chatOpen: open }))
          }
          video={chatVideo}
          config={config}
          setConfig={setConfig}
          language={language}
          deletePermissions={del}
          videoPlayerRef={videoPlayerRef}
        />
      </div>
    );
  };

  if (haveVideos) {
    return renderVideoPage();
  }

  return (
    <div className="flex flex-col items-center justify-center h-full w-full bg-background-higher pt-[32px]">
      {isClips && renderFirstTimeClipPrompt()}
      {!isClips && renderFirstTimeUserPrompt()}
    </div>
  );
};

export default CategoryPage;
