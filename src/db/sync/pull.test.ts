import Dexie from 'dexie';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Attachment, Book, CatalogBook, Photo, Subject, UserBook } from '@/domain/types';
import { ApiError } from '@/lib/api';
import { deterministicId } from '@/lib/deterministicId';
import { SETTINGS_UPDATED_EVENT } from '@/lib/events';
import {
  EXAM_RESULT_NAMESPACE,
  LOCAL_SCOPE,
  TOPIC_PROGRESS_NAMESPACE,
} from '@/lib/namespaces';
import { KoclukDB } from '../db';
import { FULL_PATH, PULL_PATH, SYNCED_TABLES } from './constants';
import { getMeta, setMeta } from './meta';
import { fullSync, pullAll, pullOnce, type PullApiClient } from './pull';
import {
  installSyncHooks,
  isApplyingRemote,
  markDead,
  pendingChanges,
  setApplyingRemote,
  whenQueueIdle,
} from './queue';

const DB_NAME = 'kocluk-sync-pull-test';

let database: KoclukDB;

beforeEach(async () => {
  await Dexie.delete(DB_NAME);
  database = new KoclukDB(DB_NAME);
  await database.open();
  installSyncHooks(database, 'user-1');
});

afterEach(async () => {
  setApplyingRemote(false);
  await whenQueueIdle();
  database.close();
  await Dexie.delete(DB_NAME);
});

function now(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

interface RecordedPull {
  path: string;
}

/**
 * Minimal pull client: records the requested path and answers with the
 * callback. A thrown error simulates an HTTP failure.
 */
function recordingClient(
  respond: (path: string, call: number) => unknown,
): { client: PullApiClient; calls: RecordedPull[] } {
  const calls: RecordedPull[] = [];
  const client: PullApiClient = {
    async get<T>(path: string): Promise<T> {
      calls.push({ path });
      return respond(path, calls.length - 1) as T;
    },
  };
  return { client, calls };
}

function serverSubject(
  id: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    seedKey: `seed-${id}`,
    exam: 'TYT',
    name: 'Matematik',
    slug: 'matematik',
    icon: 'calculator',
    order: 1,
    updatedAt: now(),
    deletedAt: null,
    ...overrides,
  };
}

function localSubject(id: string, overrides: Partial<Subject> = {}): Subject {
  return {
    id,
    seedKey: `seed-${id}`,
    exam: 'TYT',
    name: 'Matematik',
    slug: 'matematik',
    icon: 'calculator',
    order: 1,
    updatedAt: now(),
    ...overrides,
  };
}

function localUserBook(id: string, overrides: Partial<UserBook> = {}): UserBook {
  return {
    id,
    bookId: `book-${id}`,
    status: 'active',
    createdAt: now(),
    updatedAt: now(),
    ...overrides,
  };
}

function fullTables(
  overrides: Record<string, unknown[]> = {},
): Record<string, unknown[]> {
  const tables: Record<string, unknown[]> = {};
  for (const table of SYNCED_TABLES) {
    tables[table] = [];
  }
  return { ...tables, ...overrides };
}

function fullResponse(
  overrides: Record<string, unknown[]> = {},
  cursor = 1,
): Record<string, unknown> {
  return { tables: fullTables(overrides), cursor, serverTime: now() };
}

test('pull bir satırı uygular, imleci günceller ve kuyruğa yazmaz', async () => {
  const { client, calls } = recordingClient(() => ({
    changes: [{ table: 'subjects', row: serverSubject('s1') }],
    nextCursor: 42,
    hasMore: false,
  }));

  const result = await pullOnce(database, client);

  expect(result).toEqual({ applied: 1, hasMore: false });
  expect(calls).toHaveLength(1);
  expect(calls[0].path).toBe(`${PULL_PATH}?since=0&limit=500`);
  expect(await database.subjects.get('s1')).toMatchObject({
    id: 's1',
    name: 'Matematik',
  });
  expect(await getMeta(database, 'lastChangeId')).toBe(42);
  expect(await database.syncQueue.count()).toBe(0);
  expect(isApplyingRemote()).toBe(false);
});

