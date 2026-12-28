import { CellContext, stockFeatures } from '@tanstack/react-table';
import { Flavour, RendererVideo } from 'main/types';
import {
  getVideoResultText,
  getResultColor,
  getFormattedDuration,
  dateToHumanReadable,
  countUniqueViewpoints,
  getPlayerClass,
  getPlayerName,
  getPlayerSpecID,
  getWoWClassColor,
  povDiskFirstNameSort,
  getActivityName,
  getEncounterName,
  isManualUtil,
} from 'renderer/rendererutils';
import { Box } from '@mui/material';
import { affixImages, classImages, specImages } from 'renderer/images';
import { Language, Phrase } from 'localisation/phrases';
import { Tooltip } from '../Tooltip/Tooltip';
import { getLocalePhrase } from 'localisation/translations';
import {
  LockKeyhole,
  LockOpen,
  MessageSquare,
  MessageSquareMore,
} from 'lucide-react';
import { ReactNode } from 'react';
import { dungeonAffixesById } from 'main/constants';
import wcrIcon from '../../../../assets/icon/small-icon.png';
import SaveIcon from '@mui/icons-material/Save';
import CloudIcon from '@mui/icons-material/Cloud';

export const populateResultCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const video = info.getValue() as RendererVideo;
  const resultText = getVideoResultText(video, language);
  const resultColor = getResultColor(video);

  return (
    <span
      className="font-sans text-[13px] font-semibold tabular-nums text-shadow-instance"
      style={{ color: resultColor }}
    >
      {resultText}
    </span>
  );
};

export const populateDurationCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const rawValue = info.getValue() as RendererVideo;
  return (
    <span className="tabular-nums text-foreground-lighter">
      {getFormattedDuration(rawValue)}
    </span>
  );
};

export const populateEncounterNameCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const encounter = getEncounterName(info.row.original);
  return (
    <div
      className="truncate font-medium text-popover-foreground"
      title={encounter}
    >
      {encounter}
    </div>
  );
};

export const populateMapCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const map = info.getValue() as string;
  return (
    <div className="truncate text-foreground-lighter" title={map}>
      {map}
    </div>
  );
};

export const populateDateCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const date = info.getValue() as Date;
  const formatted = dateToHumanReadable(date);
  return (
    <div
      className="truncate tabular-nums text-foreground-lighter"
      title={formatted}
    >
      {formatted}
    </div>
  );
};

export const populateActivityCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const video = info.getValue() as RendererVideo;
  const activity = getActivityName(video, language);
  return (
    <div className="truncate text-foreground-lighter" title={activity}>
      {activity}
    </div>
  );
};

export const populateLevelCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const video = info.getValue() as RendererVideo;
  return `+${video.keystoneLevel || video.level || 0}`;
};

export const populateAffixesCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const video = info.getValue() as RendererVideo;

  const renderAffix = (id: number) => {
    const affixName = dungeonAffixesById[id];
    const affixImage = affixImages[id as keyof typeof affixImages];

    return (
      <Tooltip content={affixName} key={affixName}>
        <Box
          key={affixName}
          component="img"
          src={affixImage}
          sx={{
            height: '25px',
            width: '25px',
            border: '1px solid black',
            borderRadius: '15%',
            boxSizing: 'border-box',
            objectFit: 'cover',
          }}
        />
      </Tooltip>
    );
  };

  if (!video.affixes) {
    return <></>;
  }

  return (
    <div className="flex items-center gap-0.5">
      {video.affixes.sort().map(renderAffix)}
    </div>
  );
};

export const populateViewpointCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const video = info.getValue() as RendererVideo;
  const count = countUniqueViewpoints(video);

  // Prioritize the any videos with a disk copy as that's likely to be the
  // local users viewpoint so most relevant to them.
  const povs = [video, ...video.multiPov].sort(povDiskFirstNameSort);
  const first = povs[0];

  const { player } = first;

  if (!player || !player._specID) {
    // We don't have enough to render a spec icon and name, e.g. a manual
    // recording or advanced combat logging is disabled.
    if (count > 1) {
      // Still useful to know there are multiple viewpoints.
      return (
        <span className="tabular-nums text-foreground-lighter">{count}</span>
      );
    }

    // Manual recordings never have log data, so only suggest checking
    // advanced combat logging for activities that should have had it.
    let tooltip = getLocalePhrase(language, Phrase.ViewpointNoLogDataTooltip);

    if (!isManualUtil(video)) {
      tooltip += ` ${getLocalePhrase(language, Phrase.ViewpointNoLogDataCheckAdvancedLogging)}`;
    }

    return (
      <Tooltip content={tooltip}>
        <div className="truncate text-foreground-lighter">
          {getLocalePhrase(language, Phrase.ViewpointNoLogData)}
        </div>
      </Tooltip>
    );
  }

  const playerClass = getPlayerClass(first);
  let playerName = getPlayerName(first);
  let playerClassColor = getWoWClassColor(playerClass);

  let specIcon;

  if (video.flavour === Flavour.Forever) {
    specIcon = classImages[playerClass];
  } else {
    const playerSpecID = getPlayerSpecID(first);
    specIcon = specImages[playerSpecID as keyof typeof specImages];
  }

  if (playerName === 'WCR Multipov Name') {
    playerName = 'Multi-viewpoint';
    playerClassColor = '#bb4420';
    specIcon = wcrIcon;
  }

  const renderSpecAndName = () => {
    return (
      <>
        <Box
          key={player._GUID}
          component="img"
          src={specIcon}
          className="bg-background-higher shrink-0"
          sx={{
            display: 'flex',
            height: '22px',
            width: '22px',
            border: '1px solid black',
            borderRadius: '15%',
            boxSizing: 'border-box',
            objectFit: 'cover',
          }}
        />
        <span
          className="min-w-0 truncate font-sans text-[13px] font-semibold leading-5 text-shadow-instance"
          style={{ color: playerClassColor }}
        >
          {playerName}
        </span>
      </>
    );
  };

  const renderRemainingCount = () => {
    if (count > 1) {
      return (
        <span className="shrink-0 text-[11px] font-medium tabular-nums text-foreground-lighter">
          {`+${count - 1}`}
        </span>
      );
    }
    return <></>;
  };

  return (
    <div className="flex min-w-0 items-center gap-1.5 truncate">
      {renderSpecAndName()}
      {renderRemainingCount()}
    </div>
  );
};

