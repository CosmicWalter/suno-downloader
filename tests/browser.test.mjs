import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:https';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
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
const project = { id: '55555555-5555-4555-8555-555555555555', name: 'Demo workspace' };

function fixturePage(song) {
  return `<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box} body{margin:0;background:#181922;color:#f9f8fc;font:14px system-ui}
    header{padding:20px 34px;border-bottom:1px solid #323340;font-weight:750}
    main{margin:auto;max-width:600px;padding:24px 34px} h1{margin:0 0 13px;font-size:24px}
    li{list-style:none;padding:8px 0;border-top:1px solid #323340} ul{padding:0}
    h2{display:inline;margin:0;font-size:14px} a{color:inherit;text-decoration:none;font-weight:550} small{color:#b7b7ca}
    </style><header>Suno · Demo workspace</header><main>
    ${song ? `<title>${song.title} | Suno</title><button aria-label="Download cover image">Image</button>` : '<h1>Library</h1>'}
    <small>Demo songs</small><ul>${tracks.map(track =>
      `<li data-clip-id="${track.id}"><h2 class="clip-title-wrapper"><a href="/song/${track.id}">${track.title}</a></h2></li>`).join('')}</ul></main>
    <script>document.cookie = '__session=mock.token.signature; Path=/; Secure; SameSite=Lax';</script>`;
}

async function captureScreenshots(popup, suno, scratch) {
  const target = process.env.SUNO_STORE_SCREENSHOTS;
  if (!target) return;
  await mkdir(target, { recursive: true });
  await popup.addStyleTag({ content: 'body{margin:24px auto 0}' });
  await popup.screenshot({ path: join(scratch, 'popup.png') });
  await suno.screenshot({ path: join(scratch, 'suno.png') });
  // Store screenshots must be opaque PNG.
  for (const [input, output] of [['popup.png', '01-popup.png'], ['suno.png', '02-suno.png']]) {
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', join(scratch, input),
      '-vf', 'scale=1280:800:flags=lanczos,format=rgb24', '-frames:v', '1', join(target, output)]);
  }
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

