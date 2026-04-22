import {
  clearBungieUser,
  clearPrimaryMembership,
  clearTokens,
  type DestinyMembership,
  loadPrimaryMembership,
  loadTokens,
  saveTokens,
  type StoredTokens,
} from '@/core/storage/tokens';
import { OAUTH_AUTHORIZE_URL, OAUTH_TOKEN_URL } from './endpoints';
import { BungieAuthError, BungieNetworkError, type OAuthTokenResponse } from './types';

const CLIENT_ID: string = import.meta.env.VITE_BUNGIE_CLIENT_ID ?? '';
const CLIENT_SECRET: string = import.meta.env.VITE_BUNGIE_CLIENT_SECRET ?? '';
const API_KEY: string = import.meta.env.VITE_BUNGIE_API_KEY ?? '';

const ACCESS_REFRESH_BUFFER_MS = 60_000;
const STATE_EXPIRY_MS = 5 * 60 * 1000;

export interface AuthState {
  tokens: StoredTokens | null;
  primaryMembership: DestinyMembership | null;
}

let pendingState: { value: string; createdAt: number } | null = null;
let refreshInFlight: Promise<StoredTokens | null> | null = null;

type AuthListener = (state: AuthState) => void;
const listeners = new Set<AuthListener>();

function basicAuthHeader(): string {
  const creds = `${CLIENT_ID}:${CLIENT_SECRET}`;
  return `Basic ${btoa(creds)}`;
}

function randomState(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function emit(): void {
  const state = getAuthState();
  for (const l of listeners) {
    try {
      l(state);
    } catch (err) {
      console.error('[auth] listener threw', err);
    }
  }
}

export function getAuthState(): AuthState {
  return {
    tokens: loadTokens(),
    primaryMembership: loadPrimaryMembership(),
  };
}

export function onAuthStateChange(cb: AuthListener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function isLoggedIn(): boolean {
  const tokens = loadTokens();
  if (!tokens) return false;
  return tokens.refreshTokenExpiresAt > Date.now();
}

export function startLogin(): void {
  const state = randomState();
  pendingState = { value: state, createdAt: Date.now() };
  const url = `${OAUTH_AUTHORIZE_URL}?client_id=${encodeURIComponent(CLIENT_ID)}&response_type=code&state=${encodeURIComponent(state)}`;
  overwolf.utils.openUrlInDefaultBrowser(url);
}

export function cancelPendingLogin(): void {
  pendingState = null;
}

function tokensFromResponse(resp: OAuthTokenResponse): StoredTokens {
  const now = Date.now();
  return {
    accessToken: resp.access_token,
    refreshToken: resp.refresh_token,
    accessTokenExpiresAt: now + resp.expires_in * 1000,
    refreshTokenExpiresAt: now + resp.refresh_expires_in * 1000,
    bungieMembershipId: resp.membership_id,
  };
}

async function requestToken(formBody: string): Promise<OAuthTokenResponse> {
  let response: Response;
  try {
    response = await fetch(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-API-Key': API_KEY,
        Authorization: basicAuthHeader(),
      },
      body: formBody,
    });
  } catch (err) {
    throw new BungieNetworkError('Network error during token exchange', err);
  }

  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (!response.ok) {
    const desc = (json['error_description'] as string | undefined) ?? (json['error'] as string | undefined) ?? 'unknown';
    throw new BungieAuthError(`Token endpoint HTTP ${response.status}: ${desc}`);
  }

  if (typeof (json as OAuthTokenResponse).access_token !== 'string') {
    throw new BungieAuthError('Malformed token response');
  }

  return json as unknown as OAuthTokenResponse;
}

export async function handleAuthCode(code: string, state: string): Promise<StoredTokens> {
  if (!pendingState) {
    throw new BungieAuthError('No pending login state');
  }
  if (Date.now() - pendingState.createdAt > STATE_EXPIRY_MS) {
    pendingState = null;
    throw new BungieAuthError('Login timed out; please try again');
  }
  if (state !== pendingState.value) {
    pendingState = null;
    throw new BungieAuthError('OAuth state mismatch');
  }
  pendingState = null;

  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
  }).toString();

  const tokenResp = await requestToken(form);
  const tokens = tokensFromResponse(tokenResp);
  saveTokens(tokens);
  emit();
  return tokens;
}

export async function refreshTokens(): Promise<StoredTokens | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const current = loadTokens();
    if (!current) return null;
    if (current.refreshTokenExpiresAt <= Date.now()) {
      await logout();
      return null;
    }
    const form = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: current.refreshToken,
    }).toString();

    try {
      const resp = await requestToken(form);
      const tokens = tokensFromResponse(resp);
      saveTokens(tokens);
      emit();
      return tokens;
    } catch (err) {
      if (err instanceof BungieAuthError) {
        await logout();
        return null;
      }
      throw err;
    }
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

export async function getValidAccessToken(): Promise<string | null> {
  const current = loadTokens();
  if (!current) return null;
  if (current.accessTokenExpiresAt - Date.now() > ACCESS_REFRESH_BUFFER_MS) {
    return current.accessToken;
  }
  const refreshed = await refreshTokens();
  return refreshed?.accessToken ?? null;
}

export async function logout(): Promise<void> {
  clearTokens();
  clearPrimaryMembership();
  clearBungieUser();
  pendingState = null;
  emit();
}
