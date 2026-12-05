import { useEffect, useRef, useState, type FormEvent } from 'react';
import { UserRound } from 'lucide-react';
import { useAuth, type AuthUser } from '@/app/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { authErrorMessage } from '@/features/auth/authError';
import { api } from '@/lib/api';

/**
 * Account identity (design §7.1, §11).
 *
 * The e-mail is the login identity and is read-only; the display name is the
 * only editable account field. Every write uses the existing API client and
 * the provider's CSRF token.
 */

export interface StatusMessage {
  tone: 'success' | 'error';
  text: string;
}

export const inputClass =
  'min-h-11 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-fg placeholder:text-muted focus:border-[var(--accent)]';

export function messageClass(tone: StatusMessage['tone']): string {
  return tone === 'success' ? 'text-success' : 'text-danger';
}

export function AccountIdentityCard() {
  const { user, csrfToken, refresh } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const lastAccountName = useRef(user?.displayName ?? '');
  const [nameBusy, setNameBusy] = useState(false);
  const [nameMessage, setNameMessage] = useState<StatusMessage | null>(null);

  useEffect(() => {
    // Follow a provider refresh (e.g. after the display name was saved on
    // another device) without resetting a value the user is typing: the ref
    // makes the mount effect a no-op and only a real change overwrites.
    const next = user?.displayName ?? '';
    if (next !== lastAccountName.current) {
      lastAccountName.current = next;
      setDisplayName(next);
    }
  }, [user?.displayName]);

  if (!user) {
    return null;
  }

  async function saveDisplayName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = displayName.trim();
    if (next === '') {
      setNameMessage({ tone: 'error', text: 'Görünen ad boş olamaz.' });
      return;
    }

    setNameBusy(true);
    setNameMessage(null);
    try {
      await api.post<{ user: AuthUser }>(
        '/api/auth/update-profile',
        { displayName: next },
        csrfToken ?? undefined,
      );
      setDisplayName(next);
      setNameMessage({ tone: 'success', text: 'Görünen ad kaydedildi.' });
      // Keep the offline hint and the provider in sync.
      await refresh().catch(() => undefined);
    } catch (caught: unknown) {
      setNameMessage({
        tone: 'error',
        text: authErrorMessage(caught, 'Görünen ad kaydedilemedi. Lütfen tekrar dene.'),
      });
    } finally {
      setNameBusy(false);
    }
  }

  return (
    <Card className="space-y-5">
      <div className="flex items-center gap-2">
        <UserRound className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
        <h2 className="text-base font-semibold">Hesap</h2>
      </div>

      <form noValidate className="space-y-4" onSubmit={(event) => void saveDisplayName(event)}>
        <Field
          label="Hesap görünen adı"
          htmlFor="hesap-gorunen-ad"
          hint="Hesabında görünen ad. Uygulama selamlaması için Profil bölümündeki ad kullanılır."
        >
          <input
            id="hesap-gorunen-ad"
            type="text"
            autoComplete="name"
            maxLength={60}
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            aria-describedby="hesap-gorunen-ad-hint"
            className={inputClass}
          />
        </Field>

        <Field label="E-posta" htmlFor="hesap-eposta" hint="E-posta giriş kimliğindir, değiştirilemez.">
          <input
            id="hesap-eposta"
            type="email"
            value={user.email}
            readOnly
            disabled
            aria-describedby="hesap-eposta-hint"
            className={inputClass}
          />
        </Field>

        {nameMessage ? (
          <p role="status" className={`text-sm ${messageClass(nameMessage.tone)}`}>
            {nameMessage.text}
          </p>
        ) : null}

        <Button type="submit" disabled={nameBusy}>
          {nameBusy ? 'Kaydediliyor…' : 'Adı kaydet'}
        </Button>
      </form>
    </Card>
  );
}
