/** @jest-environment jsdom */
/* eslint-disable @typescript-eslint/no-explicit-any */
import '@testing-library/jest-dom';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import DeathsPanel from 'renderer/DeathsPanel';
import type { DeathFacts, PullAnnotations } from 'main/deaths/types';
import { ALLY, OWN, START, makeCard } from 'testFixtures/cueFixtures';

jest.mock('renderer/components/Tooltip/Tooltip', () => {
  const React = require('react');
  return {
    Tooltip: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    TooltipProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

const VIDEO = {
  videoName: 'pull.mp4',
  cloud: false,
  start: START,
  duration: 60,
  encounterID: 3421,
  player: { _GUID: OWN, _name: 'Norm' },
};

const makeDeath = (overrides: Partial<DeathFacts> = {}): DeathFacts => ({
  name: 'Norm',
  guid: OWN,
  timestamp: 5.7,
  isOwn: true,
  defensives: [],
  defensiveOptions: [],
  debuffs: [],
  nearbyDeaths: [],
  castsLast15s: [],
  ...overrides,
});

const makeAnnotations = (
  overrides: Partial<PullAnnotations> = {},
): PullAnnotations => ({
  encounterId: 3421,
  encounterName: 'Test Boss',
  encounterStartMs: START,
  logFile: 'WoWCombatLog-122226.txt',
  deaths: [makeDeath()],
  ...overrides,
});

const makeIpc = () => ({
  getDeaths: jest.fn(),
  getSpellInfo: jest.fn(),
  getWcl: jest.fn(),
  sendMessage: jest.fn(),
});

let ipc: ReturnType<typeof makeIpc>;
let scrollIntoViewMock: jest.Mock;

beforeEach(() => {
  ipc = makeIpc();
  ipc.getDeaths.mockResolvedValue(makeAnnotations());
  ipc.getSpellInfo.mockResolvedValue({});
  ipc.getWcl.mockResolvedValue({ links: {} });
  (window as unknown as { electron: unknown }).electron = { ipcRenderer: ipc };
  scrollIntoViewMock = jest.fn();
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: scrollIntoViewMock,
    writable: true,
    configurable: true,
  });
});

afterEach(cleanup);

const renderPanel = (
  props: {
    video?: any;
    cueJump?: {
      requestId: number;
      videoName: string;
      guid: string;
      timestamp: number;
    } | null;
    onSeek?: jest.Mock;
    onCueJumpHandled?: jest.Mock;
  } = {},
) => {
  const onSeek = props.onSeek ?? jest.fn();
  const onCueJumpHandled = props.onCueJumpHandled ?? jest.fn();
  const result = render(
    <DeathsPanel
      video={props.video ?? (VIDEO as any)}
      onSeek={onSeek}
      onClip={jest.fn()}
      cueJump={props.cueJump}
      onCueJumpHandled={onCueJumpHandled}
    />,
  );
  return { ...result, onSeek, onCueJumpHandled };
};

describe('DeathsPanel shared cue cards', () => {
  it('renders shared cue cards alongside death rows in the order provided', async () => {
    const deathA = makeDeath({ guid: OWN, timestamp: 5.7 });
    const deathB = makeDeath({ guid: ALLY, timestamp: 15, name: 'Ally' });
    const cardA = makeCard({
      id: 'card-a',
      guid: OWN,
      timestamp: 5.7,
      primary: 'First death cue',
    });
    const cardB = makeCard({
      id: 'card-b',
      guid: ALLY,
      timestamp: 15,
      primary: 'Second death cue',
    });
    ipc.getDeaths.mockResolvedValue(
      makeAnnotations({
        deaths: [deathA, deathB],
        cues: [cardA, cardB],
      }),
    );
    const { container, onSeek } = renderPanel();
    expect(await screen.findByText('Next-pull cues')).toBeInTheDocument();
    await screen.findByText('First death cue');

    const cardEls = Array.from(container.querySelectorAll('[data-cue-card]'));
    expect(cardEls.map((el) => el.getAttribute('data-cue-card'))).toEqual([
      'card-a',
      'card-b',
    ]);
    expect(
      container.querySelector(`[data-death-id="${OWN}-5.7"]`),
    ).not.toBeNull();
    expect(
      container.querySelector(`[data-death-id="${ALLY}-15"]`),
    ).not.toBeNull();

    const firstCard = cardEls[0] as HTMLElement;
    const jump = within(firstCard).getByRole('button', {
      name: 'Jump to death',
    });
    expect(jump).toBeEnabled();
    fireEvent.click(jump);
    expect(onSeek).toHaveBeenCalledWith(2.7);
  });

  it('jumps to the death identity on the clicked card when two own deaths share a timestamp', async () => {
    const ownDeath = makeDeath({ guid: OWN, timestamp: 10, name: 'Norm' });
    const allyDeath = makeDeath({ guid: ALLY, timestamp: 10, name: 'Ally' });
    const ownCard = makeCard({
      id: 'own-card',
      guid: OWN,
      timestamp: 10,
      primary: 'Own death cue',
    });
    const allyCard = makeCard({
      id: 'ally-card',
      guid: ALLY,
      timestamp: 10,
      primary: 'Ally death cue',
    });
    ipc.getDeaths.mockResolvedValue(
      makeAnnotations({
        deaths: [ownDeath, allyDeath],
        cues: [ownCard, allyCard],
      }),
    );
    const { container, onSeek } = renderPanel();
    await screen.findByText('Own death cue');
    const allyArticle = container.querySelector(
      '[data-cue-card="ally-card"]',
    ) as HTMLElement;
    fireEvent.click(
      within(allyArticle).getByRole('button', { name: 'Jump to death' }),
    );
    expect(onSeek).toHaveBeenCalledWith(7);
    await waitFor(() =>
      expect(scrollIntoViewMock).toHaveBeenCalledWith({
        block: 'center',
        behavior: 'smooth',
      }),
    );
    expect(
      container.querySelector(`[data-death-id="${ALLY}-10"]`),
    ).not.toBeNull();
  });

  it('resolves a pending cue jump after annotations load, scrolling and clearing once', async () => {
    let resolveAnnotations!: (value: PullAnnotations) => void;
    ipc.getDeaths.mockImplementation(
      () =>
        new Promise<PullAnnotations>((resolve) => {
          resolveAnnotations = resolve;
        }),
    );
    const cueJump = {
      requestId: 11,
      videoName: 'pull.mp4',
      guid: OWN,
      timestamp: 15,
    };
    const { rerender, onSeek, onCueJumpHandled } = renderPanel({ cueJump });
    expect(onSeek).not.toHaveBeenCalled();
    expect(await screen.findByText('Analyzing deaths…')).toBeInTheDocument();

    resolveAnnotations(
      makeAnnotations({
        deaths: [makeDeath({ guid: OWN, timestamp: 15 })],
      }),
    );
    await waitFor(() =>
      expect(
        document.querySelector(`[data-death-id="${OWN}-15"]`),
      ).not.toBeNull(),
    );
    await waitFor(() => expect(onSeek).toHaveBeenCalledWith(12));
    expect(onCueJumpHandled).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(scrollIntoViewMock).toHaveBeenCalledWith({
        block: 'center',
        behavior: 'smooth',
      }),
    );
    const scrollCount = scrollIntoViewMock.mock.calls.length;

    rerender(
      <DeathsPanel
        video={VIDEO as any}
        onSeek={onSeek}
        onClip={jest.fn()}
        cueJump={{ ...cueJump, timestamp: 15 }}
        onCueJumpHandled={onCueJumpHandled}
      />,
    );
    await waitFor(() => expect(onCueJumpHandled).toHaveBeenCalledTimes(1));
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(scrollCount);
  });

  it('does not consume or seek a pending jump for another video', async () => {
    const cueJump = {
      requestId: 12,
      videoName: 'other.mp4',
      guid: OWN,
      timestamp: 5.7,
    };
    const { rerender, onSeek, onCueJumpHandled } = renderPanel({ cueJump });
    await waitFor(() =>
      expect(
        document.querySelector(`[data-death-id="${OWN}-5.7"]`),
      ).not.toBeNull(),
    );
    expect(ipc.getDeaths).toHaveBeenCalledTimes(1);
    expect(onSeek).not.toHaveBeenCalled();
    expect(onCueJumpHandled).not.toHaveBeenCalled();

    rerender(
      <DeathsPanel
        video={VIDEO as any}
        onSeek={onSeek}
        onClip={jest.fn()}
        cueJump={{ ...cueJump, videoName: 'pull.mp4' }}
        onCueJumpHandled={onCueJumpHandled}
      />,
    );
    await waitFor(() => expect(onSeek).toHaveBeenCalledWith(2.7));
    expect(onCueJumpHandled).toHaveBeenCalledTimes(1);
  });

  it('consumes a pending jump without seeking when the target death is missing', async () => {
    const cueJump = {
      requestId: 13,
      videoName: 'pull.mp4',
      guid: 'Player-1-missing',
      timestamp: 5.7,
    };
    const { onSeek, onCueJumpHandled } = renderPanel({ cueJump });
    await waitFor(() =>
      expect(
        document.querySelector(`[data-death-id="${OWN}-5.7"]`),
      ).not.toBeNull(),
    );
    await waitFor(() => expect(onCueJumpHandled).toHaveBeenCalledTimes(1));
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('shows cue cards with an error-plus-cues annotations response without fabricating deaths', async () => {
    const fallbackDeath = makeDeath({ guid: OWN, timestamp: 12 });
    const fallbackCard = makeCard({
      id: 'fallback-card',
      timestamp: 12,
      primary:
        'Log unavailable — an own death was observed at ~0:12. Review when the combat log is readable.',
      finding: 'watch',
      findingLabel: 'Watch for',
      fallback: true,
      watch: true,
      defaultButton: undefined,
      backupButton: undefined,
    });
    ipc.getDeaths.mockResolvedValue(
      makeAnnotations({
        error: 'Combat log unavailable for this pull.',
        deaths: [fallbackDeath],
        cues: [fallbackCard],
      }),
    );
    const { container } = renderPanel();
    expect(
      await screen.findByText('Combat log unavailable for this pull.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Next-pull cues')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Log unavailable — an own death was observed at ~0:12. Review when the combat log is readable.',
      ),
    ).toBeInTheDocument();
    expect(
      container.querySelector('[data-cue-card="fallback-card"]'),
    ).not.toBeNull();
    expect(
      container.querySelector(`[data-death-id="${OWN}-12"]`),
    ).not.toBeNull();
    expect(screen.getByText('No killing blow recorded')).toBeInTheDocument();
    expect(
      screen.getByLabelText('No defensive active at death'),
    ).toBeInTheDocument();
  });

  it('shows no cue section for a legacy error response without a cue record', async () => {
    ipc.getDeaths.mockResolvedValue(
      makeAnnotations({
        error: 'Legacy death analysis failed.',
        deaths: [],
        cues: undefined,
      }),
    );
    renderPanel();
    expect(
      await screen.findByText('Legacy death analysis failed.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Next-pull cues')).not.toBeInTheDocument();
    expect(document.querySelector('[data-cue-card]')).toBeNull();
  });
});
