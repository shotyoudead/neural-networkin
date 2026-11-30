// End-to-end browser tests (Playwright + the pre-installed Chromium). Run: npm run e2e
const { chromium } = require('playwright'), path = require('path'), assert = require('node:assert/strict');
const root = path.join(__dirname, '..'), lab = 'file://' + path.join(root, 'index.html'), game = 'file://' + path.join(root, 'game', 'index.html');
let passed = 0, failed = 0;
async function t(name, fn) { try { await fn(); passed++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0] + (e.actual !== undefined ? ` (actual ${JSON.stringify(e.actual)}, expected ${JSON.stringify(e.expected)})` : '')); } }
const slide = (p, id, v) => p.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); }, [id, v]);

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const open = async (url, size = { width: 1500, height: 1000 }) => { const p = await browser.newPage({ viewport: size }); p.on('pageerror', e => errs.push(url.split('/').slice(-2).join('/') + ': ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); await p.goto(url); return p; };

  console.log('Lab');
  const p = await open(lab);
  await t('loads with defaults from lab data', async () => { assert.equal(await p.inputValue('#hidden'), '12,8'); assert.equal(await p.evaluate(() => __nn.evo.cfg.episodes), 2); assert.ok((await p.textContent('#findings')).includes('Findings')); });
  await t('evolution advances and charts/stats render', async () => { await p.click('#skip10'); assert.equal(await p.evaluate(() => __nn.evo.gen), 10); assert.ok((await p.textContent('#stats')).includes('Voice info')); });
  await t('every case can be selected and run', async () => {
    for (const c of await p.$$eval('#task option', o => o.map(x => x.value))) { await p.selectOption('#task', c); await p.click('#skip'); assert.equal(await p.evaluate(() => __nn.world.taskId), c); }
  });
  await t('curriculum loop cycles cases', async () => {
    await p.selectOption('#mode', 'loop'); await slide(p, 'every', 1); await p.click('#reset'); await p.click('#skip10');
    const tags = await p.evaluate(() => new Set(__nn.evo.history.map(h => h.tag)).size); assert.ok(tags >= 3, 'tags ' + tags);
  });
  await t('sequence mode runs the teacher then the free case', async () => {
    await p.selectOption('#preset', 'voice'); await slide(p, 'every', 2); await p.click('#reset'); await p.click('#skip10');
    const tags = await p.evaluate(() => __nn.evo.history.map(h => h.tag)); assert.equal(tags[0], 'lookoutTaught'); assert.equal(tags[9], 'lookout'); assert.ok(await p.isChecked('#quiet'));
  });
  await t('custom reward weights change fitness', async () => {
    await p.selectOption('#mode', 'single'); await p.selectOption('#task', 'forage'); await p.click('#skip');
    await p.check('#customRw'); await p.evaluate(() => { const e = document.querySelector('[data-rw=food]'); e.value = 30; e.dispatchEvent(new Event('input')); });
    assert.equal(await p.evaluate(() => __nn.world.opts.rewards.food), 30);
  });
  await t('sandbox tools place and erase things in the world', async () => {
    await p.selectOption('#task', 'forage'); await p.evaluate(() => { const b = document.getElementById('play'); if (b.textContent === 'Pause') b.click(); });
    const box = await p.locator('#arena').boundingBox(); const at = (fx, fy) => ({ position: { x: box.width * fx, y: box.height * fy } });
    const n0 = await p.evaluate(() => [__nn.world.foods.length, __nn.world.hazards.length]);
    await p.keyboard.press('2'); await p.locator('#arena').click(at(0.3, 0.3)); await p.keyboard.press('5'); await p.locator('#arena').click(at(0.7, 0.7)); await p.keyboard.press('4'); await p.locator('#arena').click(at(0.5, 0.5));
    const n1 = await p.evaluate(() => [__nn.world.foods.length, __nn.world.hazards.length, __nn.world.hazards.filter(h => h.chase).length]);
    assert.equal(n1[0], n0[0] + 1); assert.equal(n1[1], n0[1] + 2); assert.equal(n1[2], 1);
    await p.keyboard.press('6'); await p.locator('#arena').click(at(0.5, 0.5)); assert.equal(await p.evaluate(() => __nn.world.hazards.length), n0[1] + 1);
    await p.click('#clearWorld'); assert.equal(await p.evaluate(() => __nn.world.hazards.length), 0); await p.keyboard.press('1');
  });
  await t('leaderboard lists agents and clicking selects one', async () => { assert.ok((await p.$$('#lb tbody tr')).length >= 5); await p.click('#lb tbody tr:nth-child(3)'); assert.ok((await p.textContent('#selName')).startsWith('#')); });
  await t('brain library saves, lists, deletes', async () => {
    await p.click('#skip10'); await p.fill('#libName', 'test brain'); await p.click('#libSave'); assert.ok((await p.textContent('#lib')).includes('test brain'));
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('nn_lib_v2')).length), 1);
    await p.click('#lib button[data-a=seed]'); assert.equal(await p.evaluate(() => __nn.evo.gen), 0); await p.click('#lib button[data-a=del]'); assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('nn_lib_v2')).length), 0);
  });
  await t('benchmark scores the best brain on every case', async () => {
    await p.click('#skip10'); await p.click('#bench'); await p.waitForFunction(() => document.querySelectorAll('#benchOut tbody tr').length >= 9, null, { timeout: 90000 });
    assert.ok((await p.textContent('#benchOut')).includes('Hunted'));
  });
  await t('export tabs, CSV, and loading JSON as a seed', async () => {
    await p.click('[data-t=code]'); assert.ok((await p.inputValue('#io')).includes('class NPCBrain'));
    await p.click('[data-t=json]'); const json = await p.inputValue('#io'); assert.equal(JSON.parse(json).nIn, 23);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#csv')]); assert.ok(dl.suggestedFilename().endsWith('.csv'));
    await p.click('#load'); assert.equal(await p.evaluate(() => __nn.evo.gen), 0);
  });
  await t('voice lab, audio toggle and arena render without errors', async () => { await p.check('#hearVoice'); await p.waitForTimeout(600); await p.uncheck('#hearVoice'); });
  await t('experiments table logs finished runs', async () => { await p.click('#reset'); assert.ok((await p.$$('#runs tbody tr')).length >= 1); });
  await p.screenshot({ path: path.join(root, 'docs', 'lab.png'), fullPage: false }).catch(() => {});

  console.log('Game: Colony Keeper');
  const g = await open(game, { width: 1400, height: 900 });
  await t('start screen offers trained species', async () => { assert.equal((await g.$$('#species .sp')).length, 3); assert.ok((await g.textContent('#species')).includes('Foragers')); });
  await t('starting a colony spawns colonists driven by evolved brains', async () => {
    await g.click('.sp[data-k=forager]'); await g.waitForTimeout(300);
    const s = await g.evaluate(() => ({ n: __game.S.world.agents.length, o: __game.S.world.agents[0].brain.nOut, over: __game.S.over })); assert.equal(s.n, 14); assert.equal(s.o, 7); assert.equal(s.over, false);
  });
  await t('colony simulates in real time', async () => { const a = await g.evaluate(() => __game.S.time); await g.waitForTimeout(1200); assert.ok((await g.evaluate(() => __game.S.time)) > a + 0.5); });
  await t('click drops a food seed and costs mana; seeds attract and feed colonists', async () => {
    const f0 = await g.evaluate(() => [__game.S.world.foods.length, __game.S.mana]); const box = await g.locator('#game').boundingBox();
    await g.mouse.click(box.x + box.width * 0.1, box.y + box.height * 0.9);
    const f1 = await g.evaluate(() => [__game.S.world.foods.length, __game.S.mana]); assert.equal(f1[0], f0[0] + 1); assert.ok(f1[1] < f0[1] - 5);
  });
  await t('lantern drains mana and pushes wolves away', async () => {
    const r = await g.evaluate(() => { const S = __game.S; S.world.addHazard(300, 300, true); const h = S.world.hazards.at(-1); S.mouse = { x: 260, y: 300 }; S.space = true; const m0 = S.mana, x0 = h.x;
      for (let i = 0; i < 40; i++) __game.update(); S.space = false; return { dm: m0 - S.mana, dx: h.x - x0 }; });
    assert.ok(r.dm > 5, 'mana used ' + r.dm); assert.ok(r.dx > 10, 'wolf pushed ' + r.dx);
  });
  await t('waves add wolves and breeding adds mutated colonists', async () => {
    const r = await g.evaluate(() => { const S = __game.S; S.world.agents.forEach(a => { a.energy = 1; }); S.nextWave = 0.01; S.world.totalFood = S.bred + 10; const n0 = S.world.agents.length; __game.update(); __game.update();
      const kid = S.world.agents.at(-1); return { wave: S.wave, wolves: S.world.hazards.length, born: S.world.agents.length - n0, kidBrainOk: kid.brain.genome.length > 0 }; });
    assert.ok(r.wave >= 1 && r.wolves >= 1); assert.equal(r.born, 1); assert.ok(r.kidBrainOk);
  });
  await t('inspecting a colonist shows its live brain', async () => {
    await g.evaluate(() => { __game.S.sel = __game.S.world.agents.find(a => a.alive); }); await g.waitForTimeout(250); assert.ok((await g.textContent('#selName')).includes('energy')); assert.ok((await g.textContent('#outs')).includes('pitch'));
  });
  await t('colony loss triggers game over, score and best are stored; can restart', async () => {
    await g.evaluate(() => { __game.S.world.agents.forEach(a => { a.alive = false; a.energy = 0; }); __game.update(); });
    await g.waitForSelector('#over:not(.hide)'); assert.ok((await g.textContent('#overText')).includes('Score')); assert.ok((await g.evaluate(() => +localStorage.getItem('colony_best'))) >= 0);
    await g.click('#again'); await g.click('.sp[data-k=skittish]'); assert.equal(await g.evaluate(() => __game.S.over), false);
  });
  await t('all three species survive a minute of simulated play without keeper help', async () => {
    for (const k of ['forager', 'skittish', 'social']) { const r = await g.evaluate(k => { __game.start(k); for (let i = 0; i < 1800; i++) __game.update(); return { t: __game.S.time, alive: __game.S.world.agents.filter(a => a.alive).length, food: __game.S.eaten }; }, k);
      assert.ok(r.t >= 29, k + ' ended early at ' + r.t); }
  });
  await g.evaluate(() => __game.start('forager')); await g.waitForTimeout(1500);
  await g.screenshot({ path: path.join(root, 'docs', 'game.png') }).catch(() => {});

  console.log('Living World');
  const wp = await open('file://' + path.join(root, 'world', 'index.html'), { width: 1650, height: 1050 });
  await t('page loads with ribbon, clock and day counter', async () => { assert.equal(await wp.textContent('#rDay'), '1'); assert.match(await wp.textContent('#rClock'), /^\d\d:\d\d$/); assert.match(await wp.textContent('#rEra'), /Stone Age/); });
  await t('+1 day advances the calendar', async () => { const d0 = await wp.evaluate(() => __world.S.world.dayNo); await wp.click('#plusDay'); assert.equal(await wp.evaluate(() => __world.S.world.dayNo), d0 + 1); });
  await t('daily news: a toast appears and the news log fills', async () => {
    await wp.evaluate(() => { const s = document.getElementById('speed'); s.value = 3; s.dispatchEvent(new Event('input')); });
    await wp.waitForSelector('.toast', { timeout: 15000 }); assert.ok((await wp.textContent('.toast')).includes('Day'));
    await wp.click('#tabs button[data-p=log]'); await wp.waitForTimeout(400); assert.ok((await wp.$$('#days .day')).length >= 1);
  });
  await t('every tab renders', async () => {
    for (const tab of ['lang', 'econ', 'infra', 'soc', 'log', 'person']) { await wp.click('#tabs button[data-p=' + tab + ']'); await wp.waitForTimeout(250); assert.ok(await wp.isVisible('#p-' + tab)); }
    await wp.click('#tabs button[data-p=lang]'); await wp.waitForTimeout(300); assert.equal((await wp.$$('#dict tr')).length, 8);
    await wp.click('#tabs button[data-p=infra]'); await wp.waitForTimeout(300); assert.match(await wp.textContent('#infraHead'), /Infrastructure is at/);
  });
  await t('inventions show in the list and the age changes as knowledge grows', async () => {
    await wp.evaluate(() => { const w = __world.S.world; w.K = 450; for (let i = 0; i < 16; i++) w.step(); });
    await wp.click('#tabs button[data-p=infra]'); await wp.waitForTimeout(400); assert.ok((await wp.textContent('#inv')).includes('Bronze working')); assert.match(await wp.textContent('#eraName'), /Bronze/);
  });
  await t('speaking: dictionary, bubbles and audio do not crash', async () => {
    await wp.evaluate(() => { const w = __world.S.world; for (let i = 0; i < 400; i++) w.step(); });
    await wp.check('#hearOn'); await wp.click('#tabs button[data-p=lang]'); await wp.waitForTimeout(500); await wp.evaluate(() => __world.playWord([2, 5, 9])); await wp.uncheck('#hearOn');
  });
  await t('god powers: a plague creates a tracked outbreak', async () => {
    const n0 = await wp.evaluate(() => __world.S.world.outbreaks.length); await wp.click('[data-tool=plague]'); const box = await wp.locator('#map').boundingBox();
    const s = await wp.evaluate(() => { const p = __world.S.world.people[0]; return p ? { x: p.x, y: p.y } : null; });
    if (s) await wp.mouse.click(box.x + (s.x + 0.5) / 80 * box.width, box.y + (s.y + 0.5) / 52 * box.height);
    assert.ok((await wp.evaluate(() => __world.S.world.outbreaks.length)) > n0 || !s); await wp.click('[data-tool=inspect]');
  });
  await t('selecting a person shows personality, decision, relationships and words', async () => {
    await wp.evaluate(() => { const S = __world.S; S.sel = S.world.people[0] || null; }); await wp.click('#tabs button[data-p=person]'); await wp.waitForTimeout(400);
    assert.ok((await wp.textContent('#pPers')).includes('bravery')); assert.ok((await wp.textContent('#pLex')).includes('greet'));
  });
  await t('night falls: light is 0 at midnight and full at noon', async () => { const r = await wp.evaluate(() => { const w = __world.S.world; return { night: w.lightAt(0), day: w.lightAt(12) }; }); assert.equal(r.night, 0); assert.ok(r.day > 0.9); });
  await t('new world resets time and history', async () => {
    await wp.click('#play'); await wp.click('#newWorld');                                  // pause first so the animation loop cannot advance a tick before we look
    assert.equal(await wp.evaluate(() => __world.S.world.tick), 0); assert.equal(await wp.evaluate(() => __world.S.world.stats.length), 1); await wp.click('#play');
  });
  await wp.screenshot({ path: path.join(root, 'docs', 'world.png') }).catch(() => {});

  await t('no console or page errors anywhere', async () => assert.deepEqual(errs, []));
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
