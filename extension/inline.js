(() => {
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const songLink = 'a[href^="/song/"], a[href^="https://suno.com/song/"]';
  const row = '.clip-row, [data-clip-id], [data-testid="clip-row"], [role="row"]';
  const formats = ['m4a', 'mp3', 'wav'];
  const msg = (key, arg) => chrome.i18n.getMessage(key, arg);
  const selections = new Map();
  const bindings = new Map();
  let button;
  let scanFrame = 0;
  let statusTimer;
  let dialog;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function action(text, run, className = '') {
    const node = el('button', className, text);
    node.type = 'button';
    node.addEventListener('click', event => {
      if (event.isTrusted) run(event);
    });
    return node;
  }

  function songAt(value) {
    try {
      const url = new URL(value, location.origin);
      const [root, id, remainder] = url.pathname.split('/').slice(1);
      return url.origin === location.origin && root === 'song' && !remainder && uuid.test(id)
        ? id.toLowerCase() : null;
    } catch {
      return null;
    }
  }

  function songsIn(scope) {
    const songs = new Map();
    for (const link of scope.querySelectorAll(songLink)) {
      const id = songAt(link.getAttribute('href'));
      if (!id) continue;
      const title = link.textContent.trim() || link.getAttribute('aria-label') || '';
      if (title || !songs.has(id)) songs.set(id, title);
    }
    return songs;
  }

  function songFor(trigger) {
    const item = trigger.closest(row);
    const detail = songAt(location.href);
    const cover = detail && document.querySelector('button[aria-label="Download cover image"]');
    const detailRegion = cover?.closest('[class~="@container"]');
    if (!item && detailRegion?.contains(trigger)) {
      return [detail, document.title.split(/ [|–—] Suno/)[0].trim()];
    }
    let scope = item || trigger.parentElement;
    // Some Suno layouts place the menu on the cover card or in the playbar.
    for (let depth = 0; scope && depth < 7; depth++, scope = scope.parentElement) {
      const songs = songsIn(scope);
      if (!songs.size && uuid.test(scope.dataset.clipId || '')) {
        return [scope.dataset.clipId.toLowerCase(), scope.getAttribute('aria-label') || ''];
      }
      if (songs.size) return songs.size === 1 ? songs.entries().next().value : null;
    }
    return null;
  }

  function announce(text) {
    let toast = document.getElementById('suno-dl-toast');
    if (!toast) {
      toast = el('div');
      toast.id = 'suno-dl-toast';
      toast.setAttribute('role', 'status');
      document.body.append(toast);
    }
    toast.textContent = text || msg('downloadError');
    toast.dataset.visible = 'true';
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { toast.dataset.visible = 'false'; }, 8000);
  }

  async function send(type, fields) {
    const reply = await chrome.runtime.sendMessage({ target: 'downloader', type, ...fields });
    if (reply?.error || !reply) throw new Error(reply?.error || 'connection');
    return reply.data;
  }

  async function monitor(keys) {
    const pending = new Set(keys);
    let failed = 0;
    let error;
    for (let attempt = 0; pending.size && attempt < 360; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 1600));
      for (const job of await send('status', { keys: [...pending] })) {
        if (!['done', 'failed'].includes(job.state)) continue;
        pending.delete(job.key);
        if (job.state === 'failed') {
          failed++;
          error = job.error;
        }
      }
    }
    if (pending.size) return;
    if (keys.length === 1) announce(msg(failed ? error : 'done'));
    else announce(msg('batchResult', [String(keys.length - failed), String(failed)]));
  }

  async function download(ids, format, onQueued) {
    try {
      const keys = await send('enqueue', { ids, format });
      onQueued?.();
      announce(msg('added'));
      await monitor(keys);
    } catch (error) {
      announce(msg(error.message));
    }
  }

  function openDialog(title, source) {
    dialog?.close();
    dialog = el('dialog', 'suno-dl-dialog');
    const heading = el('h2', '', title);
    heading.id = 'suno-dl-heading';
    dialog.setAttribute('aria-labelledby', heading.id);
    const head = el('div', 'suno-dl-head');
    const close = action('×', () => dialog.close(), 'suno-dl-close');
    close.setAttribute('aria-label', msg('close'));
    head.append(heading, close);
    const content = el('div', 'suno-dl-body');
    dialog.append(head, content);
    const current = dialog;
    current.addEventListener('close', () => {
      current.remove();
      if (dialog === current) {
        dialog = null;
        if (source?.isConnected) source.focus();
      }
    }, { once: true });
    document.body.append(current);
    return { current, content };
  }

  function showFormats(song, trigger) {
    const [id, title] = song;
    const { current, content } = openDialog('Suno Downloader', trigger);
    content.append(el('p', 'suno-dl-detail', title || msg('untitled')));
    const choices = el('div', 'suno-dl-formats');
    for (const format of formats) {
      choices.append(action(format === 'wav' ? msg('waveLabel') : format.toUpperCase(), () => {
        current.close();
        void download([id], format);
      }));
    }
    content.append(choices);
    current.showModal();
  }

  function showBatch(source) {
    const loaded = new Map();
    for (const item of document.querySelectorAll(row)) {
      if (!item.getClientRects().length || item.getAttribute('aria-hidden') === 'true') continue;
      for (const [id, title] of songsIn(item)) loaded.set(id, title);
    }
    const { current, content } = openDialog(msg('batchTitle'), source);
    const list = el('div', 'suno-dl-list');
    const footer = el('div', 'suno-dl-footer');
    const format = el('select');
    format.setAttribute('aria-label', msg('format'));
    for (const name of formats) format.add(new Option(name === 'wav' ? msg('waveLabel') : name.toUpperCase(), name));
    let changed = false;
    chrome.storage.local.get('format').then(({ format: saved }) => {
      if (formats.includes(saved) && !changed) format.value = saved;
    }).catch(() => {});
    format.addEventListener('change', () => {
      changed = true;
      void chrome.storage.local.set({ format: format.value });
    });
    const submit = action('', () => {
      const ids = [...selections.keys()];
      current.close();
      void download(ids, format.value, () => {
        for (const id of ids) selections.delete(id);
      });
    }, 'suno-dl-primary');
    const update = () => {
      submit.textContent = msg('batch', String(selections.size));
      submit.disabled = !selections.size;
    };
    const options = new Map([...selections, ...loaded]);
    for (const [id, title] of options) {
      const label = el('label', 'suno-dl-track');
      const checkbox = el('input');
      checkbox.type = 'checkbox';
      checkbox.checked = selections.has(id);
      checkbox.addEventListener('change', event => {
        if (!event.isTrusted) return;
        if (checkbox.checked && selections.size === 50) {
          checkbox.checked = false;
          notice.textContent = msg('batchLimit');
          return;
        }
        if (checkbox.checked) selections.set(id, title);
        else selections.delete(id);
        notice.textContent = msg('batchHint');
        update();
      });
      label.append(checkbox, el('span', '', title || msg('untitled')));
      list.append(label);
    }
    const notice = el('p', 'suno-dl-detail', options.size ? msg('batchHint') : msg('emptyLibrary'));
    notice.setAttribute('role', 'status');
    footer.append(format, submit);
    content.append(notice, list, footer);
    update();
    current.showModal();
  }

  function scan() {
    scanFrame = 0;
    if (!chrome.runtime?.id) return;
    const open = new Set();
    for (const trigger of document.querySelectorAll('[aria-haspopup="menu"][aria-expanded="true"][aria-controls]')) {
      const menu = document.getElementById(trigger.getAttribute('aria-controls'));
      if (!menu?.matches('[role="menu"]') || !menu.getClientRects().length) continue;
      const native = [...menu.querySelectorAll('[role="menuitem"]')].find(item =>
        item.closest('[role="menu"]') === menu &&
        /^(Download|下载|ダウンロード|다운로드|Descargar|Télécharger|Herunterladen|Baixar)$/i
          .test((item.getAttribute('aria-label') || item.textContent).trim()));
      if (!native) continue;
      const song = songFor(trigger);
      if (!song) continue;
      open.add(menu);
      const existing = bindings.get(menu);
      if (existing?.id === song[0] && existing.entry.isConnected && existing.native === native) continue;
      existing?.entry.remove();
      const entry = action('', event => {
        event.preventDefault();
        event.stopPropagation();
        // Opening the dialog shifts focus out of Suno's menu and lets its native close handling run.
        showFormats(song, trigger);
      }, 'hxc-menu-item suno-dl-entry');
      entry.setAttribute('role', 'menuitem');
      entry.tabIndex = -1;
      entry.setAttribute('aria-haspopup', 'dialog');
      const arrow = el('span', 'suno-dl-arrow');
      const chevron = el('span', 'suno-dl-chevron', '›');
      arrow.setAttribute('aria-hidden', 'true');
      chevron.setAttribute('aria-hidden', 'true');
      entry.append(arrow, el('span', '', 'Suno Downloader'), chevron);
      native.after(entry);
      bindings.set(menu, { id: song[0], entry, native });
    }
    for (const [menu, binding] of bindings) {
      if (open.has(menu)) continue;
      binding.entry.remove();
      bindings.delete(menu);
    }

    const library = /^\/(me|create|workspace|playlist)(?:\/|$)/.test(location.pathname);
    const heading = library && document.querySelector('h1');
    if (!heading || !document.querySelector(row)) {
      button?.remove();
      return;
    }
    if (!button) button = action(msg('batchTitle'), event => showBatch(event.currentTarget), 'suno-dl-batch');
    if (button.previousElementSibling !== heading) heading.after(button);
  }

  document.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    for (const [menu, { entry, native }] of bindings) {
      const items = [...menu.querySelectorAll('[role="menuitem"]')].filter(item => item.closest('[role="menu"]') === menu);
      const next = items[items.indexOf(entry) + 1] || items[0];
      const current = event.target;
      const focus = event.key === 'ArrowDown' && current === native ? entry
        : event.key === 'ArrowUp' && current === next ? entry
        : current === entry ? (event.key === 'ArrowUp' ? native : next) : null;
      if (focus?.matches('[role="menuitem"]')) {
        event.preventDefault();
        event.stopPropagation();
        focus.focus();
        return;
      }
    }
  }, true);

  function schedule() {
    if (!scanFrame) scanFrame = requestAnimationFrame(scan);
  }
  new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true,
    attributes: true, attributeFilter: ['href', 'aria-expanded', 'aria-controls'] });
  window.addEventListener('popstate', schedule);
  schedule();
})();
