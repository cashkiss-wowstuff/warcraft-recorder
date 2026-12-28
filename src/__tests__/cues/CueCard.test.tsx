/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import CueCard from 'renderer/CueCard';
import type { SpellInfo } from 'main/deaths/types';
import type { CueRecap } from 'main/cues/types';
import {
  SPELL_BARRIER,
  SPELL_ICE_BLOCK,
  makeCard,
} from 'testFixtures/cueFixtures';

afterEach(cleanup);

jest.mock('renderer/components/Tooltip/Tooltip', () => {
  const React = require('react');
  return {
    Tooltip: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    TooltipProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

const SPELL_INFOS: Record<string, SpellInfo> = {
  '45438': {
    id: 45438,
    name: 'Ice Block',
    icon: 'spell_frost_frost',
  } as SpellInfo,
  '235450': {
    id: 235450,
    name: 'Prismatic Barrier',
    icon: 'spell_arcane_prismaticcloak',
  } as SpellInfo,
  '20594': {
    id: 20594,
    name: 'Stoneform',
    icon: 'spell_shadow_unholystrength',
  } as SpellInfo,
  '1299838': {
    id: 1299838,
    name: 'Venom Rupture',
    description: 'Deals heavy Nature damage.',
    hasDuration: true,
  } as SpellInfo,
};

function recapWith(overrides: Partial<CueRecap> = {}): CueRecap {
  const base = makeCard().recap!;
  return { ...base, ...overrides };
}

describe('CueCard', () => {
  it('renders the compact death recap with a visual timeline and incoming context', () => {
    const card = makeCard({
      id: 'card-1',
      timestamp: 17.2,
      finding: 'recap',
      findingLabel: 'Death recap',
      primary:
        'Big Hit killed you at 0:17 · 60 damage, 10 overkill · HP 50% → 0%.',
      recap: recapWith({
        leadUp: [
          {
            kind: 'defensive-cast',
            at: 8,
            beforeLethalSec: 9.2,
            abilityId: SPELL_ICE_BLOCK,
            abilityName: 'Ice Block',
            certainty: 'observed',
            text: 'Pressed Ice Block.',
          },
          {
            kind: 'defensive-cast',
            at: 13.5,
            beforeLethalSec: 3.7,
            abilityId: SPELL_BARRIER,
            abilityName: 'Prismatic Barrier',
            certainty: 'observed',
            text: 'Pressed Prismatic Barrier.',
          },
          {
            kind: 'heal',
            at: 15.5,
            beforeLethalSec: 1.7,
            abilityId: 8001,
            abilityName: 'Flash Heal',
            amount: 20,
            hpAfterPct: 90,
            certainty: 'observed',
            text: 'Flash Heal healed 20 (HP 90%).',
          },
          {
            kind: 'damage',
            at: 16,
            beforeLethalSec: 1.2,
            abilityId: 900002,
            abilityName: 'Shadow Bolt',
            amount: 40,
            hpBeforePct: 90,
            hpAfterPct: 50,
            certainty: 'observed',
            text: 'Shadow Bolt hit for 40 (HP 90% → 50%).',
          },
        ],
        timeline: {
          windowSec: 10,
          startAt: 7.2,
          endAt: 17.2,
          damage: [
            {
              at: 13,
              abilityName: 'Big Hit',
              amount: 30,
              hpBeforePct: 100,
              hpAfterPct: 70,
            },
            {
              at: 16,
              abilityName: 'Shadow Bolt',
              amount: 40,
              hpBeforePct: 90,
              hpAfterPct: 50,
            },
            {
              at: 17.2,
              abilityName: 'Big Hit',
              amount: 60,
              hpBeforePct: 50,
              hpAfterPct: 0,
            },
          ],
          defensives: [
            {
              abilityId: SPELL_ICE_BLOCK,
              abilityName: 'Ice Block',
              pressedAt: 8,
              activeFrom: 8,
              activeTo: 16,
              activeCertainty: 'estimated',
            },
            {
              abilityId: SPELL_BARRIER,
              abilityName: 'Prismatic Barrier',
              pressedAt: 13.5,
              activeFrom: 13.5,
              activeTo: 17.2,
              activeCertainty: 'observed',
            },
          ],
        },
        incoming: {
          windowSec: 6,
          hitCount: 3,
          totalAmount: 130,
          abilities: ['Big Hit', 'Shadow Bolt'],
          text: 'Incoming in the 6s before death: 3 hits, 130 damage — Big Hit ×2, Shadow Bolt.',
        },
        defensiveStates: [
          {
            abilityId: SPELL_BARRIER,
            abilityName: 'Prismatic Barrier',
            state: 'active',
            certainty: 'observed',
            basis: 'aura',
            text: 'Prismatic Barrier: observed active (aura).',
          },
          {
            abilityId: SPELL_ICE_BLOCK,
            abilityName: 'Ice Block',
            state: 'cooldown',
            certainty: 'estimated',
            basis: 'observed-casts',
            remainingSec: 231,
            text: 'Ice Block: estimated cooldown (~231s left).',
          },
          {
            abilityId: 20594,
            abilityName: 'Stoneform',
            state: 'unknown',
            certainty: 'unknown',
            basis: 'none',
            text: 'Stoneform: unknown (no cast or aura logged in the window).',
          },
        ],
        debuffs: [
          {
            abilityId: 1299838,
            abilityName: 'Venom Rupture',
            sourceName: "Zul'jan",
            selfApplied: false,
            appliedAt: 14,
          },
        ],
        notes: ['Defensive list incomplete: spec is unknown.'],
      }),
    });
    const { container } = render(
      <CueCard card={card} videoAttached={false} spellInfos={SPELL_INFOS} />,
    );
    const article = container.querySelector('[data-cue-card="card-1"]');
    expect(article).not.toBeNull();
    expect(article).toHaveAttribute('data-repeat', 'false');
    expect(article).toHaveAttribute('data-cue-finding', 'recap');
    expect(
      screen.getByText('You were killed by Big Hit (-60)'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Death recap')).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        'Big Hit killed you at 0:17 · 60 damage, 10 overkill · HP 50% → 0%.',
      ),
    ).not.toBeInTheDocument();

    expect(screen.getByText('Before the lethal hit')).toBeInTheDocument();
    expect(screen.getByText('Last 6s: 3 hits, 130 damage')).toBeInTheDocument();
    const rails = Array.from(
      container.querySelectorAll('[data-timeline-rail]'),
    );
    expect(
      rails.map((rail) => rail.getAttribute('data-timeline-rail')),
    ).toEqual(['damage', 'defensives']);
    expect(screen.getByText('Dmg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Defs')).toHaveAttribute('aria-hidden', 'true');
    expect(
      container.querySelector('[data-timeline-rail="defensives"]'),
    ).toHaveAttribute('aria-label', 'Defensives');
    expect(screen.queryByText('Damage + healing')).not.toBeInTheDocument();
    expect(screen.queryByText('Defensives')).not.toBeInTheDocument();
    expect(container.querySelector('[data-lead-up-kind]')).toBeNull();
    expect(
      container.querySelectorAll('[data-timeline-event="damage"]'),
    ).toHaveLength(0);
    expect(
      container.querySelectorAll('[data-timeline-event="healing"]'),
    ).toHaveLength(0);

    const flowRail = container.querySelector('[data-timeline-rail="damage"]')!;
    expect(flowRail).toHaveAttribute('data-series-peak', '60');
    const damageLine = flowRail.querySelector(
      'path[data-series-line="damage"]',
    )!;
    expect(damageLine.getAttribute('d')).toMatch(/^M 0 /);
    expect(damageLine).toHaveClass('stroke-orange-400');
    expect(
      flowRail.querySelector('path[data-series-area="damage"]'),
    ).not.toBeNull();
    expect(
      flowRail.querySelector('path[data-series-line="healing"]'),
    ).toBeNull();
    expect(
      flowRail.querySelector('path[data-series-area="healing"]'),
    ).toBeNull();
    expect(flowRail.querySelector('svg')?.getAttribute('aria-label')).toBe(
      'Damage taken: 130 across 3 events',
    );

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    const hoverTrack = flowRail.querySelector(
      '[data-timeline-hover-track]',
    ) as HTMLElement;
    hoverTrack.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 1000,
        bottom: 24,
        width: 1000,
        height: 24,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    const pointerMove = (target: Element, clientX: number) =>
      fireEvent(
        target,
        new MouseEvent('pointermove', { bubbles: true, clientX }),
      );

    const hoverArea = container.querySelector(
      '[data-timeline-hover-area]',
    ) as HTMLElement;
    pointerMove(hoverArea, 500);
    let chunkTooltip = screen.getByRole('tooltip');
    expect(chunkTooltip).toHaveTextContent('Incoming damage');
    expect(chunkTooltip).not.toHaveTextContent('1.5s');
    expect(chunkTooltip).not.toHaveTextContent('0:11.7');
    expect(chunkTooltip).toHaveAttribute('data-hover-start', '11.7');
    expect(chunkTooltip).toHaveAttribute('data-hover-end', '13.2');
    expect(chunkTooltip).toHaveClass(
      'pointer-events-none',
      'bottom-full',
      'start-0',
      'w-48',
      'max-w-full',
    );
    expect(chunkTooltip.style.left).toBe('');
    expect(chunkTooltip.style.transform).toBe('');
    expect(
      Array.from(chunkTooltip.querySelectorAll('[data-damage-event]')).map(
        (item) => item.textContent,
      ),
    ).toEqual(['0:13.0Big Hit-30']);

    pointerMove(hoverArea, 700);
    chunkTooltip = screen.getByRole('tooltip');
    expect(chunkTooltip).toHaveAttribute('data-hover-start', '13.2');
    expect(chunkTooltip).toHaveAttribute('data-hover-end', '14.7');
    expect(chunkTooltip.style.left).toBe('');
    expect(chunkTooltip.style.transform).toBe('');
    expect(chunkTooltip).toHaveTextContent('No incoming damage.');
    expect(chunkTooltip.querySelector('[data-damage-event]')).toBeNull();

    pointerMove(hoverArea, 1000);
    chunkTooltip = screen.getByRole('tooltip');
    expect(chunkTooltip).toHaveAttribute('data-hover-start', '16.2');
    expect(chunkTooltip).toHaveAttribute('data-hover-end', '17.2');
    expect(chunkTooltip.style.left).toBe('');
    expect(chunkTooltip.style.transform).toBe('');
    expect(chunkTooltip).toHaveClass('w-48', 'max-w-full');
    expect(
      Array.from(chunkTooltip.querySelectorAll('[data-damage-event]')).map(
        (item) => item.textContent,
      ),
    ).toEqual(['0:17.2Big Hit-60']);
    expect(hoverTrack.querySelector('[data-hover-cursor]')).toHaveStyle({
      left: '100%',
    });

    const defensiveTrack = container.querySelector(
      '[data-timeline-hover-track="defensives"]',
    ) as HTMLElement;
    expect(hoverArea.contains(flowRail)).toBe(true);
    expect(hoverArea.contains(defensiveTrack)).toBe(false);
    expect(hoverArea).toHaveClass('-m-1', 'p-1');
    defensiveTrack.getBoundingClientRect = hoverTrack.getBoundingClientRect;
    pointerMove(defensiveTrack, 500);
    expect(screen.getByRole('tooltip')).toHaveAttribute(
      'data-hover-start',
      '16.2',
    );

    fireEvent.pointerLeave(hoverArea);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    pointerMove(defensiveTrack, 500);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    expect(flowRail).toHaveAttribute('role', 'slider');
    expect(flowRail).toHaveAccessibleName('Incoming damage timeline');
    fireEvent.focus(flowRail);
    const focusedTooltip = screen.getByRole('tooltip');
    const focusedStart = focusedTooltip.getAttribute('data-hover-start');
    expect(flowRail).toHaveAttribute(
      'aria-valuetext',
      '0:16.2 to 0:17.2: Big Hit 60 damage',
    );
    fireEvent.keyDown(flowRail, { key: 'Home' });
    expect(
      screen.getByRole('tooltip').getAttribute('data-hover-start'),
    ).not.toBe(focusedStart);
    expect(flowRail.getAttribute('aria-valuetext')).not.toContain('16.2');
    fireEvent.keyDown(flowRail, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(flowRail).toHaveAttribute(
      'aria-valuetext',
      'Use the arrow keys to inspect incoming damage.',
    );
    fireEvent.blur(flowRail);

    pointerMove(hoverArea, 500);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.blur(window);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    const active = Array.from(
      container.querySelectorAll('[data-timeline-event="defensive-active"]'),
    );
    expect(
      active.map((event) => [
        event.getAttribute('data-at'),
        event.getAttribute('data-certainty'),
        event.textContent,
      ]),
    ).toEqual([
      ['8', 'estimated', 'Ice Block'],
      ['13.5', 'observed', 'Prismatic Barrier'],
    ]);
    const presses = Array.from(
      container.querySelectorAll('[data-timeline-event="defensive-press"]'),
    );
    expect(presses.map((event) => event.getAttribute('data-at'))).toEqual([
      '8',
      '13.5',
    ]);
    expect(active[0]).toHaveAttribute(
      'aria-label',
      'Ice Block active 0:08–0:16 (estimated from cast duration)',
    );
    expect(presses[0]).toHaveAttribute(
      'aria-label',
      'Pressed Ice Block · 0:08',
    );
    expect(presses[1]).toHaveAttribute(
      'title',
      'Pressed Prismatic Barrier · 0:14',
    );

    expect(screen.queryByText('Defensives at death')).not.toBeInTheDocument();
    expect(screen.queryByText('Debuffs')).not.toBeInTheDocument();
    expect(container.querySelector('[data-defensive-bucket]')).toBeNull();
    expect(
      screen.getByText('Defensive list incomplete: spec is unknown.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Plan gap:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Default:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Backup:/)).not.toBeInTheDocument();
    expect(screen.queryByText('Repeat')).not.toBeInTheDocument();
  });

  it('renders the optional next-pull cue separately from the observed earlier-pull comparison', () => {
    const card = makeCard({
      id: 'card-timing',
      timestamp: 17.2,
      finding: 'timingCue',
      findingLabel: 'Timing cue',
      primary:
        'Big Hit killed you at 0:17 · 60 damage · HP 60% → 0%. Next pull: use Ice Block about 2s later.',
      recap: recapWith({
        nextAction: {
          kind: 'delayDefensive',
          abilityId: SPELL_ICE_BLOCK,
          abilityName: 'Ice Block',
          shiftSec: 2,
          shortText: 'Ice Block +2s',
          text: 'You lived through this 2 pulls ago. What changed? Delay Ice Block by 2s, or ask for an external to cover Big Hit.',
          evidence: {
            abilityId: SPELL_ICE_BLOCK,
            abilityName: 'Ice Block',
            castAt: 8,
            coverageEndAt: 16,
            gapSec: 1.2,
            coverageBasis: 'cast-duration',
            earlierPullStart: 0,
            earlierPullNumber: 3,
            earlierPullsAgo: 2,
            occurrenceStartAt: 10.1,
            occurrenceEndAt: 10.1,
            occurrenceDamage: 30,
            occurrenceHpBeforePct: 80,
            samePhase: true,
            sameSpec: true,
            earlierCoverageBeforeHitSec: 4.8,
            earlierCoverageAfterHitSec: 0,
            earlierCoverageCertainty: 'observed',
          },
        },
      }),
    });
    const { container } = render(
      <CueCard card={card} videoAttached={false} spellInfos={SPELL_INFOS} />,
    );
    expect(
      screen.getByText('You were killed by Big Hit (-60)'),
    ).toBeInTheDocument();
    const action = container.querySelector(
      '[data-next-action="delayDefensive"]',
    );
    const earlier = container.querySelector('[data-earlier-comparison]');
    expect(action).not.toBeNull();
    expect(earlier).not.toBeNull();
    expect(action!.contains(earlier!)).toBe(false);
    expect(screen.getByText('Next pull cue')).toBeInTheDocument();
    expect(screen.getByText('Ice Block +2s')).toBeInTheDocument();
    expect(
      screen.getByText(
        'You lived through this 2 pulls ago. What changed? Delay Ice Block by 2s, or ask for an external to cover Big Hit.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Estimated end 1.2s before Big Hit at HP 40%.'),
    ).toBeInTheDocument();
    const actionText = action!.textContent ?? '';
    expect(actionText).not.toContain('Earlier pull');
    expect(actionText).not.toContain('Try pressing');
    expect(actionText).not.toContain('Consider pressing');
    expect(actionText).not.toContain('Timing observation only');
    expect(earlier).toHaveTextContent('Pull #3 · observed');
    expect(earlier).toHaveTextContent(
      'Why did you use Ice Block differently from Pull #3, where you lived?',
    );
    expect(earlier).toHaveTextContent('0:10 · same phase · same spec');
    expect(earlier!.querySelector('[data-earlier-outcome]')).toBeNull();
    expect(earlier).not.toHaveTextContent('Lived');
    expect(earlier).not.toHaveTextContent('Died this pull');
    expect(earlier).not.toHaveTextContent('%');
    expect(earlier).not.toHaveTextContent('covered the hit:');
    expect(
      screen.queryByRole('link', { name: 'Show on timeline' }),
    ).not.toBeInTheDocument();
    expect(earlier!.contains(action!)).toBe(false);

    // Interactive prototype: earlier pull coverage is overlaid on the current timeline.
    const earlierCoverage = container.querySelector(
      '[data-timeline-earlier-pull]',
    );
    expect(earlierCoverage).not.toBeNull();
    expect(earlierCoverage).toHaveAttribute('data-ability-id', '45438');
    expect(earlierCoverage).toHaveTextContent('Pull #3 · Ice Block');
    expect(earlierCoverage!.querySelector('span')).toHaveStyle({
      width: '48%',
    });
    const ghost = earlierCoverage!.querySelector(
      '[role="note"]',
    ) as HTMLElement;
    expect(ghost).not.toBeNull();
    expect(ghost).toHaveAttribute(
      'aria-label',
      'Pull #3: Ice Block covered the hit.',
    );
    expect(ghost).toHaveAttribute('data-earlier-linked', 'false');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    fireEvent.mouseEnter(ghost);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(ghost).toHaveAttribute('data-earlier-linked', 'true');
    expect(earlier).toHaveAttribute('data-earlier-linked', 'true');
    fireEvent.mouseLeave(ghost);
    expect(ghost).toHaveAttribute('data-earlier-linked', 'false');
    fireEvent.focus(ghost);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(ghost).toHaveAttribute('data-earlier-linked', 'true');
    fireEvent.blur(ghost);
    expect(ghost).toHaveAttribute('data-earlier-linked', 'false');

    fireEvent.mouseEnter(earlier!);
    expect(ghost).toHaveAttribute('data-earlier-linked', 'true');
    expect(earlier).toHaveAttribute('data-earlier-linked', 'true');
    fireEvent.mouseLeave(earlier!);
    expect(ghost).toHaveAttribute('data-earlier-linked', 'false');
    expect(earlier).toHaveAttribute('data-earlier-linked', 'false');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('shows the red repeat indicator and repeat callout only when different from primary', () => {
    const card = makeCard({
      repeat: true,
      repeatCallout: 'Same killing blow as the last pull: Big Hit at ~0:05.',
    });
    const { container, rerender } = render(
      <CueCard card={card} videoAttached={false} spellInfos={SPELL_INFOS} />,
    );
    const article = container.querySelector('[data-cue-card]')!;
    expect(article).toHaveAttribute('data-repeat', 'true');
    expect(article.className).toContain('border-red-500/60');
    expect(screen.getByText('Repeat')).toBeInTheDocument();
    expect(
      screen.getByText('Same killing blow as the last pull: Big Hit at ~0:05.'),
    ).toBeInTheDocument();

    const sameAsPrimary = makeCard({
      repeat: true,
      primary: 'Same killing blow as the last pull: Big Hit at ~0:05.',
      repeatCallout: 'Same killing blow as the last pull: Big Hit at ~0:05.',
    });
    rerender(
      <CueCard
        card={sameAsPrimary}
        videoAttached={false}
        spellInfos={SPELL_INFOS}
      />,
    );
    expect(
      screen.getAllByText(
        'Same killing blow as the last pull: Big Hit at ~0:05.',
      ),
    ).toHaveLength(1);
  });

  it('leaves defensive and debuff inventory out of the cue card', () => {
    const card = makeCard({
      recap: recapWith({ defensiveStates: [] }),
    });
    const { container } = render(
      <CueCard card={card} videoAttached={false} spellInfos={SPELL_INFOS} />,
    );
    expect(container.querySelector('[data-defensive-bucket]')).toBeNull();
    expect(screen.queryByText('Defensives at death')).not.toBeInTheDocument();
    expect(screen.queryByText('Debuffs')).not.toBeInTheDocument();
  });

  it('disables jump when no video is attached or no callback is provided', () => {
    const card = makeCard();
    const onJump = jest.fn();
    const { rerender } = render(
      <CueCard
        card={card}
        videoAttached={false}
        spellInfos={SPELL_INFOS}
        onJump={onJump}
      />,
    );
    const disabled = screen.getByRole('button', {
      name: 'Video not attached yet',
    });
    expect(disabled).toBeDisabled();
    expect(disabled).toHaveAttribute('title', 'Video not attached yet');
    fireEvent.click(disabled);
    expect(onJump).not.toHaveBeenCalled();

    rerender(
      <CueCard
        card={card}
        videoAttached={false}
        spellInfos={SPELL_INFOS}
        onJump={undefined}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Video not attached yet' }),
    ).toBeDisabled();

    rerender(
      <CueCard
        card={card}
        videoAttached
        spellInfos={SPELL_INFOS}
        onJump={undefined}
      />,
    );
    const noCallback = screen.getByRole('button', { name: 'Jump to death' });
    expect(noCallback).toBeDisabled();
    expect(noCallback).toHaveAttribute(
      'title',
      'Jump to this death in the video',
    );

    rerender(
      <CueCard
        card={card}
        videoAttached
        spellInfos={SPELL_INFOS}
        onJump={onJump}
      />,
    );
    const enabled = screen.getByRole('button', { name: 'Jump to death' });
    expect(enabled).toBeEnabled();
    expect(enabled).toHaveAttribute('title', 'Jump to this death in the video');
    fireEvent.click(enabled);
    expect(onJump).toHaveBeenCalledWith(card);
  });

  it('has no dismissal or feedback controls', () => {
    const card = makeCard();
    render(
      <CueCard card={card} videoAttached={false} spellInfos={SPELL_INFOS} />,
    );
    expect(
      screen.queryByRole('button', { name: /dismiss/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'This was not helpful' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Useful' }),
    ).not.toBeInTheDocument();
  });
});