export const populateTagCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const { row } = ctx;
  const { tag } = row.original;

  const icon = tag ? (
    <MessageSquareMore size={18} />
  ) : (
    <MessageSquare size={18} />
  );

  return <div className="flex justify-center items-center">{icon}</div>;
};

export const populateStorageCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const { row } = ctx;
  const { cloud } = row.original;

  const icon = cloud ? (
    <CloudIcon
      sx={{
        height: '18px',
        width: '18px',
        color: 'white',
        opacity: 0.65,
        marginBottom: '3px',
      }}
    />
  ) : (
    <SaveIcon
      sx={{
        height: '18px',
        width: '18px',
        color: 'white',
        opacity: 0.65,
        marginBottom: '3px',
      }}
    />
  );

  return <div className="flex justify-center items-center">{icon}</div>;
};

export const populatePlayerCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const video = info.getValue() as RendererVideo;
  const { player } = video;

  if (!player || !player._specID) {
    const label = isManualUtil(video)
      ? Phrase.VideoCategoryManualLabel
      : Phrase.Unknown;

    return (
      <div className="truncate text-[13px] text-foreground-lighter">
        {getLocalePhrase(language, label)}
      </div>
    );
  }

  const playerClass = getPlayerClass(video);
  const playerName = getPlayerName(video);
  const playerClassColor = getWoWClassColor(playerClass);

  let specIcon;

  if (video.flavour === Flavour.Forever) {
    specIcon = classImages[playerClass];
  } else {
    const playerSpecID = getPlayerSpecID(video);
    specIcon = specImages[playerSpecID as keyof typeof specImages];
  }

  const renderSpecAndName = () => {
    return (
      <div className="flex min-w-0 items-center pl-2">
        <Box
          component="img"
          src={specIcon}
          className="bg-background-higher shrink-0"
          sx={{
            height: '22px',
            width: '22px',
            border: '1px solid black',
            borderRadius: '15%',
            boxSizing: 'border-box',
            objectFit: 'cover',
          }}
        />

        <span
          className="mx-1 min-w-0 truncate font-sans text-[13px] font-semibold leading-5 text-shadow-instance"
          style={{ color: playerClassColor }}
        >
          {playerName}
        </span>
      </div>
    );
  };

  return <div className="flex min-w-0 truncate">{renderSpecAndName()}</div>;
};

export const populateTagStatusCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const { row } = info;
  const { tag } = row.original;
  const text = tag ? tag : getLocalePhrase(language, Phrase.NoCustomTag);
  return (
    <div
      className="mx-2 truncate text-[13px] text-foreground-lighter"
      title={text}
    >
      {text}
    </div>
  );
};

export const populateLockCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
) => {
  const video = ctx.getValue() as RendererVideo;
  const { isProtected } = video;

  const icon = isProtected ? <LockKeyhole size={18} /> : <LockOpen size={18} />;

  return <div className="flex justify-center items-center">{icon}</div>;
};

/**
 * An icon followed by a muted text label, as used in the dialog tables.
 */
export const populateLabelledIconCell = (icon: ReactNode, label: string) => (
  <div className="flex items-center gap-2 text-[13px] text-foreground-lighter">
    {icon}
    <span>{label}</span>
  </div>
);

export const populateLockLabelCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) =>
  populateLabelledIconCell(
    populateLockCell(ctx),
    getLocalePhrase(
      language,
      ctx.row.original.isProtected ? Phrase.Locked : Phrase.Unlocked,
    ),
  );

export const populateStorageLabelCell = (
  ctx: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) =>
  populateLabelledIconCell(
    populateStorageCell(ctx),
    getLocalePhrase(
      language,
      ctx.row.original.cloud ? Phrase.Cloud : Phrase.Disk,
    ),
  );

export const populateLockedStatusCell = (
  info: CellContext<typeof stockFeatures, RendererVideo, unknown>,
  language: Language,
) => {
  const { row } = info;
  const { isProtected } = row.original;

  if (isProtected) {
    return (
      <div className="flex truncate text-[13px] text-foreground-lighter">
        {getLocalePhrase(language, Phrase.SafeFromAutomaticDeletion)}
      </div>
    );
  }
  return (
    <div className="flex truncate text-[13px] text-foreground-lighter">
      {getLocalePhrase(language, Phrase.EligibleForAutomaticDeletion)}
    </div>
  );
};
