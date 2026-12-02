// Content pack 2: deposits, buildings, jobs, production chains, trade routes.
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path'), fs = require('fs');
['worldgen.js', 'nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js', 'civ_events.js', 'civ_resources.js', 'civ_sea.js', 'civ_food.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Civ, Brain } = globalThis, YEAR = Civ.YEAR, FOUNDERS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'founders.js'), 'utf8').match(/CIV_FOUNDERS = (.*);/s)[1]);
const mk = (o = {}) => new Civ.World(Object.assign({ seed: 21, nations: 2, noEvents: true, brains: Array.from({ length: 60 }, (_, i) => Brain.fromJSON(FOUNDERS[i % FOUNDERS.length])) }, o));
const know = (w, ...ids) => { for (const id of ids) { const inv = Civ.INVENTIONS.find(i => i.id === id); w.invSet.add(id); w.inventions.push({ id, name: inv.name, day: 0, year: 0 }); [].concat(inv.can || []).forEach(k => { w.can[k] = true; }); } };
const finite = w => w.liveNations().every(n => Object.values(n.stock || {}).every(Number.isFinite) && Number.isFinite(n.treasury));
const grow = (w, n = 6) => { w.census(); for (const nat of w.liveNations()) { nat.pop = 150; nat.treasury = 800; } for (let i = 0; i < n; i++) { w.liveNations().forEach(x => { x.bcd = 0; }); w.buildWorks(); } };

test('deposits: all five kinds exist, are placed on suitable terrain, and layout is deterministic per seed', () => {
  const w = mk(), counts = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < w.dep.length; i++) if (w.dep[i]) { counts[w.dep[i]]++; assert.ok(w.depAmt[i] > 100, 'rich seams'); const t = w.terrain[i]; if (w.dep[i] <= 2) assert.ok(t === Civ.T.HILL || t === Civ.T.MOUNT, 'metal in hills'); if (w.dep[i] === 4) assert.equal(t, Civ.T.SAND, 'salt on shores'); }
  for (let k = 1; k <= 5; k++) assert.ok(counts[k] >= 6, `kind ${k}: ${counts[k]}`); const w2 = mk(); assert.deepEqual(Array.from(w2.dep), Array.from(w.dep)); const w3 = mk({ seed: 22 }); assert.notDeepEqual(Array.from(w3.dep), Array.from(w.dep));
  assert.equal(w.depKnown(1), false, 'not discovered yet'); know(w, 'copper'); assert.ok(w.depKnown(1) && !w.depKnown(2));
});
test('inventions open the new buildings; new jobs and wages exist', () => {
  const w = mk(); assert.ok(!w.can.mine && !w.can.temple && !w.can.port); w.K = 20000; w.invSet.add('language'); for (let i = 0; i < 4; i++) w.checkInventions();
  for (const t of Object.keys(Civ.RES_BUILDINGS)) assert.ok(w.can[Civ.RES_BUILDINGS[t].can], t + ' unlocked'); assert.equal(Object.keys(Civ.RES_BUILDINGS).length, 10); assert.equal(Civ.NEW_JOBS.length, 6);
  assert.equal(w.wage({ job: 'priest' }), 0.3); assert.equal(w.wage({ job: 'farmer' }), 0.5); assert.equal(w.jobCode({ job: 'priest' }), 0.55, 'old brains see a neutral job code'); assert.ok(w.mods.war > 0, 'metal and gunpowder raise war strength');
});
test('mines open on known deposits, produce, and run dry', () => {
  const w = mk(); know(w, 'copper', 'pottery', 'cooking'); grow(w, 12); const mines = w.buildings.filter(b => b.type === 'mine'); assert.ok(mines.length >= 1, 'a mine was built'); w.updateTerritory(); for (const m of mines) { assert.ok(m.dep >= 1 && w.dep[m.y * Civ.W + m.x] === m.dep, 'on a deposit'); assert.equal(w.owner[m.y * Civ.W + m.x], m.nation, 'inside own land'); }
  w.staffWorks(); const nat = w.nations[mines[0].nation]; assert.ok(w.people.filter(p => p.job === 'miner' && p.nation === nat.id).length >= 1, 'miners hired'); const s0 = nat.stock[Civ.DEPOSITS[mines[0].dep].id]; w.staffedFrac = () => 1; for (let i = 0; i < 20; i++) w.dailyResources(); assert.ok(nat.stock[Civ.DEPOSITS[mines[0].dep].id] > s0 || nat.income.sales > 0, 'ore flows');
  const m = mines[0], i = m.y * Civ.W + m.x; w.depAmt[i] = 0.4; w.dailyResources(); assert.equal(m.type, null, 'exhausted mine closes'); assert.equal(w.dep[i], 0); assert.ok(finite(w));
});
test('smithy turns metal into tools that raise yields; tools wear out', () => {
  const w = mk(); know(w, 'copper'); grow(w, 12); const nat = w.liveNations()[0]; if (!w.countN('smithy', nat.id)) w.placeBuilding('smithy', Math.round(nat.capital.x) + 2, Math.round(nat.capital.y) + 2, 1, nat.id);
  w.res(nat); nat.stock.copper = 40; w.staffedFrac = () => 1; for (let i = 0; i < 80; i++) w.dailyResources(); assert.ok(nat.toolStock > 5 && nat.toolBonus > 0.02, `tools ${nat.toolStock.toFixed(1)} bonus ${nat.toolBonus}`); assert.ok(nat.toolBonus <= 0.12, 'capped');
  const p = w.people.find(x => x.nation === nat.id), before = nat.toolBonus; nat.stock.copper = 0; nat.stock.iron = 0; for (let i = 0; i < 400; i++) w.dailyResources(); assert.ok(nat.toolBonus < before, 'tools wear out without metal');
});
test('temples and taverns calm people; granaries feed the hungry in famine; library adds knowledge', () => {
  const w = mk(); know(w, 'burial', 'brewing', 'granary', 'alphabet'); grow(w, 14); const nat = w.liveNations()[0]; assert.ok(w.countN('temple', nat.id) + w.countN('tavern', nat.id) + w.countN('granary', nat.id) >= 2, 'civic buildings built'); w.staffWorks();
  const mine = w.people.filter(p => p.nation === nat.id); mine.forEach(p => { p.joy = 0.4; p.stress = 0.6; }); w.staffedFrac = () => 1; for (let i = 0; i < 30; i++) w.dailyResources(); assert.ok(mine.reduce((a, p) => a + p.joy, 0) / mine.length > 0.41 && mine.reduce((a, p) => a + p.stress, 0) / mine.length < 0.59, 'calmer');
  if (!w.countN('granary', nat.id)) w.placeBuilding('granary', 20, 20, 1, nat.id); w.foodState(nat); nat.grain = 80; nat.hunger = 0.8; mine.forEach(p => { p.hunger = 0.9; p.f = 0; }); w.foodTick(); assert.ok(mine.filter(p => p.f >= 2).length >= 1, 'the stores fed people'); assert.ok(nat.grain < 80);
  if (!w.countN('library', nat.id)) w.placeBuilding('library', 22, 22, 1, nat.id); const K = w.K; for (let i = 0; i < 100; i++) w.dailyResources(); assert.ok(w.K > K, 'scholars add knowledge');
});
test('barracks, walls and weapons make armies stronger and cities harder to take', () => {
  const w = mk(); w.census(); w.assignSoldiers(); const [a, b] = w.liveNations(), p0 = w.armyPower(a), wb = w.wallBonus(b);
  w.placeBuilding('barracks', 10, 10, 1, a.id); w.placeBuilding('barracks', 11, 10, 1, a.id); assert.ok(w.armyPower(a) > p0 * 1.2, 'barracks add strength'); const p1 = w.armyPower(a); w.mods.war = 0.3; assert.ok(w.armyPower(a) > p1 * 1.25, 'gunpowder adds strength');
  w.placeBuilding('walls', 12, 12, 1, b.id); assert.equal(w.wallBonus(b), wb + 0.25); w.placeBuilding('walls', 13, 12, 1, b.id); w.placeBuilding('walls', 14, 12, 1, b.id); assert.equal(w.wallBonus(b), 0.5, 'capped at two');
});
test('trade: surplus flows to a nation that lacks it, for coin and a tariff; war, embargo and missing links stop it', () => {
  const w = mk(); const [a, b] = w.liveNations(); w.res(a); w.res(b); w.border = w.border || {}; w.border[a.id * 64 + b.id] = 5; w.border[b.id * 64 + a.id] = 5; a.stock.iron = 40; b.stock.iron = 0; a.treasury = 100; b.treasury = 300; b.tariff = 0.2; const bt = b.treasury, at = a.treasury;
  w.tradeTick(); assert.ok(a.stock.iron < 40 && b.stock.iron > 0, 'iron moved'); assert.ok(a.treasury > at, 'seller paid'); assert.ok(b.treasury < bt, 'buyer paid'); assert.ok(Object.keys(w.routes).length === 1 && w.routesOf(a)[0].goods.iron > 0, 'route recorded'); assert.ok(a.income.trade > 0 && b.income.trade > 0, 'tariff counted as buyer income');
  const q = a.stock.iron; b.embargo.push(a.id); w.tradeTick(); assert.equal(a.stock.iron, q, 'embargo blocks'); b.embargo = []; w.declareWar && w.declareWar(a, b, 'test'); if (w.atWar(a, b)) { w.tradeTick(); assert.equal(a.stock.iron, q, 'war blocks'); }
  const w2 = mk(); const [c, d] = w2.liveNations(); w2.res(c); w2.res(d); c.stock.iron = 40; d.treasury = 500; w2.border = {}; w2.tradeTick(); assert.equal(c.stock.iron, 40, 'no border, no ports: no route');
  const w3 = mk(); const [e, f] = w3.liveNations(); w3.res(e); w3.res(f); e.stock.iron = 40; f.treasury = 1; w3.border = { [e.id * 64 + f.id]: 5, [f.id * 64 + e.id]: 5 }; w3.tradeTick(); assert.equal(e.stock.iron, 40, 'buyer cannot afford it');
});
test('rulers set tariffs and embargo hostile neighbours, lifting it when tension fades', () => {
  const w = mk(); const [a, b] = w.liveNations(); w.res(a); w.res(b); a.ruler.pers.greed = 0.9; a.ruler.pers.aggr = 0.9; for (let i = 0; i < 12; i++) w.tradeYear(); assert.ok(a.tariff > 0.15, 'greedy ruler taxes imports: ' + a.tariff);
  a.tension[b.id] = 0.95; w.tradeYear(); assert.ok(a.embargo.includes(b.id), 'embargo declared'); a.tension[b.id] = 0.2; w.tradeYear(); assert.ok(!a.embargo.includes(b.id), 'embargo lifted');
});
test('over 150 years the new economy runs: mines, smithies, ports, routes, jobs, nothing breaks', () => {
  const w = mk({ nations: 4, brains: Array.from({ length: 56 }, (_, i) => Brain.fromJSON(FOUNDERS[i % FOUNDERS.length])) }); for (let t = 0; t < YEAR * 150; t++) { w.step(); if (!w.people.length) break; }
  assert.ok(w.people.length > 100 && finite(w)); const types = new Set(w.buildings.filter(b => b.type).map(b => b.type)); for (const t of ['granary', 'temple', 'workshop', 'mine', 'smithy', 'library']) assert.ok(types.has(t), t + ' built');
  const jobs = new Set(w.people.map(p => p.job)); assert.ok(Civ.NEW_JOBS.filter(j => jobs.has(j)).length >= 3, 'new professions exist'); assert.ok(w.liveNations().some(n => n.toolBonus > 0), 'tools improve yields'); assert.ok(w.unpaidQuits < 30, 'wages are affordable: ' + w.unpaidQuits);
  assert.ok(w.people.every(p => Number.isFinite(p.x) && Number.isFinite(p.coin)), 'sane people');
});
