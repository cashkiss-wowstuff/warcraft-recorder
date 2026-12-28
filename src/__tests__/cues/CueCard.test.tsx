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
};

function recapWith(overrides: Partial<CueRecap> = {}): CueRecap {
  const base = makeCard().recap!;
  return { ...base, ...overrides };
}

describe('CueCard', () => {
  it('renders the compact death recap with chronological lead-up, incoming context, and certainty-tagged defensive states', () => {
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
    expect(screen.getByText('Death recap')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Big Hit killed you at 0:17 · 60 damage, 10 overkill · HP 50% → 0%.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('0:17')).toBeInTheDocument();

    const leadUp = Array.from(
      container.querySelectorAll('[data-lead-up-kind]'),
    );
    expect(
      leadUp.map((item) => item.getAttribute('data-lead-up-kind')),
    ).toEqual(['defensive-cast', 'defensive-cast', 'heal', 'damage']);
    expect(leadUp.map((item) => item.textContent)).toEqual([
      '0:08Pressed Ice Block.',
      '0:14Pressed Prismatic Barrier.',
      '0:16Flash Heal healed 20 (HP 90%).',
      '0:16Shadow Bolt hit for 40 (HP 90% → 50%).',
    ]);
    expect(
      screen.getByText(
        'Incoming in the 6s before death: 3 hits, 130 damage — Big Hit ×2, Shadow Bolt.',
      ),
    ).toBeInTheDocument();

    expect(screen.getByText('Defensives at death')).toBeInTheDocument();
    const rows = Array.from(
      container.querySelectorAll('[data-defensive-bucket] [data-ability-id]'),
    );
    expect(
      rows.map((row) => [
        row.getAttribute('data-ability-id'),
        row.getAttribute('data-state'),
        row.getAttribute('data-certainty'),
      ]),
    ).toEqual([
      [String(SPELL_BARRIER), 'active', 'observed'],
      [String(SPELL_ICE_BLOCK), 'cooldown', 'estimated'],
      ['20594', 'unknown', 'unknown'],
    ]);
    expect(screen.getByText('active · observed')).toBeInTheDocument();
    expect(screen.getByText('~231s left · est.')).toBeInTheDocument();
    expect(screen.getByText('unknown')).toBeInTheDocument();
    const icons = container.querySelectorAll('[data-defensive-bucket] img');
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

  it('renders the optional timing cue with its observed evidence and a non-guarantee note', () => {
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
          text: 'Ice Block expired (cast duration; no ending aura logged) at ~0:16, 1.2s before Big Hit (0:17) at HP 60%. An earlier pull at ~0:10 covered the same mechanic with Ice Block active (60 damage at HP 80%). Consider pressing Ice Block about 2s later (around 0:10).',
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
    expect(screen.getByText('Timing cue')).toBeInTheDocument();
    const action = container.querySelector(
      '[data-next-action="delayDefensive"]',
    );
    expect(action).not.toBeNull();
    expect(screen.getByText('Next pull · timing cue')).toBeInTheDocument();
    expect(screen.getByText('Ice Block +2s')).toBeInTheDocument();
    expect(
      screen.getByText(/Consider pressing Ice Block about 2s later/),
    ).toBeInTheDocument();
    const evidenceText = action!.textContent ?? '';
    expect(evidenceText).toContain(
      'Observed: Ice Block cast at ~0:08, coverage ended at ~0:16 (1.2s before the lethal hit; cast duration elapsed; no ending aura logged).',
    );
    expect(evidenceText).toContain(
      'Earlier pull: same mechanic covered by Ice Block (60 damage, HP 80%), same phase, same spec.',
    );
    expect(evidenceText).toContain(
      'Timing observation only, not a survival guarantee.',
    );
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
      screen.getByText('No validated personal defensives configured'),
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
