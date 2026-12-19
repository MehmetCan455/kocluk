import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChartNoAxesCombined } from 'lucide-react';
import { useAuth } from '@/app/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { api } from '@/lib/api';

export function GeminiConsent() {
  const { user, csrfToken, status } = useAuth();
  const [params] = useSearchParams();
  const [canAdd, setCanAdd] = useState(false);
  const [resources, setResources] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const callback = params.get('redirect_uri') ?? '';
  async function decide(allow: boolean) {
    if (!csrfToken || busy) return;
    setBusy(true);
    try {
      const { redirect } = await api.post<{redirect: string}>('/api/mcp/consent',
        { ...Object.fromEntries(params), canAdd, resources: canAdd && resources, allow }, csrfToken);
      const url = new URL(redirect);
      if (url.protocol !== 'https:' || url.origin + url.pathname !== callback ||
        !/^oauth-redirect(?:-sandbox|-test)?\.googleusercontent\.com$/.test(url.hostname)) throw new Error();
      window.location.replace(url.href);
    } catch {
      setError('Bağlantı tamamlanamadı. Gemini’de yeni bir bağlantı başlat.');
      setBusy(false);
    }
  }

  if (window.self !== window.top) return <p>Bağlantıyı yeni bir sekmede aç.</p>;
  return (
    <main className="min-h-dvh bg-canvas flex items-center justify-center p-4 text-fg">
      <Card className="w-full max-w-lg space-y-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Zirve Akademi · Gemini</p>
        <h1 className="text-xl font-semibold">Gemini’yi Zirve hesabına bağla</h1>
        <p className="break-words font-medium">{user?.email}</p>
        <p>Yalnızca bu isteği kendi Gemini hesabından başlattıysan izin ver. Google şu bilgileri alabilecek.</p>
        <div className="flex gap-3"><ChartNoAxesCombined className="shrink-0" aria-hidden />Son beş denemenin tarihleri ve ders bazında eşitlenmiş sonuçları</div>
        <div className="flex gap-3"><CalendarDays className="shrink-0" aria-hidden />İstenen haftanın görevleri, ders adları, sayfaları ve tamamlanma durumu</div>
        <label className="flex items-start gap-3 rounded-xl border border-line p-3">
          <input className="mt-1 h-5 w-5 shrink-0" type="checkbox" checked={canAdd} disabled={busy}
            onChange={e => setCanAdd(e.target.checked)} />
          <span>Gemini programıma doğrudan yeni görevler de ekleyebilsin.
            <span className="block text-sm text-muted">İsteğe bağlı. Eklenen görevler ayrıca Zirve onayı beklemez. Mevcut kayıtlar değiştirilemez veya silinemez.</span>
          </span>
        </label>
        {canAdd && <label className="flex items-start gap-3 rounded-xl border border-line p-3">
          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={resources} disabled={busy}
            onChange={e => setResources(e.target.checked)} />
          <span>Kitap ve konu görevleri için kaynaklarımı paylaş.
            <span className="block text-sm text-muted">Gemini, eşitlenen konu adlarını, aktif kitaplarımı, sayfa sayılarını ve son beş branş denememi ayrıca okuyabilir. Fotoğraflar ve notlar paylaşılmaz.</span>
          </span>
        </label>}
        <p className="text-sm text-muted">İzni Ayarlar → Hesap → Gemini ile çalış bölümünden kaldırabilirsin. Son kullanımdan itibaren 30 gün geçerlidir.</p>
        <details className="text-xs text-muted break-all"><summary>Bağlantı hedefi</summary>{callback}</details>
        {status !== 'signedIn' || !csrfToken ? <p>Bağlantı için çevrimiçi olmalısın. <Link to="/">Zirve’ye dön</Link></p> :
          <div className="flex flex-wrap gap-3">
            <Button disabled={busy} onClick={() => void decide(true)}>İzin ver ve bağla</Button>
            <Button variant="secondary" disabled={busy} onClick={() => void decide(false)}>Reddet</Button>
          </div>}
        {error && <p role="alert" className="text-danger">{error}</p>}
      </Card>
    </main>
  );
}
