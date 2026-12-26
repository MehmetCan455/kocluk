import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { completeOnboarding, openSettingsTab, TEST_NAME } from './helpers';

const PHOTO_FIXTURE = fileURLToPath(new URL('./fixtures/photo.png', import.meta.url));

async function uploadPhoto(
  page: import('@playwright/test').Page,
  options: { examType: 'TYT' | 'AYT'; subject: string; note: string; tag?: boolean },
): Promise<void> {
  await page.getByRole('button', { name: 'Fotoğraf ekle', exact: true }).click();
  await page.getByLabel('Galeriden seç').setInputFiles(PHOTO_FIXTURE);
  await page
    .getByRole('combobox', { name: 'Sınav türü', exact: true })
    .selectOption(options.examType);
  await page
    .getByRole('combobox', { name: 'Ders', exact: true })
    .selectOption({ label: options.subject });
  if (options.tag) {
    const topic = page.getByRole('combobox', { name: 'Konu', exact: true });
    await expect(topic.locator('option').nth(1)).toBeAttached();
    await topic.selectOption({ index: 1 });
  }
  await page.getByLabel('photo.png doğru şık').selectOption('A');
  await page.getByRole('textbox', { name: 'Not', exact: true }).fill(options.note);
  await page.getByRole('button', { name: 'Yükle' }).click();
}

test('fotoğraf yüklenir, filtre sonucu değiştirir ve rastgele test tamamlanır', async ({
  page,
}) => {
  await completeOnboarding(page, TEST_NAME, 'Tümü');

  await page.getByRole('link', { name: 'Yanlışlar', exact: true }).click();

  await uploadPhoto(page, {
    examType: 'TYT',
    subject: 'Matematik',
    note: 'Türev sorusunda zincir kuralı',
  });
  await uploadPhoto(page, {
    examType: 'AYT',
    subject: 'Fizik',
    note: 'Manyetik alan sorusu',
  });

  await expect(page.getByText('2 fotoğraf', { exact: false }).first()).toBeVisible();
  const tytPhoto = page.getByRole('button', { name: /Türev sorusunda zincir kuralı/ });
  const aytPhoto = page.getByRole('button', { name: /Manyetik alan sorusu/ });
  await expect(tytPhoto).toBeVisible();
  await expect(aytPhoto).toBeVisible();

  // The type filter must actually remove one of the two visible cards.
  await page.getByLabel('Sınav türü filtresi').selectOption('TYT');
  await expect(page.getByText('1 fotoğraf', { exact: false }).first()).toBeVisible();
  await expect(tytPhoto).toBeVisible();
  await expect(aytPhoto).not.toBeVisible();

  await page.getByLabel('Sınav türü filtresi').selectOption('AYT');
  await expect(page.getByText('1 fotoğraf', { exact: false }).first()).toBeVisible();
  await expect(aytPhoto).toBeVisible();
  await expect(tytPhoto).not.toBeVisible();

  await page.getByLabel('Sınav türü filtresi').selectOption('TYT');
  await page.getByLabel('Ders filtresi').selectOption({ label: 'TYT · Matematik' });
  await expect(page.getByText('1 fotoğraf', { exact: false }).first()).toBeVisible();
  await expect(tytPhoto).toBeVisible();

  await page.getByRole('link', { name: 'Test oluştur' }).click();
  await expect(page.getByRole('heading', { name: 'Rastgele Test' })).toBeVisible();

  // Narrow the test to the TYT Matematik photo so the score is deterministic.
  await page.getByLabel('Sınav türü').selectOption('TYT');
  await page.getByRole('checkbox', { name: 'TYT · Matematik' }).check();
  await expect(page.getByText('Test 1 fotoğraftan oluşacak.')).toBeVisible();
  await page.getByRole('button', { name: 'Testi başlat' }).click();

  await expect(page.getByRole('heading', { name: 'Test oturumu' })).toBeVisible();
  await page.getByRole('button', { name: 'A seçeneği', exact: true }).click();
  await page.getByRole('button', { name: 'Testi bitir' }).click();

  await expect(page.getByRole('heading', { name: 'Test tamamlandı' })).toBeVisible();
  await expect(page.getByText('1/1 doğru')).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'PDF indir' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(
    /^rastgele-test-\d{4}-\d{2}-\d{2}-\d{4}\.pdf$/,
  );
  const path = await download.path();
  expect(path).toBeTruthy();
  const bytes = await readFile(path!);
  expect(bytes.subarray(0, 4).toString('latin1')).toBe('%PDF');
});

