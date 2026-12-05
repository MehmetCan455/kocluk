// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test, vi } from 'vitest';

const SCOPE = 'https://zirveacademy.com/';

interface PushApi {
  istanbulDateKey: (now: Date) => string;
  daysUntilExam: (date: string, now: Date) => number | null;
  buildDailyMessage: (config: unknown, now: Date) => { title: string; body: string };
}

type Listener = (event: unknown) => void;

interface SandboxOptions {
  showNotification?: (title: string, options?: NotificationOptions) => Promise<void>;
  matchAll?: () => Promise<Array<{ url: string; focus: () => Promise<void> }>>;
  openWindow?: (url: string) => Promise<unknown>;
  indexedDB?: unknown;
}

function requestWith<T>(result: T) {
  const request: { result?: T; onsuccess?: () => void; onerror?: () => void } = {};
  queueMicrotask(() => {
    request.result = result;
    request.onsuccess?.();
  });
  return request;
}

/** Mimics the tiny `zirve-notify`/`config`/`exam` read the worker performs. */
function fakeIndexedDb(row: unknown) {
  return {
    open: () => {
      const request: {
        result?: unknown;
        onsuccess?: () => void;
        onerror?: () => void;
        onupgradeneeded?: () => void;
      } = {};
      queueMicrotask(() => {
        request.result = {
          close: () => undefined,
          createObjectStore: () => undefined,
          transaction: () => ({
            objectStore: () => ({ get: () => requestWith(row) }),
          }),
        };
        request.onsuccess?.();
      });
      return request;
    },
  };
}

function createSandbox(options: SandboxOptions = {}) {
  const listeners: Record<string, Listener> = {};
  const sandbox = {
    self: {
      addEventListener: (name: string, fn: Listener) => {
        listeners[name] = fn;
      },
      registration: {
        scope: SCOPE,
        showNotification: options.showNotification ?? (async () => undefined),
      },
      clients: {
        matchAll: options.matchAll ?? (async () => []),
        openWindow: options.openWindow ?? (async () => undefined),
      },
    },
    console,
    Date,
    Intl,
    URL,
    indexedDB: options.indexedDB ?? {
      open: () => {
        throw new Error('testte IDB kullanılmaz');
      },
    },
  };
  runInNewContext(readFileSync('public/push-sw.js', 'utf8'), sandbox);
  return { listeners, sandbox };
}

function load(): PushApi {
  return (createSandbox().sandbox.self as unknown as { ZirvePush: PushApi }).ZirvePush;
}

test('TSİ sınırı ve metin service worker tarafında da aynı', () => {
  const api = load();
  const now = new Date('2026-12-05T17:00:00Z');

  expect(api.istanbulDateKey(now)).toBe('2026-12-05');
  expect(api.daysUntilExam('2027-06-19', now)).toBe(196);
  expect(api.buildDailyMessage({ examName: 'YKS 2027', examDate: '2027-06-19' }, now))
    .toEqual({
      title: 'Zirve',
      body: 'YKS 2027 için 196 gün kaldı. Bugünkü planına bir göz at.',
    });
});

test('sıfır, geçmiş ve geçersiz tarih kuralları message.ts ile aynı', () => {
  const api = load();
  const now = new Date('2026-12-05T17:00:00Z');

  expect(api.istanbulDateKey(new Date('2026-12-05T20:59:00Z'))).toBe('2026-12-05');
  expect(api.istanbulDateKey(new Date('2026-12-05T21:00:00Z'))).toBe('2026-12-06');
  expect(api.buildDailyMessage({ examName: 'YKS 2027', examDate: '2026-12-05' }, now))
    .toEqual({
      title: 'Zirve',
      body: 'Bugün sınav günü. Başarılar! YKS 2027',
    });
  expect(api.buildDailyMessage({ examName: 'YKS 2027', examDate: '2026-12-04' }, now))
    .toEqual({
      title: 'Zirve',
      body: "Sınav tarihi geçmiş görünüyor; Ayarlar'dan güncelle.",
    });
  expect(api.buildDailyMessage(null, now)).toEqual({
    title: 'Zirve',
    body: "Sınav tarihini Ayarlar'dan güncelle.",
  });
  expect(api.daysUntilExam('2026-02-30', now)).toBeNull();
  expect(api.buildDailyMessage({ examName: 'YKS 2027', examDate: 'bozuk' }, now)).toEqual({
    title: 'Zirve',
    body: "Sınav tarihini Ayarlar'dan güncelle.",
  });
});

