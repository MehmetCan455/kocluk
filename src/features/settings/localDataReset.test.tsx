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

test('silme zaman aşımına düşerse hata görünür, veri korunur ve yeniden denenebilir', async () => {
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
  // The connection was closed before the failed delete; the panel must reopen
  // the preserved copy so the "retry" instruction is actually possible.
  expect(getActiveDbOrNull()?.name).toBe(userDbName(TEST_AUTH_USER.id));

  // Other tab is gone now: the retry uses the real implementation.
  await userEvent.click(screen.getByRole('button', { name: 'Temizle' }));

  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  expect(deleteUserDatabaseCopy).toHaveBeenCalledTimes(2);
  expect(await Dexie.exists(userDbName(TEST_AUTH_USER.id))).toBe(false);
  expect(getActiveDbOrNull()).toBeNull();
});

test('silme başarılı olup yalnızca yenileme başarısızsa veritabanı yeniden açılmaz', async () => {
  await openUserDb(TEST_AUTH_USER.id);
  const reload = vi.fn(() => {
    throw new Error('Sayfa yenilenemedi.');
  });
  renderPanel(reload);

  await openConfirmDialog();

  expect(await screen.findByRole('alert')).toHaveTextContent('Sayfa yenilenemedi.');
  expect(getActiveDbOrNull()).toBeNull();
  expect(await Dexie.exists(userDbName(TEST_AUTH_USER.id))).toBe(false);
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
