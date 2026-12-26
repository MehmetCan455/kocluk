import { useState } from 'react';
import { ClipboardPaste } from 'lucide-react';
import { useSyncOptional } from '@/app/SyncProvider';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { activeUserId } from '@/db/dbManager';
import { CURRICULUM } from '@/data/curriculum';
import { isValidDateString } from '@/lib/date';
import { importResult } from './import';
import { parseTable } from './paste';

const field =
  'mt-1 block w-full min-w-0 rounded-xl border border-line bg-raised p-3 text-base text-fg';
export function PasteExam() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
        Okulizyon’dan yapıştır
      </Button>
      {open && <PasteDialog close={() => setOpen(false)} />}
    </>
  );
}

function PasteDialog({ close }: { close: () => void }) {
  const sync = useSyncOptional();
  const [account] = useState(() => activeUserId());
  const [raw, setRaw] = useState('');
  const [preview, setPreview] = useState<ReturnType<typeof parseTable>>();
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const result = preview?.result;
  function read() {
    try {
      const parsed = parseTable(raw);
      setPreview(parsed);
      setName(parsed.result.name);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function save() {
    if (!result || busy || !name.trim() || !isValidDateString(date)) return;
    setBusy(true);
    setError('');
    try {
      const active = () => !!account && activeUserId() === account;
      const write = () => importResult({ ...result, name: name.trim(), date }, active);
      if (!active()) throw Error('Zirve hesabına yeniden giriş yap.');
      const saved = await navigator.locks.request('zirve-okulizyon', write);
      setDone(
        saved.duplicate ? 'Bu deneme zaten kayıtlı. İkinci kez eklenmedi.' : 'Deneme kaydedildi.',
      );
      void sync?.syncNow().catch(() => setError('Eşitleme bekliyor. Bağlantını kontrol et.'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={() => {
        if (!busy) close();
      }}
      title="Okulizyon’dan yapıştır"
    >
      {done ? (
        <>
          <p role="status">{done}</p>
          <Button onClick={close}>Denemelere dön</Button>
        </>
      ) : !result ? (
        <>
          <p className="text-sm leading-relaxed">
            Okulizyon’da denemeyi aç. Ders tablosunu <strong>Ders</strong> başlığından son{' '}
            <strong>Toplam</strong> satırına kadar kopyalayıp buraya yapıştır.
          </p>
          <textarea
            className={field}
            rows={5}
            aria-label="Sonuç tablosu"
            placeholder="Ders   Soru   Doğru   Yanlış   Boş   Net"
            value={raw}
            maxLength={100000}
            onChange={(e) => {
              setRaw(e.target.value);
              setError('');
            }}
          />
          <p className="text-sm text-muted">
            Metin cihazında okunur. Onayladığında sadece deneme bilgileri kaydedilir. Video
            görsellerini ayrıca ekleyebilirsin.
          </p>
          <Button className="w-full" disabled={!raw.trim()} onClick={read}>
            Sonuçları kontrol et
          </Button>
        </>
      ) : (
        <>
          <p className="font-semibold text-[var(--accent)]">
            {result.type} · {result.net.toLocaleString('tr-TR')} net · {result.correct} doğru ·{' '}
            {result.wrong} yanlış · {result.blank} boş
          </p>
          <label className="block text-sm">
            Deneme adı
            <input
              className={field}
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            Deneme tarihi
            <input
              type="date"
              className={field}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <table className="w-full text-right text-sm">
            <thead>
              <tr>
                <th className="text-left">Ders</th>
                <th>Doğru</th>
                <th>Yanlış</th>
                <th>Boş</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((r) => (
                <tr key={r.key} className="border-t border-line">
                  <td className="py-1 text-left">
                    {CURRICULUM.subjects.find((s) => s.seedKey === r.key)?.name}
                    {preview.inferred.includes(r.key) ? ' *' : ''}
                  </td>
                  <td>{r.correct}</td>
                  <td>{r.wrong}</td>
                  <td>{r.blank}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!!preview.inferred.length && (
            <p className="text-sm text-muted">
              * Tabloda yer almayan bu dersler toplam boş sayısına göre tamamlandı.
            </p>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setPreview(undefined);
                setError('');
              }}
            >
              Geri
            </Button>
            <Button disabled={busy || !name.trim() || !isValidDateString(date)} onClick={save}>
              Denemeyi kaydet
            </Button>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
