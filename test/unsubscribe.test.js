const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const {
  GmailAccount, CONTRACT, parseListUnsubscribe, parseMailto, findUnsubscribeLink, safeUnsubscribeUrl, unsubscribeWay, summarizeThread, b64url,
} = require('../src/gmail-api');

const hdrs = (o) => Object.entries(o).map(([name, value]) => ({ name, value }));
const htmlBody = (html) => ({ size: html.length, data: b64url(Buffer.from(html)) });

test('reads the List-Unsubscribe header', () => {
  assert.deepStrictEqual(
    parseListUnsubscribe('<mailto:u@list.com?subject=stop>, <https://list.com/u?id=1>', 'List-Unsubscribe=One-Click'),
    { http: 'https://list.com/u?id=1', mailto: 'mailto:u@list.com?subject=stop', oneClick: true },
  );
  assert.deepStrictEqual(parseListUnsubscribe('<https://list.com/u>'), { http: 'https://list.com/u', mailto: null, oneClick: false });
  assert.deepStrictEqual(parseListUnsubscribe('<mailto:u@list.com>', 'List-Unsubscribe=One-Click'), { http: null, mailto: 'mailto:u@list.com', oneClick: false });
  assert.strictEqual(parseListUnsubscribe(''), null);
  assert.strictEqual(parseListUnsubscribe('<javascript:alert(1)>'), null);
});

test('reads a mailto address, and refuses odd ones', () => {
  assert.deepStrictEqual(parseMailto('mailto:u@list.com?subject=stop%20please'), { to: 'u@list.com', subject: 'stop please', body: 'Unsubscribe' });
  assert.deepStrictEqual(parseMailto('mailto:u@list.com'), { to: 'u@list.com', subject: 'Unsubscribe', body: 'Unsubscribe' });
  assert.strictEqual(parseMailto('mailto:a@x.com,b@y.com'), null, 'only one address');
  assert.strictEqual(parseMailto('mailto:notanaddress'), null);
  assert.strictEqual(parseMailto('https://x.com'), null);
  assert.ok(!/\n/.test(parseMailto('mailto:u@list.com?subject=a%0D%0ABcc:%20x@y.com').subject), 'no new lines in the subject');
});

test('finds an unsubscribe link in the email body', () => {
  assert.strictEqual(findUnsubscribeLink('<p><a href="https://x.com/a">Read</a> <a href="https://x.com/u?a=1&amp;b=2">Unsubscribe</a></p>'), 'https://x.com/u?a=1&b=2');
  assert.strictEqual(findUnsubscribeLink('<a href="https://x.com/optout/9"><span>click here</span></a>'), 'https://x.com/optout/9');
  assert.strictEqual(findUnsubscribeLink('<a href="https://x.com/manage">Manage your subscription</a>'), 'https://x.com/manage');
  assert.strictEqual(findUnsubscribeLink('<a href="javascript:x">Unsubscribe</a>'), null);
  assert.strictEqual(findUnsubscribeLink('<p>Hello</p>'), null);
  assert.strictEqual(findUnsubscribeLink(null), null);
});

test('one-click POST goes only to public https addresses', () => {
  assert.ok(safeUnsubscribeUrl('https://list.example.com/u'));
  for (const bad of ['http://list.example.com/u', 'https://localhost/u', 'https://127.0.0.1/u', 'https://192.168.1.1/u', 'https://10.0.0.5/u',
    'https://172.20.0.1/u', 'https://router.local/u', 'https://[::1]/u', 'https://intranet/u', 'https://user:pw@list.example.com/u', 'ftp://x.com/u', 'nonsense']) {
    assert.ok(!safeUnsubscribeUrl(bad), bad);
  }
  assert.ok(safeUnsubscribeUrl('http://127.0.0.1:9/u', { allowLocal: true }), 'tests may use the local fake server');
});

test('picks the best way: one-click, then email, then web page', () => {
  assert.strictEqual(unsubscribeWay(parseListUnsubscribe('<mailto:u@l.com>, <https://l.com/u>', 'List-Unsubscribe=One-Click'), []).kind, 'one-click');
  assert.strictEqual(unsubscribeWay(parseListUnsubscribe('<mailto:u@l.com>, <https://l.com/u>'), []).kind, 'email');
  assert.strictEqual(unsubscribeWay(parseListUnsubscribe('<https://l.com/u>'), []).kind, 'web');
  const fromBody = unsubscribeWay(null, [{ html: '<a href="https://l.com/bye">Unsubscribe</a>' }]);
  assert.deepStrictEqual(fromBody, { kind: 'web', oneClick: null, mailto: null, web: 'https://l.com/bye' });
  assert.strictEqual(unsubscribeWay(null, [{ html: '<p>hi</p>' }]), null);
});