test('push olayı kayıt okunamasa bile kapsam ikonlu bildirim gösterir', async () => {
  const calls: Array<{ title: string; options?: NotificationOptions }> = [];
  const { listeners } = createSandbox({
    showNotification: async (title, options) => {
      calls.push({ title, options });
    },
  });

  let pending: Promise<void> | undefined;
  listeners.push?.({
    waitUntil: (promise: Promise<void>) => {
      pending = promise;
    },
  });
  await pending;

  expect(calls).toHaveLength(1);
  expect(calls[0].title).toBe('Zirve');
  expect(calls[0].options).toMatchObject({
    body: "Sınav tarihini Ayarlar'dan güncelle.",
    icon: `${SCOPE}pwa-192x192.png`,
    tag: 'yks-daily',
    data: { url: SCOPE },
  });
});

test('push olayı kayıttaki sınav bilgisinden geri sayım metni üretir', async () => {
  const calls: Array<{ title: string; options?: NotificationOptions }> = [];
  const { listeners } = createSandbox({
    showNotification: async (title, options) => {
      calls.push({ title, options });
    },
    indexedDB: fakeIndexedDb({
      key: 'exam',
      value: {
        userId: 'user-1',
        examName: 'YKS 2027',
        examDate: '2099-06-19',
        updatedAt: '2026-12-05T12:00:00.000Z',
      },
    }),
  });

  let pending: Promise<void> | undefined;
  listeners.push?.({
    waitUntil: (promise: Promise<void>) => {
      pending = promise;
    },
  });
  await pending;

  expect(calls).toHaveLength(1);
  expect(calls[0].title).toBe('Zirve');
  expect(calls[0].options).toMatchObject({
    body: expect.stringMatching(/^YKS 2027 için \d+ gün kaldı\. Bugünkü planına bir göz at\.$/),
    icon: `${SCOPE}pwa-192x192.png`,
    tag: 'yks-daily',
    data: { url: SCOPE },
  });
});

test('normal bildirim hata verirse genel bildirimle yedeklenir', async () => {
  const calls: Array<{ title: string; options?: NotificationOptions }> = [];
  const showNotification = vi.fn(async (title: string, options?: NotificationOptions) => {
    calls.push({ title, options });
    if (calls.length === 1) {
      throw new Error('bildirim gösterilemedi');
    }
  });
  const { listeners } = createSandbox({ showNotification });

  let pending: Promise<void> | undefined;
  listeners.push?.({
    waitUntil: (promise: Promise<void>) => {
      pending = promise;
    },
  });
  await pending;

  expect(showNotification).toHaveBeenCalledTimes(2);
  expect(calls[1].title).toBe('Zirve');
  expect(calls[1].options).toMatchObject({
    body: 'Sınava kalan günü görmek için uygulamayı aç.',
    tag: 'yks-daily',
    data: { url: SCOPE },
  });
});

test('notificationclick açık kapsam penceresine odaklanır', async () => {
  const close = vi.fn();
  const focus = vi.fn(async () => undefined);
  const openWindow = vi.fn(async () => undefined);
  const { listeners } = createSandbox({
    matchAll: async () => [
      { url: 'https://baska.example/', focus: vi.fn(async () => undefined) },
      { url: `${SCOPE}denemeler`, focus },
    ],
    openWindow,
  });

  let pending: Promise<void> | undefined;
  listeners.notificationclick?.({
    notification: { close },
    waitUntil: (promise: Promise<void>) => {
      pending = promise;
    },
  });
  await pending;

  expect(close).toHaveBeenCalledTimes(1);
  expect(focus).toHaveBeenCalledTimes(1);
  expect(openWindow).not.toHaveBeenCalled();
});

test('notificationclick pencere yoksa kapsamda yeni pencere açar', async () => {
  const openWindow = vi.fn(async () => undefined);
  const { listeners } = createSandbox({ openWindow });

  let pending: Promise<void> | undefined;
  listeners.notificationclick?.({
    notification: { close: vi.fn() },
    waitUntil: (promise: Promise<void>) => {
      pending = promise;
    },
  });
  await pending;

  expect(openWindow).toHaveBeenCalledWith(SCOPE);
});
