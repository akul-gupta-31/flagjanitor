import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blobSHA, digest, fail, jsonRead } from './common.mjs';

const run = promisify(execFile);
const support = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const excluded = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.next',
  'vendor',
  '.git',
  'out',
]);
const otherCode = /\.(?:py|go|rb|java|kt|php|rs|c|cc|cpp|cs|vue|svelte|html|mjs\.map)$/i;
const validSha = /^[a-f0-9]{40}$/;
export const demoRoot = fileURLToPath(new URL('../fixtures/shop/', import.meta.url));
const scopePath = (p) =>
  typeof p === 'string' &&
  p.length <= 240 &&
  !p.startsWith('/') &&
  !/[\\\x00-\x1f\x7f]/.test(p) &&
  p.split('/').every((x) => x && x !== '.' && x !== '..');
export function configRepos(env = process.env) {
  if (!env.FLAGJANITOR_REPOS) return [];
  let repos;
  try {
    repos = JSON.parse(env.FLAGJANITOR_REPOS);
  } catch {
    fail(500, 'config', 'Invalid FLAGJANITOR_REPOS JSON.');
  }
  if (
    !Array.isArray(repos) ||
    repos.some(
      (r) =>
        !r ||
        !/^[\w.-]{1,64}$/.test(r.id) ||
        r.id === 'demo' ||
        Boolean(r.github) === Boolean(r.path) ||
        (r.github && !/^[\w.-]+\/[\w.-]+$/.test(r.github)) ||
        !/^(?!-)[\w./-]{1,200}$/.test(r.ref || '') ||
        (r.root && !scopePath(r.root)),
    ) ||
    new Set(repos.map((r) => r.id)).size !== repos.length
  )
    fail(500, 'config', 'Invalid repository mapping.');
  return repos;
}
async function git(dir, args) {
  try {
    const { stdout } = await run('git', ['--no-replace-objects', '-C', dir, ...args], {
      encoding: 'buffer',
      maxBuffer: 8 * 1024 * 1024,
      timeout: 15000,
    });
    return stdout;
  } catch {
    fail(422, 'repository_unreadable', 'Cannot read configured Git checkout, ref or blob.');
  }
}
async function githubSource(repo, token, fetcher) {
  const base = 'https://api.github.com/repos/' + repo.github + '/';
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'FlagJanitor',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = 'Bearer ' + token;
  const get = (p) => jsonRead(new URL(p, base), headers, 'GitHub', fetcher);
  const commit = await get('commits/' + encodeURIComponent(repo.ref));
  if (!validSha.test(commit.sha) || !validSha.test(commit.commit?.tree?.sha))
    fail(502, 'repository_unreadable', 'Invalid GitHub commit metadata.');
  const tree = await get('git/trees/' + commit.commit.tree.sha + '?recursive=1');
  if (tree.truncated !== false || !Array.isArray(tree.tree))
    fail(422, 'incomplete_tree', 'GitHub tree inventory is incomplete.');
  return {
    revision: commit.sha,
    nodes: tree.tree.filter((n) => n.type !== 'tree'),
    read: async (n) => {
      if (!validSha.test(n.sha))
        fail(502, 'repository_unreadable', 'Invalid GitHub blob identity.');
      const b = await get('git/blobs/' + n.sha);
      if (b.encoding !== 'base64' || typeof b.content !== 'string')
        fail(502, 'repository_unreadable', 'Invalid GitHub blob.');
      return Buffer.from(b.content, 'base64');
    },
  };
}
async function checkoutSource(repo) {
  const revision = (
    await git(repo.path, ['rev-parse', '--verify', '--end-of-options', repo.ref + '^{commit}'])
  )
    .toString()
    .trim();
  if (!validSha.test(revision)) fail(422, 'repository_unreadable', 'Use a SHA-1 Git checkout.');
  const entries = (await git(repo.path, ['ls-tree', '-r', '-z', '-l', revision]))
    .toString()
    .split('\0')
    .filter(Boolean);
  const nodes = entries.map((entry) => {
    const tab = entry.indexOf('\t'),
      [mode, , sha, size] = entry.slice(0, tab).trim().split(/\s+/);
    return { path: entry.slice(tab + 1), mode, sha, size: Number(size) };
  });
  return { revision, nodes, read: (n) => git(repo.path, ['cat-file', 'blob', n.sha]) };
}
async function fixtureSource() {
  const nodes = [];
  for (const file of (await readdir(path.join(demoRoot, 'src'))).sort()) {
    const bytes = await readFile(path.join(demoRoot, 'src', file));
    nodes.push({
      path: 'src/' + file,
      mode: '100644',
      sha: blobSHA(bytes),
      size: bytes.length,
      bytes,
    });
  }
  return {
    revision: 'fixture-' + digest(nodes.map((n) => [n.path, n.sha])).slice(0, 16),
    nodes,
    read: (n) => n.bytes,
  };
}
export async function readRepo(repo, { token, fetcher = fetch } = {}) {
  const source =
    repo.id === 'demo'
      ? await fixtureSource()
      : repo.github
        ? await githubSource(repo, token, fetcher)
        : await checkoutSource(repo);
  const files = [],
    textFiles = [],
    gaps = [],
    ignored = [];
  let total = 0;
  for (const n of [...source.nodes].sort((a, b) => a.path.localeCompare(b.path))) {
    const p = n.path;
    if (repo.root && !p.startsWith(repo.root + '/')) continue;
    if (p.split('/').some((part) => excluded.has(part))) continue;
    if (!scopePath(p) || !['100644', '100755'].includes(n.mode)) {
      gaps.push('Uninspected link, submodule or unusual path: ' + p);
      continue;
    }
    if (!support.test(p) || /\.d\.[cm]?ts$/i.test(p)) {
      if (!otherCode.test(p)) {
        ignored.push(p);
        continue;
      }
    }
    total += n.size;
    if (
      !Number.isSafeInteger(n.size) ||
      n.size < 0 ||
      n.size > 256 * 1024 ||
      total > 4 * 1024 * 1024 ||
      files.length + textFiles.length >= 300
    )
      fail(422, 'scope_limit', 'Source exceeds demo budget. Configure a narrower source root.');
    const bytes = await source.read(n);
    if (bytes.length !== n.size || blobSHA(bytes) !== n.sha)
      fail(409, 'blob_mismatch', 'Blob does not match repository metadata.');
    try {
      const destination = otherCode.test(p) ? textFiles : files;
      destination.push({
        path: p,
        sha: n.sha,
        text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes),
      });
    } catch {
      gaps.push('Non-UTF-8 source: ' + p);
    }
  }
  return {
    id: repo.id,
    ref: repo.ref ?? 'fixture',
    github: repo.github ?? null,
    root: repo.root || '.',
    revision: source.revision,
    files,
    textFiles,
    gaps,
    ignored,
  };
}
