import { useEffect } from 'react';
import { useAuth } from '@/app/AuthProvider';
import { teardownPush } from './push';

/**
 * Keeps the device push state tied to the account session (design §7.2).
 *
 * Mounted under `AuthProvider` but outside `AuthGate`, so it also sees the
 * local sign-out that follows account deletion (`signOutLocally`). A signed-out
 * session must not leave the previous account's subscription or
 * `zirve-notify` record behind, otherwise switching accounts on the same
 * device could deliver the old user's notification.
 */
export function NotificationSession() {
  const { status, user } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (status === 'signedOut') {
      void teardownPush();
    }
  }, [status, userId]);

  return null;
}
