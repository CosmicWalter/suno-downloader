(() => {
  const matchSong = /^\/song\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i;
  const rowSelector = '[data-clip-id], [role="row"], [data-testid="clip-row"], article, li';
  const controls = new Map();
  const msg = key => chrome.i18n.getMessage(key);
  let scanFrame = 0;

  function idFor(link) {
    try {
      const url = new URL(link.getAttribute('href'), location.origin);
      return url.origin === location.origin ? matchSong.exec(url.pathname)?.[1]?.toLowerCase() : null;
    } catch {
      return null;
    }
  }

  function announce(text) {
    let toast = document.getElementById('suno-dl-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'suno-dl-toast';
      toast.setAttribute('role', 'status');
      document.body.append(toast);
    }
    toast.textContent = text || msg('downloadError');
    toast.dataset.visible = 'true';
    clearTimeout(announce.timer);
    announce.timer = setTimeout(() => { toast.dataset.visible = 'false'; }, 5200);
  }

  async function send(type, fields) {
    const reply = await chrome.runtime.sendMessage({ target: 'downloader', type, ...fields });
    if (reply?.error || !reply) throw new Error(reply?.error || 'connection');
    return reply.data;
  }

  async function click(control, id) {
    if (control.disabled) return;
    control.disabled = true;
    control.dataset.busy = 'true';
    try {
      const [key] = await send('enqueue', { ids: [id] });
      announce(msg('added'));
      for (let attempt = 0; attempt < 180 && control.isConnected; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 1800));
        if (!control.isConnected) break;
        const result = await send('status', { key });
        if (result.state === 'done' || result.state === 'failed') {
          announce(msg(result.state === 'done' ? 'done' : result.error));
          return;
        }
      }
    } catch (error) {
      announce(msg(error.message));
    } finally {
      control.disabled = false;
      delete control.dataset.busy;
    }
  }

  function insert(target, id, title, detail) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'suno-dl-control';
    const label = title ? chrome.i18n.getMessage('downloadSong', title) : msg('download');
    button.title = label;
    button.setAttribute('aria-label', label);
    const icon = document.createElement('span');
    icon.className = 'suno-dl-arrow';
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
    if (detail) {
      const text = document.createElement('span');
      text.textContent = msg('download');
      button.append(text);
    }
    button.addEventListener('pointerdown', event => event.stopPropagation());
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      if (event.isTrusted) void click(button, id);
    });
    target.after(button);
    controls.set(target, { id, button });
  }

  function scan() {
    scanFrame = 0;
    if (!chrome.runtime?.id) return;
    const desired = new Map();
    const visitedRows = new Map();
    const detailId = matchSong.exec(location.pathname)?.[1]?.toLowerCase();
    const detailTitle = detailId && document.querySelector('main h1, [role="main"] h1, h1');
    const detailActions = detailId && document.querySelector('button[aria-label="Download cover image"]');
    const detailTarget = detailTitle || detailActions;
    if (detailTarget) {
      const title = detailTitle?.textContent.trim() || document.title.split(/ [|–—] Suno/)[0].trim();
      desired.set(detailTarget, { id: detailId, title, detail: true });
    }

    const links = document.querySelectorAll('a[href^="/song/"], a[href^="https://suno.com/song/"]');
    for (const link of links) {
      const id = idFor(link);
      const title = link.textContent.trim();
      if (!id || !title || (detailTarget && id === detailId)) continue;
      if (link.parentElement?.closest('a, button, [role="button"]')) continue;
      const row = link.closest(rowSelector);
      if (row) {
        if (!visitedRows.has(row)) visitedRows.set(row, new Set());
        const seen = visitedRows.get(row);
        if (seen.has(id)) continue;
        seen.add(id);
      }
      const heading = link.closest('.clip-title-wrapper');
      desired.set(heading || link, { id, title, detail: false });
    }
    for (const [target, binding] of controls) {
      if (desired.get(target)?.id === binding.id && target.nextElementSibling === binding.button) continue;
      binding.button.remove();
      controls.delete(target);
    }
    for (const [target, { id, title, detail }] of desired) {
      if (!controls.has(target)) insert(target, id, title, detail);
    }
  }

  function schedule() {
    if (!scanFrame) scanFrame = requestAnimationFrame(scan);
  }
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
  window.addEventListener('popstate', schedule);
  schedule();
})();
