/**
 * Dedicated Node worker that turns one bounded combat-log window into a
 * compact timeline. It is emitted beside main.js as cueWorker.js.
 */

import { parentPort } from 'node:worker_threads';
import { analyzeTimelineLogFile } from './timeline';
import type { CueParseRequest, CueParseResponse } from './types';

const port = parentPort;

if (port) {
  port.on('message', async (request: CueParseRequest) => {
    let response: CueParseResponse;
    try {
      const timeline = await analyzeTimelineLogFile({
        logFile: request.logFile,
        identity: request.identity,
        window: request.window,
        ownGuid: request.ownGuid,
        ownName: request.ownName,
        specId: request.specId,
        equippedItemIds: request.equippedItemIds,
      });
      response = { ok: true, timeline };
    } catch (err) {
      response = {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
    port.postMessage(response);
  });
}
