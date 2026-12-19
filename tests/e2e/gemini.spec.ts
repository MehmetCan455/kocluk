import { test, expect } from '@playwright/test';
import { completeOnboarding } from './helpers';

test('Zirve skills and review links work without a Gemini API key', async ({ page }) => {
  await completeOnboarding(page);
  const draft = { kind: 'plan', days: [{date:'2027-01-05',subject:'Fizik',task:'Çözüm & hız + %'}] };
  await page.goto('/#/ayarlar?zirve=' + encodeURIComponent(JSON.stringify(draft)));
  await expect(page.getByText('Önizleme · Henüz kaydedilmedi')).toBeVisible();
  await expect(page.locator('p').filter({hasText:'Çözüm & hız + %'})).toBeVisible();
  await page.getByText('Onayla ve kaydet').click();
  await expect(page.getByText('Görevler programına eklendi.')).toBeVisible();
  await page.getByRole('button',{name:'Kapat',exact:true}).first().click();
  await page.getByRole('button',{name:/Gemini ile çalış/}).click();
  for (const skill of ['deneme','analiz','soru','program']) {
    const response = await page.request.get('/gemini/zirve-' + skill + '/SKILL.md');
    expect(await response.text()).toContain('name: zirve-' + skill);
  }
  const rows = ['matematik','fizik','kimya','biyoloji'].map((key,i) => ({
    subject:'ayt-'+key, correct:[40,14,13,13][i]-2, wrong:1, blank:1,
  }));
  await page.getByLabel('Gemini taslağı').fill(JSON.stringify({
    kind:'exam',track:'sayisal',name:'YKS denemesi',date:'2026-12-17',rows,
  }));
  await expect(page.getByText('Toplam 71 net')).toBeVisible();
  await page.getByText('Onayla ve kaydet').click();
  await expect(page.getByText('Deneme kaydedildi.')).toBeVisible();
  await page.getByText('Son 5 denemeyi özetle').click();
  await expect(page.getByLabel('Paylaşılacak deneme özeti')).toHaveValue(/ayt-fizik 12\/1\/1/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
