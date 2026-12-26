const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const send = (tab, message) => chrome.tabs.sendMessage(tab, message);
const list = 'https://okulizyon.com/app2/ogrenci/?pg=sinavsonuclari';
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
  const { id } = await chrome.tabs.create({ url, active: false });
  try {
    return await fn(id);
  } finally {
    await chrome.tabs.remove(id).catch(() => {});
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
async function run() {
  const job = await chrome.runtime.sendMessage({ action: 'claim', id: location.hash.slice(1) });
  if (!job) throw Error('Aktarımı Okulizyon’dan yeniden başlat.');
  const lines = [];
  async function status(message, done = false) {
    const text = [...lines, message].join('\n');
    document.querySelector('#status').textContent = text;
    await send(job.source, { action: 'progress', text, done }).catch(() => {});
  }
  try {
    await status('Zirve hesabı kontrol ediliyor…');
    const target = await chrome.tabs.create({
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
          const shots = [];
          let size = 0;
          for (const [index, q] of questions.entries()) {
            await status(prefix + ' · Video ' + (index + 1) + '/' + questions.length);
            try {
              const video = await send(tab, { action: 'video', index });
              const image = video?.url && (await capture(video.url));
              if (image && size + image.length < 48000000) {
                shots.push({ ...q, image });
                size += image.length;
              }
            } catch {
              /* Skip inaccessible videos. */
            }
          }
          const saved = await send(target.id, {
            action: 'save',
            token,
            payload: { ...result, name: card.name, date: card.date, shots },
          });
          if (!saved || saved.error) throw Error(saved?.error || 'Zirve yanıt vermedi.');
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
              ' görsel eksik' +
              (saved.unsynced ? ' · Cihazda, eşitlemeyi kontrol et' : ''),
          );
        });
      } catch (e) {
        lines.push(card.name + ' · ' + e.message);
      }
    }
    await status('İşlem bitti. Sonuçları Zirve sekmesinde kontrol et.', true);
  } catch (e) {
    await status(e.message, true);
  }
  window.close();
}
run().catch((e) => (document.querySelector('#status').textContent = e.message));
