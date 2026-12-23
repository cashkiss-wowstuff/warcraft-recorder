export const OPEN_DEATH_PANEL_EVENT = 'wcr-open-death-panel';

export type DeathPanelJumpDetail = {
  videoName: string;
  guid: string;
  timestamp: number;
};

/** Ask the app shell to open a pull and jump to one death row. */
export function requestDeathPanelJump(detail: DeathPanelJumpDetail): void {
  window.dispatchEvent(
    new CustomEvent<DeathPanelJumpDetail>(OPEN_DEATH_PANEL_EVENT, { detail }),
  );
}
