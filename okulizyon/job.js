const ext = globalThis.browser ?? globalThis.chrome;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const send = (tab, message) => ext.tabs.sendMessage(tab, message);
const list = 'https://okulizyon.com/app2/ogrenci/?pg=sinavsonuclari';
// Brave can defer video metadata until the extension tab becomes visible.
async function waitForVideoTab() {
  while (document.hidden) {
    await new Promise((resolve) =>
      document.addEventListener('visibilitychange', resolve, { once: true }),
    );
  }
}
async function connect(tab, action) {
  for (let n = 0; n < 18; n++) {
    const response = await send(tab, { action }).catch(() => null);
    if (response && !response.error) return response;
    if (response?.error && action !== 'ready') throw Error(response.error);
    await sleep(500);
  }
  throw Error(
    action === 'ready'
      ? 'Zirve’de oturum aç ve güncel siteyi kullanarak tekrar dene.'
      : 'Okulizyon sayfası açılamadı.',
  );
}
async function temporary(url, fn) {
  const { id } = await ext.tabs.create({ url, active: false });
  try {
    return await fn(id);
  } finally {
    await ext.tabs.remove(id).catch(() => {});
  }
}
function match(result, card) {
  return (
    result.correct === card.correct &&
    result.wrong === card.wrong &&
    result.net === card.net &&
    (!result.name || result.name === card.name)
  );
}
// Okulizyon may omit entirely unanswered TYT sections from the subject table.
function completeBlanks(result) {
  const { type, rows, correct, wrong, blank } = result;
  const total = (field) => rows.reduce((sum, row) => sum + row[field], 0);
  if (type !== 'TYT' || correct + wrong + blank !== 120 ||
      total('correct') !== correct || total('wrong') !== wrong || total('blank') >= blank) return;
  const counts = {
    turkce: 40, tarih: 5, cografya: 5, felsefe: 5, 'din-kulturu': 5,
    matematik: 30, geometri: 10, fizik: 7, kimya: 7, biyoloji: 6,
  };
  const missing = new Map(Object.entries(counts).map(([name, count]) => ['tyt-' + name, count]));
  for (const row of rows) {
    if (missing.get(row.key) !== row.correct + row.wrong + row.blank) return;
    missing.delete(row.key);
  }
  if ([...missing.values()].reduce((a, b) => a + b, 0) !== blank - total('blank')) return;
  for (const [key, count] of missing) rows.push({ key, correct: 0, wrong: 0, blank: count });
}
async function run() {
  const job = await ext.runtime.sendMessage({ action: 'claim', id: location.hash.slice(1) });
  if (!job) throw Error('Aktarımı Okulizyon’dan yeniden başlat.');
  const lines = [];
  let success = 0;
  async function status(message, done = false) {
    const text = [...lines, message].join('\n');
    document.querySelector('#status').textContent = text;
    await send(job.source, { action: 'progress', text, done }).catch(() => {});
  }
  try {
    await status('Zirve hesabı kontrol ediliyor…');
    const target = await ext.tabs.create({
      url: 'https://zirveacademy.com/#/denemeler',
      active: false,
    });
    const { token } = await connect(target.id, 'ready');
    let selection = job.selection;
    if (!selection) {
      const detail = await connect(job.source, 'detail');
      const cards = await temporary(list, (id) => connect(id, 'cards'));
      const candidates = cards.filter((c) => match(detail, c));
      if (candidates.length !== 1) throw Error('Tarih eşleşmedi. Listeden bu denemeyi seçerek aktar.');
      selection = candidates;
    }
    for (const [i, card] of selection.entries()) {
      try {
        const url = new URL(card.url);
        if (
          url.origin !== 'https://okulizyon.com' ||
          url.pathname !== '/app2/ogrenci/' ||
          url.searchParams.get('pg') !== 'yks'
        )
          throw Error('Bağlantı geçersiz.');
        const prefix = i + 1 + '/' + selection.length + ' · ' + card.name;
        await status(prefix + ' okunuyor…');
        await temporary(card.url, async (tab) => {
          const { questions, ...result } = await connect(tab, 'detail');
          if (!match(result, card)) throw Error('Liste ve detay eşleşmedi.');
          completeBlanks(result);
          const shots = [];
          let issue = '';
          let size = 0;
          for (const [index, q] of questions.entries()) {
            if (document.hidden) {
              await status('Devam etmek için Zirve aktarımı sekmesine dön.');
              await waitForVideoTab();
            }
            await status(prefix + ' · Video ' + (index + 1) + '/' + questions.length +
              ' · ' + shots.length + ' görsel hazır' + issue);
            try {
              const video = await send(tab, { action: 'video', index });
              if (!video?.url) throw Error('Video açılamadı.');
              await waitForVideoTab();
              const image = await capture(video.url);
              if (image && size + image.length < 48000000) {
                shots.push({ ...q, image });
                size += image.length;
              } else throw Error('Görsel sınırı aşıldı.');
            } catch (e) {
              issue = '\nSoru ' + q.number + ' · ' + (e.message || 'Video okunamadı.').slice(0, 90);
            }
          }
          const saved = await send(target.id, {
            action: 'save',
            token,
            payload: { ...result, name: card.name, date: card.date, shots },
          });
          if (!saved || saved.error) throw Error(saved?.error || 'Zirve yanıt vermedi.');
          success++;
          lines.push(
            card.name +
              ' · ' +
              (saved.duplicate ? 'Zaten kayıtlı' : 'Kaydedildi') +
              ' · ' +
              saved.added +
              ' yeni, ' +
              saved.existing +
              ' mevcut, ' +
              saved.missing +
              ' görsel eksik' + (saved.missing && !questions.length ? ' · Eşleşen çözüm videosu bulunamadı.' : saved.missing ? issue : '') +
              (saved.unsynced ? ' · Cihazda, eşitlemeyi kontrol et' : ''),
          );
        });
      } catch (e) {
        lines.push(card.name + ' · ' + e.message);
      }
    }
    await status(success ? success + '/' + selection.length + ' deneme Zirve’de.' : 'Aktarım başarısız.', true);
  } catch (e) {
    await status(e.message, true);
  }
  const current = await ext.tabs.getCurrent();
  if (current?.id != null) await ext.tabs.remove(current.id);
  else window.close();
}
run().catch((e) => (document.querySelector('#status').textContent = e.message));
