import { afterEach, expect, test } from 'vitest';
import { Blob } from 'node:buffer';
import { KoclukDB, setActiveDb } from '../db';
import { deletePhotos, updatePhoto } from '../repositories';
import { toPhotoSearch } from '../photoSearch';
import { installSyncHooks } from './queue';
import { setMeta } from './meta';
import { syncPhotos } from './photos';
import type { Photo } from '@/domain/types';

const devices: KoclukDB[] = [];
async function device() {
  const db = new KoclukDB('photo-device-' + devices.length);
  devices.push(db);
  await db.open();
  installSyncHooks(db, 'me');
  return db;
}
afterEach(async () => {
  setActiveDb(null);
  await Promise.all(devices.splice(0).map((db) => db.delete()));
});

test('iki cihazda eski fotoğraf, çevrimdışı düzenleme, tekrar eşitleme ve silme', async () => {
  const a = await device(),
    b = await device();
  const photo: Photo = {
    id: 'one',
    subjectId: 'math',
    examType: 'TYT',
    examId: 'exam',
    note: 'Soru 2',
    correctOption: 'B',
    mastered: false,
    practiceCount: 0,
    createdAt: new Date().toISOString(),
    width: 4,
    height: 2,
    blob: new Blob(['image']) as unknown as Photo['blob'],
    thumbBlob: new Blob(['thumb']) as unknown as Photo['thumbBlob'],
  };
  await a.photos.put(photo);
  await a.photoSearch.put(toPhotoSearch(photo));
  let revision = 0,
    removed = false,
    wire: unknown;
  const calls: string[] = [];
  const api = {
    async post<T>(path: string, data: unknown, csrf?: string) {
      const input = data as {
        userId: string;
        op: string;
        photo: unknown;
        revision: number;
      };
      expect([path, input.userId, csrf]).toEqual(['/api/sync/photos', 'me', 'token']);
      calls.push(input.op);
      if (input.op === 'list')
        return {
          rows: revision ? [{ id: 'one', revision, removed: +removed }] : [],
        } as T;
      if (input.op === 'get') return { revision, photo: wire } as T;
      if (input.op === 'delete') {
        removed = true;
        wire = null;
      } else {
        expect(input.revision).toBe(revision);
        wire = input.photo;
      }
      return { revision: ++revision, removed } as T;
    },
  };
  const sync = (db: KoclukDB) => syncPhotos(db, api, 'token');
  await setMeta(a, 'photoSyncEnabled', false);
  await sync(a);
  expect(calls).toEqual([]);
  await a.syncMeta.delete('photoSyncEnabled');
  await sync(a);
  expect(wire).toMatchObject({ blob: btoa('image'), thumbBlob: btoa('thumb') });
  await sync(b);
  expect(await b.photoSearch.get('one')).toMatchObject({
    examId: 'exam',
    correctOption: 'B',
  });
  expect((await b.photos.get('one'))?.blob.size).toBe(5);
  await sync(b);
  expect(calls).toEqual(['list', 'put', 'list', 'get', 'list']);
  setActiveDb(b);
  await updatePhoto('one', { note: 'yeni', mastered: true });
  await sync(b);
  await sync(a);
  expect(await a.photos.get('one')).toMatchObject({ note: 'yeni', mastered: true });
  await deletePhotos(['one']);
  await sync(b);
  setActiveDb(a);
  await updatePhoto('one', { note: 'çevrimdışı' });
  await sync(a);
  expect(await a.photos.count()).toBe(0);
  expect(await a.photoSearch.count()).toBe(0);
  expect(revision).toBe(3);
});
