import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

jest.mock('electron', () => ({
  app: { getPath: jest.fn() },
  safeStorage: {
    isEncryptionAvailable: jest.fn(),
    encryptString: jest.fn(),
    decryptString: jest.fn(),
  },
}));

import { app, safeStorage } from 'electron';
import {
  clearDiscordWebhook,
  getDiscordWebhook,
  hasDiscordWebhook,
  setDiscordWebhook,
  validateDiscordWebhookUrl,
} from 'main/discord/webhookStore';

const mockGetPath = jest.mocked(app.getPath);
const mockEncryptionAvailable = jest.mocked(safeStorage.isEncryptionAvailable);
const mockEncrypt = jest.mocked(safeStorage.encryptString);
const mockDecrypt = jest.mocked(safeStorage.decryptString);

describe('Discord webhook store', () => {
  let userDataDir: string;

  beforeEach(() => {
    jest.resetAllMocks();
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-discord-store-'));
    mockGetPath.mockReturnValue(userDataDir);
    mockEncryptionAvailable.mockReturnValue(true);
    mockEncrypt.mockImplementation((value) =>
      Buffer.from(`enc:${value}`, 'utf8'),
    );
    mockDecrypt.mockImplementation((value) =>
      value.toString('utf8').replace(/^enc:/, ''),
    );
  });

  afterEach(() => {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  });

  test.each([
    [
      'https://discord.com/api/webhooks/123456789012345678/abcDEF-_123',
      'https://discord.com/api/webhooks/123456789012345678/abcDEF-_123',
    ],
    [
      '  https://discordapp.com/api/webhooks/42/token_ABC/  ',
      'https://discord.com/api/webhooks/42/token_ABC',
    ],
    [
      'https://www.discord.com/api/webhooks/42/token_ABC',
      'https://discord.com/api/webhooks/42/token_ABC',
    ],
  ])('normalizes %j', (raw, expected) => {
    expect(validateDiscordWebhookUrl(raw)).toBe(expected);
  });

  test.each([
    '',
    'not a url',
    'http://discord.com/api/webhooks/42/token_ABC',
    'https://discord.com.evil.test/api/webhooks/42/token_ABC',
    'https://evil.test/api/webhooks/42/token_ABC',
    'https://discord.com/api/webhooks/abc/token_ABC',
    'https://discord.com/api/webhooks/42/token_ABC?wait=true',
    'https://user:pass@discord.com/api/webhooks/42/token_ABC',
    'https://discord.com/api/v10/webhooks/42/token_ABC',
  ])('rejects %j', (raw) => {
    expect(validateDiscordWebhookUrl(raw)).toBeUndefined();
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
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(stored).toEqual({ webhookEncrypted: expect.any(String) });
    expect(stored.webhookUrl).toBeUndefined();
    expect(fs.readFileSync(file, 'utf8')).not.toContain(first);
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

  test('refuses to save when Windows credential encryption is unavailable', () => {
    mockEncryptionAvailable.mockReturnValue(false);
    expect(
      setDiscordWebhook('https://discord.com/api/webhooks/111/token_ABC'),
    ).toBe(false);
    expect(getDiscordWebhook()).toBeUndefined();
  });

  test('reads a legacy plaintext webhook and replaces it with ciphertext', () => {
    const dir = path.join(userDataDir, 'deaths');
    fs.mkdirSync(dir, { recursive: true });
    const legacy = 'https://discord.com/api/webhooks/111/legacy_Token';
    fs.writeFileSync(
      path.join(dir, 'discord.json'),
      JSON.stringify({ webhookUrl: legacy }),
    );
    expect(getDiscordWebhook()).toBe(legacy);

    const replacement = 'https://discord.com/api/webhooks/222/new_Token';
    expect(setDiscordWebhook(replacement)).toBe(true);
    const stored = JSON.parse(
      fs.readFileSync(path.join(dir, 'discord.json'), 'utf8'),
    );
    expect(stored).toEqual({ webhookEncrypted: expect.any(String) });
    expect(getDiscordWebhook()).toBe(replacement);
  });

  test('ignores an unreadable or corrupt config', () => {
    const dir = path.join(userDataDir, 'deaths');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'discord.json'), '{not json');

    expect(getDiscordWebhook()).toBeUndefined();
    expect(hasDiscordWebhook()).toBe(false);
  });
});
