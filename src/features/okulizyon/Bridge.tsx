import { getActiveDb } from '@/db/db';
import { hasPhotoChanges } from '@/db/sync/photos';
import { pendingCount, deadCount } from '@/db/sync/queue';
import { useEffect } from 'react';
import { activeUserId } from '@/db/dbManager';
import { useSync } from '@/app/SyncProvider';
import { importResult } from './import';

export function OkulizyonBridge({ userId }: { userId: string }) {
  const { syncNow } = useSync();
  useEffect(() => {
    const session = crypto.randomUUID();
    let live = true;
    const active = () => live && activeUserId() === userId;
    async function receive(event: MessageEvent) {
      if (
        event.origin !== location.origin ||
        event.source !== window ||
        !active() ||
        event.data?.channel !== 'zirve-okulizyon-request'
      )
        return;
      const { id, action, payload, token } = event.data;
      const reply = (value: unknown) =>
        window.postMessage(
          { channel: 'zirve-okulizyon-response', id, value },
          location.origin,
        );
      if (action === 'ready') return reply({ token: session });
      if (action !== 'save' || token !== session)
        return reply({ error: 'Zirve oturumu değişti.' });
      try {
        const outcome = await navigator.locks.request('zirve-okulizyon', () =>
          importResult(payload, active),
        );
        const db = getActiveDb();
        let pending = await pendingCount(db);
        if (pending === 0 && active() && (await hasPhotoChanges(db))) await syncNow();
        // New accounts can have several batches of curriculum rows ahead of the exam.
        for (let batch = 0; batch < 8 && active() && pending > 0; batch++) {
          await syncNow();
          const remaining = await pendingCount(db);
          if (remaining >= pending) break;
          pending = remaining;
        }
        reply({
          ...outcome,
          unsynced:
            !active() ||
            (await pendingCount(db)) > 0 ||
            (await deadCount(db)) > 0 ||
            (await hasPhotoChanges(db)),
        });
      } catch (error) {
        reply({ error: error instanceof Error ? error.message : 'Aktarım başarısız.' });
      }
    }
    window.addEventListener('message', receive);
    return () => {
      live = false;
      window.removeEventListener('message', receive);
    };
  }, [userId, syncNow]);
  return null;
}
