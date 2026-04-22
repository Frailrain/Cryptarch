import {
  STORES,
  idbCount,
  idbCursorByIndex,
  idbDeleteByPrimaryKeys,
  idbGet,
  idbGetAll,
  idbPut,
} from './indexeddb';

export interface DropLogEntry {
  instanceId: string;
  itemHash: number;
  name: string;
  iconUrl: string;
  itemType: string;
  tierType: string;
  damageType: string | null;
  perks: Array<{ name: string; column: number; isActive: boolean }>;
  stats: Record<string, number>;
  characterId: string;
  detectedAt: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D' | null;
  scoringReason: string | null;
  autoLocked: boolean;
}

const MAX_ENTRIES = 10_000;

export async function logDrop(entry: DropLogEntry): Promise<void> {
  await idbPut(STORES.dropLog, entry);
}

export interface DropLogQuery {
  limit?: number;
  since?: number;
  itemType?: string;
  tierType?: string;
  minGrade?: 'S' | 'A' | 'B';
}

const GRADE_RANK: Record<string, number> = { S: 5, A: 4, B: 3, C: 2, D: 1 };

export async function getDropLog(options: DropLogQuery = {}): Promise<DropLogEntry[]> {
  const results: DropLogEntry[] = [];
  const minGradeRank = options.minGrade ? GRADE_RANK[options.minGrade] : undefined;

  await idbCursorByIndex<DropLogEntry>(
    STORES.dropLog,
    'detectedAt',
    'prev',
    (entry) => {
      if (options.since !== undefined && entry.detectedAt < options.since) return 'stop';
      if (options.itemType !== undefined && entry.itemType !== options.itemType) return 'continue';
      if (options.tierType !== undefined && entry.tierType !== options.tierType) return 'continue';
      if (minGradeRank !== undefined) {
        const rank = entry.grade ? (GRADE_RANK[entry.grade] ?? 0) : 0;
        if (rank < minGradeRank) return 'continue';
      }
      results.push(entry);
      if (options.limit !== undefined && results.length >= options.limit) return 'stop';
      return 'continue';
    },
  );
  return results;
}

export async function updateDropGrade(
  instanceId: string,
  grade: DropLogEntry['grade'],
  reason: string,
  autoLocked: boolean,
): Promise<void> {
  const existing = await idbGet<DropLogEntry>(STORES.dropLog, instanceId);
  if (!existing) return;
  const updated: DropLogEntry = {
    ...existing,
    grade,
    scoringReason: reason,
    autoLocked,
  };
  await idbPut(STORES.dropLog, updated);
}

export async function pruneToMaxSize(maxEntries: number = MAX_ENTRIES): Promise<number> {
  const total = await idbCount(STORES.dropLog);
  if (total <= maxEntries) return 0;

  const toDelete = total - maxEntries;
  const victims: IDBValidKey[] = [];

  await idbCursorByIndex<DropLogEntry>(
    STORES.dropLog,
    'detectedAt',
    'next',
    (_entry, primaryKey) => {
      victims.push(primaryKey);
      if (victims.length >= toDelete) return 'stop';
      return 'continue';
    },
  );

  await idbDeleteByPrimaryKeys(STORES.dropLog, victims);
  return victims.length;
}

export async function getDropLogStats(): Promise<{ total: number; oldestAt: number | null }> {
  const total = await idbCount(STORES.dropLog);
  if (total === 0) return { total: 0, oldestAt: null };
  let oldestAt: number | null = null;
  await idbCursorByIndex<DropLogEntry>(STORES.dropLog, 'detectedAt', 'next', (entry) => {
    oldestAt = entry.detectedAt;
    return 'stop';
  });
  return { total, oldestAt };
}

export async function getAllDrops(): Promise<DropLogEntry[]> {
  return idbGetAll<DropLogEntry>(STORES.dropLog);
}
