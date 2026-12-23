import { execFile } from 'child_process';
import { promises as fspromise } from 'fs';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export type CopyFileToClipboardResult =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Copy a local file to the OS clipboard as a file drop list, so it can be
 * pasted into applications like Discord, Slack or Explorer.
 */
export async function copyFileToClipboard(
  filePath: string,
): Promise<CopyFileToClipboardResult> {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    return { ok: false, error: 'No clip file selected.' };
  }

  try {
    const stat = await fspromise.stat(filePath);
    if (!stat.isFile()) {
      return { ok: false, error: 'The clip file could not be found.' };
    }
  } catch {
    return { ok: false, error: 'The clip file could not be found.' };
  }

  if (process.platform !== 'win32') {
    return {
      ok: false,
      error: 'Copying files to the clipboard is only supported on Windows.',
    };
  }

  try {
    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-STA',
        '-NonInteractive',
        '-Command',
        'Set-Clipboard -LiteralPath $env:WCR_CLIPBOARD_FILE',
      ],
      {
        env: { ...process.env, WCR_CLIPBOARD_FILE: filePath },
        windowsHide: true,
        timeout: 5000,
      },
    );
    return { ok: true };
  } catch (error) {
    console.error(
      '[FileClipboard] Failed to copy file to clipboard:',
      String(error),
    );
    return { ok: false, error: 'Could not copy the clip to the clipboard.' };
  }
}