test('hasMore true iken imleçten devam edilir', async () => {
  const { client, calls } = recordingClient((_path, call) =>
    call === 0
      ? {
          changes: [{ table: 'subjects', row: serverSubject('s1') }],
          nextCursor: 5,
          hasMore: true,
        }
      : {
          changes: [{ table: 'subjects', row: serverSubject('s2') }],
          nextCursor: 9,
          hasMore: false,
        },
  );

  const applied = await pullAll(database, client);

  expect(applied).toBe(2);
  expect(calls.map((call) => call.path)).toEqual([
    `${PULL_PATH}?since=0&limit=500`,
    `${PULL_PATH}?since=5&limit=500`,
  ]);
  expect(await getMeta(database, 'lastChangeId')).toBe(9);
  expect(await database.subjects.get('s2')).toBeDefined();
});

test('bekleyen kuyruk satırı sunucu satırıyla ezilmez', async () => {
  await database.userBooks.add(localUserBook('ub-1', { note: 'yerel düzenleme' }));
  await whenQueueIdle();
  expect(await database.syncQueue.get('userBooks:ub-1')).toMatchObject({
    status: 'pending',
  });

  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'userBooks',
        row: {
          id: 'ub-1',
          bookId: 'book-ub-1',
          status: 'active',
          note: 'sunucu değeri',
          createdAt: now(),
          updatedAt: now(60_000),
          deletedAt: null,
        },
      },
    ],
    nextCursor: 7,
    hasMore: false,
  }));

  const result = await pullOnce(database, client);

  expect(result.applied).toBe(0);
  expect((await database.userBooks.get('ub-1'))?.note).toBe('yerel düzenleme');
  expect(await database.syncQueue.get('userBooks:ub-1')).toMatchObject({
    status: 'pending',
  });
  expect(await getMeta(database, 'lastChangeId')).toBe(7);
});

test('bekleyen silme, sunucu satırını geri getirmez', async () => {
  await database.subjects.add(localSubject('s1'));
  await whenQueueIdle();
  await database.subjects.delete('s1');
  await whenQueueIdle();
  expect(await database.syncQueue.get('subjects:s1')).toMatchObject({
    op: 'delete',
    status: 'pending',
  });

  const { client } = recordingClient(() => ({
    changes: [{ table: 'subjects', row: serverSubject('s1') }],
    nextCursor: 4,
    hasMore: false,
  }));

  const result = await pullOnce(database, client);

  expect(result.applied).toBe(0);
  expect(await database.subjects.get('s1')).toBeUndefined();
});

test('pull sürerken yapılan kullanıcı yazımı kuyruğa girer', async () => {
  const { client } = recordingClient(() => {
    // A user write from another transaction while the pull is in flight must
    // still be queued; remote suppression is transaction-scoped, not global.
    void database.topics.add({
      id: 't-during',
      subjectId: 's1',
      name: 'Kullanıcı konusu',
      order: 1,
      isCustom: true,
      createdAt: now(),
      updatedAt: now(),
    });

    return {
      changes: [{ table: 'subjects', row: serverSubject('s1') }],
      nextCursor: 3,
      hasMore: false,
    };
  });

  await pullOnce(database, client);
  await whenQueueIdle();

  expect(await database.syncQueue.get('topics:t-during')).toMatchObject({
    status: 'pending',
  });
  expect((await database.subjects.get('s1'))?.name).toBe('Matematik');
});

test('tombstone satırı silinmeden deletedAt ile saklanır', async () => {
  await database.subjects.add(localSubject('s1'));
  await whenQueueIdle();
  // Simulate an already pushed row: no pending entry blocks the pull.
  await database.syncQueue.clear();

  const deletedAt = now(60_000);
  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'subjects',
        row: serverSubject('s1', { deletedAt, name: 'Silinmiş ders' }),
      },
    ],
    nextCursor: 8,
    hasMore: false,
  }));

  const result = await pullOnce(database, client);

  expect(result.applied).toBe(1);
  const local = await database.subjects.get('s1');
  expect(local).toBeDefined();
  expect(local?.deletedAt).toBe(deletedAt);
  expect(local?.name).toBe('Silinmiş ders');
  expect(await database.subjects.count()).toBe(1);
});

