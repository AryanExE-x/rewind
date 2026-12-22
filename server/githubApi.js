import crypto from 'node:crypto';
import { safeHttpsUrl } from './oauthHelpers.js';

const GITHUB_API_BASE = 'https://api.github.com';
const MAX_HISTORY_CACHE = 60;
const HISTORY_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_PATCH_CHARS = 8000;
const MAX_COMMIT_FILES = 40;
const GROUP_COLORS = ['#8ea2ff', '#b9a3f2', '#5fd99a', '#d9c06a', '#f08a7e', '#6ec9d6'];
const DAY_MS = 86400000;

const historyCache = (globalThis.__rewindGitHubHistoryCache ??= new Map());

export class GitHubApiError extends Error {
  constructor(message, status = 500, code = 'github_error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function isValidSegment(value) {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 100 &&
    value !== '.' &&
    value !== '..' &&
    /^[A-Za-z0-9._-]+$/.test(value)
  );
}

export function isValidSha(value) {
  return typeof value === 'string' && /^[a-fA-F0-9]{7,40}$/.test(value);
}

export function isValidRef(value) {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 200 &&
    !value.includes('..') &&
    !value.includes('\0') &&
    !value.includes('\\') &&
    !/\s/.test(value)
  );
}

export function isValidFilePath(filePath) {
  if (typeof filePath !== 'string' || !filePath || filePath.length > 500) return false;
  if (filePath.startsWith('/') || filePath.includes('\\') || filePath.includes('\0')) return false;
  const parts = filePath.split('/');
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function encodeFilePath(filePath) {
  return filePath.split('/').map(encodeURIComponent).join('/');
}

async function githubFetch(apiPath, accessToken) {
  if (typeof apiPath !== 'string' || !apiPath.startsWith('/')) {
    throw new GitHubApiError('Invalid GitHub API path', 400, 'invalid_path');
  }
  const url = `${GITHUB_API_BASE}${apiPath}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'Rewind-Visualizer',
  };
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  let resp;
  try {
    resp = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    throw new GitHubApiError('Could not reach GitHub API. Please try again.', 500, 'network_error');
  }

  if (!resp.ok) {
    const remaining = resp.headers.get('x-ratelimit-remaining');
    const resetHeader = resp.headers.get('x-ratelimit-reset');
    if (resp.status === 401) {
      throw new GitHubApiError('Your GitHub session expired. Please sign in again.', 401, 'unauthorized');
    }
    if (resp.status === 403 && remaining === '0') {
      const resetMin = resetHeader
        ? Math.max(1, Math.ceil((Number(resetHeader) * 1000 - Date.now()) / 60000))
        : 60;
      const hint = accessToken
        ? `GitHub API rate limit reached. Try again in about ${resetMin} min.`
        : `Public GitHub rate limit reached. Sign in with GitHub for higher limits or wait ~${resetMin} min.`;
      throw new GitHubApiError(hint, 429, 'rate_limited');
    }
    if (resp.status === 404) {
      throw new GitHubApiError('Repository, branch, or file not found.', 404, 'not_found');
    }
    if (resp.status === 409) {
      throw new GitHubApiError('This repository is empty and has no commits yet.', 409, 'empty_repo');
    }
    let msg = `GitHub API returned status ${resp.status}`;
    try {
      const body = await resp.json();
      if (body && typeof body.message === 'string') msg = body.message;
    } catch {
      // Keep default message
    }
    throw new GitHubApiError(msg, resp.status >= 500 ? 500 : resp.status, 'github_error');
  }

  return resp.json();
}

export async function fetchAuthenticatedUser(accessToken) {
  const user = await githubFetch('/user', accessToken);
  return {
    id: Number(user.id) || 0,
    login: String(user.login || ''),
    name: String(user.name || user.login || 'GitHub User'),
    avatarUrl: safeHttpsUrl(user.avatar_url),
    htmlUrl: safeHttpsUrl(user.html_url),
  };
}

export async function listUserRepos(accessToken) {
  const data = await githubFetch(
    '/user/repos?sort=pushed&direction=desc&per_page=100&affiliation=owner,collaborator,organization_member',
    accessToken,
  );
  if (!Array.isArray(data)) return [];
  return data.map((r) => ({
    id: Number(r.id) || 0,
    owner: String(r.owner?.login || ''),
    name: String(r.name || ''),
    fullName: String(r.full_name || ''),
    private: Boolean(r.private),
    fork: Boolean(r.fork),
    defaultBranch: String(r.default_branch || 'main'),
    language: r.language ? String(r.language) : '',
    stars: Number(r.stargazers_count) || 0,
    description: r.description ? String(r.description).slice(0, 220) : '',
    updatedAt: r.pushed_at || r.updated_at || '',
    htmlUrl: safeHttpsUrl(r.html_url),
  }));
}

export async function listRepoBranches(owner, repo, accessToken) {
  const data = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=60`,
    accessToken,
  );
  if (!Array.isArray(data)) return [];
  return data.map((b) => String(b.name || '')).filter(Boolean);
}

