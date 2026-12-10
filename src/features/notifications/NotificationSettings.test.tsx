import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { AuthProvider } from '@/app/AuthProvider';
import { SettingsProvider } from '@/app/SettingsProvider';
import { CURRICULUM } from '@/data/curriculum';
import { getSettings } from '@/db/repositories';
import { readNotifyConfig, writeNotifyConfig } from '@/features/notifications/notifyConfig';
import { seedOnboarded } from '@/test/fixtures';
import { installMockApi, type MockApi } from '@/test/mockApi';
import { installPushMock, type PushMock } from '@/test/pushMock';
import { TEST_AUTH_USER } from '@/test/renderApp';
import { NotificationSettings } from './NotificationSettings';

const CONFIG_ENABLED = {
  enabled: true,
  publicKey: 'B'.repeat(87),
  timezone: 'Europe/Istanbul',
};

const CONFIG_DISABLED = {
  enabled: false,
  publicKey: null,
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

function renderSettings() {
  return render(
    <AuthProvider
      initialAuth={{
        status: 'signedIn',
        user: TEST_AUTH_USER,
        csrfToken: 'test-csrf-token',
      }}
    >
      <SettingsProvider>
        <NotificationSettings />
      </SettingsProvider>
    </AuthProvider>,
  );
}

async function findToggle(): Promise<HTMLElement> {
  return screen.findByRole('checkbox', { name: 'Her gün sınav geri sayımı' });
}

test('varsayılan kapalıdır ve sunucu kapalıysa açıklama gösterir', async () => {
  mockApi = installMockApi({
    'GET /api/notifications/config': { body: CONFIG_DISABLED },
  });
  push = installPushMock();

  renderSettings();

  expect(await findToggle()).not.toBeChecked();
  expect(
    screen.getByText('Sunucuda bildirim yapılandırılmadı.'),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Bildirim saati')).toHaveValue('20');
});

test('boş VAPID anahtarı sunucuyu yapılandırılmamış sayar', async () => {
  mockApi = installMockApi({
    'GET /api/notifications/config': {
      body: { ...CONFIG_ENABLED, publicKey: '' },
    },
  });
  push = installPushMock();

  renderSettings();

  expect(await findToggle()).toBeDisabled();
  expect(
    screen.getByText('Sunucuda bildirim yapılandırılmadı.'),
  ).toBeInTheDocument();
});

test('izin verilince abone olur, cihaz kaydını yazar ve ayarı açar', async () => {
  mockApi = installMockApi({
    'GET /api/notifications/config': { body: CONFIG_ENABLED },
    'POST /api/notifications/subscribe': { body: { ok: true } },
  });
  push = installPushMock({ permission: 'granted', existing: false });

  renderSettings();
  await userEvent.click(await findToggle());

  await waitFor(async () => {
    expect((await getSettings()).notifyDailyEnabled).toBe(true);
  });
  expect(push.requestPermission).toHaveBeenCalledTimes(1);
  expect(push.subscribe).toHaveBeenCalled();
  expect(mockApi.callsTo('POST', '/api/notifications/subscribe')[0].body).toMatchObject({
    hour: 20,
    examDate: '2027-06-19',
  });
  expect(await readNotifyConfig()).toMatchObject({
    userId: TEST_AUTH_USER.id,
    examDate: '2027-06-19',
  });
  expect(
    screen.getByText("Bildirimler açık. Her gün 20:00'de bu cihaza gelir."),
  ).toBeInTheDocument();
});

test('izin verilmezse abone olmaz ve ayar kapalı kalır', async () => {
  mockApi = installMockApi({
    'GET /api/notifications/config': { body: CONFIG_ENABLED },
  });
  push = installPushMock({ permission: 'default', existing: false });
  push.requestPermission.mockResolvedValue('denied');

  renderSettings();
  await userEvent.click(await findToggle());

  expect(await screen.findByRole('alert')).toHaveTextContent('Bildirim izni verilmedi.');
  expect(push.subscribe).not.toHaveBeenCalled();
  expect((await getSettings()).notifyDailyEnabled).toBe(false);
  expect(mockApi.callsTo('POST', '/api/notifications/subscribe')).toHaveLength(0);
});

test('sunucu kaydı başarısız olursa abonelik geri alınır', async () => {
  mockApi = installMockApi({
    'GET /api/notifications/config': { body: CONFIG_ENABLED },
    'POST /api/notifications/subscribe': {
      status: 500,
      body: { error: { code: 'server_error', message: 'Sunucu hatası.' } },
    },
    'POST /api/notifications/unsubscribe': { body: { ok: true } },
  });
  push = installPushMock({ permission: 'granted', existing: false });

  renderSettings();
  await userEvent.click(await findToggle());

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Bildirim açılamadı. Lütfen tekrar dene.',
  );
  expect(push.subscription.unsubscribe).toHaveBeenCalledTimes(1);
  expect(
    mockApi.callsTo('POST', '/api/notifications/unsubscribe'),
  ).toHaveLength(1);
  expect(await readNotifyConfig()).toBeNull();
  expect((await getSettings()).notifyDailyEnabled).toBe(false);
});

test('desteklenmeyen tarayıcıda anahtar kapalıdır', async () => {
  mockApi = installMockApi({
    'GET /api/notifications/config': { body: CONFIG_ENABLED },
  });
  push = installPushMock({ missingNotification: true });

  renderSettings();

  expect(await findToggle()).toBeDisabled();
  expect(screen.getByText('Bu tarayıcı bildirimi desteklemiyor.')).toBeInTheDocument();
});

test('iPhone kurulmamışsa ana ekrana ekleme açıklaması gösterir', async () => {
  mockApi = installMockApi({
    'GET /api/notifications/config': { body: CONFIG_ENABLED },
  });
  push = installPushMock({ ios: true, standalone: false });

  renderSettings();

  expect(await findToggle()).toBeDisabled();
  expect(
    screen.getByText("iPhone'da bildirim için önce Paylaş → Ana Ekrana Ekle."),
  ).toBeInTheDocument();
});

test('izin tarayıcıda kapatılmışsa açıklama gösterir', async () => {
  mockApi = installMockApi({
    'GET /api/notifications/config': { body: CONFIG_ENABLED },
  });
  push = installPushMock({ permission: 'denied' });

  renderSettings();

  expect(await findToggle()).toBeDisabled();
  expect(
    screen.getByText('Bildirim izni tarayıcı ayarlarından kapatılmış.'),
  ).toBeInTheDocument();
});

test('config hatasında açık ayarı korur ve kapatmaya izin verir', async () => {
  await seedOnboarded(CURRICULUM, { notifyDailyEnabled: true });
  await writeNotifyConfig({
    userId: TEST_AUTH_USER.id,
    examName: 'YKS 2027',
    examDate: '2027-06-19',
    updatedAt: new Date().toISOString(),
  });
  mockApi = installMockApi({
    'GET /api/notifications/config': { networkError: true },
    'POST /api/notifications/unsubscribe': { body: { ok: true } },
  });
  push = installPushMock({ permission: 'granted' });

  renderSettings();

  const toggle = await findToggle();
  expect(toggle).toBeChecked();
  expect(
    await screen.findByText('Bildirim durumu kontrol edilemedi.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Tekrar dene' })).toBeInTheDocument();

  await userEvent.click(toggle);

  await waitFor(async () => {
    expect((await getSettings()).notifyDailyEnabled).toBe(false);
  });
  expect(push.subscription.unsubscribe).toHaveBeenCalledTimes(1);
  expect(
    mockApi.callsTo('POST', '/api/notifications/unsubscribe'),
  ).toHaveLength(1);
  expect(await readNotifyConfig()).toBeNull();
});

