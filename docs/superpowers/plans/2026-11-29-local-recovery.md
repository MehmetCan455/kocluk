# Yerel Veri Kurtarma Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pull sırasında ders/konu doğal anahtarı çakıştığında referansları kanonik id’ye taşımak ve Ayarlar’a yalnızca bu cihazın `kocluk-u-<userId>` verisini silip sunucudan yeniden senkronlayan “Yerel veriyi temizle” paneli eklemek.

**Architecture:** (A) `rekey.ts` içindeki referans onarımı `rekeyReferences.ts`’e, monoton saat `clock.ts`’e taşınır; kanonik satırı uygulayan ortak yardımcı `queue.ts`’te yaşar ve hem push (`rekeyRow`) hem pull (`applyServerRow`) tarafından aynı transaction içinde kullanılır. (B) Ayarlar’a yedek uyarısı + onay kutusu olan bir `LocalDataResetPanel` eklenir; silme yalnızca doğrulanmış `kocluk-u-<userId>` adına yapılır, başarıda sayfa yenilenir.

**Tech Stack:** React 19, TypeScript, Dexie 4/IndexedDB, Tailwind CSS 4, Vitest + React Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-local-recovery-design.md`

## Global Constraints

- Node.js `>=22.22.2`; yeni bağımlılık yok.
- Sunucu/API/migration değişmez; Dexie şema sürümü artmaz.
- Tüm arayüz Türkçe; mevcut `Button`, `Modal`, `Card`, `cn`, `lucide-react` desenleri.
- Yalnızca `kocluk-u-<userId>` silinebilir; `kocluk` legacy DB ve test DB’leri korunur (`canDeleteUserDbCopy`).
- Mevcut canlı veri ve kullanıcı verileri bozulmaz; reset yalnızca o cihazın kullanıcı DB’sini siler.
- `dist/` bu planın hiçbir task’ında commit edilmez; doğrulama build’i sonrası `dist/` geri alınır.
- Çalışma dalı `fix/local-recovery`; kullanıcı onayı olmadan `main`’e merge/push/deploy yok.
- Tüm alt ajanlar `opencode-go/deepseek-v4.1-flash#max` modelini kullanır.
- PHPUnit gerekmez; API değişmiyor.

## Review Focus

1. **Yerel tombstone dersin sonuçları:** Aynı `seedKey` ile aktif kanonik ders gelirken yerelde tombstone ders varsa, o derse bağlı `examResults` yeni id’ye taşınmalı; orphan sonuç kalmamalı. Test: Task 1, test 4.
2. **Korumalı yerel satır:** Yerel ders/konu için pending veya dead kuyruk kaydı varsa pull onu ezmemeli ve referansları taşımamalı. Test: Task 1, test 3.
3. **Yanlış hesap veritabanı:** Aktif DB adı `kocluk-u-<userId>` değilse (bayat sekme/hesap değişimi) silme ve reload olmamalı; hata görünmeli. Test: Task 2, test 3.
4. **Diğer sekme silmeyi bloke eder:** IndexedDB silme zaman aşımına düşerse veri korunmalı, reload olmamalı ve “Diğer sekmeleri kapatıp tekrar dene.” mesajı görünmeli. Test: Task 2, test 4.
5. **Yedek indirme hatası:** Yedek üretilemezse hata görünmeli, modal kapanmamalı ve Temizle onayı hâlâ kullanıcı kontrolünde olmalı. Test: Task 2, test 6.

## File Structure

```text
src/db/sync/clock.ts                monoton ISO zaman damgası (queue'dan taşınır)
src/db/sync/syncUser.ts             kurulu DB'nin hesap id'si (queue'dan taşınır)
src/db/sync/rekeyReferences.ts      ders/konu referans onarımı (rekey.ts'ten taşınır)
src/db/sync/rekey.ts                ince rekeyRow; ortak yardımcıyı transaction içinde çağırır
src/db/sync/queue.ts                applyCanonicalWithRekey + pull çakışma dalı
src/db/sync/pull.test.ts            pull-side rekey testleri
src/features/settings/LocalDataResetPanel.tsx   yeni panel + modal
src/features/settings/localDataReset.test.tsx   panel davranış testleri
src/features/settings/SettingsPage.tsx          paneli yerleştir
src/features/settings/settings.test.tsx         görünürlük testi
tests/e2e/local-data-reset.spec.ts  modal/guard E2E
PROGRESS.md                         durum + oturum kaydı
docs/superpowers/specs/2026-11-29-local-recovery-design.md  durum: onaylandı
```

