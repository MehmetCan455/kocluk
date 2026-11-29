import type { KoclukDB } from '../db';
import { apiRowId, type SyncedTable } from './constants';
import { applyServerRow, applyCanonicalWithRekey, markRemoteTransaction } from './queue';
import { rekeyStores } from './rekeyReferences';

/**
 * Local natural-key conflict resolution (design §6.5).
 *
 * The server may already own a row with the same natural key under a different
 * id. Push returns that canonical row; `rekeyRow` replaces the local id and
 * repairs every reference in one Dexie transaction, so a half-rekeyed account
 * cannot exist. The server row itself is applied with hooks disabled; changed
 * references are queued explicitly because the server has not seen them yet.
 *
 * When the identity is unchanged this only applies the canonical row. Throws
 * (and lets push mark the row dead) if the canonical row has no id.
 */
export async function rekeyRow(
  db: KoclukDB,
  table: SyncedTable,
  oldId: string,
  canonicalRow: Record<string, unknown>,
): Promise<void> {
  const newId = apiRowId(table, canonicalRow);
  if (newId === null) {
    throw new Error('Kanonik satır kimliği bulunamadı');
  }

  if (table === 'settings' || newId === oldId) {
    await applyServerRow(db, table, canonicalRow);
    return;
  }

  await db.transaction('rw', rekeyStores(db), async (transaction) => {
    markRemoteTransaction(transaction);
    await applyCanonicalWithRekey(db, table, oldId, canonicalRow);
  });
}
