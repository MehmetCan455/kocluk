import { chromium, firefox, webkit } from 'playwright';
import { createRequire } from 'node:module';
import JSZip from 'jszip';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';

const completeBlanks = runInNewContext(
  readFileSync('okulizyon/job.js', 'utf8').split('run().catch')[0] + '\ncompleteBlanks',
);
const mebi = {
  type: 'TYT',
  correct: 64,
  wrong: 20,
  blank: 36,
  rows: [
    ['turkce', 28, 8, 4],
    ['tarih', 3, 2, 0],
    ['cografya', 3, 2, 0],
    ['felsefe', 5, 0, 0],
    ['din-kulturu', 3, 2, 0],
    ['matematik', 22, 6, 2],
    ['geometri', 0, 0, 10],
  ].map(([key, correct, wrong, blank]) => ({ key: 'tyt-' + key, correct, wrong, blank })),
};
completeBlanks({ ...mebi, wrong: 21, blank: 35 });
assert.equal(mebi.rows.length, 7);
completeBlanks(mebi);
completeBlanks(mebi);
assert.deepEqual(
  mebi.rows.slice(7).map((r) => [r.key, r.blank]),
  [
    ['tyt-fizik', 7],
    ['tyt-kimya', 7],
    ['tyt-biyoloji', 6],
  ],
);
const engine = process.argv[2] || 'chromium';
const dir = resolve('test-results/okulizyon-' + engine);
const src = engine === 'chromium' ? 'okulizyon' : 'test-results/packages/' + engine;
mkdirSync(dir, { recursive: true });
execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-y',
  '-f',
  'lavfi',
  '-i',
  'color=white:s=640x360:d=1,drawgrid=w=45:h=45:t=1:c=black',
  '-c:v',
  'libvpx',
  'test-results/question.webm',
]);
for (const name of readdirSync(src)) {
  const file = readFileSync(src + '/' + name);
  writeFileSync(
    dir + '/' + name,
    name.endsWith('png')
      ? file
      : file
          .toString()
          .replaceAll('https://okulizyon.com', 'http://127.0.0.1:4187')
          .replaceAll('https://zirveacademy.com', 'http://localhost:4187')
          .replaceAll(/https:\/\/orbim[^/']+com/g, 'http://127.0.0.1:4187')
          .replaceAll("startsWith('https://')", "startsWith('http://')"),
  );
}
let server;
const ctx =
  engine === 'chromium' &&
  (await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
  }));