test('sunucudan gelen null alanlar undefined olarak saklanır (yedek uyumu)', async () => {
  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'subjects',
        row: serverSubject('s1', { deletedAt: null }),
      },
      {
        table: 'catalogBooks',
        row: {
          id: 'cb-1',
          title: 'Özel Kitap',
          publisher: null,
          exam: null,
          subjectSlug: null,
          totalPages: 100,
          edition: null,
          createdAt: now(),
          updatedAt: now(),
          deletedAt: null,
        },
      },
    ],
    nextCursor: 11,
    hasMore: false,
  }));

  await pullOnce(database, client);

  const subject = await database.subjects.get('s1');
  const book = await database.catalogBooks.get('cb-1');
  expect(subject).toBeDefined();
  expect(book).toBeDefined();
  expect(subject?.deletedAt).toBeUndefined();
  expect(book?.publisher).toBeUndefined();
  expect(book?.deletedAt).toBeUndefined();
  // Backup schemas use `z.string().optional()`, which rejects an explicit null.
  expect(subject !== undefined && 'deletedAt' in subject).toBe(false);
  expect(book !== undefined && 'deletedAt' in book).toBe(false);
});

test('pull uygulanan settings satırı ayar güncelleme olayı yayınlar', async () => {
  const listener = vi.fn();
  window.addEventListener(SETTINGS_UPDATED_EVENT, listener);

  try {
    const { client } = recordingClient(() => ({
      changes: [
        {
          table: 'settings',
          row: {
            userId: 'user-1',
            profileName: 'Sunucu Profili',
            examName: 'Sunucu Sınavı',
            onboardingDone: true,
            hiddenSubjects: [],
            updatedAt: now(),
          },
        },
      ],
      nextCursor: 21,
      hasMore: false,
    }));

    const result = await pullOnce(database, client);

    expect(result.applied).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect((await database.settings.get('profileName'))?.value).toBe(
      'Sunucu Profili',
    );
  } finally {
    window.removeEventListener(SETTINGS_UPDATED_EVENT, listener);
  }
});

test('bekleyen settings satırı atlanınca ayar güncelleme olayı yayınlanmaz', async () => {
  await database.settings.put({ key: 'profileName', value: 'Yerel Profil' });
  await whenQueueIdle();
  expect(await database.syncQueue.get('settings:user-1')).toMatchObject({
    status: 'pending',
  });

  const listener = vi.fn();
  window.addEventListener(SETTINGS_UPDATED_EVENT, listener);

  try {
    const { client } = recordingClient(() => ({
      changes: [
        {
          table: 'settings',
          row: {
            userId: 'user-1',
            profileName: 'Sunucu Profili',
            onboardingDone: true,
            updatedAt: now(60_000),
          },
        },
      ],
      nextCursor: 22,
      hasMore: false,
    }));

    const result = await pullOnce(database, client);

    expect(result.applied).toBe(0);
    expect(listener).not.toHaveBeenCalled();
    expect((await database.settings.get('profileName'))?.value).toBe('Yerel Profil');
  } finally {
    window.removeEventListener(SETTINGS_UPDATED_EVENT, listener);
  }
});

test('bilinmeyen tablo ve kimliksiz satır atlanır, imleç ilerler', async () => {
  const { client } = recordingClient(() => ({
    changes: [
      { table: 'photos', row: { id: 'foto-1' } },
      { table: 'subjects', row: { name: 'Kimliksiz' } },
      { table: 'subjects', row: serverSubject('s1') },
    ],
    nextCursor: 12,
    hasMore: false,
  }));

  const result = await pullOnce(database, client);

  expect(result.applied).toBe(1);
  expect(await getMeta(database, 'lastChangeId')).toBe(12);
  expect(await database.subjects.count()).toBe(1);
});

