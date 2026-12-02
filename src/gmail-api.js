// Gmail inside Roost, through Google's official Gmail API.
//
// Sign-in uses Google's approved flow for desktop apps: the user's own browser opens Google's
// sign-in page, and Google sends a one-time code back to a local address on this computer
// (OAuth 2.0 "loopback" flow with PKCE). Roost never sees the password.
// The refresh token is stored encrypted with the macOS Keychain (Electron safeStorage).
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { EventEmitter } = require('events');

// Test hooks (fake Google servers, plain tokens) work only outside a packaged app.
// In plain node tests require('electron') is not the Electron API: then this is false.
const IS_PACKAGED = (() => { try { return !!process.versions.electron && require('electron').app?.isPackaged === true; } catch { return false; } })();
const testEnv = (name) => (IS_PACKAGED ? undefined : process.env[name]);

const SCOPE = 'https://www.googleapis.com/auth/gmail.modify';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';
const ENDPOINTS = {
  auth: testEnv('ROOST_GOOGLE_AUTH_URL') || 'https://accounts.google.com/o/oauth2/v2/auth',
  token: testEnv('ROOST_GOOGLE_TOKEN_URL') || 'https://oauth2.googleapis.com/token',
  revoke: testEnv('ROOST_GOOGLE_REVOKE_URL') || 'https://oauth2.googleapis.com/revoke',
  api: testEnv('ROOST_GMAIL_API_BASE') || 'https://gmail.googleapis.com',
};
const FETCH_TIMEOUT_MS = 30000;
const POLL_MS = Number(process.env.ROOST_GMAIL_POLL_MS || 60000);
const MAX_SEND_BYTES = 20 * 1024 * 1024;

// ---------- small helpers (exported for tests) ----------

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');

function decodeBytes(buf, charset) {
  const cs = String(charset || 'utf-8').toLowerCase().replace(/^"|"$/g, '');
  try { return new TextDecoder(cs === 'us-ascii' ? 'utf-8' : cs).decode(buf); } catch { return buf.toString('utf8'); }
}

// RFC 2047 encoded words: =?UTF-8?B?...?= and =?ISO-8859-1?Q?...?=
function decodeWords(value) {
  if (!value || !value.includes('=?')) return value || '';
  return String(value)
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_m, charset, enc, text) => {
      let bytes;
      if (enc.toUpperCase() === 'B') bytes = Buffer.from(text, 'base64');
      else {
        const s = text.replace(/_/g, ' ');
        const out = [];
        for (let i = 0; i < s.length; i++) {
          if (s[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; }
          else out.push(s.charCodeAt(i));
        }
        bytes = Buffer.from(out);
      }
      return decodeBytes(bytes, charset.split('*')[0]);
    });
}

function parseAddress(value) {
  const v = decodeWords(value).trim();
  const m = v.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim() || m[2].trim(), email: m[2].trim() };
  return { name: v, email: v };
}

// Split an address list on commas that are not inside quotes or angle brackets.
function splitAddresses(value) {
  const out = [];
  let cur = '';
  let quote = false;
  let angle = 0;
  for (const ch of decodeWords(value || '')) {
    if (ch === '"') quote = !quote;
    if (!quote && ch === '<') angle++;
    if (!quote && ch === '>') angle = Math.max(0, angle - 1);
    if (ch === ',' && !quote && !angle) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const header = (headers, name) => {
  const h = (headers || []).find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : '';
};
const charsetOf = (part) => (header(part.headers, 'Content-Type').match(/charset="?([^";\s]+)/i) || [])[1];

// Walk a Gmail "full" payload: text, html, attachments and inline (cid:) images.
function parsePayload(payload) {
  const out = { text: null, html: null, attachments: [], inline: [] };
  const walk = (part) => {
    if (!part) return;
    const type = String(part.mimeType || '').toLowerCase();
    const disposition = header(part.headers, 'Content-Disposition').toLowerCase();
    const cid = header(part.headers, 'Content-ID').replace(/^<|>$/g, '');
    if (part.parts && part.parts.length) { part.parts.forEach(walk); return; }
    const isAttachment = part.filename || disposition.startsWith('attachment');
    if (!isAttachment && type === 'text/plain' && out.text === null && part.body?.data) {
      out.text = decodeBytes(fromB64url(part.body.data), charsetOf(part));
    } else if (!isAttachment && type === 'text/html' && out.html === null && part.body?.data) {
      out.html = decodeBytes(fromB64url(part.body.data), charsetOf(part));
    } else if (cid && type.startsWith('image/') && !disposition.startsWith('attachment')) {
      out.inline.push({ cid, mimeType: type, attachmentId: part.body?.attachmentId || null, data: part.body?.data || null, size: part.body?.size || 0 });
    } else if (part.filename || part.body?.attachmentId) {
      out.attachments.push({
        id: part.body?.attachmentId || null, filename: decodeWords(part.filename) || 'attachment', mimeType: type, size: part.body?.size || 0,
        data: part.body?.attachmentId ? null : part.body?.data || null,
      });
    }
  };
  walk(payload);
  return out;
}

// ---------- unsubscribe (List-Unsubscribe, RFC 2369 and one-click RFC 8058) ----------

