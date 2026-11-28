export const songId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const formats = ['m4a', 'mp3', 'wav'];
export const activeStates = new Set(['queued', 'preparing', 'starting', 'downloading']);
export const songURL = id => 'https://suno.com/song/' + id;

const mediaHosts = new Set([
  'cdn1.suno.ai', 'cdn2.suno.ai', 'cdn1.suno.com', 'cdn2.suno.com',
  'suno-data-uploads.s3.amazonaws.com',
]);

export function officialMedia(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      !url.port && mediaHosts.has(url.hostname);
  } catch {
    return false;
  }
}

export function filename(title, id, format) {
  const safe = Array.from(String(title || '').normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu, '_').trim().replace(/^[. ]+|[. ]+$/g, ''))
    .slice(0, 72).join('') || 'Suno';
  return `Suno Downloader/${safe} [${id}].${format}`;
}

export function fail(code) {
  return Object.assign(new Error(code), { code });
}