test('yerel tombstone ile aynı doğal anahtarlı aktif sunucu satırı çakışmadan uygulanır', async () => {
  // The local row is a tombstone under a different id but the same seedKey.
  // Dexie's unique `&seedKey` index would otherwise abort the whole pull page.
  await database.subjects.add(
    localSubject('s-old', { deletedAt: now(), name: 'Silinmiş' }),
  );
  await whenQueueIdle();
  await database.syncQueue.clear();

  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'subjects',
        row: serverSubject('s-new', {
          seedKey: 'seed-s-old',
          name: 'Sunucudaki aktif ders',
        }),
      },
    ],
    nextCursor: 30,
    hasMore: false,
  }));

  const result = await pullOnce(database, client);

  expect(result.applied).toBe(1);
  expect(await database.subjects.get('s-old')).toBeUndefined();
  expect(await database.subjects.get('s-new')).toMatchObject({
    name: 'Sunucudaki aktif ders',
    seedKey: 'seed-s-old',
  });
  expect(await database.subjects.count()).toBe(1);
});

test('aktif yerel satırı aynı doğal anahtarlı sunucu tombstone u gizlemez', async () => {
  await database.subjects.add(localSubject('s-local', { seedKey: 'seed-shared' }));
  await whenQueueIdle();
  await database.syncQueue.clear();

  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'subjects',
        row: serverSubject('s-deleted', {
          seedKey: 'seed-shared',
          deletedAt: now(),
        }),
      },
    ],
    nextCursor: 31,
    hasMore: false,
  }));

  await pullOnce(database, client);

  expect(await database.subjects.get('s-local')).toMatchObject({
    name: 'Matematik',
  });
  expect((await database.subjects.get('s-local'))?.deletedAt).toBeUndefined();
});

test('ölü kayıt pull tarafından ezilmez', async () => {
  await database.userBooks.add(localUserBook('ub-dead', { note: 'gönderilemeyen' }));
  await whenQueueIdle();
  await markDead(database, 'userBooks:ub-dead', 'validation_failed');

  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'userBooks',
        row: {
          id: 'ub-dead',
          bookId: 'book-ub-dead',
          status: 'active',
          note: 'sunucu değeri',
          createdAt: now(),
          updatedAt: now(60_000),
          deletedAt: null,
        },
      },
    ],
    nextCursor: 32,
    hasMore: false,
  }));

  const result = await pullOnce(database, client);

  expect(result.applied).toBe(0);
  expect((await database.userBooks.get('ub-dead'))?.note).toBe('gönderilemeyen');
  expect(await database.syncQueue.get('userBooks:ub-dead')).toMatchObject({
    status: 'dead',
  });
});

test('çekilen özel kitap ownerId olmadan da yerel özel kitap sayılır', async () => {
  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'catalogBooks',
        row: {
          id: 'cb-custom',
          title: 'Özel Kitap',
          totalPages: 120,
          createdAt: now(),
          updatedAt: now(),
          deletedAt: null,
        },
      },
    ],
    nextCursor: 33,
    hasMore: false,
  }));

  await pullOnce(database, client);

  expect(await database.catalogBooks.get('cb-custom')).toMatchObject({
    ownerId: LOCAL_SCOPE,
    title: 'Özel Kitap',
  });
});

test('çekilen examResults net string olsa da sayı olarak saklanır', async () => {
  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'examResults',
        row: {
          id: 'er-string',
          examId: 'exam-1',
          subjectId: 'subject-1',
          correct: 20,
          wrong: 5,
          blank: 0,
          net: '18.75',
          updatedAt: now(),
          deletedAt: null,
        },
      },
    ],
    nextCursor: 34,
    hasMore: false,
  }));

  await pullOnce(database, client);

  const row = await database.examResults.get('er-string');
  expect(row?.net).toBe(18.75);
  expect(typeof row?.net).toBe('number');
});