// "<mailto:a@b.com?subject=x>, <https://x.com/u>" → { http, mailto, oneClick }. null if there is nothing usable.
function parseListUnsubscribe(listValue, postValue) {
  const out = { http: null, mailto: null, oneClick: false };
  for (const m of String(listValue || '').matchAll(/<\s*([^>]+?)\s*>/g)) {
    const u = m[1].replace(/\s+/g, '');
    if (!out.mailto && /^mailto:/i.test(u)) out.mailto = u;
    else if (!out.http && /^https?:\/\//i.test(u)) out.http = u;
  }
  if (!out.http && !out.mailto) return null;
  out.oneClick = !!out.http && /List-Unsubscribe\s*=\s*One-Click/i.test(String(postValue || ''));
  return out;
}

// mailto:list@x.com?subject=unsubscribe&body=… → { to, subject, body }. null if not one plain address.
function parseMailto(u) {
  let url;
  try { url = new URL(u); } catch { return null; }
  if (url.protocol !== 'mailto:') return null;
  const to = decodeURIComponent(url.pathname || '').trim();
  if (!/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(to)) return null;
  const subject = (url.searchParams.get('subject') || 'Unsubscribe').replace(/[\r\n]+/g, ' ').slice(0, 200);
  const body = (url.searchParams.get('body') || 'Unsubscribe').slice(0, 2000);
  return { to, subject, body };
}

// A link in the email body whose text or address says "unsubscribe" (used when the email has no header).
function findUnsubscribeLink(html) {
  for (const m of String(html || '').matchAll(/<a\b[^>]*?\bhref\s*=\s*["']?(https?:\/\/[^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decodeHtmlEntities(m[1]);
    const text = m[2].replace(/<[^>]*>/g, ' ');
    if (/unsubscribe|opt[\s-]?out|email preferences|manage (your )?subscription/i.test(text) || /unsubscribe|optout|opt-out/i.test(href)) return href;
  }
  return null;
}

// One-click unsubscribe sends a POST to an address from the email. Only public https addresses:
// never this Mac, the local network or a plain http page.
function safeUnsubscribeUrl(u, { allowLocal = false } = {}) {
  let url;
  try { url = new URL(u); } catch { return false; }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const local = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')
    || /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    || host === '::1' || /^f[cd]/.test(host) || /^fe80:/.test(host) || !host.includes('.') && !host.includes(':');
  if (allowLocal && local && url.protocol === 'http:') return true;
  return url.protocol === 'https:' && !local && !url.username && !url.password;
}

function encodeHeaderValue(v) {
  const s = String(v || '').replace(/[\r\n]+/g, ' ');
  return /[^\x20-\x7E]/.test(s) ? `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=` : s;
}
// "Zoë Ann <z@x.com>, b@x.com": encode non-ASCII display names (RFC 2047), keep the addresses as typed.
function encodeAddressList(value) {
  const v = String(value || '').replace(/[\r\n]+/g, ' ').trim();
  if (!v || !/[^\x20-\x7E]/.test(v)) return v;
  return splitAddresses(v).map((tok) => {
    const m = tok.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
    if (!m || !/[^\x20-\x7E]/.test(m[1])) return tok;
    return `${encodeHeaderValue(m[1].trim())} <${m[2].trim()}>`;
  }).join(', ');
}
const wrap76 = (b64) => b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();

// Build an RFC 2822 message (plain text body, optional HTML body, optional attachments).
function buildRawMessage({ from, to, cc, bcc, subject, body, html, inReplyTo, references, attachments = [] }) {
  const lines = [];
  const push = (name, value) => { if (value) lines.push(`${name}: ${value}`); };
  push('From', from);
  push('To', encodeAddressList(to));
  push('Cc', encodeAddressList(cc));
  push('Bcc', encodeAddressList(bcc));
  push('Subject', encodeHeaderValue(subject || ''));
  push('In-Reply-To', String(inReplyTo || '').replace(/[\r\n]+/g, ' ').trim());
  push('References', String(references || '').replace(/[\r\n]+/g, ' ').trim());
  push('MIME-Version', '1.0');
  const plainPart = ['Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '',
    wrap76(Buffer.from(String(body || '').replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64'))];
  let textPart = plainPart;
  if (html) {
    // Rich text: send both versions so every mail app can show it.
    const alt = `roost_alt_${crypto.randomBytes(12).toString('hex')}`;
    textPart = [`Content-Type: multipart/alternative; boundary="${alt}"`, '', `--${alt}`, ...plainPart,
      `--${alt}`, 'Content-Type: text/html; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '',
      wrap76(Buffer.from(String(html), 'utf8').toString('base64')), `--${alt}--`, ''];
  }
  if (!attachments.length) return [...lines, ...textPart].join('\r\n');
  const boundary = `roost_${crypto.randomBytes(12).toString('hex')}`;
  const out = [...lines, `Content-Type: multipart/mixed; boundary="${boundary}"`, '', `--${boundary}`, ...textPart];
  for (const a of attachments) {
    const safe = String(a.filename).replace(/["\r\n]/g, '_');
    const name = /[^\x20-\x7E]/.test(safe) ? `filename*=UTF-8''${encodeURIComponent(safe)}` : `filename="${safe}"`;
    out.push(`--${boundary}`, `Content-Type: ${a.mimeType || 'application/octet-stream'}; name="${safe.replace(/[^\x20-\x7E]/g, '_')}"`,
      `Content-Disposition: attachment; ${name}`, 'Content-Transfer-Encoding: base64', '', wrap76(a.data.toString('base64')));
  }
  out.push(`--${boundary}--`, '');
  return out.join('\r\n');
}

const MIME_BY_EXT = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  txt: 'text/plain', csv: 'text/csv', html: 'text/html', zip: 'application/zip', json: 'application/json',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  mp3: 'audio/mpeg', mp4: 'video/mp4', mov: 'video/quicktime', heic: 'image/heic', svg: 'image/svg+xml',
};
const mimeOf = (file) => MIME_BY_EXT[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream';

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const worker = async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// Gmail allows each user 15,000 "quota units" per minute, and it also blocks short bursts.
// Each call has a cost (Google's table). Roost spends at most QUOTA_RATE units per second,
// with a small burst allowance, so big jobs (contacts, long lists) spread out instead of failing.
const QUOTA_RATE = Number(process.env.ROOST_GMAIL_QUOTA_RATE || 150); // units per second (9,000 per minute)
const QUOTA_BURST = 300;
function quotaCost(method, apiPath) {
  const p = String(apiPath || '');
  if (!p.startsWith('/gmail/')) return 0; // other Google APIs have their own limits
  if (/\/messages\/send$/.test(p)) return 100;
  if (/\/history$/.test(p)) return 2;
  if (/\/(labels|profile)(\/|$)/.test(p)) return 1;
  if (/\/threads(\/|$)/.test(p)) return 10;
  return 5; // messages.get, messages.list, attachments
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Google's answer when a user goes over the limit: 429, or 403 with a rate-limit reason.
function isRateLimited(status, json) {
  if (status === 429) return true;
  if (status !== 403) return false;
  const reasons = (json?.error?.errors || []).map((e) => e.reason).join(' ');
  return /rateLimitExceeded|userRateLimitExceeded/i.test(reasons) || /quota exceeded|rate limit/i.test(json?.error?.message || '');
}

const INBOX_CATEGORIES = { promotions: 'CATEGORY_PROMOTIONS', social: 'CATEGORY_SOCIAL', updates: 'CATEGORY_UPDATES', forums: 'CATEGORY_FORUMS' };

class ApiError extends Error {
  constructor(message, { status, needsSignIn = false, needsSetup = false, apiDisabled = false } = {}) {
    super(message);
    this.status = status;
    this.needsSignIn = needsSignIn;
    this.needsSetup = needsSetup;
    this.apiDisabled = apiDisabled;
  }
}

// ---------- secure storage of the Google key and per-account tokens ----------

class GmailStore {
  constructor(file, safeStorage) {
    this.file = file;
    this.safe = !testEnv('ROOST_PLAIN_TOKENS') && safeStorage && safeStorage.isEncryptionAvailable() ? safeStorage : null;
    // Plain text is only for tests (no safeStorage given, or the test hook). With a real safeStorage
    // that cannot encrypt (no Keychain), refuse to write secrets to disk.
    this.allowPlain = !safeStorage || !!testEnv('ROOST_PLAIN_TOKENS');
    this.data = { client: null, accounts: {} };
    try { this.data = { client: null, accounts: {}, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* first run */ }
  }

  enc(text) {
    if (this.safe) return `enc:${this.safe.encryptString(text).toString('base64')}`;
    if (this.allowPlain) return `plain:${text}`;
    throw new ApiError('Roost cannot reach the macOS Keychain, so it cannot save your Google sign-in safely. Restart your Mac, then try again.');
  }

  dec(value) {
    if (!value) return null;
    if (value.startsWith('plain:')) return value.slice(6);
    if (value.startsWith('enc:') && this.safe) {
      try { return this.safe.decryptString(Buffer.from(value.slice(4), 'base64')); } catch { return null; }
    }
    return null;
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  getClient() {
    const c = this.data.client;
    if (!c || !c.id) return null;
    return { id: c.id, secret: this.dec(c.secret) || '' };
  }

  setClient(id, secret) { this.data.client = { id, secret: this.enc(secret) }; this.save(); }

  getAccount(serviceId) {
    const a = this.data.accounts[serviceId];
    if (!a) return null;
    return { email: a.email, refreshToken: this.dec(a.refresh), signedInAt: Number(a.at) || null };
  }

  // signedInAt: when Google gave this refresh token. With a key in Testing mode, Google ends it after 7 days.
  setAccount(serviceId, { email, refreshToken, signedInAt }) {
    const prev = this.data.accounts[serviceId];
    const same = prev && refreshToken && this.dec(prev.refresh) === refreshToken;
    const at = refreshToken ? (Number(signedInAt) || (same ? Number(prev.at) || null : Date.now())) : null;
    this.data.accounts[serviceId] = { email, refresh: this.enc(refreshToken), ...(at ? { at } : {}) };
    this.save();
  }

  removeAccount(serviceId) { delete this.data.accounts[serviceId]; this.save(); }

  // Is this refresh token also used by another entry? (One Google sign-in can serve Gmail and Calendar.)
  tokenShared(serviceId, refreshToken) {
    if (!refreshToken) return false;
    return Object.keys(this.data.accounts).some((id) => id !== serviceId && this.dec(this.data.accounts[id].refresh) === refreshToken);
  }

  accountIds() { return Object.keys(this.data.accounts); }
}

// ---------- one Google account (one Roost app tile): sign-in, tokens, REST ----------

class GoogleAccount extends EventEmitter {
  constructor({ serviceId, store, deps, scope = SCOPE, apiBase = ENDPOINTS.api, expectEmail = '' }) {
    super();
    this.expectEmail = String(expectEmail || '').toLowerCase(); // set: only this Google account may sign in here
    this.scope = scope;
    this.apiBase = apiBase;
    this.apiDisabledText = 'This Google API is not turned on for your Google key. Turn it on in Google Cloud.';
    this.serviceId = serviceId;
    this.store = store;
    this.deps = deps; // { openExternal, showOpenDialog, showSaveDialog, readFile }
    this.access = null; // { token, expires }
    this.signInAbort = null;
    this.pollTimer = null;
    this.historyId = null;
    this.unread = 0;
  }

  account() { return this.store.getAccount(this.serviceId); }

  status() {
    const client = this.store.getClient();
    const acc = this.account();
    return {
      configured: !!client, signedIn: !!(client && acc && acc.refreshToken), email: acc ? acc.email : null,
      expectEmail: this.expectEmail || null, signedInAt: (acc && acc.refreshToken && acc.signedInAt) || null,
    };
  }

  // ----- OAuth -----

  async signIn() {
    const client = this.store.getClient();
    if (!client) throw new ApiError('Add your Google key first.', { needsSetup: true });
    if (this.signInAbort) this.signInAbort();
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const stateParam = b64url(crypto.randomBytes(16));

    let redirect = '';
    const { code, redirectUri } = await new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname !== '/') { res.writeHead(404); res.end(); return; }
        const err = url.searchParams.get('error');
        const got = url.searchParams.get('code');
        const okState = url.searchParams.get('state') === stateParam;
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><meta charset="utf-8"><title>Roost</title><body style="font:16px -apple-system,sans-serif;
display:grid;place-items:center;height:90vh;background:#15151c;color:#ececf1"><div style="text-align:center">
<h2>${got && okState ? 'Signed in to Roost' : 'Sign-in did not finish'}</h2><p style="color:#9a9aab">You can close this tab and go back to Roost.</p></div>`);
        cleanup();
        if (err) reject(new ApiError(err === 'access_denied' ? 'Sign-in was cancelled.' : `Google said: ${err}`));
        else if (!got || !okState) reject(new ApiError('Sign-in did not finish. Please try again.'));
        else resolve({ code: got, redirectUri: redirect });
      });
      const timer = setTimeout(() => { cleanup(); reject(new ApiError('Sign-in timed out. Please try again.')); }, 5 * 60 * 1000);
      const cleanup = () => { clearTimeout(timer); server.close(); this.signInAbort = null; };
      this.signInAbort = () => { cleanup(); reject(new ApiError('Sign-in was cancelled.')); };
      server.on('error', (e) => { cleanup(); reject(e); });
      server.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${server.address().port}/`;
        // Other Google apps in Roost (Calendar) can ask to join this sign-in, so one sign-in serves them all.
        const extra = (this.deps.extraScopes && this.deps.extraScopes(this)) || [];
        const scope = [...new Set([this.scope, ...extra])].join(' ');
        const q = new URLSearchParams({
          client_id: client.id, redirect_uri: redirect, response_type: 'code', scope,
          code_challenge: challenge, code_challenge_method: 'S256', state: stateParam,
          access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'true',
        });
        const acc = this.account();
        const hint = (acc && acc.email) || this.expectEmail;
        if (hint) q.set('login_hint', hint);
        // The sign-in page opens where the Google web apps live, when Roost can (see main.js).
        const url = `${ENDPOINTS.auth}?${q}`;
        if (this.deps.openSignIn) this.deps.openSignIn(url, { serviceId: this.serviceId, email: hint || '' });
        else this.deps.openExternal(url);
      });
    });

    const tokens = await this.tokenRequest({
      grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri,
      client_id: client.id, client_secret: client.secret,
    });
    if (!tokens.refresh_token) throw new ApiError('Google did not give a long-term key. Please try again.');
    // Keep the new key in memory until the email check passes, so a failed sign-in again
    // (for example from the "Sign in now" banner) does not end a session that still works.
    const prevAccess = this.access;
    const hadAccount = !!(this.account() && this.account().refreshToken);
    const giveUp = () => { this.access = prevAccess; if (!hadAccount) this.store.removeAccount(this.serviceId); };
    this.access = { token: tokens.access_token, expires: Date.now() + (tokens.expires_in - 60) * 1000 };
    if (!hadAccount) this.store.setAccount(this.serviceId, { email: '', refreshToken: tokens.refresh_token });
    const email = await this.fetchEmail().catch((err) => { giveUp(); throw err; });
    if (this.expectEmail && String(email).toLowerCase() !== this.expectEmail) {
      // The user picked another Google account. This tile belongs to expectEmail: drop the new key.
      // (No revoke: revoking would also end that account's other sign-ins in Roost.)
      giveUp();
      throw new ApiError(`You signed in as ${email}. Please sign in as ${this.expectEmail}.`);
    }
    this.store.setAccount(this.serviceId, { email, refreshToken: tokens.refresh_token });
    this.emit('auth', this.status());
    this.startPolling();
    // Which Google apps this one sign-in covers (Google lets the user untick some).
    this.emit('signed-in', { email, refreshToken: tokens.refresh_token, scopes: String(tokens.scope || '').split(/\s+/).filter(Boolean) });
    return { email };
  }

  cancelSignIn() { if (this.signInAbort) this.signInAbort(); }

  // Another app's sign-in for the same Google account now covers this app too (store already updated).
  adoptSignIn() {
    this.access = null;
    this.emit('auth', this.status());
    this.startPolling();
  }

  // fetch with a time limit: a hanging connection must not block every later call.
  async fetchWithTimeout(url, opts) {
    // A normal timer (not AbortSignal.timeout, whose timer does not keep Node running), cleared when the request ends.
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new DOMException('Google did not answer in time.', 'TimeoutError')), this.fetchTimeoutMs ?? FETCH_TIMEOUT_MS);
    try {
      return await fetch(url, { ...opts, signal: ctrl.signal });
    } catch (err) {
      if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        throw new ApiError('Google did not answer in time. Check your internet connection, then try again.', { status: 0 });
      }
      throw err; // other network errors: as before
    } finally {
      clearTimeout(timer);
    }
  }

  async tokenRequest(params) {
    const res = await this.fetchWithTimeout(ENDPOINTS.token, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (json.error === 'invalid_grant') throw new ApiError('Your Google sign-in expired. Please sign in again.', { status: 400, needsSignIn: true });
      if (json.error === 'invalid_client') throw new ApiError('Google did not accept the key (Client ID / secret). Check them in setup.', { status: 401, needsSetup: true });
      throw new ApiError(json.error_description || json.error || `Google sign-in failed (${res.status}).`, { status: res.status });
    }
    return json;
  }

  async accessToken(force = false) {
    if (!force && this.access && this.access.expires > Date.now()) return this.access.token;
    // Parallel callers share one refresh.
    if (this.refreshing) return this.refreshing;
    const client = this.store.getClient();
    const acc = this.account();
    if (!client) throw new ApiError('Add your Google key first.', { needsSetup: true });
    if (!acc || !acc.refreshToken) throw new ApiError('Please sign in.', { needsSignIn: true });
    const used = acc.refreshToken;
    const stillSame = () => this.account()?.refreshToken === used;
    const run = (async () => {
      try {
        const t = await this.tokenRequest({ grant_type: 'refresh_token', refresh_token: used, client_id: client.id, client_secret: client.secret });
        const access = { token: t.access_token, expires: Date.now() + (t.expires_in - 60) * 1000 };
        if (stillSame()) this.access = access; // a newer sign-in keeps its own key
        return access.token;
      } catch (err) {
        // A late "invalid_grant" for an old key must not end a newer sign-in.
        if (err.needsSignIn && stillSame()) this.forgetTokens();
        throw err;
      } finally {
        if (this.refreshing === run) this.refreshing = null;
      }
    })();
    this.refreshing = run;
    return run;
  }

  clearCaches() {
    this.contactsCache = null;
    this.summaryCache = null;
    this.unreadPrimary = undefined;
  }

  forgetTokens() {
    const acc = this.account();
    this.access = null;
    this.stopPolling();
    if (acc) this.store.setAccount(this.serviceId, { email: acc.email, refreshToken: '' });
    this.emit('auth', this.status());
    this.setUnread(0);
    this.clearCaches();
  }

  async signOut({ revoke = true } = {}) {
    const acc = this.account();
    this.stopPolling();
    // A sign-in shared with another app (Gmail + Calendar) is not revoked: that would sign the other app out too.
    if (revoke && acc && acc.refreshToken && !this.store.tokenShared(this.serviceId, acc.refreshToken)) {
      await this.fetchWithTimeout(`${ENDPOINTS.revoke}?token=${encodeURIComponent(acc.refreshToken)}`, { method: 'POST' }).catch(() => {});
    }
    this.access = null;
    this.store.removeAccount(this.serviceId);
    this.setUnread(0);
    this.clearCaches();
    this.emit('auth', this.status());
  }

  // ----- REST -----

  // Wait until the call fits in the per-second budget. Calls take their turn one by one.
  // Calls with no cost (other Google APIs) use no budget, but they still wait out a "too fast" pause.
  async waitForPause() {
    for (;;) {
      const now = Date.now();
      if (!(this.quotaPausedUntil > now)) return;
      await sleep(this.quotaPausedUntil - now);
    }
  }

  takeQuota(cost) {
    if (!cost) return this.waitForPause();
    const rate = this.quotaRate || QUOTA_RATE;
    const turn = (this.quotaQueue || Promise.resolve()).then(async () => {
      for (;;) {
        const now = Date.now();
        if (this.quotaPausedUntil > now) { await sleep(this.quotaPausedUntil - now); continue; }
        const last = this.quotaAt || now;
        this.quotaTokens = Math.min(QUOTA_BURST, (this.quotaTokens ?? QUOTA_BURST) + ((now - last) / 1000) * rate);
        this.quotaAt = now;
        if (this.quotaTokens >= cost) { this.quotaTokens -= cost; return; }
        await sleep(Math.ceil(((cost - this.quotaTokens) / rate) * 1000));
      }
    });
    this.quotaQueue = turn.catch(() => {});
    return turn;
  }

  async api(method, apiPath, { query, body, retried = false, attempt = 0 } = {}) {
    await this.takeQuota(quotaCost(method, apiPath));
    const token = await this.accessToken();
    const url = new URL(this.apiBase + apiPath);
    for (const [k, v] of Object.entries(query || {})) {
      if (v === undefined || v === null || v === '') continue;
      if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, x));
      else url.searchParams.set(k, String(v));
    }
    const res = await this.fetchWithTimeout(url, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && !retried) {
      this.access = null;
      return this.api(method, apiPath, { query, body, retried: true, attempt });
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok && isRateLimited(res.status, json)) {
      const maxRetries = this.maxRetries ?? 4;
      if (attempt < maxRetries) {
        // Wait (Google's Retry-After, or 1 s, 2 s, 4 s, 8 s plus a little random), and make every other call wait too.
        const after = Number(res.headers?.get?.('retry-after'));
        const base = this.retryBaseMs ?? 1000;
        const wait = after > 0 ? after * 1000 : base * 2 ** attempt + Math.random() * base;
        this.quotaPausedUntil = Math.max(this.quotaPausedUntil || 0, Date.now() + wait);
        this.quotaTokens = 0;
        this.quotaAt = this.quotaPausedUntil; // the budget fills again only after the pause
        return this.api(method, apiPath, { query, body, retried, attempt: attempt + 1 });
      }
      const who = apiPath.startsWith('/gmail/') ? 'Gmail' : apiPath.startsWith('/calendar/') ? 'Google Calendar' : 'Google';
      throw new ApiError(`${who} is busy: too many requests in a short time. Wait one minute, then try again.`, { status: 429 });
    }
    if (!res.ok) {
      const msg = json.error?.message || `Gmail error ${res.status}`;
      if (res.status === 403 && /not been used|disabled/i.test(msg)) throw new ApiError(this.apiDisabledText, { status: 403, apiDisabled: true });
      if (res.status === 403 && /insufficient.*(scope|permission)/i.test(msg)) {
        throw new ApiError('Your sign-in does not include this permission yet. Sign in again and tick every permission box on Google\'s page.', { status: 403, needsSignIn: true });
      }
      throw new ApiError(msg, { status: res.status });
    }
    return json;
  }

  // Overridden by each Google app.
  async fetchEmail() { throw new Error('fetchEmail not implemented'); }

  startPolling() {}

  stopPolling() {}

  // n = all unread inbox threads; primary = unread threads in the Primary tab (the ones from people).
  setUnread(n, primary = n) {
    if (n === this.unread && primary === this.unreadPrimary) return;
    this.unread = n;
    this.unreadPrimary = primary;
    this.emit('unread', n, primary);
  }

  dispose() { this.stopPolling(); this.cancelSignIn(); this.removeAllListeners(); }
}

// ---------- Gmail ----------

class GmailAccount extends GoogleAccount {
  constructor(opts) {
    super({ ...opts, scope: SCOPE, apiBase: ENDPOINTS.api });
    this.apiDisabledText = 'The Gmail API is not turned on for your Google key. Turn it on in Google Cloud (setup step 2).';
  }

  async fetchEmail() {
    const profile = await this.api('GET', '/gmail/v1/users/me/profile');
    this.historyId = profile.historyId;
    return profile.emailAddress;
  }

  // ----- contract methods (see src/gmail/gmail.js) -----

  async listLabels() {
    const { labels = [] } = await this.api('GET', '/gmail/v1/users/me/labels');
    const wanted = labels.filter((l) => l.type === 'user' || ['INBOX', 'STARRED', 'SENT', 'DRAFT', 'SPAM', 'TRASH'].includes(l.id));
    const full = await mapLimit(wanted, 6, (l) => this.api('GET', `/gmail/v1/users/me/labels/${encodeURIComponent(l.id)}`).catch(() => l));
    const inbox = full.find((l) => l.id === 'INBOX');
    if (inbox && (inbox.threadsUnread || 0) !== this.unread) this.refreshUnread(); // also works out the Primary count
    return {
      labels: full.map((l) => ({
        id: l.id, name: l.name, type: l.type === 'user' ? 'user' : 'system', threadsUnread: l.threadsUnread || 0, threadsTotal: l.threadsTotal || 0,
      })),
    };
  }

  async listThreads({ labelId, q, pageToken, max, category } = {}) {
    const query = { maxResults: Math.max(1, Math.min(50, Number(max) || 25)), pageToken, q };
    if (labelId && labelId !== 'ALL') query.labelIds = [labelId];
    // Gmail's inbox tabs. Primary = everything not in the other tabs (works also when Gmail has tabs off).
    if (category === 'primary') {
      query.q = [q, '-category:promotions -category:social -category:updates -category:forums'].filter(Boolean).join(' ');
    } else if (INBOX_CATEGORIES[category]) {
      query.labelIds = [...(query.labelIds || []), INBOX_CATEGORIES[category]];
    }
    if (labelId === 'SPAM' || labelId === 'TRASH') query.includeSpamTrash = true;
    const list = await this.api('GET', '/gmail/v1/users/me/threads', { query });
    // A thread's historyId changes when anything in it changes. Same historyId = reuse the summary
    // we have, so a refresh after new mail costs a few calls instead of one per thread.
    if (!this.summaryCache) this.summaryCache = new Map();
    const cache = this.summaryCache;
    const threads = await mapLimit(list.threads || [], 8, async (t) => {
      const hit = t.historyId && cache.get(t.id);
      if (hit && hit.historyId === t.historyId) return hit.summary;
      const full = await this.api('GET', `/gmail/v1/users/me/threads/${t.id}`, {
        query: { format: 'metadata', metadataHeaders: ['From', 'Subject', 'Date', 'List-Unsubscribe', 'List-Unsubscribe-Post'] },
      }).catch(() => null);
      if (!full) return null;
      const summary = summarizeThread(full, t.snippet);
      if (t.historyId) {
        cache.delete(t.id);
        cache.set(t.id, { historyId: t.historyId, summary });
        if (cache.size > 3000) cache.delete(cache.keys().next().value);
      }
      return summary;
    });
    return { threads: threads.filter(Boolean), nextPageToken: list.nextPageToken || null };
  }

  async getThread({ id }) {
    const t = await this.api('GET', `/gmail/v1/users/me/threads/${encodeURIComponent(id)}`, { query: { format: 'full' } });
    const messages = await mapLimit(t.messages || [], 4, async (m) => {
      const h = m.payload?.headers || [];
      const parsed = parsePayload(m.payload);
      let { html } = parsed;
      if (html && parsed.inline.length) html = await this.inlineImages(m.id, html, parsed.inline);
      const fromAddr = parseAddress(header(h, 'From'));
      return {
        id: m.id,
        from: fromAddr.name,
        fromEmail: fromAddr.email,
        to: splitAddresses(header(h, 'To')).join(', '),
        cc: splitAddresses(header(h, 'Cc')).join(', '),
        date: Number(m.internalDate) || Date.parse(header(h, 'Date')) || 0,
        subject: decodeWords(header(h, 'Subject')),
        html,
        text: parsed.text ?? (html ? null : m.snippet || ''),
        attachments: parsed.attachments.filter((a) => a.id).map(({ id: aid, filename, mimeType, size }) => ({ id: aid, filename, mimeType, size })),
        messageIdHeader: header(h, 'Message-ID') || header(h, 'Message-Id'),
        references: header(h, 'References'),
        unread: (m.labelIds || []).includes('UNREAD'),
      };
    });
    const first = messages[0] || {};
    const unsub = unsubscribeWay(unsubscribeInfo(t.messages || []), messages);
    return {
      thread: {
        id: t.id, subject: first.subject || '', labelIds: [...new Set((t.messages || []).flatMap((m) => m.labelIds || []))], messages,
        unsubscribe: unsub ? unsub.kind : null,
      },
    };
  }

  // Unsubscribe from the sender of a thread. The renderer gives only the thread id: Roost reads the
  // address from the email itself, so a page cannot make Roost send a request to any address it likes.
  // Order: one-click (a POST, nothing opens), then an email to the list, then the sender's web page.
  async unsubscribe({ id }) {
    if (!id) throw new ApiError('No email chosen.');
    const t = await this.api('GET', `/gmail/v1/users/me/threads/${encodeURIComponent(id)}`, { query: { format: 'full' } });
    const messages = (t.messages || []).map((m) => ({ html: parsePayload(m.payload).html }));
    const way = unsubscribeWay(unsubscribeInfo(t.messages || []), messages);
    if (!way) throw new ApiError('This email has no unsubscribe link.');
    const last = (t.messages || [])[(t.messages || []).length - 1];
    const sender = parseAddress(header(last?.payload?.headers, 'From'));
    const who = sender.name || sender.email || 'this sender';
    const allowLocal = !!(testEnv('ROOST_GMAIL_API_BASE') || this.allowLocalUnsubscribe);
    if (way.oneClick && safeUnsubscribeUrl(way.oneClick, { allowLocal })) {
      try {
        // RFC 8058: a plain POST, no cookies, no sign-in. Do not follow redirects.
        const res = await this.fetchWithTimeout(way.oneClick, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: 'List-Unsubscribe=One-Click',
          redirect: 'manual',
          credentials: 'omit',
        });
        if (res.status >= 200 && res.status < 400) return { method: 'one-click', done: true, from: who, fromEmail: sender.email };
      } catch { /* try the next way */ }
    }
    const mail = way.mailto && parseMailto(way.mailto);
    if (mail) {
      await this.send({ to: mail.to, subject: mail.subject, body: mail.body });
      return { method: 'email', done: true, from: who, fromEmail: sender.email, to: mail.to };
    }
    if (way.web) {
      this.deps.openExternal(way.web);
      return { method: 'web', done: false, from: who, fromEmail: sender.email };
    }
    throw new ApiError(`Could not unsubscribe from ${who}. Try the link at the bottom of the email.`);
  }

  async inlineImages(messageId, html, inline) {
    let out = html;
    for (const img of inline.slice(0, 20)) {
      if (img.size > 3 * 1024 * 1024) continue;
      let data = img.data;
      if (!data && img.attachmentId) {
        const a = await this.api('GET', `/gmail/v1/users/me/messages/${messageId}/attachments/${img.attachmentId}`).catch(() => null);
        data = a && a.data;
      }
      if (!data) continue;
      const uri = `data:${img.mimeType};base64,${fromB64url(data).toString('base64')}`;
      out = out.split(`cid:${img.cid}`).join(uri);
    }
    return out;
  }

  async modifyThread({ id, add = [], remove = [] }) {
    await this.api('POST', `/gmail/v1/users/me/threads/${encodeURIComponent(id)}/modify`, { body: { addLabelIds: add, removeLabelIds: remove } });
    this.refreshUnread();
    return {};
  }

  async trashThread({ id }) {
    await this.api('POST', `/gmail/v1/users/me/threads/${encodeURIComponent(id)}/trash`);
    this.refreshUnread();
    return {};
  }

  // Undo for Delete: take the thread out of Trash and give back the labels it lost (for example INBOX).
  async untrashThread({ id, add = [] }) {
    await this.api('POST', `/gmail/v1/users/me/threads/${encodeURIComponent(id)}/untrash`);
    const labels = (Array.isArray(add) ? add : []).filter((l) => typeof l === 'string' && l && l !== 'TRASH');
    if (labels.length) {
      const modify = () => this.api('POST', `/gmail/v1/users/me/threads/${encodeURIComponent(id)}/modify`, { body: { addLabelIds: labels, removeLabelIds: [] } });
      try {
        await modify();
      } catch {
        try { await modify(); } catch {
          this.refreshUnread();
          throw new ApiError('The email left the Trash, but could not go back to your Inbox. Find it in All Mail.');
        }
      }
    }
    this.refreshUnread();
    return {};
  }

  async send({ to, cc, bcc, subject, body, html, threadId, inReplyTo, references, attachments = [] }) {
    if (!String(to || '').trim() && !String(cc || '').trim() && !String(bcc || '').trim()) throw new ApiError('Add at least one recipient.');
    const acc = this.account();
    const files = [];
    let total = 0;
    for (const a of attachments) {
      // Only files you picked in the file dialog can be attached.
      if (!this.pickedPaths?.has(a.path)) throw new ApiError('Attach the file again with the paperclip button.');
      const data = await this.deps.readFile(a.path);
      total += data.length;
      files.push({ filename: path.basename(a.path), mimeType: mimeOf(a.path), data });
    }
    if (total > MAX_SEND_BYTES) throw new ApiError('Attachments are too big (over 20 MB). Share large files with a Google Drive link instead.');
    const raw = buildRawMessage({ from: acc?.email, to, cc, bcc, subject, body, html: html ? String(html) : '', inReplyTo, references, attachments: files });
    const res = await this.api('POST', '/gmail/v1/users/me/messages/send', { body: { raw: b64url(Buffer.from(raw, 'utf8')), ...(threadId ? { threadId } : {}) } });
    return { id: res.id };
  }

  // Address book for recipient autofill: people you wrote to (most weight) and people who wrote to you.
  // Built from your own mail headers, so it needs no extra Google permission. Cached for 30 minutes.
  async listContacts({ refresh } = {}) {
    if (!refresh && this.contactsCache && Date.now() - this.contactsCache.at < 30 * 60 * 1000) return { contacts: this.contactsCache.list };
    let failed = false; // a scan failed: give back what we have, but do not keep it for 30 minutes
    const me = String(this.account()?.email || '').toLowerCase();
    const book = new Map();
    const add = (value, weight, ts) => {
      for (const token of splitAddresses(value)) {
        const { name, email } = parseAddress(token);
        const e = String(email || '').trim();
        if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e)) continue;
        const key = e.toLowerCase();
        if (key === me || /(^|[.+-])(no-?reply|do-?not-?reply|mailer-daemon|notifications?)([.+-]|@)/i.test(key)) continue;
        const cur = book.get(key) || { email: e, name: '', score: 0, last: 0 };
        if (name && name !== e && !cur.name) cur.name = name.replace(/^['"]|['"]$/g, '');
        cur.score += weight;
        cur.last = Math.max(cur.last, ts || 0);
        book.set(key, cur);
      }
    };
    const scan = async (labelId, max, headers, weight) => {
      const list = await this.api('GET', '/gmail/v1/users/me/messages', { query: { labelIds: [labelId], maxResults: max } }).catch(() => { failed = true; return {}; });
      await mapLimit(list.messages || [], 3, async (m) => {
        const meta = await this.api('GET', `/gmail/v1/users/me/messages/${m.id}`, { query: { format: 'metadata', metadataHeaders: headers } }).catch(() => { failed = true; return null; });
        if (!meta) return;
        const h = meta.payload?.headers || [];
        const ts = Number(meta.internalDate) || 0;
        for (const name of headers) add(header(h, name), weight, ts);
      });
    };
    await Promise.all([scan('SENT', 150, ['To', 'Cc', 'Bcc'], 3), scan('INBOX', 100, ['From', 'Cc'], 1)]);
    const list = [...book.values()].sort((a, b) => b.score - a.score || b.last - a.last).slice(0, 500)
      .map(({ email, name, score }) => ({ email, name, score }));
    if (failed) return { contacts: list, partial: true };
    this.contactsCache = { at: Date.now(), list };
    return { contacts: list };
  }

  async pickAttachments() {
    const files = await this.deps.showOpenDialog();
    this.pickedPaths ||= new Set();
    for (const f of files || []) if (f && f.path) this.pickedPaths.add(f.path);
    return { files };
  }

  async downloadAttachment({ messageId, attachmentId, filename }) {
    const target = await this.deps.showSaveDialog(filename);
    if (!target) throw new ApiError('cancelled');
    const a = await this.api('GET', `/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`);
    await fs.promises.writeFile(target, fromB64url(a.data));
    return { path: target };
  }

  // ----- unread count + new mail -----

  // Many changes in a row (archive 40 emails) ask for one count, not 40: one call runs at a time,
  // and one more runs after it if anything changed meanwhile.
  refreshUnread() {
    if (this.unreadRun) { this.unreadAgain = true; return this.unreadRun; }
    this.unreadRun = (async () => {
      try {
        do {
          this.unreadAgain = false;
          await this.countUnread();
        } while (this.unreadAgain);
      } finally {
        this.unreadRun = null;
      }
    })();
    return this.unreadRun;
  }

  async countUnread() {
    try {
      const inbox = await this.api('GET', '/gmail/v1/users/me/labels/INBOX');
      const total = inbox.threadsUnread || 0;
      // If the Primary count fails, keep the last one (never more than the total), so all mail does not turn red.
      let primary = Math.min(total, this.unreadPrimary ?? total);
      if (total) {
        // Same rule as the Primary tab: inbox mail that is not in the other tabs (works when tabs are off too).
        const list = await this.api('GET', '/gmail/v1/users/me/threads', {
          query: { labelIds: ['INBOX'], maxResults: 100, q: PRIMARY_UNREAD_Q },
        }).catch(() => null);
        if (list) primary = Math.min(total, list.nextPageToken ? 100 : (list.threads || []).length);
      } else primary = 0;
      this.setUnread(total, primary);
    } catch { /* offline or signed out */ }
  }

  startPolling() {
    if (this.pollTimer || !this.status().signedIn) return;
    this.pollTimer = setInterval(() => this.poll(), POLL_MS);
    this.poll();
  }

  stopPolling() { clearInterval(this.pollTimer); this.pollTimer = null; }

  // One poll at a time: a slow poll and the next timer tick must not report the same new mail twice.
  async poll() {
    if (this.pollBusy) return;
    this.pollBusy = true;
    try {
      await this.pollOnce();
    } finally {
      this.pollBusy = false;
    }
  }

  async pollOnce() {
    try {
      if (!this.historyId) {
        const p = await this.api('GET', '/gmail/v1/users/me/profile');
        this.historyId = p.historyId;
        await this.refreshUnread();
        return;
      }
      let res;
      try {
        res = await this.api('GET', '/gmail/v1/users/me/history', { query: { startHistoryId: this.historyId, historyTypes: 'messageAdded', labelId: 'INBOX' } });
      } catch (err) {
        if (err.status === 404) { this.historyId = null; return; } // history too old: start again
        throw err;
      }
      this.historyId = res.historyId || this.historyId;
      const added = (res.history || []).flatMap((h) => h.messagesAdded || []).map((x) => x.message)
        .filter((m) => m && (m.labelIds || []).includes('INBOX') && (m.labelIds || []).includes('UNREAD'));
      await this.refreshUnread();
      if (!added.length) return;
      this.emit('changed');
      for (const m of added.slice(0, 3)) {
        const meta = await this.api('GET', `/gmail/v1/users/me/messages/${m.id}`, { query: { format: 'metadata', metadataHeaders: ['From', 'Subject'] } }).catch(() => null);
        if (!meta) continue;
        const h = meta.payload?.headers || [];
        this.emit('new-mail', { threadId: m.threadId, from: parseAddress(header(h, 'From')).name, subject: decodeWords(header(h, 'Subject')) || '(no subject)' });
      }
      if (added.length > 3) this.emit('new-mail', { threadId: null, from: 'Gmail', subject: `${added.length - 3} more new emails` });
    } catch (err) {
      if (err.needsSignIn || err.needsSetup) this.stopPolling();
    }
  }

  dispose() { this.stopPolling(); this.cancelSignIn(); this.removeAllListeners(); }
}

