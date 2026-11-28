import { appendFileSync, readFileSync } from 'node:fs';

export function releaseInfo({ manifest, packageVersion, lock, event, ref }) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(manifest) ||
      manifest !== packageVersion || manifest !== lock.version ||
      manifest !== lock.packages?.['']?.version) {
    throw new Error('The extension manifest, package and lockfile must share a three-part version.');
  }

  const isTag = event === 'push' && ref.startsWith('refs/tags/');
  if (isTag && ref !== 'refs/tags/v' + manifest) throw new Error('The release tag must match the manifest version.');
  const manual = event === 'workflow_dispatch' && ref === 'refs/heads/main';
  return { version: manifest, release: isTag || manual };
}

if (process.env.GITHUB_OUTPUT) {
  const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
  const result = releaseInfo({
    manifest: read('../extension/manifest.json').version,
    packageVersion: read('../package.json').version,
    lock: read('../package-lock.json'),
    event: process.env.GITHUB_EVENT_NAME,
    ref: process.env.GITHUB_REF ?? '',
  });
  appendFileSync(process.env.GITHUB_OUTPUT, `version=${result.version}\nrelease=${result.release}\n`);
}
