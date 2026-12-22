/**
 * Local storage for the Warcraft Logs report URL (one per raid night) and
 * the Warcraft Logs API client credentials, kept under the app's userData
 * directory (never in the WCR video storage directory).
 */

import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  parseWclReportCode,
  reportUrlForCode,
  type WclCredentials,
} from './wcl';

type StoredReport = { code: string; addedAt: number };

type WclConfig = {
  reports?: Record<string, StoredReport>;
  credentials?: WclCredentials;
};

export type WclReportEntry = StoredReport & { url: string };

function configFile(): string {
  return path.join(app.getPath('userData'), 'deaths', 'wcl.json');
}

function readConfig(): WclConfig {
  try {
    const raw = fs.readFileSync(configFile(), 'utf8');
    const parsed = JSON.parse(raw) as WclConfig;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeConfig(config: WclConfig): void {
  const file = configFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(config, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

/** Report URL saved for a local raid-night date (YYYY-MM-DD). */
export function getReportForNight(night: string): WclReportEntry | undefined {
  const entry = readConfig().reports?.[night];
  if (!entry?.code) {
    return undefined;
  }
  return { ...entry, url: reportUrlForCode(entry.code) };
}

/** Save a pasted report URL or code for a raid night. */
export function setReportForNight(
  night: string,
  input: string,
): WclReportEntry | undefined {
  const code = parseWclReportCode(input);
  if (!code) {
    return undefined;
  }
  const entry: StoredReport = { code, addedAt: Date.now() };
  const config = readConfig();
  config.reports = { ...(config.reports ?? {}), [night]: entry };
  writeConfig(config);
  return { ...entry, url: reportUrlForCode(code) };
}

/** Client credentials from the local store, with env vars as a fallback. */
export function getWclCredentials(): WclCredentials | undefined {
  const stored = readConfig().credentials;
  const clientId =
    stored?.clientId?.trim() || process.env.WCL_CLIENT_ID?.trim();
  const clientSecret =
    stored?.clientSecret?.trim() || process.env.WCL_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return undefined;
  }
  return { clientId, clientSecret };
}

export function setWclCredentials(
  clientId: string,
  clientSecret: string,
): boolean {
  const id = clientId.trim();
  const secret = clientSecret.trim();
  if (!id || !secret) {
    return false;
  }
  const config = readConfig();
  config.credentials = { clientId: id, clientSecret: secret };
  writeConfig(config);
  return true;
}
