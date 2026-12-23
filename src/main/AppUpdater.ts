import { BrowserWindow, ipcMain } from 'electron';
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
    let installingUpdate = false;

    autoUpdater.logger = customConsoleLogger;

    // Don't auto-install on quit. This would force users to update which
    // isn't friendly.
    autoUpdater.autoInstallOnAppQuit = false;

    // If we find a new version on GitHub, inform the frontend.
    autoUpdater.on('update-downloaded', () => {
      window.webContents.send('updateAvailable');
    });

    // If the user accepted the downloaded update on the frontend, quit and
    // install it. The NSIS updater installs in place and relaunches the app.
    ipcMain.on('doAppUpdate', () => {
      if (installingUpdate) {
        return;
      }

      installingUpdate = true;

      try {
        console.info('[AutoUpdater] User triggered auto-update; installing');
        autoUpdater.quitAndInstall();
      } catch (error) {
        installingUpdate = false;
        console.error('[AutoUpdater] Failed to install update', error);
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
