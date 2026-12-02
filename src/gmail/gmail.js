// Roost Gmail screen.
// Talks to the main process only through window.gmail (see preload). Builds all DOM with
// createElement/textContent. Email HTML is shown only inside a sandboxed srcdoc iframe.
'use strict';

(() => {
  // ---------------------------------------------------------------------------
  // Constants
  // ---------------------------------------------------------------------------

  const SYSTEM_LABELS = [
    { id: 'INBOX', name: 'Inbox', icon: 'inbox', showCount: true },
    { id: 'STARRED', name: 'Starred', icon: 'star' },
    { id: 'SENT', name: 'Sent', icon: 'send' },
    { id: 'DRAFT', name: 'Drafts', icon: 'file' },
    { id: 'ALL', name: 'All Mail', icon: 'layers' },
    { id: 'SPAM', name: 'Spam', icon: 'spam' },
    { id: 'TRASH', name: 'Trash', icon: 'trash' },
  ];
  const HIDDEN_LABELS = new Set(['IMPORTANT', 'UNREAD', 'CHAT']);

  // Feather-style 24x24 stroke icons. Constant path data only.
  const ICONS = {
    menu: ['M3 12h18', 'M3 6h18', 'M3 18h18'],
    compose: ['M12 20h9', 'M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z'],
    refresh: ['M23 4v6h-6', 'M20.49 15a9 9 0 1 1-2.12-9.36L23 10'],
    search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.35-4.35'],
    archive: ['M21 8v13H3V8', 'M1 3h22v5H1z', 'M10 12h4'],
    trash: ['M3 6h18', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6', 'M10 11v6', 'M14 11v6', 'M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2'],
    mail: ['M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M22 6l-10 7L2 6'],
    star: ['M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z'],
    inbox: ['M22 12h-6l-2 3h-4l-2-3H2', 'M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z'],
    reply: ['M9 14L4 9l5-5', 'M20 20v-7a4 4 0 0 0-4-4H4'],
    replyAll: ['M7 17L2 12l5-5', 'M12 17l-5-5 5-5', 'M22 18v-2a4 4 0 0 0-4-4H7'],
    forward: ['M15 14l5-5-5-5', 'M4 20v-7a4 4 0 0 1 4-4h12'],
    back: ['M19 12H5', 'M12 19l-7-7 7-7'],
    expand: ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'],
    collapse: ['M4 14h6v6', 'M20 10h-6V4', 'M14 10l7-7', 'M3 21l7-7'],
    clip: ['M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48'],
    x: ['M18 6L6 18', 'M6 6l12 12'],
    send: ['M22 2L11 13', 'M22 2l-7 20-4-9-9-4 20-7z'],
    signout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
    tag: ['M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z', 'M7 7h.01'],
    file: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6'],
    layers: ['M12 2L2 7l10 5 10-5-10-5z', 'M2 17l10 5 10-5', 'M2 12l10 5 10-5'],
    spam: ['M7.86 2h8.28L22 7.86v8.28L16.14 22H7.86L2 16.14V7.86L7.86 2z', 'M12 8v4', 'M12 16h.01'],
    download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
    external: ['M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6', 'M15 3h6v6', 'M10 14L21 3'],
    unread: ['M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M22 6l-10 7L2 6'],
    sparkle: ['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z', 'M19 15v5', 'M16.5 17.5h5', 'M5 2v4', 'M3 4h4'],
    unsubscribe: ['M13.73 21a2 2 0 0 1-3.46 0', 'M18.63 13A17.89 17.89 0 0 1 18 8', 'M6.26 6.26A5.94 5.94 0 0 0 6 8c0 7-3 9-3 9h14', 'M18 8a6 6 0 0 0-9.33-5', 'M1 1l22 22'],
  };

  const AVATAR_COLORS = ['#7c6cff', '#e0679a', '#3fb47d', '#e39a3b', '#4d9de0', '#c05fd6', '#d9614c', '#2fa8a0'];
  const URL_RE = /\bhttps?:\/\/[^\s<>"'()]+[^\s<>"'().,;:!?]/gi;
  const REMOTE_IMG_RE = /<img\b[^>]*\bsrc\s*=\s*["']?\s*(https?:)?\/\/|url\(\s*["']?\s*(https?:)?\/\/|\bbackground\s*=\s*["']?\s*https?:|\bsrcset\s*=\s*["']?\s*https?:/i;

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const state = {
    email: null,
    labels: [],
    labelId: 'INBOX',
    q: '',
    threads: [],
    nextPageToken: null,
    pagesLoaded: 0,
    listLoading: false,
    reloadAfterLoad: false, // an Undo came in during a list load: refresh when it ends
    listError: null,
    cursor: -1,           // keyboard cursor index in state.threads
    openId: null,         // thread shown in reader
    openThread: null,     // full thread data
    listReq: 0,
    threadReq: 0,
    signInSeq: 0,
    compose: null,        // { mode, threadId, inReplyTo, references, initialBody, attachments, sending }
    pendingOpen: null,    // thread id from a notification that arrived before the mail screen
    toastTimer: null,
    ai: { configured: null, checking: null }, // configured: null = not checked yet
    aiThreads: new Map(), // "threadId:messageCount" -> { replies, repliesLoading, summary, summaryOpen }
    checked: new Set(),   // thread ids ticked in the list (for delete / archive of many at once)
    listCache: new Map(), // listArgs key -> { threads, nextPageToken, pagesLoaded, at }: tabs open at once
    prefetching: false,
    category: (() => { try { return localStorage.getItem('roost.category') || 'primary'; } catch { return 'primary'; } })(),
  };

  // ---------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------

  const $ = (id) => document.getElementById(id);

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function icon(name, filled) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon' + (filled ? ' filled' : ''));
    svg.setAttribute('aria-hidden', 'true');
    for (const d of ICONS[name] || []) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  function iconButton(name, label, onClick, opts = {}) {
    const b = el('button', 'icon-btn' + (opts.cls ? ' ' + opts.cls : ''));
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = opts.title || label;
    b.appendChild(icon(name, opts.filled));
    b.addEventListener('click', onClick);
    return b;
  }

  // Toolbar button with an icon and a short word. The full name (with its key) is the tooltip and aria-label.
  function labeledButton(name, word, label, onClick, cls) {
    const b = el('button', 'icon-btn tb-btn' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.appendChild(icon(name));
    b.appendChild(el('span', 'tb-word', word));
    b.addEventListener('click', onClick);
    return b;
  }

  function textButton(name, label, onClick, cls) {
    const b = el('button', 'btn ' + (cls || ''));
    b.type = 'button';
    if (name) b.appendChild(icon(name));
    b.appendChild(document.createTextNode(label));
    b.addEventListener('click', onClick);
    return b;
  }

  function hydrateIcons(root) {
    root.querySelectorAll('[data-icon]').forEach((n) => {
      const svg = icon(n.getAttribute('data-icon'));
      if (n.className) svg.setAttribute('class', svg.getAttribute('class') + ' ' + n.className);
      n.replaceWith(svg);
    });
  }

  function subjectOf(s) { return (s && String(s).trim()) || '(no subject)'; }
  function fromOf(s) { return (s && String(s).trim()) || '(unknown)'; }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function shortDate(ms) {
    if (!ms) return '';
    const d = new Date(Number(ms));
    if (isNaN(d)) return '';
    const now = new Date();
    if (sameDay(d, now)) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    return d.toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' });
  }

  function longDate(ms) {
    if (!ms) return '';
    const d = new Date(Number(ms));
    if (isNaN(d)) return '';
    return d.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  function formatSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function isTyping(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  function avatarColor(s) {
    let h = 0;
    for (const ch of String(s || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return AVATAR_COLORS[h % AVATAR_COLORS.length];
  }

  // Split an address header ("A <a@x>, "B, C" <b@x>") into tokens.
  function splitAddresses(s) {
    const out = [];
    let cur = '';
    let quote = false;
    let angle = 0;
    for (const ch of String(s || '')) {
      if (ch === '"') quote = !quote;
      else if (!quote && ch === '<') angle++;
      else if (!quote && ch === '>') angle = Math.max(0, angle - 1);
      if ((ch === ',' || ch === ';') && !quote && angle === 0) {
        if (cur.trim()) out.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function emailOf(token) {
    const m = /<([^>]+)>/.exec(token);
    return (m ? m[1] : token).trim().replace(/^mailto:/i, '').toLowerCase();
  }

  function dedupeAddresses(tokens, exclude) {
    const seen = new Set((exclude || []).map((e) => String(e || '').toLowerCase()).filter(Boolean));
    const out = [];
    for (const t of tokens) {
      const e = emailOf(t);
      if (!e || seen.has(e)) continue;
      seen.add(e);
      out.push(t);
    }
    return out;
  }

  function htmlToText(html) {
    try {
      const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
      doc.querySelectorAll('style, script, head, title').forEach((n) => n.remove());
      doc.querySelectorAll('br').forEach((n) => n.replaceWith('\n'));
      doc.querySelectorAll('p, div, tr, li, h1, h2, h3, h4, h5, h6, blockquote, table').forEach((n) => n.append('\n'));
      const text = (doc.body ? doc.body.textContent : '') || '';
      return text.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    } catch (_) {
      return '';
    }
  }

  function messageText(m) {
    if (!m) return '';
    if (m._plain == null) m._plain = m.text != null ? String(m.text) : htmlToText(m.html);
    return m._plain;
  }

  // ---------------------------------------------------------------------------
  // Bridge
  // ---------------------------------------------------------------------------

  async function call(method, args) {
    let r;
    try {
      if (!window.gmail || typeof window.gmail.call !== 'function') {
        return { ok: false, error: 'The Gmail connection is not available.' };
      }
      r = await window.gmail.call(method, args || {});
    } catch (err) {
      r = { ok: false, error: (err && err.message) || 'Something went wrong.' };
    }
    if (!r || typeof r !== 'object') r = { ok: false, error: 'Unexpected response.' };
    if (!r.ok) {
      if (r.needsSetup) showSetup();
      else if (r.needsSignIn) showSignIn();
    }
    return r;
  }

  function errText(r) { return (r && r.error) || 'Something went wrong.'; }

  function openExternal(url) {
    if (!/^(https?:|mailto:)/i.test(String(url || ''))) return;
    call('openExternal', { url: String(url) }).then((r) => { if (!r.ok) toast(errText(r), { error: true }); });
  }

  // ---------------------------------------------------------------------------
  // Screens
  // ---------------------------------------------------------------------------

  const SCREENS = ['screen-loading', 'screen-setup', 'screen-signin', 'screen-mail'];
  let currentScreen = 'screen-loading';

  function showScreen(id) {
    currentScreen = id;
    for (const s of SCREENS) $(s).hidden = s !== id;
  }

  function showLoading(text, withRetry) {
    $('loading-text').textContent = text || 'Loading…';
    $('loading-retry').hidden = !withRetry;
    document.querySelector('#screen-loading .spinner').hidden = !!withRetry;
    showScreen('screen-loading');
  }

  function showSetup(fromSignIn) {
    closeComposeNow();
    $('setup-error').hidden = true;
    $('setup-save').disabled = false;
    $('setup-cancel').hidden = !fromSignIn;
    // "Change Google key": the project already exists, so go straight to the key step.
    setWizardStep(fromSignIn ? WIZ_STEPS : loadWizardStep());
    showScreen('screen-setup');
  }

  // ----- setup wizard -----
  const WIZ_STEPS = 4;
  const WIZ_MINUTES_LEFT = [10, 8, 6, 3]; // rough time left at the start of each step
  const WIZ_KEY = 'roost.gmailSetupStep';
  let wizStep = 1;

  function loadWizardStep() {
    try { return Math.min(WIZ_STEPS, Math.max(1, Number(localStorage.getItem(WIZ_KEY)) || 1)); } catch { return 1; }
  }

  function setWizardStep(n) {
    wizStep = Math.min(WIZ_STEPS, Math.max(1, Number(n) || 1));
    try { localStorage.setItem(WIZ_KEY, String(wizStep)); } catch { /* storage off: start at step 1 next time */ }
    document.querySelectorAll('#screen-setup .wiz-step').forEach((li) => {
      const k = Number(li.dataset.step);
      li.classList.toggle('done', k < wizStep);
      li.classList.toggle('now', k === wizStep);
      li.classList.toggle('todo', k > wizStep);
      const head = li.querySelector('.wiz-head');
      head.disabled = k > wizStep; // later steps open with "I did this"
      head.setAttribute('aria-expanded', String(k === wizStep));
      if (k === wizStep) head.setAttribute('aria-current', 'step'); else head.removeAttribute('aria-current');
      li.querySelector('.wiz-dot').textContent = k < wizStep ? '✓' : String(k);
    });
    $('wiz-count').textContent = `Step ${wizStep} of ${WIZ_STEPS}`;
    $('wiz-left').textContent = `about ${WIZ_MINUTES_LEFT[wizStep - 1]} min left`;
    // A little head start on the bar: step 1 already shows some progress.
    $('wiz-bar').style.width = Math.round(((wizStep - 0.5) / WIZ_STEPS) * 100) + '%';
  }

  // Forgiving input: trim spaces, quotes and a stray "Client ID:" label.
  function cleanKeyValue(v) {
    return String(v || '').trim().replace(/^(client[ _-]?(id|secret)\s*[:=]\s*)/i, '').replace(/^["'`]+|["'`,]+$/g, '').trim();
  }

  // Reads Google's client_secret_….json (Desktop app: "installed"; a Web app key: "web").
  function parseClientJson(text) {
    let o;
    try { o = JSON.parse(text); } catch { return { error: 'This file is not a Google key file. Download the JSON again from the Clients page.' }; }
    const c = (o && (o.installed || o.web)) || o || {};
    const clientId = cleanKeyValue(c.client_id);
    const clientSecret = cleanKeyValue(c.client_secret);
    if (!clientId || !clientSecret) return { error: 'This file has no Client ID and secret. Use the file from “Download JSON” on the Clients page.' };
    return { clientId, clientSecret, web: !!(o && o.web && !o.installed) };
  }

  function checkClientId(v) {
    if (!v) return null;
    return /^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(v)
      ? { ok: true, text: '✓ Looks right' }
      : { ok: false, text: 'A Client ID ends in .apps.googleusercontent.com. Copy it again from the Clients page.' };
  }

  function checkClientSecret(v) {
    if (!v) return null;
    return /^GOCSPX-\S+$/.test(v)
      ? { ok: true, text: '✓ Looks right' }
      : { ok: false, text: 'Secrets from Google usually start with GOCSPX-. Check that you copied the whole value.' };
  }

  function showFieldMsg(id, res) {
    const m = $(id);
    m.hidden = !res;
    if (!res) return;
    m.textContent = res.text;
    m.classList.toggle('ok', !!res.ok);
    m.classList.toggle('bad', !res.ok);
  }

  function validateSetupFields() {
    showFieldMsg('setup-id-msg', checkClientId(cleanKeyValue($('setup-client-id').value)));
    showFieldMsg('setup-secret-msg', checkClientSecret(cleanKeyValue($('setup-client-secret').value)));
  }

  function showKeyFileMsg(text, ok) {
    const msg = $('setup-file-msg');
    msg.hidden = false;
    msg.classList.toggle('bad', !ok);
    msg.classList.toggle('ok', !!ok);
    msg.textContent = text;
  }

  function fillFromKeyFile(text, name) {
    const r = parseClientJson(text);
    if (r.error) { showKeyFileMsg(r.error, false); return; }
    // A Web app key fails at sign-in (redirect_uri_mismatch), so do not fill the fields with it.
    if (r.web) { showKeyFileMsg('This key is for a Web app. Roost needs a Desktop app key: create a new client with type Desktop app.', false); return; }
    $('setup-client-id').value = r.clientId;
    $('setup-client-secret').value = r.clientSecret;
    validateSetupFields();
    showKeyFileMsg(`✓ Filled in from ${name || 'the key file'}. Click Save and continue.`, true);
    $('setup-save').focus();
  }

  function readKeyFile(file) {
    if (!file) return;
    if (file.size > 64 * 1024) { showKeyFileMsg('This file is too big to be a Google key file. Use the small JSON file from Download JSON.', false); return; }
    const fr = new FileReader();
    fr.onload = () => fillFromKeyFile(String(fr.result || ''), file.name);
    fr.onerror = () => fillFromKeyFile('', file.name);
    fr.readAsText(file);
  }

  function wireSetupWizard() {
    document.querySelectorAll('#screen-setup [data-wiz-next]').forEach((b) => b.addEventListener('click', () => {
      setWizardStep(wizStep + 1);
      const now = document.querySelector('#screen-setup .wiz-step.now .wiz-body .btn, #screen-setup .wiz-step.now input');
      if (now) now.focus();
    }));
    document.querySelectorAll('#screen-setup [data-wiz-go]').forEach((b) => b.addEventListener('click', () => {
      const k = Number(b.getAttribute('data-wiz-go'));
      if (k <= wizStep) setWizardStep(k);
    }));
    $('setup-file').addEventListener('change', (e) => { readKeyFile(e.target.files && e.target.files[0]); e.target.value = ''; });
    const zone = $('setup-drop');
    const card = document.querySelector('#screen-setup .setup-card');
    card.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
    card.addEventListener('dragleave', (e) => { if (!card.contains(e.relatedTarget)) zone.classList.remove('over'); });
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('over');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      setWizardStep(WIZ_STEPS);
      readKeyFile(f);
    });
    for (const id of ['setup-client-id', 'setup-client-secret']) {
      const inp = $(id);
      inp.addEventListener('input', validateSetupFields);
      // Pasting the whole JSON file into a field works too.
      inp.addEventListener('paste', (e) => {
        const text = e.clipboardData && e.clipboardData.getData('text');
        if (text && /^\s*\{[\s\S]*client_id[\s\S]*\}\s*$/.test(text)) { e.preventDefault(); fillFromKeyFile(text, 'the pasted key'); }
      });
    }
  }

  function showSignIn(error) {
    closeComposeNow();
    $('signin-idle').hidden = false;
    $('signin-waiting').hidden = true;
    $('signin-error').hidden = !error;
    $('signin-error').textContent = error || '';
    showScreen('screen-signin');
  }

  async function init() {
    showLoading('Loading…');
    call('getView').then((v) => { if (v && v.ok) applyView(v.view); });
    const r = await call('getStatus');
    if (!r.ok) {
      if (!r.needsSetup && !r.needsSignIn) showLoading(errText(r), true);
      return;
    }
    if (!r.configured) return showSetup(false);
    if (!r.signedIn) return showSignIn();
    state.signedInAt = r.signedInAt || null;
    enterMail(r.email);
    updateReauthBanner();
  }

  // ---------------------------------------------------------------------------
  // Setup + sign-in
  // ---------------------------------------------------------------------------

  async function onSaveSetup(e) {
    e.preventDefault();
    const clientId = cleanKeyValue($('setup-client-id').value);
    const clientSecret = cleanKeyValue($('setup-client-secret').value);
    const err = $('setup-error');
    validateSetupFields();
    if (!clientId || !clientSecret) {
      err.textContent = 'Drop the key file, or paste both the Client ID and the Client secret.';
      err.hidden = false;
      return;
    }
    const idCheck = checkClientId(clientId);
    if (idCheck && !idCheck.ok) {
      err.textContent = idCheck.text;
      err.hidden = false;
      $('setup-client-id').focus();
      return;
    }
    err.hidden = true;
    $('setup-save').disabled = true;
    const r = await call('saveClientConfig', { clientId, clientSecret });
    $('setup-save').disabled = false;
    if (!r.ok) {
      if (currentScreen === 'screen-setup') { err.textContent = errText(r); err.hidden = false; }
      return;
    }
    $('setup-client-secret').value = '';
    try { localStorage.removeItem(WIZ_KEY); } catch { /* ignore */ }
    init();
  }

  async function onSignIn() {
    const seq = ++state.signInSeq;
    $('signin-error').hidden = true;
    $('signin-idle').hidden = true;
    $('signin-waiting').hidden = false;
    const r = await call('signIn');
    if (r.ok) return init(); // even after Cancel: the user did finish signing in
    if (seq !== state.signInSeq) return; // cancelled; ignore the late error
    if (r.needsSetup) return;
    showSignIn(errText(r));
  }

  function onCancelSignIn() {
    state.signInSeq++;
    showSignIn();
  }

  async function onSignOut() {
    const r = await call('signOut');
    if (!r.ok) return toast(errText(r), { error: true });
    resetMailState();
    init();
  }

  function resetMailState() {
    state.email = null;
    state.labels = [];
    state.labelId = 'INBOX';
    state.q = '';
    state.threads = [];
    state.listCache.clear();
    state.nextPageToken = null;
    state.pagesLoaded = 0;
    state.openId = null;
    state.openThread = null;
    state.cursor = -1;
    state.pendingOpen = null;
    state.aiThreads.clear();
    state.listReq++;
    state.threadReq++;
    $('search-input').value = '';
  }

  // ---------------------------------------------------------------------------
  // Mail screen
  // ---------------------------------------------------------------------------

  // ----- Heads-up before Google ends the sign-in (keys in Testing mode last 7 days) -----
  const DAY_MS = 24 * 3600 * 1000;
  const REAUTH_AFTER_MS = 7 * DAY_MS;
  const REAUTH_WARN_MS = 1.5 * DAY_MS; // show the banner in the last day and a half

  function reauthLaterKey() { return 'roost.reauthLater.' + (state.email || ''); }
  // How many times "Later" was clicked for this sign-in. After 2, the banner stays away (a published key never ends).
  function reauthLaterCountKey() { return 'roost.reauthLaterCount.' + (state.email || ''); }
  const REAUTH_LATER_MAX = 2;

  function reauthLaterCount() {
    try {
      const v = JSON.parse(localStorage.getItem(reauthLaterCountKey()) || 'null');
      return v && v.at === (Number(state.signedInAt) || 0) ? Number(v.n) || 0 : 0;
    } catch { return 0; }
  }

  function updateReauthBanner() {
    const banner = $('reauth-banner');
    const at = Number(state.signedInAt) || 0;
    const left = at ? at + REAUTH_AFTER_MS - Date.now() : Infinity;
    let snoozed = false;
    try { snoozed = Number(localStorage.getItem(reauthLaterKey()) || 0) > Date.now(); } catch { /* storage off */ }
    if (reauthLaterCount() >= REAUTH_LATER_MAX) snoozed = true;
    banner.hidden = !(left < REAUTH_WARN_MS) || snoozed || currentScreen !== 'screen-mail';
    if (banner.hidden) return;
    const when = left <= 0 ? 'soon' : left < 12 * 3600 * 1000 ? 'later today' : 'tomorrow';
    $('reauth-text').textContent = `If your Google key is in Testing mode, Google will ask you to sign in to ${state.email || 'this inbox'} again ${when}. Sign in now to skip the break. It takes a few seconds.`;
  }

  async function reauthNow() {
    const btn = $('reauth-now');
    btn.disabled = true;
    toast('Finish signing in in your browser…');
    const r = await call('signIn');
    btn.disabled = false;
    if (!r.ok) return toast(errText(r), { error: true });
    const st = await call('getStatus');
    if (st && st.ok) state.signedInAt = st.signedInAt || Date.now();
    updateReauthBanner();
    toast('Signed in again. Your Gmail stays connected.');
  }

  function reauthLater() {
    try {
      localStorage.setItem(reauthLaterKey(), String(Date.now() + 8 * 3600 * 1000));
      localStorage.setItem(reauthLaterCountKey(), JSON.stringify({ at: Number(state.signedInAt) || 0, n: reauthLaterCount() + 1 }));
    } catch { /* storage off */ }
    $('reauth-banner').hidden = true;
  }

  function enterMail(email) {
    const changedAccount = state.email && email && state.email !== email;
    if (changedAccount) resetMailState();
    state.email = email || null;
    checkAiStatus();
    const acc = $('account-email');
    acc.textContent = email || '';
    acc.title = email || '';
    const wasMail = currentScreen === 'screen-mail';
    showScreen('screen-mail');
    renderLabels();
    if (!wasMail || changedAccount || !state.pagesLoaded) {
      if (!state.openId) renderReaderEmpty();
      loadList();
    }
    refreshLabels();
    if (state.pendingOpen) {
      const id = state.pendingOpen;
      state.pendingOpen = null;
      openThreadFromNotification(id);
    }
  }

  function openThreadFromNotification(id) {
    if (state.q || state.labelId !== 'INBOX') selectLabel('INBOX');
    openThread(id);
  }

  // ---- Labels ----------------------------------------------------------------

  async function refreshLabels() {
    const r = await call('listLabels');
    if (!r.ok) return;
    state.labels = Array.isArray(r.labels) ? r.labels : [];
    renderLabels();
  }

  function labelById(id) { return state.labels.find((l) => l && l.id === id); }

  function userLabels() {
    return state.labels
      .filter((l) => l && l.id && l.type !== 'system' && !HIDDEN_LABELS.has(l.id) && !/^CATEGORY_/.test(l.id))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }));
  }

  function labelName(id) {
    const sys = SYSTEM_LABELS.find((l) => l.id === id);
    if (sys) return sys.name;
    const l = labelById(id);
    return (l && l.name) || id;
  }

  function renderLabels() {
    const list = $('label-list');
    list.textContent = '';
    const current = state.q ? null : state.labelId;
    for (const sys of SYSTEM_LABELS) {
      const data = labelById(sys.id);
      const count = sys.showCount && data ? Number(data.threadsUnread) || 0 : 0;
      list.appendChild(labelItem(sys.id, sys.name, sys.icon, count, current === sys.id));
    }
    const users = userLabels();
    if (users.length) {
      list.appendChild(el('div', 'label-sep'));
      list.appendChild(el('div', 'label-heading', 'Labels'));
      for (const l of users) {
        list.appendChild(labelItem(l.id, l.name || l.id, 'tag', Number(l.threadsUnread) || 0, current === l.id));
      }
    }
  }

  function labelItem(id, name, iconName, count, selected) {
    const b = el('button', 'label-item' + (selected ? ' selected' : ''));
    b.type = 'button';
    if (selected) b.setAttribute('aria-current', 'page');
    b.appendChild(icon(iconName));
    b.appendChild(el('span', 'label-name', name));
    if (count > 0) b.appendChild(el('span', 'label-count', count > 9999 ? '9999+' : count));
    b.title = name;
    b.addEventListener('click', () => selectLabel(id));
    return b;
  }

  function selectLabel(id) {
    closeDrawer();
    state.labelId = id;
    state.q = '';
    $('search-input').value = '';
    renderLabels();
    loadList();
    if (onePane()) showListPane();
  }

  // ---- Drawer / narrow layout -----------------------------------------------

  function isNarrow() { return window.matchMedia('(max-width: 760px)').matches; }

  // ---- Email view settings (Settings › Email view) ---------------------------
  // pane: where an open email shows (right / below / off = full screen). One pane at a time when "off".
  const LIST_WIDTHS = { narrow: '300px', normal: '380px', wide: '500px' };
  state.view = { pane: 'right', listWidth: 'normal', density: 'comfortable', preview: true, labels: true };

  function applyView(v) {
    state.view = { ...state.view, ...(v || {}) };
    const s = $('screen-mail');
    for (const p of ['right', 'below', 'off']) s.classList.toggle('pane-' + p, state.view.pane === p);
    s.classList.toggle('density-compact', state.view.density === 'compact');
    s.classList.toggle('no-preview', !state.view.preview);
    s.classList.toggle('labels-hidden', !state.view.labels);
    s.style.setProperty('--list-w', LIST_WIDTHS[state.view.listWidth] || LIST_WIDTHS.normal);
    if (state.view.pane === 'off' || onePane()) s.classList.remove('list-collapsed');
  }

  // One pane at a time: a narrow window, or "full screen" emails.
  function onePane() { return isNarrow() || state.view.pane === 'off'; }

  function toggleListCollapsed() {
    if (!state.openId || onePane()) return;
    $('screen-mail').classList.toggle('list-collapsed');
    rerenderToolbar();
  }

  function openDrawer() {
    $('screen-mail').classList.add('drawer-open');
    $('drawer-backdrop').hidden = false;
  }

  function closeDrawer() {
    $('screen-mail').classList.remove('drawer-open');
    $('drawer-backdrop').hidden = true;
  }

  function showListPane() { $('screen-mail').classList.remove('reading'); }
  function showReaderPane() { $('screen-mail').classList.add('reading'); }

  // ---- Thread list ------------------------------------------------------------

  const CATEGORIES = [
    { id: 'primary', name: 'Primary', color: '#7c6cff' },
    { id: 'promotions', name: 'Promotions', color: '#3fb26b' },
    { id: 'social', name: 'Social', color: '#3a86ff' },
    { id: 'updates', name: 'Updates', color: '#f08a24' },
    { id: 'forums', name: 'Forums', color: '#c05bd6' },
  ];
  const inTabs = () => !state.q && state.labelId === 'INBOX';

  function renderTabs() {
    const nav = $('cat-tabs');
    nav.hidden = !inTabs();
    if (nav.hidden) return;
    nav.textContent = '';
    for (const c of CATEGORIES) {
      const b = el('button', 'cat-tab' + (c.id === state.category ? ' on' : ''));
      b.type = 'button';
      b.dataset.cat = c.id;
      b.setAttribute('aria-pressed', String(c.id === state.category));
      const dot = el('span', 'cat-dot');
      dot.style.color = c.color;
      b.append(dot, document.createTextNode(c.name));
      b.addEventListener('click', () => selectCategory(c.id));
      nav.appendChild(b);
    }
    const on = nav.querySelector('.cat-tab.on');
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    updateTabOverflow();
  }

  // Tabs that do not fit: fade the cut edge and show a › button, so the row does not look broken.
  function updateTabOverflow() {
    const nav = $('cat-tabs');
    const wrap = $('cat-wrap');
    const more = !nav.hidden && nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2;
    wrap.classList.toggle('more-right', more);
    wrap.classList.toggle('more-left', !nav.hidden && nav.scrollLeft > 2);
    $('cat-more').hidden = !more;
  }

  function selectCategory(id) {
    if (!CATEGORIES.some((c) => c.id === id)) return;
    state.category = id;
    try { localStorage.setItem('roost.category', id); } catch { /* private storage off */ }
    loadList();
  }

  function listArgs(pageToken) {
    const args = {};
    if (state.q) args.q = state.q;
    else if (state.labelId && state.labelId !== 'ALL') args.labelId = state.labelId;
    if (inTabs()) args.category = state.category;
    if (pageToken) args.pageToken = pageToken;
    return args;
  }

  function renderListHeader() {
    renderTabs();
    $('list-title').textContent = state.q ? 'Search results' : labelName(state.labelId);
    $('list-sub').textContent = state.q ? '“' + state.q + '”' : '';
  }

  const listKey = (args = listArgs()) => JSON.stringify(args);

  // Remember what a list shows, so going back to it (or to a tab) shows it at once.
  function saveListCache() {
    if (state.listLoading || state.listError) return;
    state.listCache.set(listKey(), {
      threads: state.threads.slice(), nextPageToken: state.nextPageToken, pagesLoaded: state.pagesLoaded, at: Date.now(),
    });
  }

  async function loadList() {
    const req = ++state.listReq;
    const cached = state.listCache.get(listKey());
    state.listError = null;
    state.cursor = -1;
    state.checked.clear();
    if (cached) {
      // Show the last known list now, then get the fresh one quietly.
      state.listLoading = false;
      state.threads = cached.threads.slice();
      state.nextPageToken = cached.nextPageToken;
      state.pagesLoaded = cached.pagesLoaded;
      state.cursor = indexOfThread(state.openId);
      renderListHeader();
      renderList();
      $('thread-list').scrollTop = 0;
      await refreshListQuietly();
      prefetchTabs();
      return;
    }
    state.listLoading = true;
    state.threads = [];
    state.nextPageToken = null;
    state.pagesLoaded = 0;
    renderListHeader();
    renderList();
    const r = await call('listThreads', listArgs());
    if (req !== state.listReq) return;
    state.listLoading = false;
    if (!r.ok) {
      state.listError = errText(r);
      renderList();
      reloadIfAsked();
      return;
    }
    state.threads = Array.isArray(r.threads) ? r.threads.filter(Boolean) : [];
    state.nextPageToken = r.nextPageToken || null;
    state.pagesLoaded = 1;
    state.cursor = indexOfThread(state.openId);
    renderList();
    $('thread-list').scrollTop = 0;
    reloadIfAsked();
    prefetchTabs();
  }

  // In the inbox: load the other tabs in the background, one at a time, so a tab click shows mail at once.
  async function prefetchTabs() {
    if (!inTabs() || state.prefetching) return;
    state.prefetching = true;
    try {
      for (const c of CATEGORIES) {
        if (!inTabs()) break;
        const args = { labelId: 'INBOX', category: c.id };
        const key = listKey(args);
        const have = state.listCache.get(key);
        if (have && Date.now() - have.at < 60000) continue;
        const r = await call('listThreads', args);
        if (!r.ok) break; // busy or signed out: stop, the click will load it
        if (key === listKey() && !state.listLoading) continue; // the user is on it: its own load keeps it
        state.listCache.set(key, {
          threads: Array.isArray(r.threads) ? r.threads.filter(Boolean) : [], nextPageToken: r.nextPageToken || null, pagesLoaded: 1, at: Date.now(),
        });
      }
    } finally {
      state.prefetching = false;
    }
  }

  // An Undo during a list load: the load may miss the change, so refresh once it is done.
  function refreshAfterUndo() {
    if (state.listLoading) state.reloadAfterLoad = true;
    else refreshListQuietly();
  }

  function reloadIfAsked() {
    if (!state.reloadAfterLoad) return;
    state.reloadAfterLoad = false;
    refreshListQuietly();
  }

  async function loadMore(btn) {
    if (!state.nextPageToken) return;
    const req = state.listReq;
    btn.disabled = true;
    btn.textContent = 'Loading…';
    const r = await call('listThreads', listArgs(state.nextPageToken));
    if (req !== state.listReq) return;
    if (!r.ok) {
      btn.disabled = false;
      btn.textContent = 'Load more';
      return toast(errText(r), { error: true });
    }
    const have = new Set(state.threads.map((t) => t.id));
    for (const t of r.threads || []) if (t && !have.has(t.id)) state.threads.push(t);
    state.nextPageToken = r.nextPageToken || null;
    state.pagesLoaded++;
    renderList();
  }

  // Quiet refresh (after "changed" events, sends, undo): keeps scroll, selection and extra pages.
  async function refreshListQuietly() {
    if (currentScreen !== 'screen-mail' || state.listLoading) return;
    const req = ++state.listReq;
    const r = await call('listThreads', listArgs());
    if (req !== state.listReq || !r.ok) return;
    const fresh = Array.isArray(r.threads) ? r.threads.filter(Boolean) : [];
    const freshIds = new Set(fresh.map((t) => t.id));
    let merged = fresh;
    if (state.pagesLoaded > 1) {
      // Keep threads loaded from later pages that are not in the new first page.
      const firstPageLen = Math.max(fresh.length, 1);
      const older = state.threads.slice(firstPageLen).filter((t) => !freshIds.has(t.id));
      merged = fresh.concat(older);
    } else {
      state.nextPageToken = r.nextPageToken || null;
      state.pagesLoaded = 1;
    }
    const prevOpen = state.openId ? state.threads.find((t) => t.id === state.openId) : null;
    const nowOpen = state.openId ? merged.find((t) => t.id === state.openId) : null;
    const list = $('thread-list');
    const scroll = list.scrollTop;
    state.threads = merged;
    state.cursor = state.openId ? indexOfThread(state.openId) : Math.min(state.cursor, merged.length - 1);
    renderList();
    list.scrollTop = scroll;
    // A new reply arrived in the open thread: reload it quietly.
    if (prevOpen && nowOpen && Number(nowOpen.messageCount) !== Number(prevOpen.messageCount)) {
      openThread(state.openId, { quiet: true });
    }
  }

  function indexOfThread(id) {
    if (!id) return -1;
    return state.threads.findIndex((t) => t.id === id);
  }

  function renderList() {
    const list = $('thread-list');
    list.textContent = '';
    const ids = new Set(state.threads.map((t) => t.id));
    for (const id of [...state.checked]) if (!ids.has(id)) state.checked.delete(id);
    renderBulkBar();
    if (state.listLoading) {
      list.setAttribute('aria-busy', 'true');
      for (let i = 0; i < 8; i++) {
        const s = el('div', 'skeleton');
        s.append(el('i'), el('i'), el('i'));
        list.appendChild(s);
      }
      return;
    }
    list.removeAttribute('aria-busy');
    if (state.listError) {
      const box = el('div', 'list-state');
      box.appendChild(el('p', null, state.listError));
      box.appendChild(textButton(null, 'Try again', () => loadList()));
      list.appendChild(box);
      return;
    }
    saveListCache();
    if (!state.threads.length) {
      const tabName = inTabs() && (CATEGORIES.find((c) => c.id === state.category) || {}).name;
      if (inTabs() || (state.labelId === 'INBOX' && !state.q)) { list.appendChild(inboxDoneEl(tabName || 'Inbox')); return; }
      const msg = state.q ? 'No messages match your search.' : 'No conversations in ' + (tabName || labelName(state.labelId)) + '.';
      list.appendChild(el('div', 'list-state', msg));
      return;
    }
    state.threads.forEach((t, i) => list.appendChild(threadRow(t, i)));
    if (state.nextPageToken) {
      const more = textButton(null, 'Load more', () => loadMore(more), 'load-more');
      list.appendChild(more);
    }
  }

  function threadRow(t, index) {
    const row = el('div', 'row');
    row.setAttribute('role', 'listitem');
    row.dataset.id = t.id;
    if (t.unread) row.classList.add('unread');
    if (t.id === state.openId) row.classList.add('selected');
    if (index === state.cursor) row.classList.add('cursor');

    const open = el('button', 'row-open');
    open.type = 'button';
    const line1 = el('span', 'row-line');
    line1.appendChild(el('span', 'row-from', fromOf(t.from)));
    const canUnsub = t.canUnsubscribe && !isUnsubscribed(t.fromEmail);
    if (canUnsub) row.classList.add('has-unsub');
    if (Number(t.messageCount) > 1) line1.appendChild(el('span', 'row-count', t.messageCount));
    if (t.hasAttachments) {
      const clip = el('span', 'row-clip');
      clip.title = 'Has attachments';
      clip.appendChild(icon('clip'));
      line1.appendChild(clip);
    }
    line1.appendChild(el('span', 'row-date', shortDate(t.date)));
    open.appendChild(line1);
    open.appendChild(el('span', 'row-subject', subjectOf(t.subject)));
    if (t.snippet) open.appendChild(el('span', 'row-snippet', t.snippet));
    else open.appendChild(el('span', 'row-snippet', '\u00a0'));
    open.setAttribute('aria-label', (t.unread ? 'Unread. ' : '') + fromOf(t.from) + '. ' + subjectOf(t.subject) + '. ' + shortDate(t.date));
    open.addEventListener('click', () => { state.cursor = index; openThread(t.id); });
    row.appendChild(open);

    const check = el('input', 'row-check');
    check.type = 'checkbox';
    check.checked = state.checked.has(t.id);
    check.title = 'Select';
    check.setAttribute('aria-label', 'Select ' + subjectOf(t.subject));
    check.addEventListener('click', (e) => e.stopPropagation());
    check.addEventListener('change', () => toggleChecked(t.id, check.checked));
    if (check.checked) row.classList.add('checked');
    row.appendChild(check);

    // Quick actions on hover: no need to open the email first.
    const actions = el('div', 'row-actions');
    if ((t.labelIds || []).includes('INBOX')) {
      actions.appendChild(iconButton('archive', 'Archive', (e) => { e.stopPropagation(); archiveIds([t.id]); }));
    }
    if (state.labelId !== 'TRASH' || state.q) {
      actions.appendChild(iconButton('trash', 'Delete', (e) => { e.stopPropagation(); trashIds([t.id]); }, { cls: 'danger' }));
    }
    row.appendChild(actions);
    // Unsubscribe sits next to the sender's name, far from Delete, so a fast delete never hits it.
    if (canUnsub) {
      const unsub = el('button', 'row-unsub unsub-btn', 'Unsubscribe');
      unsub.type = 'button';
      unsub.title = 'Unsubscribe from ' + fromOf(t.from);
      unsub.setAttribute('aria-label', unsub.title);
      unsub.addEventListener('click', (e) => { e.stopPropagation(); unsubscribeThread(t.id, e.currentTarget); });
      row.appendChild(unsub);
    }

    const star = iconButton('star', t.starred ? 'Unstar' : 'Star', (e) => {
      e.stopPropagation();
      toggleStar(t.id);
    }, { cls: 'row-star' + (t.starred ? ' active' : ''), filled: t.starred });
    row.appendChild(star);
    return row;
  }

  function updateRow(id) {
    const i = indexOfThread(id);
    const old = $('thread-list').querySelector('.row[data-id="' + cssEscape(id) + '"]');
    if (i < 0 || !old) return;
    old.replaceWith(threadRow(state.threads[i], i));
  }

  function cssEscape(s) {
    return window.CSS && CSS.escape ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, '\\$&');
  }

  function markSelectedRows() {
    $('thread-list').querySelectorAll('.row').forEach((r) => {
      r.classList.toggle('selected', r.dataset.id === state.openId);
    });
  }

  function moveCursor(delta) {
    if (!state.threads.length) return;
    const base = state.openId ? indexOfThread(state.openId) : state.cursor;
    let next = base < 0 ? (delta > 0 ? 0 : state.threads.length - 1) : base + delta;
    next = Math.max(0, Math.min(state.threads.length - 1, next));
    state.cursor = next;
    const t = state.threads[next];
    // Conversation open: j/k open the neighbour directly (like Gmail). Otherwise move the cursor.
    if (state.openId && !isNarrowList()) {
      openThread(t.id);
    } else {
      $('thread-list').querySelectorAll('.row').forEach((r, i) => r.classList.toggle('cursor', i === next));
    }
    const row = $('thread-list').querySelectorAll('.row')[next];
    if (row) row.scrollIntoView({ block: 'nearest' });
  }

  function isNarrowList() { return onePane() && !$('screen-mail').classList.contains('reading'); }

  function openCursor() {
    const t = state.threads[state.cursor];
    if (t) openThread(t.id);
  }

  // ---- Search -------------------------------------------------------------------

  function onSearch(e) {
    e.preventDefault();
    const q = $('search-input').value.trim();
    if (!q && !state.q) return;
    state.q = q;
    renderLabels();
    loadList();
    if (onePane()) showListPane();
  }

  function clearSearch() {
    const input = $('search-input');
    const had = !!state.q;
    input.value = '';
    state.q = '';
    input.blur();
    if (had) { renderLabels(); loadList(); }
  }

  // ---------------------------------------------------------------------------
  // Reader
  // ---------------------------------------------------------------------------

  // ----- "Inbox done": mark the end of the task, then show what comes next -----
  // One count per account, so two inboxes do not share it.
  function doneKey() { return 'roost.clearedToday.' + (state.email || ''); }
  const DONE_LINES = [
    'Nothing waiting for you here.',
    'Enjoy the quiet.',
    'Time for something else.',
    'Nice and calm.',
  ];

  function todayKey() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }

  function clearedToday() {
    try {
      const v = JSON.parse(localStorage.getItem(doneKey()) || 'null');
      return v && v.day === todayKey() ? Number(v.n) || 0 : 0;
    } catch { return 0; }
  }

  // Counts conversations taken out of the inbox (archive or delete) today, for the "All done" line.
  // Returns true when it counted, so an Undo knows to take the count back.
  function noteCleared(n) {
    if (!(n > 0) || state.labelId !== 'INBOX') return false;
    try { localStorage.setItem(doneKey(), JSON.stringify({ day: todayKey(), n: clearedToday() + n })); } catch { /* storage off */ }
    return true;
  }

  // Undo of an archive or delete: take those conversations off today's count (never below 0).
  function unnoteCleared(n) {
    if (!(n > 0)) return;
    try { localStorage.setItem(doneKey(), JSON.stringify({ day: todayKey(), n: Math.max(0, clearedToday() - n) })); } catch { /* storage off */ }
  }

  function fmtTime(ms) {
    const d = new Date(ms);
    const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return t;
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    return (d.toDateString() === tomorrow.toDateString() ? 'Tomorrow ' : d.toLocaleDateString([], { weekday: 'short' }) + ' ') + t;
  }

  function inboxDoneEl(where) {
    const box = el('div', 'inbox-done');
    box.setAttribute('role', 'status');
    box.appendChild(el('div', 'done-mark', '🪺'));
    box.appendChild(el('h2', 'done-title', `All done in ${where}`));
    const n = clearedToday();
    const line = n ? `You cleared ${n === 1 ? '1 conversation' : n + ' conversations'} today.` : DONE_LINES[new Date().getDate() % DONE_LINES.length];
    box.appendChild(el('p', 'done-sub', line));
    const agenda = el('div', 'done-agenda');
    agenda.hidden = true;
    box.appendChild(agenda);
    const actions = el('div', 'done-actions');
    if (inTabs() && state.category === 'primary') {
      actions.appendChild(textButton(null, 'Look at Promotions', () => selectCategory('promotions')));
    }
    box.appendChild(actions);
    call('upcomingEvents').then((r) => {
      if (!r || !r.ok || !box.isConnected) return;
      const evs = Array.isArray(r.events) ? r.events : [];
      if (evs.length) {
        agenda.appendChild(el('div', 'done-agenda-title', 'Coming up'));
        for (const ev of evs) {
          const row = el('div', 'done-event');
          row.appendChild(el('span', 'done-time', fmtTime(ev.startMs)));
          row.appendChild(el('span', 'done-what', ev.summary));
          agenda.appendChild(row);
        }
        agenda.hidden = false;
      }
      if (r.hasCalendar) actions.appendChild(textButton(null, 'Open Calendar', () => call('openCalendar')));
    });
    return box;
  }

  function renderReaderEmpty(text) {
    const r = $('reader');
    r.textContent = '';
    const box = el('div', 'reader-empty');
    box.appendChild(icon('mail'));
    box.appendChild(el('div', null, text || 'No conversation selected'));
    r.appendChild(box);
  }

  function renderReaderLoading(t) {
    const r = $('reader');
    r.textContent = '';
    r.appendChild(buildToolbar(t || { id: state.openId, labelIds: [] }, true));
    const head = el('div', 'thread-head');
    head.appendChild(el('h1', 'thread-subject', t ? subjectOf(t.subject) : ''));
    r.appendChild(head);
    const box = el('div', 'list-state');
    box.appendChild(el('div', 'spinner'));
    r.appendChild(box);
  }

  function closeReader() {
    state.threadReq++;
    state.openId = null;
    state.openThread = null;
    renderReaderEmpty();
    markSelectedRows();
    $('screen-mail').classList.remove('list-collapsed');
    showListPane();
  }

  async function openThread(id, opts = {}) {
    if (!id) return;
    const req = ++state.threadReq;
    const row = state.threads.find((t) => t.id === id);
    state.openId = id;
    if (!opts.quiet) {
      state.openThread = null;
      const idx = indexOfThread(id);
      if (idx >= 0) state.cursor = idx;
      markSelectedRows();
      renderReaderLoading(row);
      showReaderPane();
      $('reader').scrollTop = 0;
    }
    const r = await call('getThread', { id });
    if (req !== state.threadReq) return; // user moved on
    if (!r.ok || !r.thread) {
      if (opts.quiet) return;
      const reader = $('reader');
      reader.textContent = '';
      reader.appendChild(buildToolbar({ id, labelIds: [] }, true));
      const box = el('div', 'list-state');
      box.appendChild(el('p', null, errText(r)));
      box.appendChild(textButton(null, 'Try again', () => openThread(id)));
      reader.appendChild(box);
      return;
    }
    const thread = r.thread;
    thread.messages = Array.isArray(thread.messages) ? thread.messages.filter(Boolean) : [];
    thread.labelIds = Array.isArray(thread.labelIds) ? thread.labelIds : [];
    const scroll = opts.quiet ? $('reader').scrollTop : 0;
    state.openThread = thread;
    renderThread(thread);
    if (opts.quiet) $('reader').scrollTop = scroll;
    else scrollToLatest();

    const isUnread = (row && row.unread) || thread.labelIds.includes('UNREAD') || thread.messages.some((m) => m.unread);
    if (isUnread) markRead(id);
  }

  function scrollToLatest() {
    const reader = $('reader');
    const cards = reader.querySelectorAll('.msg');
    if (cards.length > 1) {
      const last = cards[cards.length - 1];
      reader.scrollTop = Math.max(0, last.offsetTop - 120);
    } else reader.scrollTop = 0;
  }

  async function markRead(id) {
    setRowFlag(id, 'unread', false);
    const r = await call('modifyThread', { id, add: [], remove: ['UNREAD'] });
    if (!r.ok) {
      setRowFlag(id, 'unread', true);
      return;
    }
    if (state.openThread && state.openThread.id === id) {
      state.openThread.labelIds = state.openThread.labelIds.filter((l) => l !== 'UNREAD');
    }
    refreshLabels();
  }

  function setRowFlag(id, key, value) {
    const t = state.threads.find((x) => x.id === id);
    if (!t) return;
    t[key] = value;
    updateRow(id);
  }

  function threadIsStarred(thread) {
    const row = state.threads.find((t) => t.id === thread.id);
    if (row) return !!row.starred;
    return (thread.labelIds || []).includes('STARRED');
  }

  function threadInInbox(thread) {
    const row = state.threads.find((t) => t.id === thread.id);
    const ids = (thread.labelIds && thread.labelIds.length) ? thread.labelIds : (row && row.labelIds) || [];
    return ids.includes('INBOX');
  }

  function buildToolbar(thread, disabled) {
    const bar = el('div', 'reader-toolbar');
    bar.appendChild(iconButton('back', 'Back to list (u)', () => closeReader(), { cls: 'back-btn' }));
    const add = (b) => { if (disabled) b.disabled = true; bar.appendChild(b); return b; };
    const inInbox = threadInInbox(thread);
    // Main actions carry a word, not only an icon. Reply, Reply all and Forward live under the conversation.
    if (inInbox || disabled) add(labeledButton('archive', 'Archive', 'Archive (e)', () => archiveOpen()));
    else add(labeledButton('inbox', 'Move to Inbox', 'Move to Inbox', () => moveOpenToInbox()));
    add(labeledButton('trash', 'Delete', 'Delete (#)', () => trashOpen()));
    add(labeledButton('unread', 'Unread', 'Mark as unread (⇧U)', () => markOpenUnread()));
    const starred = !disabled && threadIsStarred(thread);
    add(iconButton('star', starred ? 'Unstar (s)' : 'Star (s)', () => toggleStar(thread.id), { cls: starred ? 'active' : '', filled: starred }));
    if (!disabled && thread.unsubscribe) {
      const sender = threadSender(thread);
      if (isUnsubscribed(sender.email)) {
        const b = labeledButton('unsubscribe', 'Unsubscribed', 'You unsubscribed from ' + fromOf(sender.name), () => {}, 'unsub-btn done');
        b.disabled = true;
        bar.appendChild(b);
      } else {
        bar.appendChild(labeledButton('unsubscribe', 'Unsubscribe', 'Unsubscribe from ' + fromOf(sender.name) + ' (⇧X)', (e) => unsubscribeThread(thread.id, e.currentTarget), 'unsub-btn'));
      }
    }
    bar.appendChild(el('span', 'spacer'));
    add(labeledButton('sparkle', 'Summary', 'Summarize this conversation (AI)', () => summarizeOpen(), 'ai-summarize-btn'));
    if (!onePane()) {
      const collapsed = $('screen-mail').classList.contains('list-collapsed');
      add(iconButton(collapsed ? 'collapse' : 'expand', collapsed ? 'Show the list (\\)' : 'Full view: hide the list (\\)', () => toggleListCollapsed(), { cls: 'view-btn' }));
    }
    return bar;
  }

  function rerenderToolbar() {
    const t = state.openThread;
    const old = $('reader').querySelector('.reader-toolbar');
    if (t && old) old.replaceWith(buildToolbar(t, false));
  }

  function renderThread(thread) {
    const reader = $('reader');
    reader.textContent = '';
    reader.appendChild(buildToolbar(thread, false));

    const head = el('div', 'thread-head');
    const subject = subjectOf(thread.subject || (thread.messages[0] && thread.messages[0].subject));
    head.appendChild(el('h1', 'thread-subject', subject));
    const visibleLabels = (thread.labelIds || [])
      .filter((l) => !HIDDEN_LABELS.has(l) && !/^CATEGORY_/.test(l) && l !== 'STARRED')
      .map(labelName);
    const n = thread.messages.length;
    head.appendChild(el('div', 'thread-meta', [n + (n === 1 ? ' message' : ' messages')].concat(visibleLabels).join(' · ')));
    reader.appendChild(head);
    renderSummaryCard(thread);

    const list = el('div', 'messages');
    if (!n) list.appendChild(el('div', 'msg-empty', 'This conversation has no messages.'));
    thread.messages.forEach((m, i) => {
      const expanded = i === n - 1 || !!m.unread;
      list.appendChild(messageCard(m, expanded));
    });
    reader.appendChild(list);

    if (n) {
      const chips = el('div', 'smart-replies');
      chips.setAttribute('role', 'group');
      chips.setAttribute('aria-label', 'Suggested replies');
      chips.hidden = true;
      reader.appendChild(chips);
      loadSmartReplies(thread);
      const bar = el('div', 'reply-bar');
      bar.appendChild(textButton('reply', 'Reply', () => startReply('reply'), 'btn-primary'));
      bar.appendChild(textButton('replyAll', 'Reply all', () => startReply('replyAll')));
      bar.appendChild(textButton('forward', 'Forward', () => startReply('forward')));
      reader.appendChild(bar);
    }
  }

  function messageCard(m, expanded) {
    const card = el('article', 'msg');
    const headBtn = el('button', 'msg-head');
    headBtn.type = 'button';
    headBtn.setAttribute('aria-expanded', String(expanded));

    const name = fromOf(m.from);
    const av = el('span', 'avatar', (name.replace(/[^\p{L}\p{N}]/gu, '')[0] || '?').toUpperCase());
    av.style.background = avatarColor(m.fromEmail || name);
    av.setAttribute('aria-hidden', 'true');
    headBtn.appendChild(av);

    const who = el('span', 'msg-who');
    const fromLine = el('span', 'msg-from');
    fromLine.appendChild(el('strong', null, name));
    if (m.fromEmail && m.fromEmail.toLowerCase() !== name.toLowerCase()) {
      fromLine.appendChild(el('span', 'email', '<' + m.fromEmail + '>'));
    }
    who.appendChild(fromLine);
    const toLine = el('span', 'msg-to');
    const snip = el('span', 'msg-snippet');
    who.appendChild(toLine);
    who.appendChild(snip);
    headBtn.appendChild(who);
    headBtn.appendChild(el('span', 'msg-date', expanded ? longDate(m.date) : shortDate(m.date)));
    headBtn.lastChild.title = longDate(m.date);
    card.appendChild(headBtn);

    const body = el('div', 'msg-body');
    card.appendChild(body);

    const parts = [];
    if (m.to) parts.push('to ' + m.to);
    if (m.cc) parts.push('cc ' + m.cc);
    toLine.textContent = parts.join('  ·  ');
    toLine.title = toLine.textContent;

    let built = false;
    const setExpanded = (on) => {
      card.classList.toggle('collapsed', !on);
      headBtn.setAttribute('aria-expanded', String(on));
      toLine.hidden = !on || !parts.length;
      snip.hidden = on;
      body.hidden = !on;
      headBtn.lastChild.textContent = on ? longDate(m.date) : shortDate(m.date);
      if (!on && !snip.textContent) snip.textContent = messageText(m).replace(/\s+/g, ' ').slice(0, 200) || '\u00a0';
      if (on && !built) { built = true; buildMessageBody(m, body); }
    };
    headBtn.addEventListener('click', () => setExpanded(card.classList.contains('collapsed')));
    setExpanded(expanded);
    return card;
  }

  function buildMessageBody(m, body) {
    body.textContent = '';
    if (m.html != null && String(m.html).trim()) {
      renderHtmlBody(m, body, true); // images show by default (scripts stay blocked)
    } else if (m.text != null && String(m.text).trim()) {
      body.appendChild(renderTextBody(String(m.text)));
    } else {
      body.appendChild(el('div', 'msg-empty', '(This message has no text.)'));
    }
    const atts = Array.isArray(m.attachments) ? m.attachments.filter(Boolean) : [];
    if (atts.length) {
      const chips = el('div', 'chips');
      for (const a of atts) chips.appendChild(attachmentChip(m, a));
      body.appendChild(chips);
    }
  }

  function renderTextBody(text) {
    const div = el('div', 'msg-text');
    let last = 0;
    URL_RE.lastIndex = 0;
    let match;
    while ((match = URL_RE.exec(text))) {
      if (match.index > last) div.appendChild(document.createTextNode(text.slice(last, match.index)));
      const url = match[0];
      const a = el('a', null, url);
      a.href = url;
      a.addEventListener('click', (e) => { e.preventDefault(); openExternal(url); });
      div.appendChild(a);
      last = match.index + url.length;
    }
    if (last < text.length) div.appendChild(document.createTextNode(text.slice(last)));
    return div;
  }

  function buildSrcdoc(html, allowImages) {
    const img = allowImages ? 'data: cid: https: http:' : 'data: cid:';
    return '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src ' + img + '; font-src data:">' +
      '<base target="_blank">' +
      '<style>html,body{margin:0;background:#fff;color:#1d1d22;}' +
      'body{padding:16px;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;word-wrap:break-word;overflow-wrap:break-word;}' +
      'html,body{height:auto !important;min-height:0 !important;}html{overflow-y:hidden !important;}' +
      'img{max-width:100%;height:auto;}table{max-width:100%;}pre{white-space:pre-wrap;}' +
      'blockquote{margin:0 0 0 .8ex;border-left:2px solid #ccc;padding-left:1ex;color:#555;}</style>' +
      html;
  }

  function renderHtmlBody(m, body, allowImages) {
    const html = String(m.html);
    const hasRemote = REMOTE_IMG_RE.test(html);
    const holder = el('div');
    if (hasRemote && !allowImages) {
      const bar = el('div', 'images-bar');
      bar.appendChild(el('span', null, 'Images are hidden to protect your privacy.'));
      const btn = el('button', 'link-btn small', 'Show images');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        holder.replaceWith(renderHtmlBody(m, null, true));
      });
      bar.appendChild(btn);
      holder.appendChild(bar);
    }
    const wrap = el('div', 'msg-frame-wrap');
    const frame = document.createElement('iframe');
    frame.className = 'msg-frame';
    frame.setAttribute('sandbox', 'allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    frame.setAttribute('title', 'Message from ' + fromOf(m.from));
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.addEventListener('load', () => onFrameLoad(frame));
    frame.srcdoc = buildSrcdoc(html, allowImages);
    wrap.appendChild(frame);
    holder.appendChild(wrap);
    if (body) body.appendChild(holder);
    return holder;
  }

  function measureFrame(frame) {
    // Guard against pages that keep growing with their viewport.
    frame._measures = (frame._measures || 0) + 1;
    if (frame._measures > 40) return;
    try {
      const doc = frame.contentDocument;
      if (!doc || !doc.documentElement) return;
      const h = Math.max(doc.documentElement.scrollHeight, doc.body ? doc.body.scrollHeight : 0);
      if (h && Math.abs(h - frame.offsetHeight) > 1) frame.style.height = h + 'px';
    } catch (_) { /* ignore */ }
  }

  function onFrameLoad(frame) {
    let doc;
    try { doc = frame.contentDocument; } catch (_) { return; }
    if (!doc) return;
    measureFrame(frame);
    // Re-measure as images and fonts arrive.
    doc.querySelectorAll('img').forEach((img) => {
      if (!img.complete) {
        img.addEventListener('load', () => measureFrame(frame));
        img.addEventListener('error', () => measureFrame(frame));
      }
    });
    [100, 400, 1200].forEach((ms) => setTimeout(() => measureFrame(frame), ms));
    try {
      if (window.ResizeObserver && doc.body) new ResizeObserver(() => measureFrame(frame)).observe(doc.body);
    } catch (_) { /* ignore */ }
    // Links: open in the user's browser.
    const onLink = (e) => {
      if (e.type === 'auxclick' && e.button !== 1) return;
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      const href = a.getAttribute('href') || '';
      if (href.startsWith('#')) return;
      e.preventDefault();
      openExternal(a.href);
    };
    doc.addEventListener('click', onLink);
    doc.addEventListener('auxclick', onLink);
    // Shortcuts keep working while the email has focus.
    doc.addEventListener('keydown', onKeyDown);
  }

  window.addEventListener('resize', () => {
    document.querySelectorAll('.msg-frame').forEach((f) => {
      f._measures = 0;
      f.style.height = '60px';
      measureFrame(f);
    });
  });

  function attachmentChip(m, a) {
    const chip = el('button', 'chip');
    chip.type = 'button';
    const name = a.filename || 'attachment';
    chip.title = 'Download ' + name;
    chip.appendChild(icon('download'));
    chip.appendChild(el('span', 'chip-name', name));
    if (a.size) chip.appendChild(el('span', 'chip-size', formatSize(a.size)));
    chip.addEventListener('click', async () => {
      chip.disabled = true;
      const r = await call('downloadAttachment', { messageId: m.id, attachmentId: a.id, filename: name });
      chip.disabled = false;
      if (r.ok) toast('Saved ' + name);
      else if (r.error !== 'cancelled') toast(errText(r), { error: true });
    });
    return chip;
  }

  // ---------------------------------------------------------------------------
  // Thread actions
  // ---------------------------------------------------------------------------

  // Removes the thread row and opens the next one (or the empty view).
  // ---- Many at once: ticked rows, and the quick buttons on each row ---------------

  function toggleChecked(id, on) {
    if (on) state.checked.add(id); else state.checked.delete(id);
    const row = $('thread-list').querySelector('.row[data-id="' + cssEscape(id) + '"]');
    if (row) {
      row.classList.toggle('checked', on);
      const box = row.querySelector('.row-check');
      if (box) box.checked = on;
    }
    renderBulkBar();
  }

  function renderBulkBar() {
    let bar = $('bulk-bar');
    if (!bar) {
      bar = el('div', 'bulk-bar');
      bar.id = 'bulk-bar';
      $('thread-list').parentNode.insertBefore(bar, $('thread-list'));
    }
    const n = state.checked.size;
    $('screen-mail').classList.toggle('checking', n > 0);
    bar.hidden = n === 0;
    bar.textContent = '';
    if (!n) return;
    const all = el('input', 'bulk-all');
    all.type = 'checkbox';
    all.title = 'Select all';
    all.setAttribute('aria-label', 'Select all');
    all.checked = n === state.threads.length;
    all.indeterminate = n > 0 && n < state.threads.length;
    all.addEventListener('change', () => {
      if (all.checked) state.threads.forEach((t) => state.checked.add(t.id)); else state.checked.clear();
      renderList();
    });
    bar.appendChild(all);
    bar.appendChild(el('span', 'bulk-count', n + ' selected'));
    const ids = () => [...state.checked];
    const anyInbox = state.threads.some((t) => state.checked.has(t.id) && (t.labelIds || []).includes('INBOX'));
    if (anyInbox) bar.appendChild(iconButton('archive', 'Archive selected', () => archiveIds(ids())));
    if (state.labelId !== 'TRASH' || state.q) bar.appendChild(iconButton('trash', 'Delete selected', () => trashIds(ids()), { cls: 'danger' }));
    bar.appendChild(iconButton('unread', 'Mark selected as read', () => markReadIds(ids())));
    bar.appendChild(textButton(null, 'Clear', () => { state.checked.clear(); renderList(); }, 'bulk-clear'));
  }

  // Run one call per thread, 5 at a time. Returns the ids that worked.
  async function eachThread(ids, method, args) {
    const done = [];
    let fail = null;
    const queue = ids.slice();
    const worker = async () => {
      while (queue.length) {
        const id = queue.shift();
        const r = await call(method, { id, ...args });
        if (r.ok) done.push(id); else fail = r;
      }
    };
    await Promise.all([0, 1, 2, 3, 4].map(worker));
    if (fail) toast(errText(fail), { error: true });
    return done;
  }

  // Take rows out of the list. If the open email goes, close the reader (the next email does not open by itself).
  function dropRows(ids) {
    if (ids.length === 1 && ids[0] === state.openId) { state.checked.delete(ids[0]); removeAndClose(ids[0]); return; }
    const gone = new Set(ids);
    const openGone = state.openId && gone.has(state.openId);
    state.threads = state.threads.filter((t) => !gone.has(t.id));
    for (const id of ids) state.checked.delete(id);
    if (openGone) closeReader();
    state.cursor = Math.min(state.cursor, state.threads.length - 1);
    renderList();
  }

  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

  async function trashIds(ids) {
    if (!ids.length) return;
    const lost = labelsLostToTrash(ids);
    const done = await eachThread(ids, 'trashThread', {});
    if (!done.length) return;
    const counted = noteCleared(done.length);
    dropRows(done);
    toast(done.length === 1 ? 'Moved to Trash' : plural(done.length, 'conversation') + ' moved to Trash', {
      action: 'Undo',
      onAction: () => undoTrash(done, lost, counted),
    });
    refreshLabels();
  }

  // Gmail's trash takes INBOX away. Remember it per thread, so Undo can put the thread back where it was.
  function labelsLostToTrash(ids) {
    const lost = new Map();
    for (const id of ids) {
      const t = state.threads.find((x) => x.id === id) || (state.openThread && state.openThread.id === id ? state.openThread : null);
      lost.set(id, t && (t.labelIds || []).includes('INBOX') ? ['INBOX'] : []);
    }
    return lost;
  }

  async function undoTrash(ids, lost, counted) {
    let back = 0;
    let fail = null;
    for (const id of ids) {
      const r = await call('untrashThread', { id, add: lost.get(id) || [] });
      if (r.ok) back += 1;
      else fail = fail || r;
    }
    if (fail) toast(errText(fail), { error: true });
    else if (back) toast(back === 1 ? 'Moved back out of Trash' : plural(back, 'conversation') + ' moved back out of Trash');
    if (counted) unnoteCleared(back);
    refreshAfterUndo();
    refreshLabels();
  }

  async function archiveIds(ids) {
    if (!ids.length) return;
    const done = await eachThread(ids, 'modifyThread', { add: [], remove: ['INBOX'] });
    if (!done.length) return;
    const counted = noteCleared(done.length);
    if (state.labelId === 'INBOX' && !state.q) dropRows(done);
    else {
      for (const t of state.threads) if (done.includes(t.id)) t.labelIds = (t.labelIds || []).filter((l) => l !== 'INBOX');
      done.forEach((id) => state.checked.delete(id));
      renderList();
    }
    toast(done.length === 1 ? 'Archived' : plural(done.length, 'conversation') + ' archived', {
      action: 'Undo',
      onAction: async () => {
        const back = await eachThread(done, 'modifyThread', { add: ['INBOX'], remove: [] });
        if (back.length) toast('Moved back to Inbox');
        if (counted) unnoteCleared(back.length);
        refreshAfterUndo();
        refreshLabels();
      },
    });
    refreshLabels();
  }

  async function markReadIds(ids) {
    const done = await eachThread(ids, 'modifyThread', { add: [], remove: ['UNREAD'] });
    for (const t of state.threads) if (done.includes(t.id)) t.unread = false;
    done.forEach((id) => state.checked.delete(id));
    renderList();
    if (done.length) toast(plural(done.length, 'conversation') + ' marked as read');
    refreshLabels();
  }

  function removeAndClose(id) {
    const i = indexOfThread(id);
    if (i >= 0) state.threads.splice(i, 1);
    const rowEl = $('thread-list').querySelector('.row[data-id="' + cssEscape(id) + '"]');
    const next = i >= 0 ? state.threads[i] : null;
    const finish = () => {
      renderList();
      // Do not open the next email by itself: the user may not want to read it yet.
      // Close the reader and only put the keyboard cursor on the next row (Enter opens it).
      if (state.openId === id || state.openId == null) {
        state.cursor = next ? i : Math.min(i, state.threads.length - 1);
        closeReader();
        renderList();
      }
    };
    if (rowEl) {
      rowEl.classList.add('removing');
      rowEl.style.maxHeight = rowEl.offsetHeight + 'px';
      setTimeout(finish, 180);
    } else finish();
  }

  async function archiveOpen() {
    const t = state.openThread;
    if (!t) return;
    const id = t.id;
    const r = await call('modifyThread', { id, add: [], remove: ['INBOX'] });
    if (!r.ok) return toast(errText(r), { error: true });
    t.labelIds = t.labelIds.filter((l) => l !== 'INBOX');
    const row = state.threads.find((x) => x.id === id);
    if (row && Array.isArray(row.labelIds)) row.labelIds = row.labelIds.filter((l) => l !== 'INBOX');
    const counted = noteCleared(1);
    if (state.labelId === 'INBOX' && !state.q) removeAndClose(id);
    else rerenderToolbar();
    toast('Archived', {
      action: 'Undo',
      onAction: async () => {
        const u = await call('modifyThread', { id, add: ['INBOX'], remove: [] });
        if (!u.ok) return toast(errText(u), { error: true });
        toast('Moved back to Inbox');
        if (counted) unnoteCleared(1);
        refreshAfterUndo();
        refreshLabels();
        if (state.openThread && state.openThread.id === id) {
          state.openThread.labelIds.push('INBOX');
          rerenderToolbar();
        }
      },
    });
    refreshLabels();
  }

  async function trashOpen() {
    const t = state.openThread;
    if (!t) return;
    const id = t.id;
    const lost = labelsLostToTrash([id]);
    const r = await call('trashThread', { id });
    if (!r.ok) return toast(errText(r), { error: true });
    const counted = noteCleared(1);
    if (state.labelId === 'TRASH' && !state.q) rerenderToolbar();
    else removeAndClose(id);
    toast('Moved to Trash', { action: 'Undo', onAction: () => undoTrash([id], lost, counted) });
    refreshLabels();
  }

  async function moveOpenToInbox() {
    const t = state.openThread;
    if (!t) return;
    const remove = t.labelIds.includes('SPAM') ? ['SPAM'] : [];
    const r = await call('modifyThread', { id: t.id, add: ['INBOX'], remove });
    if (!r.ok) return toast(errText(r), { error: true });
    t.labelIds = t.labelIds.filter((l) => !remove.includes(l)).concat('INBOX');
    const row = state.threads.find((x) => x.id === t.id);
    if (row) row.labelIds = (row.labelIds || []).filter((l) => !remove.includes(l)).concat('INBOX');
    toast('Moved to Inbox');
    if (state.labelId === 'SPAM' && !state.q) removeAndClose(t.id);
    else rerenderToolbar();
    refreshLabels();
  }

  async function markOpenUnread() {
    const t = state.openThread;
    if (!t) return;
    const id = t.id;
    const r = await call('modifyThread', { id, add: ['UNREAD'], remove: [] });
    if (!r.ok) return toast(errText(r), { error: true });
    setRowFlag(id, 'unread', true);
    closeReader();
    state.cursor = indexOfThread(id);
    renderList();
    refreshLabels();
  }

  async function toggleStar(id) {
    const row = state.threads.find((t) => t.id === id);
    const open = state.openThread && state.openThread.id === id ? state.openThread : null;
    const starred = row ? !!row.starred : !!(open && open.labelIds.includes('STARRED'));
    const want = !starred;
    if (row) setRowFlag(id, 'starred', want);
    if (open) {
      open.labelIds = open.labelIds.filter((l) => l !== 'STARRED');
      if (want) open.labelIds.push('STARRED');
      rerenderToolbar();
    }
    const r = await call('modifyThread', want ? { id, add: ['STARRED'], remove: [] } : { id, add: [], remove: ['STARRED'] });
    if (!r.ok) {
      if (row) setRowFlag(id, 'starred', starred);
      if (open) {
        open.labelIds = open.labelIds.filter((l) => l !== 'STARRED');
        if (starred) open.labelIds.push('STARRED');
        rerenderToolbar();
      }
      toast(errText(r), { error: true });
    }
  }

  // ---------------------------------------------------------------------------
  // Rich text editor (Gmail-style formatting), recipient autofill, Smart Compose
  // ---------------------------------------------------------------------------

  const FMT_ICONS = {
    undo: ['M3 7v6h6', 'M21 17a9 9 0 0 0-15-6.7L3 13'],
    redo: ['M21 7v6h-6', 'M3 17a9 9 0 0 1 15-6.7L21 13'],
    bold: ['M6 4h8a4 4 0 0 1 0 8H6z', 'M6 12h9a4 4 0 0 1 0 8H6z'],
    italic: ['M19 4h-9', 'M14 20H5', 'M15 4L9 20'],
    underline: ['M6 3v7a6 6 0 0 0 12 0V3', 'M4 21h16'],
    strike: ['M4 12h16', 'M16 6.5A4 4 0 0 0 12 4h-1a3.5 3.5 0 0 0-2 6.4', 'M8 17.5A4 4 0 0 0 12 20h1a3.5 3.5 0 0 0 2-6.4'],
    color: ['M4 21h16', 'M6.5 17L12 4l5.5 13', 'M8.6 12.5h6.8'],
    alignLeft: ['M17 10H3', 'M21 6H3', 'M21 14H3', 'M17 18H3'],
    alignCenter: ['M18 10H6', 'M21 6H3', 'M21 14H3', 'M18 18H6'],
    alignRight: ['M21 10H7', 'M21 6H3', 'M21 14H3', 'M21 18H7'],
    listNum: ['M10 6h11', 'M10 12h11', 'M10 18h11', 'M4 5l1-1v6', 'M4 10h2', 'M6.5 20H4c0-1.2 2.5-2 2.5-3.2 0-.8-.7-1.3-1.3-1.3-.6 0-1 .3-1.2.8'],
    listBullet: ['M9 6h12', 'M9 12h12', 'M9 18h12', 'M4.5 6h.01', 'M4.5 12h.01', 'M4.5 18h.01'],
    outdent: ['M21 5H3', 'M21 19H3', 'M21 12h-9', 'M7 9l-3 3 3 3'],
    indent: ['M21 5H3', 'M21 19H3', 'M21 12h-9', 'M4 9l3 3-3 3'],
    quote: ['M10 11H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v4c0 3-1.5 5-4 6', 'M19 11h-4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v4c0 3-1.5 5-4 6'],
    clear: ['M4 7V4h16v3', 'M5 20h6', 'M13 4L8 20', 'M15 15l5 5', 'M20 15l-5 5'],
    link: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'],
    caret: ['M6 9l6 6 6-6'],
    size: ['M4 7V4h16v3', 'M9 20h6', 'M12 4v16'],
  };
  Object.assign(ICONS, FMT_ICONS);

  const FONTS = [
    { label: 'Sans Serif', value: 'arial, sans-serif' },
    { label: 'Serif', value: '"times new roman", serif' },
    { label: 'Fixed Width', value: 'monospace, monospace' },
    { label: 'Wide', value: '"arial black", sans-serif' },
    { label: 'Narrow', value: '"arial narrow", sans-serif' },
    { label: 'Comic Sans MS', value: '"comic sans ms", sans-serif' },
    { label: 'Garamond', value: 'garamond, "times new roman", serif' },
    { label: 'Georgia', value: 'georgia, serif' },
    { label: 'Tahoma', value: 'tahoma, sans-serif' },
    { label: 'Trebuchet MS', value: '"trebuchet ms", sans-serif' },
    { label: 'Verdana', value: 'verdana, sans-serif' },
  ];
  const SIZES = [
    { label: 'Small', value: '1' },
    { label: 'Normal', value: '3', normal: true },
    { label: 'Large', value: '4' },
    { label: 'Huge', value: '6' },
  ];
  const PALETTE = [
    '#000000', '#444444', '#666666', '#999999', '#cccccc', '#eeeeee', '#f3f3f3', '#ffffff',
    '#ff0000', '#ff9900', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#9900ff', '#ff00ff',
    '#f4cccc', '#fce5cd', '#fff2cc', '#d9ead3', '#d0e0e3', '#cfe2f3', '#d9d2e9', '#ead1dc',
    '#ea9999', '#f9cb9c', '#ffe599', '#b6d7a8', '#a2c4c9', '#9fc5e8', '#b4a7d6', '#d5a6bd',
    '#e06666', '#f6b26b', '#ffd966', '#93c47d', '#76a5af', '#6fa8dc', '#8e7cc3', '#c27ba0',
    '#cc0000', '#e69138', '#f1c232', '#6aa84f', '#45818e', '#3d85c6', '#674ea7', '#a64d79',
    '#990000', '#b45f06', '#bf9000', '#38761d', '#134f5c', '#0b5394', '#351c75', '#741b47',
  ];

  const editor = { savedRange: null };
  const bodyEl = () => $('compose-body');

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Plain text of a DOM fragment, with line breaks for <br> and block elements.
  function fragText(root) {
    let out = '';
    const BLOCK = /^(DIV|P|LI|BLOCKQUOTE|H[1-6]|PRE|UL|OL|TR)$/;
    const walk = (n) => {
      if (n.nodeType === 3) { out += n.nodeValue; return; }
      if (n.nodeType !== 1 && n.nodeType !== 11) return;
      if (n.nodeType === 1 && n.classList && n.classList.contains('ghost')) return;
      if (n.nodeName === 'BR') { out += '\n'; return; }
      const block = BLOCK.test(n.nodeName);
      if (block && out && !out.endsWith('\n')) out += '\n';
      for (const c of n.childNodes) walk(c);
      if (block && out && !out.endsWith('\n')) out += '\n';
    };
    walk(root);
    return out;
  }

  // The user's own text (no Smart Compose gray text).
  function bodyText() {
    clearGhost();
    return fragText(bodyEl()).replace(/ /g, ' ').replace(/\n+$/, '');
  }

  function setBodyText(text) {
    const b = bodyEl();
    clearGhost();
    b.textContent = '';
    const t = String(text || '').replace(/\r\n/g, '\n');
    if (!t) return;
    for (const line of t.split('\n')) {
      const d = document.createElement('div');
      if (line) d.textContent = line; else d.appendChild(document.createElement('br'));
      b.appendChild(d);
    }
  }

  function placeCaretAtEnd(node) {
    const r = document.createRange();
    r.selectNodeContents(node);
    r.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  // ---- HTML clean-up (paste + send) ---------------------------------------

  const KEEP_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'FONT', 'SPAN', 'DIV', 'P', 'BR', 'UL', 'OL', 'LI',
    'BLOCKQUOTE', 'A', 'H1', 'H2', 'H3', 'PRE', 'CODE', 'SUB', 'SUP', 'HR']);
  const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'IMG', 'PICTURE', 'VIDEO', 'AUDIO', 'SOURCE', 'META', 'LINK',
    'SVG', 'MATH', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'TITLE', 'HEAD', 'NOSCRIPT', 'TEMPLATE', 'CANVAS']);
  const KEEP_CSS = new Set(['color', 'background-color', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line',
    'font-family', 'font-size', 'text-align', 'margin-left', 'padding-left', 'border-left']);

  function safeHref(href) {
    const h = String(href || '').trim();
    return /^(https?:|mailto:)/i.test(h) ? h : null;
  }

  function cleanNode(src, out) {
    for (const n of [...src.childNodes]) {
      if (n.nodeType === 3) { out.appendChild(document.createTextNode(n.nodeValue)); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.nodeName.toUpperCase();
      if (DROP_TAGS.has(tag) || (n.classList && n.classList.contains('ghost'))) continue;
      if (!KEEP_TAGS.has(tag)) { cleanNode(n, out); continue; } // unknown tag: keep its content
      const c = document.createElement(tag);
      if (tag === 'A') {
        const href = safeHref(n.getAttribute('href'));
        if (href) c.setAttribute('href', href);
      }
      if (tag === 'FONT') {
        for (const a of ['color', 'face', 'size']) if (n.getAttribute(a)) c.setAttribute(a, n.getAttribute(a).replace(/[<>"]/g, ''));
      }
      const style = n.getAttribute('style');
      if (style) {
        const keep = [];
        for (const decl of style.split(';')) {
          const i = decl.indexOf(':');
          if (i < 0) continue;
          const prop = decl.slice(0, i).trim().toLowerCase();
          const val = decl.slice(i + 1).trim();
          if (KEEP_CSS.has(prop) && val && !/url\(|expression|javascript:|[<>]/i.test(val)) keep.push(prop + ': ' + val);
        }
        if (keep.length) c.setAttribute('style', keep.join('; '));
      }
      cleanNode(n, c);
      out.appendChild(c);
    }
    return out;
  }

  function sanitizeHtml(html) {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html'); // inert: nothing runs or loads
    const box = document.createElement('div');
    cleanNode(doc.body, box);
    return box.innerHTML;
  }

  function bodyHtml() {
    clearGhost();
    const box = document.createElement('div');
    cleanNode(bodyEl(), box);
    return box.innerHTML;
  }

  // Reply quote (plain "> " lines) as Gmail-style HTML.
  function quoteToHtml(text) {
    const lines = String(text || '').split(/\r?\n/);
    let html = '';
    let inQ = false;
    for (const line of lines) {
      const m = /^>\s?(.*)$/.exec(line);
      if (m && !inQ) { html += '<blockquote class="gmail_quote" style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">'; inQ = true; }
      if (!m && inQ) { html += '</blockquote>'; inQ = false; }
      html += (m ? escapeHtml(m[1]) : escapeHtml(line)) + '<br>';
    }
    if (inQ) html += '</blockquote>';
    return '<div class="gmail_quote">' + html + '</div>';
  }

  // ---- Toolbar -------------------------------------------------------------

  function saveSelection() {
    const sel = window.getSelection();
    if (sel.rangeCount && bodyEl().contains(sel.getRangeAt(0).commonAncestorContainer)) editor.savedRange = sel.getRangeAt(0).cloneRange();
  }

  function restoreSelection() {
    const b = bodyEl();
    const sel = window.getSelection();
    const inBody = sel.rangeCount && b.contains(sel.getRangeAt(0).commonAncestorContainer);
    if (inBody && document.activeElement === b) return; // the live selection is already in the editor
    b.focus();
    if (editor.savedRange && b.contains(editor.savedRange.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(editor.savedRange);
    } else if (!sel.rangeCount || !b.contains(sel.getRangeAt(0).commonAncestorContainer)) placeCaretAtEnd(b);
  }

  function exec(cmd, value) {
    if (!state.compose || bodyEl().contentEditable === 'false') return;
    restoreSelection();
    clearGhost();
    document.execCommand('styleWithCSS', false, cmd === 'hiliteColor');
    document.execCommand(cmd, false, value == null ? null : value);
    if (cmd === 'fontSize' && value === '3') {
      // "Normal" size: drop the size so the text uses the default.
      bodyEl().querySelectorAll('font[size="3"]').forEach((f) => f.removeAttribute('size'));
    }
    saveSelection();
    updateFmtState();
    bodyEl().dispatchEvent(new Event('input', { bubbles: true }));
  }

  function toggleQuoteBlock() {
    restoreSelection();
    const inQuote = String(document.queryCommandValue('formatBlock') || '').toLowerCase() === 'blockquote';
    exec('formatBlock', inQuote ? 'div' : 'blockquote');
  }

  function fmtButton(id, iconName, label, onClick, opts = {}) {
    const b = el('button', 'fmt-btn' + (opts.wide ? ' wide' : ''));
    b.type = 'button';
    b.id = 'fmt-' + id;
    b.title = label + (opts.keys ? ' (' + opts.keys + ')' : '');
    b.setAttribute('aria-label', label);
    if (opts.toggle) b.setAttribute('aria-pressed', 'false');
    if (opts.menu) { b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false'); }
    if (opts.text) b.appendChild(el('span', 'fmt-label', opts.text));
    else b.appendChild(icon(iconName));
    if (opts.menu) { const c = icon('caret'); c.setAttribute('class', 'icon caret'); b.appendChild(c); }
    // Keep the text selection in the editor when a toolbar button is clicked.
    b.addEventListener('mousedown', (e) => { e.preventDefault(); saveSelection(); });
    b.addEventListener('click', (e) => { e.preventDefault(); onClick(b); });
    return b;
  }

  const MOD = /Mac/i.test(navigator.platform || '') ? '⌘' : 'Ctrl+';

  function buildFmtBar() {
    const bar = $('fmt-bar');
    bar.textContent = '';
    const sep = () => bar.appendChild(el('span', 'fmt-sep'));
    bar.appendChild(fmtButton('undo', 'undo', 'Undo', () => exec('undo'), { keys: MOD + 'Z' }));
    bar.appendChild(fmtButton('redo', 'redo', 'Redo', () => exec('redo'), { keys: MOD + '⇧Z' }));
    sep();
    bar.appendChild(fmtButton('font', null, 'Font', (b) => openFmtMenu(b, FONTS.map((f) => ({
      label: f.label, font: f.value, run: () => exec('fontName', f.value),
    }))), { menu: true, wide: true, text: 'Sans Serif' }));
    sep();
    bar.appendChild(fmtButton('size', 'size', 'Size', (b) => openFmtMenu(b, SIZES.map((s) => ({
      label: s.label, size: s.value, run: () => exec('fontSize', s.value),
    }))), { menu: true }));
    sep();
    bar.appendChild(fmtButton('bold', 'bold', 'Bold', () => exec('bold'), { toggle: true, keys: MOD + 'B' }));
    bar.appendChild(fmtButton('italic', 'italic', 'Italic', () => exec('italic'), { toggle: true, keys: MOD + 'I' }));
    bar.appendChild(fmtButton('underline', 'underline', 'Underline', () => exec('underline'), { toggle: true, keys: MOD + 'U' }));
    bar.appendChild(fmtButton('color', 'color', 'Text color', (b) => openColorMenu(b), { menu: true }));
    sep();
    bar.appendChild(fmtButton('align', 'alignLeft', 'Align', (b) => openFmtMenu(b, [
      { label: 'Align left', icon: 'alignLeft', run: () => exec('justifyLeft'), keys: MOD + '⇧L' },
      { label: 'Align center', icon: 'alignCenter', run: () => exec('justifyCenter'), keys: MOD + '⇧E' },
      { label: 'Align right', icon: 'alignRight', run: () => exec('justifyRight'), keys: MOD + '⇧R' },
    ]), { menu: true }));
    bar.appendChild(fmtButton('ol', 'listNum', 'Numbered list', () => exec('insertOrderedList'), { toggle: true, keys: MOD + '⇧7' }));
    bar.appendChild(fmtButton('ul', 'listBullet', 'Bulleted list', () => exec('insertUnorderedList'), { toggle: true, keys: MOD + '⇧8' }));
    bar.appendChild(fmtButton('outdent', 'outdent', 'Indent less', () => exec('outdent'), { keys: MOD + '[' }));
    bar.appendChild(fmtButton('indent', 'indent', 'Indent more', () => exec('indent'), { keys: MOD + ']' }));
    bar.appendChild(fmtButton('quote', 'quote', 'Quote', () => toggleQuoteBlock(), { toggle: true, keys: MOD + '⇧9' }));
    sep();
    bar.appendChild(fmtButton('strike', 'strike', 'Strikethrough', () => exec('strikeThrough'), { toggle: true, keys: MOD + '⇧X' }));
    bar.appendChild(fmtButton('clear', 'clear', 'Remove formatting', () => { exec('removeFormat'); exec('unlink'); }, { keys: MOD + '\\' }));
    bar.appendChild(fmtButton('link', 'link', 'Insert link', () => openLinkPop(), { keys: MOD + 'K' }));
    sep();
    const smart = fmtButton('smart', 'sparkle', 'Smart Compose', () => {
      sc.enabled = !sc.enabled;
      try { localStorage.setItem('roost.smartCompose', sc.enabled ? 'on' : 'off'); } catch { /* ignore */ }
      if (!sc.enabled) cancelSuggestion();
      updateSmartButton();
      toast(sc.enabled ? 'Smart Compose on: gray suggestions appear as you type. Press Tab to accept.' : 'Smart Compose off');
    }, { toggle: true });
    bar.appendChild(smart);
    updateSmartButton();
  }

  function updateSmartButton() {
    const b = $('fmt-smart');
    if (!b) return;
    b.setAttribute('aria-pressed', String(sc.enabled));
    b.title = sc.enabled
      ? (state.ai.configured === false ? 'Smart Compose (add your Claude key in Roost Settings to turn it on)' : 'Smart Compose is on: press Tab to accept a suggestion')
      : 'Smart Compose is off';
  }

  function updateFmtState() {
    if (!state.compose) return;
    const sel = window.getSelection();
    if (!sel.rangeCount || !bodyEl().contains(sel.getRangeAt(0).commonAncestorContainer)) return;
    const q = (cmd) => { try { return document.queryCommandState(cmd); } catch { return false; } };
    const set = (id, on) => { const b = $('fmt-' + id); if (b) b.setAttribute('aria-pressed', String(!!on)); };
    set('bold', q('bold'));
    set('italic', q('italic'));
    set('underline', q('underline'));
    set('strike', q('strikeThrough'));
    set('ol', q('insertOrderedList'));
    set('ul', q('insertUnorderedList'));
    set('quote', String(document.queryCommandValue('formatBlock') || '').toLowerCase() === 'blockquote');
    const face = String(document.queryCommandValue('fontName') || '').toLowerCase().replace(/["']/g, '');
    const f = FONTS.find((x) => face && x.value.replace(/["']/g, '').startsWith(face.split(',')[0].trim()));
    const fb = $('fmt-font');
    if (fb) fb.querySelector('.fmt-label').textContent = f ? f.label : 'Sans Serif';
    const align = ['justifyCenter', 'justifyRight'].find(q);
    const ab = $('fmt-align');
    if (ab) {
      const name = align === 'justifyCenter' ? 'alignCenter' : align === 'justifyRight' ? 'alignRight' : 'alignLeft';
      ab.replaceChild(icon(name), ab.firstChild);
    }
  }

  // ---- Toolbar pop-ups -------------------------------------------------------

  function closeFmtPop() {
    const pop = $('fmt-pop');
    if (pop.hidden) return;
    pop.hidden = true;
    pop.textContent = '';
    document.querySelectorAll('.fmt-btn[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }

  function showFmtPop(anchor, content) {
    closeFmtPop();
    const pop = $('fmt-pop');
    pop.textContent = '';
    pop.appendChild(content);
    pop.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    const box = $('compose').getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const h = pop.offsetHeight;
    const w = pop.offsetWidth;
    let top = a.top - box.top - h - 6; // above the toolbar, like Gmail
    if (top < 8) top = a.bottom - box.top + 6;
    pop.style.top = top + 'px';
    pop.style.left = Math.max(8, Math.min(a.left - box.left, box.width - w - 8)) + 'px';
  }

  function openFmtMenu(anchor, items) {
    if (anchor.getAttribute('aria-expanded') === 'true') { closeFmtPop(); return; }
    const list = el('div', 'fmt-menu');
    list.setAttribute('role', 'menu');
    for (const it of items) {
      const b = el('button', 'fmt-item');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      if (it.icon) b.appendChild(icon(it.icon));
      const t = el('span', null, it.label);
      if (it.font) t.style.fontFamily = it.font;
      if (it.size) t.style.fontSize = { 1: '11px', 3: '13px', 4: '17px', 6: '24px' }[it.size];
      b.appendChild(t);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => { closeFmtPop(); it.run(); });
      list.appendChild(b);
    }
    list.addEventListener('keydown', menuKeys);
    showFmtPop(anchor, list);
  }

  function menuKeys(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFmtPop(); restoreSelection(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...$('fmt-pop').querySelectorAll('.fmt-item, .fmt-swatch')];
    const i = items.indexOf(document.activeElement);
    e.preventDefault();
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
  }

  function openColorMenu(anchor) {
    if (anchor.getAttribute('aria-expanded') === 'true') { closeFmtPop(); return; }
    const wrap = el('div', 'fmt-colors');
    const group = (title, cmd) => {
      const g = el('div');
      g.appendChild(el('h3', null, title));
      const grid = el('div', 'fmt-swatches');
      for (const c of PALETTE) {
        const s = el('button', 'fmt-swatch');
        s.type = 'button';
        s.style.background = c;
        s.title = c;
        s.setAttribute('aria-label', title + ' ' + c);
        s.addEventListener('mousedown', (e) => e.preventDefault());
        s.addEventListener('click', () => { closeFmtPop(); exec(cmd, c); });
        grid.appendChild(s);
      }
      g.appendChild(grid);
      return g;
    };
    wrap.appendChild(group('Background color', 'hiliteColor'));
    wrap.appendChild(group('Text color', 'foreColor'));
    wrap.addEventListener('keydown', menuKeys);
    showFmtPop(anchor, wrap);
  }

  function normalizeUrl(v) {
    const s = String(v || '').trim();
    if (!s) return null;
    if (/^mailto:/i.test(s) || /^https?:\/\//i.test(s)) return s;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return 'mailto:' + s;
    if (/^[^\s]+\.[^\s]+$/.test(s)) return 'https://' + s;
    return null;
  }

  function openLinkPop() {
    const anchor = $('fmt-link');
    if (anchor.getAttribute('aria-expanded') === 'true') { closeFmtPop(); return; }
    saveSelection();
    const r = editor.savedRange;
    const selText = r ? r.toString() : '';
    let existing = null;
    if (r) {
      let n = r.commonAncestorContainer;
      while (n && n !== bodyEl()) { if (n.nodeName === 'A') { existing = n; break; } n = n.parentNode; }
    }
    const form = el('form', 'fmt-link');
    const textL = el('label', null, 'Text to display');
    const textI = el('input');
    textI.id = 'fmt-link-text';
    textI.value = existing ? existing.textContent : selText;
    textL.appendChild(textI);
    const urlL = el('label', null, 'Web address or email');
    const urlI = el('input');
    urlI.id = 'fmt-link-url';
    urlI.placeholder = 'https://… or name@example.com';
    urlI.value = existing ? existing.getAttribute('href') || '' : '';
    urlL.appendChild(urlI);
    const err = el('p', 'form-error');
    err.hidden = true;
    const row = el('div', 'row');
    const cancel = textButton(null, 'Cancel', () => { closeFmtPop(); restoreSelection(); }, 'btn-small btn-ghost');
    const ok = el('button', 'btn btn-primary btn-small', 'OK');
    ok.type = 'submit';
    ok.id = 'fmt-link-ok';
    row.appendChild(cancel);
    row.appendChild(ok);
    form.append(textL, urlL, err, row);
    form.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFmtPop(); restoreSelection(); } });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const href = normalizeUrl(urlI.value);
      if (!href) { err.textContent = 'Type a web address (https://…) or an email address.'; err.hidden = false; urlI.focus(); return; }
      const text = textI.value.trim() || urlI.value.trim();
      closeFmtPop();
      restoreSelection();
      if (existing && bodyEl().contains(existing)) {
        existing.setAttribute('href', href);
        if (existing.textContent !== text) existing.textContent = text;
        bodyEl().dispatchEvent(new Event('input', { bubbles: true }));
      } else if (selText && text === selText) {
        exec('createLink', href);
      } else {
        exec('insertHTML', '<a href="' + escapeHtml(href) + '">' + escapeHtml(text) + '</a>&nbsp;');
      }
    });
    showFmtPop(anchor, form);
    (textI.value ? urlI : textI).focus();
  }

  // ---- Editor events ---------------------------------------------------------

  function onEditorKeyDown(e) {
    if (e.isComposing) return;
    // Smart Compose: Tab (or → at the end) takes the gray suggestion.
    if (sc.ghost && (e.key === 'Tab' && !e.shiftKey || e.key === 'ArrowRight') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      acceptSuggestion();
      return;
    }
    if (sc.ghost && !/^(Shift|Meta|Control|Alt|CapsLock)$/.test(e.key)) clearGhost();
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;
    const k = e.key.toLowerCase();
    const code = e.code;
    let run = null;
    if (k === 'enter') run = () => $('compose-form').requestSubmit();
    else if (k === 'k' && !e.shiftKey) run = openLinkPop;
    else if (e.shiftKey && code === 'Digit7') run = () => exec('insertOrderedList');
    else if (e.shiftKey && code === 'Digit8') run = () => exec('insertUnorderedList');
    else if (e.shiftKey && code === 'Digit9') run = toggleQuoteBlock;
    else if (e.shiftKey && k === 'x') run = () => exec('strikeThrough');
    else if (e.shiftKey && k === 'l') run = () => exec('justifyLeft');
    else if (e.shiftKey && k === 'e') run = () => exec('justifyCenter');
    else if (e.shiftKey && k === 'r') run = () => exec('justifyRight');
    else if (!e.shiftKey && code === 'BracketRight') run = () => exec('indent');
    else if (!e.shiftKey && code === 'BracketLeft') run = () => exec('outdent');
    else if (!e.shiftKey && code === 'Backslash') run = () => exec('removeFormat');
    if (!run) return; // ⌘B / ⌘I / ⌘U / ⌘Z work natively
    e.preventDefault();
    e.stopPropagation();
    saveSelection();
    run();
  }

  function onEditorPaste(e) {
    const dt = e.clipboardData;
    if (!dt) return;
    const html = dt.getData('text/html');
    e.preventDefault();
    clearGhost();
    if (html) document.execCommand('insertHTML', false, sanitizeHtml(html));
    else document.execCommand('insertText', false, dt.getData('text/plain'));
  }

  // ---- Smart Compose (AI text predictions, Tab to accept) -------------------

  const sc = {
    enabled: (() => { try { return localStorage.getItem('roost.smartCompose') !== 'off'; } catch { return true; } })(),
    timer: null, seq: 0, ghost: null, text: '', pending: false,
  };

  function clearGhost() {
    if (!sc.ghost) return;
    const g = sc.ghost;
    sc.ghost = null;
    sc.text = '';
    const parent = g.parentNode;
    if (parent) {
      parent.removeChild(g);
      parent.normalize(); // join the text node that insertNode split
    }
  }

  function cancelSuggestion() {
    clearTimeout(sc.timer);
    sc.seq++;
    clearGhost();
  }

  // Text before the cursor when the cursor is at the very end of the message (else null).
  function textBeforeCaretAtEnd() {
    const b = bodyEl();
    const sel = window.getSelection();
    if (!sel.rangeCount || !sel.isCollapsed) return null;
    const r = sel.getRangeAt(0);
    if (!b.contains(r.startContainer)) return null;
    const after = document.createRange();
    after.selectNodeContents(b);
    after.setStart(r.endContainer, r.endOffset);
    if (fragText(after.cloneContents()).trim()) return null;
    const before = document.createRange();
    before.selectNodeContents(b);
    before.setEnd(r.startContainer, r.startOffset);
    return fragText(before.cloneContents()).replace(/ /g, ' ');
  }

  function scheduleSuggestion() {
    clearTimeout(sc.timer);
    sc.seq++;
    const c = state.compose;
    if (!c || !sc.enabled || state.ai.configured !== true || c.ai.busy || c.sending) return;
    sc.timer = setTimeout(requestSuggestion, 700);
  }

  async function requestSuggestion() {
    const c = state.compose;
    if (!c || document.activeElement !== bodyEl()) return;
    const before = textBeforeCaretAtEnd();
    if (before == null) return;
    const lastLine = before.split('\n').pop();
    if (before.trim().length < 4 || !lastLine.trim() || /[.!?]\s*$/.test(lastLine) && before.trim().split(/\s+/).length < 3) return;
    const seq = ++sc.seq;
    const f = composeFields();
    const args = { task: 'complete', draft: before };
    if (f.to) args.to = f.to;
    if (f.subject.trim()) args.subject = f.subject.trim();
    if (c.thread) args.thread = c.thread;
    const r = await call('ai', args);
    if (seq !== sc.seq || state.compose !== c || document.activeElement !== bodyEl()) return;
    if (r && r.needsAiKey) { markAiNotConfigured(); return; }
    const text = r && r.ok ? String(r.text || '') : '';
    if (!text.trim()) return;
    if (textBeforeCaretAtEnd() !== before) return; // the user moved or typed meanwhile
    showGhost(text);
  }

  function showGhost(text) {
    clearGhost();
    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const r = sel.getRangeAt(0);
    const g = el('span', 'ghost');
    g.contentEditable = 'false';
    g.setAttribute('aria-hidden', 'true');
    g.appendChild(document.createTextNode(text));
    g.appendChild(el('span', 'ghost-tab', 'tab'));
    r.insertNode(g);
    const caret = document.createRange();
    caret.setStartBefore(g);
    caret.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caret);
    sc.ghost = g;
    sc.text = text;
    bodyEl().setAttribute('aria-description', 'Suggestion: ' + text.trim() + '. Press Tab to accept.');
  }

  function acceptSuggestion() {
    const t = sc.text;
    clearGhost();
    bodyEl().removeAttribute('aria-description');
    if (t) document.execCommand('insertText', false, t);
  }

  // ---- Recipient autofill ----------------------------------------------------

  const ac = { contacts: null, loading: null, input: null, items: [], index: 0, start: 0, end: 0 };

  function loadContacts() {
    if (ac.contacts) return Promise.resolve(ac.contacts);
    if (ac.loading) return ac.loading;
    ac.loading = call('listContacts').then((r) => {
      ac.loading = null;
      ac.contacts = r && r.ok && Array.isArray(r.contacts) ? r.contacts : null; // null on failure: retry next time
      if (ac.contacts && ac.input && document.activeElement === ac.input) updateSuggest(ac.input); // not on failure, or it would loop
      return ac.contacts || [];
    });
    return ac.loading;
  }

  function rememberRecipients(...values) {
    if (!ac.contacts) return;
    for (const v of values) {
      for (const tok of String(v || '').split(',')) {
        const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(tok);
        const email = (m ? m[2] : tok).trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
        const have = ac.contacts.find((c) => c.email.toLowerCase() === email.toLowerCase());
        if (have) have.score = (have.score || 0) + 3;
        else ac.contacts.unshift({ email, name: m ? m[1].trim() : '', score: 3 });
      }
    }
  }

  // The address being typed: from the last comma before the cursor to the next comma.
  function currentToken(input) {
    const v = input.value;
    const caret = input.selectionStart == null ? v.length : input.selectionStart;
    const start = Math.max(v.lastIndexOf(',', caret - 1), v.lastIndexOf(';', caret - 1)) + 1;
    let end = v.slice(caret).search(/[,;]/);
    end = end < 0 ? v.length : caret + end;
    return { start, end, text: v.slice(start, caret).trim() };
  }

  function matchContacts(q, exclude) {
    const s = q.toLowerCase();
    const out = [];
    for (const c of ac.contacts || []) {
      if (exclude.has(c.email.toLowerCase())) continue;
      const email = c.email.toLowerCase();
      const name = String(c.name || '').toLowerCase();
      let rank = -1;
      if (email.startsWith(s) || name.startsWith(s)) rank = 0;
      else if (name.split(/[\s.\-_]+/).some((w) => w.startsWith(s)) || email.split(/[@.\-_+]/).some((w) => w.startsWith(s))) rank = 1;
      else if (s.length >= 3 && (email.includes(s) || name.includes(s))) rank = 2;
      if (rank >= 0) out.push({ c, rank });
    }
    out.sort((a, b) => a.rank - b.rank || (b.c.score || 0) - (a.c.score || 0));
    return out.slice(0, 8).map((x) => x.c);
  }

  function updateSuggest(input) {
    ac.input = input;
    if (!ac.contacts) { loadContacts(); return; }
    const tok = currentToken(input);
    if (!tok.text) { hideSuggest(); return; }
    const taken = new Set(['compose-to', 'compose-cc', 'compose-bcc']
      .flatMap((id) => $(id).value.split(/[,;]/))
      .map((t) => { const m = /<([^>]+)>/.exec(t); return (m ? m[1] : t).trim().toLowerCase(); })
      .filter(Boolean));
    const items = matchContacts(tok.text, taken);
    if (!items.length) { hideSuggest(); return; }
    ac.items = items;
    ac.index = 0;
    ac.start = tok.start;
    ac.end = tok.end;
    renderSuggest();
  }

  function renderSuggest() {
    const list = $('addr-suggest');
    list.textContent = '';
    ac.items.forEach((c, i) => {
      const li = el('li', 'addr-opt');
      li.id = 'addr-opt-' + i;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === ac.index));
      const av = el('span', 'avatar-sm', (c.name || c.email).trim().charAt(0).toUpperCase());
      av.style.background = avatarColor(c.email);
      li.appendChild(av);
      const t = el('span', 'addr-text');
      t.appendChild(el('span', 'addr-name', c.name || c.email));
      if (c.name) t.appendChild(el('span', 'addr-email', c.email));
      li.appendChild(t);
      li.addEventListener('mousedown', (e) => { e.preventDefault(); pickSuggest(i); });
      li.addEventListener('mousemove', () => { if (ac.index !== i) { ac.index = i; markSuggest(); } });
      list.appendChild(li);
    });
    const box = $('compose').getBoundingClientRect();
    const r = ac.input.getBoundingClientRect();
    list.style.top = (r.bottom - box.top + 2) + 'px';
    list.style.left = Math.max(8, r.left - box.left - 8) + 'px';
    list.hidden = false;
    ac.input.setAttribute('aria-expanded', 'true');
    ac.input.setAttribute('aria-activedescendant', 'addr-opt-' + ac.index);
  }

  function markSuggest() {
    $('addr-suggest').querySelectorAll('.addr-opt').forEach((li, i) => li.setAttribute('aria-selected', String(i === ac.index)));
    if (ac.input) ac.input.setAttribute('aria-activedescendant', 'addr-opt-' + ac.index);
    const cur = $('addr-opt-' + ac.index);
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  }

  function hideSuggest() {
    const list = $('addr-suggest');
    if (list.hidden) return;
    list.hidden = true;
    list.textContent = '';
    ac.items = [];
    if (ac.input) { ac.input.setAttribute('aria-expanded', 'false'); ac.input.removeAttribute('aria-activedescendant'); }
  }

  function formatAddress(c) {
    if (!c.name || c.name === c.email) return c.email;
    const name = /[,;<>@"]/.test(c.name) ? '"' + c.name.replace(/"/g, '') + '"' : c.name;
    return name + ' <' + c.email + '>';
  }

  function pickSuggest(i) {
    const c = ac.items[i];
    const input = ac.input;
    if (!c || !input) return;
    const v = input.value;
    const head = v.slice(0, ac.start).replace(/\s*$/, '');
    const tail = v.slice(ac.end).replace(/^[,;]?\s*/, '');
    const insert = (head ? head + ' ' : '') + formatAddress(c) + ', ';
    input.value = insert + tail;
    input.setSelectionRange(insert.length, insert.length);
    hideSuggest();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    hideSuggest();
  }

  function onAddrKeyDown(e) {
    const open = !$('addr-suggest').hidden && ac.items.length;
    if (!open) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      ac.index = (ac.index + (e.key === 'ArrowDown' ? 1 : -1) + ac.items.length) % ac.items.length;
      markSuggest();
    } else if (e.key === 'Enter' || e.key === 'Tab' || e.key === ',') {
      if (e.key === ',' && !ac.items.length) return;
      e.preventDefault();
      pickSuggest(ac.index);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      hideSuggest();
    }
  }

  function wireEditor() {
    document.execCommand('defaultParagraphSeparator', false, 'div');
    buildFmtBar();
    const b = bodyEl();
    b.addEventListener('keydown', onEditorKeyDown);
    b.addEventListener('paste', onEditorPaste);
    b.addEventListener('input', (e) => { if (!e.isComposing) scheduleSuggestion(); });
    b.addEventListener('mousedown', () => { cancelSuggestion(); });
    b.addEventListener('blur', () => { saveSelection(); cancelSuggestion(); });
    b.addEventListener('drop', (e) => {
      const html = e.dataTransfer && e.dataTransfer.getData('text/html');
      if (!html) return;
      e.preventDefault();
      document.execCommand('insertHTML', false, sanitizeHtml(html));
    });
    document.addEventListener('selectionchange', () => {
      if (document.activeElement === b) { saveSelection(); updateFmtState(); }
    });
    $('compose-fmt').addEventListener('click', () => {
      const bar = $('fmt-bar');
      bar.hidden = !bar.hidden;
      $('compose-fmt').setAttribute('aria-pressed', String(!bar.hidden));
      try { localStorage.setItem('roost.fmtBar', bar.hidden ? 'off' : 'on'); } catch { /* ignore */ }
    });
    try {
      if (localStorage.getItem('roost.fmtBar') === 'off') { $('fmt-bar').hidden = true; $('compose-fmt').setAttribute('aria-pressed', 'false'); }
    } catch { /* ignore */ }
    $('compose-quote-toggle').addEventListener('click', () => {
      const q = $('compose-quote');
      q.hidden = !q.hidden;
      $('compose-quote-toggle').setAttribute('aria-expanded', String(!q.hidden));
      $('compose-quote-toggle').title = q.hidden ? 'Show trimmed content' : 'Hide trimmed content';
    });
    for (const id of ['compose-to', 'compose-cc', 'compose-bcc']) {
      const input = $(id);
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-controls', 'addr-suggest');
      input.setAttribute('aria-expanded', 'false');
      input.addEventListener('focus', () => { ac.input = input; loadContacts(); });
      input.addEventListener('input', () => updateSuggest(input));
      input.addEventListener('keydown', onAddrKeyDown);
      input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) hideSuggest(); }, 0));
    }
    document.addEventListener('mousedown', (e) => {
      const pop = $('fmt-pop');
      if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('.fmt-btn[aria-expanded="true"]')) closeFmtPop();
    }, true);
  }

  // ---------------------------------------------------------------------------
  // Compose
  // ---------------------------------------------------------------------------

  function openCompose(opts = {}) {
    const c = {
      mode: opts.mode || 'new',
      threadId: opts.threadId || null,
      inReplyTo: opts.inReplyTo || null,
      references: opts.references || null,
      attachments: [],
      sending: false,
      initialBody: opts.initialBody != null ? opts.initialBody : (opts.body || ''),
      // The quoted / forwarded part that AI tools keep as is (they only touch the text above it).
      quote: opts.mode && opts.mode !== 'new' ? String(opts.initialBody != null ? opts.initialBody : (opts.body || '')).replace(/^\s+/, '') : '',
      thread: opts.thread || null, // conversation context for AI calls
      ai: { seq: 0, busy: false, mode: null },
    };
    closeAiPanel(true);
    cancelSuggestion();
    closeFmtPop();
    hideSuggest();
    state.compose = c;
    $('compose-title').textContent = { new: 'New message', reply: 'Reply', replyAll: 'Reply all', forward: 'Forward' }[c.mode] || 'New message';
    $('compose-to').value = opts.to || '';
    $('compose-cc').value = opts.cc || '';
    $('compose-bcc').value = '';
    $('compose-subject').value = opts.subject || '';
    const full = String(opts.body || '');
    const own = c.quote && full.endsWith(c.quote) ? full.slice(0, full.length - c.quote.length) : full;
    const init = String(c.initialBody || '');
    c.initialOwn = (c.quote && init.endsWith(c.quote) ? init.slice(0, init.length - c.quote.length) : init).trim();
    setBodyText(own.replace(/\s+$/, ''));
    bodyEl().contentEditable = 'true';
    $('compose-quote').textContent = c.quote;
    $('compose-quote').contentEditable = 'plaintext-only';
    $('compose-quote').hidden = c.mode !== 'forward';
    $('compose-quote-toggle').hidden = !c.quote;
    $('compose-quote-toggle').setAttribute('aria-expanded', String(c.mode === 'forward'));
    updateSmartButton();
    const showCc = !!opts.cc;
    $('compose-cc-row').hidden = !showCc;
    $('compose-bcc-row').hidden = !showCc;
    $('compose-error').hidden = true;
    $('compose-send').disabled = false;
    renderComposeAttachments();
    updateAiButton();
    $('compose').hidden = false;
    $('screen-mail').classList.add('composing');
    closeDrawer();
    const focusEl = !opts.to ? $('compose-to') : $('compose-body');
    focusEl.focus();
    if (focusEl === bodyEl()) {
      placeCaretAtEnd(focusEl);
      focusEl.scrollTop = 0;
    }
  }

  function composeDirty() {
    const c = state.compose;
    if (!c) return false;
    return bodyText().trim() !== (c.initialOwn || '') || c.attachments.length > 0 || $('compose-quote').textContent !== c.quote;
  }

  function closeComposeNow() {
    closeAiPanel(true);
    cancelSuggestion();
    closeFmtPop();
    hideSuggest();
    state.compose = null;
    bodyEl().contentEditable = 'true';
    $('compose').hidden = true;
    $('screen-mail').classList.remove('composing');
  }

  function discardCompose() {
    if (!state.compose) return;
    if (state.compose.sending) return;
    if (composeDirty() && !window.confirm('Discard this message?')) return;
    closeComposeNow();
  }

  function renderComposeAttachments() {
    const box = $('compose-attachments');
    box.textContent = '';
    const c = state.compose;
    if (!c) return;
    c.attachments.forEach((f, i) => {
      const chip = el('span', 'chip');
      chip.appendChild(icon('clip'));
      chip.appendChild(el('span', 'chip-name', f.name || f.path));
      if (f.size) chip.appendChild(el('span', 'chip-size', formatSize(f.size)));
      const x = el('button', 'chip-remove');
      x.type = 'button';
      x.setAttribute('aria-label', 'Remove ' + (f.name || 'attachment'));
      x.appendChild(icon('x'));
      x.addEventListener('click', () => { c.attachments.splice(i, 1); renderComposeAttachments(); });
      chip.appendChild(x);
      box.appendChild(chip);
    });
  }

  async function onAttach() {
    const c = state.compose;
    if (!c) return;
    const r = await call('pickAttachments');
    if (state.compose !== c) return;
    if (!r.ok) return toast(errText(r), { error: true });
    const have = new Set(c.attachments.map((f) => f.path));
    for (const f of r.files || []) if (f && f.path && !have.has(f.path)) c.attachments.push(f);
    renderComposeAttachments();
  }

  async function onSend(e) {
    e.preventDefault();
    const c = state.compose;
    if (!c || c.sending) return;
    const err = $('compose-error');
    const to = $('compose-to').value.trim();
    if (!to) {
      err.textContent = 'Add at least one recipient.';
      err.hidden = false;
      $('compose-to').focus();
      return;
    }
    err.hidden = true;
    c.sending = true;
    const sendBtn = $('compose-send');
    sendBtn.disabled = true;
    sendBtn.lastChild.textContent = ' Sending…';
    cancelSuggestion();
    const quote = $('compose-quote').textContent.replace(/\s+$/, '');
    const own = bodyText();
    const args = {
      to,
      cc: $('compose-cc').value.trim(),
      bcc: $('compose-bcc').value.trim(),
      subject: $('compose-subject').value,
      body: own + (quote ? '\n\n' + quote : ''),
      html: '<div dir="ltr">' + bodyHtml() + '</div>' + (quote ? '<br>' + quoteToHtml(quote) : ''),
      attachments: c.attachments.map((f) => ({ path: f.path })),
    };
    if (c.threadId) args.threadId = c.threadId;
    if (c.inReplyTo) args.inReplyTo = c.inReplyTo;
    if (c.references) args.references = c.references;
    const r = await call('send', args);
    sendBtn.lastChild.textContent = ' Send';
    if (state.compose !== c) return;
    c.sending = false;
    sendBtn.disabled = false;
    if (!r.ok) {
      err.textContent = errText(r);
      err.hidden = false;
      return;
    }
    rememberRecipients(args.to, args.cc, args.bcc);
    closeComposeNow();
    toast('Sent');
    if (c.threadId && state.openId === c.threadId) openThread(c.threadId, { quiet: true });
    refreshListQuietly();
  }

  function quoteText(text) {
    return String(text || '').split(/\r?\n/).map((l) => '> ' + l).join('\n');
  }

  function prefixSubject(prefix, subject, re) {
    const s = String(subject || '').trim();
    return re.test(s) ? s : prefix + s;
  }

  function senderLabel(m) {
    const name = fromOf(m.from);
    if (m.fromEmail && m.fromEmail.toLowerCase() !== name.toLowerCase()) return name + ' <' + m.fromEmail + '>';
    return name;
  }

  function startReply(mode, extra = {}) {
    const t = state.openThread;
    if (!t || !t.messages.length) return;
    const m = t.messages[t.messages.length - 1];
    const me = String(state.email || '').toLowerCase();
    const fromMe = !!me && String(m.fromEmail || '').toLowerCase() === me;
    const subject = m.subject || t.subject || '';
    const text = messageText(m);

    if (mode === 'forward') {
      const body = '\n\n---------- Forwarded message ---------\n' +
        'From: ' + senderLabel(m) + '\n' +
        'Date: ' + longDate(m.date) + '\n' +
        'Subject: ' + subjectOf(subject) + '\n' +
        'To: ' + (m.to || '') + '\n' +
        (m.cc ? 'Cc: ' + m.cc + '\n' : '') +
        '\n' + text;
      openCompose({ mode, subject: prefixSubject('Fwd: ', subject, /^(fwd?|fw):/i), body, thread: threadContext(t) });
      return;
    }

    let to;
    if (mode === 'replyAll') {
      const tokens = [m.fromEmail || m.from].concat(splitAddresses(m.to), splitAddresses(m.cc)).filter(Boolean);
      to = dedupeAddresses(tokens, [me]);
      if (!to.length && fromMe) to = dedupeAddresses(splitAddresses(m.to), []);
    } else if (fromMe) {
      // Replying to my own last message: send to its recipients.
      to = dedupeAddresses(splitAddresses(m.to), [me]);
    } else {
      to = m.fromEmail ? [m.fromEmail] : [];
    }
    const body = '\n\nOn ' + longDate(m.date) + ', ' + senderLabel(m) + ' wrote:\n' + quoteText(text);
    const mid = m.messageIdHeader || '';
    const prefill = extra.prefill ? String(extra.prefill) : '';
    openCompose({
      mode,
      to: to.join(', '),
      subject: prefixSubject('Re: ', subject, /^re:/i),
      body: prefill + body,
      initialBody: body,
      cursorAt: prefill.length,
      thread: threadContext(t),
      threadId: t.id,
      inReplyTo: mid || null,
      references: mid ? (m.references ? m.references + ' ' : '') + mid : (m.references || null),
    });
  }

  // ---------------------------------------------------------------------------
  // AI writing (Help me write, Refine, smart replies, summaries)
  // ---------------------------------------------------------------------------

  const REFINE_STYLES = [
    { style: 'polish', label: 'Polish', done: 'Polished' },
    { style: 'formal', label: 'Formalize', done: 'Made formal' },
    { style: 'casual', label: 'Make casual', done: 'Made casual' },
    { style: 'shorter', label: 'Shorten', done: 'Shortened' },
    { style: 'longer', label: 'Elaborate', done: 'Elaborated' },
    { style: 'proofread', label: 'Proofread', done: 'Proofread' },
    { style: 'bullets', label: 'Bullet points', done: 'Made bullet points' },
  ];

  // Plain-text conversation context for the AI: last 10 messages, each at most 4000 chars.
  function threadContext(t) {
    if (!t || !Array.isArray(t.messages) || !t.messages.length) return null;
    return {
      subject: subjectOf(t.subject || (t.messages[0] && t.messages[0].subject)),
      messages: t.messages.slice(-10).map((m) => ({
        from: senderLabel(m),
        date: longDate(m.date),
        text: messageText(m).slice(0, 4000),
      })),
    };
  }

  function checkAiStatus() {
    if (state.ai.checking) return state.ai.checking;
    const p = call('aiStatus').then((r) => {
      const was = state.ai.configured;
      state.ai.configured = !!(r && r.ok && r.configured);
      if (was !== state.ai.configured) onAiStatusChanged();
      return state.ai.configured;
    }).finally(() => { state.ai.checking = null; });
    state.ai.checking = p;
    return p;
  }

  function markAiNotConfigured() {
    if (state.ai.configured === false) return;
    state.ai.configured = false;
    onAiStatusChanged();
  }

  function onAiStatusChanged() {
    updateSmartButton();
    const c = state.compose;
    if (c && !$('ai-panel').hidden && !c.ai.busy) {
      // Panel open: show the right view for the new status.
      if (state.ai.configured && c.ai.mode === 'setup') renderAiPanel(defaultAiMode());
      else if (!state.ai.configured && c.ai.mode !== 'setup') renderAiPanel('setup');
    }
    const t = state.openThread;
    if (t && state.ai.configured) loadSmartReplies(t);
    if (t) {
      const cache = aiCacheFor(t);
      if (cache.summaryOpen && cache.summary && cache.summary.needsKey && state.ai.configured) {
        cache.summary = null;
        summarizeOpen();
      }
    }
  }

  function aiCacheFor(t) {
    const key = t.id + ':' + (t.messages ? t.messages.length : 0);
    let c = state.aiThreads.get(key);
    if (!c) {
      c = { replies: null, repliesLoading: false, summary: null, summaryOpen: false };
      state.aiThreads.set(key, c);
    }
    return c;
  }

  // ---- Compose body: the user's own text vs the quoted part ---------------

  // The text the user writes (the quoted / forwarded part lives in #compose-quote).
  function composeOwnText() {
    return bodyText().trim();
  }

  function setComposeOwnText(text) {
    const body = bodyEl();
    setBodyText(String(text || '').replace(/\s+$/, ''));
    body.focus();
    placeCaretAtEnd(body);
    body.scrollTop = 0;
    updateAiButton();
  }

  function composeFields() {
    return {
      to: $('compose-to').value.trim(),
      cc: $('compose-cc').value.trim(),
      bcc: $('compose-bcc').value.trim(),
      subject: $('compose-subject').value,
      body: (() => { const q = $('compose-quote').textContent.replace(/\s+$/, ''); return bodyText() + (q ? '\n\n' + q : ''); })(),
    };
  }

  function updateAiButton() {
    const c = state.compose;
    const btn = $('compose-ai');
    const label = $('compose-ai-label');
    if (!c) return;
    const busy = c.ai.busy;
    btn.classList.toggle('busy', busy);
    btn.disabled = busy;
    btn.setAttribute('aria-busy', String(busy));
    label.textContent = busy ? 'Writing…' : composeOwnText() ? 'Refine' : 'Help me write';
    btn.setAttribute('aria-expanded', String(!$('ai-panel').hidden));
  }

  function defaultAiMode() {
    if (state.ai.configured === false) return 'setup';
    return composeOwnText() ? 'refine' : 'write';
  }

  async function onAiButton() {
    const c = state.compose;
    if (!c || c.ai.busy) return;
    if (!$('ai-panel').hidden) { closeAiPanel(); return; }
    if (state.ai.configured !== true) await checkAiStatus();
    if (state.compose !== c) return;
    renderAiPanel(defaultAiMode());
  }

  // ---- Panel -----------------------------------------------------------------

  function closeAiPanel(silent) {
    const panel = $('ai-panel');
    const wasOpen = !panel.hidden;
    panel.hidden = true;
    panel.textContent = '';
    const c = state.compose;
    if (c) c.ai.mode = null;
    $('compose-ai').setAttribute('aria-expanded', 'false');
    if (wasOpen && !silent && c) $('compose-ai').focus();
  }

  function escapeAiPanel() {
    const c = state.compose;
    if (c && c.ai.busy) { cancelAi(); return; }
    closeAiPanel();
  }

  function onAiPanelKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      escapeAiPanel();
      return;
    }
    // Arrow keys move between menu items.
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...$('ai-panel').querySelectorAll('.ai-item')];
      const i = items.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      const next = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
      next.focus();
    }
  }

  function onAiOutsideClick(e) {
    const panel = $('ai-panel');
    if (panel.hidden) return;
    const c = state.compose;
    if (c && c.ai.busy) return;
    if (panel.contains(e.target) || $('compose-ai').contains(e.target)) return;
    closeAiPanel(true);
  }

  function aiPanelHead(title) {
    const head = el('div', 'ai-head');
    head.appendChild(icon('sparkle'));
    head.appendChild(el('span', 'ai-title', title));
    const x = iconButton('x', 'Close', () => escapeAiPanel());
    x.classList.add('ai-close');
    head.appendChild(x);
    return head;
  }

  function aiPrompt(placeholder, buttonLabel, onSubmit) {
    const wrap = el('div', 'ai-prompt');
    const ta = el('textarea', 'ai-input');
    ta.id = 'ai-input';
    ta.rows = 3;
    ta.placeholder = placeholder;
    ta.setAttribute('aria-label', placeholder);
    const submit = () => {
      const v = ta.value.trim();
      if (!v) { ta.focus(); return; }
      onSubmit(v);
    };
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
    });
    wrap.appendChild(ta);
    const row = el('div', 'ai-prompt-row');
    row.appendChild(el('span', 'ai-hint', 'Enter to send · ⇧Enter new line · Esc to close'));
    const go = textButton(null, buttonLabel, submit, 'btn-primary btn-small ai-submit');
    go.id = 'ai-submit';
    row.appendChild(go);
    wrap.appendChild(row);
    return { wrap, input: ta };
  }

  function renderAiPanel(mode, opts = {}) {
    const c = state.compose;
    if (!c) return;
    const panel = $('ai-panel');
    panel.textContent = '';
    panel.dataset.mode = mode;
    c.ai.mode = mode;
    let focusEl = null;

    if (mode === 'setup') {
      panel.appendChild(aiPanelHead('Turn on AI writing'));
      panel.appendChild(el('p', 'ai-text', 'Add your Claude key in Roost Settings. Then Help me write, Refine, smart replies and summaries work right here.'));
      const actions = el('div', 'ai-actions');
      const settings = textButton(null, 'Open Roost Settings', async () => {
        const r = await call('openAiSettings');
        if (!r.ok) toast(errText(r), { error: true });
      }, 'btn-primary btn-small');
      settings.id = 'ai-open-settings';
      actions.appendChild(settings);
      const gm = textButton('external', 'Use Gmail’s own AI', () => openComposeInGmail(), 'btn-small');
      gm.id = 'ai-use-gmail';
      gm.title = 'Opens Gmail in your browser with this draft. Google’s Gemini “Help me write” is there.';
      actions.appendChild(gm);
      panel.appendChild(actions);
      panel.appendChild(el('p', 'ai-note', 'Gmail’s own AI opens Gmail in your browser.'));
      focusEl = settings;
    } else if (mode === 'working') {
      panel.appendChild(aiPanelHead(opts.title || 'Help me write'));
      const row = el('div', 'ai-working');
      row.setAttribute('role', 'status');
      row.appendChild(el('div', 'spinner'));
      row.appendChild(el('span', null, opts.text || 'Writing…'));
      row.appendChild(el('span', 'spacer'));
      const cancel = textButton(null, 'Cancel', () => cancelAi(), 'btn-small');
      cancel.id = 'ai-cancel';
      row.appendChild(cancel);
      panel.appendChild(row);
      focusEl = cancel;
    } else if (mode === 'refine') {
      panel.appendChild(aiPanelHead('Refine'));
      const menu = el('div', 'ai-menu');
      menu.setAttribute('role', 'menu');
      for (const s of REFINE_STYLES) {
        const b = el('button', 'ai-item', s.label);
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.dataset.style = s.style;
        b.addEventListener('click', () => runAi('rewrite', { style: s.style }, { title: s.label, done: s.done }));
        menu.appendChild(b);
      }
      menu.appendChild(el('div', 'ai-sep'));
      const subj = el('button', 'ai-item', 'Suggest subject');
      subj.type = 'button';
      subj.setAttribute('role', 'menuitem');
      subj.dataset.task = 'subject';
      subj.addEventListener('click', () => runAi('subject', {}, { title: 'Suggest subject', text: 'Thinking…' }));
      menu.appendChild(subj);
      panel.appendChild(menu);
      const p = aiPrompt('Or tell AI what to change…', 'Update', (prompt) => runAi('write', { prompt }, { title: 'Help me write', done: 'Draft updated' }));
      panel.appendChild(p.wrap);
      focusEl = menu.firstChild;
    } else {
      panel.appendChild(aiPanelHead('Help me write'));
      const p = aiPrompt(c.thread ? 'Describe your reply, e.g. “Say yes and suggest Tuesday”' : 'Describe your email, e.g. “Invite the team to lunch on Friday”',
        'Create', (prompt) => runAi('write', { prompt }, { title: 'Help me write', done: 'Draft written' }));
      if (opts.prompt) p.input.value = opts.prompt;
      panel.appendChild(p.wrap);
      focusEl = p.input;
    }

    if (opts.error) {
      const err = el('p', 'form-error ai-error', opts.error);
      err.setAttribute('role', 'alert');
      panel.appendChild(err);
    }
    panel.hidden = false;
    $('compose-ai').setAttribute('aria-expanded', 'true');
    if (focusEl) focusEl.focus();
  }

  function setAiBusy(c, on) {
    c.ai.busy = on;
    if (on) cancelSuggestion();
    bodyEl().contentEditable = on ? 'false' : 'true';
    $('compose-send').disabled = on || c.sending;
    updateAiButton();
  }

  async function runAi(task, extra, ui = {}) {
    const c = state.compose;
    if (!c || c.ai.busy) return;
    const own = composeOwnText();
    const args = Object.assign({ task }, extra);
    if (task === 'rewrite' || task === 'subject') {
      if (!own) { renderAiPanel('write', { error: 'Write something first.' }); return; }
      args.draft = own;
    } else if (own) args.draft = own;
    const f = composeFields();
    if (f.to) args.to = f.to;
    if (f.subject.trim()) args.subject = f.subject.trim();
    if (c.thread) args.thread = c.thread;

    const backMode = c.ai.mode && c.ai.mode !== 'working' ? c.ai.mode : defaultAiMode();
    const seq = ++c.ai.seq;
    c.ai.backMode = backMode;
    c.ai.backPrompt = extra.prompt || '';
    setAiBusy(c, true);
    renderAiPanel('working', { title: ui.title, text: ui.text });

    const r = await call('ai', args);
    if (state.compose !== c || seq !== c.ai.seq) return; // closed or cancelled: ignore the late result
    setAiBusy(c, false);

    if (!r.ok) {
      if (r.needsAiKey) { markAiNotConfigured(); renderAiPanel('setup'); return; }
      renderAiPanel(backMode, { error: errText(r), prompt: extra.prompt });
      return;
    }
    const text = String(r.text || '').trim();
    if (!text) { renderAiPanel(backMode, { error: 'The AI sent back an empty answer. Try again.', prompt: extra.prompt }); return; }

    if (task === 'subject') {
      const subject = text.split(/\r?\n/)[0].replace(/^subject:\s*/i, '').replace(/^["“]|["”]$/g, '').trim();
      const cur = $('compose-subject').value.trim();
      closeAiPanel();
      if (!cur || cur === subject || window.confirm('Replace the subject with “' + subject + '”?')) {
        const prev = $('compose-subject').value;
        $('compose-subject').value = subject;
        toast('Subject added', {
          action: 'Undo',
          onAction: () => { if (state.compose === c) $('compose-subject').value = prev; },
        });
      }
      return;
    }

    const prevBody = bodyEl().innerHTML;
    setComposeOwnText(text);
    closeAiPanel(true);
    toast(ui.done || 'Done', {
      action: 'Undo',
      onAction: () => {
        if (state.compose !== c) return;
        const body = bodyEl();
        body.innerHTML = prevBody;
        body.focus();
        placeCaretAtEnd(body);
        updateAiButton();
      },
    });
  }

  function cancelAi() {
    const c = state.compose;
    if (!c || !c.ai.busy) return;
    c.ai.seq++;
    setAiBusy(c, false);
    renderAiPanel(c.ai.backMode || defaultAiMode(), { prompt: c.ai.backPrompt });
  }

  async function openComposeInGmail() {
    if (!state.compose) return;
    const r = await call('openInGmail', composeFields());
    if (r.ok) toast('Opened this draft in Gmail in your browser');
    else toast(errText(r), { error: true });
  }

  // ---- Reader: smart replies + summary ------------------------------------

  function loadSmartReplies(t) {
    if (!t || !t.messages || !t.messages.length) return;
    if (state.ai.configured !== true) return; // checked again when the status arrives
    const last = t.messages[t.messages.length - 1];
    const me = String(state.email || '').toLowerCase();
    if (me && String(last.fromEmail || '').toLowerCase() === me) return; // my own last message: nothing to answer
    const cache = aiCacheFor(t);
    const fill = () => {
      if (!state.openThread || state.openThread.id !== t.id) return;
      const holder = $('reader').querySelector('.smart-replies');
      if (holder) fillSmartReplies(holder, cache.replies || []);
    };
    if (cache.replies) { fill(); return; }
    if (cache.repliesLoading) return;
    cache.repliesLoading = true;
    call('ai', { task: 'replies', thread: threadContext(t) }).then((r) => {
      cache.repliesLoading = false;
      if (r && r.needsAiKey) markAiNotConfigured();
      const list = r && r.ok && Array.isArray(r.replies) ? r.replies : [];
      cache.replies = list.map((x) => String(x == null ? '' : x).trim()).filter(Boolean).slice(0, 3);
      fill();
    });
  }

  function fillSmartReplies(holder, replies) {
    holder.textContent = '';
    if (!replies.length) { holder.hidden = true; return; }
    for (const text of replies) {
      const b = el('button', 'smart-reply', text);
      b.type = 'button';
      b.title = 'Reply with “' + text + '”';
      b.addEventListener('click', () => startReply('reply', { prefill: text }));
      holder.appendChild(b);
    }
    holder.hidden = false;
  }

  async function summarizeOpen() {
    const t = state.openThread;
    if (!t || !t.messages.length) return;
    const cache = aiCacheFor(t);
    if (cache.summaryOpen && cache.summary && !cache.summary.error && !cache.summary.needsKey) {
      // Already showing: bring it into view.
      const card = $('reader').querySelector('.ai-summary');
      if (card) { card.scrollIntoView({ block: 'nearest' }); return; }
    }
    cache.summaryOpen = true;
    if (state.ai.configured !== true) await checkAiStatus();
    if (state.ai.configured !== true) {
      cache.summary = { needsKey: true };
      renderSummaryCard(state.openThread);
      return;
    }
    if (cache.summary && cache.summary.loading) return;
    if (cache.summary && cache.summary.text) { renderSummaryCard(state.openThread); return; }
    cache.summary = { loading: true };
    renderSummaryCard(state.openThread);
    const r = await call('ai', { task: 'summarize', thread: threadContext(t) });
    if (r.needsAiKey) { markAiNotConfigured(); cache.summary = { needsKey: true }; }
    else if (!r.ok) cache.summary = { error: errText(r) };
    else if (!String(r.text || '').trim()) cache.summary = { error: 'The AI sent back an empty summary.' };
    else cache.summary = { text: String(r.text).trim() };
    if (state.openThread && state.openThread.id === t.id) renderSummaryCard(state.openThread);
  }

  function renderSummaryCard(t) {
    const reader = $('reader');
    const old = reader.querySelector('.ai-summary');
    const cache = t && t.messages ? aiCacheFor(t) : null;
    if (!cache || !cache.summaryOpen || !cache.summary) { if (old) old.remove(); return; }
    const s = cache.summary;
    const card = el('section', 'ai-summary');
    card.setAttribute('aria-label', 'Summary');
    const head = el('div', 'ai-head');
    head.appendChild(icon('sparkle'));
    head.appendChild(el('span', 'ai-title', 'Summary'));
    const x = iconButton('x', 'Close summary', () => { cache.summaryOpen = false; card.remove(); });
    x.classList.add('ai-close');
    head.appendChild(x);
    card.appendChild(head);
    const body = el('div', 'ai-summary-body');
    if (s.loading) {
      body.setAttribute('role', 'status');
      const row = el('div', 'ai-working');
      row.appendChild(el('div', 'spinner'));
      row.appendChild(el('span', null, 'Summarizing…'));
      body.appendChild(row);
    } else if (s.needsKey) {
      body.appendChild(el('p', 'ai-text', 'Turn on AI writing: add your Claude key in Roost Settings.'));
      body.appendChild(textButton(null, 'Open Roost Settings', async () => {
        const r = await call('openAiSettings');
        if (!r.ok) toast(errText(r), { error: true });
      }, 'btn-primary btn-small'));
    } else if (s.error) {
      const err = el('p', 'form-error', s.error);
      err.setAttribute('role', 'alert');
      body.appendChild(err);
      body.appendChild(textButton(null, 'Try again', () => { cache.summary = null; summarizeOpen(); }, 'btn-small'));
    } else {
      let ul = null;
      for (const raw of s.text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) { ul = null; continue; }
        const m = /^(?:[-*•]\s+)(.*)$/.exec(line);
        if (m) {
          if (!ul) { ul = el('ul', 'ai-bullets'); body.appendChild(ul); }
          ul.appendChild(el('li', null, m[1]));
        } else {
          ul = null;
          body.appendChild(el('p', 'ai-text', line));
        }
      }
    }
    card.appendChild(body);
    if (old) old.replaceWith(card);
    else {
      const head2 = reader.querySelector('.thread-head');
      if (head2) head2.after(card);
      else reader.prepend(card);
    }
  }

  // ---------------------------------------------------------------------------
  // Unsubscribe
  // ---------------------------------------------------------------------------

  // Senders you unsubscribed from (per Gmail account), so the button does not come back on their older emails.
  function unsubKey() { return 'roost.unsubscribed.' + (state.email || ''); }
  function unsubscribedSet() {
    if (!state.unsubscribed || state.unsubscribedKey !== unsubKey()) {
      state.unsubscribedKey = unsubKey();
      let list = [];
      try { list = JSON.parse(localStorage.getItem(unsubKey()) || '[]'); } catch { /* storage off */ }
      state.unsubscribed = new Set(Array.isArray(list) ? list : []);
    }
    return state.unsubscribed;
  }
  function isUnsubscribed(email) { return !!email && unsubscribedSet().has(String(email).toLowerCase()); }
  function markUnsubscribed(email) {
    if (!email) return;
    const s = unsubscribedSet();
    s.add(String(email).toLowerCase());
    try { localStorage.setItem(unsubKey(), JSON.stringify([...s].slice(-2000))); } catch { /* storage off */ }
  }

  // Sender of the newest message in an open thread.
  function threadSender(thread) {
    const msgs = (thread && thread.messages) || [];
    const m = msgs[msgs.length - 1] || {};
    const row = state.threads.find((x) => x.id === (thread && thread.id));
    return { name: m.from || (row && row.from) || '', email: m.fromEmail || (row && row.fromEmail) || '' };
  }

  // One click: Roost uses the email's own unsubscribe way (one-click, an email to the list, or the web page).
  async function unsubscribeThread(id, btn) {
    if (state.unsubBusy) return;
    state.unsubBusy = true;
    if (btn) { btn.disabled = true; btn.classList.add('busy'); }
    const row = state.threads.find((x) => x.id === id);
    toast('Unsubscribing from ' + fromOf(row ? row.from : threadSender(state.openThread).name) + '…');
    const r = await call('unsubscribe', { id });
    state.unsubBusy = false;
    if (!r.ok) {
      if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
      return toast(errText(r), { error: true });
    }
    const who = fromOf(r.from);
    if (r.done) markUnsubscribed(r.fromEmail || (row && row.fromEmail));
    const inInbox = row ? (row.labelIds || []).includes('INBOX') : state.openThread && threadInInbox(state.openThread);
    const text = r.method === 'web' ? 'Opened ' + who + '’s unsubscribe page in your browser' : 'Unsubscribed from ' + who;
    if (r.done) {
      for (const t of state.threads) if (isUnsubscribed(t.fromEmail)) updateRow(t.id);
      if (state.openThread) rerenderToolbar();
    } else if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
    toast(text, inInbox ? { action: 'Archive', onAction: () => (state.openThread && state.openThread.id === id ? archiveOpen() : archiveIds([id])) } : {});
  }

  // ---------------------------------------------------------------------------
  // Toasts
  // ---------------------------------------------------------------------------

  function toast(text, opts = {}) {
    const box = $('toasts');
    box.textContent = '';
    clearTimeout(state.toastTimer);
    const t = el('div', 'toast' + (opts.error ? ' error' : ''));
    t.setAttribute('role', opts.error ? 'alert' : 'status');
    t.appendChild(el('span', 'toast-text', text));
    if (opts.action) {
      const b = el('button', 'link-btn', opts.action);
      b.type = 'button';
      b.addEventListener('click', () => { dismissToast(t); opts.onAction && opts.onAction(); });
      t.appendChild(b);
    }
    const x = iconButton('x', 'Dismiss', () => dismissToast(t));
    x.style.width = '24px';
    x.style.height = '24px';
    t.appendChild(x);
    box.appendChild(t);
    state.toastTimer = setTimeout(() => dismissToast(t), opts.error ? 7000 : opts.action ? 6000 : 3000);
  }

  function dismissToast(t) {
    if (!t.isConnected) return;
    t.classList.add('leaving');
    setTimeout(() => t.remove(), 180);
  }

  // ---------------------------------------------------------------------------
  // Keyboard
  // ---------------------------------------------------------------------------

  function onKeyDown(e) {
    if (currentScreen !== 'screen-mail') return;
    if (e.key === 'Escape') {
      if (!$('fmt-pop').hidden) { e.preventDefault(); closeFmtPop(); return; }
      if (sc.ghost) { e.preventDefault(); cancelSuggestion(); return; }
      if (!$('ai-panel').hidden) { e.preventDefault(); escapeAiPanel(); return; }
      if (state.compose) { e.preventDefault(); discardCompose(); return; }
      if ($('screen-mail').classList.contains('drawer-open')) { closeDrawer(); return; }
      if (e.target === $('search-input')) { e.preventDefault(); clearSearch(); return; }
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (isTyping(e.target) || state.compose) return;
    const k = e.key;
    // A handler returns false when it did nothing (no list, no open email, no target). Only real uses count.
    const replyable = () => !!(state.openThread && state.openThread.messages && state.openThread.messages.length);
    const handlers = {
      c: () => openCompose(),
      '/': () => { $('search-input').focus(); $('search-input').select(); },
      j: () => { if (!state.threads.length) return false; moveCursor(1); },
      k: () => { if (!state.threads.length) return false; moveCursor(-1); },
      Enter: () => { if (!state.threads[state.cursor]) return false; openCursor(); },
      o: () => { if (!state.threads[state.cursor]) return false; openCursor(); },
      u: () => { if (!state.openId) return false; closeReader(); },
      e: () => {
        if (state.checked.size) archiveIds([...state.checked]);
        else if (state.openThread) { if (threadInInbox(state.openThread)) archiveOpen(); else return false; }
        else if (state.threads[state.cursor]) archiveIds([state.threads[state.cursor].id]);
        else return false;
      },
      '#': () => {
        if (state.checked.size) trashIds([...state.checked]);
        else if (state.openThread) trashOpen();
        else if (state.threads[state.cursor]) trashIds([state.threads[state.cursor].id]);
        else return false;
      },
      x: () => {
        const t = state.threads[state.cursor] || (state.openId && state.threads[indexOfThread(state.openId)]);
        if (!t) return false;
        toggleChecked(t.id, !state.checked.has(t.id));
      },
      r: () => { if (!replyable()) return false; startReply('reply'); },
      a: () => { if (!replyable()) return false; startReply('replyAll'); },
      f: () => { if (!replyable()) return false; startReply('forward'); },
      s: () => {
        const id = state.openId || (state.threads[state.cursor] && state.threads[state.cursor].id);
        if (!id) return false;
        toggleStar(id);
      },
      U: () => { if (!state.openThread) return false; markOpenUnread(); },
      X: () => {
        const t = state.openThread;
        if (t) { if (!t.unsubscribe || isUnsubscribed(threadSender(t).email)) return false; unsubscribeThread(t.id); return; }
        const row = state.threads[state.cursor];
        if (!row || !row.canUnsubscribe || isUnsubscribed(row.fromEmail)) return false;
        unsubscribeThread(row.id);
      },
      '?': () => call('showShortcuts'),
      '\\': () => { if (!state.openId || onePane()) return false; toggleListCollapsed(); },
      // Next / previous inbox tab (Primary, Promotions …)
      ']': () => { if (!inTabs()) return false; selectCategory(CATEGORIES[(CATEGORIES.findIndex((c) => c.id === state.category) + 1) % CATEGORIES.length].id); },
      '[': () => { if (!inTabs()) return false; selectCategory(CATEGORIES[(CATEGORIES.findIndex((c) => c.id === state.category) + CATEGORIES.length - 1) % CATEGORIES.length].id); },
      F: () => call('searchAll'),
    };
    // Enter on a focused button should click it, not open the cursor thread.
    if (k === 'Enter' && e.target && e.target.tagName === 'BUTTON') return;
    const h = handlers[k];
    if (!h) return;
    e.preventDefault();
    if (h() !== false) noteShortcut(k);
  }

  // Tell Roost a shortcut was used (the shortcut bar drops keys a person knows). Stops after 5 per key.
  const LEARN_KEYS = new Set(['j', 'k', 'e', '#', 'r', 's', 'x', 'c', '/', '[', ']', 'u', 'F']);
  const keyUses = {};
  function noteShortcut(k) {
    if (!LEARN_KEYS.has(k) || (keyUses[k] || 0) >= 5) return;
    keyUses[k] = (keyUses[k] || 0) + 1;
    call('noteShortcut', { key: k });
  }

  // ---------------------------------------------------------------------------
  // Events from main
  // ---------------------------------------------------------------------------

  function onEvent(ev) {
    if (!ev || typeof ev !== 'object') return;
    if (ev.type === 'changed') {
      if (currentScreen === 'screen-mail') { refreshLabels(); refreshListQuietly(); }
    } else if (ev.type === 'view') {
      applyView(ev.view);
      rerenderToolbar();
    } else if (ev.type === 'compose') {
      if (currentScreen === 'screen-mail' && !state.compose) openCompose();
    } else if (ev.type === 'open-thread' && ev.threadId) {
      if (currentScreen !== 'screen-mail') { state.pendingOpen = String(ev.threadId); return; }
      openThreadFromNotification(String(ev.threadId));
    } else if (ev.type === 'ai-status') {
      const was = state.ai.configured;
      state.ai.configured = !!ev.configured;
      if (was !== state.ai.configured) onAiStatusChanged();
    } else if (ev.type === 'auth') {
      if (ev.signedIn) {
        if (currentScreen === 'screen-mail' && ev.email === state.email) return;
        init();
      } else {
        resetMailState();
        init();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------------

  function wire() {
    hydrateIcons(document);
    wireEditor();

    // Setup
    document.querySelectorAll('[data-url]').forEach((b) => {
      b.addEventListener('click', () => openExternal(b.getAttribute('data-url')));
    });
    $('setup-form').addEventListener('submit', onSaveSetup);
    $('reauth-now').addEventListener('click', reauthNow);
    $('reauth-later').addEventListener('click', reauthLater);
    setInterval(() => { if (currentScreen === 'screen-mail') updateReauthBanner(); }, 30 * 60 * 1000);
    $('cat-tabs').addEventListener('scroll', updateTabOverflow, { passive: true });
    window.addEventListener('resize', updateTabOverflow);
    $('cat-more').addEventListener('click', () => $('cat-tabs').scrollBy({ left: Math.max(120, $('cat-tabs').clientWidth * 0.6), behavior: 'smooth' }));
    wireSetupWizard();
    $('setup-cancel').addEventListener('click', () => showSignIn());
    $('loading-retry').addEventListener('click', init);

    // Sign-in
    $('signin-btn').addEventListener('click', onSignIn);
    $('signin-cancel').addEventListener('click', onCancelSignIn);
    $('signin-test-users').addEventListener('click', () => {
      window.gmail.call('openExternal', { url: 'https://console.cloud.google.com/auth/audience' });
    });
    $('signin-change-key').addEventListener('click', () => { state.signInSeq++; showSetup(true); });

    // Mail chrome
    $('compose-btn').addEventListener('click', () => openCompose());
    $('signout-btn').addEventListener('click', onSignOut);
    $('menu-btn').addEventListener('click', openDrawer);
    $('drawer-backdrop').addEventListener('click', closeDrawer);
    $('refresh-btn').addEventListener('click', async () => {
      const b = $('refresh-btn');
      b.classList.add('refresh-spin');
      refreshLabels();
      await refreshListQuietly();
      b.classList.remove('refresh-spin');
    });
    $('search-form').addEventListener('submit', onSearch);
    $('search-input').addEventListener('search', () => { if (!$('search-input').value && state.q) clearSearch(); });

    // Compose
    $('compose-form').addEventListener('submit', onSend);
    $('compose-close').addEventListener('click', discardCompose);
    $('compose-discard').addEventListener('click', discardCompose);
    $('compose-attach').addEventListener('click', onAttach);
    $('compose-ai').addEventListener('click', onAiButton);
    $('compose-gmail').addEventListener('click', () => openComposeInGmail());
    $('compose-body').addEventListener('input', updateAiButton);
    $('ai-panel').addEventListener('keydown', onAiPanelKey);
    document.addEventListener('mousedown', onAiOutsideClick, true);
    // The user may have just added the AI key in Roost Settings.
    window.addEventListener('focus', () => { if (currentScreen === 'screen-mail') checkAiStatus(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && currentScreen === 'screen-mail') checkAiStatus(); });
    $('compose-ccbcc').addEventListener('click', () => {
      const show = $('compose-cc-row').hidden;
      $('compose-cc-row').hidden = !show;
      $('compose-bcc-row').hidden = !show;
      if (show) $('compose-cc').focus();
    });

    document.addEventListener('keydown', onKeyDown);

    if (window.gmail && typeof window.gmail.onEvent === 'function') {
      try { window.gmail.onEvent(onEvent); } catch (_) { /* ignore */ }
    }
  }

  wire();
  init();
})();
