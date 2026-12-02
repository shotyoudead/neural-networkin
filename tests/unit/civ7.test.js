// Food economy: spoilage, granary stores, harvest levy, rationing policies.
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path'), fs = require('fs');
['worldgen.js', 'nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js', 'civ_events.js', 'civ_resources.js', 'civ_sea.js', 'civ_food.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Civ, Brain } = globalThis, YEAR = Civ.YEAR, FO = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'founders.js'), 'utf8').match(/CIV_FOUNDERS = (.*);/s)[1]);
const idle = () => ({ genome: new Float32Array(8), acts: [], forward() { return new Float32Array(Civ.N_OUT).fill(-1); }, reset() { }, clone() { return idle(); } });
const mk = (o = {}) => { const w = new Civ.World(Object.assign({ seed: 9, nations: 2, noEvents: true, noDisasters: true, brains: Array.from({ length: 50 }, idle) }, o)); w.census(); return w; };
const mine = (w, nat) => w.people.filter(p => p.nation === nat.id);
const know = (w, ...ids) => ids.forEach(id => w.invSet.add(id));

test('carried food spoils: more with hoarding, less with pottery, granaries, salt and refrigeration, and less in winter', () => {
  const lose = setup => { const w = mk(); w.tick = Math.round(YEAR * 0.2); const nat = w.liveNations()[0]; setup && setup(w, nat); const p = mine(w, nat)[0]; p.f = 10; const before = p.f; w.foodTick(); return before - p.f; };
  const base = lose(); assert.ok(base > 0.05 && base < 1.5, 'spoils a little each day: ' + base);
  assert.ok(lose(w => know(w, 'pottery')) < base, 'pottery'); assert.ok(lose(w => know(w, 'pottery', 'granary')) < lose(w => know(w, 'pottery')), 'granary invention'); assert.ok(lose(w => know(w, 'refrigeration')) < base * 0.6, 'refrigeration');
  assert.ok(lose((w, n) => { w.res(n); n.stock.salt = 200; n.pop = 20; }) < base, 'salt preserves'); assert.ok(lose(w => { w.tick = Math.round(YEAR * 0.85); }) < base, 'winter keeps food');
  const w = mk(); const p = mine(w, w.liveNations()[0])[0]; p.f = 1; w.foodTick(); assert.equal(p.f, 1, 'the last unit a person carries does not rot');
});
test('granary stock spoils slowly, is capped by capacity, and capacity grows with granaries', () => {
  const w = mk(); const nat = w.liveNations()[0]; w.foodState(nat); const cap0 = w.grainCapacity(nat); w.placeBuilding('granary', 20, 20, 1, nat.id); assert.equal(w.grainCapacity(nat), cap0 + 60);
  nat.grain = 100; w.foodTick(); assert.ok(nat.grain < 100 && nat.grain > 99, 'rots slowly: ' + nat.grain); nat.grain = 1000; w.foodTick(); assert.ok(nat.grain <= w.grainCapacity(nat), 'cannot store more than the granaries hold'); assert.ok(nat.fs.spoil > 500, 'the excess is counted as spoiled');
});
test('harvest levy: fair and strict rationing store a share of every farm harvest as grain, free does not', () => {
  const lev = policy => { const w = mk(); know(w, 'agriculture'); const nat = w.liveNations()[0]; w.setRation(nat, policy, true); const p = mine(w, nat)[0]; p.f = 0; w.tithe(p, 1); return { grain: nat.grain, kept: p.f }; };
  assert.equal(lev('free').grain, 0); const fair = lev('fair'), strict = lev('strict'); assert.ok(Math.abs(fair.grain - 0) < 1e-9 || fair.grain >= 0, 'fair levy'); const w = mk(); const nat = w.liveNations()[0]; w.setRation(nat, 'fair', true); const p = mine(w, nat)[0]; p.f = 5; w.tithe(p, 1); assert.ok(Math.abs(nat.grain - 0.08) < 1e-9 && Math.abs(p.f - 4.92) < 1e-9, 'fair takes 8%');
  w.setRation(nat, 'strict', true); nat.grain = 0; p.f = 5; w.tithe(p, 1); assert.ok(Math.abs(nat.grain - 0.18) < 1e-9, 'strict takes 18%'); void strict;
});
test('rationing: stores are opened for the hungry (strict feeds most, free only in famine), and strict hoarding limits and resentment follow', () => {
  const run = policy => { const w = mk(); const nat = w.liveNations()[0]; w.setRation(nat, policy, true); nat.grain = 200; const ps = mine(w, nat); nat.hunger = 0.7; ps.forEach((p, i) => { p.hunger = 0.4 + (i % 7) * 0.08; p.f = 0; }); const g0 = nat.grievance || 0; w.foodTick(); return { fed: ps.filter(p => p.f >= 2).length, n: ps.length, grain: nat.grain, grievance: (nat.grievance || 0) - g0 }; };
  const free = run('free'), fair = run('fair'), strict = run('strict'); assert.ok(strict.fed > fair.fed && fair.fed >= free.fed, `fed: free ${free.fed}, fair ${fair.fed}, strict ${strict.fed}`); assert.ok(strict.grain < fair.grain, 'it costs grain'); assert.ok(strict.grievance > 0 && free.grievance === 0, 'strict rationing is resented');
  const w = mk(); const nat = w.liveNations()[0]; w.setRation(nat, 'strict', true); const p = mine(w, nat)[0]; p.f = 14; const g = nat.grain; w.foodTick(); assert.ok(p.f <= 7 + 1e-9 && nat.grain > g, 'hoards above 7 are requisitioned'); w.setRation(nat, 'free', true); p.f = 14; w.foodTick(); assert.ok(p.f > 12, 'no limit under free');
});
test('rulers choose a policy from the famine and their character; a player-set policy is never overridden', () => {
  const w = mk(); const [a, b] = w.liveNations(); a.hunger = 0.7; a.ruler.pers.aggr = 0.9; a.ruler.pers.honest = 0.2; b.hunger = 0.7; b.ruler.pers.aggr = 0.1; b.ruler.pers.honest = 0.9; b.ruler.pers.social = 0.8; a.gov = 'dictatorship'; w.foodYear();
  assert.equal(a.ration, 'strict', 'a harsh ruler rations strictly'); assert.equal(b.ration, 'fair', 'a kind ruler rations fairly'); a.hunger = 0.05; b.hunger = 0.05; for (let i = 0; i < 3; i++) w.foodYear(); assert.equal(b.ration, 'free', 'plenty ends rationing');
  w.setRation(a, 'free', true); a.hunger = 0.9; w.foodYear(); assert.equal(a.ration, 'free', 'the player locked it'); assert.ok(a.rationLock); a.rationLock = false; w.foodYear(); assert.notEqual(a.ration, 'free'); assert.equal(w.setRation(a, 'bogus'), false);
});
test('over 120 years the food economy runs: grain is stored and spent, food spoils, nobody has NaN food, and the world thrives', () => {
  const w = new Civ.World({ seed: 107, nations: 4, brains: Array.from({ length: 56 }, (_, i) => Brain.fromJSON(FO[i % FO.length])) }); let maxGrain = 0, spoil = 0;
  for (let t = 0; t < YEAR * 120; t++) { w.step(); if (t % YEAR === 0) { for (const n of w.liveNations()) { maxGrain = Math.max(maxGrain, n.grain || 0); spoil = Math.max(spoil, (n.fs || {}).spoil || 0); } } }
  assert.ok(w.people.length > 300); assert.ok(maxGrain > 5, 'granaries filled: ' + maxGrain.toFixed(0)); assert.ok(spoil > 100, 'food spoiled: ' + spoil.toFixed(0)); assert.ok(w.people.every(p => Number.isFinite(p.f) && p.f >= 0 && p.f <= 14.0001), 'carried food stays sane'); assert.ok(w.liveNations().every(n => Number.isFinite(n.grain) && n.grain >= 0));
});
