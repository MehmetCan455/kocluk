import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CURRICULUM } from '@/data/curriculum';
import { getSettings } from '@/db/repositories';
import { readNotifyConfig, writeNotifyConfig } from '@/features/notifications/notifyConfig';
import { seedOnboarded } from '@/test/fixtures';
import {
  installMockApi,
  type MockApi,
  type MockApiCall,
  type MockApiReply,
} from '@/test/mockApi';
import { installPushMock, type PushMock } from '@/test/pushMock';
import { TEST_AUTH_USER, renderApp } from '@/test/renderApp';

const ENABLED_CONFIG = {
  enabled: true,
  publicKey: 'B'.repeat(87),
  timezone: 'Europe/Istanbul',
};

let mockApi: MockApi | null = null;
let push: PushMock | null = null;

afterEach(() => {
  mockApi?.restore();
  push?.restore();
  mockApi = null;
  push = null;
  vi.useRealTimers();
});

function syncRoutes(extra: Record<string, MockApiReply> = {}): Record<string, MockApiReply> {
  return {
    'GET /api/sync/pull': { body: { changes: [], nextCursor: 0, hasMore: false } },
    'GET /api/sync/status': {
      body: {
        hasData: false,
        hasUserData: false,
        counts: {},
        cursor: 0,
        serverTime: new Date().toISOString(),
      },
    },
    'POST /api/sync/push': (call: MockApiCall) => {
      const body = call.body as { changes?: unknown[] } | null;
      return {
        body: {
          results: (body?.changes ?? []).map(() => ({ status: 'applied', row: null })),
          serverTime: new Date().toISOString(),
        },
      };
    },
    'GET /api/notifications/config': { body: ENABLED_CONFIG },
    'POST /api/notifications/subscribe': { body: { ok: true } },
    ...extra,
  };
}

test('açık ayarda aboneliği ve sunucu kaydını tazeler', async () => {
  await seedOnboarded(CURRICULUM, {
    notifyDailyEnabled: true,
    notifyDailyHour: 20,
  });
  mockApi = installMockApi(syncRoutes());
  push = installPushMock({ permission: 'granted', existing: false });

  renderApp('/ayarlar');

  await waitFor(() => {
    expect(
      mockApi?.callsTo('POST', '/api/notifications/subscribe'),
    ).toHaveLength(1);
  });
  expect(push.subscribe).toHaveBeenCalledTimes(1);
  expect(
    mockApi.callsTo('POST', '/api/notifications/subscribe')[0].body,
  ).toMatchObject({ hour: 20, examDate: '2027-06-19' });
  expect(await readNotifyConfig()).toMatchObject({
    userId: TEST_AUTH_USER.id,
    examDate: '2027-06-19',
  });
});

test('sınav tarihi değişince 2 sn sonra sunucuya yazar', async () => {
  await seedOnboarded(CURRICULUM, { notifyDailyEnabled: true });
  mockApi = installMockApi(syncRoutes());
  push = installPushMock({ permission: 'granted' });

  renderApp('/ayarlar');

  await waitFor(() => {
    expect(
      mockApi?.callsTo('POST', '/api/notifications/subscribe'),
    ).toHaveLength(1);
  });

  fireEvent.change(await screen.findByLabelText('Sınav tarihi'), {
    target: { value: '2027-06-20' },
  });

  await waitFor(
    () => {
      expect(
        mockApi?.callsTo('POST', '/api/notifications/subscribe').at(-1)?.body,
      ).toMatchObject({ examDate: '2027-06-20' });
    },
    { timeout: 4_000 },
  );
  expect(
    mockApi.callsTo('POST', '/api/notifications/subscribe'),
  ).toHaveLength(2);
  expect(await readNotifyConfig()).toMatchObject({ examDate: '2027-06-20' });
});

test('izin düşünce ayarı kapatır ve aboneliği kaldırır', async () => {
  await seedOnboarded(CURRICULUM, { notifyDailyEnabled: true });
  mockApi = installMockApi(syncRoutes());
  push = installPushMock({ permission: 'denied' });
  await writeNotifyConfig({
    userId: TEST_AUTH_USER.id,
    examName: 'YKS 2027',
    examDate: '2027-06-19',
    updatedAt: new Date().toISOString(),
  });

  renderApp('/ayarlar');

  await waitFor(async () => {
    expect((await getSettings()).notifyDailyEnabled).toBe(false);
  });
  await waitFor(() => {
    expect(push?.subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });
  expect(await readNotifyConfig()).toBeNull();
});

test('config okunamazsa yerel ayarı kapatmaz', async () => {
  await seedOnboarded(CURRICULUM, { notifyDailyEnabled: true });
  mockApi = installMockApi(
    syncRoutes({ 'GET /api/notifications/config': { networkError: true } }),
  );
  push = installPushMock({ permission: 'granted' });

  renderApp('/ayarlar');

  await waitFor(() => {
    expect(mockApi?.callsTo('GET', '/api/notifications/config')).toHaveLength(1);
  });
  expect((await getSettings()).notifyDailyEnabled).toBe(true);
  expect(
    mockApi.callsTo('POST', '/api/notifications/subscribe'),
  ).toHaveLength(0);
});

test('başka hesabın cihaz kaydını temizler ve yeniden abone olur', async () => {
  await seedOnboarded(CURRICULUM, { notifyDailyEnabled: true });
  mockApi = installMockApi(syncRoutes());
  push = installPushMock({ permission: 'granted' });
  await writeNotifyConfig({
    userId: 'baska-hesap',
    examName: 'Eski Sınav',
    examDate: '2027-01-01',
    updatedAt: new Date().toISOString(),
  });

  renderApp('/ayarlar');

  await waitFor(() => {
    expect(push?.subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });
  await waitFor(async () => {
    expect((await readNotifyConfig())?.userId).toBe(TEST_AUTH_USER.id);
  });
  expect(
    mockApi.callsTo('POST', '/api/notifications/subscribe'),
  ).toHaveLength(1);
});

test('kapalı ayarda mevcut aboneliği ve kaydı kaldırır', async () => {
  await seedOnboarded(CURRICULUM);
  mockApi = installMockApi(syncRoutes());
  push = installPushMock({ permission: 'granted' });
  await writeNotifyConfig({
    userId: TEST_AUTH_USER.id,
    examName: 'YKS 2027',
    examDate: '2027-06-19',
    updatedAt: new Date().toISOString(),
  });

  renderApp('/ayarlar');

  await waitFor(() => {
    expect(push?.subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });
  expect(await readNotifyConfig()).toBeNull();
  expect(
    mockApi.callsTo('POST', '/api/notifications/subscribe'),
  ).toHaveLength(0);
});
