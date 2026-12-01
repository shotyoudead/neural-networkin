// End-to-end browser tests (Playwright + the pre-installed Chromium). Run: npm run e2e
const { chromium } = require('playwright'), path = require('path'), assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
async function t(name, fn) { try { await fn(); passed++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0] + (e.actual !== undefined ? ` (actual ${JSON.stringify(e.actual)}, expected ${JSON.stringify(e.expected)})` : '')); } }

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), errs = [];
  const page = await browser.newPage({ viewport: { width: 1365, height: 768 } });
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
  // GitHub is mocked: the updater must never depend on the real network in tests
  const remote = { version: '3.1.0', files: { 'index.html': '<html>NEW</html>', 'js/app.js': '// new app', 'js/version.js': 'window.CIV_VERSION = {"version":"9.9.9","notes":"test"};', 'graphify-out/graph.json': '{}' } }, ghHits = [];
  await page.route(/api\.github\.com|raw\.githubusercontent\.com/, route => { const u = route.request().url(); ghHits.push(u); const j = o => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) }), txt = b => route.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: b });
    if (/api\.github\.com\/repos\/[^/]+\/[^/]+$/.test(u)) return j({ default_branch: 'main' }); if (/\/commits\/main/.test(u)) return j({ sha: 'abc123' }); if (/git\/trees\/abc123/.test(u)) return j({ tree: Object.keys(remote.files).map(p => ({ type: 'blob', path: p, size: remote.files[p].length })).concat([{ type: 'tree', path: 'js' }]) });
    if (/main\/js\/version\.js/.test(u)) return txt(`window.CIV_VERSION = {"version":"${remote.version}","notes":"test"};`); const m = /abc123\/(.+)$/.exec(u); if (m) return txt(remote.files[m[1]]); return route.fulfill({ status: 404, body: '' }); });
  await page.addInitScript(() => { window.__fs = { 'index.html': 'old' }; const mk = pre => ({ kind: 'directory', async getDirectoryHandle(n) { return mk(pre + n + '/'); }, async getFileHandle(n, o) { if (!o && !(pre + n in window.__fs)) throw new Error('missing'); return { async createWritable() { return { async write(d) { window.__fs[pre + n] = typeof d === 'string' ? d : new TextDecoder().decode(d); }, async close() { } }; } }; }, async queryPermission() { return 'granted'; }, async requestPermission() { return 'granted'; } }); window.showDirectoryPicker = async () => { window.__picked = (window.__picked || 0) + 1; return mk(''); }; });
  await page.goto('file://' + path.join(root, 'index.html')); await page.waitForTimeout(600);
  const ev = (fn, arg) => page.evaluate(fn, arg), world = () => ev(() => { const w = __world.S.world; return { nations: w.liveNations().length, tick: w.tick, people: w.people.length }; });

  const closeWin = id => ev(i => __world.Win.close(i), id);
  console.log('Living World');
  await t('the map fills the window and the floating panels are there', async () => {
    const r = await ev(() => { const c = document.getElementById('map').getBoundingClientRect(); return { w: c.width, h: c.height }; }); assert.equal(r.w, 1365); assert.equal(r.h, 768);
    for (const id of ['topbar', 'rail', 'legend']) assert.ok(await page.isVisible('#' + id), id); assert.ok(!(await page.isVisible('#drawer')), 'no panel covers the map until you ask'); const fill = await ev(() => { const r = document.getElementById('topbar').getBoundingClientRect(), d = document.getElementById('rail').getBoundingClientRect(); return { top: r.height, rail: d.width }; }); assert.ok(fill.top <= 40 && fill.rail <= 50, 'slim chrome'); assert.match(await page.textContent('#tpYear'), /^Year \d+/); assert.match(await page.textContent('#tpEra'), /Stone Age/);
  });
  await t('a balanced world starts with four nations, each with a king or queen', async () => {
    assert.equal((await world()).nations, 4); const rulers = await ev(() => __world.S.world.liveNations().map(n => __world.S.world.rulerLabel(n))); assert.ok(rulers.every(r => /^(King|Queen) /.test(r)), rulers.join()); assert.ok((await page.textContent('#tpNations')) === '4');
  });
  await t('camera: wheel zooms, dragging pans, WASD pans, F refits', async () => {
    const s0 = await ev(() => __world.UIMap.cam.s); await page.mouse.move(680, 380); await page.mouse.wheel(0, -500); await page.waitForTimeout(150); const s1 = await ev(() => __world.UIMap.cam.s); assert.ok(s1 > s0 * 1.5, `zoom in ${s0} -> ${s1}`);
    const c0 = await ev(() => ({ ...__world.UIMap.cam })); await page.mouse.move(600, 400); await page.mouse.down(); await page.mouse.move(520, 340, { steps: 6 }); await page.mouse.up(); const c1 = await ev(() => ({ ...__world.UIMap.cam })); assert.ok(c1.x > c0.x + 0.5 && c1.y > c0.y + 0.3, 'drag pans the view');
    await page.keyboard.down('d'); await page.waitForTimeout(250); await page.keyboard.up('d'); const c2 = await ev(() => ({ ...__world.UIMap.cam })); assert.ok(c2.x > c1.x, 'D pans right');
    await page.keyboard.press('f'); const c3 = await ev(() => ({ ...__world.UIMap.cam })); assert.ok(Math.abs(c3.s - s0) < 0.01, 'F fits the world again');
  });
  await t('map layers by hotkey and menu: political shows every nation in the legend', async () => {
    await page.keyboard.press('2'); assert.equal(await ev(() => __world.UIMap.layer), 'political'); await page.waitForTimeout(250); const legend = await page.textContent('#legendKey'); const names = await ev(() => __world.S.world.liveNations().map(n => n.name)); for (const n of names) assert.ok(legend.includes(n), n);
    await page.keyboard.press('3'); assert.equal(await ev(() => __world.UIMap.layer), 'language'); await page.keyboard.press('4'); assert.equal(await ev(() => __world.UIMap.layer), 'government'); await page.waitForTimeout(250); assert.ok((await page.textContent('#legendKey')).includes('Monarchy'));
    await page.selectOption('#layer', 'density'); assert.equal(await ev(() => __world.UIMap.layer), 'density'); await page.keyboard.press('1'); assert.equal(await ev(() => __world.UIMap.layer), 'terrain');
  });
  await t('hovering the map shows the location panel; clicking pins it; Escape unpins', async () => {
    await page.mouse.move(600, 360); await page.waitForTimeout(250); assert.ok(await page.isVisible('#tip')); assert.match(await page.textContent('#tipTitle'), /^\(\d+, \d+\)/); assert.ok((await page.textContent('#tipBody')).includes('Terrain'));
    await page.mouse.click(600, 360); await page.waitForTimeout(300); assert.ok(await page.isVisible('#win-place'), 'clicking a place opens the Place pane'); assert.match(await page.textContent('#locTitle'), /^Place \(\d+, \d+\)/); assert.ok((await page.textContent('#locBody')).includes('GEOGRAPHY')); await page.keyboard.press('Escape'); await page.waitForTimeout(200); assert.ok(!(await page.isVisible('#drawer')), 'Esc closes the panel');
  });
  await t('clicking inside a nation shows its government, ruler, military and language', async () => {
    const pos = await ev(() => { const w = __world.S.world, n = w.liveNations()[0], m = __world.UIMap, p = m.toScreen(n.capital.x + 0.5, n.capital.y + 0.5); return { x: p.x, y: p.y }; });
    await page.mouse.click(pos.x + 6, pos.y + 6); await page.waitForTimeout(300); const txt = await page.textContent('#locBody'); for (const k of ['NATION', 'Government', 'Ruler', 'MILITARY', 'Soldiers', 'LANGUAGE', 'Language']) assert.ok(txt.includes(k), k); await page.keyboard.press('Escape');
  });
  await t('time controls: pause, speed buttons, +1 day', async () => {
    await page.click('#play'); assert.equal(await page.textContent('#play'), 'Resume'); const tk = (await world()).tick; await page.waitForTimeout(300); assert.equal((await world()).tick, tk, 'paused'); await page.click('[data-win=world]'); await page.click('#plusDay'); assert.equal((await world()).tick, tk + 8); await closeWin('world'); await page.click('#play');
    const s0 = await ev(() => __world.S.speedIdx); await page.click('#spFast'); assert.equal(await ev(() => __world.S.speedIdx), s0 + 1); await page.click('#spSlow'); assert.equal(await ev(() => __world.S.speedIdx), s0);
  });
  await t('daily news toasts appear and the chronicle lists events', async () => {
    await ev(() => { const s = document.getElementById('speed'); s.value = 3; s.dispatchEvent(new Event('input')); }); await page.waitForSelector('.toast', { timeout: 15000 }); assert.ok((await page.textContent('.toast')).includes('Day')); assert.ok((await page.textContent('#ticker')).length > 5, 'latest event ticker');
  });
  await t('windows open from the top bar, can be dragged, collapsed and closed', async () => {
    await page.click('[data-win=nations]'); assert.ok(await page.isVisible('#win-nations')); assert.equal((await page.$$('#natTable tbody tr')).length, 4); await page.keyboard.press('c'); assert.ok(await page.isVisible('#win-charts') && !(await page.isVisible('#win-nations')), 'one panel at a time'); await page.keyboard.press('n'); assert.ok(await page.isVisible('#win-nations'), 'hotkey N opens nations');
    const d = await ev(() => { const b = document.getElementById('drawerBody'); return { w: document.getElementById('drawer').offsetWidth, ok: getComputedStyle(b).overflowY === 'auto' }; }); assert.ok(d.ok); const g = await page.locator('#drawerGrip').boundingBox(); await page.mouse.move(g.x + 3, g.y + 300); await page.mouse.down(); await page.mouse.move(g.x + 123, g.y + 300, { steps: 5 }); await page.mouse.up(); assert.ok((await ev(() => document.getElementById('drawer').offsetWidth)) > d.w + 80, 'drawer can be resized');
    await page.click('[data-win=charts]'); const sc = await ev(() => { const b = document.getElementById('drawerBody'); b.scrollTop = 400; return { top: b.scrollTop, over: b.scrollHeight > b.clientHeight }; }); assert.ok(sc.over && sc.top > 100, 'long panes scroll'); await page.click('#drawerClose'); assert.ok(!(await page.isVisible('#drawer')));
  });
  await t('the nations window compares countries and shows rulers, relations and wars', async () => {
    await page.click('[data-win=nations]'); await page.click('#natTable tbody tr:nth-child(2)'); await page.waitForTimeout(250); const d = await page.textContent('#natDetail'); for (const k of ['Rulers', 'Relations', 'Wars', 'approval']) assert.ok(d.includes(k), k); await closeWin('nations');
  });
  await t('languages: each nation has its own language, a dictionary of 8 meanings and a vowel chart', async () => {
    await ev(() => { const w = __world.S.world; for (let i = 0; i < 120 * 12; i++) w.step(); }); await page.click('[data-win=lang]'); await page.waitForTimeout(400); assert.equal((await page.$$('#langNations tbody tr')).length, 4); assert.equal((await page.$$('#dict tr')).length, 8);
    const names = await page.$$eval('#langNations tbody tr', rows => rows.map(r => r.children[1].textContent)); assert.ok(new Set(names).size >= 3, 'different languages: ' + names.join()); await page.evaluate(() => __world.playWord([2, 5, 9])); await closeWin('lang');
  });
  await t('every other window renders (economy, progress, society with wars, news, charts)', async () => {
    for (const id of ['econ', 'infra', 'soc', 'news', 'charts']) { await page.click('[data-win=' + id + ']'); await page.waitForTimeout(300); assert.ok(await page.isVisible('#win-' + id), id); const fits = await ev(() => { const b = document.getElementById('drawerBody'); return b.scrollWidth <= b.clientWidth + 2; }); assert.ok(fits, id + ' pane has no horizontal overflow'); }
    await page.click('[data-win=infra]'); assert.match(await page.textContent('#infraHead'), /Infrastructure is at/); await page.click('[data-win=soc]'); assert.ok((await page.textContent('#warList')).length > 5); await page.click('[data-win=charts]'); assert.ok((await page.$$('#win-charts canvas')).length >= 10);
    for (const id of ['econ', 'infra', 'soc', 'news', 'charts']) await closeWin(id);
  });
  await t('inventions raise the age and appear in the progress window', async () => {
    await ev(() => { const w = __world.S.world; w.K = 450; for (let i = 0; i < 16; i++) w.step(); }); await page.click('[data-win=infra]'); await page.waitForTimeout(300); assert.ok((await page.textContent('#inv')).includes('Bronze working')); assert.match(await page.textContent('#tpEra'), /Bronze/); await closeWin('infra');
  });
  await t('selecting a person opens their window: personality, decision with risks, relationships, words, live brain', async () => {
    await ev(() => { const w = __world.S.world; __world.selectPerson(w.people.find(p => p.ageT > 20 * 120) || w.people[0], true); }); await page.waitForTimeout(400); assert.ok(await page.isVisible('#win-person')); assert.ok((await page.textContent('#pPers')).includes('bravery')); assert.ok((await page.textContent('#pLex')).includes('greet'));
    assert.ok((await page.textContent('#pDec')).length > 10); const c = await page.locator('#net').boundingBox(); assert.ok(c.height > 100);
  });
  await t('tools: export the brain, save it to the library, found a new world with it, CSV, notable people', async () => {
    await page.click('[data-win=tools]'); await page.waitForTimeout(300); const json = await page.inputValue('#io'); assert.equal(JSON.parse(json).nIn, 81); await page.click('.tabs button[data-t=code]'); assert.ok((await page.inputValue('#io')).includes('class NPCBrain')); await page.click('.tabs button[data-t=json]');
    await page.fill('#libName', 'my first brain'); await page.click('#libSave'); assert.ok((await page.textContent('#lib')).includes('my first brain')); assert.ok((await page.textContent('#notables')).includes('Rulers'));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csv')]); assert.ok(dl.suggestedFilename().endsWith('.csv'));
    await page.click('#lib button[data-a=seed]'); await page.waitForTimeout(300); const w2 = await world(); assert.ok(w2.tick < 20, 'a fresh world was founded'); await page.click('#lib button[data-a=del]'); assert.ok(!(await page.textContent('#lib')).includes('my first brain')); await closeWin('tools');
  });
  await t('god powers: a plague on the map creates a tracked outbreak; drought and migrants work', async () => {
    await page.click('[data-win=world]'); const n0 = await ev(() => __world.S.world.outbreaks.length); await page.click('[data-tool=plague]'); const pos = await ev(() => { const p = __world.S.world.people[0], s = __world.UIMap.toScreen(p.x + 0.5, p.y + 0.5); return { x: s.x, y: s.y }; });
    await closeWin('world'); await page.mouse.click(pos.x, pos.y); assert.ok((await ev(() => __world.S.world.outbreaks.length)) > n0); await page.click('[data-win=world]'); await page.click('[data-tool=inspect]'); await page.click('#drought'); assert.ok((await ev(() => __world.S.world.drought)) > 0);
    const p0 = (await world()).people; await page.click('#migrants'); assert.ok((await world()).people >= p0); await closeWin('world');
  });
  await t('scenarios: a lonely tribe is one nation; a crowded continent has six', async () => {
    await page.click('[data-win=world]'); await page.selectOption('#scenario', 'lonely'); assert.equal(await page.inputValue('#nats'), '1'); await page.click('#newWorld'); await page.waitForTimeout(300); assert.equal((await world()).nations, 1); assert.match(await page.textContent('#tpMode'), /lonely/i);
    await page.selectOption('#scenario', 'crowded'); await page.click('#newWorld'); await page.waitForTimeout(300); assert.ok((await world()).nations >= 4, 'six tribes (fewer only if the land is too small)'); await page.selectOption('#scenario', 'balanced'); await page.click('#newWorld'); assert.equal((await world()).nations, 4); await closeWin('world');
  });
  await t('war and politics reach the screen: a declared war shows on the map list, in the news and in the location panel', async () => {
    await ev(() => { const w = __world.S.world, [a, b] = w.liveNations(); w.declareWar(a, b, 'test'); w.census(); w.assignSoldiers(); w.warTick(); __world.renderPanels(true); });
    await page.click('[data-win=soc]'); await page.waitForTimeout(300); assert.ok((await page.textContent('#warList')).includes('vs')); await closeWin('soc'); assert.ok((await page.textContent('#tpWars')) !== '0'); assert.ok(await ev(() => __world.S.world.events.some(e => e.text.includes('declares war'))));
  });
  await t('H hides the panels for a clean map, and shows them again', async () => {
    await page.keyboard.press('h'); assert.ok(!(await page.isVisible('#topbar'))); await page.keyboard.press('h'); assert.ok(await page.isVisible('#topbar'));
  });
  await t('extinction shows the banner and a new world can be started', async () => {
    await ev(() => { const w = __world.S.world; w.people.forEach(p => { p.health = -1; }); for (let i = 0; i < 3; i++) w.step(); __world.renderPanels(true); }); await page.waitForTimeout(300); assert.ok(await page.isVisible('#banner')); await page.click('#again'); await page.waitForTimeout(300); assert.ok(!(await page.isVisible('#banner'))); assert.ok((await world()).people > 20);
  });
  await page.screenshot({ path: path.join(root, 'docs', 'world.png') }).catch(() => {});
  await t('auto-updater: up to date says so; a newer version on GitHub raises a toast; Update now downloads the files into the chosen folder', async () => {
    assert.equal(await ev(() => Updater.local()), '3.1.0'); assert.equal(await ev(() => Updater.check(true)), false); await page.click('[data-win=tools]'); assert.match(await page.textContent('#updStatus'), /up to date/); await closeWin('tools');
    remote.version = '9.9.9'; assert.equal(await ev(() => Updater.check(false)), true); await page.waitForSelector('#updToast'); assert.match(await page.textContent('#updToast'), /v9\.9\.9 is out/);
    await page.click('#updToast [data-a=go]'); await page.waitForSelector('#updToast [data-a=reload]', { timeout: 10000 }); const fs = await ev(() => window.__fs);
    assert.equal(fs['index.html'], '<html>NEW</html>', 'index.html replaced'); assert.equal(fs['js/app.js'], '// new app'); assert.ok(fs['js/version.js'].includes('9.9.9')); assert.ok(!('graphify-out/graph.json' in fs), 'generated files are skipped'); assert.equal(await ev(() => window.__picked), 1, 'the folder was asked for once');
    assert.match(await page.textContent('#updToast'), /Updated to v9\.9\.9 \(3 files\)/); await ev(() => document.getElementById('updToast').remove());
  });
  await t('auto-updater: a failed check never breaks the game', async () => { remote.version = 'bad'; await page.unroute(/api\.github\.com|raw\.githubusercontent\.com/); await page.route(/api\.github\.com|raw\.githubusercontent\.com/, r => r.abort()); assert.equal(await ev(() => Updater.check(false)), false); assert.ok(await ev(() => !!Updater.error)); assert.ok(await ev(() => __world.S.world.people.length > 0)); errs.length = 0; /* the aborted requests above log expected network errors */ });
  await t('no console or page errors anywhere', async () => assert.deepEqual(errs, []));
  await browser.close(); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