test('Chrome MV3 popup, inline controls, authorized WAV, and denied export', { timeout: 90000 }, async () => {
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
    context = await chromium.launchPersistentContext(join(scratch, 'profile'), {
      channel: 'chromium', headless: true, locale: 'en-US',
      ignoreDefaultArgs: ['--disable-extensions'],
      args: ['--lang=en-US', '--disable-extensions-except=' + extension, '--load-extension=' + extension,
        '--no-proxy-server', '--ignore-certificate-errors-spki-list=' + pin,
        '--host-resolver-rules=MAP cdn1.suno.ai 127.0.0.1:' + fixturePort],
      acceptDownloads: true, downloadsPath: join(scratch, 'downloads'),
      viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1,
    });
    const serviceWorker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    context.setDefaultTimeout(12000);
    const chromeOrigin = serviceWorker.url().split('/').slice(0, 3).join('/');
    const labels = await serviceWorker.evaluate(({ tracks }) => {
      const message = (key, arg) => chrome.i18n.getMessage(key, arg);
      return {
        downloads: tracks.map(track => message('downloadSong', track.title)),
        selects: tracks.map(track => message('selectSong', track.title)),
        connected: message('connected'), batch: message('batch', '2'),
        support: message('support'), locked: message('locked'),
      };
    }, { tracks });
    const calledExports = [];
    await context.route('https://suno.com/**', route => {
      const id = new URL(route.request().url()).pathname.split('/')[2];
      return route.fulfill({ contentType: 'text/html', body: fixturePage(tracks.find(track => track.id === id)) });
    });
    await context.route('https://studio-api-prod.suno.com/**', async route => {
      const url = new URL(route.request().url());
      const headers = { 'access-control-allow-origin': 'https://suno.com',
        'access-control-allow-headers': 'authorization', 'access-control-allow-methods': 'GET,OPTIONS' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      assert.equal(route.request().method(), 'GET');
      assert.equal(route.request().headers().authorization, 'Bearer mock.token.signature');
      let json = [];
      if (url.pathname === '/api/project/me') json = { projects: [project] };
      else if (url.pathname.startsWith('/api/project/')) json = url.searchParams.get('page') === '0' ? { project_clips: [tracks[1]] } : [];
      else if (url.pathname === '/api/feed/v2') json = url.searchParams.get('page') === '0' ? tracks : [];
      else if (url.pathname === '/api/feed/') json = tracks.filter(track => track.id === url.searchParams.get('ids'));
      else if (url.pathname.startsWith('/api/download/clip/')) {
        calledExports.push(url.pathname.split('/').at(-1));
        json = { ok: true, status: 'ready', download_url: 'https://cdn1.suno.ai/fixture.' + url.searchParams.get('format') };
      }
      return route.fulfill({ headers, json });
    });
    const suno = context.pages()[0];
    await suno.goto('https://suno.com/me');
    await suno.getByRole('button', { name: labels.downloads[0], exact: true }).waitFor();
    assert.equal(await suno.locator('.suno-dl-control').count(), 4);

    const popup = await context.newPage();
    const consoleErrors = [];
    popup.on('pageerror', error => consoleErrors.push(error.message));
    await popup.goto(chromeOrigin + '/popup.html');
    await popup.getByText(labels.connected, { exact: true }).waitFor();
    await popup.getByRole('option', { name: project.name }).waitFor({ state: 'attached' });
    await captureScreenshots(popup, suno, scratch);
    await popup.getByRole('button', { name: labels.downloads[2], exact: true }).waitFor();
    assert.equal(await popup.getByRole('button', { name: labels.downloads[2], exact: true }).isDisabled(), true);

    await popup.locator('#workspace').selectOption(project.id);
    await popup.getByRole('checkbox', { name: labels.selects[1], exact: true }).check();
    await popup.locator('#workspace').selectOption('');
    await popup.locator('#search').fill('greenhouse');
    await popup.getByRole('checkbox', { name: labels.selects[0], exact: true }).check();
    await popup.getByRole('button', { name: labels.batch, exact: true }).waitFor();

    await popup.getByText(labels.support, { exact: true }).click();
    await popup.locator('.payment img[src]').last().waitFor();
    for (const img of await popup.locator('.payment img').all()) {
      assert.equal(await img.evaluate(async image => { await image.decode(); return image.naturalWidth > 0; }), true);
    }
    await popup.getByText(labels.support, { exact: true }).click();

    await popup.locator('#format').selectOption('wav');
    await storageValue(popup, 'local', 'format', value => value === 'wav');
    await popup.getByRole('button', { name: labels.batch, exact: true }).click();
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

    await suno.getByRole('button', { name: labels.downloads[2], exact: true }).click();
    await suno.getByText(labels.locked).waitFor();
    assert.deepEqual(calledExports, [ids[1], ids[0]]);
    await suno.goto('https://suno.com/song/' + ids[3]);
    await suno.getByRole('button', { name: labels.downloads[3], exact: true }).waitFor();
    assert.equal(await suno.locator('button[aria-label="Download cover image"] + button.suno-dl-control').count(), 1);
    for (const format of ['m4a', 'mp3']) {
      await popup.locator('#format').selectOption(format);
      await storageValue(popup, 'local', 'format', value => value === format);
      await suno.getByRole('button', { name: labels.downloads[3], exact: true }).click();
      const jobList = await storageValue(popup, 'session', 'jobs',
        items => items?.some(job => job.format === format && job.state === 'done'));
      const job = jobList.find(job => job.format === format && job.state === 'done');
      const downloaded = await serviceWorker.evaluate(id => chrome.downloads.search({ id }), job.downloadId);
      assert.deepEqual(await readFile(downloaded[0].filename), sources['/fixture.' + format]);
      await suno.locator('button[aria-label="Download cover image"] + button.suno-dl-control:enabled').waitFor();
    }
    assert.equal(mediaRequests, 4);
    assert.deepEqual(consoleErrors, []);
  } finally {
    await context?.close();
    if (mediaServer?.listening) await new Promise(resolve => mediaServer.close(resolve));
    await rm(scratch, { force: true, recursive: true });
  }
});