function summarizeThread(t, snippet) {
  const msgs = t.messages || [];
  const first = msgs[0] || {};
  const last = msgs[msgs.length - 1] || {};
  const labels = [...new Set(msgs.flatMap((m) => m.labelIds || []))];
  const fromAddr = parseAddress(header(last.payload?.headers, 'From') || header(first.payload?.headers, 'From'));
  return {
    id: t.id,
    subject: decodeWords(header(first.payload?.headers, 'Subject')),
    from: fromAddr.name,
    fromEmail: fromAddr.email,
    snippet: decodeHtmlEntities(last.snippet || snippet || ''),
    date: Number(last.internalDate) || 0,
    unread: msgs.some((m) => (m.labelIds || []).includes('UNREAD')),
    starred: labels.includes('STARRED'),
    hasAttachments: msgs.some((m) => /^multipart\/mixed/i.test(m.payload?.mimeType || '')),
    messageCount: msgs.length,
    labelIds: labels,
    canUnsubscribe: !!unsubscribeInfo(msgs),
  };
}

// How Roost can unsubscribe: from the header first, else a link in the email body.
// kind (for the screen): 'one-click' | 'email' | 'web'.
function unsubscribeWay(info, messages) {
  const bodyLink = () => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const l = findUnsubscribeLink(messages[i].html);
      if (l) return l;
    }
    return null;
  };
  if (info) {
    const web = info.http || bodyLink();
    const kind = info.oneClick ? 'one-click' : info.mailto && parseMailto(info.mailto) ? 'email' : web ? 'web' : null;
    if (!kind) return null;
    return { kind, oneClick: info.oneClick ? info.http : null, mailto: info.mailto, web };
  }
  const web = bodyLink();
  return web ? { kind: 'web', oneClick: null, mailto: null, web } : null;
}

