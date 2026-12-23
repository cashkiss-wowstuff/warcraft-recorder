/**
 * Main-process IPC handlers for the deaths panel.
 */

import { ipcMain } from 'electron';
import type { IConfigService } from '../../config/ConfigService';
import type { RendererVideo } from '../types';
import { analyzeVideoForPull, emptyPullAnnotations } from './analyzeVideo';
import { getSpellInfos } from './spellInfoStore';
import {
  clearWclReport,
  getWclCredentials,
  getWclReport,
  getWclSource,
  learnWclSource,
  setWclCredentials,
  setWclReport,
} from './wclStore';
import { getClipTiming, setClipTiming } from './settingsStore';
import {
  clearDiscordWebhook,
  getDiscordWebhook,
  hasDiscordWebhook,
  setDiscordWebhook,
  validateDiscordWebhookUrl,
} from '../discord/webhookStore';
import { sendMessageToDiscordWebhook } from '../discord/client';
import {
  getDiscordClipAutoSettings,
  setDiscordAutoUploadEnabled,
  setDiscordDeathUploadFilter,
  setDiscordMaxAutoUploadsPerPull,
} from './discordClipStore';
import {
  MAX_AUTO_UPLOADS_PER_PULL,
  MAX_FILTER_PLAYERS,
  MIN_AUTO_UPLOADS_PER_PULL,
} from './discordClipRules';
import { getDiscordDeathClipService } from './discordClipService';
import type {
  DeathClipLogRow,
  DeathsSettingsResult,
  DeathsSettingsState,
  DiscordClipActionResult,
  DiscordDeathUploadFilter,
  WclState,
} from './types';
import type { DiscordUploadResult } from '../discord/types';
import {
  buildWclDeathLinks,
  fetchFightDeathEvents,
  fetchWclReport,
  fetchWclReportsForScope,
  matchFight,
  parseWclReportCode,
  raidNightForStart,
  reportUrlForCode,
  selectReportCandidates,
  WclCredentialsError,
  type WclCredentials,
  type WclDeathEvent,
  type WclFight,
  type WclReport,
  type WclReportScope,
} from './wcl';

function emptyWclState(raidNight: string, error?: string): WclState {
  return {
    raidNight,
    reportAttached: false,
    fightMatched: false,
    links: {},
    needsCredentials: !getWclCredentials(),
    error,
  };
}

/**
 * Resolve the Warcraft Logs report saved for this pull's raid night, match
 * the pull to a fight in the report, and build a link for each death.
 */
function wclSourceLabel(): string | undefined {
  const source = getWclSource();
  if (!source) {
    return undefined;
  }
  const parts: string[] = [];
  if (source.guildId) {
    parts.push(`guild ${source.guildName ?? source.guildId}`);
  }
  return parts.length > 0 ? parts.join(' and ') : undefined;
}

function currentSettings(): DeathsSettingsState {
  return {
    ...getClipTiming(),
    wclReportUrl: getWclReport()?.url,
    wclSourceLabel: wclSourceLabel(),
    hasWclCredentials: !!getWclCredentials(),
    hasDiscordWebhook: hasDiscordWebhook(),
    ...getDiscordClipAutoSettings(),
  };
}

function settingsResult(error?: string): DeathsSettingsResult {
  return error
    ? { settings: currentSettings(), error }
    : { settings: currentSettings() };
}

type MatchedWclReport = { report: WclReport; fight: WclFight };

/**
 * Use the pasted bootstrap report when it contains this pull; otherwise find
 * the right report automatically from the learned guild/uploader.
 */