---

### Task 1: Pull-side ders/konu rekey

**Files:**
- Create: `src/db/sync/clock.ts`
- Create: `src/db/sync/syncUser.ts`
- Create: `src/db/sync/rekeyReferences.ts`
- Modify: `src/db/sync/rekey.ts`
- Modify: `src/db/sync/queue.ts`
- Test: `src/db/sync/pull.test.ts`

**Interfaces:**
- Consumes: `applyServerRow`, `putServerRow`, `enqueueChangeInTransaction`, `markRemoteTransaction`, `SYNC_NATURAL_KEYS`, `apiRowId`, mevcut `rekeySubjectReferences` / `rekeyTopicReferences` / `rekeyUserBookReferences` / `rekeyScheduleWeekReferences` mantığı.
- Produces:
  - `nextTimestamp(): string` — `src/db/sync/clock.ts`; `queue.ts` bunu yeniden dışa aktarır (`export { nextTimestamp }`) ki `backup.ts` ve mevcut import’lar değişmesin.
  - `syncUserId(db: KoclukDB): string | null` ve `setSyncUserId(db: KoclukDB, userId: string): void` — `src/db/sync/syncUser.ts`; `queue.ts` `syncUserId`’yi yeniden dışa aktarır (engine/backup import’ları değişmez).
  - `rekeyStores(db: KoclukDB)` ve `QueuedReference` — `src/db/sync/rekeyReferences.ts`; `queue.ts` ve `rekey.ts` kullanır.
  - `applyCanonicalWithRekey(db: KoclukDB, table: SyncedTable, oldId: string, canonicalRow: Record<string, unknown>): Promise<void>` — `queue.ts`; çağıranın `rw` transaction’ı içinde ve `markRemoteTransaction` sonrası çalışır.
  - `rekeyRow(...)` imzası değişmez.

- [ ] **Step 1: Write the failing pull tests**

`src/db/sync/pull.test.ts` başına şu import’ları ekle: `deterministicId`, `EXAM_RESULT_NAMESPACE`, `TOPIC_PROGRESS_NAMESPACE`, `pendingChanges`. Testleri dosyanın sonuna ekle:

```ts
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
```

Mevcut `aktif yerel satırı aynı doğal anahtarlı sunucu tombstone u gizlemez` testi tombstone-gelen satır korumasını zaten doğruluyor; değiştirme.

- [ ] **Step 2: Run the tests to verify the new scenarios fail**

Run: `npx vitest run src/db/sync/pull.test.ts`
Expected: İlk iki yeni test FAIL (sonuç/not eski id’de orphan kalır; eski ders silinir). Korumalı ve tombstone testleri PASS (mevcut davranış).

- [ ] **Step 3: Extract the clock and reference helpers**

1. `src/db/sync/clock.ts` oluştur; `queue.ts` içindeki `let lastIssuedAt = 0` ve `nextTimestamp()` gövdesini buraya **aynen** taşı. `queue.ts` içinde `import { nextTimestamp } from './clock';` ve `export { nextTimestamp };` kullan.
2. `src/db/sync/syncUser.ts` oluştur; `queue.ts` içindeki `syncUserIds` WeakMap’ini, `syncUserId` fonksiyonunu ve `syncUserIds.set(db, userId)` satırını taşı. `setSyncUserId(db, userId)` dışa aktarılır; `installSyncHooks` bunu çağırır. `queue.ts` `syncUserId`’yi yeniden dışa aktarır.
3. `src/db/sync/rekeyReferences.ts` oluştur; `rekey.ts` içindeki şu parçaları **davranış değiştirmeden** taşı:
   - `QueuedReference` interface’i (dışa aktarılır),
   - `rekeyStores`,
   - `topicProgressId`, `examResultId`, `timestampValue`, `isNewer`, `bumpedTimestamp`, `laterTimestamp`,
   - `rekeySubjectReferences`, `rekeyTopicReferences`, `rekeyUserBookReferences`, `rekeyScheduleWeekReferences` (dördü de dışa aktarılır).
   `nextTimestamp` import’u `./clock`’tan, `syncUserId` import’u `./syncUser`’dan, `SyncedTable` tipi `./constants`’tan gelir. Bu dosya `queue.ts`’i import etmez; döngüsel bağımlılık oluşmaz.
