const ext = globalThis.browser ?? globalThis.chrome;
ext.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== ext.runtime.id || !['save', 'ready'].includes(message.action)) return;
  const id = crypto.randomUUID();
  const timer = setTimeout(
    () => finish({ error: 'Zirve yanıt vermedi.' }),
    message.action === 'ready' ? 900 : 180000,
  );
  function finish(value) {
    clearTimeout(timer);
    window.removeEventListener('message', listen);
    respond(value);
  }
  function listen(e) {
    if (
      e.origin === location.origin &&
      e.source === window &&
      e.data?.channel === 'zirve-okulizyon-response' &&
      e.data.id === id
    )
      finish(e.data.value);
  }
  window.addEventListener('message', listen);
  window.postMessage({ ...message, id, channel: 'zirve-okulizyon-request' }, location.origin);
  return true;
});
