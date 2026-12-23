/**
 * Local secret storage for the Discord webhook URL, kept under the app's
 * userData directory and encrypted with Electron safeStorage (DPAPI on
 * Windows). The URL is never returned to the renderer.
 */

import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';

type DiscordConfig = {
  /** Base64 ciphertext from safeStorage.encryptString. */
  webhookEncrypted?: string;
  /** Legacy plaintext field read once for compatibility; never written. */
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

function decryptStored(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) {
    return undefined;
  }
  try {
    if (!safeStorage.isEncryptionAvailable()) {
      return undefined;
    }
    return safeStorage.decryptString(Buffer.from(value, 'base64'));
  } catch {
    return undefined;
  }
}

function encryptWebhook(url: string): string | undefined {
  try {
    if (!safeStorage.isEncryptionAvailable()) {
      return undefined;
    }
    return safeStorage.encryptString(url).toString('base64');
  } catch {
    return undefined;
  }
}

/** Returns the stored webhook URL for main-process use only. */
export function getDiscordWebhook(): string | undefined {
  const config = readConfig();
  const encrypted = decryptStored(config.webhookEncrypted);
  if (encrypted) {
    return validateDiscordWebhookUrl(encrypted);
  }
  // Legacy plaintext config from before safeStorage was enabled.
  return validateDiscordWebhookUrl(config.webhookUrl);
}

export function hasDiscordWebhook(): boolean {
  return getDiscordWebhook() !== undefined;
}

/**
 * Validate, encrypt and save a webhook URL. Returns false when the URL is
 * invalid or safeStorage is unavailable/fails.
 */
export function setDiscordWebhook(input: string): boolean {
  const url = validateDiscordWebhookUrl(input);
  if (!url) {
    return false;
  }
  const encrypted = encryptWebhook(url);
  if (!encrypted) {
    return false;
  }
  writeConfig({ webhookEncrypted: encrypted });
  return true;
}

/** Remove the stored webhook URL. */
export function clearDiscordWebhook(): void {
  writeConfig({});
}
