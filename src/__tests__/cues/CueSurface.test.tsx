/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import CueOverlay from 'renderer/CueOverlay';
import type { CueRecap } from 'main/cues/types';
import { makeCard } from 'testFixtures/cueFixtures';

jest.mock('renderer/useCueSpellInfos', () => () => ({}));

function recapWith(overrides: Partial<CueRecap>): CueRecap {
  return { ...makeCard().recap!, ...overrides };
}

const first = makeCard({
  id: 'death-1',
  timestamp: 5.7,
  finding: 'recap',
  findingLabel: 'Death recap',
  primary: 'Extinguish killed you at 0:06 · 100 damage · HP 40% → 0%.',
  recap: recapWith({}),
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
    nextAction: {
      kind: 'delayDefensive',
      abilityId: 1001,
      abilityName: 'Shield Wall',
      shiftSec: 3,
      shortText: 'Shield Wall +3s',
      text: 'You lived through this 2 pulls ago. What changed? Delay Shield Wall by 3s, or ask for an external to cover Extinguish.',
      evidence: {
        abilityId: 1001,
        abilityName: 'Shield Wall',
        castAt: 6,
        coverageEndAt: 14,
        gapSec: 1.2,
        coverageBasis: 'cast-duration',
        earlierPullStart: 0,
        earlierPullNumber: 1,
        earlierPullsAgo: 2,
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

afterEach(cleanup);

describe('CueOverlay', () => {
  it('starts minimized with a glow and opens into an opaque overlay over the video', () => {
    const { container } = render(
      <CueOverlay
        cards={[first, second]}
        videoAttached
        selectedId="death-2"
        onJump={jest.fn()}
      />,
    );

    expect(container.querySelector('[data-cue-overlay]')).toBeNull();
    const show = screen.getByRole('button', { name: 'Show cue' });
    expect(show).toHaveAttribute('data-cue-glow', 'true');
    expect(show).not.toHaveClass('animate-cue-glow');
    fireEvent.click(show);

    const overlay = container.querySelector('[data-cue-overlay]');
    expect(overlay).not.toBeNull();
    expect(overlay).toHaveAttribute('data-cue-overlay-actionable', 'true');
    expect(overlay).toHaveClass(
      'absolute',
      'end-3',
      'bg-background',
      'w-[30rem]',
    );
    const header = overlay!.querySelector('header');
    const title = screen.getByRole('heading', {
      name: 'You were killed by Big Hit (-60)',
    });
    const hide = screen.getByRole('button', { name: 'Hide cue' });
    expect(header).toContainElement(title);
    expect(header).toContainElement(hide);
    expect(overlay).toHaveAttribute('aria-labelledby', title.id);
    expect(overlay).toHaveClass('ring-1', 'ring-border');
    expect(hide).toHaveAttribute('title', 'Minimize cue');
    expect(hide).toHaveClass('h-8', 'rounded-tr-lg');
    expect(
      overlay!.querySelector('[data-cue-card="death-2"]'),
    ).not.toContainElement(title);
    expect(overlay!.querySelector('[data-cue-card="death-2"]')).not.toBeNull();
    expect(
      overlay!.querySelector('[data-cue-card="death-2"]')?.parentElement,
    ).toHaveClass('overflow-x-hidden', 'overflow-y-auto', 'min-w-0');
    expect(overlay!.querySelector('[data-cue-rail]')).toBeNull();
    expect(container.querySelector('[data-cue-rail]')).toBeNull();
    expect(screen.getByText('Repeat')).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();
    expect(screen.queryByText('Cue', { exact: true })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Dismiss cue' }),
    ).not.toBeInTheDocument();
    expect(hide).toHaveAttribute('data-actionable', 'true');

    const footer = overlay!.querySelector('footer');
    expect(footer).not.toBeNull();
    expect(footer).toContainElement(
      screen.getByRole('button', { name: 'Jump to death' }),
    );
    expect(
      overlay!.querySelector('[data-cue-card="death-2"]')?.contains(footer!),
    ).toBe(false);
  });

  it('navigates cards and jumps to the death without an exit action', () => {
    const onSelectCard = jest.fn();
    const onJump = jest.fn();
    render(
      <CueOverlay
        cards={[first, second]}
        videoAttached
        selectedId="death-2"
        onSelectCard={onSelectCard}
        onJump={onJump}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show cue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous death' }));
    expect(onSelectCard).toHaveBeenCalledWith(first);

    fireEvent.click(screen.getByRole('button', { name: 'Jump to death' }));
    expect(onJump).toHaveBeenCalledWith(second);
    expect(
      screen.queryByRole('button', { name: /dismiss/i }),
    ).not.toBeInTheDocument();
  });

  it('minimizes to a quiet show cue toggle when there is no actionable insight', () => {
    render(
      <CueOverlay
        cards={[first]}
        videoAttached
        selectedId="death-1"
        onJump={jest.fn()}
      />,
    );

    const toggle = screen.getByRole('button', { name: 'Show cue' });
    expect(toggle).toHaveAttribute('data-cue-toggle');
    expect(toggle).toHaveAttribute('data-actionable', 'false');
    expect(toggle).toHaveAttribute('data-cue-glow', 'true');
    expect(toggle).toHaveClass('bg-background');

    fireEvent.click(toggle);
    expect(document.querySelector('[data-cue-overlay]')).not.toBeNull();
    expect(document.querySelector('[data-cue-card="death-1"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Hide cue' }));
    expect(document.querySelector('[data-cue-overlay]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show cue' })).toHaveAttribute(
      'data-cue-glow',
      'false',
    );
  });

  it('turns the cue toggle amber when a card has an actionable insight', () => {
    render(
      <CueOverlay
        cards={[second]}
        videoAttached
        selectedId="death-2"
        onJump={jest.fn()}
      />,
    );

    const toggle = screen.getByRole('button', { name: 'Show cue' });
    expect(toggle).toHaveAttribute('data-actionable', 'true');
    expect(toggle).toHaveAttribute('data-cue-glow', 'true');
    expect(toggle).toHaveClass('bg-amber-400');

    fireEvent.click(toggle);
    const hide = screen.getByRole('button', { name: 'Hide cue' });
    expect(hide).toHaveAttribute('data-actionable', 'true');
    expect(hide).toHaveClass('bg-amber-400');
    expect(
      document.querySelector('[data-next-action="delayDefensive"]'),
    ).not.toBeNull();
  });

  it('auto-minimizes when the video surface becomes compact', () => {
    const { rerender } = render(
      <CueOverlay
        cards={[second]}
        videoAttached
        selectedId="death-2"
        onJump={jest.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show cue' }));
    expect(document.querySelector('[data-cue-overlay]')).not.toBeNull();

    rerender(
      <CueOverlay
        cards={[second]}
        videoAttached
        selectedId="death-2"
        compact
        onJump={jest.fn()}
      />,
    );
    expect(document.querySelector('[data-cue-overlay]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show cue' })).toHaveAttribute(
      'data-actionable',
      'true',
    );
  });

  it('stays visible on another pull and links back to the latest pull', () => {
    const onJump = jest.fn();
    render(
      <CueOverlay
        cards={[first, second]}
        videoAttached
        selectedId="death-2"
        isCuePull={false}
        onJump={onJump}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show cue' }));
    expect(document.querySelector('[data-cue-overlay]')).not.toBeNull();
    expect(
      screen.getByText('This cue is for the latest pull.'),
    ).toBeInTheDocument();
    const back = screen.getByRole('button', { name: 'Back to latest pull' });
    expect(back).toBeEnabled();
    fireEvent.click(back);
    expect(onJump).toHaveBeenCalledWith(second);
  });

  it('shows a disabled jump until the video attaches', () => {
    render(
      <CueOverlay cards={[first]} videoAttached={false} onJump={jest.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show cue' }));
    expect(
      screen.getByRole('button', { name: 'Video not attached yet' }),
    ).toBeDisabled();
  });
});
