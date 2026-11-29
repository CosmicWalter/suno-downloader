import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:https';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { chromium } from 'playwright';

const extension = fileURLToPath(new URL('../extension', import.meta.url));
const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];
const tracks = ['Greenhouse Lights', 'Low Tide Radio', 'Morning Loop', 'A Quiet Afterglow']
  .map((title, index) => ({ id: ids[index], title, status: 'complete', is_download_unlocked: index !== 2,
    metadata: { duration: 2 } }));
const art = ['#dd8554,#5c193f,#25203f', '#247ea0,#172a48,#672a45',
  '#e3b467,#a03876,#312037', '#8759ba,#343562,#db8470'];

function fixturePage(song, zh) {
  const local = (en, chinese) => zh ? chinese : en;
  const songs = tracks.map((track, index) =>
    `<div class="clip-row" role="group" data-clip-id="${track.id}">
      <div class="cover" style="--cover:radial-gradient(circle at 30% 23%,${art[index]})"></div>
      <div class="track-info"><h2 class="clip-title-wrapper"><a href="/song/${track.id}">${track.title}</a></h2>
      <small>${['Warm piano · indie electronic','Downtempo · ambient','Analog pop · drum machine','Dream pop · soft synth'][index]}</small></div>
      <span class="version">${['v5','v5','v4.5','v5'][index]}</span>
      <small class="length">0:02</small><button class="more" aria-label="More options for ${track.title}" aria-haspopup="menu" aria-expanded="false" aria-controls="song-menu">···</button>
    </div>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${song?.title || local('Library', '曲库')} | Suno</title><style>
  *{box-sizing:border-box} :root{color-scheme:dark}
  body{margin:0;min-height:100vh;background:#111015;color:#faf7fb;font:14px system-ui,sans-serif}
  aside{width:220px;position:fixed;inset:0 auto 0 0;background:#141318;border-right:1px solid #2a2730;padding:32px 22px}
  .brand{font-size:27px;letter-spacing:-.055em;font-weight:850}.demo{color:#938a9e;margin:3px 0 43px}
  nav div{font-size:15px;padding:11px 12px;color:#bbb3c4;margin-bottom:4px}.here{border-radius:10px;background:#27222e;color:#fff!important;font-weight:650}
  main{margin-inline:220px auto;padding:42px 42px 76px}
  .hero{display:flex;align-items:center;gap:13px;min-height:50px}
  h1{margin:0;font-size:39px;letter-spacing:-.055em}.caption{margin:10px 0 27px;color:#b3aabf}
  .tabs{display:flex;gap:23px;padding:0 0 13px;border-bottom:1px solid #34303a;font-weight:650;color:#aca1b5}
  .tabs strong{color:#fff}
  .clip-row{display:grid;grid-template-columns:58px minmax(120px,1fr) 49px 46px 39px;gap:15px;align-items:center;padding:12px 8px;border-bottom:1px solid #292530}
  .clip-row:hover{background:#1b1721}
  .cover{width:54px;height:54px;border-radius:9px;background:repeating-linear-gradient(124deg,#fff1 0 1px,transparent 1px 9px),var(--cover);box-shadow:inset 0 0 0 1px #ffffff24}
  h2{margin:0 0 2px;font-size:15px}
  a{color:inherit;text-decoration:none}
  small{color:#b0a6b9}
  .version{font-size:11px;justify-self:start;border:1px solid #4c4057;color:#d8bee2;padding:2px 6px;border-radius:6px}
  .more{font-size:20px;letter-spacing:1px;width:35px;height:35px;border:0;border-radius:50%;background:#282331;color:inherit;cursor:pointer}
  .player{position:fixed;bottom:0;left:220px;right:0;border-top:1px solid #302637;padding:14px 35px;color:#b7a9bf;background:#17131c;display:flex;gap:20px;align-items:center}
  .player strong{color:white}.progress{height:3px;flex:1;background:linear-gradient(90deg,#ecacd8 23%,#35273d 23%)}
  #song-menu{position:fixed;width:215px;padding:6px;z-index:4;border:1px solid #504758;box-shadow:0 14px 50px #000a;border-radius:12px;background:#29242f}
  .hxc-menu-item{font-size:13px;font-weight:500;min-height:34px}.site-option{display:block;width:100%;padding:5px 10px;text-align:left;background:transparent;border:0;color:inherit;border-radius:5px}
  .site-option:hover{background:#3b3347}.suno-dl-entry{color:#f1c4f5}
  </style></head><body><aside><div class="brand">Suno</div><p class="demo">${local('Demo workspace', '演示工作空间')}</p><nav><div>${local('Home','首页')}</div><div>${local('Create','创作')}</div><div class="here">${local('Library','曲库')}</div><div>${local('Explore','探索')}</div></nav></aside><main>
  ${song ? `<div class="@container hero"><button aria-label="Download cover image">Cover</button><h1>${song.title}</h1><button class="more" aria-label="Song actions" aria-haspopup="menu" aria-expanded="false" aria-controls="song-menu">···</button></div>` : '<div class="hero"><h1>'+local('Library','曲库')+'</h1></div>'}
  <p class="caption">${local('Your music, organized.', '查看和整理曲目')}</p><div class="tabs"><strong>${local('Songs','曲目')}</strong><span>${local('Playlists','播放列表')}</span><span>${local('Workspaces','工作空间')}</span></div>
  <div>${songs}</div></main><div class="player"><span>▶</span><strong>Greenhouse Lights</strong><span class="progress"></span><small>0:00</small></div>
  <script>
  document.cookie = '__session=mock.token.signature; Path=/; Secure; SameSite=Lax';
  const menuButtons = document.querySelectorAll('[aria-controls="song-menu"]');
  function closeMenu(){document.getElementById('song-menu')?.remove();menuButtons.forEach(b=>b.setAttribute('aria-expanded','false'));}
  document.addEventListener('keydown',e=>{if(e.key==='Escape') closeMenu();});
  document.addEventListener('click',e=>{if(!e.target.closest('[aria-controls="song-menu"],#song-menu'))closeMenu()});
  menuButtons.forEach(button=>button.onclick=()=>{
    closeMenu();
    const menu=document.createElement('div'); menu.id='song-menu';menu.setAttribute('role','menu');
    menu.innerHTML=${JSON.stringify(zh ? ['重新混音','编辑详情','加入播放列表','分享','下载','移到回收站'] : ['Remix','Edit details','Add to playlist','Share','Download','Move to trash'])}.map(t=>'<button class="hxc-menu-item site-option" role="menuitem" aria-label="'+t+'">'+t+'</button>').join('');
    const r=button.getBoundingClientRect(); menu.style.left=Math.max(0,r.right-215)+'px';menu.style.top=Math.min(innerHeight-268,r.bottom+7)+'px';
    document.body.append(menu);button.setAttribute('aria-expanded','true');
  });
  </script></body></html>`;
}

async function capture(page, name, scratch) {
  const target = process.env.SUNO_STORE_SCREENSHOTS;
  if (!target) return;
  await mkdir(target, { recursive: true });
  const screenshot = join(scratch, name);
  await page.screenshot({ path: screenshot });
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', screenshot,
    '-vf', 'format=rgb24', '-frames:v', '1', join(target, name)]);
}

