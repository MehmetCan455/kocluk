/**
 * Daily YKS countdown push handler (design §6.2, §7.3).
 *
 * This file deliberately lives outside `src`: `generateSW` does not bundle it,
 * workbox only prepends it to the generated worker with
 * `workbox.importScripts`. The date/message rules must stay in sync with
 * `src/features/notifications/message.ts`; both sides are tested with the same
 * examples.
 */

/* global self */

const NOTIFY_DB_NAME = 'zirve-notify';
const NOTIFY_STORE = 'config';
const NOTIFY_KEY = 'exam';

const ISTANBUL = 'Europe/Istanbul';
const NOTIFICATION_TAG = 'yks-daily';
const FALLBACK_TITLE = 'Zirve';
const FALLBACK_BODY = 'Sınava kalan günü görmek için uygulamayı aç.';
const MISSING_CONFIG_BODY = "Sınav tarihini Ayarlar'dan güncelle.";

/**
 * Reads the device-local exam record. The store is separate from the Dexie
 * account database so this worker can open it without Dexie. Every failure
 * (no database yet, blocked upgrade, broken row) resolves to `null`; the push
 * path then falls back to the generic text instead of staying silent.
 */
function readNotifyConfig() {
  return new Promise((resolve) => {
    function finish(value) {
      resolve(value);
    }

    try {
      const request = indexedDB.open(NOTIFY_DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(NOTIFY_STORE, { keyPath: 'key' });
      };
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
      request.onsuccess = () => {
        const db = request.result;
        try {
          const get = db
            .transaction(NOTIFY_STORE, 'readonly')
            .objectStore(NOTIFY_STORE)
            .get(NOTIFY_KEY);
          get.onsuccess = () => {
            const row = get.result;
            try {
              db.close();
            } catch {}
            finish(row && row.value ? row.value : null);
          };
          get.onerror = () => {
            try {
              db.close();
            } catch {}
            finish(null);
          };
        } catch {
          try {
            db.close();
          } catch {}
          finish(null);
        }
      };
    } catch {
      finish(null);
    }
  });
}

/** The current Europe/Istanbul calendar day as `YYYY-MM-DD`. */
function istanbulDateKey(now) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ISTANBUL,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Whole days from the Istanbul "today" to the exam. Date parts are compared in
 * UTC so a DST/offset change can never shift the count; `null` means the
 * stored date is missing or not a real calendar day.
 */
function daysUntilExam(examDate, now) {
  if (typeof examDate !== 'string') return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(examDate);
  if (!match) return null;

  const target = [Number(match[1]), Number(match[2]), Number(match[3])];
  const today = istanbulDateKey(now).split('-').map(Number);
  const todayUtc = Date.UTC(today[0], today[1] - 1, today[2]);
  const targetUtc = Date.UTC(target[0], target[1] - 1, target[2]);

  if (!Number.isFinite(todayUtc) || !Number.isFinite(targetUtc)) return null;

  // Date.UTC normalizes impossible values (2026-02-30 -> 2026-03-02), so the
  // parsed parts must round-trip before the difference is trusted.
  const normalized = new Date(targetUtc);
  if (
    normalized.getUTCFullYear() !== target[0] ||
    normalized.getUTCMonth() !== target[1] - 1 ||
    normalized.getUTCDate() !== target[2]
  ) {
    return null;
  }

  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

function buildDailyMessage(config, now) {
  if (
    !config ||
    typeof config.examName !== 'string' ||
    typeof config.examDate !== 'string'
  ) {
    return { title: FALLBACK_TITLE, body: MISSING_CONFIG_BODY };
  }

  const days = daysUntilExam(config.examDate, now);

  if (days === null) {
    return { title: FALLBACK_TITLE, body: MISSING_CONFIG_BODY };
  }
  if (days === 0) {
    return {
      title: FALLBACK_TITLE,
      body: `Bugün sınav günü. Başarılar! ${config.examName}`,
    };
  }
  if (days < 0) {
    return {
      title: FALLBACK_TITLE,
      body: "Sınav tarihi geçmiş görünüyor; Ayarlar'dan güncelle.",
    };
  }

  return {
    title: FALLBACK_TITLE,
    body: `${config.examName} için ${days} gün kaldı. Bugünkü planına bir göz at.`,
  };
}

// Test/service seam: the VM test exercises the pure date and text rules
// without a browser.
self.ZirvePush = { istanbulDateKey, daysUntilExam, buildDailyMessage };

async function handlePush() {
  let config = null;
  try {
    config = await readNotifyConfig();
  } catch {
    // Keep the generic message instead of letting the push go silent.
  }

  const message = buildDailyMessage(config, new Date());
  const scope = self.registration.scope;

  try {
    await self.registration.showNotification(message.title, {
      body: message.body,
      icon: new URL('pwa-192x192.png', scope).href,
      tag: NOTIFICATION_TAG,
      data: { url: scope },
    });
  } catch {
    // iOS never delivers a silent push: whenever the normal notification fails
    // (missing icon, registration race), show a plain one all the same.
    await self.registration.showNotification(FALLBACK_TITLE, {
      body: FALLBACK_BODY,
      tag: NOTIFICATION_TAG,
      data: { url: scope },
    });
  }
}

async function handleNotificationClick(event) {
  event.notification.close();

  const scope = self.registration.scope;
  const windows = await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  });
  const target = windows.find((client) => client.url.startsWith(scope));
  if (target) {
    await target.focus();
    return;
  }
  await self.clients.openWindow(scope);
}

self.addEventListener('push', (event) => {
  event.waitUntil(handlePush());
});

self.addEventListener('notificationclick', (event) => {
  event.waitUntil(handleNotificationClick(event));
});
