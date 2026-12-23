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
  it('captures a generated test log through the real path and returns the expected missed-cover cue', async () => {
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
      expect(card.finding).toBe('missedCover');
      expect(card.findingLabel).toBe('Missed cover');
      expect(card.repeat).toBe(false);
      expect(card.defaultButton?.name).toBeTruthy();
      expect(card.backupButton?.name).toBeTruthy();
      expect(card.primary).not.toMatch(/Plan gap/);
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
