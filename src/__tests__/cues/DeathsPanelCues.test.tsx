/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import DeathsPanel from 'renderer/DeathsPanel';
import type { DeathFacts, PullAnnotations } from 'main/deaths/types';
import type { RendererVideo } from 'main/types';
import { OWN, START, makeCard } from 'testFixtures/cueFixtures';

jest.mock('renderer/components/Tooltip/Tooltip', () => {
  const React = require('react');
  const Fragment = ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children);
  return { Tooltip: Fragment, TooltipProvider: Fragment };
});

const VIDEO = {
  videoName: 'pull.mp4',
  cloud: false,
  start: START,
  duration: 60,
  encounterID: 3421,
  player: { _GUID: OWN, _name: 'Norm' },
} as unknown as RendererVideo;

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
  getDeaths: jest.fn().mockResolvedValue(makeAnnotations()),
  getDeathsSettings: jest
    .fn()
    .mockResolvedValue({ clipBeforeSec: 20, clipAfterSec: 4 }),
  getDiscordDeathClipStatuses: jest.fn().mockResolvedValue([]),
  getSpellInfo: jest.fn().mockResolvedValue({}),
  getWcl: jest.fn().mockResolvedValue({ links: {} }),
  on: jest.fn(() => jest.fn()),
  sendMessage: jest.fn(),
});

type CueJump = {
  requestId: number;
  videoName: string;
  guid: string;
  timestamp: number;
};

type PanelProps = {
  video?: RendererVideo;
  cueJump?: CueJump | null;
  onSeek?: jest.Mock;
  onCueJumpHandled?: jest.Mock;
};

const makeCueJump = (overrides: Partial<CueJump> = {}): CueJump => ({
  requestId: 11,
  videoName: 'pull.mp4',
  guid: OWN,
  timestamp: 5.7,
  ...overrides,
});

const makePanel = ({
  video = VIDEO,
  cueJump,
  onSeek = jest.fn(),
  onCueJumpHandled = jest.fn(),
}: PanelProps = {}) => (
  <DeathsPanel
    video={video}
    onSeek={onSeek}
    onClip={jest.fn()}
    cueJump={cueJump}
    onCueJumpHandled={onCueJumpHandled}
  />
);

const renderPanel = (props: PanelProps = {}) => {
  const onSeek = props.onSeek ?? jest.fn();
  const onCueJumpHandled = props.onCueJumpHandled ?? jest.fn();
  const result = render(makePanel({ ...props, onSeek, onCueJumpHandled }));
  return { ...result, onSeek, onCueJumpHandled };
};

const deathRow = (id: string, root: ParentNode = document) =>
  root.querySelector(`[data-death-id="${id}"]`);

const electronDescriptor = Object.getOwnPropertyDescriptor(window, 'electron');
const scrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(
  Element.prototype,
  'scrollIntoView',
);
let ipc: ReturnType<typeof makeIpc>;
let scrollIntoViewMock: jest.Mock;

