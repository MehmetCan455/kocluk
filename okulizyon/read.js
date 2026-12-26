const ext = globalThis.browser ?? globalThis.chrome;
const page = new URL(location.href).searchParams.get('pg');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(read, ms = 10000) {
  const end = Date.now() + ms;
  do {
    const value = read();
    if (value) return value;
    await wait(150);
  } while (Date.now() < end);
  throw Error('Sayfa yüklenemedi.');
}
function cards() {
  return [...document.querySelectorAll('#sinavlardiv > *')].flatMap((card) => {
    const link = card.querySelector('a[href*="pg=yks"]');
    if (!link || link.origin !== location.origin) return [];
    const text = card.innerText.trim();
    const date = text.match(/\b(\d\d)\.(\d\d)\.(\d{4})\b/);
    const totals = text.match(/Toplam:\s*(\d+)\s+(\d+)\s+(-?[\d,\.]+)/i);
    if (!date || !totals) return [];
    return [
      {
        url: link.href,
        name: text.slice(0, date.index).trim(),
        date: date[3] + '-' + date[2] + '-' + date[1],
        correct: +totals[1],
        wrong: +totals[2],
        net: Number(totals[3].replace(',', '.')),
      },
    ];
  });
}
function subject(label, type) {
  const word = label.toLocaleLowerCase('tr').replace(/^(tyt|ayt)\s*/, '');
  const names = {
    türkçe: 'turkce',
    tarih: 'tarih',
    coğrafya: 'cografya',
    felsefe: 'felsefe',
    din: 'din-kulturu',
    matematik: 'matematik',
    'temel matematik': 'matematik',
    geometri: 'geometri',
    fizik: 'fizik',
    kimya: 'kimya',
    biyoloji: 'biyoloji',
    edebiyat: 'edebiyat',
    'türk dili': 'edebiyat',
  };
  let key = names[Object.keys(names).find((k) => word.startsWith(k))];
  if (!key) throw Error('Ders tanınmadı: ' + label);
  if (type === 'AYT') {
    if (['tarih', 'cografya'].includes(key)) key += word.includes('2') ? '-2' : '-1';
    if (key === 'felsefe') key = 'felsefe-grubu';
  }
  return type.toLowerCase() + '-' + key;
}
function detail() {
  const table = document.querySelector('#netler_table');
  if (!table) throw Error('Sonuç tablosu bulunamadı.');
  const type = /AYT/i.test(table.innerText) ? 'AYT' : 'TYT';
  const rows = [],
    questions = [];
  const tables = [...document.querySelectorAll('table')].filter((t) =>
    /Soru\s+Video\s+D\.C\./.test(t.innerText),
  );
  const source = [...table.rows]
    .slice(1)
    .map((r) => [...r.cells].map((c) => c.innerText.trim().split(/\s+/)[0]));
  const total = source.at(-1);
  let index = 0;
  const labels = [...table.rows].slice(1).map((r) => r.cells[0].innerText.trim());
  const elective = labels.findIndex((s) => /seçmeli/i.test(s));
  const useElective = elective >= 0 && +source[elective][2] + +source[elective][3] > 0;
  for (const [i, values] of source.entries()) {
    const label = labels[i];
    if (/toplam/i.test(label)) continue;
    const answers = tables[index++];
    if ((i === elective && !useElective) || (useElective && /^din/i.test(label))) continue;
    const key = subject(i === elective ? 'Din' : label, type);
    const [, count, correct, wrong, blank] = values.map(Number);
    if (count !== correct + wrong + blank) throw Error('Ders sayıları okunamadı: ' + label);
    rows.push({ key, correct, wrong, blank });
    if (!answers || answers.rows.length !== count + 1) continue;
    const candidates = [];
    for (const row of [...answers.rows].slice(1)) {
      const [n, cell, dc, oc, topic] = row.cells;
      const answer = dc?.innerText.trim(),
        given = oc?.innerText.trim().toUpperCase();
      if (!/^[ABCDE]$/.test(answer) || !/^[ABCDE]$/.test(given) || answer === given) continue;
      candidates.push({
        key,
        number: Number(n.innerText.trim()),
        answer,
        topic: topic?.innerText.trim() || '',
        button: cell.querySelector('[title="Çözüm videosu"]'),
      });
    }
    if (candidates.length === wrong && tables.length === labels.filter((s) => !/toplam/i.test(s)).length)
      questions.push(...candidates.filter((q) => q.button));
  }
  const name = [...document.querySelectorAll('a.text-gray-800.fw-bold.text-hover-primary.fs-5')]
    .map((a) => a.innerText.trim())
    .find((s) => /TYT|AYT/i.test(s));
  return {
    name,
    type,
    rows,
    questions,
    correct: +total[2],
    wrong: +total[3],
    blank: +total[4],
    net: Number(total[5].replace(',', '.')),
  };
}
let current = [];
async function read(message) {
  if (message.action === 'cards' && page === 'sinavsonuclari')
    return until(() => cards().length && cards());
  if (message.action === 'detail' && page === 'yks') {
    await until(() => document.querySelector('#netler_table')?.rows.length > 1);
    const { questions, ...result } = detail();
    current = questions;
    return {
      ...result,
      questions: questions.map(({ key, number, answer, topic }) => ({ key, number, answer, topic })),
    };
  }
  if (message.action === 'video' && current[message.index])
    return videoURL(current[message.index].button);
  throw Error('Okulizyon sayfası değişti.');
}
ext.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== ext.runtime.id || message.action === 'progress') return;
  read(message).then(respond, (e) => respond({ error: e.message }));
  return true;
});
