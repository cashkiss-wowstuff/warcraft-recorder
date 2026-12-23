import { CUE_CARD_FEATURE_ENABLED } from 'types/featureFlags';
import {
  getActiveCueService,
  setActiveCueService,
  type CueService,
} from 'main/cues/cueService';

describe('cue card feature flag', () => {
  afterEach(() => {
    setActiveCueService(undefined);
  });

  test('keeps the cue feature disabled for now', () => {
    expect(CUE_CARD_FEATURE_ENABLED).toBe(false);
  });

  test('only exposes an active cue service while the flag is enabled', () => {
    const fakeService = {} as CueService;
    setActiveCueService(fakeService);
    expect(getActiveCueService()).toBe(
      CUE_CARD_FEATURE_ENABLED ? fakeService : undefined,
    );
  });
});
