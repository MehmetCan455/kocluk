import type { Photo } from '@/domain/types';
import type { KoclukDB } from '../db';
import { toPhotoSearch } from '../photoSearch';
import { getMeta, setMeta } from './meta';
import type { PushApiClient } from './push';
import { markRemoteTransaction, syncUserId } from './queue';

type WirePhoto = Omit<Photo, 'blob' | 'thumbBlob'> & { blob: string; thumbBlob: string };
type Head = { id: string; revision: number; removed: number };
type Saved = { revision: number; stamp?: string };
type Download = { revision: number; photo: WirePhoto | null };

async function encode(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(binary);
}

function decode(data: string) {
  return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
    type: 'image/jpeg',
  });
}

export async function hasPhotoChanges(db: KoclukDB) {
  if ((await getMeta(db, 'photoSyncEnabled')) === false) return false;
  if (await db.syncMeta.where('key').startsWith('photoDelete:').count()) return true;
  const items = await db.photoSearch.toArray();
  const seen = await db.syncMeta.bulkGet(items.map((row) => 'photoSeen:' + row.id));
  return items.some(
    (row, i) => !seen[i] || (seen[i]?.value as Saved)?.stamp !== row.syncStamp,
  );
}

export async function syncPhotos(db: KoclukDB, api: PushApiClient, csrf: string) {
  const userId = syncUserId(db);
  const enabled = async () => (await getMeta(db, 'photoSyncEnabled')) !== false;
  if (!userId || !(await enabled())) return;
  const send = <T>(op: string, body: object = {}) =>
    api.post<T>('/api/sync/photos', { userId, op, ...body }, csrf);
  // Only explicit user deletions propagate. Clearing a device or restoring
  // a partial backup must never erase the account's other photos.
  const deletions = await db.syncMeta
    .where('key')
    .startsWith('photoDelete:')
    .primaryKeys();
  for (const key of deletions) {
    if (!(await enabled())) return;
    const id = key.slice('photoDelete:'.length);
    await send('delete', { id });
    await db.syncMeta.bulkDelete([key, 'photoSeen:' + id]);
  }
  const { rows } = await send<{ rows: Head[] }>('list');
  const remote = new Map(rows.map((row) => [row.id, row]));
  const local = new Map((await db.photoSearch.toArray()).map((row) => [row.id, row]));
  const seen = new Map(
    (await db.syncMeta.where('key').startsWith('photoSeen:').toArray()).map((row) => [
      row.key,
      row.value as Saved,
    ]),
  );
  let failure: unknown;
  for (const id of new Set([...remote.keys(), ...local.keys()])) {
    const head = remote.get(id);
    const item = local.get(id);
    const key = 'photoSeen:' + id;
    const previous = seen.get(key);
    const stamp = item?.syncStamp;
    if (head?.removed && !item) continue;
    if (
      item &&
      previous &&
      head &&
      previous.revision === head.revision &&
      stamp === previous.stamp
    )
      continue;
    if (!(await enabled())) return;
    try {
      let removed = !!head?.removed;
      // A concurrent edit already accepted by the server takes precedence.
      if (item && !removed && (!head || previous?.revision === head.revision)) {
        const photo = await db.photos.get(id);
        if (!photo) continue;
        const data = {
          ...photo,
          blob: await encode(photo.blob),
          thumbBlob: await encode(photo.thumbBlob),
        };
        if (!(await enabled())) return;
        const result = await send<{
          revision: number;
          removed?: boolean;
          conflict?: boolean;
        }>('put', { id, revision: head?.revision ?? 0, photo: data });
        if (!result.conflict && !result.removed) {
          await setMeta(db, key, { revision: result.revision, stamp });
          continue;
        }
        removed = !!result.removed;
      }
      const download = removed ? null : await send<Download>('get', { id });
      if (
        !removed &&
        (!download ||
          !Number.isInteger(download.revision) ||
          download.photo === undefined)
      ) {
        throw new Error('Fotoğraf yanıtı eksik.');
      }
      const raw = download?.photo;
      if (raw && raw.id !== id) throw new Error('Fotoğraf kimliği eşleşmedi.');
      const photo = raw
        ? { ...raw, blob: decode(raw.blob), thumbBlob: decode(raw.thumbBlob) }
        : null;
      await db.transaction('rw', db.photos, db.photoSearch, db.syncMeta, async (tx) => {
        markRemoteTransaction(tx);
        if (!(await enabled()) || (await getMeta(db, 'photoDelete:' + id))) return;
        const current = await db.photoSearch.get(id);
        if (!photo) {
          await db.photos.delete(id);
          await db.photoSearch.delete(id);
          await db.syncMeta.delete(key);
          return;
        }
        if (!!current !== !!item || current?.syncStamp !== stamp) return;
        const latest = (await getMeta(db, key)) as Saved | undefined;
        if ((latest?.revision ?? 0) > download!.revision) return;
        await db.photos.put(photo);
        await db.photoSearch.put(toPhotoSearch(photo));
        await setMeta(db, key, { revision: download!.revision });
      });
    } catch (error) {
      if (!(
        error instanceof Error &&
        'status' in error &&
        [413, 422].includes(Number(error.status))
      ))
        throw error;
      failure ??= error;
    }
  }
  if (failure) throw failure;
}
