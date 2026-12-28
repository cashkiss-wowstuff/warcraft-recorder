/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import type { DeathFacts, SpellInfo } from 'main/deaths/types';
import type { RendererVideo } from 'main/types';
import DebuffChip from 'renderer/DebuffChip';
import DebuffTooltipContent from 'renderer/DebuffTooltipContent';
import DeathsPanel from 'renderer/DeathsPanel';
import { TooltipProvider } from 'renderer/components/Tooltip/Tooltip';
import {
  buildDeathDebuffs,
  debuffAriaLabel,
  debuffState,
  debuffTiming,
  formatAgo,
  type DebuffItem,
} from 'renderer/debuffDisplay';

const makeDeath = (overrides: Partial<DeathFacts> = {}): DeathFacts => ({
  name: 'Norm',
  guid: 'Player-1-Own',
  timestamp: 10,
  isOwn: true,
  defensives: [],
  defensiveOptions: [],
  debuffs: [],
  nearbyDeaths: [],
  castsLast15s: [],
  ...overrides,
});

const item = (overrides: Partial<DebuffItem> = {}): DebuffItem => ({
  abilityId: 1,
  abilityName: 'Shadow Flame',
  sourceName: 'Boss',
  selfApplied: false,
  ...overrides,
});

const electronDescriptor = Object.getOwnPropertyDescriptor(window, 'electron');
const resizeObserverDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'ResizeObserver',
);

afterEach(cleanup);

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  if (electronDescriptor) {
    Object.defineProperty(window, 'electron', electronDescriptor);
  } else {
    Reflect.deleteProperty(window, 'electron');
  }
  if (resizeObserverDescriptor) {
    Object.defineProperty(
      globalThis,
      'ResizeObserver',
      resizeObserverDescriptor,
    );
  } else {
    Reflect.deleteProperty(globalThis, 'ResizeObserver');
  }
});

