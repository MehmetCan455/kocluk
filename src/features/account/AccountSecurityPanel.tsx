import { useState, type FormEvent } from 'react';
import { Download, KeyRound, ShieldCheck, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth, type AuthUser } from '@/app/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { authErrorMessage } from '@/features/auth/authError';
import { api } from '@/lib/api';
import { DeleteAccountModal } from './DeleteAccountModal';
import {
  inputClass,
  messageClass,
  type StatusMessage,
} from './AccountIdentityCard';

/**
 * Security and privacy settings (design §7.1, §11).
 *
 * The password change refreshes the provider because the server rotates the
 * CSRF token. The data export and the hard account deletion live here so the
 * whole security surface sits behind one tab.
 */

function exportFileName(): string {
  return `kocluk-hesap-${new Date().toISOString().slice(0, 10)}.json`;
}

export function AccountSecurityPanel() {
  const { csrfToken, refresh } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<StatusMessage | null>(null);

  const [exportBusy, setExportBusy] = useState(false);
  const [dataMessage, setDataMessage] = useState<StatusMessage | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (currentPassword === '') {
      setPasswordMessage({ tone: 'error', text: 'Mevcut şifreni gir.' });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordMessage({ tone: 'error', text: 'Yeni şifre en az 8 karakter olmalı.' });
      return;
    }
    if (newPassword !== repeatPassword) {
      setPasswordMessage({ tone: 'error', text: 'Yeni şifreler birbiriyle eşleşmiyor.' });
      return;
    }

    setPasswordBusy(true);
    setPasswordMessage(null);
    try {
      await api.post<{ user: AuthUser; csrfToken: string }>(
        '/api/auth/change-password',
        { currentPassword, newPassword },
        csrfToken ?? undefined,
      );
      setCurrentPassword('');
      setNewPassword('');
      setRepeatPassword('');
      setPasswordMessage({ tone: 'success', text: 'Şifren güncellendi.' });
      // The server rotated the CSRF token; refresh() picks up the new one
      // before the user can trigger another write.
      await refresh().catch(() => undefined);
    } catch (caught: unknown) {
      setPasswordMessage({
        tone: 'error',
        text: authErrorMessage(caught, 'Şifre değiştirilemedi. Lütfen tekrar dene.'),
      });
    } finally {
      setPasswordBusy(false);
    }
  }

  async function exportData() {
    setExportBusy(true);
    setDataMessage(null);
    try {
      const payload = await api.get<unknown>('/api/account/export');
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const { saveBlob } = await import('@/lib/zip');
      saveBlob(blob, exportFileName());
      setDataMessage({ tone: 'success', text: 'Verilerin indirildi.' });
    } catch (caught: unknown) {
      setDataMessage({
        tone: 'error',
        text: authErrorMessage(caught, 'Veriler indirilemedi. Lütfen tekrar dene.'),
      });
    } finally {
      setExportBusy(false);
    }
  }

  return (
    <>
      <Card className="space-y-5">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold">Şifre değiştir</h2>
        </div>
        <p className="text-sm text-muted">
          Diğer cihazlardaki oturumlar kapatılır; bu cihazda oturumun devam eder.
        </p>

        <form noValidate className="space-y-4" onSubmit={(event) => void changePassword(event)}>
          <Field label="Mevcut şifre" htmlFor="hesap-mevcut-sifre">
            <input
              id="hesap-mevcut-sifre"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Yeni şifre" htmlFor="hesap-yeni-sifre" hint="En az 8 karakter.">
            <input
              id="hesap-yeni-sifre"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              aria-describedby="hesap-yeni-sifre-hint"
              className={inputClass}
            />
          </Field>
          <Field label="Yeni şifre (tekrar)" htmlFor="hesap-yeni-sifre-tekrar">
            <input
              id="hesap-yeni-sifre-tekrar"
              type="password"
              autoComplete="new-password"
              value={repeatPassword}
              onChange={(event) => setRepeatPassword(event.target.value)}
              className={inputClass}
            />
          </Field>

          {passwordMessage ? (
            <p role="status" className={`text-sm ${messageClass(passwordMessage.tone)}`}>
              {passwordMessage.text}
            </p>
          ) : null}

          <Button type="submit" disabled={passwordBusy}>
            {passwordBusy ? 'Değiştiriliyor…' : 'Şifreyi değiştir'}
          </Button>
        </form>
      </Card>

      <Card className="space-y-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold">Veriler ve gizlilik</h2>
        </div>
        <p className="text-sm text-muted">
          KVKK kapsamında hesabındaki verileri JSON dosyası olarak indirebilir veya
          hesabını kalıcı olarak silebilirsin.
        </p>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void exportData()} disabled={exportBusy}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {exportBusy ? 'Hazırlanıyor…' : 'Verilerimi indir'}
          </Button>
          <Link
            to="/gizlilik"
            className="inline-flex min-h-11 items-center font-semibold text-[var(--accent)] underline"
          >
            Gizlilik ve KVKK aydınlatma metnini aç
          </Link>
        </div>

        {dataMessage ? (
          <p role="status" className={`text-sm ${messageClass(dataMessage.tone)}`}>
            {dataMessage.text}
          </p>
        ) : null}

        <div className="border-t border-line pt-4">
          <Button variant="danger" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Hesabımı sil
          </Button>
        </div>
      </Card>

      <DeleteAccountModal open={deleteOpen} onClose={() => setDeleteOpen(false)} />
    </>
  );
}
