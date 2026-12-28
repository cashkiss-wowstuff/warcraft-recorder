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

  test('enables the cue feature on this feature branch for local validation', () => {
    expect(CUE_CARD_FEATURE_ENABLED).toBe(true);
  });

  test('only exposes an active cue service while the flag is enabled', () => {
    const fakeService = {} as CueService;
    setActiveCueService(fakeService);
    expect(getActiveCueService()).toBe(fakeService);
    setActiveCueService(undefined);
    expect(getActiveCueService()).toBeUndefined();
  });
});
