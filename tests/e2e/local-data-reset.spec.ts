import { expect, test } from '@playwright/test';
import { completeOnboarding, openSettingsTab, TEST_NAME } from './helpers';

test('yerel veri temizleme onay kutusu olmadan çalışmaz, vazgeçince veri kalır', async ({
  page,
}) => {
  await completeOnboarding(page, TEST_NAME, 'Tümü');
  await page.getByRole('link', { name: 'Ayarlar', exact: true }).click();
  await openSettingsTab(page, 'Veriler');
  await expect(page.getByRole('heading', { name: 'Sorun giderme' })).toBeVisible();

  await page.getByRole('button', { name: 'Yerel veriyi temizle' }).click();
  const dialog = page.getByRole('dialog', { name: 'Yerel veriyi temizle' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Temizle' })).toBeDisabled();

  await dialog.getByRole('checkbox', { name: /Yedeğimi aldım/ }).check();
  await expect(dialog.getByRole('button', { name: 'Temizle' })).toBeEnabled();

  await dialog.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(dialog).not.toBeVisible();
  await openSettingsTab(page, 'Hesap');
  await expect(page.getByLabel('Ad soyad')).toHaveValue(TEST_NAME);
});
