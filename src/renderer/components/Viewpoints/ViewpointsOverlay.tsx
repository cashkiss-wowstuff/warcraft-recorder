import { AppState, RendererVideo } from 'main/types';
import { Dispatch, RefObject, SetStateAction } from 'react';
import ViewpointSelection from './ViewpointSelection';

interface IProps {
  video: RendererVideo;
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
  persistentProgressRef: RefObject<number>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function ViewpointsOverlay(props: IProps) {
  const {
    video,
    appState,
    setAppState,
    persistentProgressRef,
    open,
    onOpenChange,
  } = props;

  if (!open) {
    return (
      <button
        type="button"
        aria-expanded={false}
        aria-label="Show viewpoints"
        onClick={() => onOpenChange(true)}
        className="absolute left-3 top-3 z-30 inline-flex h-8 items-center rounded-md border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground-lighter hover:bg-background-higher focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
      >
        POVs
      </button>
    );
  }

  return (
    <aside
      aria-label="Viewpoints"
      className="absolute left-3 top-3 z-30 flex max-h-[calc(100%-1.5rem)] max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-md border border-border bg-background"
    >
      <button
        type="button"
        aria-expanded
        aria-label="Hide viewpoints"
        onClick={() => onOpenChange(false)}
        className="flex h-8 w-full shrink-0 items-center px-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-foreground-lighter hover:bg-background-higher focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary"
      >
        POVs
      </button>
      <div className="min-h-0 overflow-auto border-t border-border p-1.5">
        <ViewpointSelection
          video={video}
          appState={appState}
          setAppState={setAppState}
          persistentProgressRef={persistentProgressRef}
        />
      </div>
    </aside>
  );
}
