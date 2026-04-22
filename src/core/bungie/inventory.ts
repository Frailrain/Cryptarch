import { BUNGIE_ORIGIN, ProfileComponent } from './endpoints';
import { getProfile } from './api';
import { lookupItem } from './manifest';
import {
  ItemType,
  type NewItemDrop,
  type PerkRoll,
  type PollerState,
  type TierType,
} from '@/shared/types';
import type {
  DestinyInventoryItem,
  DestinyItemComponent,
  DestinyProfileResponse,
} from './types';

const BASE_POLL_MS = 20_000;
const BACKOFF_SEQUENCE_MS = [30_000, 60_000, 120_000, 300_000];
const INTERESTING_ITEM_TYPES = new Set<ItemType>([ItemType.Weapon, ItemType.Armor]);
const IGNORED_TIER_TYPES = new Set<TierType>(['Basic', 'Common']);

const DAMAGE_TYPE_NAMES: Record<number, string> = {
  0: 'None',
  1: 'Kinetic',
  2: 'Arc',
  3: 'Solar',
  4: 'Void',
  6: 'Stasis',
  7: 'Strand',
};

const TIER_TYPE_NAMES: Record<number, TierType> = {
  0: 'Unknown',
  1: 'Currency',
  2: 'Basic',
  3: 'Common',
  4: 'Rare',
  5: 'Legendary',
  6: 'Exotic',
};

interface BaselineLocation {
  containerType: 'inventory' | 'vault' | 'equipped';
  characterId: string;
}

interface BaselineMap {
  entries: Map<string, BaselineLocation>;
}

export interface PollerStatus {
  state: PollerState;
  lastPollAt: number | null;
  lastError: string | null;
  itemsKnown: number;
  consecutiveErrors: number;
}

export class InventoryPoller {
  private state: PollerState = 'idle';
  private baseline: BaselineMap = { entries: new Map() };
  private lastPollAt: number | null = null;
  private lastError: string | null = null;
  private consecutiveErrors = 0;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private newDropListeners = new Set<(drops: NewItemDrop[]) => void>();
  private statusListeners = new Set<(s: PollerStatus) => void>();

  constructor(
    private readonly membershipType: number,
    private readonly membershipId: string,
  ) {}

  start(): void {
    if (this.state === 'polling' || this.state === 'baselining') return;
    this.state = 'baselining';
    this.lastError = null;
    this.consecutiveErrors = 0;
    this.baseline = { entries: new Map() };
    this.emitStatus();
    this.scheduleNext(0);
  }

  stop(): void {
    this.state = 'paused';
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.emitStatus();
  }

  forceRebaseline(): void {
    if (this.state === 'paused' || this.state === 'idle') return;
    this.state = 'baselining';
    this.baseline = { entries: new Map() };
    this.emitStatus();
    this.scheduleNext(0);
  }

  onNewDrops(cb: (drops: NewItemDrop[]) => void): () => void {
    this.newDropListeners.add(cb);
    return () => {
      this.newDropListeners.delete(cb);
    };
  }

