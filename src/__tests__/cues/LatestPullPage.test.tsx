/** @jest-environment jsdom */
/* eslint-disable @typescript-eslint/no-explicit-any */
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
import { Pages } from 'main/types';
import { VideoCategory } from 'types/VideoCategory';
import { DAMAGE_SEQUENCE_KEYS, FINDING_KEYS } from 'main/cues/types';
import type {
  CueSettings,
  DamageSequenceKey,
  FindingKey,
  LatestPullResponse,
  PlanScope,
} from 'main/cues/types';
import {
  OWN,
  START,
  identity,
  makeCard,
  makeRecord,
  makeTimeline,
} from 'testFixtures/cueFixtures';

const DEFAULT_PRECEDENCE: FindingKey[] = [...FINDING_KEYS];
const DEFAULT_SEQUENCE: DamageSequenceKey[] = [...DAMAGE_SEQUENCE_KEYS];
const DEFAULT_SETTINGS: CueSettings = {
  precedence: DEFAULT_PRECEDENCE,
  damageSequence: DEFAULT_SEQUENCE,
};
const SCOPE: PlanScope = {
  playerGuid: OWN,
  encounterId: 3421,
  difficultyId: 16,
};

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
  getCueSettings: jest.fn(),
  getCuePlan: jest.fn(),
  getCueProfile: jest.fn(),
  saveCuePlan: jest.fn(),
  saveCueProfile: jest.fn(),
  setCuePrecedence: jest.fn(),
  setCueDamageSequence: jest.fn(),
  resetCueSettings: jest.fn(),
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
  ipc.getCueSettings.mockResolvedValue({ settings: DEFAULT_SETTINGS });
  ipc.getCuePlan.mockResolvedValue({
    ...SCOPE,
    version: 1,
    nsrtText: '',
    priorityText: '',
    updatedAt: 0,
  });
  ipc.getCueProfile.mockResolvedValue(undefined);
  ipc.saveCuePlan.mockResolvedValue({ ok: true });
  ipc.saveCueProfile.mockResolvedValue({ ok: true });
  ipc.setCuePrecedence.mockResolvedValue({
    ok: true,
    settings: DEFAULT_SETTINGS,
  });
  ipc.setCueDamageSequence.mockResolvedValue({
    ok: true,
    settings: DEFAULT_SETTINGS,
  });
  ipc.resetCueSettings.mockResolvedValue({
    ok: true,
    settings: DEFAULT_SETTINGS,
  });
  (window as unknown as { electron: unknown }).electron = { ipcRenderer: ipc };
});

afterEach(cleanup);

const renderPage = (
  options: {
    videoState?: any[];
    refreshToken?: number;
    setAppState?: jest.Mock;
  } = {},
) => {
  const setAppState = options.setAppState ?? jest.fn();
  const result = render(
    <LatestPullPage
      videoState={options.videoState ?? []}
      setAppState={setAppState as any}
      refreshToken={options.refreshToken ?? 0}
    />,
  );
  return { ...result, setAppState };
};

const LOCAL_VIDEO = {
  videoName: 'pull.mp4',
  cloud: false,
  start: START,
  duration: 60,
  encounterID: 3421,
  player: { _GUID: OWN },
};

