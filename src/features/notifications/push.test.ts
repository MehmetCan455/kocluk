import { afterEach, expect, test, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { installMockApi, type MockApi } from '@/test/mockApi';
import { installPushMock, type PushMock } from '@/test/pushMock';
import {
  fetchPushConfig,
  getPushSubscription,
  previewPushNotification,
  pushSupport,
  registerPushSubscription,
  SERVICE_WORKER_READY_TIMEOUT_MS,
  subscribePush,
  teardownPush,
  unregisterPushSubscription,
  unsubscribePush,
  urlBase64ToUint8Array,
} from '@/features/notifications/push';
import { readNotifyConfig, writeNotifyConfig } from '@/features/notifications/notifyConfig';

const config = {
  enabled: true,
  publicKey: 'AQID',
  timezone: 'Europe/Istanbul',
};

let mockApi: MockApi | undefined;
let push: PushMock | undefined;

afterEach(() => {
  mockApi?.restore();
  push?.restore();
  mockApi = undefined;
  push = undefined;
  vi.useRealTimers();
});

test('base64url değerini baytlara çevirir', () => {
  expect(Array.from(urlBase64ToUint8Array('AQID'))).toEqual([1, 2, 3]);
  expect(Array.from(urlBase64ToUint8Array('-_-_'))).toEqual([251, 255, 191]);
});

test('desteklenen tarayıcıda ok döner', () => {
  push = installPushMock();
  expect(pushSupport()).toBe('ok');
});

test('izin reddedilmişse permission-denied döner', () => {
  push = installPushMock({ permission: 'denied' });
  expect(pushSupport()).toBe('permission-denied');
});

test('Notification yoksa unsupported döner', () => {
  push = installPushMock({ missingNotification: true });
  expect(pushSupport()).toBe('unsupported');
});

test('PushManager yoksa unsupported döner', () => {
  push = installPushMock({ missingPushManager: true });
  expect(pushSupport()).toBe('unsupported');
});

test('iPhone ve standalone değilse ios-install döner', () => {
  push = installPushMock({ ios: true, standalone: false });
  expect(pushSupport()).toBe('ios-install');
});

test('iPhone ana ekrana eklenmişse ok döner', () => {
  push = installPushMock({ ios: true, standalone: true });
  expect(pushSupport()).toBe('ok');
});

test('sunucu yapılandırmasını okur', async () => {
  mockApi = installMockApi({
    'GET /api/notifications/config': { body: config },
  });

  expect(await fetchPushConfig()).toEqual(config);
});

test('config ağ hatasında ApiError fırlatır', async () => {
  mockApi = installMockApi({
    'GET /api/notifications/config': { networkError: true },
  });

  await expect(fetchPushConfig()).rejects.toBeInstanceOf(ApiError);
});

test('abone olurken userVisibleOnly ve applicationServerKey gönderir', async () => {
  push = installPushMock({ existing: false });

  await subscribePush('AQID');

  expect(push.subscribe).toHaveBeenCalledTimes(1);
  const options = push.subscribe.mock.calls[0]?.[0];
  expect(options?.userVisibleOnly).toBe(true);
  expect(options?.applicationServerKey).toBeInstanceOf(Uint8Array);
  expect(Array.from(options?.applicationServerKey as Uint8Array)).toEqual([1, 2, 3]);
});

test('var olan aboneliği yeniden oluşturmaz', async () => {
  push = installPushMock();

  const subscription = await subscribePush('AQID');

  expect(push.subscribe).not.toHaveBeenCalled();
  expect(subscription.endpoint).toBe(push.subscription.endpoint);
});

test('mevcut aboneliği döndürür', async () => {
  push = installPushMock();

  expect((await getPushSubscription())?.endpoint).toBe(push.subscription.endpoint);
});

test('PushManager yoksa abonelik okunmaz', async () => {
  push = installPushMock({ missingPushManager: true });

  expect(await getPushSubscription()).toBeNull();
});

test('abonelikten çıkar ve ikinci çağrıda tekrar denemez', async () => {
  push = installPushMock();

  expect(await unsubscribePush()).toBe(true);
  expect(push.subscription.unsubscribe).toHaveBeenCalledTimes(1);

  expect(await unsubscribePush()).toBe(true);
  expect(push.subscription.unsubscribe).toHaveBeenCalledTimes(1);
});

test('abonelik kaydını CSRF ile gönderir', async () => {
  mockApi = installMockApi({
    'POST /api/notifications/subscribe': { body: { ok: true } },
  });

  await registerPushSubscription({
    endpoint: 'https://push.example.test/subscription-1',
    hour: 20,
    examDate: '2027-06-19',
    csrfToken: 'csrf-token',
  });

  const [call] = mockApi.callsTo('POST', '/api/notifications/subscribe');
  expect(call.body).toEqual({
    endpoint: 'https://push.example.test/subscription-1',
    hour: 20,
    examDate: '2027-06-19',
  });
  expect(call.headers.get('X-CSRF-Token')).toBe('csrf-token');
});

test('abonelik silme isteğini CSRF ile gönderir', async () => {
  mockApi = installMockApi({
    'POST /api/notifications/unsubscribe': { body: { ok: true } },
  });

  await unregisterPushSubscription({
    endpoint: 'https://push.example.test/subscription-1',
    csrfToken: 'csrf-token',
  });

  const [call] = mockApi.callsTo('POST', '/api/notifications/unsubscribe');
  expect(call.body).toEqual({ endpoint: 'https://push.example.test/subscription-1' });
  expect(call.headers.get('X-CSRF-Token')).toBe('csrf-token');
});

test('önizleme bildirimini cihazda gösterir', async () => {
  push = installPushMock();

  await previewPushNotification(null);

  expect(push.showNotification).toHaveBeenCalledWith(
    'YKS geri sayımı',
    expect.objectContaining({
      body: "Sınav tarihini Ayarlar'dan güncelle.",
      tag: 'yks-daily-preview',
    }),
  );
});

test('push mock geri alınınca tarayıcı stub ları temizlenir', () => {
  const installed = installPushMock({ ios: true });

  expect('Notification' in window).toBe(true);
  expect('PushManager' in window).toBe(true);
  expect('serviceWorker' in navigator).toBe(true);
  expect(navigator.userAgent).toContain('iPhone');

  installed.restore();

  expect('Notification' in window).toBe(false);
  expect('PushManager' in window).toBe(false);
  expect('serviceWorker' in navigator).toBe(false);
  expect(navigator.userAgent).not.toContain('iPhone');
});

test('abonelik kaldırılamasa bile cihaz kaydını temizler', async () => {
  push = installPushMock();
  push.subscription.unsubscribe.mockRejectedValueOnce(new Error('iptal edilemedi'));
  await writeNotifyConfig({
    userId: 'test-user',
    examName: 'YKS 2027',
    examDate: '2027-06-19',
    updatedAt: new Date().toISOString(),
  });

  await teardownPush();

  expect(await readNotifyConfig()).toBeNull();
});

test('hizmet çalışanı 10 sn içinde hazır olmazsa abonelik beklemeyi bırakır', async () => {
  push = installPushMock();
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: new Promise(() => undefined) },
  });
  vi.useFakeTimers();

  const pending = unsubscribePush();
  const rejection = expect(pending).rejects.toThrow('service_worker_timeout');
  await vi.advanceTimersByTimeAsync(SERVICE_WORKER_READY_TIMEOUT_MS);

  await rejection;
});

test('abonelik zaman aşımına düşse de teardownPush kaydı siler', async () => {
  push = installPushMock();
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: new Promise(() => undefined) },
  });
  await writeNotifyConfig({
    userId: 'test-user',
    examName: 'YKS 2027',
    examDate: '2027-06-19',
    updatedAt: new Date().toISOString(),
  });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

  const pending = teardownPush();
  await vi.advanceTimersByTimeAsync(SERVICE_WORKER_READY_TIMEOUT_MS);
  await pending;

  expect(await readNotifyConfig()).toBeNull();
});
