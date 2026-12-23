/**
 * IPC surface for the Latest-pull page, plan inputs, character profiles,
 * and finding-order settings.
 */

import { ipcMain } from 'electron';
import { runCueSelfTest } from './cueSelfTest';
import type { CueService } from './cueService';
import type {
  CueSettings,
  DamageSequenceKey,
  FindingKey,
  PlanScope,
} from './types';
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

  ipcMain.handle('cues:feedback', (_event, pullKey: string, cardId: string) => {
    try {
      return service.recordCueFeedback(
        String(pullKey ?? ''),
        String(cardId ?? ''),
      );
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  });

  ipcMain.handle('cues:getPlan', (_event, scope: PlanScope) => {
    try {
      return service.getPlan(scope);
    } catch (err) {
      return {
        ...scope,
        version: 1,
        nsrtText: '',
        priorityText: '',
        updatedAt: 0,
        error: errorMessage(err),
      };
    }
  });

  ipcMain.handle(
    'cues:savePlan',
    (_event, scope: PlanScope, nsrtText: string, priorityText: string) => {
      try {
        return service.savePlan(scope, nsrtText, priorityText);
      } catch (err) {
        return { ok: false, errors: [errorMessage(err)] };
      }
    },
  );

  ipcMain.handle('cues:getSettings', () => {
    try {
      return service.getSettings();
    } catch (err) {
      return {
        settings: service.store.getSettings(),
        warning: errorMessage(err),
      };
    }
  });

  ipcMain.handle('cues:setPrecedence', (_event, precedence: FindingKey[]) => {
    try {
      return service.setPrecedence(precedence);
    } catch (err) {
      return { ok: false, errors: [errorMessage(err)] };
    }
  });

  ipcMain.handle(
    'cues:setDamageSequence',
    (_event, damageSequence: DamageSequenceKey[]) => {
      try {
        return service.setDamageSequence(damageSequence);
      } catch (err) {
        return { ok: false, errors: [errorMessage(err)] };
      }
    },
  );

  ipcMain.handle('cues:resetSettings', () => {
    try {
      return { ok: true, settings: service.resetSettings() };
    } catch (err) {
      return { ok: false, errors: [errorMessage(err)] };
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

export type CueSettingsResult = {
  settings: CueSettings;
  warning?: string;
};
