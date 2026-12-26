// Some recordings reserve most of the right side for handwritten working.
function questionWidth(ctx, w, h) {
  const pixels = ctx.getImageData(0, 0, w, h).data;
  for (let x = w - 1; x >= Math.floor(w * 0.28); x--) {
    let marks = 0;
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < 210 && ++marks >= 2)
        return Math.min(w, x + Math.ceil(w * 0.035));
    }
  }
  return w;
}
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
      reject(Error(name + (media.error ? ' · medya hatası ' + media.error.code : ' · zaman aşımı')));
    }
    media.addEventListener(name, ok);
    media.addEventListener('error', fail);
  });
}
async function capture(url, partial = true) {
  if (
    new URL(url).origin !==
    'https://orbim-video-deneme.8fab51375ee5e3c080557e42634ae382.r2.cloudflarestorage.com'
  )
    throw Error('Video sunucusu desteklenmiyor.');
  const response = await fetch(url, {
    credentials: 'omit',
    headers: partial ? { Range: 'bytes=0-2097151' } : {},
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok && partial) return capture(url, false);
  if (!response.ok) throw Error('Video HTTP ' + response.status);
  if (+response.headers.get('content-length') > 80000000) throw Error('Video çok büyük.');
  const object = URL.createObjectURL(await response.blob());
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.style.maxWidth = '100%';
  v.preload = 'auto';
  v.width = 320;
  document.body.append(v);
  try {
    const loaded = once(v, 'loadedmetadata');
    v.src = object;
    v.load();
    await loaded;
    const canvas = document.createElement('canvas');
    const w = (canvas.width = Math.min(1600, v.videoWidth));
    const h = (canvas.height = Math.round((w * v.videoHeight) / v.videoWidth));
    if (w < 360 || h > 3000) throw Error('Video boyutu uygun değil.');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    for (const time of [0.12, 0.55, 1.15, 2, 3.2, 4.5]) {
      if (time >= v.duration) break;
      const sought = once(v, 'seeked');
      v.currentTime = time;
      await sought;
      ctx.drawImage(v, 0, 0, w, h);
      const width = questionWidth(ctx, w, h);
      if (printable(ctx, width, h)) {
        if (width === w) return canvas.toDataURL('image/jpeg', 0.9);
        const crop = document.createElement('canvas');
        crop.width = width;
        crop.height = h;
        crop.getContext('2d').drawImage(canvas, 0, 0);
        return crop.toDataURL('image/jpeg', 0.9);
      }
    }
    throw Error('Boş soru karesi bulunamadı.');
  } catch (error) {
    // MP4 files with a trailing index cannot be decoded from the prefix alone.
    if (partial && response.status === 206) return capture(url, false);
    throw error;
  } finally {
    v.remove();
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(object);
  }
}
