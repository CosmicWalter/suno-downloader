import { encodeWave } from './pcm.mjs';
import { officialMedia } from './shared.mjs';

const blobs = new Map();
const byteLimit = 48 * 1024 ** 2;

function release(key) {
  const entry = blobs.get(key);
  if (!entry) return;
  URL.revokeObjectURL(entry.url);
  clearTimeout(entry.timer);
  blobs.delete(key);
}

async function toWave({ url, duration, key }) {
  if (!officialMedia(url)) return { error: 'source' };
  try {
    const response = await fetch(url, {
      credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(45000),
    });
    if (!response.ok || !response.body) return { error: 'waveError' };
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > byteLimit) {
        await reader.cancel();
        return { error: 'waveError' };
      }
      chunks.push(value);
    }
    const audioBytes = await new Blob(chunks).arrayBuffer();
    // OfflineAudioContext decodes without creating an audio output.
    const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(audioBytes);
    if (!Number.isFinite(duration) || duration <= 0 ||
        Math.abs(audio.duration - duration) > Math.max(1, Math.min(3, duration * 0.005))) {
      return { error: 'durationError' };
    }
    const wav = new Blob([encodeWave(audio)], { type: 'audio/wav' });
    release(key);
    const result = URL.createObjectURL(wav);
    const timer = setTimeout(() => release(key), 15 * 60 * 1000);
    blobs.set(key, { url: result, timer });
    return { url: result };
  } catch {
    return { error: 'waveError' };
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.target !== 'wave' || sender.id !== chrome.runtime.id || sender.tab) return;
  if (message.type === 'release') {
    release(message.key);
    reply({});
  }
  if (message.type === 'prepare') {
    toWave(message).then(reply);
    return true;
  }
});