4. `rekey.ts` yalnızca `rekeyRow` ve gerekli import’ları tutar.

- [ ] **Step 4: Implement the shared canonical apply path**

`queue.ts` içine ekle:

```ts
export async function applyCanonicalWithRekey(
  db: KoclukDB,
  table: SyncedTable,
  oldId: string,
  canonicalRow: Record<string, unknown>,
): Promise<void> {
  const newId = apiRowId(table, canonicalRow);
  if (newId === null) {
    throw new Error('Kanonik satır kimliği bulunamadı');
  }

  const writes: QueuedReference[] = [];
  await db.table(table).delete(oldId);
  await putServerRow(db, table, canonicalRow);

  switch (table) {
    case 'subjects':
      await rekeySubjectReferences(db, oldId, newId, writes);
      break;
    case 'topics':
      await rekeyTopicReferences(db, oldId, newId, writes);
      break;
    case 'userBooks':
      await rekeyUserBookReferences(db, oldId, newId, writes);
      break;
    case 'scheduleWeeks':
      await rekeyScheduleWeekReferences(db, oldId, newId, writes);
      break;
    default:
      break;
  }

  for (const write of writes) {
    await enqueueChangeInTransaction(db, write.table, write.rowId, write.op);
  }
}
```

Yorumda belirt: çağıran `rw` transaction açmış ve `markRemoteTransaction(transaction)` çağırmış olmalıdır; fonksiyon kendi transaction’ını açmaz.

`rekeyRow` gövdesini şu hale getir: `newId` kontrolü aynı; `settings` veya `newId === oldId` ise `applyServerRow`; değilse `db.transaction('rw', rekeyStores(db), async (transaction) => { markRemoteTransaction(transaction); await applyCanonicalWithRekey(db, table, oldId, canonicalRow); })`.

- [ ] **Step 5: Add the pull conflict branch**

`queue.ts` içine ekle:

```ts
/** Aktif gelen satırla aynı doğal anahtarı tutan, korumasız ve farklı id'li yerel satır. */
async function findNaturalKeyConflict(
  db: KoclukDB,
  table: SyncedTable,
  row: Record<string, unknown>,
): Promise<string | null> {
  const natural = naturalKeyOf(table, row);
  if (natural === null) return null;
  const incomingActive = row.deletedAt === undefined || row.deletedAt === null;
  if (!incomingActive) return null;

  const incomingId = apiRowId(table, row);
  const conflicting = (await db.table(table)
    .where(natural.field)
    .equals(natural.value)
    .toArray()) as Array<Record<string, unknown>>;

  for (const local of conflicting) {
    const localId = apiRowId(table, local);
    if (localId === null || localId === incomingId) continue;
    // Korunan satır mevcut davranışla ele alınır: pull atlar, push hata verir.
    if (await isProtectedQueueRow(db, table, localId)) continue;
    return localId;
  }
  return null;
}
```

`applyServerRow` içinde transaction store listesini şöyle seç: `const extended = table === 'subjects' || table === 'topics';` → `extended ? rekeyStores(db) : [store, db.syncQueue]`. `skipIfPending` kontrollerinden ve `markRemoteTransaction(transaction)`’dan sonra:

```ts
if (extended) {
  const conflictId = await findNaturalKeyConflict(db, table, row);
  if (conflictId !== null) {
    await applyCanonicalWithRekey(db, table, conflictId, row);
    return true;
  }
}
await putServerRow(db, table, row);
return true;
```

