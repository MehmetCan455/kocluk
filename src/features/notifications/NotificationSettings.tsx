import { useEffect, useState } from 'react';
import { useAuth } from '@/app/AuthProvider';
import { useAppSettings } from '@/app/SettingsProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { writeNotifyConfig } from './notifyConfig';
import {
  fetchPushConfig,
  getPushSubscription,
  previewPushNotification,
  pushSupport,
  registerPushSubscription,
  subscribePush,
  teardownPush,
  unregisterPushSubscription,
  type PushConfig,
} from './push';

const inputClass =
  'min-h-11 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-fg focus:border-[var(--accent)]';

type ConfigState =
  | { status: 'loading' }
  | { status: 'ready'; config: PushConfig }
  | { status: 'error' };

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

/**
 * The Ayarlar → Bildirimler card (design §7.2). It owns only the browser side
 * of the daily notification; `NotificationSync` keeps the subscription and
 * the server row fresh while signed in.
 *
 * Enabling asks for the notification permission directly in the click
 * handler, before any await, because browsers only honour the prompt while the
 * user gesture is still active.
 */
export function NotificationSettings() {
  const { user, csrfToken } = useAuth();
  const { settings, updateSettings, loading: settingsLoading } = useAppSettings();
  const [configState, setConfigState] = useState<ConfigState>({ status: 'loading' });
  const [retryKey, setRetryKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const userId = user?.id ?? null;
  const examDate = settings.examDate.slice(0, 10);
  const support = pushSupport();

  useEffect(() => {
    let cancelled = false;
    setConfigState({ status: 'loading' });

    fetchPushConfig().then(
      (config) => {
        if (!cancelled) {
          setConfigState({ status: 'ready', config });
        }
      },
      () => {
        if (!cancelled) {
          setConfigState({ status: 'error' });
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [retryKey]);

  // A dropped connection is the most common reason for the config read to
  // fail; retry as soon as the browser reports it is online again.
  useEffect(() => {
    const handleOnline = () => setRetryKey((value) => value + 1);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const config = configState.status === 'ready' ? configState.config : null;
  const serverConfigured =
    config !== null && config.enabled && Boolean(config.publicKey);
  // On a config error the locally stored state is preserved; turning an
  // already-enabled notification off must stay possible, but turning it on
  // waits for the server configuration.
  const canToggle = settings.notifyDailyEnabled || serverConfigured;

  function statusText(): string {
    if (support === 'unsupported') {
      return 'Bu tarayıcı bildirimi desteklemiyor.';
    }
    if (support === 'ios-install') {
      return "iPhone'da bildirim için önce Paylaş → Ana Ekrana Ekle.";
    }
    if (support === 'permission-denied') {
      return 'Bildirim izni tarayıcı ayarlarından kapatılmış.';
    }
    if (configState.status === 'error') {
      return 'Bildirim durumu kontrol edilemedi.';
    }
    if (!serverConfigured) {
      return 'Sunucuda bildirim yapılandırılmadı.';
    }
    if (settings.notifyDailyEnabled) {
      return `Bildirimler açık. Her gün ${formatHour(settings.notifyDailyHour)}'de bu cihaza gelir.`;
    }
    return 'Bildirimler kapalı.';
  }

  async function enablePush(): Promise<void> {
    if (support !== 'ok' || !serverConfigured || !config?.publicKey) {
      return;
    }

    setBusy(true);
    setError(null);

    let subscription: PushSubscription | null = null;

    try {
      // Keep this as the first await: the permission prompt needs the active
      // user gesture.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setError('Bildirim izni verilmedi.');
        return;
      }

      subscription = await subscribePush(config.publicKey);
      // Write the device record before the server so the service worker can
      // build the right text as soon as the first push arrives.
      await writeNotifyConfig({
        userId: userId ?? '',
        examName: settings.examName,
        examDate,
        updatedAt: new Date().toISOString(),
      });
      await registerPushSubscription({
        endpoint: subscription.endpoint,
        hour: settings.notifyDailyHour,
        examDate,
        csrfToken: csrfToken ?? undefined,
      });
      await updateSettings({ notifyDailyEnabled: true });
    } catch (caught: unknown) {
      // A subscription created by this attempt must not stay live while the
      // toggle is off. Best-effort server unsubscribe, then local teardown.
      if (subscription) {
        await unregisterPushSubscription({
          endpoint: subscription.endpoint,
          csrfToken: csrfToken ?? undefined,
        }).catch(() => undefined);
        await teardownPush();
      }
      console.error('Bildirim açılamadı', caught);
      setError('Bildirim açılamadı. Lütfen tekrar dene.');
    } finally {
      setBusy(false);
    }
  }

  async function disablePush(): Promise<void> {
    setBusy(true);
    setError(null);

    try {
      const subscription = await getPushSubscription().catch(() => null);
      if (subscription) {
        // Best-effort: the cron row is also removed when a push returns 410.
        await unregisterPushSubscription({
          endpoint: subscription.endpoint,
          csrfToken: csrfToken ?? undefined,
        }).catch(() => undefined);
      }
      // teardownPush clears zirve-notify in a finally, so a failing
      // unsubscribe cannot leave the old exam text on the device.
      await teardownPush();
      await updateSettings({ notifyDailyEnabled: false });
    } catch (caught: unknown) {
      console.error('Bildirim kapatılamadı', caught);
      setError('Bildirim kapatılamadı. Lütfen tekrar dene.');
    } finally {
      setBusy(false);
    }
  }

  async function changeHour(value: string): Promise<void> {
    const hour = Number(value);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      return;
    }

    setError(null);
    const result = await updateSettings({ notifyDailyHour: hour });
    if (!result.ok) {
      setError('Saat kaydedilemedi; bağlantı gelince yeniden denenecek.');
    }
  }

  async function preview(): Promise<void> {
    setError(null);

    try {
      await previewPushNotification({
        userId: userId ?? '',
        examName: settings.examName,
        examDate,
        updatedAt: new Date().toISOString(),
      });
    } catch (caught: unknown) {
      console.error('Örnek bildirim gösterilemedi', caught);
      setError('Örnek bildirim gösterilemedi.');
    }
  }

  return (
    <Card className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-base font-semibold">Bildirimler</h2>
        <p className="text-sm text-muted">
          Her gün sınava kalan günü gösteren bir bildirim al.
        </p>
      </div>

      {settingsLoading || configState.status === 'loading' ? (
        <p role="status" className="text-sm text-muted">
          Bildirim durumu kontrol ediliyor…
        </p>
      ) : (
        <>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line bg-canvas px-3 py-2 text-sm">
            <input
              type="checkbox"
              checked={settings.notifyDailyEnabled}
              disabled={busy || support !== 'ok' || !canToggle}
              onChange={(event) => {
                const next = event.target.checked;
                if (next) {
                  void enablePush();
                } else {
                  void disablePush();
                }
              }}
              className="h-5 w-5 accent-[var(--accent)]"
            />
            <span>Her gün sınav geri sayımı</span>
          </label>

          <Field label="Bildirim saati" htmlFor="bildirim-saati">
            <select
              id="bildirim-saati"
              value={settings.notifyDailyHour}
              disabled={busy}
              onChange={(event) => void changeHour(event.target.value)}
              className={inputClass}
            >
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>
                  {formatHour(hour)}
                </option>
              ))}
            </select>
          </Field>

          <p className="text-sm text-muted">{statusText()}</p>

          {support === 'ok' && configState.status === 'error' ? (
            <Button
              variant="secondary"
              onClick={() => setRetryKey((value) => value + 1)}
            >
              Tekrar dene
            </Button>
          ) : null}

          {settings.notifyDailyEnabled ? (
            <div className="space-y-2">
              <Button variant="secondary" disabled={busy} onClick={() => void preview()}>
                Örnek bildirim göster
              </Button>
              <p className="text-xs text-muted">
                Yalnızca bu cihazda gösterilir, sunucudan gelmez.
              </p>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
        </>
      )}
    </Card>
  );
}
