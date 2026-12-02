// One Google sign-in for many Roost apps: Gmail's sign-in can carry Calendar, and a shared
// Chrome profile opens each app's own window.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startFakeGmail } = require('./fake-gmail-server');

async function setup(t) {
  const srv = await startFakeGmail();
  t.after(() => srv.close());
  // ENDPOINTS are read when gmail-api loads: set them first, then load a fresh copy.
  process.env.ROOST_GOOGLE_AUTH_URL = `${srv.url}/o/oauth2/v2/auth`;
  process.env.ROOST_GOOGLE_TOKEN_URL = `${srv.url}/token`;
  process.env.ROOST_GOOGLE_REVOKE_URL = `${srv.url}/revoke`;
  process.env.ROOST_GMAIL_API_BASE = srv.url;
  process.env.ROOST_CALENDAR_API_BASE = srv.url;
  for (const m of ['../src/gmail-api', '../src/google-calendar']) delete require.cache[require.resolve(m)];
  const gmailApi = require('../src/gmail-api');
  const { CalendarAccount } = require('../src/google-calendar');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roost-shared-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new gmailApi.GmailStore(path.join(dir, 'a.json'), null);
  store.setClient('123-abc.apps.googleusercontent.com', 'GOCSPX-test');
  return { srv, store, gmailApi, CalendarAccount };
}

test('Gmail sign-in asks for Calendar too, opens where Roost says, and reports what Google gave', async (t) => {
  const { store, gmailApi } = await setup(t);
  const opened = [];
  const deps = {
    openExternal: () => assert.fail('the sign-in page must go through openSignIn'),
    openSignIn: (url, who) => { opened.push({ url, who }); fetch(url).catch(() => {}); },
    extraScopes: () => [gmailApi.CALENDAR_SCOPE],
  };
  const acc = new gmailApi.GmailAccount({ serviceId: 'gmail1', store, deps });
  let info = null;
  acc.on('signed-in', (x) => { info = x; });
  const r = await acc.signIn();
  acc.stopPolling();
  assert.equal(r.email, 'test.user@example.com');
  assert.equal(opened.length, 1);
  assert.equal(opened[0].who.serviceId, 'gmail1');
  const scope = new URL(opened[0].url).searchParams.get('scope').split(' ');
  assert.deepEqual(scope.sort(), [gmailApi.CALENDAR_SCOPE, gmailApi.SCOPE].sort());
  assert.ok(info && info.scopes.includes(gmailApi.CALENDAR_SCOPE), 'Google gave Calendar');
  assert.equal(info.refreshToken, store.getAccount('gmail1').refreshToken);
});

test('Calendar uses the Gmail sign-in, and its sign-out does not end Gmail', async (t) => {
  const { store, gmailApi, CalendarAccount } = await setup(t);
  const deps = { openSignIn: (url) => { fetch(url).catch(() => {}); }, extraScopes: () => [gmailApi.CALENDAR_SCOPE] };
  const gmail = new gmailApi.GmailAccount({ serviceId: 'gmail1', store, deps });
  let shared = null;
  gmail.on('signed-in', (x) => { shared = x; });
  await gmail.signIn();
  gmail.stopPolling();

  // What main.js does with the 'signed-in' event:
  const cal = new CalendarAccount({ serviceId: 'cal1|test.user@example.com', store, deps, expectEmail: 'test.user@example.com' });
  let auth = null;
  cal.on('auth', (st) => { auth = st; });
  store.setAccount('cal1|test.user@example.com', { email: shared.email, refreshToken: shared.refreshToken });
  cal.adoptSignIn();
  cal.stopPolling();
  assert.ok(auth && auth.signedIn && auth.email === 'test.user@example.com', 'Calendar is signed in with no sign-in of its own');
  assert.ok(store.tokenShared('cal1|test.user@example.com', shared.refreshToken));
  assert.ok(await cal.accessToken(), 'Calendar can get an access key');

  await cal.signOut();
  assert.equal(store.tokenShared('gmail1', shared.refreshToken), false);
  assert.ok(await gmail.accessToken(true), 'Gmail still works: the shared sign-in was not revoked');
});

test('without extra scopes, Gmail asks only for Gmail', async (t) => {
  const { store, gmailApi } = await setup(t);
  let url = '';
  const acc = new gmailApi.GmailAccount({ serviceId: 'g', store, deps: { openExternal: (u) => { url = u; fetch(u).catch(() => {}); } } });
  await acc.signIn();
  acc.stopPolling();
  assert.equal(new URL(url).searchParams.get('scope'), gmailApi.SCOPE);
});

test('shared Chrome profile: Show opens this app\'s window even when Chrome runs for another app', async () => {
  const { ChromeAccount } = require('../src/chrome-bridge');
  const drive = new ChromeAccount({ id: 'k', url: 'https://drive.google.com/', profileDir: '/tmp/x', chromePath: '/bin/true', shared: true });
  drive.opens = 0;
  drive.open = () => { drive.opens++; drive.openedPid = 'pending'; };
  drive.findPid = async () => { drive.pid = 42; return 42; };
  drive.activate = async () => true;
  drive.hasWindow = async () => true;
  drive.watch = () => {};
  assert.equal(await drive.show(), 'opened', 'Chrome runs (for Keep), but Drive has no window yet');
  assert.equal(drive.opens, 1);
  drive.lastShow = 0; // a later click, not a quick second one
  await drive.show();
  assert.equal(drive.opens, 1, 'a later Show only brings it forward');
  await drive.show();
  assert.equal(drive.opens, 2, 'a quick second Show opens it (the window was closed)');
  drive.dispose();
});
