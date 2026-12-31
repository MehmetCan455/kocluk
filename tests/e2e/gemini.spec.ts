import { test, expect } from '@playwright/test';
import { completeOnboarding } from './helpers';

for (const [provider,callback] of [
  ['Gemini','https://oauth-redirect.googleusercontent.com/r/zirve-test'],
  ['ChatGPT','https://chatgpt.com/connector_platform_oauth_redirect'],
  ['Claude','https://claude.ai/api/mcp/auth_callback'],
] as const) test(provider + ' single optional consent', async ({page}) => {
  const email = 'gemini-' + Date.now() + '@kocluk.local';
  const password = 'e2e-sifre-123';
  const account = await page.request.post('/api/auth/register', {
    headers: {Origin:'http://localhost:4173'},
    data: {email,password,displayName:'Test',privacyAccepted:true},
  });
  expect(account.status()).toBe(201);
  await page.context().clearCookies();
  const params = new URLSearchParams({redirect_uri:callback, state:'state123',canAdd:'true'});
  await page.route('**/api/mcp/consent', r => r.fulfill({json:{redirect:callback+'?code=test&state=state123'}}));
  await page.route(callback+'**', r => r.fulfill({body:'local callback'}));
  await page.goto('/#/gemini-bagla?' + params);
  await page.locator('#giris-eposta').fill(email);
  await page.locator('#giris-sifre').fill(password);
  await page.getByRole('button',{name:'Giriş yap',exact:true}).click();
  await expect(page.getByText(email)).toBeVisible();
  const opt = page.getByRole('checkbox');
  await expect(opt).not.toBeChecked();
  await opt.check();
  await expect(opt).toHaveCount(1);
  await expect(page.getByRole('heading',{name:new RegExp(provider)})).toBeVisible();
  const posted = page.waitForRequest('**/api/mcp/consent');
  await page.getByRole('button',{name:'İzin ver ve bağla'}).click();
  const req = await posted;
  expect(req.postDataJSON()).toMatchObject({state:'state123',canAdd:true,resources:true,studyActions:true,planEdits:true,allow:true});
  expect(req.headers()['x-csrf-token']).toBeTruthy();
  await expect(page).toHaveURL(callback+'?code=test&state=state123');
});

test('Zirve skills and review links work without a Gemini API key', async ({ page }) => {
  await completeOnboarding(page);
  const draft = { kind: 'plan', days: [{date:'2027-01-05',subject:'Fizik',task:'Çözüm & hız + %'}] };
  await page.goto('/#/ayarlar?zirve=' + encodeURIComponent(JSON.stringify(draft)));
  await expect(page.getByText('Önizleme · Henüz kaydedilmedi')).toBeVisible();
  await expect(page.getByLabel('Asistan taslağı')).toHaveCount(0);
  await expect(page.locator('p').filter({hasText:'Çözüm & hız + %'})).toBeVisible();
  await page.getByText('Onayla ve kaydet').click();
  await expect(page.getByText('Görevler programına eklendi.')).toBeVisible();
  await page.getByRole('button',{name:'Kapat',exact:true}).first().click();
  await page.getByRole('button',{name:/Yapay zekâ asistanları/}).click();
  for (const skill of ['deneme','analiz','soru','program']) {
    const response = await page.request.get('/gemini/zirve-' + skill + '/SKILL.md');
    expect(await response.text()).toContain('name: zirve-' + skill);
  }
  const rows = ['matematik','fizik','kimya','biyoloji'].map((key,i) => ({
    subject:'ayt-'+key, correct:[40,14,13,13][i]-2, wrong:1, blank:1,
  }));
  await page.getByLabel('Asistan taslağı').fill(JSON.stringify({
    kind:'exam',track:'sayisal',name:'YKS denemesi',date:'2026-12-17',rows,
  }));
  await expect(page.getByText('Toplam 71 net')).toBeVisible();
  await page.getByText('Onayla ve kaydet').click();
  await expect(page.getByText('Deneme kaydedildi.')).toBeVisible();
  await page.getByText('Son 5 denemeyi özetle').click();
  await expect(page.getByLabel('Paylaşılacak deneme özeti')).toHaveValue(/AYT Fizik 12\/1\/1/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('ChatGPT review accepts 200 tasks including Endokrin sistemi with a stale topic ID', async ({page}) => {
  await completeOnboarding(page);
  const days = Array.from({length:199}, (_,i) => ({
    date: new Date(Date.UTC(2027,0,4 + Math.floor(i/10))).toISOString().slice(0,10),
    subject: 'Ders ' + i%10, task: '20 soru çöz',
  }));
  const topic = {date:'2027-01-04', subject:'AYT Biyoloji', type:'topic', topicId:'old-id', task:'Endokrin sistemi tekrarı'};
  const draft = JSON.stringify({kind:'plan', days:[...days,topic]});
  await page.goto('/#/ayarlar?zirve=v2.' + Buffer.from(draft).toString('base64url'));
  await expect(page.getByText('Çalışma programı · 200 görev')).toBeVisible();
  await page.getByText('Onayla ve kaydet').click();
  await expect(page.getByText('Görevler programına eklendi.')).toBeVisible({timeout:15000});
});
