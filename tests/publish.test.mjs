import assert from 'node:assert/strict';
import test from 'node:test';
import { publish } from '../scripts/store-publish.mjs';
import { releaseInfo } from '../scripts/release-version.mjs';

const chrome = {
  CWS_PUBLISHER_ID: 'fixture-publisher', CWS_EXTENSION_ID: 'fixture-extension',
  CWS_CLIENT_ID: 'fixture-client', CWS_CLIENT_SECRET: 'fixture-secret', CWS_REFRESH_TOKEN: 'fixture-refresh',
};
const edge = { EDGE_PRODUCT_ID: 'fixture-product', EDGE_CLIENT_ID: 'fixture-client', EDGE_API_KEY: 'fixture-key' };
const packageBytes = Buffer.from('fixture package');
const noWait = () => Promise.resolve();

function mocked(sequence) {
  let index = 0;
  return {
    async fetcher(url, request) {
      const expected = sequence[index++];
      assert.ok(expected, 'Unexpected request');
      const [path, method, response, inspect] = expected;
      assert.ok(url.endsWith(path), url);
      assert.equal(request.method || 'GET', method);
      assert.equal(request.redirect, 'error');
      if (inspect) inspect(url, request);
      return response;
    },
    checked() { assert.equal(index, sequence.length); },
  };
}

test('matching release tags submit and main pushes only build', () => {
  const manifest = '1.2.3';
  const matching = { manifest, packageVersion: manifest,
    lock: { version: manifest, packages: { '': { version: manifest } } } };
  assert.deepEqual(releaseInfo({ ...matching, event: 'push', ref: 'refs/tags/v1.2.3' }), { version: manifest, release: true });
  assert.equal(releaseInfo({ ...matching, event: 'push', ref: 'refs/heads/main' }).release, false);
  assert.equal(releaseInfo({ ...matching, event: 'pull_request', ref: 'refs/pull/5/merge' }).release, false);
  assert.equal(releaseInfo({ ...matching, event: 'workflow_dispatch', ref: 'refs/heads/main' }).release, true);
  assert.equal(releaseInfo({ ...matching, event: 'workflow_dispatch', ref: 'refs/heads/work' }).release, false);
  assert.throws(() => releaseInfo({ ...matching, event: 'push', ref: 'refs/tags/v1.2.4' }), /match/);
  assert.throws(() => releaseInfo({ ...matching, packageVersion: '1.2.4' }), /share/);
});

test('Chrome checks its current status, polls upload, and requests standard review', async () => {
  const flow = mocked([
    ['/token', 'POST', Response.json({ access_token: 'fixture-access' })],
    [':fetchStatus', 'GET', Response.json({})],
    [':upload', 'POST', Response.json({ uploadState: 'IN_PROGRESS' }), (url, options) => {
      assert.match(url, /chromewebstore\.googleapis\.com\/upload\/v2\//);
      assert.deepEqual(options.body, packageBytes);
      assert.equal(options.headers.Authorization, 'Bearer fixture-access');
    }],
    [':fetchStatus', 'GET', Response.json({ lastAsyncUploadState: 'IN_PROGRESS' })],
    [':fetchStatus', 'GET', Response.json({ lastAsyncUploadState: 'SUCCEEDED' })],
    [':publish', 'POST', Response.json({ state: 'PENDING_REVIEW' }), (url, options) => {
      assert.deepEqual(JSON.parse(options.body), { publishType: 'DEFAULT_PUBLISH', blockOnWarnings: true });
    }],
  ]);
  await publish('chrome', '1.2.3', packageBytes, { env: chrome, fetcher: flow.fetcher, sleep: noWait, log() {} });
  flow.checked();
});

test('Chrome neither overwrites a pending review nor uploads a published version twice', async () => {
  for (const status of [
    { submittedItemRevisionStatus: { state: 'STAGED' } },
    { publishedItemRevisionStatus: { distributionChannels: [{ crxVersion: '1.2.3.0' }] } },
  ]) {
    const flow = mocked([
      ['/token', 'POST', Response.json({ access_token: 'fixture-access' })],
      [':fetchStatus', 'GET', Response.json(status)],
    ]);
    const attempt = publish('chrome', '1.2.3', packageBytes, {
      env: chrome, fetcher: flow.fetcher, sleep: noWait, log() {},
    });
    if (status.submittedItemRevisionStatus) await assert.rejects(attempt, /pending/);
    else await attempt;
    flow.checked();
  }
});

test('Edge accepts empty 202 responses and polls only its fixed origin', async () => {
  const flow = mocked([
    ['/draft/package', 'POST', new Response(null, { status: 202,
      headers: { Location: 'https://example.test/operations/upload-1' } })],
    ['/draft/package/operations/upload-1', 'GET', Response.json({ status: 'Succeeded' }), (url, options) => {
      assert.equal(new URL(url).host, 'api.addons.microsoftedge.microsoft.com');
      assert.equal(options.headers['X-ClientID'], 'fixture-client');
    }],
    ['/submissions', 'POST', new Response(null, { status: 202,
      headers: { Location: '/submissions/operations/review-1' } })],
    ['/submissions/operations/review-1', 'GET', Response.json({ status: 'InProgress' })],
    ['/submissions/operations/review-1', 'GET', Response.json({ status: 'Succeeded' })],
  ]);
  await publish('edge', '1.2.3', packageBytes, { env: edge, fetcher: flow.fetcher, sleep: noWait, log() {} });
  flow.checked();
});

test('a failed upload stops without submitting or repeating a mutation', async () => {
  const flow = mocked([
    ['/draft/package', 'POST', new Response('fixture API error', { status: 409 })],
  ]);
  await assert.rejects(
    publish('edge', '1.2.3', packageBytes, { env: edge, fetcher: flow.fetcher, sleep: noWait }),
    error => /HTTP 409/.test(error.message) && !error.message.includes('fixture API error'),
  );
  flow.checked();
});
