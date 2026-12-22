import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

jest.mock('electron', () => ({
  app: { getPath: jest.fn() },
}));

import { app } from 'electron';
import {
  clearDiscordWebhook,
  getDiscordWebhook,
  hasDiscordWebhook,
  setDiscordWebhook,
  validateDiscordWebhookUrl,
} from 'main/discord/webhookStore';

const mockGetPath = app.getPath as jest.Mock;

describe('Discord webhook store', () => {
  let userDataDir: string;

  beforeEach(() => {
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-discord-store-'));
    mockGetPath.mockReset();
    mockGetPath.mockReturnValue(userDataDir);
  });

  afterEach(() => {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  });

  test('validates and normalizes Discord webhook URLs', () => {
    expect(
      validateDiscordWebhookUrl(
        'https://discord.com/api/webhooks/123456789012345678/abcDEF-_123',
      ),
    ).toBe('https://discord.com/api/webhooks/123456789012345678/abcDEF-_123');
    expect(
      validateDiscordWebhookUrl(
        '  https://discordapp.com/api/webhooks/42/token_ABC/  ',
      ),
    ).toBe('https://discord.com/api/webhooks/42/token_ABC');
    expect(
      validateDiscordWebhookUrl(
        'https://www.discord.com/api/webhooks/42/token_ABC',
      ),
    ).toBe('https://discord.com/api/webhooks/42/token_ABC');

    expect(validateDiscordWebhookUrl('')).toBeUndefined();
    expect(validateDiscordWebhookUrl('not a url')).toBeUndefined();
    expect(
      validateDiscordWebhookUrl('http://discord.com/api/webhooks/42/token_ABC'),
    ).toBeUndefined();
    expect(
      validateDiscordWebhookUrl(
        'https://discord.com.evil.test/api/webhooks/42/token_ABC',
      ),
    ).toBeUndefined();
    expect(
      validateDiscordWebhookUrl('https://evil.test/api/webhooks/42/token_ABC'),
    ).toBeUndefined();
    expect(
      validateDiscordWebhookUrl(
        'https://discord.com/api/webhooks/abc/token_ABC',
      ),
    ).toBeUndefined();
    expect(
      validateDiscordWebhookUrl(
        'https://discord.com/api/webhooks/42/token_ABC?wait=true',
      ),
    ).toBeUndefined();
    expect(
      validateDiscordWebhookUrl(
        'https://user:pass@discord.com/api/webhooks/42/token_ABC',
      ),
    ).toBeUndefined();
    expect(
      validateDiscordWebhookUrl(
        'https://discord.com/api/v10/webhooks/42/token_ABC',
      ),
    ).toBeUndefined();
  });

  test('saves privately, replaces, and clears the webhook', () => {
    const first = 'https://discord.com/api/webhooks/111/first_Token';
    const second = 'https://discordapp.com/api/webhooks/222/second_Token';

    expect(hasDiscordWebhook()).toBe(false);
    expect(getDiscordWebhook()).toBeUndefined();

    expect(setDiscordWebhook(first)).toBe(true);
    expect(hasDiscordWebhook()).toBe(true);
    expect(getDiscordWebhook()).toBe(first);

    const file = path.join(userDataDir, 'deaths', 'discord.json');
    expect(fs.existsSync(file)).toBe(true);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({
      webhookUrl: first,
    });
    if (process.platform !== 'win32') {
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    }

    expect(setDiscordWebhook('https://example.com/not-discord')).toBe(false);
    expect(getDiscordWebhook()).toBe(first);

    expect(setDiscordWebhook(second)).toBe(true);
    expect(getDiscordWebhook()).toBe(
      'https://discord.com/api/webhooks/222/second_Token',
    );

    clearDiscordWebhook();
    expect(hasDiscordWebhook()).toBe(false);
    expect(getDiscordWebhook()).toBeUndefined();
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({});
  });

  test('ignores an unreadable or corrupt config', () => {
    const dir = path.join(userDataDir, 'deaths');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'discord.json'), '{not json');

    expect(getDiscordWebhook()).toBeUndefined();
    expect(hasDiscordWebhook()).toBe(false);
  });
});
