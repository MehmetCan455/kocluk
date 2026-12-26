import { readFile, writeFile, mkdir } from 'node:fs/promises';
import JSZip from 'jszip';

const source = JSON.parse(await readFile('okulizyon/manifest.json', 'utf8'));
const files = [
  'worker.js',
  'read.js',
  'video.js',
  'panel.js',
  'bridge.js',
  'job.html',
  'frame.js',
  'job.js',
  'icon.png',
];
for (const target of ['chromium', 'firefox', 'safari']) {
  const manifest = structuredClone(source);
  if (target !== 'chromium') {
    manifest.background = { scripts: ['worker.js'], persistent: false };
  }
  if (target === 'firefox') {
    manifest.browser_specific_settings = {
      gecko: {
        id: 'okulizyon@zirveacademy.com',
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['websiteContent'] },
      },
      gecko_android: { strict_min_version: '142.0' },
    };
  }
  const zip = new JSZip();
  const dir = 'test-results/packages/' + target;
  await mkdir(dir, { recursive: true });
  for (const name of [...files, 'manifest.json']) {
    const data =
      name === 'manifest.json' && target !== 'chromium'
        ? JSON.stringify(manifest, null, 2) + '\n'
        : await readFile('okulizyon/' + name);
    await writeFile(dir + '/' + name, data);
    zip.file(name, data, { date: new Date('2026-01-01T00:00:00Z') });
  }
  const suffix = target === 'chromium' ? '' : '-' + target;
  const path = 'public/zirve-okulizyon' + suffix + '-' + manifest.version + '.zip';
  await writeFile(path, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  console.log(path);
}
