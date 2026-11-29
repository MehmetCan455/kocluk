import type { KoclukDB } from '../db';
import { userIdFromDatabaseName } from './constants';

const syncUserIds = new WeakMap<KoclukDB, string>();

export function setSyncUserId(db: KoclukDB, userId: string): void {
  syncUserIds.set(db, userId);
}

/** Account id of an installed database, falling back to its name. */
export function syncUserId(db: KoclukDB): string | null {
  return syncUserIds.get(db) ?? userIdFromDatabaseName(db.name);
}
