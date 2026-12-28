import {
  ColumnDef,
  createPaginatedRowModel,
  createSortedRowModel,
  PaginationState,
  RowSelectionState,
  stockFeatures,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import { RendererVideo, AppState } from 'main/types';
import {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useState,
} from 'react';
import {
  getPullNumber,
  getInstanceDifficultyText,
  videoToDate,
  getDungeonName,
  povDiskFirstNameSort,
  getVideoGroup,
  getVideoParent,
} from 'renderer/rendererutils';
import { VideoCategory } from 'types/VideoCategory';
import {
  populateEncounterNameCell,
  populateResultCell,
  populateDurationCell,
  populateDateCell,
  populateViewpointCell,
  populateMapCell,
  populateLevelCell,
  populateActivityCell,
  populateAffixesCell,
} from './Cells';
import {
  EncounterHeader,
  ResultHeader,
  PullHeader,
  DifficultyHeader,
  DurationHeader,
  DateHeader,
  ViewpointsHeader,
  MapHeader,
  LevelHeader,
  TypeHeader,
  ActivityHeader,
  AffixesHeader,
  ClippedAtHeader,
} from './Headers';
import {
  resultSort,
  durationSort,
  viewPointCountSort,
  levelSort,
  clipActivitySort,
} from './Sorting';
import {
  getLocaleCategoryLabel,
  getLocalePhrase,
} from 'localisation/translations';
import { Phrase } from 'localisation/phrases';
import SelectionCheckbox from './SelectionCheckbox';

const useVideoSelectionTable = (
  videoState: Array<RendererVideo>,
  parentLookupMap: Map<string, RendererVideo>,
  appState: AppState,
  setAppState: Dispatch<SetStateAction<AppState>>,
) => {
  const { category, language, selectedVideos } = appState;

  const getInitialSelection = useCallback(() => {
    const [selected] = selectedVideos;
    const selectedParent = getVideoParent(selected?.uniqueId, parentLookupMap);

    if (selectedParent) {
      return selectedParent;
    }

    if (videoState.length < 1) {
      return null;
    }

    const [first] = videoState;
    const { uniqueId } = first;
    return getVideoParent(uniqueId, parentLookupMap);
  }, [parentLookupMap, selectedVideos, videoState]);

  /**
   * Tracks if rows are selected or not in the ReactTable component. Initialize
   * this here with any selected videos, which is important when seeking here
   * programatically (i.e. using the seek to clip source function).
   */
  const [rowSelection, setRowSelection] = useState<RowSelectionState>(() => {
    const initial = getInitialSelection();
    return initial ? { [initial.uniqueId]: true } : {};
  });

  /**
   * Controls the table pagination.
   */
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 100,
  });

  const selectColumn: ColumnDef<typeof stockFeatures, RendererVideo, unknown> =
    {
      id: 'Select',
      size: 32,
      accessorFn: (v) => v,
      enableSorting: false,
      header: (ctx) => {
        const { table: headerTable } = ctx;
        const allSelected = headerTable.getIsAllRowsSelected();

        return (
          <SelectionCheckbox
            checked={allSelected}
            indeterminate={!allSelected && headerTable.getIsSomeRowsSelected()}
            ariaLabel={getLocalePhrase(language, Phrase.SelectAll)}
            onChange={(event) =>
              headerTable.toggleAllRowsSelected(event.target.checked)
            }
          />
        );
      },
      cell: (ctx) => (
        <SelectionCheckbox
          checked={ctx.row.getIsSelected()}
          ariaLabel="Select row"
          onChange={() => ctx.row.toggleSelected()}
        />
      ),
    };

  // Tanstack table relies on stable references, so while we have the React
  // compiler enabled we still need useMemo here or weird stuff will happen.
  const raidColumns: ColumnDef<typeof stockFeatures, RendererVideo, unknown>[] =
    [
      {
        id: 'Encounter',
        size: 300,
        accessorKey: 'encounterName',
        header: () => EncounterHeader(language),
        cell: populateEncounterNameCell,
      },
      {
        id: 'Result',
        accessorFn: (v) => v,
        sortFn: (a, b) => resultSort(a, b, language),
        header: () => ResultHeader(language),
        cell: (ctx) => populateResultCell(ctx, language),
      },
      {
        id: 'Pull',
        size: 100,
        accessorFn: (v) => getPullNumber(v, videoState),
        header: () => PullHeader(language),
      },
      {
        id: 'Difficulty',
        accessorFn: (v) => getInstanceDifficultyText(v, language),
        header: () => DifficultyHeader(language),
      },
      {
        id: 'Duration',
        accessorFn: (v) => v,
        sortFn: durationSort,
        header: () => DurationHeader(language),
        cell: populateDurationCell,
      },
      {
        id: 'Date',
        size: 128,
        accessorFn: (v) => videoToDate(v),
        header: () => DateHeader(language),
        cell: populateDateCell,
      },
      {
        id: 'Viewpoints',
        size: 180,
        accessorFn: (v) => v,
        header: () => ViewpointsHeader(language),
        cell: (v) => populateViewpointCell(v, language),
        sortFn: viewPointCountSort,
      },
    ];

  /**
   * The arena table columns, the data access, sorting functions
   * and any display transformations.
   */
  const arenaColumns: ColumnDef<
    typeof stockFeatures,
    RendererVideo,
    unknown
  >[] = [
    {
      id: 'Map',
      size: 300,
      accessorKey: 'zoneName',
      header: () => MapHeader(language),
      cell: populateMapCell,
    },
    {
      id: 'Result',
      accessorFn: (v) => v,
      sortFn: (a, b) => resultSort(a, b, language),
      header: () => ResultHeader(language),
      cell: (c) => populateResultCell(c, language),
    },
    {
      id: 'Duration',
      accessorFn: (v) => v,
      sortFn: durationSort,
      header: () => DurationHeader(language),
      cell: populateDurationCell,
    },
    {
      id: 'Date',
      size: 128,
      accessorFn: (v) => videoToDate(v),
      header: () => DateHeader(language),
      cell: populateDateCell,
    },
    {
      id: 'Viewpoints',
      size: 180,
      accessorFn: (v) => v,
      header: () => ViewpointsHeader(language),
      cell: (v) => populateViewpointCell(v, language),
      sortFn: viewPointCountSort,
    },
  ];

  /**
   * The dungeon table columns, the data access, sorting functions
   * and any display transformations.
   */
  const dungeonColumns: ColumnDef<
    typeof stockFeatures,
    RendererVideo,
    unknown
  >[] = [
    {
      id: 'Map',
      size: 300,
      accessorFn: getDungeonName,
      header: () => MapHeader(language),
      cell: populateMapCell,
    },
    {
      id: 'Result',
      accessorFn: (v) => v,
      sortFn: (a, b) => resultSort(a, b, language),
      header: () => ResultHeader(language),
      cell: (c) => populateResultCell(c, language),
    },
    {
      id: 'Level',
      accessorFn: (v) => v,
      sortFn: levelSort,
      header: () => LevelHeader(language),
      cell: populateLevelCell,
    },
    {
      id: 'Affixes',
      accessorFn: (v) => v,
      sortFn: levelSort,
      header: () => AffixesHeader(),
      cell: populateAffixesCell,
    },
    {
      id: 'Duration',
      accessorFn: (v) => v,
      sortFn: durationSort,
      header: () => DurationHeader(language),
      cell: populateDurationCell,
    },
    {
      id: 'Date',
      size: 128,
      accessorFn: (v) => videoToDate(v),
      header: () => DateHeader(language),
      cell: populateDateCell,
    },
    {
      id: 'Viewpoints',
      size: 180,
      accessorFn: (v) => v,
      header: () => ViewpointsHeader(language),
      cell: (v) => populateViewpointCell(v, language),
      sortFn: viewPointCountSort,
    },
  ];

  /**
   * The battleground table columns, the data access, sorting functions
   * and any display transformations.
   */
  const battlegroundColumns: ColumnDef<
    typeof stockFeatures,
    RendererVideo,
    unknown
  >[] = [
    {
      id: 'Map',
      size: 300,
      accessorKey: 'zoneName',
      header: () => MapHeader(language),
      cell: populateMapCell,
    },
    {
      id: 'Result',
      accessorFn: (v) => v,
      sortFn: (a, b) => resultSort(a, b, language),
      header: () => ResultHeader(language),
      cell: (c) => populateResultCell(c, language),
    },
    {
      id: 'Duration',
      accessorFn: (v) => v,
      sortFn: durationSort,
      header: () => DurationHeader(language),
      cell: populateDurationCell,
    },
    {
      id: 'Date',
      size: 128,
      accessorFn: (v) => videoToDate(v),
      header: () => DateHeader(language),
      cell: populateDateCell,
    },
    {
      id: 'Viewpoints',
      size: 180,
      accessorFn: (v) => v,
      header: () => ViewpointsHeader(language),
      cell: (v) => populateViewpointCell(v, language),
      sortFn: viewPointCountSort,
    },
  ];

  /**
   * The battleground table columns, the data access, sorting functions
   * and any display transformations.
   */
  const clipsColumns: ColumnDef<
    typeof stockFeatures,
    RendererVideo,
    unknown
  >[] = [
    {
      id: 'Type',
      accessorKey: 'parentCategory',
      header: () => TypeHeader(language),
      cell: (info) => {
        const category = info.getValue();
        return getLocaleCategoryLabel(language, category as VideoCategory);
      },
    },
    {
      id: 'Activity',
      accessorFn: (v) => v,
      sortFn: (a, b) => clipActivitySort(a, b, language),
      header: () => ActivityHeader(language),
      cell: (ctx) => populateActivityCell(ctx, language),
    },
    {
      id: 'Duration',
      accessorFn: (v) => v,
      sortFn: durationSort,
      header: () => DurationHeader(language),
      cell: populateDurationCell,
    },
    {
      id: 'Date',
      size: 128,
      accessorFn: (v) => videoToDate(v),
      header: () => ClippedAtHeader(language),
      cell: populateDateCell,
    },
    {
      id: 'Viewpoints',
      size: 180,
      accessorFn: (v) => v,
      header: () => ViewpointsHeader(language),
      cell: (v) => populateViewpointCell(v, language),
      sortFn: viewPointCountSort,
    },
  ];

  const manualColumns: ColumnDef<
    typeof stockFeatures,
    RendererVideo,
    unknown
  >[] = [
    {
      id: 'Type',
      accessorFn: (v) => v,
      header: () => TypeHeader(language),
      cell: 'Manual',
    },
    {
      id: 'Duration',
      accessorFn: (v) => v,
      sortFn: durationSort,
      header: () => DurationHeader(language),
      cell: populateDurationCell,
    },
    {
      id: 'Date',
      size: 128,
      accessorFn: (v) => videoToDate(v),
      header: () => DateHeader(language),
      cell: populateDateCell,
    },
  ];

  const orderColumns = (
    categoryColumns: ColumnDef<typeof stockFeatures, RendererVideo, unknown>[],
  ): ColumnDef<typeof stockFeatures, RendererVideo, unknown>[] => [
    selectColumn,
    ...categoryColumns,
  ];

  let columns;

  switch (category) {
    case VideoCategory.Raids:
      columns = orderColumns(raidColumns);
      break;
    case VideoCategory.MythicPlus:
      columns = orderColumns(dungeonColumns);
      break;
    case VideoCategory.Battlegrounds:
      columns = orderColumns(battlegroundColumns);
      break;
    case VideoCategory.Clips:
      columns = orderColumns(clipsColumns);
      break;
    case VideoCategory.TwoVTwo:
    case VideoCategory.ThreeVThree:
    case VideoCategory.FiveVFive:
    case VideoCategory.Skirmish:
    case VideoCategory.SoloShuffle:
      columns = orderColumns(arenaColumns);
      break;
    case VideoCategory.Manual:
      columns = orderColumns(manualColumns);
      break;
    default:
      throw new Error('Unrecognized category');
  }

  const features = tableFeatures({
    ...stockFeatures,
    sortedRowModel: createSortedRowModel(),
    paginatedRowModel: createPaginatedRowModel(),
  });

  const table = useTable({
    columns,
    data: videoState,
    features,
    state: { pagination, rowSelection },
    getRowId: (row) => row.uniqueId,
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
    onPaginationChange: setPagination,
    autoResetPageIndex: false,
    // This is a workaround for tanstack defaulting to 150px.
    // Also see the VideoSelectionTable component where we react to this.
    defaultColumn: { size: Number.MAX_SAFE_INTEGER },
  });

  useEffect(() => {
    const { rows: selected } = table.getSelectedRowModel();

    if (selected.length > 0) {
      // A row is already selected so nothing to do.
      return;
    }

    if (selectedVideos.length > 0) {
      // The video player already has a selected video. There can be up to 4
      // selected videos here but they must all be from the same table row.
      const [first] = selectedVideos;
      const { uniqueId } = first;
      const group = getVideoGroup(uniqueId, parentLookupMap);

      if (group.length > 0) {
        // No sorting here. The uniqueId must match the parent video which
        // the row represents to be marked as selected in the table.
        setRowSelection({ [group[0].uniqueId]: true });
        return;
      }
    }

    // If everything so far failed then just select the first row in the table.
    const initial = getInitialSelection();

    if (initial) {
      setRowSelection({ [initial.uniqueId]: true });

      // The viewpoints column and the onRowClick video selection prefers
      // selection as per povDiskFirstNameSort, so we respect that here too.
      const [first] = [initial, ...initial.multiPov].sort(povDiskFirstNameSort);
      setAppState((prev) => ({ ...prev, selectedVideos: [first] }));
      return;
    }

    // Possible we get here if there are genuinely no rows in the table due
    // to overzealous filtering, but there isn't anything sensible to do.
  }, [
    getInitialSelection,
    parentLookupMap,
    selectedVideos,
    setAppState,
    table,
  ]);

  return table;
};

export default useVideoSelectionTable;
