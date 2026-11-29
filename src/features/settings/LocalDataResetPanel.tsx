import { useState } from 'react';
import { AlertTriangle, Download, Trash2 } from 'lucide-react';
import { useAuth } from '@/app/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { getActiveDbOrNull } from '@/db/db';
import {
  LocalCopyDeleteError,
  canDeleteUserDbCopy,
  closeActiveDb,
  deleteUserDatabaseCopy,
  openUserDb,
  userDbName,
} from '@/db/dbManager';
import { backupFileName, saveBlob } from '@/lib/zip';

/**
 * Settings recovery panel (design §7).
 *
 * A corrupted local copy of the account database currently forces users into
 * DevTools. This panel deletes only `kocluk-u-<userId>`, keeps the session and
 * the server data, and reloads so the first pull can restore the account.
 * Backup export is a dynamic import so JSZip stays out of the main chunk.
 */

type BusyState = 'backup' | 'reset' | null;

export interface LocalDataResetPanelProps {
  /** Test seam; production reloads the page. */
  reload?: () => void;
}

function resetErrorMessage(error: unknown): string {
  if (error instanceof LocalCopyDeleteError) {
    if (error.reason === 'timeout' || error.reason === 'failed') {
      return 'Yerel veri silinemedi. Diğer sekmeleri kapatıp tekrar dene.';
    }
    if (error.reason === 'refused') {
      return 'Aktif hesap veritabanı doğrulanamadı.';
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Yerel veri silinemedi. Lütfen tekrar dene.';
}

export function LocalDataResetPanel({
  reload = () => window.location.reload(),
}: LocalDataResetPanelProps = {}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<BusyState>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [backupDone, setBackupDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) {
    return null;
  }

  const userId = user.id;

  function openDialog() {
    setOpen(true);
    setConfirmed(false);
    setBackupDone(false);
    setError(null);
  }

  function requestClose() {
    if (busy !== null) {
      return;
    }
    setOpen(false);
    setConfirmed(false);
    setBackupDone(false);
    setError(null);
  }

  async function downloadBackup() {
    if (busy !== null) {
      return;
    }
    setBusy('backup');
    setBackupDone(false);
    setError(null);
    try {
      // Dynamic on purpose: BackupPanel is lazy to keep JSZip and zod out of
      // the main bundle, and this panel must not undo that.
      const { exportBackup } = await import('@/db/backup');
      const blob = await exportBackup();
      saveBlob(blob, backupFileName());
      setBackupDone(true);
    } catch (caught: unknown) {
      console.error('Yedek indirilemedi', caught);
      setError('Yedek indirilemedi. Lütfen tekrar dene.');
    } finally {
      setBusy(null);
    }
  }

  async function resetLocalData() {
    if (busy !== null || !confirmed) {
      return;
    }
    setBusy('reset');
    setError(null);
    let closed = false;
    let deleted = false;
    try {
      // Only this account's copy may be deleted: the legacy `kocluk` database,
      // the test database and any other name are refused before anything is
      // closed. The server copy is what makes a reload safe.
      const activeName = getActiveDbOrNull()?.name ?? null;
      const expected = userDbName(userId);
      if (!canDeleteUserDbCopy(activeName) || activeName !== expected) {
        throw new Error('Aktif hesap veritabanı doğrulanamadı.');
      }
      if (!navigator.onLine) {
        throw new Error('Sunucudan yeniden indirmek için internete bağlan.');
      }
      await closeActiveDb();
      closed = true;
      await deleteUserDatabaseCopy(expected);
      deleted = true;
      reload();
    } catch (caught: unknown) {
      console.error('Yerel veri silinemedi', caught);
      // A failed deletion after the connection was closed leaves the app with
      // no active database, yet the error tells the user to retry. Reopen the
      // preserved copy so the verification guard can pass again. The copy was
      // deleted only when `deleted` is true; then the reload itself failed and
      // reopening must be skipped.
      if (closed && !deleted) {
        await openUserDb(userId).catch(() => undefined);
      }
      setError(resetErrorMessage(caught));
      setBusy(null);
    }
  }

  return (
    <>
      <Card className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">Sorun giderme</h2>
          <p className="text-sm text-muted">
            Yerel veriler bozulduysa (ör. ‘Bilinmeyen ders’ satırları) bu cihazdaki kopyayı
            temizleyebilirsin. Sunucudaki hesap verilerin korunur.
          </p>
        </div>
        <Button variant="danger" onClick={openDialog}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Yerel veriyi temizle
        </Button>
      </Card>

      <Modal
        open={open}
        title="Yerel veriyi temizle"
        onClose={requestClose}
        footer={
          <>
            <Button variant="secondary" onClick={requestClose} disabled={busy !== null}>
              Vazgeç
            </Button>
            <Button
              variant="danger"
              onClick={() => void resetLocalData()}
              disabled={!confirmed || busy !== null}
              aria-busy={busy === 'reset'}
            >
              {busy === 'reset' ? 'Temizleniyor…' : 'Temizle'}
            </Button>
          </>
        }
      >
        <div
          role="note"
          className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <p>
            Bu cihazdaki fotoğraflar ve henüz sunucuya gitmemiş değişiklikler silinir.
            Sunucudaki hesap verilerin korunur; temizlikten sonra yeniden indirilir.
          </p>
        </div>

        <div className="space-y-2">
          <Button
            variant="secondary"
            onClick={() => void downloadBackup()}
            disabled={busy !== null}
            aria-busy={busy === 'backup'}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {busy === 'backup' ? 'Yedek hazırlanıyor…' : 'Yedek indir'}
          </Button>
          {backupDone ? (
            <p role="status" className="text-sm text-success">
              Yedek indirildi.
            </p>
          ) : null}
        </div>

        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            disabled={busy !== null}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
          />
          <span>Yedeğimi aldım; fotoğrafların ve yerel değişikliklerin silineceğini biliyorum.</span>
        </label>

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
      </Modal>
    </>
  );
}
