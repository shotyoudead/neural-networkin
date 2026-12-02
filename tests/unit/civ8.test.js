// Support for the game modes in the engine: a human-controlled person, a player-run nation, divine shield.
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path'), fs = require('fs');
['worldgen.js', 'nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js', 'civ_events.js', 'civ_resources.js', 'civ_sea.js', 'civ_food.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Civ, Brain } = globalThis, YEAR = Civ.YEAR, FO = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'founders.js'), 'utf8').match(/CIV_FOUNDERS = (.*);/s)[1]);
const mk = (o = {}) => new Civ.World(Object.assign({ seed: 31, nations: 3, noEvents: true, brains: Array.from({ length: 42 }, (_, i) => Brain.fromJSON(FO[i % FO.length])) }, o));

test('a person with player=true makes no decisions of their own but still lives, ages and gets hungry', () => {
  const w = mk(); const p = w.people.find(q => q.ageT > 15 * YEAR), calls = []; p.player = true; w.playerTick = q => { calls.push(q.id); }; const x0 = p.x, y0 = p.y, h0 = p.hunger; for (let i = 0; i < 80; i++) w.step();
  assert.ok(calls.length >= 60 && calls.every(id => id === p.id), 'the engine is asked each tick'); assert.equal(p.x, x0); assert.equal(p.y, y0); assert.ok(p.hunger > h0, 'hunger still builds'); assert.ok(p.ageT > 15 * YEAR);
  w.playerTick = q => { w.moveTo(q, 0.5, 0); }; const x1 = p.x; for (let i = 0; i < 10; i++) w.step(); assert.ok(p.x !== x1, 'the body can be driven by the game mode');
});
test('players are never assigned jobs by the village', () => {
  const w = mk({ startK: 2800 }); for (let i = 0; i < YEAR * 3; i++) w.step(); const p = w.people.find(q => q.ageT > 22 * YEAR && q.ageT < 40 * YEAR && !q.job && !q.office); if (!p) return; p.player = true; p.job = null; for (let i = 0; i < YEAR * 4; i++) { w.step(); if (!p.alive) break; } assert.ok(!p.job || !p.alive, 'no job forced on the player: ' + p.job);
});
test('divine shield blocks plagues, and a shielded defender is much harder to beat', () => {
  const w = mk(); const [a, d] = w.liveNations(); w.census(); const victim = w.people.find(q => q.nation === d.id); d.shield = w.year + 2; victim.sick = 0; w.infect(victim, 1); assert.equal(victim.sick, 0, 'shielded'); d.shield = 0; w.infect(victim, 1); assert.ok(victim.sick > 0, 'unshielded catches it'); victim.sick = 0;
  const ratio = shield => { const w2 = mk(); const [x, y] = w2.liveNations(); w2.census(); w2.assignSoldiers(); w2.armyPower = () => 100; y.shield = shield ? w2.year + 2 : 0; const war = w2.declareWar(x, y, 't'); w2.battle(war, x, y); return war.lastRatio; };
  assert.ok(ratio(true) < ratio(false) * 0.8, `the shield tilts battles: attacker share ${ratio(true).toFixed(2)} vs ${ratio(false).toFixed(2)}`);
});
test('a player-run nation keeps your laws and measures unrest through approval', () => {
  const w = mk(); const n = w.liveNations()[0]; w.census(); n.player = true; n.tax = 0.31; n.milFrac = 0.22; w.setRation(n, 'strict', true); n.ruler.pers.greed = 0.99; n.ruler.pers.honest = 0.01; n.ruler.pers.aggr = 0.99;
  for (let i = 0; i < 6; i++) { w.governYear(); w.foodYear(); } assert.equal(n.tax, 0.31); assert.equal(n.milFrac, 0.22); assert.equal(n.ration, 'strict'); assert.equal(n.gov, 'monarchy', 'no coup, election or seizure of power'); assert.match(w.rulerLabel(n), /God-King/);
  n.opinion = 0.05; n.unrest = 1.5; w.governYear(); w.governYear(); assert.ok(n.unrestYears >= 2, 'years of rage are counted for the revolt rule'); n.opinion = 0.9; for (let i = 0; i < 5; i++) { n.opinion = 0.9; w.governYear(); } assert.ok(n.unrest < 1.35 && n.unrestYears === 0, 'happy people calm down');
});
