/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { cleanup, render, screen } from '@testing-library/react';
import type { DeathFacts, SpellInfo } from 'main/deaths/types';
import DebuffChip from 'renderer/DebuffChip';
import DebuffTooltipContent from 'renderer/DebuffTooltipContent';
import {
  buildDeathDebuffs,
  debuffAriaLabel,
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

afterEach(cleanup);

describe('debuffDisplay', () => {
  it('formats elapsed seconds with compact rounding', () => {
    expect(formatAgo(-1)).toBe('0.0s');
    expect(formatAgo(2.34)).toBe('2.3s');
    expect(formatAgo(9.96)).toBe('10.0s');
    expect(formatAgo(10)).toBe('10s');
    expect(formatAgo(15.4)).toBe('15s');
  });

  it('builds active and expired timing labels', () => {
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

  it('drops no-duration spells while keeping unresolved spell metadata', () => {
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
    const death = makeDeath({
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

    expect(buildDeathDebuffs(death, spellInfos)).toEqual([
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

  it('renders active and expired chips with distinct state styling', () => {
    const { rerender } = render(<DebuffChip item={item()} />);
    const active = screen.getByLabelText('Shadow Flame debuff details');
    expect(active).toHaveTextContent('Shadow Flame');
    expect(active).toHaveClass('bg-card');
    expect(active).not.toHaveClass('border-dashed');

    rerender(<DebuffChip item={item({ removedAt: 7.5 })} />);
    const expired = screen.getByLabelText('Shadow Flame debuff details');
    expect(expired).toHaveClass('border-dashed');
  });

  it('renders tooltip description, loading fallback, and timing details', () => {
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
  });
});
