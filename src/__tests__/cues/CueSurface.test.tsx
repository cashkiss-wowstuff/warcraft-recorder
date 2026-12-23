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
import { makeCard } from 'testFixtures/cueFixtures';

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

const first = makeCard({
  id: 'death-1',
  timestamp: 5.7,
  findingLabel: 'Missed cover',
  primary: 'Press Shield Wall before Extinguish lands.',
  availableDefensives: [{ id: 1001, name: 'Shield Wall', cooldownSec: 240 }],
});

const second = makeCard({
  id: 'death-2',
  timestamp: 14,
  findingLabel: 'Cooldown spent too early',
  primary: 'Hold Shield Wall for Extinguish.',
  repeat: true,
  repeatCallout: 'Same killing blow as the last pull.',
  availableDefensives: [
    { id: 1001, name: 'Shield Wall', cooldownSec: 240 },
    { id: 1002, name: 'Last Stand', cooldownSec: 180 },
  ],
});

describe('CueRail', () => {
  it('shows the newest cue in the pinned rail with the available bucket and working Details, navigation, jump, and dismiss', async () => {
    const onJump = jest.fn();
    const onDismiss = jest.fn();
    const onFeedback = jest.fn().mockResolvedValue(undefined);
    const { container } = render(
      <CueRail
        cards={[first, second]}
        bossName="Kith'ix"
        videoAttached
        onJump={onJump}
        onDismiss={onDismiss}
        onFeedback={onFeedback}
      />,
    );

    expect(container.querySelector('[data-cue-rail]')).not.toBeNull();
    expect(screen.getByText('Cooldown spent too early')).toBeInTheDocument();
    expect(screen.getByText('Repeat')).toBeInTheDocument();
    expect(screen.getByText("Kith'ix · 0:14")).toBeInTheDocument();
    expect(
      screen.getByText('Hold Shield Wall for Extinguish.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Shield Wall')).toBeInTheDocument();
    expect(screen.getByText('Last Stand')).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();

    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-defensive-bucket] img'),
      ).toHaveLength(2),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Previous cue' }));
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.getByText('Missed cover')).toBeInTheDocument();
    expect(
      screen.getByText('Press Shield Wall before Extinguish lands.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next cue' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByText('Available at death')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'This was not helpful' }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'This was not helpful' }),
    );
    await waitFor(() => expect(onFeedback).toHaveBeenCalledWith(first));
    expect(await screen.findByText('Feedback saved')).toBeInTheDocument();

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
  it('is centered in a modal dialog, navigates cards, gives feedback, jumps, and dismisses by button, X, backdrop, and Escape', async () => {
    const onJump = jest.fn();
    const onDismiss = jest.fn();
    const onFeedback = jest.fn().mockResolvedValue(undefined);
    render(
      <CueTakeover
        cards={[first, second]}
        bossName="Kith'ix"
        videoAttached
        onJump={onJump}
        onDismiss={onDismiss}
        onFeedback={onFeedback}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Next pull cue' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText("Next pull cue · Kith'ix")).toBeInTheDocument();
    expect(
      screen.getByText('Hold Shield Wall for Extinguish.'),
    ).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Previous cue' }));
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(
      screen.getByText('Press Shield Wall before Extinguish lands.'),
    ).toBeInTheDocument();

    await waitFor(() =>
      expect(
        dialog.querySelectorAll('[data-defensive-bucket] img'),
      ).toHaveLength(1),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'This was not helpful' }),
    );
    await waitFor(() => expect(onFeedback).toHaveBeenCalledWith(first));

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
