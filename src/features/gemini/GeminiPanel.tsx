import { studyLabel } from '@/domain/studyLabel';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { getActiveDb } from '@/db/db';
import { MAX_DRAFT_LENGTH, parseDraft, saveDraft, studySummary } from './drafts';
import { GeminiConnection } from './GeminiConnection';

const dateText = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString('tr-TR', {
  weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
});
const tracks = { tyt: 'TYT', sayisal: 'AYT Sayısal', ea: 'AYT Eşit Ağırlık', sozel: 'AYT Sözel' };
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
        <h2 className="text-base font-semibold">Yapay zekâ asistanları</h2>
        <Button size="sm" variant="ghost" disabled={busy} onClick={close}>Kapat</Button>
      </div>
      {!incoming && <>
      <p>Sonuç PDF’ini veya fotoğrafını kişisel bilgileri gizleyerek sohbete ekle. “Denememi kontrol et ve Zirve’ye kaydet” yaz. Kaydetmeden önce dersleri ve netleri doğrula.</p>
      {account && <GeminiConnection />}
      <details open={!incoming}>
        <summary className="cursor-pointer font-semibold">Beceriler ve bağlantı</summary>
        <p className="my-2">Bağlayıcı temel talimatları asistana otomatik iletir. Ayrı beceriler isteğe bağlıdır. Dosyaları Gemini’de Beceriler → Oluştur → Yükle bölümünden, diğer asistanlarda talimatları sohbete yapıştırarak kullanabilirsin.</p>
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
        <a href="https://chatgpt.com/" target="_blank" rel="noreferrer" className="underline">ChatGPT’yi aç ↗</a>
        <a href="https://claude.ai/new" target="_blank" rel="noreferrer" className="underline">Claude’u aç ↗</a>
        <a href="https://gemini.google.com/app" target="_blank" rel="noreferrer" className="underline">Gemini’yi aç ↗</a>
      </div>
      {summary && <>
        <textarea aria-label="Paylaşılacak deneme özeti" className="w-full rounded-xl bg-canvas p-3" rows={6}
          value={summary} onChange={e => setSummary(e.target.value)} />
        <Button variant="secondary" disabled={busy} onClick={() => void act(async () => {
          await navigator.clipboard.writeText(summary);
          setMessage('Özet kopyalandı. Asistan sohbetine yapıştırabilirsin.');
        })}>Özeti kopyala</Button>
      </>}
      </>}
      {!done && <>
        {!draft && !incoming && <label className="block font-semibold">Asistan taslağı
          <textarea className="mt-2 w-full rounded-xl border border-line bg-canvas p-3 font-mono text-sm font-normal"
            placeholder="Asistandan kopyaladığın taslağı yapıştır" rows={3} value={raw} maxLength={MAX_DRAFT_LENGTH}
            disabled={busy} onChange={e => { setRaw(e.target.value); setMessage(''); }} />
        </label>}
        {error && <p role="alert" className="text-danger">{error}</p>}
        {draft && <div className="space-y-3 break-words rounded-xl bg-canvas p-3">
          <strong>Önizleme · Henüz kaydedilmedi</strong>
          {draft.kind === 'plan' ? <>
            <h3 className="text-lg font-semibold">Çalışma programı · {draft.days.length} görev</h3>
            {[...draft.days].sort((a,b) => a.date.localeCompare(b.date)).map((d,i) =>
              <div key={i} className="rounded-xl border border-line bg-surface p-3">
                <div className="flex flex-wrap justify-between gap-1 text-xs text-muted">
                  <span>{dateText(d.date)}</span>
                  <span>{d.type === 'book' ? 'Soru bankası' : d.type === 'topic' ? 'Konu tekrarı' : 'Serbest görev'}</span>
                </div>
                <p className="mt-1"><strong>{d.subject}</strong><br />{d.task}</p>
              </div>)}
          </> : <>
            <h3 className="text-lg font-semibold">{draft.name}</h3>
            <p className="text-muted">{tracks[draft.track]} · {dateText(draft.date)}</p>
            <table className="w-full text-right tabular-nums">
              <thead><tr><th className="text-left">Ders</th><th>D</th><th>Y</th><th>B</th><th>Net</th></tr></thead>
              <tbody>{draft.rows.map(r => <tr key={r.subject} className="border-t border-line">
                <td className="py-2 text-left">{studyLabel(r.subject)}</td><td>{r.correct}</td><td>{r.wrong}</td>
                <td>{r.blank}</td><td>{(r.correct-r.wrong/4).toLocaleString('tr-TR')}</td>
              </tr>)}</tbody>
            </table>
            <strong>Toplam {draft.rows.reduce((s,r) => s + r.correct - r.wrong / 4, 0).toLocaleString('tr-TR')} net</strong>
          </>}
          <p className="text-xs text-muted">Açık olan Zirve hesabına eklenecek. Bağlantı taslağı içerir, paylaşma.</p>
          {!incoming && <Button variant="ghost" disabled={busy} onClick={() => { setRaw(''); setMessage(''); }}>Başka taslak seç</Button>}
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
