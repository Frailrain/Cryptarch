import { WINDOW_NAMES, type WindowName } from './constants';

export type MessageType =
  // scaffold smoke test
  | 'ping'
  | 'pong'
  | 'show-overlay'
  | 'hide-overlay'
  // auth
  | 'auth-start'
  | 'auth-code-received'
  | 'auth-status-changed'
  | 'auth-logout'
  // inventory / actions
  | 'inventory-poll-status'
  | 'force-rebaseline'
  | 'trigger-fake-drop'
  | 'lock-item'
  | 'unlock-item'
  | 'lock-result'
  // manifest
  | 'manifest-status';

export interface Message<T = unknown> {
  type: MessageType;
  payload?: T;
}

export function sendTo(windowName: WindowName, message: Message): void {
  overwolf.windows.sendMessage(windowName, message.type, message, () => {});
}

export function broadcast(message: Message): void {
  const targets: WindowName[] = [WINDOW_NAMES.overlay, WINDOW_NAMES.settings];
  for (const name of targets) {
    try {
      sendTo(name, message);
    } catch {
      /* ignore unavailable windows */
    }
  }
}

export function onMessage(handler: (msg: Message, senderId?: string) => void): void {
  overwolf.windows.onMessageReceived.addListener((event: { id: string; content: Message }) => {
    handler(event.content as Message, event.id);
  });
}

export async function obtainAndShow(windowName: WindowName): Promise<void> {
  return new Promise((resolve, reject) => {
    overwolf.windows.obtainDeclaredWindow(windowName, (result: any) => {
      if (!result.success || !result.window) {
        reject(new Error(`Failed to obtain window ${windowName}: ${result.error ?? 'unknown'}`));
        return;
      }
      overwolf.windows.restore(result.window.id, () => resolve());
    });
  });
}

export async function obtainAndHide(windowName: WindowName): Promise<void> {
  return new Promise((resolve, reject) => {
    overwolf.windows.obtainDeclaredWindow(windowName, (result: any) => {
      if (!result.success || !result.window) {
        reject(new Error(`Failed to obtain window ${windowName}: ${result.error ?? 'unknown'}`));
        return;
      }
      overwolf.windows.hide(result.window.id, () => resolve());
    });
  });
}

export { WINDOW_NAMES };
