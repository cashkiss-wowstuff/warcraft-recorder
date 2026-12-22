/**
 * Local storage for the Warcraft Logs report URL and API client credentials,
 * kept under the app's userData directory (never in the WCR storage dir).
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
  /** Single report URL configured from the settings page. */
  report?: StoredReport;
  /** Legacy per-raid-night reports; read only as a fallback/migration. */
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

/** Report URL configured in settings, or the newest legacy per-night one. */
export function getWclReport(): WclReportEntry | undefined {
  const config = readConfig();
  let entry = config.report;
  if (!entry?.code && config.reports) {
    entry = Object.values(config.reports)
      .filter((candidate) => Boolean(candidate?.code))
      .sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0))[0];
  }
  if (!entry?.code) {
    return undefined;
  }
  return { ...entry, url: reportUrlForCode(entry.code) };
}

/** Save a pasted report URL or code as the single global report. */
export function setWclReport(input: string): WclReportEntry | undefined {
  const code = parseWclReportCode(input);
  if (!code) {
    return undefined;
  }
  const entry: StoredReport = { code, addedAt: Date.now() };
  const config = readConfig();
  config.report = entry;
  delete config.reports;
  writeConfig(config);
  return { ...entry, url: reportUrlForCode(code) };
}

/** Remove the configured report URL. */
export function clearWclReport(): void {
  const config = readConfig();
  delete config.report;
  delete config.reports;
  writeConfig(config);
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
