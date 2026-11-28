import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { filename, officialMedia } from '../extension/shared.mjs';
import { encodeWave } from '../extension/pcm.mjs';

test('download host allowlist rejects credentials, ports, spoofed domains and HTTP', async () => {
  const manifest = JSON.parse(await readFile(new URL('../extension/manifest.json', import.meta.url)));
  for (const host of manifest.host_permissions.filter(value => !value.startsWith('https://suno.com/'))) {
    assert.equal(officialMedia(host.replace('*', 'test.m4a')), true);
  }
  for (const url of [
    'http://cdn1.suno.ai/clip.mp3',
    'https://cdn1.suno.ai.example.com/clip.mp3',
    'https://user@cdn1.suno.ai/clip.mp3',
    'https://cdn1.suno.ai:8080/clip.mp3',
    'file:///tmp/song.mp3',
  ]) assert.equal(officialMedia(url), false);
});

test('filenames preserve CJK and emoji without turning titles into paths', () => {
  const id = '52b705ad-901c-4484-96c7-70833add0710';
  assert.equal(filename('.. /夜色🎶? ', id, 'wav'), `Suno Downloader/_夜色🎶_ [${id}].wav`);
  assert.equal(filename('...', id, 'm4a'), `Suno Downloader/Suno [${id}].m4a`);
});

test('WAV encoder writes signed interleaved PCM and a valid header', () => {
  const view = new DataView(encodeWave({
    numberOfChannels: 2, sampleRate: 48000, length: 2,
    getChannelData: channel => channel === 0 ? [-1, 0] : [1, -0.5],
  }));
  assert.equal(view.getUint32(4, true), 44);
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(24, true), 48000);
  assert.deepEqual([44, 46, 48, 50].map(offset => view.getInt16(offset, true)), [-32768, 32767, 0, -16384]);
});
