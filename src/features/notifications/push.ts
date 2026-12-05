/**
 * Browser-push client helpers (design §7.2).
 *
 * The list of supported push services, VAPID signing and scheduling live on
 * the server; this module only asks for permission, creates the device
 * subscription and mirrors it to the API.
 */

import { api } from '@/lib/api';
import { buildDailyMessage } from './message';
import { clearNotifyConfig, type NotifyConfig } from './notifyConfig';

/**
 * `navigator.serviceWorker.ready` never settles when no registration is
 * active, so every wait on it is bounded. The timer also keeps teardown from
 * hanging on a broken service-worker state.
 */
export const SERVICE_WORKER_READY_TIMEOUT_MS = 10_000;

export interface PushConfig {
  enabled: boolean;
  publicKey: string | null;
  timezone: string;
}

export type PushSupport = 'ok' | 'unsupported' | 'ios-install' | 'permission-denied';

/** Base64url (VAPID public key) to the byte array `subscribe()` expects. */
export function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padded = value
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  const raw = atob(padded);
  // A fresh, non-shared buffer is required: `applicationServerKey` accepts
  // only `ArrayBuffer`-backed views, not `SharedArrayBuffer`.
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
}

export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Why push cannot be enabled on this browser, or `ok`. iOS only exposes Web
 * Push in an installed PWA, and its Safari tab has no `Notification` at all,
 * so the install hint must win over the generic "unsupported" answer there.
 */
export function pushSupport(): PushSupport {
  if (
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  }
  if (isIos() && !isStandalone()) return 'ios-install';
  if (Notification.permission === 'denied') return 'permission-denied';
  return 'ok';
}

export async function fetchPushConfig(): Promise<PushConfig> {
  return api.get<PushConfig>('/api/notifications/config');
}

function registration(): Promise<ServiceWorkerRegistration> {
  const ready = navigator.serviceWorker.ready;

  return new Promise<ServiceWorkerRegistration>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('service_worker_timeout'));
    }, SERVICE_WORKER_READY_TIMEOUT_MS);

    ready.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export async function getPushSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  return (await registration()).pushManager.getSubscription();
}

export async function subscribePush(publicKey: string): Promise<PushSubscription> {
  const reg = await registration();
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;

  return reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });
}

export async function unsubscribePush(): Promise<boolean> {
  const subscription = await getPushSubscription();
  if (!subscription) return true;
  return subscription.unsubscribe();
}

/**
 * Removes the device subscription and the local `zirve-notify` record. The
 * local record is cleared even when the browser refuses to unsubscribe, so a
 * service worker can never show the previous account's exam text.
 */
export async function teardownPush(): Promise<void> {
  try {
    await unsubscribePush();
  } catch {
    // The subscription may already be gone or the service worker unavailable.
  } finally {
    await clearNotifyConfig().catch(() => undefined);
  }
}

export async function registerPushSubscription(input: {
  endpoint: string;
  hour: number;
  examDate: string;
  csrfToken?: string;
}): Promise<void> {
  await api.post<{ ok: true }>(
    '/api/notifications/subscribe',
    {
      endpoint: input.endpoint,
      hour: input.hour,
      examDate: input.examDate,
    },
    input.csrfToken,
  );
}

export async function unregisterPushSubscription(input: {
  endpoint: string;
  csrfToken?: string;
}): Promise<void> {
  await api.post<{ ok: true }>(
    '/api/notifications/unsubscribe',
    { endpoint: input.endpoint },
    input.csrfToken,
  );
}

/**
 * Shows the current daily message locally. This never reaches the server, so
 * it also works before the first real cron run.
 */
export async function previewPushNotification(config: NotifyConfig | null): Promise<void> {
  const reg = await registration();
  const message = buildDailyMessage(config, new Date());
  await reg.showNotification(message.title, {
    body: message.body,
    icon: `${import.meta.env.BASE_URL}pwa-192x192.png`,
    tag: 'yks-daily-preview',
  });
}
