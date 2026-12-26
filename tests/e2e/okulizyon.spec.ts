import { expect, test } from '@playwright/test';
import { completeOnboarding } from './helpers';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';

test('telefonda yapıştırılan tablo yalnızca onayla kaydedilir', async ({ page }) => {
  await completeOnboarding(page);
  await page.getByRole('link', { name: 'Denemeler', exact: true }).click();
  await page.getByRole('button', { name: 'Okulizyon’dan yapıştır' }).click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Sonuç tablosu')
    .fill('Ders Soru Doğru Yanlış Boş Net TYT Türkçe 40 28 8 4 26,00 Toplam: 120 28 8 84 26,00');
  await dialog.getByText('Sonuçları kontrol et').click();
  await expect(dialog.getByText(/26 net/)).toBeVisible();
  await dialog.getByLabel('Deneme adı').fill('Mobil TYT');
  await dialog.getByLabel('Deneme tarihi').fill('2026-11-17');
  await dialog.getByText('Denemeyi kaydet').click();
  await expect(dialog.getByText('Deneme kaydedildi.')).toBeVisible();
  await dialog.getByText('Denemelere dön').click();
  await expect(page.getByRole('link', { name: /Mobil TYT.*26,00 net/ })).toBeVisible();
});

test('Denemeler sayfasından kurulabilir Okulizyon paketi indirilir', async ({ page }) => {
  await completeOnboarding(page);
  await page.getByRole('link', { name: 'Denemeler', exact: true }).click();
  await page.getByRole('button', { name: 'Okulizyon Eklentisini Yükle' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Chrome / Brave / Edge' }).click();
  await expect(dialog).toContainText('chrome://extensions');
  const pending = page.waitForEvent('download');
  await dialog.getByRole('link', { name: 'Eklentiyi indir (ZIP)' }).click();
  const download = await pending;
  const archive = await JSZip.loadAsync(await readFile(await download.path()), {
    checkCRC32: true,
  });
  for (const name of [
    'manifest.json',
    'worker.js',
    'panel.js',
    'read.js',
    'job.html',
    'job.js',
    'bridge.js',
    'video.js',
    'frame.js',
    'icon.png',
  ]) {
    const packed = await archive.file(name)?.async('nodebuffer');
    const source = await readFile('okulizyon/' + name);
    if (name.endsWith('.png')) expect(packed).toEqual(source);
    else
      expect(packed?.toString().replaceAll('\r\n', '\n')).toBe(
        source.toString().replaceAll('\r\n', '\n'),
      );
  }
  await page.setViewportSize({ width: 360, height: 740 });
  for (const target of ['Firefox', 'Safari']) {
    await dialog.getByRole('button', { name: target }).click();
    await expect(dialog).toContainText(target === 'Firefox' ? 'Mozilla imzalı' : 'TestFlight');
    const pendingTest = page.waitForEvent('download');
    await dialog.getByRole('link', { name: target + ' test paketini indir (ZIP)' }).click();
    const pkg = await JSZip.loadAsync(await readFile(await (await pendingTest).path()), {
      checkCRC32: true,
    });
    const manifest = JSON.parse(await pkg.file('manifest.json')!.async('string'));
    expect(manifest.background.scripts).toEqual(['worker.js']);
    expect(manifest.background.service_worker).toBeUndefined();
    expect(!!manifest.browser_specific_settings?.gecko_android).toBe(target === 'Firefox');
    for (const file of Object.keys(archive.files).filter((f) => f !== 'manifest.json'))
      expect(await pkg.file(file)?.async('nodebuffer')).toEqual(
        await archive.file(file)?.async('nodebuffer'),
      );
  }
});

test('Okulizyon sonucu eşitlenir, görsel cihazda tek kopya kalır', async ({ page }) => {
  await completeOnboarding(page);
  await page.getByRole('link', { name: 'Denemeler', exact: true }).click();
  const output = await page.evaluate(async () => {
    function request(action: string, token?: string, payload?: unknown) {
      const id = crypto.randomUUID();
      return new Promise<{ token: string; added: number; existing: number }>((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('Yanıt alınamadı')), 15000);
        function listen(e: MessageEvent) {
          if (e.data?.id !== id || e.data?.channel !== 'zirve-okulizyon-response') return;
          clearTimeout(timer);
          window.removeEventListener('message', listen);
          resolve(e.data.value);
        }
        window.addEventListener('message', listen);
        window.postMessage(
          { channel: 'zirve-okulizyon-request', id, action, token, payload },
          location.origin,
        );
      });
    }
    const { token } = await request('ready');
    const canvas = document.createElement('canvas');
    canvas.getContext('2d')!.fillText('Örnek Soru', 15, 25);
    const payload = {
      name: 'Örnek TYT',
      date: '2026-10-01',
      type: 'TYT',
      correct: 59,
      wrong: 1,
      blank: 60,
      net: 58.75,
      rows: [
        { key: 'tyt-turkce', correct: 39, wrong: 1, blank: 0 },
        { key: 'tyt-matematik', correct: 20, wrong: 0, blank: 20 },
        ...['tarih', 'cografya', 'din-kulturu', 'felsefe', 'fizik', 'kimya', 'biyoloji'].map(
          (key, i) => ({
            key: 'tyt-' + key,
            correct: 0,
            wrong: 0,
            blank: [5, 5, 5, 5, 7, 7, 6][i],
          }),
        ),
      ],
      shots: [
        {
          key: 'tyt-turkce',
          number: 3,
          topic: 'Anlam',
          answer: 'A',
          image: canvas.toDataURL('image/jpeg'),
        },
      ],
    };
    return [await request('save', token, payload), await request('save', token, payload)];
  });
  expect(output).toMatchObject([{ added: 1 }, { existing: 1 }]);
  await expect(page.getByRole('link', { name: /Örnek TYT.*58,75 net/ })).toBeVisible();
  await expect
    .poll(async () => (await (await page.request.get('/api/sync/status')).json()).counts.exams)
    .toBe(1);
});
