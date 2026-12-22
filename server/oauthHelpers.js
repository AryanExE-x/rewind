import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;
const DEVICE_FLOW_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_DEVICE_FLOWS = 500;

const globalStore = globalThis;
const pendingStates = (globalStore.__rewindOAuthPendingStates ??= new Map());
const sessions = (globalStore.__rewindOAuthSessions ??= new Map());
const deviceFlows = (globalStore.__rewindDeviceFlows ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function safeHttpsUrl(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}

export function getAppUrl() {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin() {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader) {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getRedirectUri(callbackPath = '/auth/callback') {
  return `${getAppUrl()}${callbackPath}`;
}

export function isOAuthConfigured() {
  return Boolean(process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET']);
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState() {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(incomingState, cookieNonce) {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return false;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
}

export function saveSession(sessionId, accessToken, user) {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    accessToken,
    user: user
      ? {
          id: Number(user.id) || 0,
          login: String(user.login || ''),
          name: String(user.name || user.login || 'GitHub User'),
          avatarUrl: safeHttpsUrl(user.avatarUrl || user.avatar_url),
          htmlUrl: safeHttpsUrl(user.htmlUrl || user.html_url),
        }
      : null,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getSession(sessionId) {
  if (!sessionId || typeof sessionId !== 'string') return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function getSessionToken(sessionId) {
  return getSession(sessionId)?.accessToken ?? null;
}

export function deleteSession(sessionId) {
  if (sessionId) sessions.delete(sessionId);
}

// Accept HttpOnly cookie first, or strict 64-hex opaque session handle header
// so browsers that block cross-site iframe cookies (e.g. Brave Shields) stay signed in.
export function getSessionIdFromReq(req) {
  const cookieSid = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieSid === 'string' && /^[a-f0-9]{64}$/.test(cookieSid)) {
    return cookieSid;
  }
  const authHeader = req.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (/^[a-f0-9]{64}$/.test(bearer)) {
      return bearer;
    }
  }
  return undefined;
}

export function createDeviceFlow({ deviceCode, userCode, verificationUri, interval, expiresIn }) {
  const now = Date.now();
  for (const [key, entry] of deviceFlows.entries()) {
    if (entry.expiresAt <= now) deviceFlows.delete(key);
  }
  while (deviceFlows.size >= MAX_DEVICE_FLOWS) {
    const oldestKey = deviceFlows.keys().next().value;
    if (!oldestKey) break;
    deviceFlows.delete(oldestKey);
  }
  const flowId = crypto.randomBytes(32).toString('hex');
  const ttlMs = Math.min(DEVICE_FLOW_TTL_MS, Math.max(60, Number(expiresIn) || 900) * 1000);
  const pollIntervalSec = Math.max(5, Number(interval) || 5);
  deviceFlows.set(flowId, {
    deviceCode: String(deviceCode),
    userCode: String(userCode),
    verificationUri: safeHttpsUrl(verificationUri) || 'https://github.com/login/device',
    intervalSec: pollIntervalSec,
    lastPollAt: 0,
    expiresAt: now + ttlMs,
  });
  return {
    flowId,
    userCode: String(userCode),
    verificationUri: safeHttpsUrl(verificationUri) || 'https://github.com/login/device',
    interval: pollIntervalSec,
    expiresIn: Math.floor(ttlMs / 1000),
  };
}

export function getDeviceFlow(flowId) {
  if (typeof flowId !== 'string' || !/^[a-f0-9]{64}$/.test(flowId)) return null;
  const entry = deviceFlows.get(flowId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    deviceFlows.delete(flowId);
    return null;
  }
  return entry;
}

export function deleteDeviceFlow(flowId) {
  if (flowId) deviceFlows.delete(flowId);
}

export function renderOAuthCallbackHtml(success, errorMessage) {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: String(errorMessage || 'Authentication failed') };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const titleText = success ? 'You’re connected to GitHub' : 'Sign-in could not be completed';
  const bodyText = success
    ? 'Returning you to Rewind. This window will close automatically.'
    : 'You can close this window and try signing in again from Rewind.';
  const accentColor = success ? '#5fd99a' : '#ff7a6e';
  const iconSvg = success
    ? '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4.5 4.5L20 6"/></svg>'
    : '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v5m0 3.5v.1"/></svg>';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Rewind — GitHub Sign In</title>
  </head>
  <body style="background:#161513;color:#e6e2da;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;box-sizing:border-box;">
    <div style="width:min(380px,100%);background:#1e1d1b;border:1px solid rgba(255,255,255,0.12);border-radius:14px;padding:28px 26px;text-align:center;box-shadow:0 18px 40px rgba(0,0,0,0.45);">
      <div style="display:inline-flex;align-items:center;gap:8px;margin-bottom:20px;">
        <span style="width:26px;height:26px;border-radius:7px;background:#d9c06a;display:inline-flex;align-items:center;justify-content:center;">
          <svg viewBox="0 0 24 24" width="15" height="15"><path d="M12.2 6.4 5.8 12l6.4 5.6V6.4Zm6.4 0-6.4 5.6 6.4 5.6V6.4Z" fill="#161513"/></svg>
        </span>
        <span style="font-size:15px;font-weight:800;letter-spacing:-0.02em;text-transform:uppercase;">Rewind</span>
      </div>
      <div style="width:46px;height:46px;border-radius:50%;margin:0 auto 14px;display:grid;place-items:center;color:${accentColor};background:${accentColor}1c;border:1px solid ${accentColor}4d;">
        ${iconSvg}
      </div>
      <h1 style="font-size:18px;font-weight:700;letter-spacing:-0.02em;margin:0 0 8px;">${titleText}</h1>
      <p style="font-size:13.5px;line-height:1.5;color:#9a958b;margin:0;">${bodyText}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          setTimeout(function () { window.close(); }, ${success ? 450 : 1200});
        } else {
          setTimeout(function () { window.location.href = '/'; }, ${success ? 700 : 2500});
        }
      })();
    </script>
  </body>
</html>`;
}
