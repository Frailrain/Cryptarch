export interface PingPayload {
  from: string;
  sentAt: number;
}

export interface PongPayload {
  from: string;
  receivedAt: number;
  echoSentAt: number;
}

export interface AuthStatusPayload {
  loggedIn: boolean;
  bungieName?: string;
  displayName?: string;
  platformIconPath?: string | null;
  refreshExpiresAt?: number;
}

export interface AuthCodePayload {
  code: string;
  state: string;
}

export type PollerState = 'idle' | 'baselining' | 'polling' | 'backing-off' | 'paused';

export interface InventoryPollStatus {
  lastPollAt: number | null;
  state: PollerState;
  lastError: string | null;
  itemsKnown: number;
}

export interface ManifestStatusPayload {
  stage: 'idle' | 'checking' | 'downloading' | 'parsing' | 'saving' | 'done' | 'error';
  version: string | null;
  downloadedAt: number | null;
  pct: number;
  error?: string;
}

export interface LockItemPayload {
  membershipType: number;
  characterId: string;
  instanceId: string;
}

export interface LockResultPayload {
  instanceId: string;
  locked: boolean;
  success: boolean;
  error?: string;
}

export enum ItemType {
  None = 0,
  Currency = 1,
  Armor = 2,
  Weapon = 3,
  Message = 7,
  Engram = 8,
  Consumable = 9,
  ExchangeMaterial = 10,
  MissionReward = 11,
  QuestStep = 12,
  QuestStepComplete = 13,
  Emblem = 14,
  Quest = 15,
  Subclass = 16,
  ClanBanner = 17,
  Aura = 18,
  Mod = 19,
  Dummy = 20,
  Ship = 21,
  Vehicle = 22,
  Emote = 23,
  Ghost = 24,
  Package = 25,
  Bounty = 26,
  Wrapper = 27,
  SeasonalArtifact = 28,
  Finisher = 29,
}

export type TierType = 'Basic' | 'Common' | 'Rare' | 'Legendary' | 'Exotic' | 'Currency' | 'Unknown';

export interface PerkRoll {
  columnIndex: number;
  plugHash: number;
  plugName: string;
  isActive: boolean;
}

export interface NewItemDrop {
  instanceId: string;
  itemHash: number;
  name: string;
  iconUrl: string;
  itemTypeEnum: ItemType;
  itemSubType: string;
  tierType: TierType;
  damageType: string | null;
  perks: PerkRoll[];
  stats: Record<string, number>;
  characterId: string;
  location: 'inventory' | 'vault' | 'equipped';
  detectedAt: number;
}