`dropNaturalKeyConflicts` diğer tablolar ve çakışmasız durumlar için kalır. Subject/topic’te rekey sonrası çakışma kalmaz.

- [ ] **Step 6: Run the sync tests**

Run: `npx vitest run src/db/sync/pull.test.ts src/db/sync/rekey.test.ts src/db/sync/queue.test.ts src/db/sync/push.test.ts`
Expected: Hepsi PASS; mevcut push rekey testleri ve pull çakışma testleri korunur. Yeni dört test PASS.

- [ ] **Step 7: Typecheck**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/db/sync/clock.ts src/db/sync/syncUser.ts src/db/sync/rekeyReferences.ts src/db/sync/rekey.ts src/db/sync/queue.ts src/db/sync/pull.test.ts
git commit -m "fix: rekey references when pull replaces a subject or topic"
```

---

### Task 2: Ayarlar’da “Yerel veriyi temizle” paneli

**Files:**
- Create: `src/features/settings/LocalDataResetPanel.tsx`
- Create: `src/features/settings/localDataReset.test.tsx`
- Modify: `src/features/settings/SettingsPage.tsx`
- Test: `src/features/settings/settings.test.tsx`

**Interfaces:**
- Consumes: `useAuth()` (`user.id`), `getActiveDbOrNull`, `canDeleteUserDbCopy`, `closeActiveDb`, `deleteUserDatabaseCopy`, `userDbName`, `LocalCopyDeleteError`, `exportBackup` (yalnızca indirme anında dinamik import), `saveBlob`, `backupFileName`.
- Produces: `LocalDataResetPanel({ reload }: { reload?: () => void })`; `reload` varsayılanı `() => window.location.reload()`.

- [ ] **Step 1: Write the failing panel tests**

`src/features/settings/localDataReset.test.tsx`:

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Dexie from 'dexie';
import { saveAs } from 'file-saver';
import { afterEach, expect, test, vi } from 'vitest';
import { AuthProvider } from '@/app/AuthProvider';
import { exportBackup } from '@/db/backup';
import { KoclukDB, getActiveDbOrNull } from '@/db/db';
import {
  LEGACY_DB_NAME,
  LocalCopyDeleteError,
  closeActiveDb,
  deleteUserDatabaseCopy,
  openUserDb,
  userDbName,
} from '@/db/dbManager';
import { TEST_AUTH_USER } from '@/test/renderApp';
import { LocalDataResetPanel } from './LocalDataResetPanel';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));
vi.mock('@/db/backup', () => ({ exportBackup: vi.fn() }));
vi.mock('@/db/dbManager', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db/dbManager')>();
  return {
    ...actual,
    deleteUserDatabaseCopy: vi.fn(actual.deleteUserDatabaseCopy),
  };
});

function renderPanel(reload = vi.fn()) {
  render(
    <AuthProvider
      initialAuth={{ status: 'signedIn', user: TEST_AUTH_USER, csrfToken: 'test-csrf-token' }}
    >
      <LocalDataResetPanel reload={reload} />
    </AuthProvider>,
  );
  return reload;
}

async function openConfirmDialog(): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: 'Yerel veriyi temizle' }));
  await screen.findByRole('dialog', { name: 'Yerel veriyi temizle' });
  await userEvent.click(screen.getByRole('checkbox', { name: /Yedeğimi aldım/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Temizle' }));
}

afterEach(async () => {
  await closeActiveDb();
  await Dexie.delete(userDbName(TEST_AUTH_USER.id));
  await Dexie.delete(LEGACY_DB_NAME);
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  vi.clearAllMocks();
});

test('düğme modalı açar, onay kutusu işaretlenmeden Temizle pasif', async () => {
  renderPanel();
  await userEvent.click(screen.getByRole('button', { name: 'Yerel veriyi temizle' }));

  expect(
    await screen.findByRole('dialog', { name: 'Yerel veriyi temizle' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Temizle' })).toBeDisabled();

  await userEvent.click(screen.getByRole('checkbox', { name: /Yedeğimi aldım/ }));
  expect(screen.getByRole('button', { name: 'Temizle' })).toBeEnabled();
});

test('onayla yalnızca kullanıcı veritabanı silinir, legacy korunur ve sayfa yenilenir', async () => {
  const legacy = new KoclukDB(LEGACY_DB_NAME);
  await legacy.open();
  legacy.close();
  await openUserDb(TEST_AUTH_USER.id);
  const reload = renderPanel();

  await openConfirmDialog();

  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  expect(deleteUserDatabaseCopy).toHaveBeenCalledWith(userDbName(TEST_AUTH_USER.id));
  expect(getActiveDbOrNull()).toBeNull();
  expect(await Dexie.exists(userDbName(TEST_AUTH_USER.id))).toBe(false);
  expect(await Dexie.exists(LEGACY_DB_NAME)).toBe(true);
});

test('aktif veritabanı hesabın kopyası değilse silmez ve hata gösterir', async () => {
  const activeBefore = getActiveDbOrNull()?.name;
  const reload = renderPanel();

  await openConfirmDialog();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Aktif hesap veritabanı doğrulanamadı.',
  );
  expect(deleteUserDatabaseCopy).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
  expect(getActiveDbOrNull()?.name).toBe(activeBefore);
});

test('silme zaman aşımına düşerse hata görünür, veri ve sayfa korunur', async () => {
  await openUserDb(TEST_AUTH_USER.id);
  vi.mocked(deleteUserDatabaseCopy).mockRejectedValueOnce(
    new LocalCopyDeleteError('timeout', 'Yerel kopya silinemedi.'),
  );
  const reload = renderPanel();

  await openConfirmDialog();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Diğer sekmeleri kapatıp tekrar dene.',
  );
  expect(reload).not.toHaveBeenCalled();
  expect(await Dexie.exists(userDbName(TEST_AUTH_USER.id))).toBe(true);
});

test('çevrimdışıyken yerel veri silinmez', async () => {
  await openUserDb(TEST_AUTH_USER.id);
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  const reload = renderPanel();

  await openConfirmDialog();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Sunucudan yeniden indirmek için internete bağlan.',
  );
  expect(deleteUserDatabaseCopy).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
  expect(await Dexie.exists(userDbName(TEST_AUTH_USER.id))).toBe(true);
});

test('yedek indirilemezse hata görünür ve modal kapanmaz', async () => {
  vi.mocked(exportBackup).mockRejectedValueOnce(new Error('kota'));
  renderPanel();
  await userEvent.click(screen.getByRole('button', { name: 'Yerel veriyi temizle' }));
  await screen.findByRole('dialog', { name: 'Yerel veriyi temizle' });

  await userEvent.click(screen.getByRole('button', { name: 'Yedek indir' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Yedek indirilemedi. Lütfen tekrar dene.',
  );
  expect(screen.getByRole('dialog', { name: 'Yerel veriyi temizle' })).toBeInTheDocument();
});

test('yedek indirilebilirse dosya kaydedilir ve modal açık kalır', async () => {
  vi.mocked(exportBackup).mockResolvedValueOnce(new Blob(['yedek']));
  renderPanel();
  await userEvent.click(screen.getByRole('button', { name: 'Yerel veriyi temizle' }));
  await screen.findByRole('dialog', { name: 'Yerel veriyi temizle' });

  await userEvent.click(screen.getByRole('button', { name: 'Yedek indir' }));

  await waitFor(() => expect(saveAs).toHaveBeenCalledTimes(1));
  expect(await screen.findByText('Yedek indirildi.')).toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'Yerel veriyi temizle' })).toBeInTheDocument();
});
```

