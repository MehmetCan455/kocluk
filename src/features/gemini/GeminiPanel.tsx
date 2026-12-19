import { studyLabel } from '@/domain/studyLabel';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { getActiveDb } from '@/db/db';
import { parseDraft, saveDraft, studySummary } from './drafts';
import { GeminiConnection } from './GeminiConnection';

const skills = { analiz: 'Net analizi', program: 'Çalışma programı', deneme: 'Deneme aktarımı', soru: 'Soru çözümü' };

export default function GeminiPanel({ incoming, close, account }: { incoming: string | null; close: () => void; account?: boolean }) {
  const [db] = useState(() => getActiveDb());
  const [raw, setRaw] = useState(incoming ?? '');
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);
  let draft: ReturnType<typeof parseDraft> | undefined;
  let error = '';
  if (raw.trim()) {
    try { draft = parseDraft(raw); }
    catch (e) { error = (e as Error).message; }
  }

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'İşlem tamamlanamadı.'); }
    finally { setBusy(false); }
  }

  return (
    <Card className="space-y-4 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Gemini ile çalış</h2>
        <Button size="sm" variant="ghost" disabled={busy} onClick={close}>Kapat</Button>
      </div>
      <p>Gemini kendi hesabının kotasını kullanır. Bağlantı verdiğinde eşitlenen deneme sonuçlarına ve görevlerine erişebilir.</p>
      {account && <GeminiConnection />}
      <details open={!incoming}>
        <summary className="cursor-pointer font-semibold">Beceriler ve bağlantı</summary>
        <p className="my-2">Bağlayıcı temel talimatları Gemini’ye otomatik iletir. Ayrı beceriler isteğe bağlıdır. Dosyaları Gemini’de Beceriler → Oluştur → Yükle bölümünden ekleyebilirsin.</p>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(skills).map(([id, name]) => (
            <a className="rounded-xl border border-line p-3 underline" key={id}
              href={'/gemini/zirve-' + id + '/SKILL.md'} download="SKILL.md">{name}</a>
          ))}
        </div>
        <p className="text-muted">Özel bağlayıcı yoksa taslakları aşağıya yapıştırarak da aktarabilirsin.</p>
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" disabled={busy} onClick={() => void act(async () => {
          const result = await studySummary(db);
          if (getActiveDb() === db) setSummary(result);
        })}>Son 5 denemeyi özetle</Button>
        <a href="https://gemini.google.com/app" target="_blank" rel="noreferrer" className="underline">Gemini’yi aç ↗</a>
      </div>
      {summary && <>
        <textarea aria-label="Paylaşılacak deneme özeti" className="w-full rounded-xl bg-canvas p-3" rows={6}
          value={summary} onChange={e => setSummary(e.target.value)} />
        <Button variant="secondary" disabled={busy} onClick={() => void act(async () => {
          await navigator.clipboard.writeText(summary);
          setMessage('Özet kopyalandı. Gemini sohbetine yapıştırabilirsin.');
        })}>Özeti kopyala</Button>
      </>}
      {!done && <>
        <label className="block font-semibold">Gemini taslağı
          <textarea className="mt-2 w-full rounded-xl border border-line bg-canvas p-3 font-mono text-sm font-normal"
            placeholder="JSON taslağını buraya yapıştır" rows={3} value={raw} maxLength={12000}
            disabled={busy} onChange={e => { setRaw(e.target.value); setMessage(''); }} />
        </label>
        {error && <p role="alert" className="text-danger">{error}</p>}
        {draft && <div className="space-y-3 break-words rounded-xl bg-canvas p-3">
          <strong>Önizleme · Henüz kaydedilmedi</strong>
          {draft.kind === 'plan' ? draft.days.map((d,i) =>
            <p key={i}>{d.date} · {d.subject}<br />{d.task}</p>) : <>
            <p>{draft.name} · {draft.date} · {draft.track}</p>
            {draft.rows.map(r => <p key={r.subject}>{studyLabel(r.subject)} · {r.correct} D / {r.wrong} Y / {r.blank} B</p>)}
            <strong>Toplam {draft.rows.reduce((s,r) => s + r.correct - r.wrong / 4, 0)} net</strong>
          </>}
          <p>Bu taslağı açık olan Zirve hesabına eklemeden önce kontrol et. Taslak bağlantısı içeriği taşır, paylaşma.</p>
          <Button disabled={busy} onClick={() => void act(async () => {
            if (!draft) return;
            await saveDraft(db, draft);
            setDone(true);
            setMessage(draft.kind === 'exam' ? 'Deneme kaydedildi.' : 'Görevler programına eklendi.');
          })}>Onayla ve kaydet</Button>
        </div>}
      </>}
      {message && <p role="status">{message}</p>}
    </Card>
  );
}
