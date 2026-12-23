import { AppState, RendererVideo, StorageFilter } from 'main/types';
import { Dispatch, SetStateAction } from 'react';
import {
  ToggleGroup,
  ToggleGroupItem,
} from './components/ToggleGroup/ToggleGroup';
import CloudIcon from '@mui/icons-material/Cloud';
import SaveIcon from '@mui/icons-material/Save';
import { Workflow } from 'lucide-react';
import { Tooltip } from './components/Tooltip/Tooltip';
import { getLocalePhrase } from 'localisation/translations';
import { Phrase } from 'localisation/phrases';

interface IProps {
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
  categoryState: RendererVideo[];
}

const StorageFilterToggle = (props: IProps) => {
  const { appState, setAppState, categoryState } = props;
  const { storageFilter, language } = appState;

  const hasDisk = categoryState.filter((rv) => !rv.cloud).length > 0;
  const hasCloud = categoryState.filter((rv) => rv.cloud).length > 0;

  const setStorageFilter = (storageFilter: StorageFilter) => {
    if (!storageFilter) {
      // Don't allow the user to toggle this off.
      return;
    }

    setAppState((prevState) => ({
      ...prevState,
      storageFilter,
    }));
  };

  return (
    <ToggleGroup
      type="single"
      value={storageFilter}
      size="sm"
      onValueChange={setStorageFilter}
      variant="outline"
      className="h-6 border border-popover-border/60 shadow-sm"
    >
      <ToggleGroupItem
        value={StorageFilter.DISK}
        disabled={!hasDisk}
        aria-label={getLocalePhrase(language, Phrase.ShowDiskOnlyTooltip)}
        className="h-6 w-6 px-0"
      >
        <Tooltip
          content={getLocalePhrase(language, Phrase.ShowDiskOnlyTooltip)}
          onClick={() => {}}
        >
          <SaveIcon sx={{ height: 13, width: 13 }} />
        </Tooltip>
      </ToggleGroupItem>

      <ToggleGroupItem
        value={StorageFilter.CLOUD}
        disabled={!hasCloud}
        aria-label={getLocalePhrase(language, Phrase.ShowCloudOnlyTooltip)}
        className="h-6 w-6 px-0"
      >
        <Tooltip
          content={getLocalePhrase(language, Phrase.ShowCloudOnlyTooltip)}
          onClick={() => {}}
        >
          <CloudIcon sx={{ height: 13, width: 13 }} />
        </Tooltip>
      </ToggleGroupItem>

      <ToggleGroupItem
        value={StorageFilter.BOTH}
        aria-label={getLocalePhrase(language, Phrase.ShowBothTooltip)}
        className="h-6 w-6 px-0"
      >
        <Tooltip
          content={getLocalePhrase(language, Phrase.ShowBothTooltip)}
          onClick={() => {}}
        >
          <Workflow size={13} />
        </Tooltip>
      </ToggleGroupItem>
    </ToggleGroup>
  );
};

export default StorageFilterToggle;