test('list summaries say if a thread can be unsubscribed', () => {
  const t = (h) => ({ id: 't', messages: [{ id: 'm', labelIds: ['INBOX'], payload: { headers: hdrs({ From: 'News <n@x.com>', Subject: 'Hi', ...h }) } }] });
  assert.strictEqual(summarizeThread(t({ 'List-Unsubscribe': '<https://x.com/u>' })).canUnsubscribe, true);
  assert.strictEqual(summarizeThread(t({})).canUnsubscribe, false);
  assert.ok(CONTRACT.includes('unsubscribe'));
});

// A GmailAccount with a fake api(): the thread comes from `thread`, sends are recorded.
function account(thread) {
  const sent = [];
  const opened = [];
  const self = Object.create(GmailAccount.prototype);
  Object.assign(self, {
    fetchTimeoutMs: 5000,
    allowLocalUnsubscribe: true,
    deps: { openExternal: (u) => opened.push(u) },
    api: async (_m, p) => { assert.match(p, /\/threads\//); return thread; },
    send: async (o) => { sent.push(o); return { id: 'sent1' }; },
  });
  return { self, sent, opened };
}

test('one-click: POSTs List-Unsubscribe=One-Click with no cookies', async (t) => {
  const got = [];
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => { got.push({ method: req.method, url: req.url, body, type: req.headers['content-type'], cookie: req.headers.cookie }); res.end('ok'); });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const url = `http://127.0.0.1:${srv.address().port}/u?id=7`;
  const { self, sent } = account({
    id: 'T',
    messages: [{
      id: 'm',
      payload: {
        mimeType: 'text/html',
        headers: hdrs({ From: 'Daily News <news@x.com>', 'List-Unsubscribe': `<mailto:u@x.com>, <${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }),
        body: htmlBody('<p>hi</p>'),
      },
    }],
  });
  const r = await self.unsubscribe({ id: 'T' });
  assert.deepStrictEqual(r, { method: 'one-click', done: true, from: 'Daily News', fromEmail: 'news@x.com' });
  assert.strictEqual(got.length, 1);
  assert.deepStrictEqual([got[0].method, got[0].url, got[0].body, got[0].type, got[0].cookie], ['POST', '/u?id=7', 'List-Unsubscribe=One-Click', 'application/x-www-form-urlencoded', undefined]);
  assert.strictEqual(sent.length, 0);
});

test('one-click to a local address is refused: Roost sends an email instead', async () => {
  const { self, sent } = account({
    id: 'T',
    messages: [{ id: 'm', payload: { headers: hdrs({ From: 'n@x.com', 'List-Unsubscribe': '<mailto:stop@x.com?subject=bye>, <https://192.168.0.1/u>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }) } }],
  });
  self.allowLocalUnsubscribe = false;
  const r = await self.unsubscribe({ id: 'T' });
  assert.strictEqual(r.method, 'email');
  assert.deepStrictEqual(sent, [{ to: 'stop@x.com', subject: 'bye', body: 'Unsubscribe' }]);
});

test('no header: opens the link from the email body in the browser', async () => {
  const { self, opened, sent } = account({
    id: 'T',
    messages: [{ id: 'm', payload: { mimeType: 'text/html', headers: hdrs({ From: 'Shop <s@shop.com>' }), body: htmlBody('<a href="https://shop.com/unsubscribe?u=1">Unsubscribe</a>') } }],
  });
  const r = await self.unsubscribe({ id: 'T' });
  assert.deepStrictEqual(r, { method: 'web', done: false, from: 'Shop', fromEmail: 's@shop.com' });
  assert.deepStrictEqual(opened, ['https://shop.com/unsubscribe?u=1']);
  assert.strictEqual(sent.length, 0);
});

test('no way to unsubscribe: a clear error', async () => {
  const { self } = account({ id: 'T', messages: [{ id: 'm', payload: { mimeType: 'text/html', headers: hdrs({ From: 'a@b.com' }), body: htmlBody('<p>hi</p>') } }] });
  await assert.rejects(self.unsubscribe({ id: 'T' }), /no unsubscribe link/);
  await assert.rejects(self.unsubscribe({}), /No email chosen/);
});