test('yanlış konu sıralaması etiketli soruları filtreler', async ({ page }) => {
  await completeOnboarding(page, TEST_NAME, 'Tümü');
  await page.getByRole('link', { name: 'Yanlışlar', exact: true }).click();
  await uploadPhoto(page, {
    examType: 'TYT',
    subject: 'Matematik',
    note: 'Birinci soru',
    tag: true,
  });
  await uploadPhoto(page, { examType: 'TYT', subject: 'Matematik', note: 'İkinci soru' });
  await expect(page.getByText(/1 fotoğrafta geçerli konu etiketi yok/)).toBeVisible();
  await page.getByRole('button', { name: /1 yanlış.*TYT Matematik/ }).click();
  await expect(page.getByRole('button', { name: /Birinci soru/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /İkinci soru/ })).toHaveCount(0);
});

test('iki ayrı tarayıcı profilinde isteğe bağlı fotoğraf aktarımı', async ({
  page,
  browser,
  baseURL,
}) => {
  let photo: Record<string, unknown> | undefined;
  const setup = async (device: typeof page) => {
    await device.route('**/api/sync/photos', async (route) => {
      const input = route.request().postDataJSON();
      if (input.op === 'put') photo = input.photo;
      const rows = photo ? [{ id: photo.id, revision: 1, removed: 0 }] : [];
      await route.fulfill({
        json: input.op === 'list' ? { rows } : { revision: 1, photo },
      });
    });
  };
  const enable = async (device: typeof page) => {
    await device.getByRole('link', { name: 'Ayarlar', exact: true }).click();
    await openSettingsTab(device, 'Veriler');
    const box = device.getByRole('checkbox', {
      name: 'Yanlış Defteri fotoğraflarını eşitle',
    });
    await expect(box).not.toBeChecked();
    await box.click();
    await expect(box).toBeChecked();
  };
  await setup(page);
  await completeOnboarding(page);
  await page.getByRole('link', { name: 'Yanlışlar', exact: true }).click();
  await uploadPhoto(page, { examType: 'TYT', subject: 'Matematik', note: 'İki profil' });
  await expect(page.getByRole('button', { name: /İki profil/ })).toBeVisible();
  expect(photo).toBeUndefined();
  await enable(page);
  await expect.poll(() => photo?.correctOption).toBe('A');
  // Fresh accounts have hundreds of seed records, in batches of 100.
  const sync = page.getByRole('button', { name: 'Şimdi senkronize et' });
  for (let batch = 0; batch < 6; batch++) {
    await expect(sync).toBeEnabled();
    if (await page.getByText('Bekleyen kayıt: 0', { exact: true }).isVisible()) break;
    await sync.click();
  }
  await expect(
    page.getByRole('link', { name: 'Senkron durumu: Senkronize', exact: true }).first(),
  ).toBeVisible();
  const second = await browser.newContext({
    baseURL,
    storageState: await page.context().storageState(),
    viewport: { width: 390, height: 844 },
  });
  try {
    const mobile = await second.newPage();
    await setup(mobile);
    await mobile.goto('./');
    await enable(mobile);
    await mobile.getByRole('link', { name: 'Yanlışlar', exact: true }).click();
    const tile = mobile.getByRole('button', { name: /İki profil/ });
    await expect(tile).toBeVisible();
    await expect
      .poll(() =>
        tile.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);
  } finally {
    await second.close();
  }
});
