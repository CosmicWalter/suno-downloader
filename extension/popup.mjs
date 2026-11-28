import { activeStates, formats, songURL } from './shared.mjs';

const $ = id => document.getElementById(id);
const msg = (key, args) => chrome.i18n.getMessage(key, args);
const errorText = code => msg(code || 'downloadError') || msg('downloadError');
let tabId;
let currentSong;
let clips = new Map();
const selected = new Set();
let page = 0;
let hasMore = false;
let loadRequest = 0;
let historyRequest = 0;
let history = [];
let busy = false;
let ready = false;

document.documentElement.lang = chrome.i18n.getUILanguage();
for (const item of document.querySelectorAll('[data-i18n]')) item.textContent = msg(item.dataset.i18n);
for (const item of document.querySelectorAll('[data-aria]')) {
  item.setAttribute(item.tagName === 'IMG' ? 'alt' : 'aria-label', msg(item.dataset.aria));
}
$('search').placeholder = msg('searchPlaceholder');
$('version').textContent = 'v' + chrome.runtime.getManifest().version;

const { format = 'm4a' } = await chrome.storage.local.get('format');
$('format').value = formats.includes(format) ? format : 'm4a';
$('format').onchange = () => chrome.storage.local.set({ format: $('format').value });

async function send(type, fields) {
  const result = await chrome.runtime.sendMessage({ target: 'downloader', type, tabId, ...fields });
  if (!result || result.error) throw new Error(result?.error || 'connection');
  return result.data;
}

function visibleSongs() {
  const term = $('search').value.trim().toLocaleLowerCase();
  return [...clips.values()].filter(song => (song.title || msg('untitled')).toLocaleLowerCase().includes(term));
}

function labelSong(song) {
  return song.title || msg('untitled');
}