async function mapInBatches(items, batchSize, worker) {
  const results = new Array(items.length);
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    const settled = await Promise.all(slice.map((item, idx) => worker(item, i + idx)));
    for (let j = 0; j < settled.length; j++) {
      results[i + j] = settled[j];
    }
  }
  return results;
}

function splitCommitMessage(raw) {
  const text = String(raw || '').replace(/\r\n/g, '\n').trim();
  if (!text) return { title: 'Commit', desc: 'No commit description provided.' };
  const lines = text.split('\n');
  const title = lines[0].trim().slice(0, 140) || 'Commit';
  const rest = lines.slice(1).join('\n').trim();
  return {
    title,
    desc: rest ? rest.slice(0, 1200) : 'No additional commit description provided.',
  };
}

function topFolderOf(filePath) {
  const idx = filePath.indexOf('/');
  return idx === -1 ? '(root)' : filePath.slice(0, idx);
}

function cacheKeyFor(owner, repo, branch, accessToken) {
  const tokenHash = accessToken
    ? crypto.createHash('sha256').update(accessToken, 'utf8').digest('hex').slice(0, 12)
    : 'public';
  return `${tokenHash}:${owner.toLowerCase()}/${repo.toLowerCase()}:${branch}`;
}

export async function buildLiveRepoHistory(owner, repo, requestedBranch, accessToken, limit = 40) {
  const safeLimit = Math.max(5, Math.min(60, Number(limit) || 40));
  const encOwner = encodeURIComponent(owner);
  const encRepo = encodeURIComponent(repo);

  const repoMeta = await githubFetch(`/repos/${encOwner}/${encRepo}`, accessToken);
  const defaultBranch = String(repoMeta.default_branch || 'main');
  const branch = requestedBranch && isValidRef(requestedBranch) ? requestedBranch : defaultBranch;
  const cacheKey = `${cacheKeyFor(owner, repo, branch, accessToken)}:${safeLimit}`;

  const cached = historyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let branches = [branch];
  try {
    const branchList = await listRepoBranches(owner, repo, accessToken);
    if (branchList.length) {
      branches = branchList.includes(branch) ? branchList : [branch, ...branchList];
    }
  } catch {
    // Keep default branch fallback
  }

  const rawCommits = await githubFetch(
    `/repos/${encOwner}/${encRepo}/commits?sha=${encodeURIComponent(branch)}&per_page=${safeLimit}`,
    accessToken,
  );
  if (!Array.isArray(rawCommits) || rawCommits.length === 0) {
    throw new GitHubApiError('This branch has no commits yet.', 404, 'empty_repo');
  }

  // Oldest -> newest for replay order
  const ordered = rawCommits.slice().reverse();

  // Fetch detailed commit stats + changed files in bounded batches
  const detailed = await mapInBatches(ordered, 6, async (c) => {
    try {
      return await githubFetch(`/repos/${encOwner}/${encRepo}/commits/${encodeURIComponent(c.sha)}`, accessToken);
    } catch {
      return { ...c, stats: { additions: 0, deletions: 0 }, files: [] };
    }
  });

  // Collect unique files and rank top-level directories to map into Rewind's 6 constellation slots
  const folderCounts = new Map();
  const seenPaths = new Set();
  for (const c of detailed) {
    const files = Array.isArray(c.files) ? c.files : [];
    for (const f of files) {
      const fp = String(f.filename || '').trim();
      if (!fp || seenPaths.has(fp)) continue;
      seenPaths.add(fp);
      const top = topFolderOf(fp);
      folderCounts.set(top, (folderCounts.get(top) || 0) + 1);
    }
  }

  // Keep up to 5 largest top-level folders + 'other' if there are more than 6
  const sortedFolders = [...folderCounts.entries()].sort((a, b) => b[1] - a[1]);
  let slotNames;
  const folderToSlot = new Map();
  if (sortedFolders.length <= 6) {
    slotNames = sortedFolders.map(([name]) => name);
    slotNames.forEach((name, idx) => folderToSlot.set(name, idx));
    while (slotNames.length < 6) slotNames.push('');
  } else {
    slotNames = sortedFolders.slice(0, 5).map(([name]) => name);
    slotNames.forEach((name, idx) => folderToSlot.set(name, idx));
    slotNames.push('other');
    for (const [name] of sortedFolders.slice(5)) folderToSlot.set(name, 5);
  }

  if (sortedFolders.length === 0) {
    slotNames[0] = '(root)';
  }

  const groups = slotNames.map((name, g) => ({
    name,
    g,
    color: GROUP_COLORS[g],
    files: [],
  }));

  // Compute UTC date epoch & span
  const commitTimestamps = detailed.map((c) => {
    const raw = c.commit?.author?.date || c.commit?.committer?.date;
    const ms = raw ? Date.parse(raw) : Date.now();
    return Number.isFinite(ms) ? ms : Date.now();
  });
  const firstMs = Math.min(...commitTimestamps);
  const lastMs = Math.max(...commitTimestamps);
  const epochDate = new Date(firstMs);
  const epoch = Date.UTC(epochDate.getUTCFullYear(), epochDate.getUTCMonth(), epochDate.getUTCDate());
  const daySpan = Math.max(1, Math.floor((lastMs - epoch) / DAY_MS) + 1);
  const daily = Array(daySpan).fill(0);

  // Build contributors list
  const people = [];
  const personIndexByKey = new Map();
  const resolveAuthor = (c) => {
    const login = c.author?.login ? String(c.author.login) : '';
    const displayName = String(c.commit?.author?.name || login || 'Contributor');
    const key = (login || displayName).toLowerCase();
    if (personIndexByKey.has(key)) return personIndexByKey.get(key);
    const idx = people.length;
    people.push({
      name: displayName,
      login: login || displayName.toLowerCase().replace(/\s+/g, '-'),
      avatarUrl: safeHttpsUrl(c.author?.avatar_url),
      htmlUrl: safeHttpsUrl(c.author?.html_url),
    });
    personIndexByKey.set(key, idx);
    return idx;
  };

  // Build 1-indexed commits & files
  const files = [];
  const fileByPath = new Map();
  const commits = [null];
  const counts = [0, 0, 0, 0, 0, 0];
  const seenUsers = new Set();

  for (let idx = 0; idx < detailed.length; idx++) {
    const c = detailed[idx];
    const id = idx + 1;
    const author = resolveAuthor(c);
    seenUsers.add(author);

    const dayIdx = Math.max(0, Math.min(daySpan - 1, Math.floor((commitTimestamps[idx] - epoch) / DAY_MS)));
    daily[dayIdx]++;

    const changedFiles = [];
    const groupHits = new Map();
    const rawFiles = Array.isArray(c.files) ? c.files : [];
    for (const rf of rawFiles) {
      const fp = String(rf.filename || '').trim();
      if (!fp) continue;
      let fileObj = fileByPath.get(fp);
      if (!fileObj) {
        const top = topFolderOf(fp);
        const g = folderToSlot.has(top) ? folderToSlot.get(top) : 0;
        fileObj = {
          g,
          k: groups[g].files.length,
          born: id,
          path: fp,
          changes: [],
          id: files.length,
        };
        groups[g].files.push(fileObj);
        files.push(fileObj);
        fileByPath.set(fp, fileObj);
        counts[g]++;
      }
      if (!fileObj.changes.includes(id)) fileObj.changes.push(id);
      changedFiles.push(fileObj);
      groupHits.set(fileObj.g, (groupHits.get(fileObj.g) || 0) + 1);
    }

    let primaryGroup = 0;
    let bestHits = -1;
    for (const [g, hits] of groupHits.entries()) {
      if (hits > bestHits) {
        bestHits = hits;
        primaryGroup = g;
      }
    }

    const { title, desc } = splitCommitMessage(c.commit?.message);
    const fullSha = String(c.sha || '');
    const sha = fullSha.slice(0, 7);
    const additions = Number(c.stats?.additions) || 0;
    const deletions = Number(c.stats?.deletions) || 0;

    commits.push({
      id,
      sha,
      fullSha,
      title,
      desc,
      g: primaryGroup,
      author,
      changed: changedFiles,
      additions,
      deletions,
      day: dayIdx,
      dateIso: new Date(commitTimestamps[idx]).toISOString(),
      htmlUrl: safeHttpsUrl(c.html_url),
      counts: counts.slice(),
      fileCount: counts.reduce((a, b) => a + b, 0),
      userCount: seenUsers.size,
    });
  }

  // Pick meaningful milestone marks (first, biggest changes, latest)
  const marks = [];
  if (commits.length > 1) {
    marks.push({ id: 1, name: 'Earliest loaded' });
    const midCandidates = commits
      .slice(2, -1)
      .map((c) => ({ id: c.id, score: c.additions + c.deletions + c.changed.length * 10, title: c.title }))
      .sort((a, b) => b.score - a.score);
    const chosen = [];
    for (const cand of midCandidates) {
      if (chosen.length >= 3) break;
      if (chosen.every((prev) => Math.abs(prev.id - cand.id) >= Math.max(3, Math.floor(commits.length / 8)))) {
        chosen.push(cand);
      }
    }
    chosen.sort((a, b) => a.id - b.id);
    for (const m of chosen) {
      marks.push({ id: m.id, name: m.title.length > 28 ? m.title.slice(0, 27) + '…' : m.title });
    }
    if (commits.length > 2) {
      marks.push({ id: commits.length - 1, name: 'Latest commit' });
    }
  }

  const branchIdx = Math.max(0, branches.indexOf(branch));
  const payload = {
    project: {
      org: String(repoMeta.owner?.login || owner),
      slug: String(repoMeta.name || repo),
      fullName: String(repoMeta.full_name || `${owner}/${repo}`),
      description: repoMeta.description ? String(repoMeta.description) : '',
      branches,
      folders: slotNames,
      headline: commits[commits.length - 1]?.title || repo,
      explanation: commits[commits.length - 1]?.desc || '',
      marks: marks.map((m) => m.name),
      isLive: true,
      private: Boolean(repoMeta.private),
      defaultBranch,
      htmlUrl: safeHttpsUrl(repoMeta.html_url),
      stars: Number(repoMeta.stargazers_count) || 0,
      language: repoMeta.language ? String(repoMeta.language) : '',
    },
    branch: branchIdx,
    total: commits.length - 1,
    focus: commits.length - 1,
    marks,
    groups,
    files,
    commits,
    daily,
    epoch,
    daySpan,
    people,
    projectIndex: -1,
    isLive: true,
  };

  // Bounded cache eviction
  const now = Date.now();
  for (const [k, entry] of historyCache.entries()) {
    if (entry.expiresAt <= now) historyCache.delete(k);
  }
  while (historyCache.size >= MAX_HISTORY_CACHE) {
    const oldest = historyCache.keys().next().value;
    if (!oldest) break;
    historyCache.delete(oldest);
  }
  historyCache.set(cacheKey, { data: payload, expiresAt: now + HISTORY_CACHE_TTL_MS });

  return payload;
}

