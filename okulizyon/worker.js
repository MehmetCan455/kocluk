const ext = globalThis.browser ?? globalThis.chrome;
const jobs = new Map();
ext.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== ext.runtime.id || !sender.tab) return;
  if (message.action === 'start' && sender.url.startsWith('https://okulizyon.com/app2/ogrenci/')) {
    const id = crypto.randomUUID();
    jobs.set(id, { source: sender.tab.id, selection: message.selection });
    ext.tabs
      .create({ active: true, url: ext.runtime.getURL('job.html#' + id) })
      .then(() => reply(true), () => {
        jobs.delete(id);
        reply(false);
      });
    return true;
  }
  if (message.action === 'claim' && sender.url.startsWith(ext.runtime.getURL('job.html'))) {
    reply(jobs.get(message.id));
    jobs.delete(message.id);
  }
});
