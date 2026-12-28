/**
 * IPC surface for cue recap cards, character profiles, and the self-test.
 * Encounter plans are not part of this surface and have no effect on cards.
 */

import { ipcMain } from 'electron';
import { runCueSelfTest } from './cueSelfTest';
import type { CueService } from './cueService';
import { CUE_CARD_FEATURE_ENABLED } from '../../types/featureFlags';

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function registerCueIpc(service: CueService): void {
  if (!CUE_CARD_FEATURE_ENABLED) {
    return;
  }

  ipcMain.handle('cues:latest', async () => {
    try {
      return await service.getLatestPull();
    } catch (err) {
      console.error('[Cues] Latest pull failed:', err);
      return { cards: [], warning: errorMessage(err) };
    }
  });

  ipcMain.handle('cues:selfTest', async () => {
    try {
      return await runCueSelfTest();
    } catch (err) {
      return { ok: false, message: errorMessage(err), cards: [] };
    }
  });

  ipcMain.handle('cues:getProfile', (_event, playerGuid: string) => {
    try {
      return service.getProfile(String(playerGuid ?? ''));
    } catch {
      return undefined;
    }
  });

  ipcMain.handle(
    'cues:saveProfile',
    (_event, playerGuid: string, race: string, characterName?: string) => {
      try {
        return service.saveProfile(
          String(playerGuid ?? ''),
          String(race ?? ''),
          characterName,
        );
      } catch (err) {
        return { ok: false, error: errorMessage(err) };
      }
    },
  );
}