describe('LatestPullPage quiet and unavailable states', () => {
  it('runs the cue self-test button and renders the returned card inline', async () => {
    const card = makeCard({
      id: 'self-test-1',
      primary: 'If Test Hit hits again, press Ice Block.',
      finding: 'missedCover',
      findingLabel: 'Missed cover',
      repeat: false,
      fallback: false,
      watch: false,
      defaultButton: { id: 45438, name: 'Ice Block', cooldownSec: 300 },
      backupButton: undefined,
    });
    ipc.runCueSelfTest.mockResolvedValue({
      ok: true,
      message:
        'Test log captured. Passed: expected missed-cover cue and button recommendation produced.',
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
      within(result).getByText('If Test Hit hits again, press Ice Block.'),
    ).toBeInTheDocument();
    expect(within(result).getByText('Missed cover')).toBeInTheDocument();
    expect(
      within(result).getByRole('button', { name: 'Video not attached yet' }),
    ).toBeDisabled();
    expect(ipc.runCueSelfTest).toHaveBeenCalledTimes(1);
  });

  it('shows a failed cue self-test result and renders its card when present', async () => {
    const card = makeCard({
      id: 'self-test-2',
      finding: 'watch',
      findingLabel: 'Watch for',
      watch: true,
      fallback: true,
      primary: 'Log unavailable - review the death later.',
      defaultButton: undefined,
      backupButton: undefined,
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
      within(result).getByText('Log unavailable - review the death later.'),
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

  it('shows the quiet complete state when no own death is recorded', async () => {
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    renderPage();
    expect(
      await screen.findByText(
        'No own death in this pull. Nothing to fix for the next pull.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        'Log unavailable. No diagnosis or plan gap is guessed; only observed-time fallbacks are shown.',
      ),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Video not attached yet')).toBeInTheDocument();
  });

  it('shows an explicit unavailable state and never claims no own death when log unavailable has no known deaths', async () => {
    const record = makeRecord(makeTimeline(), {
      logStatus: 'unavailable',
      knownOwnDeaths: [],
    });
    ipc.getLatestCue.mockResolvedValue(makeLatest({ record, cards: [] }));
    renderPage();
    expect(
      await screen.findByText(
        'Log unavailable. No diagnosis or plan gap is guessed; only observed-time fallbacks are shown.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Log unavailable')).toBeInTheDocument();
    expect(
      screen.queryByText(
        'No own death in this pull. Nothing to fix for the next pull.',
      ),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/No own death/)).not.toBeInTheDocument();
  });

  it('renders observed fallback cards for unavailable logs without diagnosis, plan gap, or buttons', async () => {
    const record = makeRecord(makeTimeline(), {
      logStatus: 'unavailable',
      knownOwnDeaths: [{ guid: OWN, name: 'Norm', timestamp: 5.7 }],
    });
    const fallback = makeCard({
      id: 'fallback-1',
      primary:
        'Log unavailable — an own death was observed at ~0:05. Review when the combat log is readable.',
      finding: 'watch',
      findingLabel: 'Watch for',
      fallback: true,
      watch: true,
      repeat: false,
      defaultButton: undefined,
      backupButton: undefined,
      planGap: undefined,
    });
    ipc.getLatestCue.mockResolvedValue(
      makeLatest({ record, cards: [fallback] }),
    );
    renderPage();
    expect(
      await screen.findByText(
        'Log unavailable — an own death was observed at ~0:05. Review when the combat log is readable.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Watch for')).toBeInTheDocument();
    expect(screen.queryByText(/Plan gap:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Default:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Backup:/)).not.toBeInTheDocument();
    expect(screen.queryByText('Repeat')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Video not attached yet' }),
    ).toBeDisabled();
  });

  it('shows the no-local-video state with disabled jump when the attached video is missing locally', async () => {
    const card = makeCard({ id: 'card-1' });
    ipc.getLatestCue.mockResolvedValue(
      makeLatest({ cards: [card], videoName: 'pull.mp4' }),
    );
    const { container } = renderPage({ videoState: [] });
    await screen.findByText(card.primary);
    expect(screen.getByText('No local video')).toBeInTheDocument();
    const article = container.querySelector(
      '[data-cue-card="card-1"]',
    ) as HTMLElement;
    expect(
      within(article).getByRole('button', { name: 'Video not attached yet' }),
    ).toBeDisabled();
  });
});

describe('LatestPullPage cards, push refresh, and video jump', () => {
  it('renders one card per own death in order and disables jump without attached video', async () => {
    const first = makeCard({ id: 'death-1', primary: 'First cue' });
    const second = makeCard({ id: 'death-2', primary: 'Second cue' });
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [first, second] }));
    const { container, setAppState } = renderPage({ videoState: [] });
    await screen.findByText('First cue');
    await screen.findByText('Second cue');
    const cards = Array.from(container.querySelectorAll('[data-cue-card]'));
    expect(cards.map((el) => el.getAttribute('data-cue-card'))).toEqual([
      'death-1',
      'death-2',
    ]);
    const buttons = screen.getAllByRole('button', {
      name: 'Video not attached yet',
    });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button).toBeDisabled();
      fireEvent.click(button);
    }
    expect(setAppState).not.toHaveBeenCalled();
  });

  it('refreshes cards on a push token without overwriting an unsaved plan draft', async () => {
    const initial = makeLatest({
      cards: [makeCard({ id: 'death-1', primary: 'First cue' })],
    });
    const pushed = makeLatest({
      cards: [
        makeCard({ id: 'death-1', primary: 'First cue' }),
        makeCard({ id: 'death-2', primary: 'Second cue' }),
      ],
    });
    ipc.getLatestCue
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(pushed);
    ipc.getCuePlan.mockResolvedValue({
      ...SCOPE,
      version: 1,
      nsrtText: 'time:10;tag:Norm;spellid:186265;',
      priorityText: 'Ice Block',
      updatedAt: 1,
    });
    const { rerender } = renderPage({ refreshToken: 0 });
    const nsrt = (await screen.findByLabelText(
      'NSRT reminders',
    )) as HTMLTextAreaElement;
    const priority = (await screen.findByLabelText(
      'Priority abilities',
    )) as HTMLTextAreaElement;
    await waitFor(() =>
      expect(nsrt.value).toBe('time:10;tag:Norm;spellid:186265;'),
    );
    expect(priority.value).toBe('Ice Block');

    fireEvent.change(nsrt, {
      target: { value: 'time:99;tag:Norm;spellid:1;' },
    });
    fireEvent.change(priority, { target: { value: 'Ice Block\n45438' } });
    expect(ipc.getCuePlan).toHaveBeenCalledTimes(1);

    rerender(
      <LatestPullPage
        videoState={[]}
        setAppState={jest.fn() as any}
        refreshToken={1}
      />,
    );
    expect(await screen.findByText('Second cue')).toBeInTheDocument();
    expect(nsrt.value).toBe('time:99;tag:Norm;spellid:1;');
    expect(priority.value).toBe('Ice Block\n45438');
    expect(ipc.getCuePlan).toHaveBeenCalledTimes(1);
    expect(ipc.getCuePlan).toHaveBeenCalledWith(SCOPE);
  });

  it('jumps to the clicked card death by selecting the attached video and pending target', async () => {
    const card = makeCard({ id: 'death-1', guid: OWN, timestamp: 5.7 });
    ipc.getLatestCue.mockResolvedValue(
      makeLatest({ cards: [card], videoName: 'pull.mp4' }),
    );
    const { container, setAppState } = renderPage({
      videoState: [LOCAL_VIDEO as any],
    });
    await screen.findByText(card.primary);
    expect(screen.getByText('Video attached')).toBeInTheDocument();
    const article = container.querySelector(
      '[data-cue-card="death-1"]',
    ) as HTMLElement;
    const jump = within(article).getByRole('button', { name: 'Jump to death' });
    expect(jump).toBeEnabled();
    fireEvent.click(jump);
    expect(setAppState).toHaveBeenCalledTimes(1);
    const updater = setAppState.mock.calls[0][0];
    expect(typeof updater).toBe('function');
    const previous = { page: Pages.LatestPull, marker: 'keep' };
    const next = updater(previous);
    expect(next).toMatchObject({
      marker: 'keep',
      page: Pages.None,
      category: VideoCategory.Raids,
      selectedVideos: [LOCAL_VIDEO],
      videoFilterTags: [],
      multiPlayerMode: false,
      playing: false,
    });
    expect(next.cueJump).toMatchObject({
      videoName: 'pull.mp4',
      guid: OWN,
      timestamp: 5.7,
    });
    expect(typeof next.cueJump.requestId).toBe('number');
  });
});

