import { getItem, setItem } from './storage';

export interface AutoLockEntry {
  instanceId: string;
  itemHash: number;
  name: string;
  iconUrl: string;
  characterId: string;
  membershipType: number;
  lockedAt: number;
  currentlyLocked: boolean;
  grade: 'S';
  reason: string;
}

const KEY = 'auto-lock-log';
const MAX_ENTRIES = 100;

function readAll(): AutoLockEntry[] {
  return getItem<AutoLockEntry[]>(KEY) ?? [];
}

function writeAll(entries: AutoLockEntry[]): void {
  setItem(KEY, entries);
}

export async function addAutoLockEntry(entry: AutoLockEntry): Promise<void> {
  const all = readAll();
  const existingIdx = all.findIndex((e) => e.instanceId === entry.instanceId);
  if (existingIdx >= 0) {
    all[existingIdx] = entry;
  } else {
    all.unshift(entry);
  }
  if (all.length > MAX_ENTRIES) all.length = MAX_ENTRIES;
  writeAll(all);
}

export async function getAutoLockLog(limit?: number): Promise<AutoLockEntry[]> {
  const all = readAll();
  return typeof limit === 'number' ? all.slice(0, limit) : all;
}

export async function setEntryLocked(instanceId: string, locked: boolean): Promise<void> {
  const all = readAll();
  const idx = all.findIndex((e) => e.instanceId === instanceId);
  if (idx === -1) return;
  all[idx] = { ...all[idx], currentlyLocked: locked };
  writeAll(all);
}

export async function pruneOldEntries(olderThanMs: number): Promise<number> {
  const cutoff = Date.now() - olderThanMs;
  const all = readAll();
  const kept = all.filter((e) => e.lockedAt >= cutoff);
  const pruned = all.length - kept.length;
  if (pruned > 0) writeAll(kept);
  return pruned;
}