describe('debuffDisplay', () => {
  it('clamps negative time and switches from one decimal to whole seconds at ten', () => {
    expect(formatAgo(-1)).toBe('0.0s');
    expect(formatAgo(2.34)).toBe('2.3s');
    expect(formatAgo(9.96)).toBe('10.0s');
    expect(formatAgo(9.999)).toBe('10.0s');
    expect(formatAgo(10)).toBe('10s');
    expect(formatAgo(15.4)).toBe('15s');
  });

  it('computes debuff state and active, expired, and zero-timestamp timing exactly', () => {
    expect(debuffState(item())).toBe('active');
    expect(debuffState(item({ removedAt: 0 }))).toBe('expired');
    expect(debuffTiming(item({ appliedAt: 0 }), 10)).toEqual({
      expired: false,
      appliedBefore: 10,
      endedBefore: undefined,
      stateLabel: 'Active at death',
      appliedLabel: 'Applied 10s before death',
    });
    expect(debuffTiming(item({ removedAt: 0 }), 10)).toEqual({
      expired: true,
      appliedBefore: undefined,
      endedBefore: 10,
      stateLabel: 'Ended 10s before death',
      appliedLabel: undefined,
    });
    expect(debuffTiming(item({ appliedAt: 2 }), 10)).toEqual({
      expired: false,
      appliedBefore: 8,
      endedBefore: undefined,
      stateLabel: 'Active at death',
      appliedLabel: 'Applied 8.0s before death',
    });
    expect(debuffTiming(item({ appliedAt: 2, removedAt: 7.5 }), 10)).toEqual({
      expired: true,
      appliedBefore: 8,
      endedBefore: 2.5,
      stateLabel: 'Ended 2.5s before death',
      appliedLabel: 'Applied 8.0s before death',
    });
    expect(debuffTiming(item({ removedAt: 12 }), 10)).toEqual({
      expired: true,
      appliedBefore: undefined,
      endedBefore: -2,
      stateLabel: 'Ended 0.0s before death',
      appliedLabel: undefined,
    });
  });

  it('builds debuffs while dropping no-duration spells and preserving unresolved ones', () => {
    const spellInfos: Record<string, SpellInfo> = {
      '1': {
        id: 1,
        name: 'Permanent Aura',
        description: '',
        hasDuration: false,
      },
      '2': {
        id: 2,
        name: 'Shadow Flame',
        description: 'Burns.',
        hasDuration: true,
      },
    };
    const dead = makeDeath({
      debuffs: [
        {
          id: 1,
          name: 'Permanent Aura',
          sourceName: 'Boss',
          selfApplied: false,
          appliedAt: 1,
        },
        {
          id: 2,
          name: 'Shadow Flame',
          sourceName: 'Boss',
          selfApplied: false,
          appliedAt: 2,
          removedAt: 7.5,
        },
        {
          id: 3,
          name: 'Unresolved',
          sourceName: 'Self',
          selfApplied: true,
        },
      ],
    });

    expect(buildDeathDebuffs(dead, spellInfos)).toStrictEqual([
      {
        abilityId: 2,
        abilityName: 'Shadow Flame',
        sourceName: 'Boss',
        selfApplied: false,
        appliedAt: 2,
        removedAt: 7.5,
      },
      {
        abilityId: 3,
        abilityName: 'Unresolved',
        sourceName: 'Self',
        selfApplied: true,
        appliedAt: undefined,
        removedAt: undefined,
      },
    ]);
    expect(debuffAriaLabel(item())).toBe('Shadow Flame debuff details');
  });

  it('renders active and expired chips with distinct state styling and custom labels', () => {
    const { rerender } = render(<DebuffChip item={item()} />);
    const active = screen.getByLabelText('Shadow Flame debuff details');
    expect(active).toHaveTextContent('Shadow Flame');
    expect(active).toHaveClass('bg-card');
    expect(active).not.toHaveClass('border-dashed');

    rerender(<DebuffChip item={item({ removedAt: 7.5 })} />);
    const expired = screen.getByLabelText('Shadow Flame debuff details');
    expect(expired).toHaveClass('border-dashed');

    rerender(<DebuffChip item={item()} aria-label="Custom debuff label" />);
    const custom = screen.getByLabelText('Custom debuff label');
    expect(custom).toHaveTextContent('Shadow Flame');
    expect(custom).toHaveClass('bg-card');
    expect(
      screen.queryByLabelText('Shadow Flame debuff details'),
    ).not.toBeInTheDocument();
  });

  it('renders tooltip spell details, timing lines, and loading and missing-description fallbacks', () => {
    const debuff = item({ appliedAt: 2, removedAt: 7.5 });
    const { rerender } = render(
      <DebuffTooltipContent
        item={debuff}
        atTimestamp={10}
        spellInfo={{
          id: 1,
          name: 'Shadow Flame',
          description: 'Burns the target.',
          hasDuration: true,
        }}
        spellInfoLoading={false}
      />,
    );
    expect(screen.getByText('Shadow Flame')).toBeInTheDocument();
    expect(screen.getByText('From Boss')).toBeInTheDocument();
    expect(screen.getByText('Burns the target.')).toBeInTheDocument();
    expect(screen.getByText('Ended 2.5s before death')).toBeInTheDocument();
    expect(screen.getByText('Applied 8.0s before death')).toBeInTheDocument();

    rerender(
      <DebuffTooltipContent item={debuff} atTimestamp={10} spellInfoLoading />,
    );
    expect(screen.getByText('Loading description…')).toBeInTheDocument();

    rerender(
      <DebuffTooltipContent
        item={debuff}
        atTimestamp={10}
        spellInfoLoading={false}
      />,
    );
    expect(screen.getByText('No description available.')).toBeInTheDocument();
    expect(screen.getByText('Shadow Flame')).toBeInTheDocument();
    expect(screen.queryByText('Loading description…')).not.toBeInTheDocument();
  });

  it('wires DeathRow debuff chips to tooltip content through DeathsPanel', async () => {
    const onSeek = jest.fn();
    let resolveSpells: (value: Record<string, SpellInfo>) => void = () =>
      undefined;
    const spells = new Promise<Record<string, SpellInfo>>((resolve) => {
      resolveSpells = resolve;
    });
    const ipc = {
      getDeaths: jest.fn().mockResolvedValue({
        encounterId: 3421,
        encounterName: 'Test Boss',
        encounterStartMs: 1000,
        logFile: 'WoWCombatLog.txt',
        deaths: [
          makeDeath({
            timestamp: 10,
            debuffs: [
              {
                id: 42,
                name: 'Shadow Flame',
                sourceName: 'Boss',
                selfApplied: false,
                appliedAt: 2,
                removedAt: 7.5,
              },
              {
                id: 43,
                name: 'Unresolved Poison',
                sourceName: 'Boss',
                selfApplied: false,
                appliedAt: 0,
              },
            ],
          }),
        ],
      }),
      getDeathsSettings: jest
        .fn()
        .mockResolvedValue({ clipBeforeSec: 20, clipAfterSec: 4 }),
      getDiscordDeathClipStatuses: jest.fn().mockResolvedValue([]),
      getSpellInfo: jest.fn(() => spells),
      getWcl: jest.fn().mockResolvedValue({ links: {} }),
      on: jest.fn(() => jest.fn()),
      sendMessage: jest.fn(),
    };
    (window as unknown as { electron: unknown }).electron = {
      ipcRenderer: ipc,
    };
    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      value: class {
        observe() {
          /* jsdom stub */
        }
        unobserve() {
          /* jsdom stub */
        }
        disconnect() {
          /* jsdom stub */
        }
      },
    });
    const video = {
      videoName: 'pull.mp4',
      cloud: false,
      start: 1000,
      duration: 60,
      encounterID: 3421,
      player: { _GUID: 'Player-1-Own', _name: 'Norm' },
    } as unknown as RendererVideo;

    render(
      <TooltipProvider>
        <DeathsPanel video={video} onSeek={onSeek} onClip={jest.fn()} />
      </TooltipProvider>,
    );

    const expired = await screen.findByLabelText('Shadow Flame debuff details');
    const active = screen.getByLabelText('Unresolved Poison debuff details');
    expect(screen.getByText('Debuffs')).toBeInTheDocument();

    fireEvent.focus(expired);
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'Loading description…',
    );
    fireEvent.blur(expired);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    await act(async () => {
      resolveSpells({
        '42': {
          id: 42,
          name: 'Shadow Flame',
          description: 'Burns the target.',
          hasDuration: true,
        },
      });
      await spells;
    });

    fireEvent.focus(expired);
    const expiredTooltip = screen.getByRole('tooltip');
    expect(expiredTooltip).toHaveTextContent('From Boss');
    expect(expiredTooltip).toHaveTextContent('Burns the target.');
    expect(expiredTooltip).toHaveTextContent('Ended 2.5s before death');
    expect(expiredTooltip).toHaveTextContent('Applied 8.0s before death');

    fireEvent.click(expired);
    expect(onSeek).not.toHaveBeenCalled();
    fireEvent.blur(expired);

    fireEvent.focus(active);
    const activeTooltip = screen.getByRole('tooltip');
    expect(activeTooltip).toHaveTextContent('Unresolved Poison');
    expect(activeTooltip).toHaveTextContent('No description available.');
    expect(activeTooltip).toHaveTextContent('Applied 10s before death');

    fireEvent.click(
      screen.getByRole('button', {
        name: "Play from before Norm's death at 0:12",
      }),
    );
    expect(onSeek).toHaveBeenCalledWith(7);
  });
});
