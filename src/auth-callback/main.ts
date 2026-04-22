const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const state = params.get('state');
const error = params.get('error');

const statusEl = document.getElementById('status');

function setStatus(text: string) {
  if (statusEl) statusEl.textContent = text;
}

function closeSelf(delayMs: number) {
  setTimeout(() => {
    overwolf.windows.getCurrentWindow((result: any) => {
      if (result.success && result.window) {
        overwolf.windows.close(result.window.id, () => {});
      }
    });
  }, delayMs);
}

if (error) {
  setStatus(`Authentication failed: ${error}. You can close this window.`);
  closeSelf(3000);
} else if (!code || !state) {
  setStatus('Missing authentication code. You can close this window.');
  closeSelf(3000);
} else {
  overwolf.windows.sendMessage(
    'background',
    'auth-code-received',
    { type: 'auth-code-received', payload: { code, state } },
    () => {},
  );
  setStatus('Success! Closing…');
  closeSelf(1500);
}
