/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import CueRail from 'renderer/CueRail';
import CueTakeover from 'renderer/CueTakeover';
import type { CueRecap } from 'main/cues/types';
import { makeCard } from 'testFixtures/cueFixtures';

jest.mock('renderer/components/Tooltip/Tooltip', () => {
  const React = require('react');
  return {
    Tooltip: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    TooltipProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

const ipc = {
  getSpellInfo: jest.fn(),
};

const SPELLS = {
  '1001': { id: 1001, name: 'Shield Wall', icon: 'ability_warrior_shieldwall' },
  '1002': { id: 1002, name: 'Last Stand', icon: 'spell_holy_ashestoashes' },
};

beforeEach(() => {
  ipc.getSpellInfo.mockReset();
  ipc.getSpellInfo.mockResolvedValue(SPELLS);
  (window as unknown as { electron: unknown }).electron = { ipcRenderer: ipc };
});

afterEach(cleanup);

function recapWith(overrides: Partial<CueRecap>): CueRecap {
  return { ...makeCard().recap!, ...overrides };
}

const first = makeCard({
  id: 'death-1',
  timestamp: 5.7,
  finding: 'recap',
  findingLabel: 'Death recap',
  primary: 'Extinguish killed you at 0:06 · 100 damage · HP 40% → 0%.',
  recap: recapWith({
    defensiveStates: [
      {
        abilityId: 1001,
        abilityName: 'Shield Wall',
        cooldownSec: 120,
        state: 'active',
        certainty: 'observed',
        basis: 'aura',
        text: 'Shield Wall: observed active (aura).',
      },
    ],
  }),
});

const second = makeCard({
  id: 'death-2',
  timestamp: 14,
  finding: 'timingCue',
  findingLabel: 'Timing cue',
  primary:
    'Extinguish killed you at 0:14 · 100 damage · HP 40% → 0%. Next pull: use Shield Wall about 3s later.',
  repeat: true,
  repeatCallout: 'Same killing blow as the last pull: Extinguish at ~0:14.',
  recap: recapWith({
    defensiveStates: [
      {
        abilityId: 1001,
        abilityName: 'Shield Wall',
        cooldownSec: 120,
        state: 'active',
        certainty: 'observed',
        basis: 'aura',
        text: 'Shield Wall: observed active (aura).',
      },
      {
        abilityId: 1002,
        abilityName: 'Last Stand',
        cooldownSec: 45,
        state: 'ready',
        certainty: 'estimated',
        basis: 'observed-casts',
        text: 'Last Stand: estimated ready (based on logged casts; pre-window history is not logged).',
      },
    ],
    nextAction: {
      kind: 'delayDefensive',
      abilityId: 1001,
      abilityName: 'Shield Wall',
      shiftSec: 3,
      shortText: 'Shield Wall +3s',
      text: 'Shield Wall expired before Extinguish. Consider pressing Shield Wall about 3s later.',
      evidence: {
        abilityId: 1001,
        abilityName: 'Shield Wall',
        castAt: 6,
        coverageEndAt: 14,
        gapSec: 1.2,
        coverageBasis: 'cast-duration',
        earlierPullStart: 0,
        occurrenceStartAt: 7,
        occurrenceEndAt: 7,
        occurrenceDamage: 100,
        occurrenceHpBeforePct: 40,
        samePhase: true,
        sameSpec: true,
      },
    },
  }),
});

describe('CueRail', () => {
  it('shows the newest cue in the pinned rail with observed defensive states and working Details, navigation, jump, and dismiss', async () => {
    const onJump = jest.fn();
    const onDismiss = jest.fn();
    const { container } = render(
      <CueRail
        cards={[first, second]}
        bossName="Kith'ix"
        videoAttached
        onJump={onJump}
        onDismiss={onDismiss}
      />,
    );

    expect(container.querySelector('[data-cue-rail]')).not.toBeNull();
    expect(screen.getByText('Timing cue')).toBeInTheDocument();
    expect(screen.getByText('Repeat')).toBeInTheDocument();
    expect(screen.getByText("Kith'ix · 0:14")).toBeInTheDocument();
    expect(
      screen.getByText(
        'Extinguish killed you at 0:14 · 100 damage · HP 40% → 0%. Next pull: use Shield Wall about 3s later.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Shield Wall')).toBeInTheDocument();
    expect(screen.getByText('Last Stand')).toBeInTheDocument();
    expect(screen.getByText('Active at death')).toBeInTheDocument();
    expect(
      screen.getByText('Ready at death · 45s cooldown · est.'),
    ).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();

    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-defensive-bucket] img'),
      ).toHaveLength(2),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Previous cue' }));
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.getByText('Death recap')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Extinguish killed you at 0:06 · 100 damage · HP 40% → 0%.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next cue' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByText('Defensives at death')).toBeInTheDocument();
    expect(
      screen.getAllByLabelText('Shield Wall: Active at death').length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole('button', { name: 'This was not helpful' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Jump to death' }));
    expect(onJump).toHaveBeenCalledWith(first);

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss cue rail' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('shows the cue before video attaches with a disabled processing jump', () => {
    const onJump = jest.fn();
    render(
      <CueRail
        cards={[first]}
        bossName="Kith'ix"
        videoAttached={false}
        onJump={onJump}
        onDismiss={jest.fn()}
      />,
    );
    const jump = screen.getByRole('button', { name: 'Video processing' });
    expect(jump).toBeDisabled();
    expect(jump).toHaveAttribute(
      'title',
      'Video still processing — jump unlocks when it attaches',
    );
    fireEvent.click(jump);
    expect(onJump).not.toHaveBeenCalled();
  });
});

describe('CueTakeover', () => {
  it('is centered in a modal dialog, navigates cards, jumps, and dismisses by button, X, backdrop, and Escape', async () => {
    const onJump = jest.fn();
    const onDismiss = jest.fn();
    render(
      <CueTakeover
        cards={[first, second]}
        bossName="Kith'ix"
        videoAttached
        onJump={onJump}
        onDismiss={onDismiss}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Next pull cue' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText("Next pull cue · Kith'ix")).toBeInTheDocument();
    expect(
      screen.getByText('You were killed by Big Hit (-60)'),
    ).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();
    expect(screen.getByText('Next pull cue')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Previous cue' }));
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(
      screen.getByText('You were killed by Big Hit (-60)'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Next pull cue')).not.toBeInTheDocument();

    await waitFor(() =>
      expect(
        dialog.querySelectorAll('[data-defensive-bucket] img'),
      ).toHaveLength(1),
    );
    expect(
      screen.queryByRole('button', { name: 'This was not helpful' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Jump to death' }));
    expect(onJump).toHaveBeenCalledWith(first);

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss cue card' }));
    expect(onDismiss).toHaveBeenCalledTimes(2);

    fireEvent.mouseDown(dialog);
    expect(onDismiss).toHaveBeenCalledTimes(3);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalledTimes(4);
  });
});