async function findReportForPull(
  video: RendererVideo,
  creds: WclCredentials,
): Promise<MatchedWclReport | undefined> {
  if (!video.start || !video.duration) {
    return undefined;
  }
  const pull = {
    pullStartMs: video.start,
    pullDurationSec: video.duration,
    encounterId: video.encounterID,
    encounterName: video.encounterName,
  };
  const configured = getWclReport();
  const tried = new Set<string>();
  let bootstrapError: string | undefined;

  if (configured) {
    try {
      const fetched = await fetchWclReport(configured.code, creds);
      learnWclSource(fetched);
      tried.add(configured.code);
      const fight = matchFight(fetched, pull);
      if (fight) {
        return { report: fetched, fight };
      }
    } catch (err) {
      if (err instanceof WclCredentialsError) {
        throw err;
      }
      bootstrapError = err instanceof Error ? err.message : String(err);
    }
  }

  const source = getWclSource();
  const scopes: WclReportScope[] = source?.guildId
    ? [{ guildId: source.guildId }]
    : [];
  if (scopes.length === 0) {
    if (bootstrapError) {
      throw new Error(bootstrapError);
    }
    return undefined;
  }

  const summaries = [];
  let listError: string | undefined;
  for (const scope of scopes) {
    try {
      summaries.push(
        ...(await fetchWclReportsForScope(scope, video.start, creds)),
      );
    } catch (err) {
      if (err instanceof WclCredentialsError) {
        throw err;
      }
      listError = err instanceof Error ? err.message : String(err);
    }
  }

  const candidates = selectReportCandidates(
    summaries,
    video.start,
    video.duration,
  )
    .filter((c) => !tried.has(c.code))
    .slice(0, 12);
  for (const candidate of candidates) {
    try {
      const fetched = await fetchWclReport(candidate.code, creds);
      const fight = matchFight(fetched, pull);
      if (fight) {
        return { report: fetched, fight };
      }
    } catch (err) {
      if (err instanceof WclCredentialsError) {
        throw err;
      }
    }
  }

  if (bootstrapError) {
    throw new Error(bootstrapError);
  }
  if (listError) {
    throw new Error(listError);
  }
  return undefined;
}

