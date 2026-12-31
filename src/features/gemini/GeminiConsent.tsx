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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const callback = params.get('redirect_uri') ?? '';
  const chat = /^https:\/\/chatgpt\.com\/connector(?:_platform_oauth_redirect|\/oauth\/[A-Za-z0-9_-]{1,200})$/.test(callback);
  const claude = /^https:\/\/claude\.(?:ai|com)\/api\/mcp\/auth_callback$/.test(callback);
  const [provider, company] = chat ? ['ChatGPT', 'OpenAI'] : claude ? ['Claude', 'Anthropic'] : ['Gemini', 'Google'];
  const valid = chat || claude || /^https:\/\/oauth-redirect(?:-sandbox|-test)?\.googleusercontent\.com\/[ar]\/[A-Za-z0-9_.:-]{1,400}$/.test(callback);
  async function decide(allow: boolean) {
    if (!valid || !csrfToken || busy) return;
    setBusy(true);
    try {
      const { redirect } = await api.post<{redirect: string}>('/api/mcp/consent',
        { ...Object.fromEntries(params), canAdd, resources: canAdd, studyActions: canAdd, planEdits: canAdd, allow }, csrfToken);
      const url = new URL(redirect);
      if (url.origin + url.pathname !== callback || url.username || url.password) throw new Error();
      window.location.replace(url.href);
    } catch {
      setError('Bağlantı tamamlanamadı. Sohbette yeni bir bağlantı başlat.');
      setBusy(false);
    }
  }

  if (window.self !== window.top) return <p>Bağlantıyı yeni bir sekmede aç.</p>;
  if (!valid) return <p>Bağlantı adresi geçersiz. Uygulamadan yeniden başlat.</p>;
  return (
    <main className="min-h-dvh bg-canvas flex items-center justify-center p-4 text-fg">
      <Card className="w-full max-w-lg space-y-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Zirve Akademi · {provider}</p>
        <h1 className="text-xl font-semibold">Zirve hesabını {provider} ile bağla</h1>
        <p className="break-words font-medium">{user?.email}</p>
        <p>Yalnızca bağlantıyı kendin başlattıysan izin ver. {company} şu verileri okuyabilir.</p>
        <div className="flex gap-3"><ChartNoAxesCombined className="shrink-0" aria-hidden />Son beş denemenin tarihleri ve ders bazında eşitlenmiş sonuçları</div>
        <div className="flex gap-3"><CalendarDays className="shrink-0" aria-hidden />İstenen haftanın görevleri, ders adları, sayfaları ve tamamlanma durumu</div>
        <label className="flex items-start gap-3 rounded-xl border border-line p-3">
          <input className="mt-1 h-5 w-5 shrink-0" type="checkbox" checked={canAdd} disabled={busy}
            onChange={e => setCanAdd(e.target.checked)} />
          <span className="space-y-1">
            <strong className="block">Kayıt ekleyebilsin ve programımı düzenleyebilsin</strong>
            <span className="block text-sm text-muted">Ayrıca deneme geçmişimi, konularımı, aktif kitaplarımı, sınav tarihimi ve ilerlememi okuyabilir. Deneme, görev ve sayfa ekleyebilir, görevleri ve konuları tamamlandı işaretleyebilir. Görevleri taşıyabilir, silebilir ve tamamlanmayı geri alabilir. Zirve tekrar onay sormaz. Notlarım ve fotoğraflarım paylaşılmaz.</span>
          </span>
        </label>
        <p className="text-sm font-medium">{canAdd ? 'Okuma, kayıt ekleme ve program düzenleme açık' : 'Yalnızca okuma'}</p>
        <p className="text-sm text-muted">İzni Ayarlar → Hesap → Yapay zekâ asistanları bölümünden kaldırabilirsin. Son kullanımdan itibaren 30 gün geçerlidir.</p>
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
