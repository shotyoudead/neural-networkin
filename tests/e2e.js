// End-to-end browser tests (Playwright + the pre-installed Chromium). Run: npm run e2e
const { chromium } = require('playwright'), path = require('path'), assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
async function t(name, fn) { try { await fn(); passed++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0] + (e.actual !== undefined ? ` (actual ${JSON.stringify(e.actual)}, expected ${JSON.stringify(e.expected)})` : '')); } }
const slide = (p, id, v) => p.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); }, [id, v]);

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const open = async (url, size = { width: 1500, height: 1000 }) => { const p = await browser.newPage({ viewport: size }); p.on('pageerror', e => errs.push(url.split('/').slice(-2).join('/') + ': ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); await p.goto(url); return p; };

  console.log('Living World');
  const wp = await open('file://' + path.join(root, 'index.html'), { width: 1650, height: 1050 });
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
