import { useEffect, useState } from 'react';
import { useAuth } from '@/app/AuthProvider';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/Button';

type Status = { connected: boolean; canAdd: boolean; resources?: boolean };

export function GeminiConnection() {
  const { csrfToken } = useAuth();
  const [state, setState] = useState<Status>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const address = window.location.origin + '/mcp';
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (csrfToken) void api.get<Status>('/api/mcp/connection')
        .then(data => { if (active) setState(data); })
        .catch(() => { if (active) setState(undefined); });
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => { active = false; window.removeEventListener('focus', refresh); };
  }, [csrfToken]);
  async function disconnect() {
    if (!csrfToken) return;
    setBusy(true);
    try {
      setState(await api.post<Status>('/api/mcp/disconnect', { all: true }, csrfToken));
      setNotice('Tüm Gemini bağlantıları kaldırıldı.');
    } catch { setNotice('Bağlantı kaldırılamadı. Tekrar dene.'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-3 rounded-xl bg-canvas p-3">
    <h3 className="font-semibold">{state?.connected ? 'Gemini bağlı' : 'Gemini’ye bağla'}</h3>
    <p>Gemini → Özelleştir → Bağlayıcılar → + Özel ekranına bu adresi yapıştır ve Zirve hesabınla izin ver.</p>
    <code className="block break-all select-all">{address}</code>
    <Button variant="secondary" size="sm" onClick={async () => {
      try { await navigator.clipboard.writeText(address); setNotice('MCP adresi kopyalandı.'); }
      catch { setNotice('Adresi seçip kopyalayabilirsin.'); }
    }}>MCP adresini kopyala</Button>
    {state?.connected && <>
      <p>{state.canAdd ? 'Okuma ve görev ekleme izni var.' : 'Yalnızca okuma izni var.'}</p>
      <p>{state.resources ? 'Kaynak paylaşımı açık.' : 'Kitap ve konu görevleri için Gemini’den yeniden bağlanıp görev ve kaynak izinlerini seç.'}</p>
      <Button variant="secondary" disabled={busy} onClick={() => void disconnect()}>Tüm Gemini bağlantılarını kaldır</Button>
    </>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
