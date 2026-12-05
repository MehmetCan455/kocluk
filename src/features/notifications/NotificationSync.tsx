import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/app/AuthProvider';
import { useAppSettings } from '@/app/SettingsProvider';
import { readNotifyConfig, writeNotifyConfig } from './notifyConfig';
import {
  fetchPushConfig,
  getPushSubscription,
  pushSupport,
  registerPushSubscription,
  subscribePush,
  teardownPush,
  type PushConfig,
} from './push';

/** The server upsert waits this long after the last local settings change. */
export const SETTINGS_UPSERT_DELAY_MS = 2_000;

/**
 * Keeps the device push subscription and the server row in sync while signed
 * in (design §7.2). It is mounted inside the signed-in provider tree, so it
 * can read the account settings without depending on the Ayarlar tab.
 *
 * The three effects have deliberately separate dependencies: the config load
 * must not rerun on every settings change, and the debounced upsert must not
 * fire on the first mount.
 */
export function NotificationSync() {
  const { status, user, csrfToken } = useAuth();
  const { settings, updateSettings, loading } = useAppSettings();
  const [config, setConfig] = useState<PushConfig | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  // The permission-loss handler disables the setting once; without this ref
  // the settings update would re-run the effect and loop.
  const permissionLossHandled = useRef(false);
  const previousSettings = useRef<{
    examName: string;
    examDate: string;
    notifyDailyHour: number;
  } | null>(null);
  const pendingUpsert = useRef(false);

  const userId = user?.id ?? null;
  const { examName, examDate, notifyDailyEnabled, notifyDailyHour } = settings;
  const examDay = examDate.slice(0, 10);

  // 1. Load the server push configuration. A failed read leaves the local
  // setting untouched; the online listener and "Tekrar dene" both retry.
  useEffect(() => {
    if (status !== 'signedIn' && status !== 'offline') {
      return;
    }

    let cancelled = false;

    async function loadConfig(): Promise<void> {
      try {
        const next = await fetchPushConfig();
        if (!cancelled) {
          setConfig(next);
        }
      } catch {
        if (!cancelled) {
          setConfig(null);
        }
      }
    }

    void loadConfig();

    const handleOnline = () => {
      void loadConfig();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
    };
  }, [status, retryKey]);

  // 2. Create, refresh or remove the subscription so it matches the setting
  // and the current account.
  useEffect(() => {
    if (loading) {
      return;
    }
    if (status !== 'signedIn' && status !== 'offline') {
      return;
    }

    let cancelled = false;

    async function ensureSubscription(): Promise<void> {
      const stored = await readNotifyConfig();
      if (cancelled) {
        return;
      }

      // A device record from another account must never keep its server row
      // alive; another user's notification could arrive on this device.
      if (stored && userId !== null && stored.userId !== userId) {
        await teardownPush();
        if (cancelled) {
          return;
        }
      }

      if (!notifyDailyEnabled) {
        const subscription = await getPushSubscription();
        if (subscription || stored) {
          await teardownPush();
        }
        return;
      }

      // `default` also disables: subscribing on app open would either be
      // blocked or prompt without a user gesture. Only `granted` may ensure.
      const permissionGranted =
        pushSupport() === 'ok' && Notification.permission === 'granted';
      if (!permissionGranted) {
        if (permissionLossHandled.current) {
          return;
        }
        permissionLossHandled.current = true;
        await updateSettings({ notifyDailyEnabled: false });
        await teardownPush();
        return;
      }
      permissionLossHandled.current = false;

      if (!config?.enabled || !config.publicKey) {
        return;
      }

      const subscription = await subscribePush(config.publicKey);
      if (cancelled) {
        return;
      }
      await writeNotifyConfig({
        userId: userId ?? '',
        examName,
        examDate: examDay,
        updatedAt: new Date().toISOString(),
      });
      await registerPushSubscription({
        endpoint: subscription.endpoint,
        hour: notifyDailyHour,
        examDate: examDay,
        csrfToken: csrfToken ?? undefined,
      });
    }

    void ensureSubscription().catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [
    loading,
    status,
    userId,
    config,
    notifyDailyEnabled,
    csrfToken,
    updateSettings,
    retryKey,
  ]);

  // 3. Debounce the exam/settings upsert. The first mount only records the
  // starting values, so opening the app is not treated as a user change.
  useEffect(() => {
    if (loading) {
      return;
    }

    const current = { examName, examDate, notifyDailyHour };
    const previous = previousSettings.current;
    previousSettings.current = current;

    const changed =
      previous !== null &&
      (previous.examName !== current.examName ||
        previous.examDate !== current.examDate ||
        previous.notifyDailyHour !== current.notifyDailyHour);

    if (!notifyDailyEnabled) {
      pendingUpsert.current = false;
      return;
    }
    if (changed) {
      // The service worker must build the next notification from the new
      // values immediately; only the server upsert is debounced below.
      pendingUpsert.current = true;
      void writeNotifyConfig({
        userId: userId ?? '',
        examName,
        examDate: examDay,
        updatedAt: new Date().toISOString(),
      }).catch((caught: unknown) => {
        console.warn('Bildirim metni cihaza yazılamadı', caught);
      });
    }
    if (!pendingUpsert.current) {
      return;
    }
    if (status !== 'signedIn' && status !== 'offline') {
      return;
    }
    if (!config?.enabled || !config.publicKey) {
      return;
    }
    // Without a CSRF token the upsert cannot succeed; the effect reruns when
    // the session provides one.
    if (!csrfToken) {
      return;
    }

    const timer = setTimeout(() => {
      // The server write below is the retry; do not schedule another pass for
      // the same change if it fails. The device record was already updated.
      pendingUpsert.current = false;
      void (async () => {
        try {
          const subscription = await getPushSubscription();
          if (!subscription) {
            return;
          }
          await registerPushSubscription({
            endpoint: subscription.endpoint,
            hour: notifyDailyHour,
            examDate: examDay,
            csrfToken,
          });
        } catch (caught: unknown) {
          console.warn('Bildirim ayarı sunucuya yazılamadı', caught);
          // Refetch the config and let the ensure effect upsert the latest
          // values; this is the next-open/online retry path.
          setRetryKey((value) => value + 1);
        }
      })();
    }, SETTINGS_UPSERT_DELAY_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [
    loading,
    examName,
    examDate,
    notifyDailyHour,
    notifyDailyEnabled,
    config,
    status,
    userId,
    csrfToken,
  ]);

  return null;
}
