async function videoURL(button) {
  const modal = document.querySelector('#om_video_win');
  const old = modal?.querySelector('video')?.src;
  button.click();
  try {
    const video = await until(() => {
      const v = document.querySelector('#om_video_win video');
      if (v) {
        v.muted = true;
        v.pause();
      }
      return v?.src && v.src !== old && v.src.startsWith('https://') && v;
    }, 6500);
    return { url: video.src };
  } finally {
    const dialog = document.querySelector('#om_video_win');
    const close = dialog?.querySelector('[data-bs-dismiss="modal"],.btn-close,[aria-label="Close"]');
    if (close) close.click();
    else dialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wait(450);
  }
}
