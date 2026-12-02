// End-to-end browser tests (Playwright + the pre-installed Chromium). Run: npm run e2e
const { chromium } = require('playwright'), path = require('path'), assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
async function t(name, fn) { try { await fn(); passed++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n').slice(0, 14).join(' | ') + (e.actual !== undefined ? ` (actual ${JSON.stringify(e.actual)}, expected ${JSON.stringify(e.expected)})` : '')); } }

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), errs = [];
  const page = await browser.newPage({ viewport: { width: 1365, height: 768 } });
  page.on('dialog', d => { console.log('       (dialog: ' + d.message() + ')'); d.dismiss(); }); page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await page.goto('file://' + path.join(root, 'index.html') + '?mode=idle'); await page.waitForTimeout(600);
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
    await ev(() => { const s = document.getElementById('speed'); s.value = 12; s.dispatchEvent(new Event('input')); }); await page.waitForSelector('.toast', { timeout: 15000 }); assert.ok((await page.textContent('.toast')).includes('Day')); assert.ok((await page.textContent('#ticker')).length > 5, 'latest event ticker'); await ev(() => { const s = document.getElementById('speed'); s.value = 7; s.dispatchEvent(new Event('input')); });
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
    await ev(() => { const w = __world.S.world; __world.selectPerson(w.people.find(p => p.ageT > 20 * 120 && p.ageT < 32 * 120) || w.people[0], false); }); await closeWin('person');
    await page.click('[data-win=tools]'); await page.waitForTimeout(300); const json = await page.inputValue('#io'); assert.equal(JSON.parse(json).nIn, 81); await page.click('.tabs button[data-t=code]'); assert.ok((await page.inputValue('#io')).includes('class NPCBrain')); await page.click('.tabs button[data-t=json]');
    await page.fill('#libName', 'my first brain'); await page.click('#libSave'); assert.ok((await page.textContent('#lib')).includes('my first brain')); assert.ok((await page.textContent('#notables')).includes('Rulers'));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csv')]); assert.ok(dl.suggestedFilename().endsWith('.csv'));
    await page.click('#lib button[data-a=seed]'); await page.waitForTimeout(300); const w2 = await world(); assert.ok(w2.tick < 400, 'a fresh world was founded'); await page.click('#lib button[data-a=del]'); assert.ok(!(await page.textContent('#lib')).includes('my first brain')); await closeWin('tools');
  });
  await t('god powers: a plague on the map creates a tracked outbreak; drought and migrants work', async () => {
    await page.click('[data-win=world]'); const n0 = await ev(() => __world.S.world.outbreaks.length); await page.click('[data-tool=plague]'); const pos = await ev(() => { const w = __world.S.world, M = __world.UIMap; M.fit(); let best = null, bd = 1e9; for (const p of w.people) { const s = M.toScreen(p.x + 0.5, p.y + 0.5), d = Math.hypot(s.x - innerWidth / 2, s.y - innerHeight / 2); if (d < bd && s.x > 200 && s.x < innerWidth - 420 && s.y > 80 && s.y < innerHeight - 60) { bd = d; best = { x: s.x, y: s.y }; } } return best; });
    await closeWin('world'); await page.mouse.click(pos.x, pos.y); assert.ok((await ev(() => __world.S.world.outbreaks.length)) > n0); await page.click('[data-win=world]'); await page.click('[data-tool=inspect]'); await page.click('#drought'); assert.ok((await ev(() => __world.S.world.drought)) > 0);
    const p0 = (await world()).people; await page.click('#migrants'); assert.ok((await world()).people >= p0); await closeWin('world');
  });
  await t('scenarios: a lonely tribe is one nation; a crowded continent has six', async () => {
    await page.click('[data-win=world]'); await page.selectOption('#scenario', 'lonely'); assert.equal(await page.inputValue('#nats'), '1'); await page.click('#newWorld'); await page.waitForTimeout(300); assert.equal((await world()).nations, 1); assert.match(await page.textContent('#tpMode'), /lonely/i);
    await page.selectOption('#scenario', 'crowded'); await page.click('#newWorld'); await page.waitForTimeout(300); assert.ok((await world()).nations >= 4, 'six tribes (fewer only if the land is too small)'); await page.selectOption('#scenario', 'balanced'); await page.click('#newWorld'); assert.equal((await world()).nations, 4); await closeWin('world');
  });
  await t('war and politics reach the screen: a declared war shows on the map list, in the news and in the location panel', async () => {
    await ev(() => { const w = __world.S.world, [a, b] = w.liveNations(); w.declareWar(a, b, 'test'); w.census(); w.assignSoldiers(); __world.renderPanels(true); });
    await page.click('[data-win=soc]'); await page.waitForTimeout(300); assert.ok((await page.textContent('#warList')).includes('vs')); await closeWin('soc'); assert.match(await page.textContent('#tpWars'), /^\d+$/); assert.ok((await ev(() => __world.S.world.wars.length)) >= 1); assert.ok(await ev(() => __world.S.world.events.some(e => e.text.includes('declares war'))));
  });
  await t('H hides the panels for a clean map, and shows them again', async () => {
    await page.keyboard.press('h'); assert.ok(!(await page.isVisible('#topbar'))); await page.keyboard.press('h'); assert.ok(await page.isVisible('#topbar'));
  });
  await t('extinction shows the banner and a new world can be started', async () => {
    await ev(() => { const w = __world.S.world; w.people.forEach(p => { p.health = -1; }); for (let i = 0; i < 3; i++) w.step(); __world.renderPanels(true); }); await page.waitForTimeout(300); assert.ok(await page.isVisible('#banner')); await page.click('#again'); await page.waitForTimeout(300); assert.ok(!(await page.isVisible('#banner'))); assert.ok((await world()).people > 20);
  });
  await page.screenshot({ path: path.join(root, 'docs', 'world.png') }).catch(() => {});
  await t('content pack 2: resources layer shows deposits, the economy panel lists stockpiles, trade and the new buildings', async () => {
    await ev(() => { __world.newWorld({}); const w = __world.S.world; for (let i = 0; i < 120 * 90; i++) w.step(); __world.renderPanels(true); });
    await page.keyboard.press('8'); assert.equal(await ev(() => __world.UIMap.layer), 'resources'); await page.waitForTimeout(250); assert.ok((await page.textContent('#legendKey')).includes('Copper')); await page.keyboard.press('1');
    await page.keyboard.press('e'); await page.waitForTimeout(300); assert.ok((await page.$$('#stockTable tbody tr')).length >= 2, 'stockpile rows'); assert.ok((await page.textContent('#newBuildings')).includes('Granary')); assert.ok((await page.textContent('#routes')).length > 5); const fits = await ev(() => { const b = document.getElementById('drawerBody'); return b.scrollWidth <= b.clientWidth + 2; }); assert.ok(fits, 'no horizontal overflow'); await closeWin('econ');
    const dep = await ev(() => { const w = __world.S.world, M = __world.UIMap; M.fit(); let best = null, bd = 1e9; for (let i = 0; i < w.dep.length; i++) if (w.dep[i]) { const p = M.toScreen(i % 128 + 0.5, ((i / 128) | 0) + 0.5), d = Math.hypot(p.x - innerWidth / 2, p.y - innerHeight / 2); if (d < bd && p.x > 200 && p.x < innerWidth - 420 && p.y > 80 && p.y < innerHeight - 60) { bd = d; best = { x: p.x, y: p.y }; } } return best; }); await page.mouse.move(dep.x, dep.y); await page.waitForTimeout(300); assert.ok((await page.textContent('#tipBody')).includes('Deposit'), 'tooltip names the deposit');
  });
  await t('world generation: map types, sea share, random seed, and a high-resolution terrain that sharpens when you zoom in', async () => {
    await page.click('[data-win=world]'); assert.equal((await page.$$('#mapType option')).length, 7); await page.selectOption('#mapType', 'archipelago'); assert.match(await page.textContent('#mapDesc'), /small islands/); assert.equal(await page.inputValue('#water'), '76');
    await page.fill('#seed', '4242'); await page.click('#newWorld'); await page.waitForTimeout(500); assert.equal(await ev(() => __world.S.world.mapType), 'archipelago'); assert.equal(await ev(() => __world.S.world.seed), 4242); assert.ok((await ev(() => { const w = __world.S.world; return w.terrain.filter(t => t >= 2).length / w.terrain.length; })) < 0.3, 'an archipelago has little land');
    const s0 = await ev(() => __world.S.world.seed); await page.click('#dice'); await page.waitForTimeout(500); assert.notEqual(await ev(() => __world.S.world.seed), s0, 'the dice pick a new seed and start a world');
    await page.selectOption('#mapType', 'continents'); await page.fill('#seed', '7'); await page.click('#newWorld'); await page.waitForTimeout(600);
    const b = await ev(() => ({ same: __world.UIMap.bakedFor === __world.S.world, size: __world.UIMap.baseSize(), R: __world.UIMap.R })); assert.ok(b.same, 'terrain baked for this world'); assert.equal(b.size.w, 128 * b.R); assert.ok(b.R >= 8, 'at least 8 pixels per tile (the old map had 1)');
    await page.selectOption('#detail', 'high'); await page.waitForTimeout(500); assert.equal(await ev(() => __world.UIMap.baseSize().w), 128 * 12, 'high detail re-bakes at 12 px per tile'); await page.selectOption('#detail', 'normal'); await page.waitForTimeout(400); await closeWin('world');
    await ev(() => { const w = __world.S.world, h = w.buildings.find(x => x.type === 'house') || { x: 60, y: 40 }; __world.UIMap.focus(h.x + 0.5, h.y + 0.5, 40); }); await page.waitForTimeout(1600); const pi = await ev(() => __world.UIMap.patchInfo()); assert.ok(pi.ok && pi.R >= 16, 'zoomed in: a sharper patch was baked at ' + pi.R + ' px per tile'); await ev(() => __world.UIMap.fit());
  });
  await t('bigger maps, boats and a much slower slowest speed', async () => {
    await page.click('[data-win=world]'); assert.equal((await page.$$('#mapSize option')).length, 3); await page.selectOption('#mapSize', 'medium'); await page.selectOption('#mapType', 'archipelago'); await page.fill('#nats', '5'); await page.dispatchEvent('#nats', 'input'); await page.fill('#seed', '5'); await page.click('#newWorld'); await page.waitForTimeout(900);
    const d = await ev(() => ({ W: __world.S.world.W, H: __world.S.world.H, baked: __world.UIMap.baseSize(), n: __world.S.world.liveNations().length })); assert.equal(d.W, 192); assert.equal(d.H, 126); assert.ok(d.baked.w >= 192 * 8 && d.n === 5, 'medium map baked at full resolution');
    await ev(() => { const w = __world.S.world; const inv = ['canoe', 'sailing']; for (const id of inv) { w.invSet.add(id); } for (let i = 0; i < 120 * 45; i++) w.step(); __world.renderPanels(true); }); await page.keyboard.press('e'); await page.waitForTimeout(400); assert.match(await page.textContent('#fleet'), /canoes|ships/); await closeWin('econ');
    const ship = await ev(() => { const w = __world.S.world, s = (w.ships || []).find(x => x.state !== 'idle') || (w.ships || [])[0]; if (!s) return null; __world.UIMap.focus(s.x, s.y, 24); return { x: s.x, y: s.y }; }); assert.ok(ship, 'a boat exists'); await page.waitForTimeout(1200);
    await ev(() => { const s = document.getElementById('speed'); s.value = 0; s.dispatchEvent(new Event('input')); }); assert.match(await page.textContent('#speedV'), /1 day = \d+ s/); const secs = +/1 day = (\d+) s/.exec(await page.textContent('#speedV'))[1]; assert.ok(secs >= 10, 'the slowest speed makes a day last ' + secs + ' seconds'); assert.equal(await ev(() => document.getElementById('speed').max), '16');
    await ev(() => { const s = document.getElementById('speed'); s.value = 7; s.dispatchEvent(new Event('input')); __world.newWorld({ size: 'small', mapType: 'continents' }); });
  });
  await t('food: farms are drawn as fields, the Food layer shows how lush the land is, and the player can set a rationing policy', async () => {
    await ev(() => { __world.newWorld({ scenario: 'balanced' }); const w = __world.S.world; for (let i = 0; i < 120 * 45; i++) w.step(); __world.renderPanels(true); const f = w.plots[0]; if (f) __world.UIMap.focus(f.t % w.W + 0.5, ((f.t / w.W) | 0) + 0.5, 22); }); await page.waitForTimeout(700); assert.ok((await ev(() => __world.S.world.plots.length)) > 5, 'there are farms');
    await ev(() => __world.UIMap.fit()); await page.keyboard.press('9'); assert.equal(await ev(() => __world.UIMap.layer), 'food'); await page.waitForTimeout(300); assert.ok((await page.textContent('#legendKey')).includes('lush')); await page.keyboard.press('1');
    await page.keyboard.press('n'); await page.waitForTimeout(300); assert.ok((await page.textContent('#natDetail')).includes('FOOD') || (await page.textContent('#natDetail')).includes('Food')); await page.selectOption('#rationSel', 'strict'); await page.waitForTimeout(200);
    const st = await ev(() => { const w = __world.S.world, n = w.nations[__world.S.natSel] || w.liveNations()[0]; return { ration: n.ration, lock: n.rationLock }; }); assert.equal(st.ration, 'strict'); assert.ok(st.lock, 'the player lock is set'); assert.match(await page.textContent('#natDetail'), /\(set by you\)/); await page.selectOption('#rationSel', 'auto'); assert.equal(await ev(() => { const w = __world.S.world, n = w.nations[__world.S.natSel] || w.liveNations()[0]; return n.rationLock; }), false); await closeWin('nations');
    await page.keyboard.press('e'); await page.waitForTimeout(300); assert.ok((await page.$$('#foodTable tbody tr')).length >= 2, 'food stores table'); await closeWin('econ');
    const farm = await ev(() => { const w = __world.S.world, M = __world.UIMap; M.fit(); let best = null, bd = 1e9; for (const pl of w.plots) { const p = M.toScreen(pl.t % w.W + 0.5, ((pl.t / w.W) | 0) + 0.5), d = Math.hypot(p.x - innerWidth / 2, p.y - innerHeight / 2); if (d < bd && p.x > 200 && p.x < innerWidth - 420 && p.y > 80 && p.y < innerHeight - 60) { bd = d; best = { x: p.x, y: p.y }; } } return best; }); await page.mouse.move(farm.x, farm.y); await page.waitForTimeout(300); assert.ok((await page.textContent('#tipBody')).includes('Farm'), 'the tooltip describes the farm');
  });
  // ---- main menu and the two new game modes (a fresh page each, so the Idle world above is untouched)
  const page2 = await browser.newPage({ viewport: { width: 1365, height: 768 } }); page2.on('pageerror', e => errs.push('page2: ' + e.message)); page2.on('console', m => m.type() === 'error' && errs.push('page2: ' + m.text())); page2.on('dialog', d => d.dismiss());
  await page2.goto('file://' + path.join(root, 'index.html')); await page2.waitForTimeout(1800); const ev2 = (fn, arg) => page2.evaluate(fn, arg);
  await t('main menu: Game Modes, Settings and Quit over a random world with a tooltip card', async () => {
    assert.ok(await page2.isVisible('#menu')); assert.ok(!(await page2.isVisible('#topbar')), 'the game interface is hidden behind the menu'); assert.deepEqual(await page2.$$eval('[data-s=main] .mbtn', bs => bs.map(b => b.textContent.trim())), ['Game Modes', 'Settings', 'Quit']);
    assert.match(await page2.textContent('#menuSide .mseed'), /Seed #\d+/); assert.ok((await page2.textContent('#menuNations')).includes('people')); assert.ok((await page2.textContent('#menuTip')).length > 20, 'a tip is shown');
    const seed1 = await ev2(() => Menu.bg.seed); await page2.click('[data-act=newSeed]'); await page2.waitForTimeout(500); assert.notEqual(await ev2(() => Menu.bg.seed), seed1, 'a new random world'); assert.equal(await ev2(() => __world.S.mode), 'menu');
    await page2.click('[data-act=modes]'); assert.equal((await page2.$$('[data-s=modes] .mbtn.card')).length, 3); await page2.click('[data-s=modes] [data-act=back]'); await page2.click('[data-act=quit]'); assert.ok(await page2.isVisible('[data-s=quit]')); await page2.click('[data-s=quit] [data-act=back]');
  });
  await t('settings are saved and applied: toasts, day/night, map detail, default speed', async () => {
    await page2.click('[data-act=settings]'); assert.ok((await page2.$$('#mSettings .mrow')).length >= 8); await page2.click('.mtoggle[data-k=toasts]'); assert.equal(await ev2(() => JSON.parse(localStorage.getItem('civSettings')).toasts), false); assert.equal(await ev2(() => document.getElementById('toastOn').checked), false);
    await page2.selectOption('.msel[data-k=detail]', 'high'); assert.equal(await ev2(() => __world.UIMap.R), 12); await page2.selectOption('.msel[data-k=speed]', '9'); assert.equal(await ev2(() => Menu.settings.speed), 9);
    await page2.click('[data-act=resetSettings]'); assert.equal(await ev2(() => Menu.settings.toasts), true); assert.equal(await ev2(() => __world.UIMap.R), 8); await page2.click('[data-s=settings] [data-act=back]');
  });
  await t('Idle mode keeps the world behind the menu and opens the full interface; Esc offers the way back', async () => {
    await page2.click('[data-act=modes]'); await page2.click('[data-act=idle]'); await page2.waitForTimeout(400); assert.ok(!(await page2.isVisible('#menu'))); assert.ok(await page2.isVisible('#topbar')); assert.equal(await ev2(() => __world.S.mode), 'idle');
    await page2.keyboard.press('Escape'); assert.ok(await page2.isVisible('#modeDialog .dlg')); await page2.click('[data-d=stay]'); assert.ok(!(await page2.isVisible('#modeDialog .dlg'))); await page2.click('#menuBtn'); await page2.click('[data-d=menu]'); await page2.waitForTimeout(500); assert.ok(await page2.isVisible('#menu')); assert.equal(await ev2(() => __world.S.mode), 'menu');
  });
  await t('Peasant mode: born into a world, a daily prompt with choices, outcomes, hunger and destiny', async () => {
    await page2.click('[data-act=modes]'); await page2.click('[data-act=peasantSetup]'); assert.ok((await page2.$$('#pEra option')).length === 4); await page2.click('[data-act=startPeasant]'); await page2.waitForTimeout(1500);
    assert.ok(await page2.isVisible('.pz-card') && await page2.isVisible('.pz-left')); assert.ok((await page2.textContent('.pz-dest')).includes('Destiny')); assert.ok((await page2.$$('.pz-opt')).length >= 2, 'choices'); assert.equal(await ev2(() => Peasant.p.player), true);
    const seen = new Set(); let prompts = 0; for (let i = 0; i < 160 && prompts < 45; i++) { const st = await ev2(() => ({ ph: Peasant.phase, id: Peasant.card && Peasant.card.id, n: Peasant.card ? Peasant.card.options.length : 0 })); if (st.ph === 'prompt') { seen.add(st.id); prompts++; await page2.keyboard.press(String(1 + Math.floor(Math.random() * st.n))); } else if (st.ph === 'outcome') await page2.keyboard.press(' '); else if (st.ph === 'dead') break; else await page2.waitForTimeout(30); }
    assert.ok(prompts >= 20 && seen.size >= 5, `played ${prompts} prompts, ${seen.size} kinds`); assert.ok((await ev2(() => Peasant.log.length)) > 10, 'a journal is kept'); assert.ok((await ev2(() => Peasant.day)) > 20, 'days pass');
  });
  await t('every situation in the deck can be built and every choice run in many states without errors', async () => {
    const r = await ev2(() => { const bad = [], H = Peasant.H, w = __world.S.world, p = Peasant.p; const save = { hunger: p.hunger, f: p.f, coin: p.coin, health: p.health, sick: p.sick, joy: p.joy, stress: p.stress, anger: p.anger, job: p.job, injury: p.injury, w: p.w, s: p.s };
      const states = [{}, { hunger: 0.9, f: 0 }, { hunger: 0.6, f: 3, coin: 12 }, { sick: 0.6, health: 0.4, injury: 0.5 }, { joy: 0.1, stress: 0.9, anger: 0.8 }, { job: 'miner', coin: 5 }, { job: 'farmer', f: 8 }, { job: null, w: 9, s: 9 }];
      let built = 0, ran = 0; for (const st of states) { Object.assign(p, save, st); for (const d of Peasant.deck) { const c = { w, p, nat: w.nat(p), age: 30, friends: 3, grown: 1, year: w.year }; let card = null; try { card = d.build(c); } catch (e) { bad.push(d.id + ' build: ' + e.message); continue; } if (!card) continue; built++; if (!card.title || !card.options || !card.options.length) bad.push(d.id + ' malformed'); for (const o of card.options) { Object.assign(p, save, st); try { const res = o.run(c); if (res && typeof res.text !== 'string') bad.push(d.id + '/' + o.k + ' no text'); ran++; } catch (e) { bad.push(d.id + '/' + o.k + ': ' + e.message); } if (![p.hunger, p.health, p.joy, p.stress, p.coin, p.f].every(Number.isFinite)) bad.push(d.id + '/' + o.k + ' NaN'); if (!p.alive) break; } } } Object.assign(p, save); return { bad, built, ran, kinds: Peasant.deck.length }; });
    assert.deepEqual(r.bad, []); assert.ok(r.kinds >= 28 && r.built >= 60 && r.ran >= 150, JSON.stringify(r));
  });
  await t('Peasant mode: death ends the life with a summary and a score; you can be born again', async () => {
    await ev2(() => { const p = Peasant.p; p.alive = true; p.aboard = 0; p.player = true; p.health = 0; p.hunger = 1; if (Peasant.phase === 'prompt') Peasant.choose(0); if (Peasant.phase === 'outcome') Peasant.continue(); }); await page2.waitForSelector('.pz-card.over', { timeout: 15000 }); assert.ok((await page2.textContent('.pz-card.over')).includes('Score')); assert.equal(await ev2(() => Peasant.phase), 'dead'); await page2.click('[data-again]'); await page2.waitForTimeout(1500); assert.equal(await ev2(() => Peasant.p.alive), true); assert.ok(await page2.isVisible('.pz-card'));
    await page2.click('#menuBtn'); await page2.click('[data-d=menu]'); await page2.waitForTimeout(500); assert.equal(await ev2(() => Peasant.active), false); assert.ok(!(await ev2(() => document.body.classList.contains('mode-peasant'))));
  });
  await t('God-King mode: choose a colony, mana, powers and cooldowns, laws, threats, shield, victory and defeat', async () => {
    await page2.click('[data-act=modes]'); await page2.click('[data-act=godSetup]'); await page2.selectOption('#gYears', '80'); await page2.click('[data-act=startGod]'); await page2.waitForTimeout(1200); assert.ok((await page2.$$('.gk-card')).length === 4); await page2.click('.gk-card'); await page2.waitForTimeout(600);
    for (const s of ['.gk-top', '.gk-left', '.gk-right', '.gk-bar']) assert.ok(await page2.isVisible(s), s); assert.equal((await page2.$$('.gk-pw')).length, 10); const g0 = await ev2(() => ({ mana: GodKing.mana, nat: GodKing.nat.id, player: GodKing.nat.player, label: __world.S.world.rulerLabel(GodKing.nat) })); assert.equal(g0.player, true); assert.match(g0.label, /God-King/);
    await ev2(() => { GodKing.mana = 150; GodKing.nat.hunger = 0.7; }); await page2.keyboard.press('4'); const r1 = await ev2(() => ({ mana: GodKing.mana, grain: GodKing.nat.grain, cd: GodKing.cd.manna })); assert.ok(r1.mana < 150 && r1.grain >= 60 && r1.cd > 0, 'manna cast'); await page2.keyboard.press('4'); assert.match(await ev2(() => GodKing.msg), /recharging/);
    await page2.keyboard.press('5'); assert.ok((await ev2(() => GodKing.nat.shield - __world.S.world.year)) > 1.5, 'shield'); assert.equal(await ev2(() => { const w = __world.S.world, p = w.people.find(q => q.nation === GodKing.nat.id); p.sick = 0; w.infect(p, 1); return p.sick; }), 0, 'a shielded person cannot catch a plague');
    await page2.keyboard.press('1'); assert.equal(await ev2(() => GodKing.tool), 'bless'); const pos = await ev2(() => { const s = __world.UIMap.toScreen(GodKing.nat.capital.x + 0.5, GodKing.nat.capital.y + 0.5); return { x: s.x + 20, y: s.y + 20 }; }); await page2.mouse.click(pos.x, pos.y); assert.equal(await ev2(() => GodKing.tool), null); assert.ok((await ev2(() => GodKing.cd.bless)) > 0, 'a targeted power is cast by clicking the map');
    await page2.fill('.gk-right input[data-e=tax]', '33'); await page2.dispatchEvent('.gk-right input[data-e=tax]', 'change'); assert.ok(Math.abs((await ev2(() => GodKing.nat.tax)) - 0.33) < 0.001, 'tax edict'); await page2.selectOption('.gk-right select[data-e=ration]', 'strict'); assert.equal(await ev2(() => GodKing.nat.ration), 'strict');
    const before = await ev2(() => ({ tax: GodKing.nat.tax, ration: GodKing.nat.ration })); await ev2(() => { const w = __world.S.world; for (let i = 0; i < 120 * 5; i++) w.step(); GodKing.nat.ruler && (GodKing.nat.ruler.pers.greed = 0.99); w.governYear(); w.foodYear(); }); assert.deepEqual(await ev2(() => ({ tax: GodKing.nat.tax, ration: GodKing.nat.ration })), before, 'AI rulers do not override your laws');
    await ev2(() => { __world.S.world.liveNations().forEach(o => { if (o !== GodKing.nat) { o.tension[GodKing.nat.id] = 0.9; GodKing.nat.tension[o.id] = 0.9; } }); GodKing.scan(); GodKing.render(); }); await page2.waitForTimeout(300); assert.ok((await page2.textContent('.gk-left')).includes('hostile'), 'threat alerts');
    await ev2(() => { GodKing.targetYears = 0.01; }); await page2.waitForSelector('.gk-endc.win', { timeout: 20000 }); assert.ok((await page2.textContent('.gk-endc')).includes('Score'));
    await page2.click('[data-g=again]'); await page2.waitForTimeout(1200); await page2.click('.gk-card'); await page2.waitForTimeout(400); await ev2(() => { const w = __world.S.world; w.people.filter(p => p.nation === GodKing.nat.id).forEach(p => { p.health = 0; }); for (let i = 0; i < 4; i++) w.step(); GodKing.scan(); }); await page2.waitForSelector('.gk-endc.lose', { timeout: 20000 }); assert.ok((await page2.textContent('.gk-endc')).includes('lost') || (await page2.textContent('.gk-endc')).includes('colony'));
    await page2.click('[data-g=menu]'); await page2.waitForTimeout(500); assert.equal(await ev2(() => GodKing.active), false); assert.ok(await page2.isVisible('#menu'));
  });
  await t('no console or page errors anywhere', async () => assert.deepEqual(errs, []));
  await browser.close(); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