test('410 cursor_expired tam çekmeye (fullSync) düşer', async () => {
  await setMeta(database, 'lastChangeId', 500);
  const serverRow = serverSubject('s1', { name: 'Tam çekme' });
  const { client, calls } = recordingClient((path) => {
    if (path.startsWith(PULL_PATH)) {
      throw new ApiError(410, 'cursor_expired', 'İmleç çok eski.');
    }
    return fullResponse({ subjects: [serverRow] }, 900);
  });

  await pullAll(database, client);

  expect(calls[0].path).toBe(`${PULL_PATH}?since=500&limit=500`);
  expect(calls[1].path).toBe(FULL_PATH);
  expect(await database.subjects.get('s1')).toMatchObject({ name: 'Tam çekme' });
  expect(await getMeta(database, 'lastChangeId')).toBe(900);
});

test('fullSync yalnızca senkron tabloları birleştirir, fotoğraf/ek/eski veriyi korur', async () => {
  const photo: Photo = {
    id: 'foto-1',
    examType: 'TYT',
    subjectId: 's1',
    note: '',
    blob: new Blob(['foto']),
    thumbBlob: new Blob(['kucuk']),
    width: 10,
    height: 10,
    mastered: false,
    practiceCount: 0,
    createdAt: now(),
  };
  const attachment: Attachment = {
    id: 'ek-1',
    topicId: 't1',
    name: 'ek.pdf',
    mime: 'application/pdf',
    size: 3,
    blob: new Blob(['ek']),
    createdAt: now(),
  };
  const legacyBook: Book = {
    id: 'legacy-1',
    name: 'Eski Kitap',
    createdAt: now(),
    updatedAt: now(),
  };
  const customBook: CatalogBook = {
    id: 'cb-1',
    title: 'Raf Kitabı',
    totalPages: 10,
    createdAt: now(),
    updatedAt: now(),
  };
  await database.photos.add(photo);
  await database.attachments.add(attachment);
  await database.books.add(legacyBook);
  await database.catalogBooks.add(customBook);
  await database.settings.put({ key: 'accent', value: '#ff0000' });
  await database.userBooks.add(localUserBook('ub-local', { note: 'bekleyen' }));
  await whenQueueIdle();
  // `accent` is device-level: its write queued a settings push that carries no
  // device field, so the queue is clear for the account settings row below.
  await database.syncQueue.delete('settings:user-1');

  const serverBook = {
    id: 'ub-remote',
    bookId: 'book-remote',
    status: 'active',
    createdAt: now(),
    updatedAt: now(),
    deletedAt: null,
  };
  const { client } = recordingClient(() =>
    fullResponse(
      {
        subjects: [serverSubject('s1')],
        topics: [],
        userBooks: [
          {
            id: 'ub-local',
            bookId: 'book-ub-local',
            status: 'active',
            note: 'sunucu',
            createdAt: now(),
            updatedAt: now(60_000),
            deletedAt: null,
          },
          serverBook,
        ],
        settings: [
          {
            userId: 'user-1',
            profileName: 'Sunucu Profili',
            examDate: '2027-06-01',
            examName: 'YKS 2027',
            onboardingDone: true,
            hiddenSubjects: [],
            geometryMode: 'separate',
            updatedAt: now(),
          },
        ],
      },
      99,
    ),
  );

  await fullSync(database, client);

  expect(await database.photos.count()).toBe(1);
  expect(await database.attachments.count()).toBe(1);
  expect(await database.books.count()).toBe(1);
  expect(await database.catalogBooks.count()).toBe(1);
  expect((await database.settings.get('accent'))?.value).toBe('#ff0000');
  expect((await database.settings.get('profileName'))?.value).toBe('Sunucu Profili');
  expect(await database.subjects.get('s1')).toBeDefined();
  expect(await database.userBooks.get('ub-remote')).toBeDefined();
  // A pending local row is never replaced by the snapshot.
  expect((await database.userBooks.get('ub-local'))?.note).toBe('bekleyen');
  expect(await getMeta(database, 'lastChangeId')).toBe(99);
  expect(await database.syncQueue.get('userBooks:ub-local')).toMatchObject({
    status: 'pending',
  });
});

