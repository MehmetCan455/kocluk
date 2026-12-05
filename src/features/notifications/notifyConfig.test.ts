import { beforeEach, expect, test } from 'vitest';
import {
  NOTIFY_DB_NAME,
  clearNotifyConfig,
  readNotifyConfig,
  writeNotifyConfig,
  type NotifyConfig,
} from '@/features/notifications/notifyConfig';

const record: NotifyConfig = {
  userId: 'user-1',
  examName: 'YKS 2027',
  examDate: '2027-06-19',
  updatedAt: '2026-12-05T12:00:00.000Z',
};

function deleteNotifyDb(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(NOTIFY_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('zirve-notify bağlantısı kapanmadı'));
  });
}

beforeEach(async () => {
  await deleteNotifyDb();
});

test('yazılan kaydı aynen okur', async () => {
  expect(await readNotifyConfig()).toBeNull();

  await writeNotifyConfig(record);

  expect(await readNotifyConfig()).toEqual(record);
});

test('yeni kayıt eskisini değiştirir', async () => {
  await writeNotifyConfig(record);
  await writeNotifyConfig({ ...record, examDate: '2027-06-20' });

  expect((await readNotifyConfig())?.examDate).toBe('2027-06-20');
});

test('temizleme kaydı siler', async () => {
  await writeNotifyConfig(record);
  await clearNotifyConfig();

  expect(await readNotifyConfig()).toBeNull();
});
