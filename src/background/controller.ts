import {
  WINDOW_NAMES,
  broadcast,
  obtainAndHide,
  obtainAndShow,
  onMessage,
  sendTo,
  type Message,
} from '@/shared/messaging';
import type {
  AuthCodePayload,
  AuthStatusPayload,
  InventoryPollStatus,
  LockItemPayload,
  LockResultPayload,
  ManifestStatusPayload,
  NewItemDrop,
  PingPayload,
  PongPayload,
} from '@/shared/types';
import { ItemType } from '@/shared/types';
import {
  cancelPendingLogin,
  getValidAccessToken,
  handleAuthCode,
  isLoggedIn,
  logout,
  startLogin,
} from '@/core/bungie/auth';
import { getMembershipsForCurrentUser, setLockState } from '@/core/bungie/api';
import { getManifest, onManifestProgress } from '@/core/bungie/manifest';
import { InventoryPoller } from '@/core/bungie/inventory';
import {
  loadBungieUser,
  loadPrimaryMembership,
  loadTokens,
  savePrimaryMembership,
  saveBungieUser,
  type DestinyMembership,
} from '@/core/storage/tokens';
import { logDrop, pruneToMaxSize } from '@/core/storage/drop-log';
import { BungieAuthError } from '@/core/bungie/types';

const DROP_LOG_PRUNE_INTERVAL_MS = 60 * 60 * 1000;

let poller: InventoryPoller | null = null;
let lastPollStatus: InventoryPollStatus = {
  lastPollAt: null,
  state: 'idle',
  lastError: null,
  itemsKnown: 0,
};
let lastManifestStatus: ManifestStatusPayload = {
  stage: 'idle',
  version: null,
  downloadedAt: null,
  pct: 0,
};

function broadcastAuthStatus(): void {
  const tokens = loadTokens();
  const bungieUser = loadBungieUser();
  const membership = loadPrimaryMembership();
  const payload: AuthStatusPayload = {
    loggedIn: !!tokens && tokens.refreshTokenExpiresAt > Date.now(),
    bungieName: bungieUser?.bungieGlobalDisplayName ?? bungieUser?.uniqueName ?? undefined,
    displayName: membership?.displayName,
    platformIconPath: membership?.iconPath ?? null,
    refreshExpiresAt: tokens?.refreshTokenExpiresAt,
  };
  broadcast({ type: 'auth-status-changed', payload });
}

function broadcastPollStatus(status: InventoryPollStatus): void {
  lastPollStatus = status;
  broadcast({ type: 'inventory-poll-status', payload: status });
}

function broadcastManifestStatus(payload: ManifestStatusPayload): void {
  lastManifestStatus = payload;
  broadcast({ type: 'manifest-status', payload });
}

function pickPrimaryMembership(memberships: Awaited<ReturnType<typeof getMembershipsForCurrentUser>>): DestinyMembership | null {
  const list = memberships.destinyMemberships ?? [];
  if (list.length === 0) return null;

  const chosen =
    list.find((m) => m.crossSaveOverride !== 0 && m.membershipType === m.crossSaveOverride) ??
    (memberships.primaryMembershipId
      ? list.find((m) => m.membershipId === memberships.primaryMembershipId)
      : undefined) ??
    list[0];

  return {
    membershipType: chosen.membershipType,
    membershipId: chosen.membershipId,
    displayName: chosen.displayName,
    iconPath: chosen.iconPath ?? null,
    crossSaveOverride: chosen.crossSaveOverride,
  };
}

async function stopPoller(): Promise<void> {
  if (poller) {
    poller.stop();
    poller = null;
  }
  lastPollStatus = {
    lastPollAt: lastPollStatus.lastPollAt,
    state: 'paused',
    lastError: null,
    itemsKnown: 0,
  };
  broadcastPollStatus(lastPollStatus);
}

async function handleNewDrops(drops: NewItemDrop[]): Promise<void> {
  for (const drop of drops) {
    try {
      await logDrop({
        instanceId: drop.instanceId,
        itemHash: drop.itemHash,
        name: drop.name,
        iconUrl: drop.iconUrl,
        itemType: drop.itemSubType,
        tierType: drop.tierType,
        damageType: drop.damageType,
        perks: drop.perks.map((p) => ({
          name: p.plugName,
          column: p.columnIndex,
          isActive: p.isActive,
        })),
        stats: drop.stats,
        characterId: drop.characterId,
        detectedAt: drop.detectedAt,
        grade: null,
        scoringReason: null,
        autoLocked: false,
      });
    } catch (err) {
      console.error('[background] failed to write drop-log entry', err);
    }
  }

  console.log(`[Cryptarch] Detected ${drops.length} new drop(s):`);
  for (const drop of drops) {
    console.log(`  - ${drop.name} (${drop.itemSubType}, ${drop.tierType})`);
    if (drop.perks.length > 0) {
      const active = drop.perks.filter((p) => p.isActive);
      console.log(`    perks: ${active.map((p) => p.plugName).join(' / ')}`);
    }
  }
}

