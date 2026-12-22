/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import CueCard from 'renderer/CueCard';
import { makeCard } from 'testFixtures/cueFixtures';

afterEach(cleanup);

describe('CueCard', () => {
  it('renders one primary cue, finding label, time, default/backup names, and card identity', () => {
    const card = makeCard({
      id: 'card-1',
      timestamp: 65.9,
      findingLabel: 'Missed cover',
      primary: 'If Big Hit hits again, press Ice Block for every hit.',
      defaultButton: { id: 45438, name: 'Ice Block', cooldownSec: 240 },
      backupButton: { id: 235450, name: 'Prismatic Barrier', cooldownSec: 30 },
    });
    const { container } = render(<CueCard card={card} videoAttached={false} />);
    const article = container.querySelector('[data-cue-card="card-1"]');
    expect(article).not.toBeNull();
    expect(article).toHaveAttribute('data-repeat', 'false');
    expect(screen.getByText('Missed cover')).toBeInTheDocument();
    expect(
      screen.getByText('If Big Hit hits again, press Ice Block for every hit.'),
    ).toBeInTheDocument();
    expect(screen.getByText('1:05')).toBeInTheDocument();
    expect(screen.getByText('Default: Ice Block')).toBeInTheDocument();
    expect(screen.getByText('Backup: Prismatic Barrier')).toBeInTheDocument();
    expect(screen.getByText('one cue for the next pull')).toBeInTheDocument();
    expect(screen.queryByText(/Plan gap:/)).not.toBeInTheDocument();
    expect(screen.queryByText('Repeat')).not.toBeInTheDocument();
  });

  it('shows the red repeat indicator and repeat callout only when different from primary', () => {
    const card = makeCard({
      repeat: true,
      repeatCallout: 'Same killing blow as the last pull: Big Hit at ~0:05.',
    });
    const { container, rerender } = render(
      <CueCard card={card} videoAttached={false} />,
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
    rerender(<CueCard card={sameAsPrimary} videoAttached={false} />);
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
    });
    const { container } = render(<CueCard card={card} videoAttached={false} />);
    const text = container.textContent ?? '';
    expect(text).toContain(
      'Plan gap: the plan spends Ice Block earlier, leaving Big Hit uncovered.',
    );
    expect(text.match(/Plan gap:/g)).toHaveLength(1);
  });

  it('disables jump when no video is attached or no callback is provided', () => {
    const card = makeCard();
    const onJump = jest.fn();
    const { rerender } = render(
      <CueCard card={card} videoAttached={false} onJump={onJump} />,
    );
    const disabled = screen.getByRole('button', {
      name: 'Video not attached yet',
    });
    expect(disabled).toBeDisabled();
    expect(disabled).toHaveAttribute('title', 'Video not attached yet');
    fireEvent.click(disabled);
    expect(onJump).not.toHaveBeenCalled();

    rerender(<CueCard card={card} videoAttached={false} onJump={undefined} />);
    expect(
      screen.getByRole('button', { name: 'Video not attached yet' }),
    ).toBeDisabled();

    rerender(<CueCard card={card} videoAttached onJump={undefined} />);
    const noCallback = screen.getByRole('button', { name: 'Jump to death' });
    expect(noCallback).toBeDisabled();
    expect(noCallback).toHaveAttribute(
      'title',
      'Jump to this death in the video',
    );

    rerender(<CueCard card={card} videoAttached onJump={onJump} />);
    const enabled = screen.getByRole('button', { name: 'Jump to death' });
    expect(enabled).toBeEnabled();
    expect(enabled).toHaveAttribute('title', 'Jump to this death in the video');
    fireEvent.click(enabled);
    expect(onJump).toHaveBeenCalledWith(card);
  });

  it('omits default/backup row when neither button exists', () => {
    const card = makeCard({
      defaultButton: undefined,
      backupButton: undefined,
    });
    render(<CueCard card={card} videoAttached />);
    expect(
      screen.queryByText('one cue for the next pull'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/^Default:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Backup:/)).not.toBeInTheDocument();
  });
});
