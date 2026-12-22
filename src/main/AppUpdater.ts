import { BrowserWindow, app, dialog, ipcMain } from 'electron';
import { autoUpdater } from 'electron-updater';

const customConsoleLogger = {
  log: (...args: string[]) => console.log('[AutoUpdater]', ...args),
  // Debug logging is too verbose for production.
  // debug: (...args: string[]) => console.debug('[AutoUpdater]', ...args),
  info: (...args: string[]) => console.info('[AutoUpdater]', ...args),
  warn: (...args: string[]) => console.warn('[AutoUpdater]', ...args),
  error: (...args: string[]) => console.error('[AutoUpdater]', ...args),
};

export default class AppUpdater {
  constructor(window: BrowserWindow) {
    let confirmingUpdate = false;

    autoUpdater.logger = customConsoleLogger;

    // Don't auto-install on quit. This would force users to update which
    // isn't friendly.
    autoUpdater.autoInstallOnAppQuit = false;

    // If we find a new version on GitHub, inform the frontend.
    autoUpdater.on('update-downloaded', () => {
      window.webContents.send('updateAvailable');
    });

    // If the user accepted the update on the frontend, make them explicitly
    // confirm overwriting the locally modified fork before installing.
    ipcMain.on('doAppUpdate', async () => {
      if (confirmingUpdate) {
        return;
      }

      console.info(
        '[AutoUpdater] User triggered auto-update; opening fork warning gate',
      );
      confirmingUpdate = true;

      try {
        if (window.isDestroyed()) {
          console.info('[AutoUpdater] Window destroyed; not installing update');
          return;
        }

        const { response } = await dialog.showMessageBox(window, {
          type: 'warning',
          title: 'Replace your Warcraft Recorder fork?',
          message:
            'Install the upstream update and overwrite your modified fork?',
          detail:
            `This installed app is your locally built Warcraft Recorder fork (v${app.getVersion()}).\n\n` +
            'Installing the upstream update will overwrite the fork with the official release and remove your custom changes (including the deaths panel, WCL links and other local modifications).\n\n' +
            'This cannot be undone by the updater. Choose "Keep My Fork" unless you intentionally want to replace it.',
          buttons: ['Keep My Fork', 'Overwrite Fork & Install Update'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });

        if (response !== 1) {
          console.info('[AutoUpdater] Fork warning gate: update cancelled');
          return;
        }

        console.info(
          '[AutoUpdater] Fork warning gate: user confirmed overwrite',
        );
        autoUpdater.quitAndInstall();
      } catch (error) {
        console.error('[AutoUpdater] Fork warning gate failed', error);
      } finally {
        confirmingUpdate = false;
      }
    });

    this.periodicallyCheckUpdate();
  }

  private periodicallyCheckUpdate() {
    // Check GitHub to see if any new versions are available.
    autoUpdater.checkForUpdates();

    // Schedule the next check.
    setTimeout(
      () => {
        this.periodicallyCheckUpdate();
      },
      1000 * 60 * 60 * 24, // Check every 24 hours.
    );
  }
}