test('pull aynı seedKey li kanonik ders, sonuçları ve referansları yeni id ye taşır', async () => {
  await database.subjects.add(localSubject('s-old', { seedKey: 'tyt-mat' }));
  await database.topics.add({
    id: 't-old',
    subjectId: 's-old',
    name: 'Türev',
    order: 1,
    isCustom: true,
    createdAt: now(),
    updatedAt: now(),
  });
  await database.examResults.add({
    id: 'er-old',
    examId: 'e1',
    subjectId: 's-old',
    correct: 10,
    wrong: 2,
    blank: 1,
    net: 9.5,
    updatedAt: now(),
  });
  await database.scheduleRows.add({
    id: 'row-1',
    weekId: 'w1',
    subjectId: 's-old',
    label: 'Matematik',
    order: 1,
    createdAt: now(),
    updatedAt: now(),
  });
  await database.settings.put({ key: 'hiddenSubjects', value: ['s-old'] });
  await whenQueueIdle();
  await database.syncQueue.clear();

  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'subjects',
        row: serverSubject('s-new', { seedKey: 'tyt-mat', name: 'Matematik (sunucu)' }),
      },
    ],
    nextCursor: 40,
    hasMore: false,
  }));

  const result = await pullOnce(database, client);
  await whenQueueIdle();

  const movedResultId = deterministicId(EXAM_RESULT_NAMESPACE, 'e1:s-new');
  expect(result.applied).toBe(1);
  expect(await database.subjects.get('s-old')).toBeUndefined();
  expect(await database.subjects.get('s-new')).toMatchObject({ name: 'Matematik (sunucu)' });
  expect(await database.topics.get('t-old')).toMatchObject({ subjectId: 's-new' });
  expect(await database.examResults.get('er-old')).toBeUndefined();
  expect(await database.examResults.get(movedResultId)).toMatchObject({
    examId: 'e1',
    subjectId: 's-new',
    net: 9.5,
  });
  expect(await database.scheduleRows.get('row-1')).toMatchObject({ subjectId: 's-new' });
  expect((await database.settings.get('hiddenSubjects'))?.value).toEqual(['s-new']);
  expect(
    (await database.examResults.toArray()).filter((row) => row.subjectId === 's-old'),
  ).toHaveLength(0);

  const queued = (await pendingChanges(database, 1000)).map((row) => row.id).sort();
  expect(queued).toEqual(
    [
      `examResults:${movedResultId}`,
      'examResults:er-old',
      'scheduleRows:row-1',
      'settings:user-1',
      'topics:t-old',
    ].sort(),
  );
  expect(queued).not.toContain('subjects:s-new');
});

test('pull aynı seedKey li kanonik konu, not ve konu referanslarını taşır', async () => {
  await database.subjects.add(localSubject('s1'));
  await database.topics.add({
    id: 't-old',
    seedKey: 'tyt-mat-turev',
    subjectId: 's1',
    name: 'Türev',
    order: 1,
    isCustom: true,
    createdAt: now(),
    updatedAt: now(),
  });
  await database.notes.add({
    topicId: 't-old',
    contentHtml: '<p>Not</p>',
    plainText: 'Not',
    updatedAt: now(),
  });
  const oldProgressId = deterministicId(TOPIC_PROGRESS_NAMESPACE, `${LOCAL_SCOPE}:t-old`);
  await database.topicProgress.add({
    id: oldProgressId,
    topicId: 't-old',
    done: true,
    doneAt: now(),
    updatedAt: now(),
  });
  await database.scheduleTasks.add({
    id: 'task-1',
    weekId: 'w1',
    rowId: 'row-1',
    dayIndex: 1,
    type: 'topic',
    topicId: 't-old',
    createdAt: now(),
    updatedAt: now(),
  });
  await database.activityLogs.add({
    id: 'log-1',
    type: 'topic_review',
    topicId: 't-old',
    source: 'manual',
    createdAt: now(),
  });
  await whenQueueIdle();
  await database.syncQueue.clear();

  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'topics',
        row: {
          id: 't-new',
          seedKey: 'tyt-mat-turev',
          subjectId: 's1',
          name: 'Türev (sunucu)',
          order: 1,
          isCustom: true,
          createdAt: now(),
          updatedAt: now(),
          deletedAt: null,
        },
      },
    ],
    nextCursor: 41,
    hasMore: false,
  }));

  await pullOnce(database, client);
  await whenQueueIdle();

  const newProgressId = deterministicId(TOPIC_PROGRESS_NAMESPACE, `${LOCAL_SCOPE}:t-new`);
  expect(await database.topics.get('t-old')).toBeUndefined();
  expect(await database.topics.get('t-new')).toMatchObject({ name: 'Türev (sunucu)' });
  expect(await database.notes.get('t-old')).toBeUndefined();
  expect(await database.notes.get('t-new')).toMatchObject({
    topicId: 't-new',
    plainText: 'Not',
  });
  expect(await database.topicProgress.get(oldProgressId)).toBeUndefined();
  expect(await database.topicProgress.get(newProgressId)).toMatchObject({
    topicId: 't-new',
    done: true,
  });
  expect(await database.scheduleTasks.get('task-1')).toMatchObject({ topicId: 't-new' });
  expect(await database.activityLogs.get('log-1')).toMatchObject({ topicId: 't-new' });
});