  onStatus(cb: (s: PollerStatus) => void): () => void {
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  getStatus(): PollerStatus {
    return {
      state: this.state,
      lastPollAt: this.lastPollAt,
      lastError: this.lastError,
      itemsKnown: this.baseline.entries.size,
      consecutiveErrors: this.consecutiveErrors,
    };
  }

  private emitStatus(): void {
    const status = this.getStatus();
    for (const l of this.statusListeners) {
      try {
        l(status);
      } catch (err) {
        console.error('[inventory] status listener threw', err);
      }
    }
  }

  private scheduleNext(delayMs: number): void {
    if (this.timerId) clearTimeout(this.timerId);
    this.timerId = setTimeout(() => {
      this.runCycle().catch((err) => {
        console.error('[inventory] cycle error', err);
      });
    }, delayMs);
  }

  private async runCycle(): Promise<void> {
    if (this.state === 'paused' || this.state === 'idle') return;

    try {
      const profile = await getProfile(this.membershipType, this.membershipId, [
        ProfileComponent.Profiles,
        ProfileComponent.ProfileInventories,
        ProfileComponent.Characters,
        ProfileComponent.CharacterInventories,
        ProfileComponent.CharacterEquipment,
        ProfileComponent.ItemInstances,
        ProfileComponent.ItemStats,
        ProfileComponent.ItemSockets,
      ]);

      const currentMap = buildItemLocationMap(profile);
      this.lastPollAt = Date.now();
      this.lastError = null;
      this.consecutiveErrors = 0;

      if (this.state === 'baselining') {
        this.baseline = { entries: currentMap };
        this.state = 'polling';
        console.log(`[inventory] baseline established, ${currentMap.size} items known`);
        this.emitStatus();
        this.scheduleNext(BASE_POLL_MS);
        return;
      }

      if (this.state === 'polling') {
        const newIds: string[] = [];
        for (const id of currentMap.keys()) {
          if (!this.baseline.entries.has(id)) newIds.push(id);
        }

        if (newIds.length > 0) {
          const drops = await buildDrops(newIds, currentMap, profile);
          const relevant = drops.filter(
            (d) => INTERESTING_ITEM_TYPES.has(d.itemTypeEnum) && !IGNORED_TIER_TYPES.has(d.tierType),
          );
          if (relevant.length > 0) {
            for (const l of this.newDropListeners) {
              try {
                l(relevant);
              } catch (err) {
                console.error('[inventory] new-drops listener threw', err);
              }
            }
          }
        }

        this.baseline = { entries: currentMap };
        this.emitStatus();
        this.scheduleNext(BASE_POLL_MS);
        return;
      }

      if (this.state === 'backing-off') {
        this.state = 'polling';
        this.emitStatus();
        this.scheduleNext(BASE_POLL_MS);
        return;
      }
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.consecutiveErrors += 1;
      const idx = Math.min(this.consecutiveErrors - 1, BACKOFF_SEQUENCE_MS.length - 1);
      this.state = 'backing-off';
      this.emitStatus();
      this.scheduleNext(BACKOFF_SEQUENCE_MS[idx]);
    }
  }
}

function buildItemLocationMap(profile: DestinyProfileResponse): Map<string, BaselineLocation> {
  const map = new Map<string, BaselineLocation>();

  const vaultItems = profile.profileInventory?.data?.items ?? [];
  for (const item of vaultItems) {
    if (item.itemInstanceId) {
      map.set(item.itemInstanceId, { containerType: 'vault', characterId: '' });
    }
  }

  const charInv = profile.characterInventories?.data ?? {};
  for (const [charId, bucket] of Object.entries(charInv)) {
    for (const item of bucket.items) {
      if (item.itemInstanceId) {
        map.set(item.itemInstanceId, { containerType: 'inventory', characterId: charId });
      }
    }
  }

  const charEquip = profile.characterEquipment?.data ?? {};
  for (const [charId, bucket] of Object.entries(charEquip)) {
    for (const item of bucket.items) {
      if (item.itemInstanceId) {
        map.set(item.itemInstanceId, { containerType: 'equipped', characterId: charId });
      }
    }
  }

  return map;
}

async function buildDrops(
  instanceIds: string[],
  locations: Map<string, BaselineLocation>,
  profile: DestinyProfileResponse,
): Promise<NewItemDrop[]> {
  const itemComponents = profile.itemComponents ?? {};
  const instancesData = itemComponents.instances?.data ?? {};
  const socketsData = itemComponents.sockets?.data ?? {};
  const statsData = itemComponents.stats?.data ?? {};

  const allRawItems = collectRawItems(profile);
  const byInstanceId = new Map<string, DestinyItemComponent>();
  for (const item of allRawItems) {
    if (item.itemInstanceId) byInstanceId.set(item.itemInstanceId, item);
  }

  const drops: NewItemDrop[] = [];
  for (const id of instanceIds) {
    const raw = byInstanceId.get(id);
    const location = locations.get(id);
    if (!raw || !location) continue;

    const def = await lookupItem(raw.itemHash);
    if (!def) continue;

    const instance = instancesData[id];
    const sockets = socketsData[id]?.sockets ?? [];
    const stats = statsData[id]?.stats ?? {};

    const perks: PerkRoll[] = [];
    for (let i = 0; i < sockets.length; i++) {
      const s = sockets[i];
      if (typeof s.plugHash !== 'number') continue;
      const plugDef = await lookupItem(s.plugHash);
      perks.push({
        columnIndex: i,
        plugHash: s.plugHash,
        plugName: plugDef?.displayProperties.name ?? `Plug ${s.plugHash}`,
        isActive: true,
      });
    }

    const statMap: Record<string, number> = {};
    for (const [statHash, entry] of Object.entries(stats)) {
      statMap[statHash] = entry.value;
    }

    const tier: TierType =
      (def.inventory && TIER_TYPE_NAMES[def.inventory.tierType]) ?? 'Unknown';

    const damageTypeHash = instance?.damageType;
    const damageType =
      typeof damageTypeHash === 'number' ? DAMAGE_TYPE_NAMES[damageTypeHash] ?? null : null;

    drops.push({
      instanceId: id,
      itemHash: raw.itemHash,
      name: def.displayProperties.name || `Item ${raw.itemHash}`,
      iconUrl: def.displayProperties.icon ? `${BUNGIE_ORIGIN}${def.displayProperties.icon}` : '',
      itemTypeEnum: def.itemType as ItemType,
      itemSubType: def.itemTypeDisplayName ?? String(def.itemSubType ?? ''),
      tierType: tier,
      damageType,
      perks,
      stats: statMap,
      characterId: location.characterId,
      location: location.containerType,
      detectedAt: Date.now(),
    });
  }

  return drops;
}

function collectRawItems(profile: DestinyProfileResponse): DestinyItemComponent[] {
  const items: DestinyItemComponent[] = [];
  const vaultItems = profile.profileInventory?.data?.items ?? [];
  items.push(...vaultItems);
  for (const bucket of Object.values(profile.characterInventories?.data ?? {})) {
    items.push(...bucket.items);
  }
  for (const bucket of Object.values(profile.characterEquipment?.data ?? {})) {
    items.push(...bucket.items);
  }
  return items;
}
