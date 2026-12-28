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
  it('renders the compact death recap with a visual timeline, incoming context, and compact defensive states', () => {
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
          healing: [
            {
              at: 15.5,
              abilityName: 'Flash Heal',
              amount: 20,
              hpAfterPct: 90,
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
    ).toEqual(['damage-healing', 'defensives']);
    expect(container.querySelector('[data-lead-up-kind]')).toBeNull();
    expect(
      container.querySelectorAll('[data-timeline-event="damage"]'),
    ).toHaveLength(0);
    expect(
      container.querySelectorAll('[data-timeline-event="healing"]'),
    ).toHaveLength(0);

    const flowRail = container.querySelector(
      '[data-timeline-rail="damage-healing"]',
    )!;
    expect(flowRail).toHaveAttribute('data-series-peak', '60');
    const damageLine = flowRail.querySelector(
      'path[data-series-line="damage"]',
    )!;
    expect(damageLine.getAttribute('d')).toMatch(/^M 0 /);
    expect(damageLine).toHaveClass('stroke-orange-400');
    expect(
      flowRail.querySelector('path[data-series-area="damage"]'),
    ).not.toBeNull();
    const healingLine = flowRail.querySelector(
      'path[data-series-line="healing"]',
    )!;
    expect(healingLine).toHaveClass('stroke-emerald-300/60');
    expect(
      flowRail.querySelector('path[data-series-area="healing"]'),
    ).not.toBeNull();
    expect(flowRail.querySelector('svg')?.getAttribute('aria-label')).toBe(
      'Damage taken: 130 across 3 events; healing taken: 20 across 1 event',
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
    expect(chunkTooltip.style.left).toBe('50%');
    expect(
      Array.from(chunkTooltip.querySelectorAll('[data-damage-event]')).map(
        (item) => item.textContent,
      ),
    ).toEqual(['0:13.0Big Hit-30']);

    pointerMove(hoverArea, 700);
    chunkTooltip = screen.getByRole('tooltip');
    expect(chunkTooltip).toHaveAttribute('data-hover-start', '13.2');
    expect(chunkTooltip).toHaveAttribute('data-hover-end', '14.7');
    expect(chunkTooltip.style.left).toBe('70%');
    expect(chunkTooltip).toHaveTextContent('No incoming damage.');
    expect(chunkTooltip.querySelector('[data-damage-event]')).toBeNull();

    pointerMove(hoverArea, 1000);
    chunkTooltip = screen.getByRole('tooltip');
    expect(chunkTooltip).toHaveAttribute('data-hover-start', '16.2');
    expect(chunkTooltip).toHaveAttribute('data-hover-end', '17.2');
    expect(chunkTooltip.style.left).toBe('100%');
    expect(chunkTooltip.style.transform).toBe('translateX(-100%)');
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
    defensiveTrack.getBoundingClientRect = hoverTrack.getBoundingClientRect;
    pointerMove(defensiveTrack, 500);
    chunkTooltip = screen.getByRole('tooltip');
    expect(chunkTooltip).toHaveTextContent('Incoming damage');
    expect(
      Array.from(chunkTooltip.querySelectorAll('[data-damage-event]')).map(
        (item) => item.textContent,
      ),
    ).toEqual(['0:13.0Big Hit-30']);
    expect(chunkTooltip).not.toHaveTextContent('Ice Block');
    expect(chunkTooltip).not.toHaveTextContent('Prismatic Barrier');
    expect(defensiveTrack.querySelector('[data-hover-cursor]')).toHaveStyle({
      left: '50%',
    });

    fireEvent.pointerLeave(hoverArea);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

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
    expect(presses[1]).toHaveAttribute(
      'title',
      'Pressed Prismatic Barrier · 0:14',
    );

    const bucket = container.querySelector(
      '[data-defensive-bucket]',
    ) as HTMLElement;
    const topRow = article!.firstElementChild as HTMLElement;
    expect(topRow).toContainElement(bucket);
    expect(screen.getByText('Defensives at death')).toBeInTheDocument();
    expect(bucket.querySelector('[data-cue-debuffs]')).toHaveTextContent(
      'DebuffsVenom Rupture',
    );
    expect(screen.getByText('Active at death')).toBeInTheDocument();
    expect(screen.getByText('On cooldown · 3m 51s · est.')).toBeInTheDocument();
    expect(
      screen.getByLabelText('Stoneform: State unknown'),
    ).toBeInTheDocument();
    expect(screen.queryByText('State unknown')).not.toBeInTheDocument();
    expect(
      screen.getByLabelText('Prismatic Barrier: Active at death'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Prismatic Barrier: observed active (aura).'),
    ).not.toBeInTheDocument();
    expect(
      bucket
        .querySelector(`[data-ability-id="${SPELL_BARRIER}"]`)
        ?.getAttribute('aria-label'),
    ).toBe('Prismatic Barrier: Active at death');
    const icons = bucket.querySelectorAll('img');
    expect(Array.from(icons).map((img) => img.getAttribute('src'))).toEqual([
      'https://wow.zamimg.com/images/wow/icons/large/spell_arcane_prismaticcloak.jpg',
      'https://wow.zamimg.com/images/wow/icons/large/spell_frost_frost.jpg',
      'https://wow.zamimg.com/images/wow/icons/large/spell_shadow_unholystrength.jpg',
    ]);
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
          text: 'Try pressing Ice Block 2s later, around 0:10.',
          evidence: {
            abilityId: SPELL_ICE_BLOCK,
            abilityName: 'Ice Block',
            castAt: 8,
            coverageEndAt: 16,
            gapSec: 1.2,
            coverageBasis: 'cast-duration',
            earlierPullStart: 0,
            occurrenceStartAt: 10.1,
            occurrenceEndAt: 10.1,
            occurrenceDamage: 60,
            occurrenceHpBeforePct: 80,
            samePhase: true,
            sameSpec: true,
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
      screen.getByText('Try pressing Ice Block 2s later, around 0:10.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Estimated end 1.2s before Big Hit at HP 40%.'),
    ).toBeInTheDocument();
    const actionText = action!.textContent ?? '';
    expect(actionText).not.toContain('Earlier pull');
    expect(actionText).not.toContain('Consider pressing');
    expect(actionText).not.toContain('Timing observation only');
    expect(earlier).toHaveTextContent('Earlier pull · observed');
    expect(earlier).toHaveTextContent('0:10 · same phase · same spec');
    expect(earlier).toHaveTextContent(
      'Ice Block was active for the same hit: 60 damage, HP 80%.',
    );
    expect(earlier!.contains(action!)).toBe(false);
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

  it('renders an explicit empty defensive message when no validated personal defensives are configured', () => {
    const card = makeCard({
      recap: recapWith({ defensiveStates: [] }),
    });
    render(
      <CueCard card={card} videoAttached={false} spellInfos={SPELL_INFOS} />,
    );
    expect(
      screen.getByText('No personal defensives configured.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('one cue for the next pull'),
    ).not.toBeInTheDocument();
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

  it('renders dismissal controls and hides the removed feedback button', () => {
    const card = makeCard();
    const onDismiss = jest.fn();
    const { rerender } = render(
      <CueCard
        card={card}
        videoAttached={false}
        spellInfos={SPELL_INFOS}
        onDismiss={onDismiss}
        size="takeover"
      />,
    );
    expect(document.querySelector('[data-cue-size="takeover"]')).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: 'This was not helpful' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Useful' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    rerender(
      <CueCard
        card={card}
        videoAttached={false}
        spellInfos={SPELL_INFOS}
        onDismiss={onDismiss}
      />,
    );
    expect(document.querySelector('[data-cue-size="inline"]')).not.toBeNull();
  });
});
