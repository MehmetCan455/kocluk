import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/app/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { authErrorMessage } from '@/features/auth/authError';

/**
 * Sign-out card (design §7.1). Signing out keeps the device data; the provider
 * clears the session and the offline hint.
 */
export function AccountSessionCard() {
  const { logout } = useAuth();
  const [logoutMessage, setLogoutMessage] = useState<string | null>(null);

  async function signOut() {
    setLogoutMessage(null);
    try {
      await logout();
    } catch (caught: unknown) {
      setLogoutMessage(authErrorMessage(caught, 'Çıkış yapılamadı. Lütfen tekrar dene.'));
    }
  }

  return (
    <Card className="space-y-4">
      <div className="flex items-center gap-2">
        <LogOut className="h-5 w-5 text-muted" aria-hidden="true" />
        <h2 className="text-base font-semibold">Oturum</h2>
      </div>
      <p className="text-sm text-muted">
        Çıkış yaptığında bu cihazdaki veriler silinmez; tekrar giriş yapabilirsin.
      </p>
      {logoutMessage ? (
        <p role="alert" className="text-sm text-danger">
          {logoutMessage}
        </p>
      ) : null}
      <Button variant="secondary" onClick={() => void signOut()}>
        Çıkış yap
      </Button>
    </Card>
  );
}