`settings.test.tsx` sonuna görünürlük testi ekle:

```ts
test('sorun giderme paneli yerel veriyi temizleme düğmesini gösterir', async () => {
  renderApp('/ayarlar');
  expect(await screen.findByRole('heading', { name: 'Sorun giderme' })).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Yerel veriyi temizle' }),
  ).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/features/settings/localDataReset.test.tsx src/features/settings/settings.test.tsx`
Expected: FAIL — `LocalDataResetPanel` modülü yok.

- [ ] **Step 3: Implement `LocalDataResetPanel`**

`Card` başlığı **Sorun giderme**; açıklama: “Yerel veriler bozulduysa (ör. ‘Bilinmeyen ders’ satırları) bu cihazdaki kopyayı temizleyebilirsin. Sunucudaki hesap verilerin korunur.” Düğme `variant="danger"`, metin **Yerel veriyi temizle**, ikon `Trash2`.

Modal başlığı **Yerel veriyi temizle**. İçerik:
- `role="note"` uyarı: “Bu cihazdaki fotoğraflar ve henüz sunucuya gitmemiş değişiklikler silinir. Sunucudaki hesap verilerin korunur; temizlikten sonra yeniden indirilir.”
- `variant="secondary"` **Yedek indir** düğmesi; `busy === 'backup'` iken “Yedek hazırlanıyor…”, `aria-busy`.
- Başarılı indirmede `role="status"` **Yedek indirildi.**
- Onay kutusu etiketi: **Yedeğimi aldım; fotoğrafların ve yerel değişikliklerin silineceğini biliyorum.**
- Hata `role="alert"`.
- Footer: `variant="secondary"` **Vazgeç**; `variant="danger"` **Temizle** (`busy === 'reset'` iken “Temizleniyor…”, `aria-busy`). Temizle, onay kutusu işaretli değilse veya işlem sürüyorsa pasif. İşlem sürerken modal kapanamaz.