test('pull bekleyen yerel dersin referanslarını rekey etmeden korur', async () => {
  await database.subjects.add(localSubject('s-old', { seedKey: 'tyt-mat', name: 'Yerel' }));
  await database.examResults.add({
    id: 'er-old',
    examId: 'e1',
    subjectId: 's-old',
    correct: 10,
    wrong: 2,
    blank: 1,
    net: 9.5,
    updatedAt: now(),
  });
  await whenQueueIdle();

  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'subjects',
        row: serverSubject('s-new', { seedKey: 'tyt-mat', name: 'Sunucu' }),
      },
    ],
    nextCursor: 42,
    hasMore: false,
  }));

  const result = await pullOnce(database, client);

  expect(result.applied).toBe(0);
  expect(await database.subjects.get('s-old')).toMatchObject({ name: 'Yerel' });
  expect(await database.subjects.get('s-new')).toBeUndefined();
  expect(await database.examResults.get('er-old')).toMatchObject({ subjectId: 's-old' });
});

test('pull yerel tombstone dersin sonuçlarını kanonik derse taşır', async () => {
  await database.subjects.add(
    localSubject('s-old', { seedKey: 'tyt-mat', deletedAt: now() }),
  );
  await database.examResults.add({
    id: 'er-old',
    examId: 'e1',
    subjectId: 's-old',
    correct: 10,
    wrong: 2,
    blank: 1,
    net: 9.5,
    updatedAt: now(),
  });
  await whenQueueIdle();
  await database.syncQueue.clear();

  const { client } = recordingClient(() => ({
    changes: [
      {
        table: 'subjects',
        row: serverSubject('s-new', { seedKey: 'tyt-mat', name: 'Sunucu' }),
      },
    ],
    nextCursor: 43,
    hasMore: false,
  }));

  const result = await pullOnce(database, client);
  await whenQueueIdle();

  const movedResultId = deterministicId(EXAM_RESULT_NAMESPACE, 'e1:s-new');
  expect(result.applied).toBe(1);
  expect(await database.subjects.get('s-old')).toBeUndefined();
  expect(await database.examResults.get(movedResultId)).toMatchObject({
    subjectId: 's-new',
    net: 9.5,
  });
  expect(
    (await database.examResults.toArray()).filter((row) => row.subjectId === 's-old'),
  ).toHaveLength(0);
});

test('eksik tablo içeren tam çekme reddedilir, hiçbir satır yazılmaz', async () => {
  await setMeta(database, 'lastChangeId', 5);
  const { client } = recordingClient(() => ({
    tables: { subjects: [serverSubject('s1')] },
    cursor: 50,
    serverTime: now(),
  }));

  await expect(fullSync(database, client)).rejects.toMatchObject({
    code: 'invalid_response',
  });

  expect(await database.subjects.get('s1')).toBeUndefined();
  expect(await getMeta(database, 'lastChangeId')).toBe(5);
});
