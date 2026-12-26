import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { getActiveDbOrNull } from '@/db/db';
import {
  LocalDataTransferBlockedError,
  TRANSFER_DONE_KEY,
  downloadLegacyBackup,
  fetchCloudHasUserData,
  hasLegacyData,
  localUserDataSummary,
  transferLegacyData,
} from '@/db/transfer';
import { getMeta } from '@/db/sync/meta';
import { messageClass, type StatusMessage } from './AccountIdentityCard';

export interface LegacyTransferSectionProps {
  userId: string;
}

/**
 * "Eski veriler" section for Settings. It only offers the transfer after the
 * cloud status proved the account has no user data and the active local account
 * is fresh/seed-only; otherwise it explains the refusal and offers a backup.
 * Nothing is merged automatically and the old database is never deleted.
 */
export function LegacyTransferSection({ userId }: LegacyTransferSectionProps) {
  const [legacy, setLegacy] = useState<boolean | null>(null);
  const [transferred, setTransferred] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [message, setMessage] = useState<StatusMessage | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadKey, setLoadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const active = getActiveDbOrNull();
        const marker = active ? await getMeta(active, TRANSFER_DONE_KEY) : undefined;
        const exists = await hasLegacyData();
        if (!cancelled) {
          setTransferred(marker === true);
          setLegacy(exists);
          setLoadError(false);
        }
      } catch {
        if (!cancelled) {
          setLoadError(true);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [loadKey]);

  if (loadError) {
    return (
      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Eski veriler</h2>
        <p role="alert" className="text-sm text-danger">
          Eski veriler kontrol edilemedi. Tarayıcı depolamasına erişilemiyor olabilir.
        </p>
        <Button variant="secondary" onClick={() => setLoadKey((value) => value + 1)}>
          Tekrar dene
        </Button>
      </Card>
    );
  }

  if (legacy !== true) {
    return null;
  }

  async function startTransfer() {
    setBusy(true);
    setMessage(null);
    try {
      const active = getActiveDbOrNull();
      if (active) {
        const local = await localUserDataSummary(active);
        if (local.hasUserData) {
          setMessage({
            tone: 'error',
            text: 'Bu hesapta zaten yerel veriler var. Taşıma yalnızca boş ya da yalnızca tohum verisi olan bir hesaba yapılabilir. Önce Ayarlar → Yedekleme bölümünden yedek indirip yerel verileri temizle.',
          });
          return;
        }
      }

      const cloudHasUserData = await fetchCloudHasUserData();
      if (cloudHasUserData) {
        setMessage({
          tone: 'error',
          text: 'Hesabında kayıtlı kullanıcı verisi var. Otomatik birleştirme yapılmadı; eski veriler bu cihazda korunuyor. Önce yedek indirebilirsin.',
        });
        return;
      }
      setConfirmOpen(true);
    } catch {
      setMessage({
        tone: 'error',
        text: 'Hesap durumu kontrol edilemedi. İnternet bağlantını kontrol edip tekrar dene.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function downloadBackup() {
    setBusy(true);
    setMessage(null);
    try {
      await downloadLegacyBackup();
    } catch {
      setMessage({ tone: 'error', text: 'Yedek indirilemedi. Lütfen tekrar dene.' });
    } finally {
      setBusy(false);
    }
  }

  async function runTransfer() {
    setConfirmOpen(false);
    setBusy(true);
    setMessage(null);
    try {
      const summary = await transferLegacyData(userId);
      setTransferred(true);
      setMessage({
        tone: 'success',
        text:
          `Aktarım tamamlandı: ${summary.total} kayıt kopyalandı.` +
          (summary.skipped > 0
            ? ` ${summary.skipped} bağlı kayıt eksik üst kayıt nedeniyle atlandı.`
            : '') +
          ' Eski veriler bu cihazda korunuyor.',
      });
    } catch (caught: unknown) {
      setMessage({
        tone: 'error',
        text:
          caught instanceof LocalDataTransferBlockedError
            ? caught.message
            : 'Aktarım tamamlanamadı. Eski veriler değiştirilmedi; tekrar deneyebilirsin.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-4">
      <h2 className="text-base font-semibold">Eski veriler</h2>

      {transferred ? (
        <p className="text-sm text-success">
          Bu cihazdaki eski veriler hesabına aktarıldı. Eski veritabanı yedek olarak
          bu cihazda duruyor.
        </p>
      ) : (
        <p className="text-sm text-muted">
          Bu cihazda eski Zirve Akademi verisi bulundu. Aktarım kitaplarını, konularını,
          denemelerini, notlarını ve planlarını hesabına kopyalar; kimlikler korunur ve
          eski veriler silinmez. Fotoğraflar için isteğe bağlı eşitlemeyi Veriler bölümünden açabilirsin.
        </p>
      )}

      {!transferred ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void startTransfer()} disabled={busy}>
            {busy ? 'Kontrol ediliyor…' : 'Eski verileri aktar'}
          </Button>
          <Button variant="secondary" onClick={() => void downloadBackup()} disabled={busy}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Yedek indir
          </Button>
        </div>
      ) : null}

      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={`text-sm ${messageClass(message.tone)}`}
        >
          {message.text}
        </p>
      ) : null}

      <Modal
        open={confirmOpen}
        title="Eski verileri aktar"
        onClose={() => setConfirmOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              Vazgeç
            </Button>
            <Button onClick={() => void runTransfer()}>Aktar</Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          Eski veriler hesabına kopyalanacak. Aynı kimlikli kayıtlar güncellenir; üst
          kaydı bulunmayan bağlı kayıtlar atlanabilir ve atlanan sayısı aktarım sonunda
          gösterilir. Yerel hesabında kullanıcı verisi varsa taşıma reddedilir. Eski
          veritabanı silinmez; istersen yedek indirebilirsin.
        </p>
      </Modal>
    </Card>
  );
}
