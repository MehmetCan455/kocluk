import type { Result } from './import';

const lessons: Record<string, string> = {
  türkçe: 'turkce',
  matematik: 'matematik',
  'temel matematik': 'matematik',
  geometri: 'geometri',
  fizik: 'fizik',
  kimya: 'kimya',
  biyoloji: 'biyoloji',
  tarih: 'tarih',
  coğrafya: 'cografya',
  felsefe: 'felsefe',
  din: 'din-kulturu',
  edebiyat: 'edebiyat',
  'türk dili': 'edebiyat',
};
const tyt: Record<string, number> = {
  turkce: 40,
  matematik: 30,
  geometri: 10,
  fizik: 7,
  kimya: 7,
  biyoloji: 6,
  tarih: 5,
  cografya: 5,
  felsefe: 5,
  'din-kulturu': 5,
};

export function parseTable(text: string) {
  const input = text.normalize('NFC').replace(/[−–]/g, '-');
  const header = /Ders\s+Soru\s+Doğru\s+Yanlış\s+Boş\s+Net/i;
  const parts = input.split(header);
  if (parts.length > 2) throw Error('Bir seferde tek bir sonuç tablosu yapıştır.');
  const table = parts.at(-1)!.replace(/\s+/g, ' ').trim();
  const total =
    /(?:^| )Toplam\s*:?\s+(120|80)\s+(\d+)\s+(\d+)\s+(\d+)\s+(-?\d+(?:[.,]\d+)?)(?= |$)/i.exec(
      table,
    );
  if (!total) throw Error('Ders başlığından Toplam satırının sonuna kadar kopyala.');
  const type = total[1] === '120' ? 'TYT' : 'AYT';
  const prefix = type.toLowerCase() + '-';
  const [correct, wrong, blank, net] = total.slice(2).map((n) => Number(n.replace(',', '.')));
  if (correct + wrong + blank !== Number(total[1]) || correct - wrong / 4 !== net)
    throw Error('Soru toplamı veya net uyuşmuyor.');
  const name =
    parts.length === 2
      ? parts[0]
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter((s) => s.length > 3 && s.length <= 200 && s.toUpperCase().includes(type))
          .at(-1) || ''
      : '';
  const rows: Result['rows'] = [];
  // Okulizyon prints decimal class averages below the student's scores.
  const block = table.slice(0, total.index).trim();
  const records =
    /(.{1,95}?) (\d{1,3}) (\d{1,3})(?: -?\d+[.,]\d+)? (\d{1,3})(?: -?\d+[.,]\d+)? (\d{1,3}) (-?\d+(?:[.,]\d+)?)(?: -?\d+[.,]\d+)?(?: |$)/gy;
  let cursor = 0;
  while (cursor < block.length) {
    const match = records.exec(block);
    if (!match)
      throw Error('Ders satırları okunamadı. Sonuç tablosunu başlığıyla birlikte kopyala.');
    cursor = records.lastIndex;
    const label = match[1].toLocaleLowerCase('tr').replace(/^(tyt|ayt)\s*/, '');
    if (label.includes('toplam')) continue;
    const [count, d, y, b, score] = match.slice(2).map((n) => Number(n.replace(',', '.')));
    if (count !== d + y + b || d - y / 4 !== score)
      throw Error(match[1] + ' satırındaki sayılar uyuşmuyor.');
    let subject = lessons[Object.keys(lessons).find((k) => label.startsWith(k)) ?? ''];
    if (!subject) throw Error('Ders tanınmadı. ' + match[1]);
    if (label.includes('seçmeli')) {
      if (!d && !y) continue;
      const din = rows.findIndex((r) => r.key === prefix + 'din-kulturu' && !r.correct && !r.wrong);
      if (din >= 0) rows.splice(din, 1);
      subject = 'din-kulturu';
    }
    if (type === 'AYT') {
      if (subject === 'tarih' || subject === 'cografya')
        subject += label.includes('2') ? '-2' : '-1';
      if (subject === 'felsefe') subject = 'felsefe-grubu';
    }
    const key = prefix + subject;
    if (rows.some((r) => r.key === key)) throw Error('Aynı ders iki kez görünüyor.');
    rows.push({ key, correct: d, wrong: y, blank: b });
  }
  const sum = (key: 'correct' | 'wrong' | 'blank') => rows.reduce((n, r) => n + r[key], 0);
  if (!rows.length || sum('correct') !== correct || sum('wrong') !== wrong)
    throw Error('Ders toplamları uyuşmuyor. Tüm dersleri seçtiğinden emin ol.');
  const inferred: string[] = [];
  if (
    type === 'TYT' &&
    sum('blank') < blank &&
    rows.every((r) => r.correct + r.wrong + r.blank === tyt[r.key.slice(4)])
  ) {
    for (const [lesson, count] of Object.entries(tyt)) {
      const key = prefix + lesson;
      if (rows.some((r) => r.key === key)) continue;
      inferred.push(key);
      rows.push({ key, correct: 0, wrong: 0, blank: count });
    }
  }
  if (sum('blank') !== blank) throw Error('Boş soru sayısı uyuşmuyor.');
  const result: Result = { type, name, date: '', rows, correct, wrong, blank, net, shots: [] };
  return { result, inferred };
}