async function resolveWclState(
  cfg: IConfigService,
  video: RendererVideo,
): Promise<WclState> {
  const raidNight = video.start ? raidNightForStart(video.start) : '';
  const creds = getWclCredentials();
  const base: WclState = {
    raidNight,
    reportAttached: false,
    fightMatched: false,
    links: {},
    needsCredentials: !creds,
  };
  if (!creds) {
    if (getWclReport() || getWclSource()) {
      return {
        ...base,
        error:
          'Add a Warcraft Logs API client ID and secret in Settings to match reports.',
      };
    }
    return base;
  }
  if (!video.start || !video.duration) {
    return { ...base, error: 'Video has no start time or duration.' };
  }
  if (!getWclReport() && !getWclSource()) {
    return {
      ...base,
      error:
        'Paste a Warcraft Logs report URL once in Settings to connect auto-detection.',
    };
  }

  try {
    const matched = await findReportForPull(video, creds);
    if (!matched) {
      const source = wclSourceLabel();
      return {
        ...base,
        error: source
          ? `No guild report for this pull was found (searched guild ${source}).`
          : 'No Warcraft Logs report matches this pull. Paste a guild report URL in Settings to enable auto-detection.',
      };
    }
    const { report, fight } = matched;
    const reportUrl = reportUrlForCode(report.code);
    const withReport: WclState = {
      ...base,
      reportAttached: true,
      reportCode: report.code,
      reportUrl,
      reportTitle: report.title || undefined,
    };

    const annotations = await analyzeVideoForPull(cfg, video);
    if (annotations.error) {
      return {
        ...withReport,
        fightId: fight.id,
        fightName: fight.name,
        fightMatched: true,
        error: annotations.error,
      };
    }

    let events: WclDeathEvent[] = [];
    try {
      events = await fetchFightDeathEvents(report.code, fight.id, creds);
    } catch (err) {
      console.warn(
        '[Deaths] Could not load WCL death events; using local death order:',
        err,
      );
    }

    const links = buildWclDeathLinks({
      code: report.code,
      report,
      fight,
      deaths: annotations.deaths,
      events,
    });

    return {
      ...withReport,
      fightId: fight.id,
      fightName: fight.name,
      fightMatched: true,
      links,
    };
  } catch (err) {
    return {
      ...base,
      needsCredentials: err instanceof WclCredentialsError,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Register deaths-related IPC handlers. Call once from Manager setup. */
export function registerDeathsIpc(cfg: IConfigService): void {
  ipcMain.handle('deaths:analyze', async (_event, video: RendererVideo) => {
    try {
      return await analyzeVideoForPull(cfg, video);
    } catch (err) {
      console.error('[Deaths] Analysis failed:', err);
      return emptyPullAnnotations(
        err instanceof Error ? err.message : String(err),
      );
    }
  });

  ipcMain.handle('deaths:spellInfo', async (_event, ids: number[]) => {
    try {
      return await getSpellInfos(Array.isArray(ids) ? ids : []);
    } catch (err) {
      console.warn('[Deaths] Spell info lookup failed:', err);
      return {};
    }
  });

  ipcMain.handle('deaths:wcl', async (_event, video: RendererVideo) => {
    try {
      return await resolveWclState(cfg, video);
    } catch (err) {
      console.error('[Deaths] Warcraft Logs lookup failed:', err);
      return emptyWclState(
        video?.start ? raidNightForStart(video.start) : '',
        err instanceof Error ? err.message : String(err),
      );
    }
  });

  ipcMain.handle('deaths:getSettings', async () => currentSettings());

  ipcMain.handle(
    'deaths:setClipSettings',
    async (_event, clipBeforeSec: number, clipAfterSec: number) => {
      try {
        const before = Number(clipBeforeSec);
        const after = Number(clipAfterSec);
        if (
          !Number.isInteger(before) ||
          !Number.isInteger(after) ||
          before < 0 ||
          before > 120 ||
          after < 0 ||
          after > 60
        ) {
          return settingsResult(
            'Use whole seconds: 0–120 before death and 0–60 after death.',
          );
        }
        if (before + after < 1) {
          return settingsResult('Clip length must be at least 1 second.');
        }
        setClipTiming(before, after);
        return settingsResult();
      } catch (err) {
        return settingsResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  ipcMain.handle('deaths:setDiscordWebhook', async (_event, input: string) => {
    try {
      const trimmed = String(input ?? '').trim();
      if (!trimmed) {
        clearDiscordWebhook();
        setDiscordAutoUploadEnabled(false);
        return settingsResult();
      }
      if (!validateDiscordWebhookUrl(trimmed)) {
        return settingsResult(
          'That does not look like a Discord webhook URL. Paste the webhook URL from Discord channel settings.',
        );
      }
      if (!setDiscordWebhook(trimmed)) {
        return settingsResult(
          'Could not store the webhook securely. Make sure Windows credential encryption is available and try again.',
        );
      }
      return settingsResult();
    } catch (err) {
      return settingsResult(err instanceof Error ? err.message : String(err));
    }
  });

  ipcMain.handle(
    'deaths:testDiscordWebhook',
    async (): Promise<DiscordUploadResult> => {
      try {
        const webhook = getDiscordWebhook();
        if (!webhook) {
          return {
            ok: false,
            code: 'no-webhook',
            message: 'Save a valid Discord webhook first.',
          };
        }
        return await sendMessageToDiscordWebhook(
          webhook,
          'Warcraft Recorder test message: Discord death clip uploads are connected.',
          { maxAttempts: 2 },
        );
      } catch (err) {
        console.warn(
          '[Deaths] Discord webhook test failed:',
          err instanceof Error ? err.name : 'unknown error',
        );
        return {
          ok: false,
          code: 'unknown',
          message: 'Could not send the Discord test message.',
        };
      }
    },
  );

  ipcMain.handle(
    'deaths:setDiscordAutoUpload',
    async (_event, enabled: boolean): Promise<DeathsSettingsResult> => {
      try {
        const result = getDiscordDeathClipService().setAutoUploadEnabled(
          Boolean(enabled),
        );
        return settingsResult(result.ok ? undefined : result.message);
      } catch (err) {
        return settingsResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  ipcMain.handle(
    'deaths:setDiscordDebug',
    async (_event, enabled: boolean): Promise<DeathsSettingsResult> => {
      try {
        getDiscordDeathClipService().setDebugLogging(Boolean(enabled));
        return settingsResult();
      } catch (err) {
        return settingsResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  ipcMain.handle(
    'deaths:setDiscordMaxUploads',
    async (_event, value: number): Promise<DeathsSettingsResult> => {
      try {
        const maxDeaths = Number(value);
        if (
          !Number.isInteger(maxDeaths) ||
          maxDeaths < MIN_AUTO_UPLOADS_PER_PULL ||
          maxDeaths > MAX_AUTO_UPLOADS_PER_PULL
        ) {
          return settingsResult(
            `Use a whole number from ${MIN_AUTO_UPLOADS_PER_PULL} to ${MAX_AUTO_UPLOADS_PER_PULL}.`,
          );
        }
        setDiscordMaxAutoUploadsPerPull(maxDeaths);
        return settingsResult();
      } catch (err) {
        return settingsResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  ipcMain.handle(
    'deaths:setDiscordDeathUploadFilter',
    async (
      _event,
      filter: DiscordDeathUploadFilter,
    ): Promise<DeathsSettingsResult> => {
      try {
        if (!filter || typeof filter !== 'object') {
          return settingsResult('Invalid death upload filter.');
        }
        if (
          filter.mode !== 'everyone' &&
          filter.mode !== 'own' &&
          filter.mode !== 'specific'
        ) {
          return settingsResult('Choose who to auto upload death clips for.');
        }
        if (
          filter.specificMode !== 'include' &&
          filter.specificMode !== 'exclude'
        ) {
          return settingsResult(
            'Choose whether to include or exclude players.',
          );
        }
        if (
          !Array.isArray(filter.players) ||
          filter.players.some((player) => typeof player !== 'string') ||
          filter.players.length > MAX_FILTER_PLAYERS
        ) {
          return settingsResult(
            `Player list must have at most ${MAX_FILTER_PLAYERS} names.`,
          );
        }
        setDiscordDeathUploadFilter({
          mode: filter.mode,
          specificMode: filter.specificMode,
          players: filter.players,
        });
        return settingsResult();
      } catch (err) {
        return settingsResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  ipcMain.handle(
    'deaths:getDiscordClipLog',
    async (): Promise<DeathClipLogRow[]> => {
      try {
        return getDiscordDeathClipService().getLogRows();
      } catch (err) {
        console.warn(
          '[Deaths] Could not read Discord clip log:',
          err instanceof Error ? err.name : 'unknown error',
        );
        return [];
      }
    },
  );

  ipcMain.handle(
    'deaths:getDiscordDeathClipStatuses',
    async (
      _event,
      video: { videoName?: string; uniqueHash?: string; start?: number },
    ) => {
      try {
        return getDiscordDeathClipService().getDeathClipStatuses(video ?? {});
      } catch (err) {
        console.warn(
          '[Deaths] Could not read Discord death states:',
          err instanceof Error ? err.name : 'unknown error',
        );
        return [];
      }
    },
  );

  ipcMain.handle(
    'deaths:retryDiscordJob',
    async (_event, jobId: string): Promise<DiscordClipActionResult> => {
      try {
        return getDiscordDeathClipService().retryJob(String(jobId ?? ''));
      } catch (err) {
        return {
          ok: false,
          code: 'unknown',
          message: err instanceof Error ? err.message : String(err),
        };
      }
    },
  );

  ipcMain.handle('deaths:setWclReport', async (_event, input: string) => {
    try {
      const trimmed = String(input ?? '').trim();
      if (!trimmed) {
        clearWclReport();
        return settingsResult();
      }
      if (!parseWclReportCode(trimmed)) {
        return settingsResult(
          'That does not look like a Warcraft Logs report URL. Paste a link like https://www.warcraftlogs.com/reports/CODE',
        );
      }
      const creds = getWclCredentials();
      let fetched: WclReport | undefined;
      if (creds) {
        try {
          fetched = await fetchWclReport(parseWclReportCode(trimmed)!, creds, {
            noCache: true,
          });
        } catch (err) {
          return settingsResult(
            err instanceof Error ? err.message : String(err),
          );
        }
      }
      if (!setWclReport(trimmed)) {
        return settingsResult('Could not save that Warcraft Logs report URL.');
      }
      if (fetched) {
        learnWclSource(fetched);
      }
      return settingsResult();
    } catch (err) {
      return settingsResult(err instanceof Error ? err.message : String(err));
    }
  });

  ipcMain.handle(
    'deaths:setWclCredentials',
    async (_event, clientId: string, clientSecret: string) => {
      try {
        if (
          !setWclCredentials(String(clientId ?? ''), String(clientSecret ?? ''))
        ) {
          return settingsResult(
            'Enter both the WCL client ID and client secret.',
          );
        }
        return settingsResult();
      } catch (err) {
        return settingsResult(err instanceof Error ? err.message : String(err));
      }
    },
  );
}
