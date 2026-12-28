import fs from 'fs';
import os from 'os';
import path from 'path';
import { runCueSelfTest } from 'main/cues/cueSelfTest';
import { readPullWindowLines } from 'main/cues/logWindow';
import { parseTimelineFromLines } from 'main/cues/timeline';
import type { TimelineParser } from 'main/cues/cueService';

const injectedParser: TimelineParser = async (request) => {
  const lines = await readPullWindowLines(request.logFile, request.window);
  return parseTimelineFromLines({
    identity: request.identity,
    window: request.window,
    ownGuid: request.ownGuid,
    ownName: request.ownName,
    specId: request.specId,
    equippedItemIds: request.equippedItemIds,
    lines,
  });
};

describe('cue self-test', () => {
  it('captures a generated test log through the real path and returns a death recap card', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-self-test-'));
    try {
      const result = await runCueSelfTest({
        parseTimeline: injectedParser,
        tmpRoot,
      });

      expect(result.ok).toBe(true);
      expect(result.message).toContain('Passed');
      expect(result.cards).toHaveLength(1);
      const [card] = result.cards;
      expect(card.isOwn).toBe(true);
      expect(card.finding).toBe('recap');
      expect(card.findingLabel).toBe('Death recap');
      expect(card.repeat).toBe(false);
      expect(card.recap?.lethal.observed).toBe(true);
      expect(card.recap?.lethal.abilityName).toBe('Test Hit');
      expect(card.recap?.lethal.amount).toBe(60);
      expect(card.recap?.nextAction).toBeUndefined();
      expect(card.finding).not.toBe('timingCue');
      expect(card.primary).toBe('Test Hit -60');
      expect(card.primary).not.toMatch(/killed you|Plan gap|first pull|HP /i);
      expect(fs.readdirSync(tmpRoot)).toHaveLength(0);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('returns a failed result and no fabricated card when the parse fails', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-self-test-'));
    try {
      const result = await runCueSelfTest({
        parseTimeline: async () => {
          throw new Error('synthetic parse failure');
        },
        tmpRoot,
      });

      expect(result.ok).toBe(false);
      expect(result.message).toBeTruthy();
      expect(result.cards).toEqual([]);
      expect(fs.readdirSync(tmpRoot)).toHaveLength(0);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