Davranış:
- `user` yoksa panel `null` döndürür.
- Yedek: `const { exportBackup } = await import('@/db/backup'); const blob = await exportBackup(); saveBlob(blob, backupFileName());` — `exportBackup` statik import edilmez (JSZip’in ana pakete girmemesi için). Hata: “Yedek indirilemedi. Lütfen tekrar dene.”
- Temizle:
  ```ts
  const activeName = getActiveDbOrNull()?.name ?? null;
  const expected = userDbName(user.id);
  if (!canDeleteUserDbCopy(activeName) || activeName !== expected) {
    throw new Error('Aktif hesap veritabanı doğrulanamadı.');
  }
  if (!navigator.onLine) {
    throw new Error('Sunucudan yeniden indirmek için internete bağlan.');
  }
  await closeActiveDb();
  await deleteUserDatabaseCopy(expected);
  reload();
  ```
- `LocalCopyDeleteError` için `reason === 'timeout' || reason === 'failed'` ise “Yerel veri silinemedi. Diğer sekmeleri kapatıp tekrar dene.”, `refused` ise “Aktif hesap veritabanı doğrulanamadı.” göster. Diğer hatalarda `error.message` varsa onu, yoksa “Yerel veri silinemedi. Lütfen tekrar dene.” kullan.
- Başarıda `logout` çağrılmaz, sunucuya istek atılmaz, yalnızca `reload()`.

- [ ] **Step 4: Place the panel in SettingsPage**

`SettingsPage.tsx` içinde `</Suspense>` (BackupPanel) ile `<StoragePanel ... />` arasına `<LocalDataResetPanel />` ekle; import ekle.

- [ ] **Step 5: Run the panel and settings tests**

Run: `npx vitest run src/features/settings/localDataReset.test.tsx src/features/settings/settings.test.tsx`
Expected: Hepsi PASS; mevcut Ayarlar testleri korunur.

- [ ] **Step 6: Typecheck**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/features/settings/LocalDataResetPanel.tsx src/features/settings/localDataReset.test.tsx src/features/settings/SettingsPage.tsx src/features/settings/settings.test.tsx
git commit -m "feat: add local data reset panel to settings"
```

---

### Task 3: E2E modal/guard testi

**Files:**
- Create: `tests/e2e/local-data-reset.spec.ts`

**Interfaces:**
- Consumes: Task 2 panel copy/roles; `completeOnboarding`, `TEST_NAME` from `./helpers`.

- [ ] **Step 1: Write the E2E test**

```ts
import { expect, test } from '@playwright/test';
import { completeOnboarding, TEST_NAME } from './helpers';

