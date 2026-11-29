import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const credentials = {
  chrome: ['CWS_PUBLISHER_ID', 'CWS_EXTENSION_ID', 'CWS_CLIENT_ID', 'CWS_CLIENT_SECRET', 'CWS_REFRESH_TOKEN'],
  edge: ['EDGE_PRODUCT_ID', 'EDGE_CLIENT_ID', 'EDGE_API_KEY'],
};
const pending = new Set(['PENDING_REVIEW', 'STAGED']);
const submitted = new Set([...pending, 'PUBLISHED', 'PUBLISHED_TO_TESTERS']);

function compareVersion(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const delta = (left[i] || 0) - (right[i] || 0);
    if (delta) return Math.sign(delta);
  }
  return 0;
}

export async function publish(store, version, bytes, {
  env = process.env, fetcher = fetch, sleep = delay, log = console.log, pollLimit = 60,
} = {}) {
  if (!Object.hasOwn(credentials, store)) throw new Error('Expected a store named chrome or edge.');
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a three-part package version.');
  const missing = credentials[store].filter(name => !env[name]?.trim());
  if (missing.length) throw new Error('Missing environment secrets: ' + missing.join(', '));

  async function request(url, options, label, expected) {
    let response;
    try {
      response = await fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(60_000) });
    } catch {
      throw new Error(label + ' did not return a response. Check the store dashboard before retrying.');
    }
    if (!response.ok || (expected && response.status !== expected)) {
      throw new Error(label + ' returned HTTP ' + response.status + '. Check the store dashboard before retrying.');
    }
    return response;
  }

  async function json(url, options, label) {
    const response = await request(url, options, label);
    try {
      return await response.json();
    } catch {
      throw new Error(label + ' returned an unreadable response. Check the dashboard before retrying.');
    }
  }

  async function poll(read, waiting, success, label) {
    for (let i = 0; i < pollLimit; i++) {
      const state = await read();
      if (state === success) return;
      if (state !== waiting) throw new Error(label + ' failed. Check the store dashboard.');
      if (i + 1 < pollLimit) await sleep(10_000);
    }
    throw new Error(label + ' timed out. Check the store dashboard before retrying.');
  }

  if (store === 'chrome') {
    const { access_token: token } = await json('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: env.CWS_CLIENT_ID, client_secret: env.CWS_CLIENT_SECRET,
        refresh_token: env.CWS_REFRESH_TOKEN, grant_type: 'refresh_token',
      }),
    }, 'Chrome OAuth');
    if (typeof token !== 'string' || !token) throw new Error('Chrome OAuth did not return an access token.');

    const headers = { Authorization: 'Bearer ' + token };
    const item = `publishers/${encodeURIComponent(env.CWS_PUBLISHER_ID)}/items/${encodeURIComponent(env.CWS_EXTENSION_ID)}`;
    const baseURL = 'https://chromewebstore.googleapis.com';
    const status = () => json(`${baseURL}/v2/${item}:fetchStatus`, { headers }, 'Chrome status');
    const current = await status();
    const live = current.publishedItemRevisionStatus?.distributionChannels ?? [];
    if (live.some(channel => /^\d+(?:\.\d+){1,3}$/.test(channel.crxVersion) &&
        compareVersion(channel.crxVersion, version) >= 0)) {
      log('Chrome already has this version or a newer version. Nothing was uploaded.');
      return;
    }
    if (pending.has(current.submittedItemRevisionStatus?.state) ||
        current.lastAsyncUploadState === 'IN_PROGRESS') {
      throw new Error('Chrome already has an upload or review pending. Check the dashboard before retrying.');
    }

    const uploaded = await json(`${baseURL}/upload/v2/${item}:upload`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/zip' }, body: bytes,
    }, 'Chrome upload');
    if (uploaded.uploadState === 'IN_PROGRESS') {
      await poll(async () => (await status()).lastAsyncUploadState, 'IN_PROGRESS', 'SUCCEEDED', 'Chrome upload');
    } else if (uploaded.uploadState !== 'SUCCEEDED') {
      throw new Error('Chrome upload failed. Check the store dashboard.');
    }
    const result = await json(`${baseURL}/v2/${item}:publish`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ publishType: 'DEFAULT_PUBLISH', blockOnWarnings: true }),
    }, 'Chrome submission');
    if (!submitted.has(result.state)) throw new Error('Chrome did not confirm the submission. Check the dashboard.');
    log('Chrome accepted the submission. Review status is available in the dashboard.');
    return;
  }

  const url = 'https://api.addons.microsoftedge.microsoft.com/v1/products/' +
    encodeURIComponent(env.EDGE_PRODUCT_ID) + '/submissions';
  const headers = { Authorization: 'ApiKey ' + env.EDGE_API_KEY, 'X-ClientID': env.EDGE_CLIENT_ID };
  async function operation(endpoint, contentType, body, label) {
    const accepted = await request(endpoint, {
      method: 'POST', headers: { ...headers, 'Content-Type': contentType }, body,
    }, label, 202);
    const location = accepted.headers.get('Location');
    const id = location?.match(/\/operations\/([\w-]+)\/?$/)?.[1];
    if (!id) throw new Error(label + ' accepted the request but did not return an operation ID. Check the dashboard.');
    // Keep the credentialed polling call on the fixed Microsoft API origin.
    await poll(async () => (await json(endpoint + '/operations/' + id, { headers }, label)).status,
      'InProgress', 'Succeeded', label);
  }
  await operation(url + '/draft/package', 'application/zip', bytes, 'Edge upload');
  await operation(url, 'application/json', JSON.stringify({
    notes: 'Sign in to Suno. Open an already unlocked song’s More options menu and choose Suno Downloader, then M4A or WAV. The extension saves authorized Suno audio and supports local WAV conversion.',
  }), 'Edge submission');
  log('Edge accepted the submission. Certification status is available in Partner Center.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , store, version, path] = process.argv;
  Promise.resolve().then(async () => publish(store, version, await readFile(path))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
