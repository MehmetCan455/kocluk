if (['sinavsonuclari', 'yks'].includes(page)) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:18px;bottom:22px;z-index:2147483646';
  document.body.append(host);
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
  *{box-sizing:border-box;font:14px/1.45 system-ui;color:#f4f7ff}
  section{width:min(400px,92vw);padding:16px;border:1px solid #435066;background:#161d2c;border-radius:18px;box-shadow:0 12px 45px #0006;margin-bottom:10px}
  header,footer,label{display:flex;align-items:center;gap:10px;justify-content:space-between}
  strong{font-weight:650;font-size:16px}small{font-size:12px;color:#bccbea}
  button{background:#2453dd;border:0;padding:11px 16px;border-radius:11px;font-weight:650;cursor:pointer}
  button:hover{background:#3667fc}button:disabled{opacity:.55;cursor:wait}
  #toggle{display:block;margin-left:auto;box-shadow:0 4px 20px #0004}
  #close{background:transparent;padding:4px 8px;font-size:20px}
  article,output{display:block;white-space:pre-line;max-height:48vh;overflow:auto;overflow-wrap:anywhere}
  label{padding:10px 0;justify-content:flex-start;border-top:1px solid #344052;cursor:pointer}
  input{width:17px;height:17px;accent-color:#4376ff;flex:none}
  footer{margin-top:12px}output{color:#cbdafa}
  </style><section hidden><header><strong>Zirve’ye aktar</strong><button id="close" aria-label="Kapat">×</button></header>
  <article></article><output role="status"></output><footer><label><input type="checkbox">Tümü</label><button id="go"></button></footer></section><button id="toggle"></button>`;
  const $ = (s) => root.querySelector(s),
    box = $('section'),
    toggle = $('#toggle'),
    all = $('footer input'),
    go = $('#go');
  const title = page === 'yks' ? 'Zirve’ye aktar' : 'Zirve’ye toplu aktar';
  toggle.textContent = title;
  let busy = false;
  $('#close').onclick = () => (box.hidden = true);
  function progress(text, done) {
    busy = !done;
    $('footer').style.display = 'none';
    $('article').replaceChildren();
    $('output').textContent = text;
    toggle.textContent = busy ? 'Aktarım sürüyor…' : title;
    if (done) box.hidden = false;
  }
  chrome.runtime.onMessage.addListener((m, s) => {
    if (s.id === chrome.runtime.id && m.action === 'progress') progress(m.text, m.done);
  });
  async function start(selection) {
    progress('Hazırlanıyor…', false);
    try {
      await chrome.runtime.sendMessage({ action: 'start', selection });
    } catch {
      progress('Sayfayı yenileyip tekrar dene.', true);
    }
  }
  toggle.onclick = (e) => {
    if (!e.isTrusted) return;
    box.hidden = false;
    if (busy) return;
    if (page === 'yks') return start(null);
    const exams = cards();
    if (!exams.length) return progress('Deneme bulunamadı. Liste yüklenince tekrar dene.', true);
    $('output').textContent = '';
    $('article').replaceChildren();
    $('footer').style.display = 'flex';
    const selected = () => exams.filter((_, i) => inputs[i].checked);
    function update() {
      const count = selected().length;
      go.textContent = 'Seçilenleri aktar (' + count + ')';
      go.disabled = !count;
      all.checked = count === exams.length;
      all.indeterminate = count > 0 && !all.checked;
    }
    const inputs = exams.map((exam) => {
      const label = document.createElement('label'),
        input = document.createElement('input'),
        span = document.createElement('span'),
        info = document.createElement('small');
      input.type = 'checkbox';
      input.onchange = update;
      span.textContent = exam.name;
      info.textContent =
        exam.date.split('-').reverse().join('.') + ' · ' + exam.net.toLocaleString('tr-TR') + ' net';
      span.append(document.createElement('br'), info);
      label.append(input, span);
      $('article').append(label);
      return input;
    });
    all.onchange = () => {
      inputs.forEach((x) => (x.checked = all.checked));
      update();
    };
    go.onclick = (e) => {
      if (e.isTrusted && selected().length) start(selected());
    };
    update();
  };
}