// The newest message in the thread that has a List-Unsubscribe header.
function unsubscribeInfo(msgs) {
  for (let i = msgs.length - 1; i >= 0; i--) {
    const h = msgs[i].payload?.headers;
    const info = parseListUnsubscribe(header(h, 'List-Unsubscribe'), header(h, 'List-Unsubscribe-Post'));
    if (info) return info;
  }
  return null;
}

// Gmail snippets contain HTML entities such as &#39; and &amp;.
function decodeHtmlEntities(s) {
  return String(s).replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&';
    if (k === 'lt') return '<';
    if (k === 'gt') return '>';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    if (k === 'nbsp') return ' ';
    const code = k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : m;
  });
}

const PRIMARY_UNREAD_Q = 'is:unread -category:promotions -category:social -category:updates -category:forums';

const CONTRACT = ['getStatus', 'saveClientConfig', 'signIn', 'signOut', 'listLabels', 'listThreads', 'getThread',
  'modifyThread', 'trashThread', 'untrashThread', 'send', 'listContacts', 'pickAttachments', 'downloadAttachment', 'openExternal', 'unsubscribe'];

module.exports = {
  GoogleAccount, GmailAccount, GmailStore, ApiError, CONTRACT, ENDPOINTS, SCOPE, CALENDAR_SCOPE, mapLimit, quotaCost, isRateLimited,
  // helpers for tests
  decodeWords, parseAddress, splitAddresses, parsePayload, buildRawMessage, b64url, fromB64url, summarizeThread, decodeHtmlEntities,
  parseListUnsubscribe, parseMailto, findUnsubscribeLink, safeUnsubscribeUrl, unsubscribeWay,
};
