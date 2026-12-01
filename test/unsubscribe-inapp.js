// Runs INSIDE Roost for test/unsubscribe.e2e.js. Signs in, then unsubscribes from the newsletter
// with the button in the open email, and checks the list button too. Writes unsub.json + screenshots.
const { webContents } = require('electron');
const fs = require('fs');
const path = require('path');

module.exports = async ({ quit }) => {
  const out = { steps: [] };
  const dir = process.env.ROOST_E2E_OUT;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const step = (name, ok, detail = null) => out.steps.push({ name, ok: !!ok, detail });
  let wc;
  const js = (code) => wc.executeJavaScript(`(async () => { ${code} })()`);
  const shot = async (name) => { try { fs.writeFileSync(path.join(dir, `unsub-${name}.png`), (await wc.capturePage()).toPNG()); } catch { /* no display */ } };
  const until = async (code, ms = 8000) => { for (let t = 0; t < ms; t += 200) { if (await js(code)) return true; await wait(200); } return false; };
  const peek = async () => (await fetch('http://127.0.0.1:47561/')).json().catch(() => ({ unsubscribes: [], sent: [] }));
  const helpers = `
    const vis = (id) => { const n = document.getElementById(id); return !!n && !n.hidden && getComputedStyle(n).display !== 'none'; };
    const setVal = (id, v) => { const n = document.getElementById(id); n.focus(); n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); };
    const rowOf = (re) => [...document.querySelectorAll('#thread-list .row')].find((r) => re.test(r.textContent));
  `;
  try {
    for (let i = 0; i < 40 && !wc; i++) { wc = webContents.getAllWebContents().find((w) => w.getURL().includes('/gmail/index.html')); if (!wc) await wait(250); }
    await wait(1500);
    await until(`${helpers} return vis('screen-setup');`);
    await js(`${helpers} setVal('setup-client-id', '123-abc.apps.googleusercontent.com'); setVal('setup-client-secret', 'GOCSPX-test'); document.getElementById('setup-save').click(); return true;`);
    await until(`${helpers} return vis('screen-signin');`);
    await js(`document.getElementById('signin-btn').click(); return true;`);
    step('signed in, list shows', await until(`${helpers} return vis('screen-mail') && document.querySelectorAll('#thread-list .row').length > 5;`, 15000));

    step('newsletter row has an Unsubscribe button', await until(`${helpers} const r = rowOf(/Weekly Digest/); return !!(r && r.querySelector('.row-actions .unsub-btn'));`),
      await js(`${helpers} const r = rowOf(/Weekly Digest/); return r ? r.querySelector('.row-actions').innerHTML : 'no row';`));
    step('a personal email has no Unsubscribe button', await js(`${helpers} const r = rowOf(/Project kickoff/); return !!r && !r.querySelector('.unsub-btn');`));

    await js(`${helpers} rowOf(/Weekly Digest/).querySelector('.row-open').click(); return true;`);
    step('open newsletter shows Unsubscribe in the toolbar', await until(`return !!document.querySelector('#reader .reader-toolbar .unsub-btn:not(.done)');`),
      await js(`return document.querySelector('#reader .reader-toolbar')?.textContent;`));
    await shot('toolbar');

    await js(`document.querySelector('#reader .reader-toolbar .unsub-btn').click(); return true;`);
    step('toast says Unsubscribed from News Digest', await until(`return /Unsubscribed from News Digest/.test(document.getElementById('toasts').textContent);`),
      await js(`return document.getElementById('toasts').textContent;`));
    const p = await peek();
    const u = p.unsubscribes[0];
    step('one-click POST reached the sender (no email sent)', p.unsubscribes.length === 1 && u.body === 'List-Unsubscribe=One-Click' && u.list === 'digest' && !u.cookie && !p.sent.length, p);
    step('toast offers Archive', await js(`return [...document.querySelectorAll('#toasts button')].some((b) => b.textContent === 'Archive');`));
    step('toolbar now shows Unsubscribed (off)', await until(`const b = document.querySelector('#reader .reader-toolbar .unsub-btn.done'); return !!b && b.disabled && /Unsubscribed/.test(b.textContent);`));
    step('list button is gone for that sender', await js(`${helpers} const r = rowOf(/Weekly Digest/); return !!r && !r.querySelector('.unsub-btn');`));
    await shot('done');

    await js(`[...document.querySelectorAll('#toasts button')].find((b) => b.textContent === 'Archive').click(); return true;`);
    step('Archive from the toast takes it out of the inbox', await until(`${helpers} return !rowOf(/Weekly Digest/);`));
  } catch (err) {
    step('crashed', false, err.stack);
  }
  fs.writeFileSync(path.join(dir, 'unsub.json'), JSON.stringify(out, null, 2));
  quit();
};
