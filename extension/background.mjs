import { activeStates, fail, filename, formats, officialMedia, songId } from './shared.mjs';
import { suno } from './suno.mjs';

const ALARM = 'download-queue';
const HISTORY_LIMIT = 100;
let running;
let writes = Promise.resolve();

async function jobs() {
  return (await chrome.storage.session.get('jobs')).jobs ?? [];
}

function editJobs(edit) {
  const change = writes.then(async () => {
    const list = await jobs();
    const result = edit(list);
    await chrome.storage.session.set({ jobs: list });
    return result;
  });
  writes = change.catch(() => {});
  return change;
}

const update = (job, patch) => editJobs(list => {
  Object.assign(list.find(item => item.key === job.key), patch);
});

async function sunoTab(preferred) {
  const tabs = await chrome.tabs.query({ url: 'https://suno.com/*' });
  const tab = tabs.find(item => item.id === preferred) ??
    tabs.sort((a, b) => Number(b.active) - Number(a.active) || (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  if (!tab) throw fail('openSuno');
  return tab;
}

async function exportURL(job, tabId) {
  const start = Date.now();
  const format = job.format === 'wav' ? 'm4a' : job.format;
  do {
    const response = await suno(tabId, 'export', { id: job.id, format });
    if (!response.waiting) {
      if (!officialMedia(response.url)) throw fail('source');
      return response.url;
    }
    await new Promise(resolve => setTimeout(resolve, 1800));
  } while (Date.now() - start < 90000);
  throw fail('timeout');
}

async function prepareWave(url, duration, key) {
  if (!(await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length) {
    await chrome.offscreen.createDocument({
      url: 'wave.html', reasons: ['BLOBS'],
      justification: 'Decode an authorized download locally and hold a WAV blob until Chrome saves it.',
    });
  }
  const result = await chrome.runtime.sendMessage({ target: 'wave', type: 'prepare', url, duration, key });
  if (result?.error) throw fail(result.error);
  if (!result?.url?.startsWith('blob:' + chrome.runtime.getURL(''))) throw fail('waveError');
  return result.url;
}

async function releaseWave(job) {
  if (job.format === 'wav') {
    await chrome.runtime.sendMessage({ target: 'wave', type: 'release', key: job.key }).catch(() => {});
  }
}

async function runQueue() {
  const keepAlive = setInterval(() => { void chrome.runtime.getPlatformInfo().catch(() => {}); }, 12000);
  try {
    while (true) {
      const job = (await jobs()).find(item => activeStates.has(item.state));
      if (!job) return;
      if (job.state === 'starting') {
        await update(job, { state: 'failed', error: 'checkDownloads' });
        continue;
      }
      if (job.state === 'downloading') {
        const [transfer] = await chrome.downloads.search({ id: job.downloadId });
        if (transfer?.state === 'in_progress') return;
        await update(job, transfer?.state === 'complete'
          ? { state: 'done' } : { state: 'failed', error: 'interrupted' });
        await releaseWave(job);
        continue;
      }
      try {
        await update(job, { state: 'preparing' });
        const tab = await sunoTab(job.tabId);
        const song = await suno(tab.id, 'song', { id: job.id });
        if (song.title) await update(job, { title: song.title });
        if (!song.ready) throw fail('notReady');
        if (!song.unlocked) throw fail('locked');
        const authorized = await exportURL(job, tab.id);
        const url = job.format === 'wav' ? await prepareWave(authorized, song.duration, job.key) : authorized;
        await update(job, { state: 'starting' });
        const downloadId = await chrome.downloads.download({
          url, filename: filename(song.title, job.id, job.format),
          saveAs: false, conflictAction: 'uniquify',
        });
        await update(job, { state: 'downloading', downloadId });
      } catch (error) {
        await releaseWave(job);
        await update(job, { state: 'failed', error: error.code || 'downloadError' });
      }
    }
  } finally {
    clearInterval(keepAlive);
  }
}

function wake() {
  if (!running) {
    running = runQueue().catch(() => {}).finally(async () => {
      running = undefined;
      if ((await jobs()).some(item => activeStates.has(item.state))) {
        await chrome.alarms.create(ALARM, { delayInMinutes: 0.5 });
      }
    });
  }
}

async function enqueue(ids, format, tabId) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 ||
      !ids.every(id => typeof id === 'string' && songId.test(id)) || !formats.includes(format)) {
    throw fail('invalid');
  }
  const keys = await editJobs(list => {
    const unique = [...new Set(ids.map(id => id.toLowerCase()))];
    const pending = list.filter(job => activeStates.has(job.state));
    const newJobs = unique.filter(id => !pending.some(job => job.id === id && job.format === format));
    if (pending.length + newJobs.length > 100) throw fail('queueFull');
    const keep = HISTORY_LIMIT - pending.length - newJobs.length;
    const remove = Math.max(0, list.length - pending.length - keep);
    let discarded = 0;
    for (let index = 0; index < list.length && discarded < remove;) {
      if (activeStates.has(list[index].state)) index++;
      else {
        list.splice(index, 1);
        discarded++;
      }
    }
    return unique.map(id => {
      const existing = pending.find(job => job.id === id && job.format === format);
      if (existing) return existing.key;
      const key = crypto.randomUUID();
      list.push({ key, id, tabId, format, state: 'queued' });
      return key;
    });
  });
  await chrome.alarms.create(ALARM, { delayInMinutes: 0.5 });
  wake();
  return keys;
}

function songPage(url) {
  const match = /^https:\/\/suno\.com\/song\/([^/?#]+)/i.exec(url || '');
  return match && songId.test(match[1]) ? match[1].toLowerCase() : null;
}

async function handle(message, sender, popup) {
  if (message.type === 'enqueue') {
    if (!popup && message.ids?.length !== 1) throw fail('invalid');
    const { format = 'm4a' } = await chrome.storage.local.get('format');
    return enqueue(message.ids, popup ? message.format : format, popup ? message.tabId : sender.tab?.id);
  }
  if (message.type === 'status' && typeof message.key === 'string') {
    const job = (await jobs()).find(item => item.key === message.key);
    if (job && job.tabId === sender.tab?.id) return { state: job.state, error: job.error };
    // Jobs can expire from the active session.
    if (!job) return { state: 'failed', error: 'interrupted' };
  }
  if (!popup) throw fail('invalid');
  if (message.type === 'context') {
    const tab = await sunoTab(message.tabId);
    return { tabId: tab.id, song: songPage(tab.url) };
  }
  if (message.type === 'library') {
    const tab = await sunoTab(message.tabId);
    return suno(tab.id, 'library', { page: message.page, workspace: message.workspace });
  }
  if (message.type === 'workspaces') {
    const tab = await sunoTab(message.tabId);
    return suno(tab.id, 'workspaces');
  }
  throw fail('invalid');
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.target !== 'downloader' || sender.id !== chrome.runtime.id) return;
  const popup = sender.url?.split('?')[0] === chrome.runtime.getURL('popup.html');
  const inline = sender.origin === 'https://suno.com' && sender.frameId === 0 && sender.tab;
  if (!popup && !inline) return;
  handle(message, sender, popup).then(data => reply({ data }),
    error => reply({ error: error.code || 'connection' }));
  return true;
});

chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === ALARM) wake(); });
chrome.downloads.onChanged.addListener(delta => { if (delta.state) wake(); });
