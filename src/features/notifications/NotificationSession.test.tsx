import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import { AuthProvider, useAuth } from '@/app/AuthProvider';
import { readNotifyConfig, writeNotifyConfig } from '@/features/notifications/notifyConfig';
import { installPushMock, type PushMock } from '@/test/pushMock';
import { TEST_AUTH_USER } from '@/test/renderApp';
import { NotificationSession } from './NotificationSession';

let push: PushMock | null = null;

afterEach(() => {
  push?.restore();
  push = null;
});

function SessionHarness() {
  const { signOutLocally } = useAuth();

  return (
    <>
      <NotificationSession />
      <button type="button" onClick={signOutLocally}>
        Oturumu kapat
      </button>
    </>
  );
}

async function seedDeviceRecord(): Promise<void> {
  await writeNotifyConfig({
    userId: TEST_AUTH_USER.id,
    examName: 'YKS 2027',
    examDate: '2027-06-19',
    updatedAt: new Date().toISOString(),
  });
}

test('çıkışta aboneliği ve zirve-notify kaydını temizler', async () => {
  await seedDeviceRecord();
  push = installPushMock({ permission: 'granted' });

  render(
    <AuthProvider
      initialAuth={{
        status: 'signedIn',
        user: TEST_AUTH_USER,
        csrfToken: 'test-csrf-token',
      }}
    >
      <SessionHarness />
    </AuthProvider>,
  );

  expect(push.subscription.unsubscribe).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole('button', { name: 'Oturumu kapat' }));

  await waitFor(() => {
    expect(push?.subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });
  expect(await readNotifyConfig()).toBeNull();
});

test('oturum kapalı açılışta cihaz kaydını temizler', async () => {
  await seedDeviceRecord();
  push = installPushMock({ permission: 'granted' });

  render(
    <AuthProvider initialAuth={{ status: 'signedOut', user: null }}>
      <NotificationSession />
    </AuthProvider>,
  );

  await waitFor(() => {
    expect(push?.subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });
  expect(await readNotifyConfig()).toBeNull();
});
