/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import LatestPullPage from 'renderer/LatestPullPage';
import type { LatestPullResponse } from 'main/cues/types';
import {
  OWN,
  identity,
  makeCard,
  makeRecord,
  makeTimeline,
} from 'testFixtures/cueFixtures';

jest.mock('renderer/components/Tooltip/Tooltip', () => {
  const React = require('react');
  return {
    Tooltip: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    TooltipProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

const makeLatest = (
  overrides: Partial<LatestPullResponse> = {},
): LatestPullResponse => {
  const record = overrides.record ?? makeRecord(makeTimeline());
  return {
    record,
    cards: overrides.cards ?? [],
    ...(overrides.videoName !== undefined
      ? { videoName: overrides.videoName }
      : {}),
    ...(overrides.warning !== undefined ? { warning: overrides.warning } : {}),
  };
};

const makeIpc = () => ({
  getLatestCue: jest.fn(),
  runCueSelfTest: jest.fn(),
  getCueProfile: jest.fn(),
  saveCueProfile: jest.fn(),
  getCuePlan: jest.fn(),
  saveCuePlan: jest.fn(),
});

let ipc: ReturnType<typeof makeIpc>;

beforeEach(() => {
  ipc = makeIpc();
  ipc.getLatestCue.mockResolvedValue({ cards: [] });
  ipc.runCueSelfTest.mockResolvedValue({
    ok: true,
    message: 'Test log captured.',
    cards: [],
  });
  ipc.getCueProfile.mockResolvedValue(undefined);
  ipc.saveCueProfile.mockResolvedValue({ ok: true });
  (window as unknown as { electron: unknown }).electron = { ipcRenderer: ipc };
});

afterEach(cleanup);

const renderPage = (refreshToken = 0) =>
  render(<LatestPullPage refreshToken={refreshToken} />);

describe('LatestPullPage quiet and unavailable states', () => {
  it('runs the cue self-test button and renders the returned recap card inline', async () => {
    const card = makeCard({
      id: 'self-test-1',
      primary:
        'Test Hit killed you at 0:06 · 60 damage, 20 overkill · HP 40% → 0%.',
      finding: 'recap',
      findingLabel: 'Death recap',
      repeat: false,
      fallback: false,
      watch: false,
    });
    ipc.runCueSelfTest.mockResolvedValue({
      ok: true,
      message:
        'Test log captured. Passed: death recap card produced from the recorded lethal hit.',
      cards: [card],
    });
    renderPage();
    await screen.findByText(/No raid pull recorded yet/);
    fireEvent.click(screen.getByRole('button', { name: /Run cue test/ }));
    const result = await screen.findByRole('region', {
      name: 'Cue test result',
    });
    expect(within(result).getByText('Passed')).toBeInTheDocument();
    expect(within(result).getByText('Cue card self-test')).toBeInTheDocument();
    expect(
      within(result).getByText('You were killed by Big Hit (-60)'),
    ).toBeInTheDocument();
    expect(
      within(result).queryByText('Defensives at death'),
    ).not.toBeInTheDocument();
    expect(
      within(result).getByRole('button', { name: 'Video not attached yet' }),
    ).toBeDisabled();
    expect(ipc.runCueSelfTest).toHaveBeenCalledTimes(1);
  });

  it('shows a failed cue self-test result and renders its watch card when present', async () => {
    const card = makeCard({
      id: 'self-test-2',
      finding: 'watch',
      findingLabel: 'Watch for',
      watch: true,
      fallback: true,
      recap: undefined,
      primary:
        'Log unavailable — an own death was observed at ~0:06. Review when the combat log is readable.',
    });
    ipc.runCueSelfTest.mockResolvedValue({
      ok: false,
      message: 'Test log was captured but capture failed.',
      cards: [card],
    });
    renderPage();
    await screen.findByText(/No raid pull recorded yet/);
    fireEvent.click(screen.getByRole('button', { name: /Run cue test/ }));
    const result = await screen.findByRole('region', {
      name: 'Cue test result',
    });
    expect(within(result).getByText('Failed')).toBeInTheDocument();
    expect(
      within(result).getByText('Test log was captured but capture failed.'),
    ).toBeInTheDocument();
    expect(
      within(result).getByText(
        'Log unavailable — an own death was observed at ~0:06. Review when the combat log is readable.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the quiet initial state when no pull is recorded', async () => {
    renderPage();
    expect(
      await screen.findByText(/No raid pull recorded yet\./),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText(/Loading latest pull/)).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByText(
        'No own death in this pull. Nothing to fix for the next pull.',
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('Video not attached yet'),
    ).not.toBeInTheDocument();
  });

  it('shows only race settings and self-test controls, never the cue card surface or manual plan inputs', async () => {
    const card = makeCard({ id: 'card-1', primary: 'Cue belongs on Raids' });
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [card] }));
    const { container } = renderPage();
    expect(await screen.findByLabelText('Character race')).toBeInTheDocument();
    expect(screen.getByText('Pull cue settings')).toBeInTheDocument();
    expect(screen.queryByText(card.primary)).not.toBeInTheDocument();
    expect(container.querySelector('[data-cue-card]')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Jump to death' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText('NSRT reminders')).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText('Priority abilities'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Save plan' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/NSRT/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Priority/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Plan gap/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Reset defaults/i)).not.toBeInTheDocument();
    expect(ipc.getCuePlan).not.toHaveBeenCalled();
    expect(ipc.saveCuePlan).not.toHaveBeenCalled();
  });

  it('refreshes latest pull and editable settings on a push token without legacy plan IPC', async () => {
    ipc.getLatestCue
      .mockResolvedValueOnce(makeLatest({ cards: [] }))
      .mockResolvedValueOnce(makeLatest({ cards: [] }));
    const { rerender } = renderPage(0);
    await screen.findByLabelText('Character race');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(ipc.getLatestCue).toHaveBeenCalledTimes(2));
    rerender(<LatestPullPage refreshToken={1} />);
    await waitFor(() => expect(ipc.getLatestCue).toHaveBeenCalledTimes(3));
    expect(ipc.getCuePlan).not.toHaveBeenCalled();
    expect(ipc.saveCuePlan).not.toHaveBeenCalled();
  });
});

describe('LatestPullPage character race profile', () => {
  it('loads race for the current character and reloads after a push changes character/encounter/difficulty', async () => {
    const recordA = makeRecord(makeTimeline({ identity: identity() }));
    const recordB = makeRecord(
      makeTimeline({
        identity: identity({
          playerGuid: 'Player-1-other',
          encounterId: 9999,
          difficultyId: 15,
          encounterName: 'Other Boss',
          playerName: 'Alt',
          characterName: 'Alt',
        }),
      }),
    );
    ipc.getLatestCue
      .mockResolvedValueOnce(makeLatest({ record: recordA, cards: [] }))
      .mockResolvedValueOnce(makeLatest({ record: recordB, cards: [] }));
    ipc.getCueProfile
      .mockResolvedValueOnce({
        version: 1,
        playerGuid: OWN,
        race: 'Dwarf',
        updatedAt: 1,
      })
      .mockResolvedValueOnce({
        version: 1,
        playerGuid: 'Player-1-other',
        race: 'Dark Iron Dwarf',
        updatedAt: 1,
      });

    const { rerender } = renderPage(0);
    const select = (await screen.findByLabelText(
      'Character race',
    )) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe('Dwarf'));
    expect(ipc.getCueProfile).toHaveBeenLastCalledWith(OWN);

    rerender(<LatestPullPage refreshToken={1} />);
    expect(await screen.findByText('Other Boss')).toBeInTheDocument();
    await waitFor(() => expect(select.value).toBe('Dark Iron Dwarf'));
    expect(ipc.getCueProfile).toHaveBeenLastCalledWith('Player-1-other');
    expect(ipc.getLatestCue).toHaveBeenCalledTimes(2);
  });

  it('saves race by character GUID and reverts the control when the write fails', async () => {
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    ipc.getCueProfile.mockResolvedValue({
      version: 1,
      playerGuid: OWN,
      race: 'Dwarf',
      updatedAt: 1,
    });
    ipc.saveCueProfile
      .mockResolvedValueOnce({
        ok: true,
        profile: {
          version: 1,
          playerGuid: OWN,
          race: 'Dark Iron Dwarf',
          updatedAt: 2,
        },
      })
      .mockResolvedValueOnce({ ok: false, error: 'Unknown character race' });
    renderPage();
    const select = (await screen.findByLabelText(
      'Character race',
    )) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe('Dwarf'));

    fireEvent.change(select, { target: { value: 'Dark Iron Dwarf' } });
    await waitFor(() =>
      expect(ipc.saveCueProfile).toHaveBeenCalledWith(
        OWN,
        'Dark Iron Dwarf',
        'Norm',
      ),
    );
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    await waitFor(() => expect(select.value).toBe('Dark Iron Dwarf'));

    fireEvent.change(select, { target: { value: 'Dwarf' } });
    await waitFor(() =>
      expect(ipc.saveCueProfile).toHaveBeenLastCalledWith(OWN, 'Dwarf', 'Norm'),
    );
    expect(
      await screen.findByText('Unknown character race'),
    ).toBeInTheDocument();
    expect(select.value).toBe('Dark Iron Dwarf');
  });

  it('keeps an unlisted saved race selectable so it can be corrected', async () => {
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    ipc.getCueProfile.mockResolvedValue({
      version: 1,
      playerGuid: OWN,
      race: 'Human',
      updatedAt: 1,
    });
    renderPage();
    const select = (await screen.findByLabelText(
      'Character race',
    )) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe('Human'));
    expect(screen.getByRole('option', { name: 'Human' })).toBeInTheDocument();
  });

  it('shows the profile load error without crashing', async () => {
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    ipc.getCueProfile.mockRejectedValue(new Error('Profile unavailable'));
    renderPage();
    expect(await screen.findByText('Profile unavailable')).toBeInTheDocument();
    expect(screen.getByLabelText('Character race')).toBeInTheDocument();
  });
});
