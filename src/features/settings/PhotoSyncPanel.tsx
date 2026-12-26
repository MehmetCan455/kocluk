import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useSyncOptional } from '@/app/SyncProvider';
import { Card } from '@/components/ui/Card';
import { getActiveDbOrNull } from '@/db/db';
import { getMeta, setMeta } from '@/db/sync/meta';
import { syncUserId } from '@/db/sync/syncUser';

export function PhotoSyncPanel({ userId }: { userId: string }) {
  const db = getActiveDbOrNull();
  const sync = useSyncOptional();
  const enabled = useLiveQuery(
    async () => db && (await getMeta(db, 'photoSyncEnabled')) !== false,
    [db],
  );
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!db || !sync || syncUserId(db) !== userId) return null;
  const change = async (next: boolean) => {
    setError(false);
    setBusy(true);
    try {
      await setMeta(db, 'photoSyncEnabled', next);
      if (next) void sync.syncNow();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="space-y-3">
      <label className="flex min-h-11 items-center justify-between gap-4 font-semibold">
        Yanlış Defteri fotoğraflarını eşitle
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-[var(--accent)]"
          checked={!!enabled}
          disabled={busy || enabled == null}
          onChange={(e) => void change(e.target.checked)}
        />
      </label>
      <p className="text-sm text-muted">
        Tüm cihazlarda varsayılan olarak açık. Mevcut ve yeni fotoğraflar, Okulizyon görselleri, notlar ve
        çözüm bilgileri hesabına yüklenir. İlk eşitleme için uygulamayı açık tut.
      </p>
      <p className="text-sm text-muted">
        Eşitleme açıkken sildiğin fotoğraflar diğer cihazlardan da silinir. Kapatmak
        aktarımı durdurur, kayıtlı kopyaları silmez. Hesap başına 1 GB alan vardır.
      </p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          Ayar kaydedilemedi. Tekrar dene.
        </p>
      )}
    </Card>
  );
}