beforeEach(() => {
  ipc = makeIpc();
  (window as unknown as { electron: unknown }).electron = { ipcRenderer: ipc };
  scrollIntoViewMock = jest.fn();
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: scrollIntoViewMock,
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  cleanup();
  if (electronDescriptor) {
    Object.defineProperty(window, 'electron', electronDescriptor);
  } else {
    Reflect.deleteProperty(window, 'electron');
  }
  if (scrollIntoViewDescriptor) {
    Object.defineProperty(
      Element.prototype,
      'scrollIntoView',
      scrollIntoViewDescriptor,
    );
  } else {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  }
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('DeathsPanel shared cue cards', () => {
  it('resolves a pending cue jump after annotations load, scrolling and clearing once', async () => {
    let resolveAnnotations!: (value: PullAnnotations) => void;
    ipc.getDeaths.mockImplementation(
      () =>
        new Promise<PullAnnotations>((resolve) => {
          resolveAnnotations = resolve;
        }),
    );
    const cueJump = makeCueJump({ requestId: 11, timestamp: 15 });
    const { rerender, onSeek, onCueJumpHandled } = renderPanel({ cueJump });
    expect(onSeek).not.toHaveBeenCalled();
    expect(await screen.findByText('Analyzing deaths…')).toBeInTheDocument();

    resolveAnnotations(
      makeAnnotations({
        deaths: [makeDeath({ guid: OWN, timestamp: 15 })],
      }),
    );
    await waitFor(() => expect(deathRow(`${OWN}-15`)).not.toBeNull());
    await waitFor(() => expect(onSeek).toHaveBeenCalledWith(12));
    expect(onCueJumpHandled).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(scrollIntoViewMock).toHaveBeenCalledWith({
        block: 'center',
        behavior: 'smooth',
      }),
    );
    const scrollCount = scrollIntoViewMock.mock.calls.length;

    rerender(makePanel({ cueJump: { ...cueJump }, onSeek, onCueJumpHandled }));
    expect(onCueJumpHandled).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(scrollCount);
  });

  it('does not consume or seek a pending jump for another video', async () => {
    const cueJump = makeCueJump({ requestId: 12, videoName: 'other.mp4' });
    const { rerender, onSeek, onCueJumpHandled } = renderPanel({ cueJump });
    await waitFor(() => expect(deathRow(`${OWN}-5.7`)).not.toBeNull());
    expect(ipc.getDeaths).toHaveBeenCalledTimes(1);
    expect(onSeek).not.toHaveBeenCalled();
    expect(onCueJumpHandled).not.toHaveBeenCalled();

    rerender(
      makePanel({
        cueJump: { ...cueJump, videoName: 'pull.mp4' },
        onSeek,
        onCueJumpHandled,
      }),
    );
    await waitFor(() => expect(onSeek).toHaveBeenCalledWith(2.7));
    expect(onCueJumpHandled).toHaveBeenCalledTimes(1);
  });

  it('consumes a pending jump without seeking when the target death is missing', async () => {
    const cueJump = makeCueJump({
      requestId: 13,
      guid: 'Player-1-missing',
    });
    const { onSeek, onCueJumpHandled } = renderPanel({ cueJump });
    await waitFor(() => expect(deathRow(`${OWN}-5.7`)).not.toBeNull());
    await waitFor(() => expect(onCueJumpHandled).toHaveBeenCalledTimes(1));
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('jumps to another player death row from the shared cue jump', async () => {
    const otherGuid = 'Player-1-Other';
    ipc.getDeaths.mockResolvedValue(
      makeAnnotations({
        deaths: [
          makeDeath({
            name: 'Other',
            guid: otherGuid,
            timestamp: 8.25,
            isOwn: false,
          }),
        ],
      }),
    );
    const cueJump = makeCueJump({
      requestId: 14,
      guid: otherGuid,
      timestamp: 8.25,
    });
    const { onSeek, onCueJumpHandled } = renderPanel({ cueJump });
    await waitFor(() => expect(deathRow(`${otherGuid}-8.25`)).not.toBeNull());
    await waitFor(() => expect(onSeek).toHaveBeenCalledWith(5.25));
    expect(onCueJumpHandled).toHaveBeenCalledTimes(1);
  });

  it('does not seek when clicking or focusing defensive and debuff details', async () => {
    ipc.getDeaths.mockResolvedValue(
      makeAnnotations({
        deaths: [
          makeDeath({
            defensiveOptions: [
              {
                id: 871,
                name: 'Shield Wall',
                cooldownSec: 120,
                state: 'available',
              },
              {
                id: 198589,
                name: 'Blur',
                cooldownSec: 60,
                state: 'cooldown',
                remainingSec: 42,
              },
            ],
            debuffs: [
              {
                id: 1299838,
                name: 'Venom Rupture',
                sourceName: 'Boss',
                selfApplied: false,
                appliedAt: 1,
                removedAt: 4,
              },
            ],
          }),
        ],
      }),
    );
    const { onSeek } = renderPanel();
    const ready = await screen.findByLabelText(
      'Shield Wall: Ready at death · 2m cooldown',
    );
    const cooldown = screen.getByLabelText('Blur: On cooldown · 42s');
    const warning = screen.getByLabelText('No defensive active at death');
    const debuff = screen.getByLabelText('Venom Rupture debuff details');

    fireEvent.click(ready);
    fireEvent.focus(cooldown);
    fireEvent.keyDown(cooldown, { key: 'Enter' });
    fireEvent.click(warning);
    fireEvent.click(debuff);

    expect(onSeek).not.toHaveBeenCalled();
  });

  it('shows the last defensive cast when none are active or configured', async () => {
    ipc.getDeaths.mockResolvedValue(
      makeAnnotations({
        deaths: [
          makeDeath({
            lastDefensiveCast: { name: 'Sprint', at: 1, beforeDeath: 4.7 },
          }),
        ],
      }),
    );
    renderPanel();
    expect(
      await screen.findByLabelText('No defensive active at death'),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText('Last defensive cast: Sprint, 5s before death'),
    ).toBeInTheDocument();
  });

  it('leaves cue cards to the Raids rail while still rendering death rows from shared annotations', async () => {
    const fallbackDeath = makeDeath({ guid: OWN, timestamp: 12 });
    const fallbackCard = makeCard({
      id: 'fallback-card',
      timestamp: 12,
      primary: 'Log unavailable - review later.',
      finding: 'watch',
      findingLabel: 'Watch for',
      fallback: true,
      watch: true,
      recap: undefined,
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
    expect(screen.queryByText('Next-pull cues')).not.toBeInTheDocument();
    expect(screen.queryByText(fallbackCard.primary)).not.toBeInTheDocument();
    expect(container.querySelector('[data-cue-card]')).toBeNull();
    expect(deathRow(`${OWN}-12`, container)).not.toBeNull();
    expect(screen.getByText('unknown')).toBeInTheDocument();
    expect(
      screen.getByLabelText('No defensive active at death'),
    ).toBeInTheDocument();
  });

  it('shows the explicit error without any cue section for a legacy response', async () => {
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
