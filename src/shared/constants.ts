export const DESTINY2_GAME_ID = 21590;

export const WINDOW_NAMES = {
  background: 'background',
  overlay: 'overlay',
  settings: 'settings',
} as const;

export type WindowName = (typeof WINDOW_NAMES)[keyof typeof WINDOW_NAMES];

export const POLL_INTERVAL_MS = 2000;