describe('LatestPullPage plan editor', () => {
  it('loads the saved plan for the current character/encounter/difficulty scope', async () => {
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    ipc.getCuePlan.mockResolvedValue({
      ...SCOPE,
      version: 1,
      nsrtText: 'time:65;ph:1;tag:Norm;spellid:186265;',
      priorityText: 'Ice Block\n45438',
      updatedAt: 1,
    });
    renderPage();
    const nsrt = (await screen.findByLabelText(
      'NSRT reminders',
    )) as HTMLTextAreaElement;
    const priority = screen.getByLabelText(
      'Priority abilities',
    ) as HTMLTextAreaElement;
    await waitFor(() =>
      expect(nsrt.value).toBe('time:65;ph:1;tag:Norm;spellid:186265;'),
    );
    expect(priority.value).toBe('Ice Block\n45438');
    expect(ipc.getCuePlan).toHaveBeenCalledWith(SCOPE);
  });

  it('saves through an explicit action with pending and saved states and shows normalized text', async () => {
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    let resolveSave!: (value: unknown) => void;
    ipc.saveCuePlan.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );
    renderPage();
    const nsrt = (await screen.findByLabelText(
      'NSRT reminders',
    )) as HTMLTextAreaElement;
    const priority = screen.getByLabelText(
      'Priority abilities',
    ) as HTMLTextAreaElement;
    // Textareas normalize CRLF to LF in the DOM; the IPC boundary sends the
    // drafted text and returns the normalized saved plan.
    fireEvent.change(nsrt, {
      target: { value: '  time:65;tag:Norm;spellid:186265;\n' },
    });
    fireEvent.change(priority, { target: { value: ' Ice Block \n45438' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(ipc.saveCuePlan).toHaveBeenCalledWith(
      SCOPE,
      '  time:65;tag:Norm;spellid:186265;\n',
      ' Ice Block \n45438',
    );

    resolveSave({
      ok: true,
      plan: {
        ...SCOPE,
        version: 1,
        nsrtText: 'time:65;tag:Norm;spellid:186265;\n',
        priorityText: 'Ice Block\n45438',
        updatedAt: 2,
      },
    });
    expect(await screen.findByText('Plan saved')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save plan' })).toBeEnabled();
    expect(nsrt.value).toBe('time:65;tag:Norm;spellid:186265;\n');
    expect(priority.value).toBe('Ice Block\n45438');
  });

  it('accepts blank optional plan inputs', async () => {
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    renderPage();
    await screen.findByLabelText('NSRT reminders');
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    await waitFor(() =>
      expect(ipc.saveCuePlan).toHaveBeenCalledWith(SCOPE, '', ''),
    );
    expect(await screen.findByText('Plan saved')).toBeInTheDocument();
  });

  it('preserves typed text and shows an inline error when a save fails', async () => {
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    ipc.saveCuePlan.mockResolvedValue({
      ok: false,
      errors: ['Priority list accepts at most two abilities.'],
    });
    renderPage();
    const nsrt = (await screen.findByLabelText(
      'NSRT reminders',
    )) as HTMLTextAreaElement;
    const priority = screen.getByLabelText(
      'Priority abilities',
    ) as HTMLTextAreaElement;
    fireEvent.change(nsrt, {
      target: { value: 'time:65;tag:Norm;spellid:1;' },
    });
    fireEvent.change(priority, {
      target: { value: 'Ice Block\n45438\n235450' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Priority list accepts at most two abilities.',
    );
    expect(screen.getByRole('button', { name: 'Save plan' })).toBeEnabled();
    expect(screen.queryByText('Plan saved')).not.toBeInTheDocument();
    expect(nsrt.value).toBe('time:65;tag:Norm;spellid:1;');
    expect(priority.value).toBe('Ice Block\n45438\n235450');
  });

  it('loads another scope plan and race profile after a push changes character/encounter/difficulty', async () => {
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
    ipc.getCuePlan
      .mockResolvedValueOnce({
        ...SCOPE,
        version: 1,
        nsrtText: 'time:65;tag:Norm;spellid:1;',
        priorityText: 'Ice Block',
        updatedAt: 1,
      })
      .mockResolvedValueOnce({
        playerGuid: 'Player-1-other',
        encounterId: 9999,
        difficultyId: 15,
        version: 1,
        nsrtText: 'time:30;tag:Alt;spellid:2;',
        priorityText: 'Healthstone',
        updatedAt: 1,
      });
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

    const { rerender } = renderPage({ refreshToken: 0 });
    const nsrt = (await screen.findByLabelText(
      'NSRT reminders',
    )) as HTMLTextAreaElement;
    await waitFor(() => expect(nsrt.value).toBe('time:65;tag:Norm;spellid:1;'));
    const select = screen.getByLabelText('Character race') as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe('Dwarf'));
    fireEvent.change(nsrt, { target: { value: 'dirty draft' } });

    rerender(
      <LatestPullPage
        videoState={[]}
        setAppState={jest.fn() as any}
        refreshToken={1}
      />,
    );
    expect(await screen.findByText('Other Boss')).toBeInTheDocument();
    await waitFor(() => expect(nsrt.value).toBe('time:30;tag:Alt;spellid:2;'));
    await waitFor(() => expect(select.value).toBe('Dark Iron Dwarf'));
    expect(ipc.getCuePlan).toHaveBeenLastCalledWith({
      playerGuid: 'Player-1-other',
      encounterId: 9999,
      difficultyId: 15,
    });
    expect(ipc.getCueProfile).toHaveBeenLastCalledWith('Player-1-other');
  });
});

describe('LatestPullPage race profile and diagnosis order', () => {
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

  it('distinguishes the race select when the profile has an unlisted race and shows messages', async () => {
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

  it('reorders findings immediately and shows updated derived cards on push refresh', async () => {
    const initialCard = makeCard({ id: 'death-1', primary: 'Old primary' });
    const updatedCard = makeCard({
      id: 'death-1',
      primary: 'New primary after reorder',
    });
    ipc.getLatestCue
      .mockResolvedValueOnce(makeLatest({ cards: [initialCard] }))
      .mockResolvedValueOnce(makeLatest({ cards: [updatedCard] }));
    const nextPrecedence: FindingKey[] = [
      'cooldownSpentTooEarly',
      'missedCover',
      'insufficientCover',
      'repeatTiming',
      'damageSequence',
    ];
    ipc.setCuePrecedence.mockResolvedValue({
      ok: true,
      settings: {
        precedence: nextPrecedence,
        damageSequence: DEFAULT_SEQUENCE,
      },
    });
    const { rerender } = renderPage({ refreshToken: 0 });
    await screen.findByText('Old primary');
    await screen.findByText('1. Missed cover');
    expect(
      screen.getByRole('button', { name: 'Move Missed cover up' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', {
        name: 'Move Damage-sequence fallback down',
      }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Move Setup hit up' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Move Unfinished cast down' }),
    ).toBeDisabled();

    fireEvent.click(
      screen.getByRole('button', { name: 'Move Cooldown spent too early up' }),
    );
    await waitFor(() =>
      expect(ipc.setCuePrecedence).toHaveBeenCalledWith(nextPrecedence),
    );
    expect(
      await screen.findByText('1. Cooldown spent too early'),
    ).toBeInTheDocument();
    expect(screen.getByText('2. Missed cover')).toBeInTheDocument();

    rerender(
      <LatestPullPage
        videoState={[]}
        setAppState={jest.fn() as any}
        refreshToken={1}
      />,
    );
    expect(
      await screen.findByText('New primary after reorder'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText('Old primary')).not.toBeInTheDocument(),
    );
  });

  it('keeps controls unchanged with an inline error when precedence or sequence writes fail', async () => {
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    ipc.setCuePrecedence.mockResolvedValue({
      ok: false,
      errors: [
        'Finding precedence and damage-sequence order must be complete permutations',
      ],
    });
    ipc.setCueDamageSequence.mockResolvedValue({
      ok: false,
      errors: ['Sequence was not saved.'],
    });
    renderPage();
    await screen.findByText('1. Missed cover');
    await screen.findByText('1. Setup hit');

    fireEvent.click(
      screen.getByRole('button', { name: 'Move Missed cover down' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Finding precedence and damage-sequence order must be complete permutations',
    );
    expect(screen.getByText('1. Missed cover')).toBeInTheDocument();
    expect(screen.getByText('2. Cooldown spent too early')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Move Missed cover up' }),
    ).toBeDisabled();

    fireEvent.click(
      screen.getByRole('button', { name: 'Move Setup hit down' }),
    );
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Sequence was not saved.',
      ),
    );
    expect(screen.getByText('1. Setup hit')).toBeInTheDocument();
    expect(screen.getByText('2. Low HP entering the hit')).toBeInTheDocument();
  });

  it('restores canonical defaults when reset succeeds', async () => {
    const custom: CueSettings = {
      precedence: [...FINDING_KEYS].reverse(),
      damageSequence: [...DAMAGE_SEQUENCE_KEYS].reverse(),
    };
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    ipc.getCueSettings.mockResolvedValue({ settings: custom });
    ipc.resetCueSettings.mockResolvedValue({
      ok: true,
      settings: DEFAULT_SETTINGS,
    });
    renderPage();
    await screen.findByText('1. Damage-sequence fallback');
    await screen.findByText('1. Unfinished cast');
    fireEvent.click(screen.getByRole('button', { name: 'Reset defaults' }));
    await waitFor(() => expect(ipc.resetCueSettings).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('1. Missed cover')).toBeInTheDocument();
    expect(screen.getByText('1. Setup hit')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the current order and shows an inline error when reset fails', async () => {
    const custom: CueSettings = {
      precedence: [...FINDING_KEYS].reverse(),
      damageSequence: [...DAMAGE_SEQUENCE_KEYS].reverse(),
    };
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    ipc.getCueSettings.mockResolvedValue({ settings: custom });
    ipc.resetCueSettings.mockResolvedValue({
      ok: false,
      errors: ['Reset was not saved.'],
    });
    renderPage();
    await screen.findByText('1. Damage-sequence fallback');
    fireEvent.click(screen.getByRole('button', { name: 'Reset defaults' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Reset was not saved.',
    );
    expect(screen.getByText('1. Damage-sequence fallback')).toBeInTheDocument();
    expect(screen.queryByText('1. Missed cover')).not.toBeInTheDocument();
  });

  it('shows canonical defaults plus a warning when stored precedence was malformed', async () => {
    ipc.getLatestCue.mockResolvedValue(makeLatest({ cards: [] }));
    ipc.getCueSettings.mockResolvedValue({
      settings: DEFAULT_SETTINGS,
      warning: 'Finding precedence was invalid; defaults restored.',
    });
    renderPage();
    await screen.findByText('1. Missed cover');
    expect(screen.getByText('1. Setup hit')).toBeInTheDocument();
    expect(
      screen.getByText('Finding precedence was invalid; defaults restored.'),
    ).toBeInTheDocument();
  });
});