async function ensureManifest(): Promise<void> {
  try {
    const m = await getManifest();
    broadcastManifestStatus({
      stage: 'done',
      version: m.version,
      downloadedAt: m.downloadedAt,
      pct: 100,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    broadcastManifestStatus({
      stage: 'error',
      version: null,
      downloadedAt: null,
      pct: 0,
      error: message,
    });
    throw err;
  }
}

async function startPollerForMembership(membership: DestinyMembership): Promise<void> {
  poller = new InventoryPoller(membership.membershipType, membership.membershipId);
  poller.onNewDrops((drops) => {
    handleNewDrops(drops).catch((err) => console.error('[background] handleNewDrops error', err));
  });
  poller.onStatus((s) => {
    broadcastPollStatus({
      lastPollAt: s.lastPollAt,
      state: s.state,
      lastError: s.lastError,
      itemsKnown: s.itemsKnown,
    });
  });
  poller.start();
}

async function completeLoginFlow(): Promise<void> {
  const memberships = await getMembershipsForCurrentUser();
  const primary = pickPrimaryMembership(memberships);
  if (!primary) {
    throw new BungieAuthError('No Destiny memberships found for this Bungie account');
  }
  savePrimaryMembership(primary);
  const bungieUser = memberships.bungieNetUser;
  saveBungieUser({
    bungieGlobalDisplayName: bungieUser?.bungieGlobalDisplayName ?? null,
    bungieGlobalDisplayNameCode: bungieUser?.bungieGlobalDisplayNameCode ?? null,
    uniqueName: bungieUser?.uniqueName ?? null,
  });
  broadcastAuthStatus();
  await ensureManifest();
  await startPollerForMembership(primary);
}

async function resumeSession(): Promise<void> {
  if (!isLoggedIn()) {
    broadcastAuthStatus();
    return;
  }
  const token = await getValidAccessToken();
  if (!token) {
    broadcastAuthStatus();
    return;
  }
  let membership = loadPrimaryMembership();
  if (!membership) {
    try {
      const memberships = await getMembershipsForCurrentUser();
      membership = pickPrimaryMembership(memberships);
      if (membership) savePrimaryMembership(membership);
    } catch (err) {
      console.error('[background] failed to load memberships on resume', err);
    }
  }
  broadcastAuthStatus();
  if (!membership) return;
  try {
    await ensureManifest();
    await startPollerForMembership(membership);
  } catch (err) {
    console.error('[background] failed to resume session', err);
  }
}

function registerMessageHandlers(): void {
  onMessage(async (msg: Message) => {
    switch (msg.type) {
      case 'ping': {
        const ping = msg.payload as PingPayload | undefined;
        const senderWindow = ping?.from;
        const pong: Message<PongPayload> = {
          type: 'pong',
          payload: {
            from: WINDOW_NAMES.background,
            receivedAt: Date.now(),
            echoSentAt: ping?.sentAt ?? 0,
          },
        };
        if (senderWindow === WINDOW_NAMES.settings || senderWindow === WINDOW_NAMES.overlay) {
          sendTo(senderWindow, pong);
        }
        return;
      }

      case 'show-overlay':
        try {
          await obtainAndShow(WINDOW_NAMES.overlay);
        } catch (err) {
          console.error('[background] show-overlay failed', err);
        }
        return;

      case 'hide-overlay':
        try {
          await obtainAndHide(WINDOW_NAMES.overlay);
        } catch (err) {
          console.error('[background] hide-overlay failed', err);
        }
        return;

      case 'auth-start': {
        try {
          startLogin();
        } catch (err) {
          console.error('[background] auth-start failed', err);
        }
        return;
      }

      case 'auth-code-received': {
        const { code, state } = (msg.payload as AuthCodePayload) ?? { code: '', state: '' };
        try {
          await handleAuthCode(code, state);
          await completeLoginFlow();
        } catch (err) {
          console.error('[background] auth-code-received failed', err);
          cancelPendingLogin();
          broadcastAuthStatus();
        }
        return;
      }

      case 'auth-logout': {
        try {
          await stopPoller();
          await logout();
          broadcastAuthStatus();
        } catch (err) {
          console.error('[background] logout failed', err);
        }
        return;
      }

      case 'force-rebaseline': {
        if (poller) poller.forceRebaseline();
        return;
      }

      case 'trigger-fake-drop': {
        const membership = loadPrimaryMembership();
        const fake: NewItemDrop = {
          instanceId: `fake-${Date.now()}`,
          itemHash: 0,
          name: 'Synthetic Test Drop',
          iconUrl: '',
          itemTypeEnum: ItemType.Weapon,
          itemSubType: 'Hand Cannon',
          tierType: 'Legendary',
          damageType: 'Kinetic',
          perks: [],
          stats: {},
          characterId: membership?.membershipId ?? 'test',
          location: 'inventory',
          detectedAt: Date.now(),
        };
        handleNewDrops([fake]).catch((err) =>
          console.error('[background] fake drop failed', err),
        );
        return;
      }

      case 'lock-item':
      case 'unlock-item': {
        const payload = msg.payload as LockItemPayload | undefined;
        if (!payload) return;
        const wantLocked = msg.type === 'lock-item';
        const result: LockResultPayload = {
          instanceId: payload.instanceId,
          locked: wantLocked,
          success: false,
        };
        try {
          const ok = await setLockState(
            payload.membershipType,
            payload.characterId,
            payload.instanceId,
            wantLocked,
          );
          result.success = ok;
        } catch (err) {
          result.error = err instanceof Error ? err.message : String(err);
        }
        broadcast({ type: 'lock-result', payload: result });
        return;
      }

      default:
        return;
    }
  });
}

function startPruneTimer(): void {
  setInterval(() => {
    pruneToMaxSize().catch((err) => console.error('[background] drop-log prune failed', err));
  }, DROP_LOG_PRUNE_INTERVAL_MS);
}

export function startController(): void {
  registerMessageHandlers();
  onManifestProgress((p) => {
    broadcastManifestStatus({
      stage: p.stage,
      version: p.version,
      downloadedAt: p.stage === 'done' ? Date.now() : lastManifestStatus.downloadedAt,
      pct: p.pct,
      error: p.error,
    });
  });
  startPruneTimer();
  resumeSession().catch((err) => console.error('[background] resumeSession failed', err));
}
