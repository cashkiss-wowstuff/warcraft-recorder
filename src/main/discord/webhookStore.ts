/**
 * Local secret storage for the Discord webhook URL, kept under the app's
 * userData directory (never in the WCR storage dir and never sent back to
 * the renderer once saved).
 */

import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

type DiscordConfig = {
  webhookUrl?: string;
};

const DISCORD_WEBHOOK_PATH = /^\/api\/webhooks\/(\d+)\/([A-Za-z0-9_-]+)\/?$/;

/**
 * Validate and normalize a pasted Discord webhook URL. Returns undefined for
 * anything that is not a standard https Discord webhook URL.
 */
export function validateDiscordWebhookUrl(
  raw: string | undefined,
): string | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }

  if (parsed.protocol !== 'https:') {
    return undefined;
  }
  if (parsed.username || parsed.password) {
    return undefined;
  }
  if (parsed.search || parsed.hash) {
    return undefined;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host !== 'discord.com' &&
    host !== 'www.discord.com' &&
    host !== 'discordapp.com' &&
    host !== 'www.discordapp.com'
  ) {
    return undefined;
  }

  const match = DISCORD_WEBHOOK_PATH.exec(parsed.pathname);
  if (!match) {
    return undefined;
  }

  return `https://discord.com/api/webhooks/${match[1]}/${match[2]}`;
}

function configFile(): string {
  return path.join(app.getPath('userData'), 'deaths', 'discord.json');
}

function readConfig(): DiscordConfig {
  try {
    const raw = fs.readFileSync(configFile(), 'utf8');
    const parsed = JSON.parse(raw) as DiscordConfig;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeConfig(config: DiscordConfig): void {
  const file = configFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(config, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

/** Returns the stored webhook URL for main-process use only. */
export function getDiscordWebhook(): string | undefined {
  const stored = readConfig().webhookUrl;
  if (typeof stored !== 'string') {
    return undefined;
  }
  return validateDiscordWebhookUrl(stored);
}

export function hasDiscordWebhook(): boolean {
  return getDiscordWebhook() !== undefined;
}

/** Validate and save a webhook URL. Returns false when invalid. */
export function setDiscordWebhook(input: string): boolean {
  const url = validateDiscordWebhookUrl(input);
  if (!url) {
    return false;
  }
  const config = readConfig();
  config.webhookUrl = url;
  writeConfig(config);
  return true;
}

/** Remove the stored webhook URL. */
export function clearDiscordWebhook(): void {
  const config = readConfig();
  delete config.webhookUrl;
  writeConfig(config);
}
