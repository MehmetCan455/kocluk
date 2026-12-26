function printable(ctx, w, h) {
  const pixels = ctx.getImageData(0, 0, w, h).data;
  let paper = 0,
    ink = 0,
    color = 0,
    edges = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2];
    if (Math.min(r, g, b) > 205) paper++;
    if (Math.max(r, g, b) < 135) ink++;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 75) color++;
    if (Math.abs(g - pixels[i + 5]) > 65) edges++;
  }
  const n = w * h;
  return paper / n > 0.32 && ink / n > 0.004 && color / n < 0.19 && edges / n > 0.003;
}
function once(media, name) {
  return new Promise((resolve, reject) => {
    const end = setTimeout(fail, 10000);
    function cleanup() {
      clearTimeout(end);
      media.removeEventListener(name, ok);
      media.removeEventListener('error', fail);
    }
    function ok() {
      cleanup();
      resolve();
    }
    function fail() {
      cleanup();
      reject(Error('Video okunamadı.'));
    }
    media.addEventListener(name, ok);
    media.addEventListener('error', fail);
  });
}
async function capture(url) {
  if (
    new URL(url).origin !==
    'https://orbim-video-deneme.8fab51375ee5e3c080557e42634ae382.r2.cloudflarestorage.com'
  )
    return;
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok || +response.headers.get('content-length') > 80000000) return;
  const object = URL.createObjectURL(await response.blob());
  const v = document.createElement('video');
  v.muted = true;
  try {
    const loaded = once(v, 'loadeddata');
    v.src = object;
    await loaded;
    const canvas = document.createElement('canvas');
    const w = (canvas.width = Math.min(1600, v.videoWidth));
    const h = (canvas.height = Math.round((w * v.videoHeight) / v.videoWidth));
    if (w < 360 || h > 3000) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    for (const time of [0.12, 0.55, 1.15, 2, 3.2, 4.5]) {
      if (time >= v.duration) break;
      const sought = once(v, 'seeked');
      v.currentTime = time;
      await sought;
      ctx.drawImage(v, 0, 0, w, h);
      if (printable(ctx, w, h)) return canvas.toDataURL('image/jpeg', 0.87);
    }
  } finally {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(object);
  }
}
