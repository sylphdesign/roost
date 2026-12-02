// Runs INSIDE Roost for scripts/screenshots.js. Clicks through the app like a person and saves pictures.
const { webContents, BrowserWindow, Menu } = require('electron');
const fs = require('fs');
const path = require('path');

module.exports = async ({ win, getState, test, quit }) => {
  const dir = process.env.ROOST_E2E_OUT;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ui = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
  const gm = (id) => test.viewWc(id);
  const inView = (id, code) => gm(id).executeJavaScript(`(async () => { ${code} })()`);
  const until = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 200) { if (await fn()) return true; await wait(200); } return false; };
  const menuItem = (label, items = Menu.getApplicationMenu().items) => {
    for (const it of items) {
      if (it.label === label) return it;
      const sub = it.submenu && menuItem(label, it.submenu.items);
      if (sub) return sub;
    }
    return null;
  };
  const pick = (id) => ui(`document.querySelector('[data-id="${id}"]').click(); return true;`);

  // The window is several web pages on top of each other: the frame (sidebar, top bar) and the app.
  // Capture each one and draw them together.
  async function shot(name) {
    win.show(); win.focus();
    await wait(900);
    const scale = (await ui('return devicePixelRatio;')) || 1;
    win.webContents.invalidate();
    const layers = [{ img: await win.webContents.capturePage(), x: 0, y: 0 }];
    const overlay = await ui(`return [...document.querySelectorAll('dialog')].some((d) => d.open);`);
    const active = getState().activeId;
    const view = active && test.viewWc(active);
    if (!overlay && view) {
      view.invalidate();
      await wait(300);
      const b = test.viewBounds(active);
      layers.push({ img: await view.capturePage(), x: b.x * scale, y: b.y * scale });
    }
    const [w, h] = win.getContentSize();
    const painter = new BrowserWindow({ show: false, width: 200, height: 200 });
    await painter.loadURL('data:text/html,<canvas></canvas>');
    const data = await painter.webContents.executeJavaScript(`(async () => {
      const layers = ${JSON.stringify(layers.map((l) => ({ src: l.img.toDataURL(), x: l.x, y: l.y })))};
      const c = document.querySelector('canvas'); c.width = ${Math.round(w * scale)}; c.height = ${Math.round(h * scale)};
      const g = c.getContext('2d');
      for (const l of layers) { const im = new Image(); im.src = l.src; await im.decode(); g.drawImage(im, l.x, l.y); }
      return c.toDataURL('image/png');
    })()`);
    painter.destroy();
    fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from(data.split(',')[1], 'base64'));
    console.log('saved', name);
  }

  // A close-up of one part of an app view. rectCode returns { x, y, width, height } in CSS pixels.
  async function closeup(id, name, rectCode) {
    win.show(); win.focus();
    await wait(500);
    const r = await inView(id, rectCode);
    const v = gm(id);
    v.invalidate();
    await wait(300);
    const rect = { x: Math.max(0, Math.round(r.x)), y: Math.max(0, Math.round(r.y)), width: Math.round(r.width), height: Math.round(r.height) };
    const img = await v.capturePage(rect);
    fs.writeFileSync(path.join(dir, `${name}.png`), img.toPNG());
    console.log('saved', name, rect);
  }

  try {
    win.setContentSize(1440, 900);
    await wait(2500);

    // 0. First run: the welcome screen (a separate launch with no apps yet)
    if (process.env.ROOST_SHOTS_PHASE === 'welcome') {
      await until(() => ui(`return !document.getElementById('welcome').hidden;`), 10000);
      await ui(`for (const t of ['gmail', 'whatsapp', 'calendar']) { const b = document.querySelector('#welcome-tiles [data-type="' + t + '"]'); if (b) b.click(); } document.activeElement && document.activeElement.blur(); return true;`);
      await shot('00-welcome');
      quit();
      return;
    }

    const mail = ['mailpers', 'mailwork', 'mailside'];

    // 10. Connect Gmail: the step-by-step guide, on the last step with a key filled in
    await pick('mailpers');
    await until(() => inView('mailpers', `return !document.getElementById('screen-setup').hidden;`), 15000);
    await inView('mailpers', `for (let i = 0; i < 3; i++) document.querySelector('#screen-setup .wiz-step.now [data-wiz-next]').click();
      const s = (i, v) => { const e = document.getElementById(i); e.value = v; e.dispatchEvent(new Event('input')); };
      s('setup-client-id', '1234567890-abc.apps.googleusercontent.com'); s('setup-client-secret', 'GOCSPX-test'); return true;`);
    await shot('10-connect-gmail');

    await inView(mail[0], `return window.gmail.call('saveClientConfig', { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-test' })`);

    // 11. Sign in: what Google's warning page looks like, shown before it appears
    await until(() => inView('mailpers', `return !document.getElementById('screen-signin').hidden;`), 15000);
    await shot('11-sign-in-heads-up');
    for (const id of mail) await inView(id, `return window.gmail.call('signIn')`);
    await pick('topcalen');
    await until(async () => !!(await gm('topcalen')?.executeJavaScript('!!window.gcal').catch(() => false)));
    await gm('topcalen').executeJavaScript(`window.gcal.call('signIn')`);
    await pick('mailpers');
    await until(() => inView('mailpers', `return document.querySelectorAll('#thread-list .row').length > 5;`), 15000);
    await wait(1500);

    // 1. Inbox with tabs and an open email
    await inView('mailpers', `[...document.querySelectorAll('#thread-list .row-open')].find((b) => /Project kickoff/.test(b.textContent)).click(); return true;`);
    await until(() => inView('mailpers', `return document.querySelectorAll('#reader article.msg').length >= 3;`));
    await shot('01-inbox');

    // 2. Tick boxes: act on many emails at once
    await inView('mailpers', `const r = [...document.querySelectorAll('#thread-list .row')]; for (const i of [2, 3, 5]) { const c = r[i].querySelector('.row-check'); c.checked = true; c.dispatchEvent(new Event('change')); } return true;`);
    await shot('02-select-many');
    await inView('mailpers', `document.querySelector('#bulk-bar .bulk-clear').click(); return true;`);

    // 3. Search all inboxes
    menuItem('Search All Inboxes…').click();
    await wait(400);
    await ui(`const i = document.getElementById('sd-input'); i.value = 'invoice'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); return true;`);
    await until(() => ui(`return document.querySelectorAll('#sd-results .sd-row').length >= 3;`));
    await shot('03-search-all-inboxes');
    await ui(`document.getElementById('search-dlg').close(); return true;`);

    // 4. Google Calendar in the top bar
    await pick('topcalen');
    await until(() => gm('topcalen').executeJavaScript(`!!document.querySelector('#view .ev-title')`), 15000);
    await wait(800);
    await shot('04-calendar');

    // 5. Full view of an email (list hidden)
    await pick('mailwork');
    await until(() => inView('mailwork', `return document.querySelectorAll('#thread-list .row').length > 5;`), 15000);
    await inView('mailwork', `[...document.querySelectorAll('#thread-list .row-open')].find((b) => /invoice for October/.test(b.textContent)).click(); return true;`);
    await until(() => inView('mailwork', `return !!document.querySelector('#reader article.msg');`));
    await inView('mailwork', `document.dispatchEvent(new KeyboardEvent('keydown', { key: '\\\\', bubbles: true })); return true;`);
    await wait(500);
    await shot('05-full-view');
    await inView('mailwork', `document.dispatchEvent(new KeyboardEvent('keydown', { key: '\\\\', bubbles: true })); return true;`);

    // 6. Settings: Email view
    win.webContents.send('ui:settings', 'mailview');
    await wait(1500);
    await shot('06-settings-email-view');
    await ui(`document.getElementById('settings').close(); return true;`);

    // 7. Keyboard shortcuts
    menuItem('Keyboard Shortcuts').click();
    await wait(800);
    await shot('07-keyboard-shortcuts');
    await ui(`document.getElementById('keys-dlg').close(); return true;`);

    // 12. "All done": an empty inbox tab, with the next meetings
    await pick('mailpers');
    await until(() => inView('mailpers', `return document.querySelectorAll('#thread-list .row').length > 5;`), 15000);
    await inView('mailpers', `document.querySelector('.cat-tab[data-cat="forums"]').click(); return true;`);
    await until(() => inView('mailpers', `return document.querySelectorAll('#thread-list .row').length >= 1 || !!document.querySelector('.inbox-done');`), 10000);
    await inView('mailpers', `const r = document.querySelector('#thread-list .row .row-open'); if (r) r.click(); return true;`);
    await wait(1000);
    await inView('mailpers', `if (document.querySelector('#thread-list .row')) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true })); return true;`);
    await until(() => inView('mailpers', `return !!document.querySelector('.inbox-done .done-event');`), 10000);
    await inView('mailpers', `document.querySelectorAll('#toasts .toast').forEach((t) => t.remove()); return true;`);
    await shot('12-inbox-done');

    // Close-ups of Unsubscribe (for the release notes). Not in the tour: names do not start with a number.
    await pick('mailside');
    await until(() => inView('mailside', `return document.querySelectorAll('#thread-list .row').length > 5;`), 15000);
    await wait(800);
    // In the list: Unsubscribe next to the sender, Archive and Delete on the right (as when the pointer is over the row).
    await inView('mailside', `const s = document.createElement('style'); s.id = 'shot-hover';
      s.textContent = '.row.shot-hover .row-actions { display: flex !important; } .row.shot-hover .row-open { background: var(--hover); } .row.shot-hover .row-from { margin-right: 92px; } .row.shot-hover .row-unsub { opacity: 1; } .row.shot-hover .row-date { visibility: hidden; }';
      document.head.appendChild(s);
      const r = [...document.querySelectorAll('#thread-list .row')].find((x) => /Weekly Digest/.test(x.textContent)); r.classList.add('shot-hover'); return true;`);
    await closeup('mailside', 'closeup-unsubscribe-list', `const r = [...document.querySelectorAll('#thread-list .row')].find((x) => /Weekly Digest/.test(x.textContent)).getBoundingClientRect();
      return { x: r.x, y: r.y - 1, width: r.width, height: r.height + 2 };`);
    await inView('mailside', `document.getElementById('shot-hover').remove(); document.querySelector('.row.shot-hover').classList.remove('shot-hover'); return true;`);
    // In the open email: the Unsubscribe button in the toolbar.
    await inView('mailside', `[...document.querySelectorAll('#thread-list .row-open')].find((b) => /Weekly Digest/.test(b.textContent)).click(); return true;`);
    await until(() => inView('mailside', `return !!document.querySelector('#reader .reader-toolbar .unsub-btn');`));
    await wait(1200);
    await closeup('mailside', 'closeup-unsubscribe-email', `const t = document.querySelector('#reader .reader-toolbar').getBoundingClientRect(), m = document.querySelector('#reader article.msg');
      const f = m.querySelector('iframe, .msg-body'); const end = f ? f.getBoundingClientRect().y - 10 : m.getBoundingClientRect().y + 80;
      return { x: t.x, y: t.y, width: t.width, height: end - t.y };`);
    // After the click: "Unsubscribed" in the toolbar, and the message with Archive.
    await inView('mailside', `document.querySelector('#reader .reader-toolbar .unsub-btn').click(); return true;`);
    await until(() => inView('mailside', `return /Unsubscribed from/.test(document.getElementById('toasts').textContent);`));
    await wait(600);
    await closeup('mailside', 'closeup-unsubscribed', `const t = document.querySelector('#reader .reader-toolbar').getBoundingClientRect(); return { x: t.x, y: t.y, width: t.width, height: t.height };`);
    await inView('mailside', `document.getElementById('col-list').style.visibility = 'hidden'; return true;`); // a plain background behind the message
    await closeup('mailside', 'closeup-unsubscribed-toast', `const s = document.querySelector('#toasts .toast').getBoundingClientRect(); return { x: s.x - 10, y: s.y - 10, width: s.width + 20, height: s.height + 20 };`);

    // Keep in the top bar: one sign-in per account covers Keep, Drive and Docs (one shared window profile).
    await pick('topkeepx');
    await until(async () => /One sign-in for this account/.test(await inView('topkeepx', 'return document.body.textContent;').catch(() => '')), 8000);
    await wait(500);
    await closeup('topkeepx', 'closeup-one-sign-in', `const d = document.querySelector('div').getBoundingClientRect(); return { x: d.x - 24, y: d.y - 16, width: d.width + 48, height: d.height + 32 };`);
  } catch (err) {
    console.log('screenshot run failed:', err && err.stack || err);
  }
  quit();
};