async function storageValue(page, area, key, accept, timeout = 12000) {
  const deadline = Date.now() + timeout;
  do {
    const value = await page.evaluate(async ({ area, key }) => (await chrome.storage[area].get(key))[key], { area, key });
    if (accept(value)) return value;
    await setTimeout(120);
  } while (Date.now() < deadline);
  throw new Error('Timed out waiting for ' + key);
}

test('Suno native song menu, batch WAV, and authorized audio formats', { timeout: 90000 }, async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'suno-downloader-'));
  const m4a = join(scratch, 'fixture.m4a');
  let context;
  let mediaServer;
  try {
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
      '-i', 'sine=frequency=440:duration=2', '-c:a', 'aac', m4a]);
    const mp3 = join(scratch, 'fixture.mp3');
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', m4a, mp3]);
    const sources = { '/fixture.m4a': await readFile(m4a), '/fixture.mp3': await readFile(mp3) };
    const keyPath = join(scratch, 'key.pem');
    const certPath = join(scratch, 'cert.pem');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=cdn1.suno.ai', '-keyout', keyPath, '-out', certPath], { stdio: 'ignore' });
    const cert = await readFile(certPath);
    const publicKey = new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' });
    const pin = createHash('sha256').update(publicKey).digest('base64');
    let mediaRequests = 0;
    // Offscreen extension pages are outside Playwright's page routing.
    mediaServer = createServer({ key: await readFile(keyPath), cert }, (request, response) => {
      const audio = sources[request.url];
      if (!audio) return response.writeHead(404).end();
      mediaRequests++;
      const type = request.url.endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg';
      response.writeHead(200, { 'content-type': type, 'content-length': audio.length });
      response.end(audio);
    });
    mediaServer.listen(0, '127.0.0.1');
    await once(mediaServer, 'listening');
    const fixturePort = mediaServer.address().port;
    let extensionPath = extension;
    const screenshotLanguage = process.env.SUNO_SCREENSHOT_LANGUAGE;
    if (screenshotLanguage) {
      assert.ok(['en', 'zh_CN'].includes(screenshotLanguage));
      extensionPath = join(scratch, 'extension');
      await cp(extension, extensionPath, { recursive: true });
      if (screenshotLanguage === 'en') {
        await rm(join(extensionPath, '_locales', 'zh_CN'), { recursive: true });
      } else {
        // Chrome can use the English locale of its host even with --lang set.
        await cp(join(extensionPath, '_locales', 'zh_CN'), join(extensionPath, '_locales', 'en'), { recursive: true });
      }
    }
    context = await chromium.launchPersistentContext(join(scratch, 'profile'), {
      channel: 'chromium', headless: true, locale: 'en-US',
      ignoreDefaultArgs: ['--disable-extensions'],
      args: ['--lang=en-US', '--disable-extensions-except=' + extensionPath, '--load-extension=' + extensionPath,
        '--no-proxy-server', '--ignore-certificate-errors-spki-list=' + pin,
        '--host-resolver-rules=MAP cdn1.suno.ai 127.0.0.1:' + fixturePort],
      acceptDownloads: true, downloadsPath: join(scratch, 'downloads'),
      viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1,
    });
    const serviceWorker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    context.setDefaultTimeout(12000);
    const chromeOrigin = serviceWorker.url().split('/').slice(0, 3).join('/');
    const labels = await serviceWorker.evaluate(() => {
      const message = (key, arg) => chrome.i18n.getMessage(key, arg);
      return { batch: message('batchTitle'), submit: message('batch', '2'),
        support: message('support'), locked: message('locked'), wave: message('waveLabel'),
        format: message('format'), done: message('done'), zh: message('batchTitle') === '批量下载' };
    });
    const calledExports = [];
    await context.route('https://suno.com/**', route => {
      const id = new URL(route.request().url()).pathname.split('/')[2];
      return route.fulfill({ contentType: 'text/html', body: fixturePage(tracks.find(track => track.id === id), labels.zh) });
    });
    await context.route('https://studio-api-prod.suno.com/**', async route => {
      const url = new URL(route.request().url());
      const headers = { 'access-control-allow-origin': 'https://suno.com',
        'access-control-allow-headers': 'authorization', 'access-control-allow-methods': 'GET,OPTIONS' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      assert.equal(route.request().method(), 'GET');
      assert.equal(route.request().headers().authorization, 'Bearer mock.token.signature');
      let json = [];
      if (url.pathname === '/api/feed/') json = tracks.filter(track => track.id === url.searchParams.get('ids'));
      else if (url.pathname.startsWith('/api/download/clip/')) {
        calledExports.push(url.pathname.split('/').at(-1));
        json = { ok: true, status: 'ready', download_url: 'https://cdn1.suno.ai/fixture.' + url.searchParams.get('format') };
      }
      return route.fulfill({ headers, json });
    });
    const suno = context.pages()[0];
    await suno.goto('https://suno.com/me');
    const nativeMenu = name => suno.getByRole('button', { name: 'More options for ' + name, exact: true });
    const menuOption = () => suno.getByRole('menuitem', { name: /^Suno Downloader/ });
    const downloadLabel = labels.zh ? '下载' : 'Download';
    await nativeMenu(tracks[0].title).click();
    await menuOption().waitFor();
    assert.equal(await menuOption().evaluate(el => el.previousElementSibling.getAttribute('aria-label')), downloadLabel);
    await capture(suno, '01-native-menu.png', scratch);
    await suno.getByRole('menuitem', { name: downloadLabel, exact: true }).press('ArrowDown');
    await suno.locator('.suno-dl-entry:focus').press('Enter');
    await suno.getByRole('dialog').getByText(tracks[0].title).waitFor();
    await capture(suno, '02-download-formats.png', scratch);
    await suno.keyboard.press('Escape');
    await suno.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.equal(calledExports.length, 0);

    const popup = await context.newPage();
    const consoleErrors = [];
    popup.on('pageerror', error => consoleErrors.push(error.message));
    await popup.goto(chromeOrigin + '/popup.html');
    assert.equal(await popup.locator('select, button').count(), 0);
    await popup.getByText(labels.support, { exact: true }).click();
    await popup.locator('.payment img[src]').last().waitFor();
    for (const img of await popup.locator('.payment img').all()) {
      assert.equal(await img.evaluate(async image => { await image.decode(); return image.naturalWidth > 0; }), true);
    }

    await suno.bringToFront();
    await suno.getByRole('button', { name: labels.batch, exact: true }).click();
    const dialog = suno.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: tracks[1].title }).check();
    await dialog.getByRole('checkbox', { name: tracks[0].title }).check();
    await dialog.getByRole('combobox', { name: labels.format }).selectOption('wav');
    await capture(suno, '03-batch-download.png', scratch);
    await dialog.getByRole('button', { name: labels.submit, exact: true }).click();
    try {
      await storageValue(popup, 'session', 'jobs', jobs => jobs?.filter(job => ['done', 'failed'].includes(job.state)).length === 2, 25000);
    } catch (error) {
      const states = await popup.evaluate(async () => (await chrome.storage.session.get('jobs')).jobs
        .map(job => [job.state, job.error]));
      throw new Error('Batch download states: ' + JSON.stringify(states), { cause: error });
    }
    assert.deepEqual(calledExports, [ids[1], ids[0]]);
    const states = await popup.evaluate(async () => (await chrome.storage.session.get('jobs')).jobs.map(job => [job.state, job.error ?? null]));
    assert.deepEqual(states, [['done', null], ['done', null]]);
    assert.equal(mediaRequests, 2);
    const files = await serviceWorker.evaluate(() => chrome.downloads.search({ state: 'complete' }));
    assert.equal(files.length, 2);
    for (const file of files) {
      const saved = await readFile(file.filename);
      assert.equal(saved.toString('ascii', 0, 4), 'RIFF', basename(file.filename));
      assert.equal(saved.toString('ascii', 8, 12), 'WAVE');
      assert.equal(saved.readUInt32LE(24), 48000);
    }

    await nativeMenu(tracks[2].title).click();
    await menuOption().click();
    await suno.getByRole('dialog').getByRole('button', { name: 'M4A', exact: true }).click();
    await suno.getByText(labels.locked).waitFor();
    assert.deepEqual(calledExports, [ids[1], ids[0]]);
    await suno.goto('https://suno.com/song/' + ids[3]);
    for (const format of ['m4a', 'mp3']) {
      await suno.getByRole('button', { name: 'Song actions', exact: true }).click();
      await menuOption().click();
      await suno.getByRole('dialog').getByText(tracks[3].title).waitFor();
      await suno.getByRole('dialog').getByRole('button', { name: format.toUpperCase(), exact: true }).click();
      const jobList = await storageValue(popup, 'session', 'jobs',
        items => items?.some(job => job.format === format && job.state === 'done'));
      const job = jobList.find(job => job.format === format && job.state === 'done');
      const downloaded = await serviceWorker.evaluate(id => chrome.downloads.search({ id }), job.downloadId);
      assert.deepEqual(await readFile(downloaded[0].filename), sources['/fixture.' + format]);
      await suno.getByText(labels.done).waitFor();
    }
    assert.equal(mediaRequests, 4);
    assert.deepEqual(consoleErrors, []);
  } finally {
    await context?.close();
    if (mediaServer?.listening) await new Promise(resolve => mediaServer.close(resolve));
    await rm(scratch, { force: true, recursive: true });
  }
});