try {
  const list = 'http://127.0.0.1:4187/app2/ogrenci/?pg=sinavsonuclari';
  const video = JSON.parse(readFileSync(dir + '/manifest.json')).host_permissions[0].replace(
    '*',
    'test.webm',
  );
  const saved = [];
  if (ctx)
    ctx.on('page', (p) => {
      p.on('pageerror', console.error);
      p.on('console', (m) => {
        if (m.text().startsWith('SAVE')) saved.push(JSON.parse(m.text().slice(4)));
      });
    });
  const table = (id) => `<a class="text-gray-800 fw-bold text-hover-primary fs-5">TYT ${id}</a>
<table id="netler_table"><tr><th>Ders</th></tr><tr><td>TYT Türkçe</td><td>40</td><td>39<br>15,2</td><td>1</td><td>0</td><td>38,75</td></tr>
<tr><td>Matematik-1</td><td>40</td><td>20</td><td>0</td><td>20</td><td>20</td></tr>
<tr><td>Toplam:</td><td>120</td><td>59</td><td>1</td><td>60</td><td>58,75</td></tr></table>
<div id="om_video_win"><video></video></div>
${[1, 2].map((n) => '<table><tr><th>Soru</th><th>Video</th><th>D.C.</th><th>Ö.C.</th></tr>' + Array.from({ length: 40 }, (_, i) => `<tr><td>${i + 1}</td><td><button title="Çözüm videosu" onclick="document.querySelector('video').src='${video}'">video</button></td><td>A</td><td>${n === 1 && !i ? 'B' : 'A'}</td><td>Dil</td></tr>`).join('') + '</table>').join('')}`;
  server = createServer((req, res) => {
    const url = new URL(req.url, 'http://' + req.headers.host);
    if (url.pathname === '/saved') {
      saved.push(JSON.parse(url.searchParams.get('data')));
      return res.end();
    }
    if (url.href === video)
      return res
        .writeHead(200, { 'Content-Type': 'video/webm' })
        .end(readFileSync('test-results/question.webm'));
    let body = '';
    if (url.hostname === 'localhost')
      body = `<script>onmessage=({data:d})=>{
 if(d.channel!=='zirve-okulizyon-request')return;
 if(d.action==='save')fetch('/saved?data='+encodeURIComponent(JSON.stringify([d.payload.name,d.payload.shots.length,d.payload.date])));
 postMessage({channel:'zirve-okulizyon-response',id:d.id,value:{token:'ok',added:1,existing:0,missing:0}},location.origin);
 }</script>`;
    else if (url.href === list)
      body =
        '<div id="sinavlardiv">' +
        [1, 2, 3]
          .map(
            (n) =>
              `<div>TYT ${n}<br>0${n}.10.2026<br>Deneme<br>Toplam: 59 1 58,75<a href="?pg=yks&sid=${n}">Göster</a></div>`,
          )
          .join('') +
        '</div>';
    else if (url.hostname === '127.0.0.1') body = table(url.searchParams.get('sid'));
    else return res.end();
    return res
      .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      .end('<!doctype html><meta charset="utf-8">' + body);
  });
  await new Promise((r) => server.listen(4187, '127.0.0.1', r));
  if (engine === 'firefox') {
    const require = createRequire(import.meta.url);
    const { Builder, By, until } = require('selenium-webdriver');
    const ff = require('selenium-webdriver/firefox');
    const options = new ff.Options().setBinary(firefox.executablePath()).addArguments('-headless');
    const driver = await new Builder()
      .forBrowser('firefox')
      .setFirefoxOptions(options)
      .setFirefoxService(new ff.ServiceBuilder(process.env.GECKODRIVER))
      .build();
    try {
      const zip = new JSZip();
      for (const file of readdirSync(dir)) {
        const data = readFileSync(dir + '/' + file);
        zip.file(file, file === 'manifest.json' ? data.toString().replaceAll(':4187/', '/') : data);
      }
      writeFileSync(dir + '.xpi', await zip.generateAsync({ type: 'nodebuffer' }));
      await driver.installAddon(dir + '.xpi', true);
      await driver.get(list);
      const tab = await driver.getWindowHandle();
      const panel = async () =>
        (
          await driver.wait(until.elementLocated(By.css('body > div[style*="2147483646"]')), 5000)
        ).getShadowRoot();
      const root = await panel();
      await (await root.findElement(By.id('toggle'))).click();
      const choices = await root.findElements(By.css('article input'));
      await choices[0].click();
      await choices[2].click();
      await (await root.findElement(By.id('go'))).click();
      await driver.wait(() => saved.length === 2, 35000);
      await driver.switchTo().window(tab);
      await driver.get(list.replace('sinavsonuclari', 'yks&sid=2'));
      await (await (await panel()).findElement(By.id('toggle'))).click();
      await driver.wait(() => saved.length === 3, 35000);
      console.log(saved);
      assert.deepEqual(
        saved,
        [1, 3, 2].map((n) => ['TYT ' + n, 1, '2026-10-0' + n]),
      );
    } catch (error) {
      for (const id of await driver.getAllWindowHandles()) {
        await driver.switchTo().window(id);
        console.log(
          await driver.getTitle(),
          await driver.executeScript('return document.body?.innerText.slice(0,130)'),
        );
      }
      throw error;
    } finally {
      await driver.quit();
    }
  } else if (engine === 'safari') {
    // WebKit can exercise the page scripts but does not host Safari extensions.
    const browser = await webkit.launch();
    try {
      for (const [width, height] of [
        [320, 568],
        [390, 844],
        [820, 1180],
      ]) {
        const p = await browser.newPage({ viewport: { width, height }, hasTouch: true });
        await p.goto(list);
        await p.evaluate(() => {
          window.browser = {
            runtime: {
              onMessage: { addListener() {} },
              sendMessage(m) {
                window.sent = m;
                return true;
              },
            },
          };
          const attach = Element.prototype.attachShadow;
          Element.prototype.attachShadow = function () {
            return attach.call(this, { mode: 'open' });
          };
        });
        for (const name of ['read.js', 'video.js', 'panel.js'])
          await p.addScriptTag({ path: dir + '/' + name });
        await p.locator('#toggle').tap();
        await p.locator('article input').nth(1).tap();
        const rect = await p.locator('#go').boundingBox();
        assert(
          rect.x >= 0 &&
            rect.y >= 0 &&
            rect.x + rect.width <= width &&
            rect.y + rect.height <= height,
        );
        await p.locator('#go').tap();
        assert.deepEqual(await p.evaluate(() => window.sent.selection.map((c) => c.name)), [
          'TYT 2',
        ]);
        console.log('WebKit panel OK', width, height);
        await p.close();
      }
    } finally {
      await browser.close();
    }
  } else {
    const p = await ctx.newPage();
    async function check(count) {
      for (let i = 0; i < 45 && saved.length < count; i++)
        await new Promise((r) => setTimeout(r, 200));
      if (saved.length !== count) {
        for (const tab of ctx.pages())
          console.log(tab.url(), (await tab.locator('body').innerText()).slice(0, 200));
        await p.screenshot({ path: 'test-results/panel.png' });
      }
      assert.equal(saved.length, count);
    }
    await p.goto(list);
    await p.mouse.click(1190, 675);
    await p.screenshot({ path: 'test-results/panel.png' });
    await p.mouse.click(891, 419);
    await p.mouse.click(891, 543);
    await p.mouse.click(1150, 607);
    await check(2);
    await p.goto(list.replace('sinavsonuclari', 'yks&sid=2'));
    await p.mouse.click(1190, 675);
    await check(3);
    assert.deepEqual(
      saved,
      [1, 3, 2].map((n) => ['TYT ' + n, 1, '2026-10-0' + n]),
    );
    console.log(saved);
  }
} finally {
  server?.close();
  if (ctx) await ctx.close();
}
