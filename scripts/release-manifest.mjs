import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MANIFEST_PATH = 'release-manifest.json';
export const SHA_PATTERN = /^[a-f0-9]{40}$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;
const ASSET_PATH = /^(?!\/)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\\?#\x00-\x1f]+$/;
const SHELL_FILES = ['index.html', 'sw.js'];

function hash(body) {
  return createHash('sha256').update(body).digest('hex');
}

function digestFiles(files) {
  return hash(JSON.stringify(Object.entries(files).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)));
}

export function buildReleaseManifest(directory, revision = null) {
  if (revision !== null && !SHA_PATTERN.test(revision)) throw new Error('Invalid release revision');
  const entries = [];
  function collect(relative = '') {
    for (const entry of readdirSync(join(directory, relative), { withFileTypes: true })) {
      const file = relative ? relative + '/' + entry.name : entry.name;
      if (file === MANIFEST_PATH) continue;
      if (entry.isDirectory()) collect(file);
      else if (entry.isFile()) entries.push([file, hash(readFileSync(join(directory, file)))]);
      else throw new Error('Unexpected output type for ' + file);
    }
  }
  collect();
  const files = Object.fromEntries(entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  return { schema: 1, revision, digest: digestFiles(files), files };
}

export function validateReleaseManifest(manifest) {
  if (manifest?.schema !== 1 || !SHA_PATTERN.test(manifest.revision) || !manifest.files ||
      Array.isArray(manifest.files) || typeof manifest.files !== 'object' ||
      !HASH_PATTERN.test(manifest.digest)) throw new Error('Invalid release manifest header');
  if (SHELL_FILES.some(file => !Object.hasOwn(manifest.files, file)) ||
      Object.entries(manifest.files).some(([file, value]) =>
        file === MANIFEST_PATH || !ASSET_PATH.test(file) || !HASH_PATTERN.test(value)) ||
      digestFiles(manifest.files) !== manifest.digest) throw new Error('Invalid release manifest files or digest');
  return manifest;
}

function publicUrl(origin, path) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Expected a public HTTPS origin');
  return new URL(path.split('/').map(encodeURIComponent).join('/') + '?befn_release=' + Date.now(), url.origin + '/');
}

function getAsset(origin, file, fetcher) {
  return fetcher(publicUrl(origin, file), {
    headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(12000)
  });
}

export async function readPublishedManifest(origin, fetcher = fetch) {
  const response = await getAsset(origin, MANIFEST_PATH, fetcher);
  if (response.status === 404) {
    const shell = await getAsset(origin, 'index.html', fetcher);
    if (!shell.ok) throw new Error(origin + ' returned HTTP ' + shell.status + ' for index.html');
    await shell.body?.cancel();
    return null;
  }
  if (!response.ok) throw new Error(origin + ' returned HTTP ' + response.status + ' for its release manifest');
  return validateReleaseManifest(await response.json());
}

export function verificationFiles(manifest, previous, limit = 24) {
  const changed = Object.keys(manifest.files).filter(file =>
    previous && manifest.files[file] !== previous.files[file] && !SHELL_FILES.includes(file));
  const dataFeeds = changed.filter(file => file.startsWith('data/') && file.split('/').length <= 3);
  const otherAssets = changed.filter(file => !dataFeeds.includes(file));
  // Leave room for changed media and scripts if a release includes bulk data.
  const first = dataFeeds.slice(0, Math.floor(limit / 2));
  return [...SHELL_FILES, ...first, ...otherAssets.slice(0, limit - first.length),
    ...dataFeeds.slice(first.length, Math.max(first.length, limit - otherAssets.length))];
}

export async function verifyPublishedFiles(origin, manifest, files = SHELL_FILES, fetcher = fetch) {
  const failed = [];
  for (let offset = 0; offset < files.length; offset += 6) {
    const batch = await Promise.all(files.slice(offset, offset + 6).map(async file => {
      try {
        const response = await getAsset(origin, file, fetcher);
        if (!response.ok) return file + ' (HTTP ' + response.status + ')';
        if (hash(Buffer.from(await response.arrayBuffer())) !== manifest.files[file]) return file + ' (hash differs)';
      } catch (error) {
        return file + ' (' + error.message + ')';
      }
      return null;
    }));
    failed.push(...batch.filter(Boolean));
  }
  if (failed.length) throw new Error(origin + ' failed built-asset verification: ' + failed.join(', '));
}

async function main([command, ...args]) {
  if (command === 'revision') {
    const manifests = await Promise.all(args.map(origin => readPublishedManifest(origin)));
    if (!manifests.length || manifests.some(item => !item)) throw new Error('Awaiting the first manifest-enabled deployment');
    const [manifest] = manifests;
    if (manifests.some(item => item.revision !== manifest.revision || item.digest !== manifest.digest)) {
      throw new Error('Public hostnames serve different releases');
    }
    console.log(manifest.revision);
    return;
  }

  const [localFile, origin, previousFile] = args;
  const local = validateReleaseManifest(JSON.parse(readFileSync(localFile, 'utf8')));
  const remote = await readPublishedManifest(origin);
  if (command === 'compare') {
    if (remote?.digest === local.digest) {
      await verifyPublishedFiles(origin, local);
      console.log('current');
    } else {
      if (remote && previousFile) {
        const { writeFileSync } = await import('node:fs');
        writeFileSync(previousFile, JSON.stringify(remote));
      }
      console.log('drift');
    }
    return;
  }
  if (command !== 'verify') throw new Error('Unknown release manifest operation');
  if (!remote || local.revision !== remote.revision || local.digest !== remote.digest) {
    throw new Error(origin + ' serves ' + (remote?.revision ?? 'a legacy release') + ', waiting for ' + local.revision);
  }
  const previous = previousFile ? validateReleaseManifest(JSON.parse(readFileSync(previousFile, 'utf8'))) : null;
  await verifyPublishedFiles(origin, local, verificationFiles(local, previous));
  console.log(origin + ' verified release ' + local.revision);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
