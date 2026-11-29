import { fail } from './shared.mjs';

export async function suno(tabId, operation, args) {
  let result;
  try {
    [{ result }] = await chrome.scripting.executeScript({
      target: { tabId }, world: 'MAIN', func: requestInSuno, args: [operation, args ?? {}],
    });
  } catch {
    throw fail('connection');
  }
  if (!result?.data) throw fail(result?.error || 'connection');
  return result.data;
}

// Chrome serializes this function into the signed-in Suno tab.
export async function requestInSuno(operation, args) {
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  if (location.origin !== 'https://suno.com') return { error: 'connection' };
  let path;
  if (operation === 'song' && uuid.test(args.id)) path = '/api/feed/?ids=' + args.id;
  if (operation === 'export' && uuid.test(args.id) && ['m4a', 'mp3'].includes(args.format)) {
    path = '/api/download/clip/' + args.id + '?format=' + args.format;
  }
  if (!path) return { error: 'invalid' };

  try {
    let token;
    if (window.Clerk?.session) {
      let timeout;
      try {
        token = await Promise.race([
          window.Clerk.session.getToken(),
          new Promise(resolve => { timeout = setTimeout(resolve, 5000); }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
    }
    if (!token) {
      const entry = document.cookie.split('; ').find(part => part.startsWith('__session='));
      token = entry ? decodeURIComponent(entry.slice('__session='.length)) : '';
    }
    if (!token || token.length > 8192 || token.split('.').length !== 3) return { error: 'signin' };
    const response = await fetch('https://studio-api-prod.suno.com' + path, {
      headers: { authorization: 'Bearer ' + token }, credentials: 'omit',
      redirect: 'error', signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      return { error: { 401: 'signin', 403: 'denied', 404: 'missing', 429: 'busy' }[response.status] || 'connection' };
    }
    const body = await response.json();
    const label = item => typeof item === 'string' ? item.slice(0, 180) : '';
    if (operation === 'export') {
      if (body?.ok === true && body.status === 'ready' && typeof body.download_url === 'string') {
        return { data: { url: body.download_url } };
      }
      if (body?.status === 'processing') return { data: { waiting: true } };
      return { error: body?.status === 'rate_limited' ? 'busy' : 'denied' };
    }
    const rows = Array.isArray(body) ? body : body?.clips ?? body?.project_clips ?? body?.feed;
    if (!Array.isArray(rows)) return { error: 'connection' };
    const clips = rows.map(item => item?.clip ?? item).filter(item => uuid.test(item?.id)).slice(0, 100)
      .map(item => ({ id: item.id, title: label(item.title), ready: item.status === 'complete',
        unlocked: item.is_download_unlocked === true, duration: Number(item.metadata?.duration) || 0 }));
    const song = clips.find(item => item.id.toLowerCase() === args.id);
    return song ? { data: song } : { error: 'missing' };
  } catch {
    return { error: 'connection' };
  }
}