test('Tekrar dene config durumunu yeniden okur', async () => {
  let failing = true;
  mockApi = installMockApi({
    'GET /api/notifications/config': () =>
      failing ? { networkError: true } : { body: CONFIG_ENABLED },
  });
  push = installPushMock({ permission: 'granted' });

  renderSettings();

  expect(
    await screen.findByText('Bildirim durumu kontrol edilemedi.'),
  ).toBeInTheDocument();

  failing = false;
  await userEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));

  expect(await screen.findByText('Bildirimler kapalı.')).toBeInTheDocument();
  expect(mockApi.callsTo('GET', '/api/notifications/config')).toHaveLength(2);
});

test('saat seçimi cihaz ayarına yazılır', async () => {
  mockApi = installMockApi({
    'GET /api/notifications/config': { body: CONFIG_DISABLED },
  });
  push = installPushMock();

  renderSettings();
  await userEvent.selectOptions(await screen.findByLabelText('Bildirim saati'), '8');

  await waitFor(async () => {
    expect((await getSettings()).notifyDailyHour).toBe(8);
  });
});

test('örnek bildirim yalnızca cihazda gösterilir', async () => {
  await seedOnboarded(CURRICULUM, { notifyDailyEnabled: true });
  mockApi = installMockApi({
    'GET /api/notifications/config': { body: CONFIG_ENABLED },
  });
  push = installPushMock({ permission: 'granted' });

  renderSettings();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Örnek bildirim göster' }),
  );

  await waitFor(() => {
    expect(push?.showNotification).toHaveBeenCalledWith(
      'Zirve',
      expect.objectContaining({
        body: expect.stringMatching(
          /^YKS 2027 için \d+ gün kaldı\. Bugünkü planına bir göz at\.$/,
        ),
        tag: 'yks-daily-preview',
      }),
    );
  });
  expect(mockApi.callsTo('POST', '/api/notifications/subscribe')).toHaveLength(0);
});
