// services/githubImport.js — download a repo as a zip straight from GitHub.
// Only github.com hosts are ever contacted (fixed allow-list, https only), so
// this can't be turned into an SSRF primitive. The optional access token for
// private repos is used for this request only — never stored or logged.
const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED_HOSTS = new Set(['api.github.com', 'codeload.github.com']);

const REPO_RE =
  /^(?:https:\/\/github\.com\/)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?(?:\/tree\/([A-Za-z0-9._\/-]{1,100}))?\/?$/;
const REF_RE = /^[A-Za-z0-9._\/-]{1,100}$/;

function parseRepo(input, branch) {
  const m = String(input || '').trim().match(REPO_RE);
  if (!m) throw new Error('Enter a GitHub repo like https://github.com/owner/repo or owner/repo');
  const [, owner, repo, treeRef] = m;
  if (repo === '.' || repo === '..') throw new Error('Invalid repository name');
  const ref = (branch && String(branch).trim()) || treeRef || '';
  if (ref && (!REF_RE.test(ref) || ref.includes('..'))) throw new Error('Invalid branch name');
  return { owner, repo, ref };
}

async function download({ owner, repo, ref }, token) {
  let url = `https://api.github.com/repos/${owner}/${repo}/zipball${ref ? '/' + encodeURIComponent(ref) : ''}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'StackPilot/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname)) {
      throw new Error('Unexpected redirect from GitHub');
    }
    const res = await fetch(url, {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(60000),
    });

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('GitHub redirect without location');
      url = new URL(loc, url).toString();
      delete headers.Authorization; // the signed codeload URL needs no token; don't leak it
      continue;
    }
    if (res.status === 404) {
      throw new Error('Repo or branch not found. For a private repo, add an access token.');
    }
    if (res.status === 401) throw new Error('GitHub rejected the access token');
    if (res.status === 403 || res.status === 429) {
      throw new Error('GitHub refused the request (rate limit or no access). Add a token or try later.');
    }
    if (!res.ok) throw new Error(`GitHub returned ${res.status}`);

    // read with a hard size cap
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > MAX_BYTES) throw new Error('Repository is larger than 25MB');
    const chunks = [];
    let size = 0;
    for await (const c of res.body) {
      size += c.length;
      if (size > MAX_BYTES) throw new Error('Repository is larger than 25MB');
      chunks.push(c);
    }
    return Buffer.concat(chunks);
  }
  throw new Error('Too many redirects from GitHub');
}

module.exports = { parseRepo, download, MAX_BYTES };