function songLink(song) {
  const link = document.createElement('a');
  link.className = 'song-title';
  link.textContent = labelSong(song);
  link.href = songURL(song.id);
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

function button(label, action) {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'quiet';
  item.textContent = label;
  item.onclick = action;
  return item;
}

function updateToolbar() {
  const visible = visibleSongs().filter(song => song.ready && song.unlocked);
  const held = visible.filter(song => selected.has(song.id)).length;
  $('select-visible').checked = Boolean(visible.length && held === visible.length);
  $('select-visible').indeterminate = held > 0 && held < visible.length;
  $('select-visible').disabled = !visible.length || busy;
  $('clear').disabled = !selected.size || busy;
  $('batch').disabled = !selected.size || busy;
  $('batch').textContent = msg('batch', String(selected.size));
}

function renderSongs() {
  const visible = visibleSongs();
  $('songs').replaceChildren(...visible.map(song => {
    const row = document.createElement('li');
    row.className = 'song';
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = selected.has(song.id);
    check.disabled = !song.ready || !song.unlocked;
    check.setAttribute('aria-label', msg('selectSong', labelSong(song)));
    check.onchange = () => {
      if (check.checked) selected.add(song.id);
      else selected.delete(song.id);
      updateToolbar();
    };
    const name = document.createElement('div');
    name.append(songLink(song));
    const detail = document.createElement('small');
    const seconds = Math.floor(song.duration);
    detail.textContent = !song.ready ? msg('notReadyShort') : !song.unlocked ? msg('lockedShort') :
      seconds > 0 ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : '';
    if (detail.textContent) name.append(detail);
    const download = button(msg('download'), () => enqueue([song.id]));
    download.disabled = busy || check.disabled;
    download.setAttribute('aria-label', msg('downloadSong', labelSong(song)));
    row.append(check, name, download);
    return row;
  }));
  $('more').hidden = !hasMore;
  updateToolbar();
}

function showNotice(text) {
  $('notice').textContent = text;
}

function renderHistory() {
  $('activity').hidden = !history.length;
  $('activity-count').textContent = String(history.length);
  $('jobs').replaceChildren(...[...history].reverse().map(job => {
    const row = document.createElement('li');
    row.className = 'song job';
    const body = document.createElement('div');
    body.append(songLink(job));
    const status = document.createElement('small');
    status.textContent = job.format.toUpperCase() + ' · ' +
      (job.state === 'failed' ? errorText(job.error) : msg(job.state));
    body.append(status);
    row.append(body);
    if (['failed', 'done'].includes(job.state)) {
      if (job.error === 'locked') {
        const link = songLink({ ...job, title: msg('openSong') });
        row.append(link);
      } else if (job.state === 'failed') {
        const retry = button(msg('retry'), () => enqueue([job.id], job.format));
        row.append(retry);
      }
    }
    return row;
  }));
}

async function loadHistory() {
  const request = ++historyRequest;
  const result = await chrome.storage.session.get('jobs');
  if (request !== historyRequest) return;
  history = result.jobs || [];
  renderHistory();
}

async function enqueue(ids, output = $('format').value) {
  if (busy) return;
  if (ids.length > 50) return showNotice(msg('batchLimit'));
  busy = true;
  updateToolbar();
  try {
    await send('enqueue', { ids, format: output });
    $('activity').open = true;
    await loadHistory();
    showNotice(msg('added'));
  } catch (error) {
    showNotice(errorText(error.message));
  } finally {
    busy = false;
    updateToolbar();
  }
}

async function loadPage(reset = false) {
  const request = ++loadRequest;
  if (reset) {
    clips = new Map();
    page = 0;
    hasMore = false;
    renderSongs();
  }
  const workspace = $('workspace').value;
  $('more').disabled = true;
  showNotice(msg('loading'));
  try {
    const songs = await send('library', { workspace, page });
    if (request !== loadRequest) return false;
    let added = 0;
    for (const song of songs) {
      if (!clips.has(song.id)) added++;
      clips.set(song.id, song);
      if (!song.ready || !song.unlocked) selected.delete(song.id);
    }
    page++;
    hasMore = songs.length > 0 && added > 0 && page <= 999;
    showNotice(clips.size ? '' : msg('emptyLibrary'));
    renderSongs();
    return true;
  } catch (error) {
    if (request === loadRequest) showNotice(errorText(error.message));
    return false;
  } finally {
    if (request === loadRequest) $('more').disabled = false;
  }
}

async function connect() {
  $('refresh').disabled = true;
  $('workspace').disabled = true;
  $('current').hidden = true;
  $('connection').textContent = msg('loading');
  $('connection').dataset.error = 'false';
  ++loadRequest;
  try {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    const context = await send('context', { tabId: active?.id });
    tabId = context.tabId;
    currentSong = context.song;
    $('current').hidden = !currentSong;
    ready = await loadPage(true);
    if (ready) {
      try {
        const workspaces = await send('workspaces');
        const value = $('workspace').value;
        $('workspace').replaceChildren(new Option(msg('allSongs'), ''),
          ...workspaces.map(workspace => new Option(workspace.name || msg('untitled'), workspace.id)));
        if ([...$('workspace').options].some(option => option.value === value)) $('workspace').value = value;
        else if (value) await loadPage(true);
      } catch {
        // The library is usable even when the separate workspace request fails.
      }
    }
    $('connection').textContent = msg(ready ? 'connected' : 'needsSuno');
    $('connection').dataset.error = String(!ready);
  } catch (error) {
    ready = false;
    $('connection').textContent = msg('needsSuno');
    $('connection').dataset.error = 'true';
    showNotice(errorText(error.message));
  } finally {
    $('refresh').disabled = false;
    $('workspace').disabled = !ready;
  }
}

$('workspace').append(new Option(msg('allSongs'), ''));
$('workspace').onchange = () => loadPage(true);
$('more').onclick = () => loadPage();
$('search').oninput = renderSongs;
$('refresh').onclick = connect;
$('current').onclick = () => enqueue([currentSong]);
$('batch').onclick = () => enqueue([...selected]);
$('clear').onclick = () => { selected.clear(); renderSongs(); };
$('select-visible').onchange = () => {
  for (const song of visibleSongs().filter(song => song.ready && song.unlocked)) {
    if ($('select-visible').checked) selected.add(song.id);
    else selected.delete(song.id);
  }
  renderSongs();
};
$('chrome-downloads').onclick = event => {
  event.preventDefault();
  void chrome.tabs.create({ url: 'chrome://downloads/' });
};
document.querySelector('.support details').addEventListener('toggle', event => {
  if (!event.target.open) return;
  for (const image of event.target.querySelectorAll('img[data-src]')) {
    image.src = image.dataset.src;
    delete image.dataset.src;
  }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.jobs) void loadHistory();
});
renderSongs();
await Promise.all([connect(), loadHistory()]);
if (history.some(job => activeStates.has(job.state))) $('activity').open = true;
