import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createDeviceFlow,
  createOAuthState,
  deleteDeviceFlow,
  deleteSession,
  getDeviceFlow,
  getRedirectUri,
  getSession,
  getSessionIdFromReq,
  getSessionToken,
  isAllowedRequestOrigin,
  isOAuthConfigured,
  renderOAuthCallbackHtml,
  saveSession,
} from './server/oauthHelpers.js';
import {
  GitHubApiError,
  buildLiveRepoHistory,
  fetchAuthenticatedUser,
  fetchCommitDetail,
  fetchRepoFile,
  isValidFilePath,
  isValidRef,
  isValidSegment,
  isValidSha,
  listRepoBranches,
  listUserRepos,
} from './server/githubApi.js';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_DEVICE_CODE_URL = 'https://github.com/login/device/code';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_SCOPE = 'read:user repo';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envFile = path.join(__dirname, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const distDir = path.join(__dirname, 'dist');
const port = Number(process.env['PORT']) || 3000;
const host = process.env['HOST'] || '0.0.0.0';

const app = express();
// Required so Express respects X-Forwarded-Proto from Nginx and keeps Secure cookies
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none',
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none',
  path: '/auth/callback',
};

function handleApiError(res, err) {
  if (err instanceof GitHubApiError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  console.error('GitHub API error:', err);
  res.status(500).json({ error: 'Unexpected server error while talking to GitHub.' });
}

// 1. Begin GitHub OAuth popup flow
app.get('/api/auth/url', (_req, res) => {
  const clientId = process.env['GITHUB_CLIENT_ID'];
  if (!clientId || !process.env['GITHUB_CLIENT_SECRET']) {
    res.status(400).json({
      configured: false,
      error: 'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
      callbackUrl: getRedirectUri('/auth/callback'),
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_OPTIONS,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    scope: GITHUB_SCOPE,
    state,
  });
  res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}` });
});

// 2. GitHub OAuth callback (both with and without trailing slash)
app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME];

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
    return;
  }

  try {
    const tokenResp = await fetch(GITHUB_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: process.env['GITHUB_CLIENT_ID'] || '',
        client_secret: process.env['GITHUB_CLIENT_SECRET'] || '',
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
      signal: AbortSignal.timeout(15000),
    });

    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    const user = await fetchAuthenticatedUser(tokenData.access_token);
    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSession(sessionId, tokenData.access_token, user);

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...SESSION_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('GitHub OAuth callback error:', err);
    // Return 500 (never 502/503/504 which the preview proxy intercepts)
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Token exchange failed'));
  }
});

// 2b. GitHub Device Authorization Flow (works reliably in Brave, Safari, and iframes — zero redirect URI needed)
app.post('/api/auth/device/start', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const clientId = process.env['GITHUB_CLIENT_ID'];
  if (!clientId || !process.env['GITHUB_CLIENT_SECRET']) {
    res.status(400).json({
      configured: false,
      error: 'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
      callbackUrl: getRedirectUri('/auth/callback'),
    });
    return;
  }
  try {
    const resp = await fetch(GITHUB_DEVICE_CODE_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: clientId,
        scope: GITHUB_SCOPE,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.device_code || !data.user_code) {
      const desc = String(data.error_description || data.error || '');
      const disabled =
        data.error === 'device_flow_disabled' ||
        /device flow/i.test(desc) ||
        resp.status === 404 ||
        resp.status === 403;
      if (disabled) {
        res.status(400).json({
          code: 'device_flow_disabled',
          error: 'Enable "Device Flow" in your GitHub OAuth App settings (one checkbox), then try again.',
        });
        return;
      }
      res.status(400).json({ error: desc || 'Could not start GitHub authorization.' });
      return;
    }
    const flow = createDeviceFlow({
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUri: data.verification_uri,
      interval: data.interval,
      expiresIn: data.expires_in,
    });
    res.json(flow);
  } catch (err) {
    console.error('GitHub device start error:', err);
    res.status(500).json({ error: 'Could not reach GitHub. Please try again.' });
  }
});

app.post('/api/auth/device/poll', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const flowId = typeof req.body?.flowId === 'string' ? req.body.flowId : '';
  const flow = getDeviceFlow(flowId);
  if (!flow) {
    res.status(400).json({ status: 'expired', error: 'Authorization code expired. Start again for a fresh code.' });
    return;
  }
  const now = Date.now();
  if (flow.lastPollAt && now - flow.lastPollAt < Math.max(3000, (flow.intervalSec - 1) * 1000)) {
    res.json({ status: 'pending', interval: flow.intervalSec });
    return;
  }
  flow.lastPollAt = now;

  try {
    const tokenResp = await fetch(GITHUB_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: process.env['GITHUB_CLIENT_ID'] || '',
        device_code: flow.deviceCode,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      }),
      signal: AbortSignal.timeout(15000),
    });
    const tokenData = await tokenResp.json().catch(() => ({}));
    if (tokenData.access_token) {
      deleteDeviceFlow(flowId);
      const user = await fetchAuthenticatedUser(tokenData.access_token);
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSession(sessionId, tokenData.access_token, user);
      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...SESSION_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      // Return only the opaque random session handle (never GitHub's access_token)
      res.json({ status: 'authorized', user, sessionHandle: sessionId });
      return;
    }
    if (tokenData.error === 'authorization_pending') {
      res.json({ status: 'pending', interval: flow.intervalSec });
      return;
    }
    if (tokenData.error === 'slow_down') {
      flow.intervalSec = Math.min(20, (Number(tokenData.interval) || flow.intervalSec + 5));
      res.json({ status: 'pending', interval: flow.intervalSec });
      return;
    }
    deleteDeviceFlow(flowId);
    if (tokenData.error === 'access_denied') {
      res.json({ status: 'denied', error: 'Authorization was cancelled on GitHub.' });
      return;
    }
    if (tokenData.error === 'expired_token') {
      res.json({ status: 'expired', error: 'Code expired. Click Continue with GitHub for a new code.' });
      return;
    }
    res.status(400).json({ status: 'error', error: tokenData.error_description || tokenData.error || 'GitHub authorization failed.' });
  } catch (err) {
    console.error('GitHub device poll error:', err);
    res.status(500).json({ status: 'error', error: 'Could not verify authorization with GitHub.' });
  }
});

// 3. Session status
app.get('/api/auth/status', (req, res) => {
  const sid = getSessionIdFromReq(req);
  const session = getSession(sid);
  res.json({
    configured: isOAuthConfigured(),
    connected: Boolean(session),
    user: session?.user ?? null,
    callbackUrl: getRedirectUri('/auth/callback'),
  });
});

// 4. Logout (exact Origin verification protects SameSite=None cookies from CSRF)
app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = getSessionIdFromReq(req);
  deleteSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// 5. Authenticated user's repositories
app.get('/api/github/repos', async (req, res) => {
  const sid = getSessionIdFromReq(req);
  const token = getSessionToken(sid);
  if (!token) {
    res.status(401).json({ error: 'Please sign in with GitHub to view your repositories.' });
    return;
  }
  try {
    const repos = await listUserRepos(token);
    res.json({ repos });
  } catch (err) {
    if (err instanceof GitHubApiError && err.status === 401) {
      deleteSession(sid);
      res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
    }
    handleApiError(res, err);
  }
});

// 6. Branches for a repo (works for private repos when signed in, public repos anytime)
app.get('/api/github/repos/:owner/:repo/branches', async (req, res) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }
  const token = getSessionToken(getSessionIdFromReq(req));
  try {
    const branches = await listRepoBranches(owner, repo, token);
    res.json({ branches });
  } catch (err) {
    handleApiError(res, err);
  }
});

// 7. Live repository commit history transformed into Rewind's graph format
app.get('/api/github/repos/:owner/:repo/history', async (req, res) => {
  const { owner, repo } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }
  const branch = typeof req.query['branch'] === 'string' ? req.query['branch'] : '';
  if (branch && !isValidRef(branch)) {
    res.status(400).json({ error: 'Invalid branch name.' });
    return;
  }
  const limit = Number(req.query['limit']) || 40;
  const token = getSessionToken(getSessionIdFromReq(req));
  try {
    const history = await buildLiveRepoHistory(owner, repo, branch, token, limit);
    res.json(history);
  } catch (err) {
    handleApiError(res, err);
  }
});

// 8. Real file contents viewer
app.get('/api/github/repos/:owner/:repo/file', async (req, res) => {
  const { owner, repo } = req.params;
  const filePath = typeof req.query['path'] === 'string' ? req.query['path'] : '';
  const ref = typeof req.query['ref'] === 'string' ? req.query['ref'] : '';
  if (!isValidSegment(owner) || !isValidSegment(repo)) {
    res.status(400).json({ error: 'Invalid repository owner or name.' });
    return;
  }
  if (!isValidFilePath(filePath)) {
    res.status(400).json({ error: 'Invalid file path.' });
    return;
  }
  if (ref && !isValidRef(ref)) {
    res.status(400).json({ error: 'Invalid git reference.' });
    return;
  }
  const token = getSessionToken(getSessionIdFromReq(req));
  try {
    const file = await fetchRepoFile(owner, repo, filePath, ref, token);
    res.json(file);
  } catch (err) {
    handleApiError(res, err);
  }
});

// 9. Real commit diff / patch details
app.get('/api/github/repos/:owner/:repo/commit/:sha', async (req, res) => {
  const { owner, repo, sha } = req.params;
  if (!isValidSegment(owner) || !isValidSegment(repo) || !isValidSha(sha)) {
    res.status(400).json({ error: 'Invalid repository or commit hash.' });
    return;
  }
  const token = getSessionToken(getSessionIdFromReq(req));
  try {
    const detail = await fetchCommitDetail(owner, repo, sha, token);
    res.json(detail);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.use(express.static(distDir));

app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api/') && !path.extname(req.path)) {
    res.sendFile(path.join(distDir, 'index.html'));
    return;
  }
  next();
});

app.listen(port, host, () => {
  console.log(`Rewind server running at http://${host}:${port}`);
});
