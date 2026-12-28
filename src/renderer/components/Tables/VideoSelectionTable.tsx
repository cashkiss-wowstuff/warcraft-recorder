import { AppState, RendererVideo } from 'main/types';

import {
  Cell,
  flexRender,
  Header,
  Row,
  stockFeatures,
} from '@tanstack/react-table';
import React, {
  Fragment,
  RefObject,
  useCallback,
  useEffect,
  useState,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { povDiskFirstNameSort } from '../../rendererutils';
import { Button } from '../Button/Button';
import { getLocalePhrase } from 'localisation/translations';
import { ScrollArea } from '../ScrollArea/ScrollArea';
import { Phrase } from 'localisation/phrases';
import useVideoSelectionTable from './useVideoSelectionTable';
import SelectAllShortcut from '../Shortcuts/SelectAllShortcut';
import SelectMultiShortcut from '../Shortcuts/SelectMultiShortcut';
import SelectRangeShortcut from '../Shortcuts/SelectRangeShortcut';
import NavigateShortcut from '../Shortcuts/NavigateShortcut';
import RowContextMenu, { RowContextMenuAction } from './RowContextMenu';

interface IProps {
  table: ReturnType<typeof useVideoSelectionTable>;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  persistentProgressRef: RefObject<number>;
  dialogOpen: boolean;
  getRowActions: (video: RendererVideo) => RowContextMenuAction[];
}

/**
 * Table component for displaying available videos. Includes category appropriate
 * columns for a quick overview, the ability to sort by column.
 */
const VideoSelectionTable = (props: IProps) => {
  const {
    appState,
    setAppState,
    persistentProgressRef,
    table,
    dialogOpen,
    getRowActions,
  } = props;

  const {
    videoFilterTags,
    dateRangeFilter,
    storageFilter,
    preferredViewpoint,
    language,
  } = appState;

  const { pageIndex, pageSize } = table.state.pagination;
  const selectedRowRef = React.useRef<HTMLTableRowElement>(null);
  const hasScrolledToSelection = React.useRef(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    video: RendererVideo;
  } | null>(null);

  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  /**
   * Select only the given row and update the video player to play the
   * preferred viewpoint.
   */
  const focusRow = useCallback(
    (row: Row<typeof stockFeatures, RendererVideo>) => {
      const selectedRows = table.getSelectedRowModel().rows;
      const isSelected = selectedRows.some((r) => r.id === row.id);
      const video = row.original;
      const povs = [video, ...video.multiPov].sort(povDiskFirstNameSort);

      let toSelect: RendererVideo | undefined;

      if (preferredViewpoint) {
        toSelect = povs.find((pov) => pov.player?._name === preferredViewpoint);
      }

      if (!toSelect) {
        toSelect = povs[0];
      }

      if (!isSelected) {
        persistentProgressRef.current = 0;
      }

      selectedRows.forEach((r) => {
        if (r.id !== row.id) {
          r.toggleSelected(false);
        }
      });

      if (!isSelected) {
        row.toggleSelected(true);
      }

      setAppState((prevState) => ({
        ...prevState,
        selectedVideos: toSelect ? [toSelect] : [],
        multiPlayerMode: false,
        playing: false,
      }));
    },
    [persistentProgressRef, setAppState, table, preferredViewpoint],
  );

  /**
   * Mark the row as selected and update the video player to play the first
   * viewpoint.
   */
  const onRowClick = useCallback(
    (
      event:
        | React.MouseEvent<HTMLTableRowElement>
        | React.KeyboardEvent<HTMLTableRowElement>
        | KeyboardEvent,
      row: Row<typeof stockFeatures, RendererVideo>,
    ) => {
      const allRows = table.getSortedRowModel().rows;
      const selectedRows = table.getSelectedRowModel().rows;
      const targetIndex = allRows.findIndex((r) => r.id === row.id);

      if (event.shiftKey) {
        const baseIndex = selectedRows[0]
          ? allRows.findIndex((r) => r.id === selectedRows[0].id)
          : 0;

        const start = Math.min(baseIndex, targetIndex);
        const end = Math.max(baseIndex, targetIndex) + 1;

        allRows.slice(start, end).forEach((r) => {
          if (!r.getIsSelected()) {
            r.toggleSelected(true);
          }
        });

        return;
      }

      const isClickedRowOnlySelected =
        selectedRows.length === 1 && row.getIsSelected();

      if (event.ctrlKey && !isClickedRowOnlySelected) {
        // Add a single row to the Selection.
        row.getToggleSelectedHandler()(event);
        return;
      }

      focusRow(row);
    },
    [focusRow, table],
  );

  /**
   * Allow control and shift to select multi or ranges of
   * selections, respectively. Also allow arrow key up and down
   * for navigation and selection.
   */
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }

      if (event.key === 'a' && event.ctrlKey) {
        const sortedRows = table.getSortedRowModel().rows;

        sortedRows.forEach((row) => {
          if (!row.getIsSelected()) {
            row.getToggleSelectedHandler()(event);
          }
        });

        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const sortedRows = table.getSortedRowModel().rows;
        const selectedRows = table.getSelectedRowModel().rows;

        if (selectedRows.length === 0) return;

        const currentRow =
          event.key === 'ArrowDown'
            ? selectedRows[selectedRows.length - 1]
            : selectedRows[0];

        const currentIndex = sortedRows.findIndex(
          (r) => r.id === currentRow.id,
        );
        const nextIndex =
          event.key === 'ArrowDown' ? currentIndex + 1 : currentIndex - 1;
        const nextRow = sortedRows[nextIndex];

        if (nextRow) {
          const rowFocused =
            document.activeElement instanceof HTMLElement &&
            document.activeElement.dataset.rowId !== undefined;

          onRowClick(event, nextRow);

          if (rowFocused) {
            window.requestAnimationFrame(() => {
              const nextElement = document.querySelector<HTMLElement>(
                `tr[data-row-id="${CSS.escape(nextRow.id)}"]`,
              );
              nextElement?.focus();
            });
          }
        }

        event.preventDefault();
        event.stopPropagation();
      }
    };

    const handleMouseDown = (event: MouseEvent) => {
      if (event.shiftKey || event.ctrlKey) event.preventDefault();
    };

    if (!dialogOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.addEventListener('mousedown', handleMouseDown);
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [
    table,
    onRowClick,
    videoFilterTags,
    dateRangeFilter,
    storageFilter,
    dialogOpen,
  ]);

  // If we've navigated here programatically (i.e. via the clip source button),
  // then we may already have a selected video that is not the first row. Just
  // call this whenever we mount. It's harmless if the first row is selected.
  useEffect(() => {
    if (hasScrolledToSelection.current) {
      return undefined;
    }

    const selectedIndex = table.getSelectedRowModel().rows[0]?.index ?? 0;
    const selectedPageIndex = Math.floor(selectedIndex / pageSize);

    if (selectedPageIndex !== pageIndex) {
      table.setPageIndex(selectedPageIndex);
      return undefined;
    }

    hasScrolledToSelection.current = true;
    const animationFrame = window.requestAnimationFrame(() => {
      const row = selectedRowRef.current;

      if (!row) {
        return;
      }

      // Scroll only the table's own viewport. scrollIntoView would also
      // scroll every scrollable ancestor, including the document, which
      // shoves the whole app sideways when the window is narrow enough
      // for the content to overflow it horizontally.
      const viewport = row.closest<HTMLElement>(
        '[data-radix-scroll-area-viewport]',
      );

      if (!viewport) {
        return;
      }

      const rowRect = row.getBoundingClientRect();
      const viewportRect = viewport.getBoundingClientRect();
      const offset =
        rowRect.top -
        viewportRect.top -
        (viewport.clientHeight - rowRect.height) / 2;

      viewport.scrollBy({ top: offset, behavior: 'smooth' });
    });

    return () => window.cancelAnimationFrame(animationFrame);
  }, [pageIndex, pageSize, table]);

  /**
   * Render an individual header.
   */
  const renderIndividualHeader = (
    header: Header<typeof stockFeatures, RendererVideo, unknown>,
  ) => {
    const isSelectColumn = header.column.id === 'Select';
    const isActionColumn = header.column.id === 'Select';
    const canSort = header.column.getCanSort() && !isActionColumn;
    const sorted = header.column.getIsSorted() as string | false;

    let tooltip;

    if (canSort) {
      if (header.column.getNextSortingOrder() === 'asc') {
        tooltip = getLocalePhrase(language, Phrase.ClickToSortAsc);
      } else if (header.column.getNextSortingOrder() === 'desc') {
        tooltip = getLocalePhrase(language, Phrase.ClickToSortDec);
      } else {
        tooltip = getLocalePhrase(language, Phrase.ClickToClearSort);
      }
    }

    const width =
      header.column.getSize() === Number.MAX_SAFE_INTEGER
        ? 'auto'
        : header.column.getSize();

    const ariaSort = canSort
      ? sorted === 'asc'
        ? 'ascending'
        : sorted === 'desc'
          ? 'descending'
          : 'none'
      : undefined;

    return (
      <th
        key={header.id}
        colSpan={header.colSpan}
        scope="col"
        aria-sort={ariaSort}
        style={{ width }}
        className="sticky top-0 z-10 h-9 border-b border-video-border bg-background p-0 text-start align-middle font-sans text-[11px] font-semibold uppercase tracking-[0.06em] text-foreground-lighter"
      >
        {canSort ? (
          <button
            type="button"
            onClick={header.column.getToggleSortingHandler()}
            title={tooltip}
            className={`group/header flex h-9 w-full min-w-0 items-center gap-1 px-2 text-start uppercase tracking-[0.06em] outline-none transition-colors duration-150 ease-out hover:bg-white/[0.04] hover:text-popover-foreground focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-foreground-lighter active:bg-white/[0.07] ${
              sorted ? 'text-popover-foreground' : ''
            }`}
          >
            <span className="min-w-0 flex-1 truncate">
              {flexRender(header.column.columnDef.header, header.getContext())}
            </span>
            {sorted && (
              <span className="shrink-0 text-foreground-lighter">
                {sorted === 'asc' ? (
                  <ArrowUp size={12} aria-hidden="true" />
                ) : (
                  <ArrowDown size={12} aria-hidden="true" />
                )}
              </span>
            )}
          </button>
        ) : (
          <div
            className={`flex h-9 min-w-0 items-center px-2 ${
              isSelectColumn ? 'group/checkbox cursor-pointer select-none' : ''
            }`}
            onClick={
              isSelectColumn
                ? (event) => {
                    event.stopPropagation();
                    const headerTable = header.getContext().table;
                    headerTable.toggleAllRowsSelected(
                      !headerTable.getIsAllRowsSelected(),
                    );
                  }
                : undefined
            }
          >
            {flexRender(header.column.columnDef.header, header.getContext())}
          </div>
        )}
      </th>
    );
  };

  /**
   * Render the header of the selection table.
   */
  const renderTableHeader = () => {
    const groups = table.getHeaderGroups();
    const { headers } = groups[0];

    return (
      <thead>
        <tr>{headers.map(renderIndividualHeader)}</tr>
      </thead>
    );
  };

  /**
   * Render a cell in the base row.
   */
  const renderBaseCell = (
    cell: Cell<typeof stockFeatures, RendererVideo, unknown>,
  ) => {
    const width =
      cell.column.getSize() === Number.MAX_SAFE_INTEGER
        ? 'auto'
        : cell.column.getSize();

    const isSelectColumn = cell.column.id === 'Select';
    const isNumeric = ['Result', 'Pull', 'Duration', 'Date', 'Level'].includes(
      cell.column.id,
    );

    return (
      <td
        className={`overflow-hidden px-2 align-middle ${
          isSelectColumn ? 'group/checkbox cursor-pointer select-none' : ''
        } ${isNumeric ? 'tabular-nums' : ''}`}
        key={cell.id}
        style={{ width }}
        onClick={
          isSelectColumn
            ? (event) => {
                event.stopPropagation();
                cell.row.toggleSelected();
              }
            : undefined
        }
      >
        {flexRender(cell.column.columnDef.cell, cell.getContext())}
      </td>
    );
  };

  const handleRowContextMenu = useCallback(
    (
      event: React.MouseEvent<HTMLTableRowElement>,
      row: Row<typeof stockFeatures, RendererVideo>,
    ) => {
      event.preventDefault();
      event.stopPropagation();

      const selectedRows = table.getSelectedRowModel().rows;
      const isOnlySelected =
        selectedRows.length === 1 && selectedRows[0].id === row.id;

      if (!isOnlySelected) {
        focusRow(row);
      }

      setContextMenu({
        x: event.clientX,
        y: event.clientY,
        video: row.original,
      });
    },
    [focusRow, table],
  );

  /**
   * Render the base row.
   */
  const renderBaseRow = (
    row: Row<typeof stockFeatures, RendererVideo>,
    selected: boolean,
    sortedIndex: number,
  ) => {
    const cells = row.getVisibleCells();
    let className =
      'group/row h-10 cursor-pointer text-[13px] leading-5 text-foreground-lighter outline-none transition-colors duration-150 ease-out focus-visible:[outline:2px_solid_hsl(var(--foreground-lighter))] focus-visible:[outline-offset:-2px] ';

    if (selected) {
      className +=
        'bg-secondary/70 [&>td:first-child]:shadow-[inset_2px_0_0_hsl(var(--primary))] ';
    } else if (sortedIndex % 2 === 0) {
      className += 'bg-white/[0.02] hover:bg-white/[0.055] ';
    } else {
      className += 'hover:bg-white/[0.055] ';
    }

    return (
      <tr
        key={row.id}
        ref={selected ? selectedRowRef : undefined}
        data-row-id={row.id}
        tabIndex={selected ? 0 : -1}
        aria-selected={selected}
        className={className}
        onClick={(event) => onRowClick(event, row)}
        onContextMenu={(event) => handleRowContextMenu(event, row)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) {
            return;
          }

          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onRowClick(event, row);
          }
        }}
      >
        {cells.map(renderBaseCell)}
      </tr>
    );
  };

  /**
   * Render an individual row of the table.
   */
  const renderRow = (
    row: Row<typeof stockFeatures, RendererVideo>,
    sortedIndex: number,
  ) => {
    const selected =
      row.getIsSelected() ||
      (!table.getIsSomeRowsSelected() && row.index === 0);

    return (
      <Fragment key={row.id}>
        {renderBaseRow(row, selected, sortedIndex)}
      </Fragment>
    );
  };

  const renderTableBody = () => {
    const { rows } = table.getRowModel();
    return <tbody>{rows.map((row, i) => renderRow(row, i))}</tbody>;
  };

  /**
   * For performance reasons we render videos in pages of 100. The component
   * returns buttons to navigate the pages in the list.
   */
  const renderPagnationButtons = () => {
    const current = table.state.pagination.pageIndex + 1;
    const total = table.getPageCount().toLocaleString();
    const indicator = `${current} of ${total}`;

    return (
      <div className="grid w-full grid-cols-3 items-center border-t border-video-border pt-2">
        <div className="flex gap-2">
          <SelectRangeShortcut language={language} />
          <SelectMultiShortcut language={language} />
        </div>

        <div className="flex justify-center items-center gap-2">
          <Button
            className="p-1"
            onClick={() => table.firstPage()}
            disabled={!table.getCanPreviousPage()}
            size="xs"
            variant="secondary"
          >
            <ChevronsLeft size={16} />
          </Button>

          <Button
            className="p-1"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            size="xs"
            variant="secondary"
          >
            <ChevronLeft size={16} />
          </Button>

          <span className="flex items-center gap-1 text-foreground-lighter text-sm tabular-nums">
            {indicator}
          </span>

          <Button
            className="p-1"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            size="xs"
            variant="secondary"
          >
            <ChevronRight size={16} />
          </Button>

          <Button
            className="p-1"
            onClick={() => table.lastPage()}
            disabled={!table.getCanNextPage()}
            size="xs"
            variant="secondary"
          >
            <ChevronsRight size={16} />
          </Button>
        </div>

        <div className="justify-end flex gap-2 items-center text-foreground-lighter text-sm">
          <NavigateShortcut language={language} />
          <SelectAllShortcut language={language} />
        </div>
      </div>
    );
  };

  return (
    <div className="w-full h-full overflow-hidden">
      <ScrollArea withScrollIndicators={false} className="h-full w-full">
        <div className="px-2 pb-2">
          <table className="table-fixed w-full border-separate border-spacing-0">
            {renderTableHeader()}
            {renderTableBody()}
          </table>
          {renderPagnationButtons()}
        </div>
      </ScrollArea>
      {contextMenu && (
        <RowContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          actions={getRowActions(contextMenu.video)}
          onClose={closeContextMenu}
        />
      )}
    </div>
  );
};

export default VideoSelectionTable;
