/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import CueCard from 'renderer/CueCard';
import type { SpellInfo } from 'main/deaths/types';
import { makeCard } from 'testFixtures/cueFixtures';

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
};

describe('CueCard', () => {
  it('renders one primary cue, finding label, time, and the available defensive bucket with icons', () => {
    const card = makeCard({
      id: 'card-1',
      timestamp: 65.9,
      findingLabel: 'Missed cover',
      primary: 'If Big Hit hits again, press Ice Block for every hit.',
      defaultButton: { id: 45438, name: 'Ice Block', cooldownSec: 240 },
      backupButton: { id: 235450, name: 'Prismatic Barrier', cooldownSec: 30 },
      availableDefensives: [
        { id: 45438, name: 'Ice Block', cooldownSec: 240 },
        { id: 235450, name: 'Prismatic Barrier', cooldownSec: 30 },
      ],
    });
    const { container } = render(
      <CueCard card={card} videoAttached={false} spellInfos={SPELL_INFOS} />,
    );
    const article = container.querySelector('[data-cue-card="card-1"]');
    expect(article).not.toBeNull();
    expect(article).toHaveAttribute('data-repeat', 'false');
    expect(screen.getByText('Missed cover')).toBeInTheDocument();
    expect(
      screen.getByText('If Big Hit hits again, press Ice Block for every hit.'),
    ).toBeInTheDocument();
    expect(screen.getByText('1:05')).toBeInTheDocument();
    expect(screen.getByText('Available at death')).toBeInTheDocument();
    expect(screen.getByText('Ice Block')).toBeInTheDocument();
    expect(screen.getByText('Prismatic Barrier')).toBeInTheDocument();
    expect(screen.queryByText(/^Default:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Backup:/)).not.toBeInTheDocument();
    const icons = container.querySelectorAll('[data-defensive-bucket] img');
    expect(Array.from(icons).map((img) => img.getAttribute('src'))).toEqual([
      'https://wow.zamimg.com/images/wow/icons/large/spell_frost_frost.jpg',
      'https://wow.zamimg.com/images/wow/icons/large/spell_arcane_prismaticcloak.jpg',
    ]);
    expect(screen.queryByText(/Plan gap:/)).not.toBeInTheDocument();
    expect(screen.queryByText('Repeat')).not.toBeInTheDocument();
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
      primary: 'Watch Big Hit at ~0:05 — have an answer ready before it.',
      repeatCallout: 'Watch Big Hit at ~0:05 — have an answer ready before it.',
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
        'Watch Big Hit at ~0:05 — have an answer ready before it.',
      ),
    ).toHaveLength(1);
  });

  it('renders a plan-gap note exactly once', () => {
    const card = makeCard({
      finding: 'missedCover',
      primary: 'No cover for Big Hit',
      planGap:
        'Plan gap: the plan spends Ice Block earlier, leaving Big Hit uncovered.',
      defaultButton: undefined,
      backupButton: undefined,
      availableDefensives: [],
    });
    const { container } = render(
      <CueCard card={card} videoAttached={false} spellInfos={SPELL_INFOS} />,
    );
    const text = container.textContent ?? '';
    expect(text).toContain(
      'Plan gap: the plan spends Ice Block earlier, leaving Big Hit uncovered.',
    );
    expect(text.match(/Plan gap:/g)).toHaveLength(1);
  });

  it('shows a fallback message when no personal defensive is ready', () => {
    const card = makeCard({ availableDefensives: [] });
    render(
      <CueCard card={card} videoAttached={false} spellInfos={SPELL_INFOS} />,
    );
    expect(screen.getByText('No personal defensive ready')).toBeInTheDocument();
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

  it('renders dismissal and not-helpful controls with working handlers', async () => {
    const card = makeCard();
    const onDismiss = jest.fn();
    const onFeedback = jest.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <CueCard
        card={card}
        videoAttached={false}
        spellInfos={SPELL_INFOS}
        onDismiss={onDismiss}
        onFeedback={onFeedback}
        size="takeover"
      />,
    );
    expect(document.querySelector('[data-cue-size="takeover"]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByRole('button', { name: 'This was not helpful' }),
    );
    await waitFor(() => expect(onFeedback).toHaveBeenCalledWith(card));
    expect(await screen.findByText('Feedback saved')).toBeInTheDocument();
    rerender(
      <CueCard
        card={card}
        videoAttached={false}
        spellInfos={SPELL_INFOS}
        onDismiss={onDismiss}
        onFeedback={onFeedback}
      />,
    );
    expect(document.querySelector('[data-cue-size="inline"]')).not.toBeNull();
  });
});
