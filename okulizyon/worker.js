const jobs = new Map();
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.tab) return;
  if (message.action === 'start' && sender.url.startsWith('https://okulizyon.com/app2/ogrenci/')) {
    const id = crypto.randomUUID();
    jobs.set(id, { source: sender.tab.id, selection: message.selection });
    chrome.tabs
      .create({ active: false, url: chrome.runtime.getURL('job.html#' + id) })
      .then(() => reply(true));
    return true;
  }
  if (message.action === 'claim' && sender.url.startsWith(chrome.runtime.getURL('job.html'))) {
    reply(jobs.get(message.id));
    jobs.delete(message.id);
  }
});