test('yerel veri temizleme onay kutusu olmadan çalışmaz, vazgeçince veri kalır', async ({
  page,
}) => {
  await completeOnboarding(page, TEST_NAME, 'Tümü');
  await page.getByRole('link', { name: 'Ayarlar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sorun giderme' })).toBeVisible();

  await page.getByRole('button', { name: 'Yerel veriyi temizle' }).click();
  const dialog = page.getByRole('dialog', { name: 'Yerel veriyi temizle' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Temizle' })).toBeDisabled();

  await dialog.getByRole('checkbox', { name: /Yedeğimi aldım/ }).check();
  await expect(dialog.getByRole('button', { name: 'Temizle' })).toBeEnabled();

  await dialog.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByLabel('Ad soyad')).toHaveValue(TEST_NAME);
});
```

- [ ] **Step 2: Run the E2E test**

Run: `npx playwright test tests/e2e/local-data-reset.spec.ts`
Expected: PASS. Gerçek silme tıklanmaz; yalnızca modal ve guard doğrulanır.

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/local-data-reset.spec.ts
git commit -m "test: cover local data reset panel visibility"
```

---

### Task 4: Tam doğrulama ve proje durumu

**Files:**
- Modify: `PROGRESS.md`
- Modify: `docs/superpowers/specs/2026-11-29-local-recovery-design.md`
- Modify: `dist/` yalnızca build çıktısı; **commit edilmez**

- [ ] **Step 1: Run the full verification**

Run, sırayla:
```bash
npm run typecheck
npm run test:run
npm run build
npx playwright test
```
Expected: typecheck PASS; Vitest tüm dosyalar PASS (mevcut 907 test + yeni ~12 test); build PASS (yalnızca bilinen 500 kB chunk uyarısı); Playwright tüm suite PASS (mevcut 28 + yeni 1).

- [ ] **Step 2: Restore the ignored build output**

```bash
git checkout -- dist
git clean -fd dist
git status --short
```
Expected: `dist/` değişikliği ve yeni hash dosyaları kalmaz; yalnızca `PROGRESS.md` ve tasarım dokümanı değişir.

- [ ] **Step 3: Update the design status**

`docs/superpowers/specs/2026-11-29-local-recovery-design.md` başlığındaki `- Durum: Onay bekliyor` satırını `- Durum: Onaylandı (2026-11-29)` yap.

- [ ] **Step 4: Update PROGRESS.md**

- Bölüm 2 tablosunda: `Migration` → `006 uygulandı`; `Son canlı commit` → `5a216d5`; `Son canlı build` → `index-DMjoZMEI.js`; `Aktif çalışma` → `fix/local-recovery — pull-side ders rekey + yerel veri temizleme; task/final review ve merge onayı bekliyor`.
- Bölüm 9’a `### Yerel veri kurtarma (2026-11-29, fix/local-recovery)` alt başlığı ekle: pull rekey, ortak onarım yolu, Ayarlar paneli, Dexie/API değişmediği.
- Bölüm 10 bilinen tuzaklara 14. madde: mevcut bozuk cihazların bugfix ile onarılmadığı; Ayarlar → Sorun giderme → Yerel veriyi temizle kullanılacağı.
- Bölüm 11 açık işlere: `[ ] fix/local-recovery: task/final review sonrası main’e merge + dist build + deploy (kullanıcı onayıyla).`
- Bölüm 13’ün en üstüne `### 2026-11-29 — Yerel veri kurtarma (fix/local-recovery)` kaydı ekle; **Ne yapıldı / Değişen dosyalar / Test sonucu / Açık kalan** maddelerini gerçek komut çıktılarıyla doldur. Uydurma sayı yazma.

- [ ] **Step 5: Commit docs**

```bash
git add PROGRESS.md docs/superpowers/specs/2026-11-29-local-recovery-design.md
git commit -m "docs: record local recovery work"
```

- [ ] **Step 6: Final branch check**

Run: `git status --short && git log --oneline -6`
Expected: çalışma ağacı temiz; `dist/` commit edilmemiş; dört task commit’i görünür.
