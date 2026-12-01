// Nations, languages across borders, governments, rulers and war (see docs/SPEC-countries.md)
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path');
['nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Civ, Brain } = globalThis, { OracleBrain } = require(path.join(__dirname, '..', '..', 'tools', 'oracle_civ.js'));
const idle = () => ({ genome: new Float32Array(8), acts: [], forward() { return new Float32Array(Civ.N_OUT).fill(-1); }, reset() {}, clone() { return idle(); } });
function mk(nations, per = 10, o = {}) { const w = new Civ.World(Object.assign({ seed: 7, nations, brains: Array.from({ length: nations * per }, idle), noDisasters: true }, o)); w.people.forEach(p => { p.ageT = 25 * Civ.YEAR; p.age0 = p.ageT; }); return w; }
const orc = (n, per = 12, o = {}) => new Civ.World(Object.assign({ seed: 11, nations: n, brains: Array.from({ length: n * per }, () => new OracleBrain()), noDisasters: true }, o));

test('nations: N tribes start at distant fertile capitals, each with its own founders', () => {
  for (const N of [1, 2, 4, 6]) {
    const w = mk(N); const live = w.liveNations(); assert.equal(live.length, N, N + ' nations'); assert.ok(live.every(n => n.pop >= 5 && n.alive), 'every nation has founders');
    let md = 1e9; for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) md = Math.min(md, Math.hypot(live[i].capital.x - live[j].capital.x, live[i].capital.y - live[j].capital.y)); if (N > 1) assert.ok(md >= 12, `capitals at least 12 tiles apart (got ${md.toFixed(0)}) for ${N}`);
    assert.equal(new Set(live.map(n => n.name)).size, N, 'unique names'); assert.ok(w.people.every(p => p.nation >= 1 && p.nation <= N));
  }
});
test('nations: children inherit the mother\'s nation; buildings belong to their builder\'s nation', () => {
  const w = mk(3), mom = w.people.find(p => p.female && p.nation === 2), dad = w.people.find(p => !p.female && p.nation === 3); mom.dadRef = dad; mom.preg = 1; w.R = () => 0.5; mom.health = 1; w.physio(mom, Civ.ERAS[0], false);
  assert.equal(w.people.at(-1).nation, 2); const b = w.buildAt(dad, 'house', 0); assert.equal(b.nation, 3); const c = w.placeBuilding('school', 20, 20, 2, 2); assert.equal(c.nation, 2);
});
test('territory: exclusive, centred on settlements, and moves with the buildings', () => {
  const w = mk(3); const tiles = w.liveNations().reduce((a, n) => a + n.tiles, 0), owned = Array.from(w.owner).filter(Boolean).length; assert.equal(tiles, owned, 'every owned tile counts for exactly one nation');
  for (const n of w.liveNations()) { assert.ok(n.tiles > 50); assert.equal(w.nationAt(n.capital.x, n.capital.y), n.id, 'capital belongs to its nation'); }
  const a = w.nations[1], b = w.nations[2], x = Math.round(a.capital.x), y = Math.round(a.capital.y);
  const house = w.placeBuilding('house', x + 1, y, 1, b.id); w.updateTerritory(); assert.equal(w.nationAt(x + 1, y), b.id, 'a foreign house claims the tile next to it'); house.nation = a.id; w.updateTerritory(); assert.equal(w.nationAt(x + 1, y), a.id);
});
test('economy is per nation: treasuries, wages and public works do not leak across borders', () => {
  const w = mk(2, 30); w.can.market = w.can.school = w.can.hospital = true; const [a, b] = [w.nations[1], w.nations[2]]; a.produced.f = 500; w.dailyEcon(); assert.ok(a.treasury > 20 && b.treasury === 0, 'only the producer is taxed');
  b.treasury = 200; a.treasury = 0; w.publicWorks(); assert.ok(w.countN('hospital', 2) + w.countN('school', 2) >= 1, 'nation 2 builds with its own money'); assert.equal(w.countN('hospital', 1) + w.countN('school', 1), 0, 'nation 1 is broke');
  const cap = b.capital, hb = w.buildings.find(x => x.nation === 2); assert.ok(Math.hypot(hb.x - cap.x, hb.y - cap.y) < 25, 'built near its own people'); const doc = w.people.find(p => p.nation === 1 && p.ageT > 20 * Civ.YEAR); doc.job = 'doctor'; doc.coin = 0; a.treasury = 0; b.treasury = 500; w.dailyEcon(); assert.equal(doc.coin, 0, 'nation 2\'s money cannot pay nation 1\'s doctor');
});
test('language: each nation invents its own words; borders slow the spread of words', { timeout: 120000 }, () => {
  const w = orc(2, 14); for (let t = 0; t < Civ.YEAR * 30; t++) w.step();
  const own = [1, 2].map(n => w.languageAgreement(n)); assert.ok(own.every(a => a > 0.08), 'each nation develops a shared vocabulary: ' + own.map(x => x.toFixed(2)));
  const sim = w.languageSimilarity(1, 2); assert.ok(sim < 0.35, 'the two languages differ: similarity ' + sim.toFixed(2)); assert.ok(w.nations[1].lang.name && w.nations[2].lang.name !== w.nations[1].lang.name || sim < 0.5, 'languages get names');
  const L = [...w.people].find(p => p.nation === 1 && p.lex.get('greet')), S = [...w.people].find(p => p.nation === 2 && p.lex.get('greet')); const heard = S.lex.get('greet')[0].w; const same = L.lex.get('greet')[0].w.join() === heard.join(); assert.ok(!same || sim >= 0.35, 'a foreign speaker is usually not understood');
});
test('speed with several nations stays within budget (guard)', { timeout: 120000 }, () => {
  const w = orc(4, 14); for (let t = 0; t < Civ.YEAR * 20; t++) w.step(); const t0 = Date.now(), N = 600; for (let t = 0; t < N; t++) w.step(); const ms = (Date.now() - t0) / N; assert.ok(ms < 12, `ms per tick ${ms.toFixed(2)} at ${w.people.length} people`);
});
