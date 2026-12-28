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

const cueOverlay = () => document.querySelector('[data-cue-overlay]');
const showButton = () => screen.getByRole('button', { name: 'Show cue' });

afterEach(cleanup);

const cue = (props: Partial<Parameters<typeof CueOverlay>[0]> = {}) => (
  <CueOverlay
    cards={[first, second]}
    videoAttached
    onJump={jest.fn()}
    {...props}
  />
);

describe('CueOverlay', () => {
  it('renders nothing when there are no cards', () => {
    const { container } = render(cue({ cards: [] }));

    expect(container).toBeEmptyDOMElement();
    expect(cueOverlay()).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Show cue' }),
    ).not.toBeInTheDocument();
  });

  it('starts minimized with a glow and opens into an opaque overlay over the video', () => {
    const { container } = render(cue({ selectedId: 'death-2' }));

    expect(cueOverlay()).toBeNull();
    const show = showButton();
    expect(show).toHaveAttribute('data-cue-glow', 'true');
    expect(show).not.toHaveClass('animate-cue-glow');
    fireEvent.click(show);

    const overlay = cueOverlay();
    expect(overlay).not.toBeNull();
    expect(overlay).toHaveAttribute('data-cue-overlay-actionable', 'true');
    expect(overlay).toHaveClass(
      'absolute',
      'end-3',
      'bg-background',
      'w-[30rem]',
    );
    expect(overlay).toHaveClass('ring-1', 'ring-border');
    const header = overlay!.querySelector('header');
    const title = screen.getByRole('heading', {
      name: 'You were killed by Big Hit (-60)',
    });
    const hide = screen.getByRole('button', { name: 'Hide cue' });
    expect(header).toContainElement(title);
    expect(header).toContainElement(hide);
    expect(overlay).toHaveAttribute('aria-labelledby', title.id);
    expect(hide).toHaveAttribute('title', 'Minimize cue');
    expect(hide).toHaveClass('h-8', 'rounded-tr-lg');
    expect(hide).toHaveAttribute('data-actionable', 'true');

    const card = overlay!.querySelector('[data-cue-card="death-2"]');
    expect(card).not.toBeNull();
    expect(card).not.toContainElement(title);
    expect(card?.parentElement).toHaveClass(
      'overflow-x-hidden',
      'overflow-y-auto',
      'min-w-0',
    );
    expect(overlay!.querySelector('[data-cue-rail]')).toBeNull();
    expect(container.querySelector('[data-cue-rail]')).toBeNull();
    expect(screen.getByText('Repeat')).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();
    expect(screen.queryByText('Cue', { exact: true })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Dismiss cue' }),
    ).not.toBeInTheDocument();

    const footer = overlay!.querySelector('footer');
    expect(footer).not.toBeNull();
    expect(footer).toContainElement(
      screen.getByRole('button', { name: 'Jump to death' }),
    );
    expect(card?.contains(footer!)).toBe(false);
  });

  it('falls back to the last card when the selected id is unknown', () => {
    render(cue({ selectedId: 'missing' }));
    fireEvent.click(showButton());

    expect(cueOverlay()).not.toBeNull();
    expect(document.querySelector('[data-cue-card="death-2"]')).not.toBeNull();
    expect(document.querySelector('[data-cue-card="death-1"]')).toBeNull();
    expect(screen.getByText('2/2')).toBeInTheDocument();
  });

  it('navigates cards and jumps to the death without an exit action', () => {
    const onSelectCard = jest.fn();
    const onJump = jest.fn();
    render(cue({ selectedId: 'death-2', onSelectCard, onJump }));
    fireEvent.click(showButton());
    const previous = screen.getByRole('button', { name: 'Previous death' });
    const next = screen.getByRole('button', { name: 'Next death' });
    expect(previous).toBeEnabled();
    expect(next).toBeDisabled();
    fireEvent.click(previous);
    expect(onSelectCard).toHaveBeenCalledWith(first);

    fireEvent.click(screen.getByRole('button', { name: 'Jump to death' }));
    expect(onJump).toHaveBeenCalledWith(second);
    expect(
      screen.queryByRole('button', { name: /dismiss/i }),
    ).not.toBeInTheDocument();
  });

  it('moves to the next death and disables previous at the first card', () => {
    const onSelectCard = jest.fn();
    render(cue({ selectedId: 'death-1', onSelectCard }));
    fireEvent.click(showButton());
    expect(
      screen.getByRole('button', { name: 'Previous death' }),
    ).toBeDisabled();
    const next = screen.getByRole('button', { name: 'Next death' });
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(onSelectCard).toHaveBeenCalledWith(second);
    expect(onSelectCard).toHaveBeenCalledTimes(1);
  });

  it('ignores navigation when onSelectCard is omitted', () => {
    render(cue({ selectedId: 'death-2' }));
    fireEvent.click(showButton());
    fireEvent.click(screen.getByRole('button', { name: 'Previous death' }));

    expect(cueOverlay()).not.toBeNull();
    expect(document.querySelector('[data-cue-card="death-2"]')).not.toBeNull();
    expect(document.querySelector('[data-cue-card="death-1"]')).toBeNull();
    expect(screen.getByText('2/2')).toBeInTheDocument();
  });

  it('minimizes to a quiet show cue toggle when there is no actionable insight', () => {
    render(cue({ cards: [first], selectedId: 'death-1' }));

    const toggle = showButton();
    expect(toggle).toHaveAttribute('data-cue-toggle');
    expect(toggle).toHaveAttribute('data-actionable', 'false');
    expect(toggle).toHaveAttribute('data-cue-glow', 'true');
    expect(toggle).toHaveClass('bg-background');

    fireEvent.click(toggle);
    expect(cueOverlay()).not.toBeNull();
    expect(document.querySelector('[data-cue-card="death-1"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Hide cue' }));
    expect(cueOverlay()).toBeNull();
    expect(showButton()).toHaveAttribute('data-cue-glow', 'false');
  });

  it('turns the cue toggle amber when a card has an actionable insight', () => {
    render(cue({ cards: [second], selectedId: 'death-2' }));

    const toggle = showButton();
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

  it('stays actionable when the actionable card is not selected', () => {
    render(cue({ selectedId: 'death-1' }));

    expect(showButton()).toHaveAttribute('data-actionable', 'true');
    fireEvent.click(showButton());
    expect(cueOverlay()).toHaveAttribute('data-cue-overlay-actionable', 'true');
    expect(screen.getByRole('button', { name: 'Hide cue' })).toHaveAttribute(
      'data-actionable',
      'true',
    );
    expect(document.querySelector('[data-cue-card="death-1"]')).not.toBeNull();
    expect(
      document.querySelector('[data-next-action="delayDefensive"]'),
    ).toBeNull();
    expect(document.querySelector('[data-cue-reference-notice]')).toBeNull();
    expect(
      screen.queryByText('This cue is for the latest pull.'),
    ).not.toBeInTheDocument();
    const jump = screen.getByRole('button', { name: 'Jump to death' });
    expect(jump).toBeEnabled();
    expect(jump).toHaveAttribute('title', 'Jump to this death in the video');
  });

  it('auto-minimizes when the video surface becomes compact', () => {
    const { rerender } = render(
      cue({ cards: [second], selectedId: 'death-2' }),
    );
    fireEvent.click(showButton());
    expect(cueOverlay()).not.toBeNull();

    rerender(cue({ cards: [second], selectedId: 'death-2', compact: true }));
    expect(cueOverlay()).toBeNull();
    expect(showButton()).toHaveAttribute('data-actionable', 'true');
  });

  it('handles compact on mount and across repeated transitions', () => {
    const props = { cards: [second], selectedId: 'death-2' };
    const { rerender } = render(cue({ ...props, compact: true }));
    expect(cueOverlay()).toBeNull();
    fireEvent.click(showButton());
    expect(cueOverlay()).not.toBeNull();

    rerender(cue({ ...props, compact: false }));
    expect(cueOverlay()).not.toBeNull();
    rerender(cue({ ...props, compact: true }));
    expect(cueOverlay()).toBeNull();

    fireEvent.click(showButton());
    expect(cueOverlay()).not.toBeNull();
    rerender(cue({ ...props, compact: false }));
    expect(cueOverlay()).not.toBeNull();
    rerender(cue({ ...props, compact: true }));
    expect(cueOverlay()).toBeNull();
    expect(showButton()).toHaveAttribute('data-actionable', 'true');
  });

  it('stays visible on another pull and links back to the latest pull', () => {
    const onJump = jest.fn();
    render(
      cue({
        cards: [first, second],
        selectedId: 'death-2',
        isCuePull: false,
        onJump,
      }),
    );

    fireEvent.click(showButton());
    expect(cueOverlay()).not.toBeNull();
    const notice = screen.getByText('This cue is for the latest pull.');
    expect(notice).toBeInTheDocument();
    const back = screen.getByRole('button', { name: 'Back to latest pull' });
    expect(back).toBeEnabled();
    fireEvent.click(back);
    expect(onJump).toHaveBeenCalledWith(second);
  });

  it('shows a disabled jump until the video attaches', () => {
    const onJump = jest.fn();
    const { rerender } = render(
      cue({ cards: [first], videoAttached: false, onJump }),
    );
    fireEvent.click(showButton());
    expect(
      screen.getByRole('button', { name: 'Video not attached yet' }),
    ).toBeDisabled();
    expect(onJump).not.toHaveBeenCalled();

    rerender(cue({ cards: [first], onJump }));
    expect(
      screen.queryByRole('button', { name: 'Video not attached yet' }),
    ).not.toBeInTheDocument();
    const jump = screen.getByRole('button', { name: 'Jump to death' });
    expect(jump).toBeEnabled();
    fireEvent.click(jump);
    expect(onJump).toHaveBeenCalledWith(first);
  });
});