export async function fetchRepoFile(owner, repo, filePath, ref, accessToken) {
  const encOwner = encodeURIComponent(owner);
  const encRepo = encodeURIComponent(repo);
  const encPath = encodeFilePath(filePath);
  const query = ref ? `?ref=${encodeURIComponent(ref)}` : '';
  const data = await githubFetch(`/repos/${encOwner}/${encRepo}/contents/${encPath}${query}`, accessToken);

  if (Array.isArray(data)) {
    throw new GitHubApiError('Selected path is a directory, not a file.', 400, 'is_directory');
  }

  const size = Number(data.size) || 0;
  if (size > MAX_FILE_BYTES) {
    return {
      path: String(data.path || filePath),
      name: String(data.name || filePath.split('/').pop() || ''),
      size,
      tooLarge: true,
      binary: false,
      content: '',
      sha: String(data.sha || ''),
      htmlUrl: safeHttpsUrl(data.html_url),
    };
  }

  if (data.encoding !== 'base64' || typeof data.content !== 'string') {
    return {
      path: String(data.path || filePath),
      name: String(data.name || filePath.split('/').pop() || ''),
      size,
      tooLarge: false,
      binary: true,
      content: '',
      sha: String(data.sha || ''),
      htmlUrl: safeHttpsUrl(data.html_url),
    };
  }

  const buf = Buffer.from(data.content.replace(/\n/g, ''), 'base64');
  const sampleLen = Math.min(buf.length, 4096);
  let isBinary = false;
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) {
      isBinary = true;
      break;
    }
  }

  return {
    path: String(data.path || filePath),
    name: String(data.name || filePath.split('/').pop() || ''),
    size: buf.length,
    tooLarge: false,
    binary: isBinary,
    content: isBinary ? '' : buf.toString('utf8'),
    sha: String(data.sha || ''),
    htmlUrl: safeHttpsUrl(data.html_url),
  };
}

export async function fetchCommitDetail(owner, repo, sha, accessToken) {
  const data = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(sha)}`,
    accessToken,
  );
  const files = Array.isArray(data.files) ? data.files.slice(0, MAX_COMMIT_FILES) : [];
  return {
    sha: String(data.sha || sha),
    htmlUrl: safeHttpsUrl(data.html_url),
    message: String(data.commit?.message || ''),
    additions: Number(data.stats?.additions) || 0,
    deletions: Number(data.stats?.deletions) || 0,
    totalFiles: Array.isArray(data.files) ? data.files.length : 0,
    files: files.map((f) => ({
      filename: String(f.filename || ''),
      status: String(f.status || 'modified'),
      additions: Number(f.additions) || 0,
      deletions: Number(f.deletions) || 0,
      patch:
        typeof f.patch === 'string'
          ? f.patch.length > MAX_PATCH_CHARS
            ? f.patch.slice(0, MAX_PATCH_CHARS) + '\n… (diff truncated)'
            : f.patch
          : '',
      htmlUrl: safeHttpsUrl(f.blob_url),
    })),
  };
}
