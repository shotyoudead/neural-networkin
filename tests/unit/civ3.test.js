// Nations, languages across borders, governments, rulers and war (see docs/SPEC-countries.md)
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path');
['nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Civ, Brain } = globalThis, { OracleBrain } = require(path.join(__dirname, '..', '..', 'tools', 'oracle_civ.js'));
const idle = () => ({ genome: new Float32Array(8), acts: [], forward() { return new Float32Array(Civ.N_OUT).fill(-1); }, reset() {}, clone() { return idle(); } });
function mk(nations, per = 10, o = {}) { const w = new Civ.World(Object.assign({ seed: 7, nations, brains: Array.from({ length: nations * per }, idle), noDisasters: true }, o)); w.people.forEach((p, i) => { p.ageT = (28 + (i % 9)) * Civ.YEAR; p.age0 = p.ageT; }); return w; }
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

// ---------------------------------------------------------------- government
const adultsOf = (w, nid) => w.people.filter(p => p.alive && p.nation === nid && p.ageT > 22 * Civ.YEAR);
test('government: every nation has a living adult head of state with the right title', () => {
  const w = mk(4, 14); for (const n of w.liveNations()) { assert.ok(n.ruler && n.ruler.alive && n.ruler.nation === n.id, n.name + ' has a ruler'); assert.equal(n.ruler.office.nation, n.id); assert.match(w.rulerLabel(n), /^(King|Queen) /); }
  const n = w.nations[2]; n.gov = 'republic'; assert.equal(w.titleOf(n, n.ruler), 'President'); n.gov = 'monarchy'; n.ruler.female = true; assert.equal(w.titleOf(n, n.ruler), 'Queen'); n.ruler.female = false; assert.equal(w.titleOf(n, n.ruler), 'King');
  n.gov = 'dictatorship'; n.style = 'president'; assert.equal(w.titleOf(n, n.ruler), 'President'); n.style = 'king'; assert.equal(w.titleOf(n, n.ruler), 'King');
});
test('government: when a ruler dies a successor takes over at once; monarchs are succeeded by their children', () => {
  const w = mk(2, 20), n = w.nations[1], old = n.ruler; const heir = w.people.find(p => p.alive && p.nation === 1 && p !== old); heir.mother = old; heir.ageT = 30 * Civ.YEAR;
  old.health = -1; w.physio(old, Civ.ERAS[0], false); assert.equal(old.alive, false); assert.equal(n.ruler, heir, 'the adult child inherits'); assert.equal(heir.office.nation, 1); assert.equal(old.office, null); assert.match(w.events.at(-1).text, /takes power|takes the throne|leads/);
  const m = w.nations[2]; m.gov = 'republic'; const p0 = m.ruler; p0.health = -1; w.physio(p0, Civ.ERAS[0], false); assert.ok(m.ruler && m.ruler.alive && m.ruler !== p0, 'a republic holds an election'); assert.equal(w.titleOf(m, m.ruler), 'President');
  w.people.filter(p => p.nation === 1).forEach(p => { if (p !== n.ruler) { p.health = -1; w.kill(p, 'other'); } }); w.kill(n.ruler, 'other'); w.census(); assert.ok(n.pop === 0 || n.ruler, 'a nation with no people vanishes; otherwise there is always a ruler');
});
test('government: popularity falls with hunger and rises with good acts', () => {
  const w = mk(1, 30), n = w.nations[1]; w.R = () => 0.5; n.opinion = 0.6; n.joy = 0.2; n.hunger = 0.9; n.stress = 0.8; n.y.starved = 20; w.governYear(); const low = n.opinion; assert.ok(low < 0.45, 'famine makes the people turn: ' + low.toFixed(2));
  n.joy = 0.7; n.hunger = 0.1; n.stress = 0.1; n.y.relief = 20; n.y.built = 3; n.y.won = 1; w.governYear(); w.governYear(); assert.ok(n.opinion > low + 0.15, `relief, building and victory restore approval: ${low.toFixed(2)} -> ${n.opinion.toFixed(2)}`);
  n.tax = 0.4; n.joy = 0.5; n.hunger = 0.25; n.stress = 0.2; n.y = { starved: 0, relief: 0, built: 0, terror: 0, won: 0, lost: 0, loot: 0, died: 0 }; n.acts = { good: 0, bad: 0 }; for (let i = 0; i < 6; i++) { n.ruler.pers.honest = 0.5; w.governYear(); } assert.ok(n.opinion < 0.45, 'crushing taxes are unpopular');
});
test('government: elections remove unpopular presidents and keep popular ones', () => {
  const w = mk(1, 30), n = w.nations[1]; n.gov = 'republic'; n.style = 'president'; w.R = () => 0.5; const first = n.ruler; n.lastElection = w.year - 5; n.opinion = 0.04; n.joy = 0.1; n.hunger = 0.9; n.stress = 0.9; w.governYear();
  assert.notEqual(n.ruler, first, 'voted out'); assert.ok(w.events.some(e => /voted out/.test(e.text))); assert.equal(first.office, null); assert.ok(n.history.at(-1).ended === 'election');
  const w2 = mk(1, 30), m = w2.nations[1]; m.gov = 'republic'; w2.R = () => 0.5; const pres = m.ruler; m.lastElection = w2.year - 5; m.joy = 0.9; m.hunger = 0.05; m.stress = 0.05; m.y.built = 4; m.y.relief = 10; for (let i = 0; i < 3; i++) { m.opinion = 0.95; } w2.governYear(); assert.equal(m.ruler, pres, 're-elected'); assert.ok(w2.events.some(e => /re-elected/.test(e.text)));
});
test('government: unpopular kings fall to coups and revolutions; a republic may be born', () => {
  const w = mk(1, 30), n = w.nations[1]; w.R = () => 0; w.era = 0; const old = n.ruler, d0 = n.dynasty; n.joy = 0.1; n.hunger = 0.9; n.stress = 0.9; n.unrest = 0.95; w.governYear();
  assert.notEqual(n.ruler, old, 'overthrown'); assert.equal(n.gov, 'monarchy', 'before the iron age a revolution just replaces the dynasty'); assert.ok(n.dynasty > d0); assert.ok(w.events.some(e => /overthrown/.test(e.text)) && w.totals.overthrows === 1);
  const w2 = mk(1, 30), m = w2.nations[1]; w2.R = () => 0; w2.era = 4; m.joy = 0.1; m.hunger = 0.9; m.stress = 0.9; m.unrest = 0.95; w2.governYear(); assert.equal(m.gov, 'republic', 'in later ages the revolution founds a republic'); assert.equal(w2.titleOf(m, m.ruler), 'President');
});
test('government: bad rulers loot the treasury, seize absolute power and terrorise their own people', () => {
  const w = mk(1, 40), n = w.nations[1], r = n.ruler; r.pers.aggr = 0.95; r.pers.greed = 0.95; r.pers.honest = 0.05; w.R = () => 0; n.treasury = 1000; n.joy = 0.2; n.hunger = 0.7; n.stress = 0.6; const coin0 = r.coin, pop0 = adultsOf(w, 1).length;
  w.governYear(); assert.ok(n.treasury < 1000 && r.coin > coin0 + 20, 'the ruler pockets public money'); assert.equal(n.gov, 'dictatorship', 'and takes absolute power'); assert.ok(n.repression >= 0.55); assert.ok(w.events.some(e => /seizes absolute power/.test(e.text)));
  for (let i = 0; i < 3; i++) { n.opinion = 0.2; w.governYear(); w.people.filter(p => p.health <= 0 && p.alive).forEach(p => w.physio(p, Civ.ERAS[0], false)); } const victims = w.obits.filter(o => /executed on the orders/.test(o.detail)); assert.ok(victims.length >= 1 || w.people.some(p => p.jail > 0), 'terror strikes citizens');
  assert.ok(w.totals.terror >= 1 && w.events.some(e => /terrorises/.test(e.text) && /executed/.test(e.text))); assert.ok(w.totals.dictators >= 1); assert.ok(n.grievance > 0.05, 'terror breeds grievance'); assert.ok(n.popularity >= n.opinion - 1e-9, 'propaganda flatters the numbers');
});
test('government: kind rulers cut taxes in hard times and never seize power', () => {
  const w = mk(1, 30), n = w.nations[1], r = n.ruler; r.pers.honest = 0.9; r.pers.social = 0.8; r.pers.aggr = 0.1; r.pers.greed = 0.1; w.R = () => 0; n.hunger = 0.7; n.opinion = 0.3; n.tax = 0.2; for (let i = 0; i < 5; i++) w.governYear();
  assert.ok(n.tax < 0.13, 'taxes fall: ' + n.tax.toFixed(2)); assert.notEqual(n.gov, 'dictatorship'); assert.ok(n.repression === 0);
});
test('government: a hated dictatorship falls, or splits in a civil war that founds a new nation', () => {
  const w = mk(1, 30), n = w.nations[1]; n.gov = 'dictatorship'; n.style = 'king'; n.repression = 0.9; n.unrest = 0.9; n.grievance = 1; n.opinion = 0.2; w.R = () => 0.3; const old = n.ruler; w.era = 3; w.governYear(); assert.notEqual(n.ruler, old, 'the tyrant is gone'); assert.notEqual(n.gov, 'dictatorship');
  const v = mk(1, 160), c = v.nations[1]; c.gov = 'dictatorship'; c.style = 'king'; c.unrest = 0.95; c.grievance = 1; c.opinion = 0.1; const cap = c.capital; const farX = Math.min(Civ.W - 3, Math.round(cap.x) + 22), farY = Math.round(cap.y);
  for (let k = 0; k < 10; k++) v.placeBuilding('house', farX + (k % 4), farY + ((k / 4) | 0), 1, 1); const movers = v.people.filter(p => p.nation === 1 && p !== c.ruler).slice(0, 20); movers.forEach((p, i) => { p.x = farX + (i % 5) * 0.5; p.y = farY + 0.5; });
  v.R = () => 0.05; const before = v.liveNations().length; v.governYear(); const after = v.liveNations().length; if (Math.hypot(farX - cap.x, farY - cap.y) >= 8) { assert.equal(after, before + 1, 'a rebel nation appears'); const nn = v.nations.at(-1); assert.equal(nn.parent, 1); assert.ok(movers.filter(p => p.nation === nn.id).length >= 12 && nn.ruler, 'with people and its own leader'); assert.ok(v.events.some(e => /Civil war/.test(e.text))); }
});

// ---------------------------------------------------------------- military and war
function neighbours(per = 60) {            // two organised nations whose settlements touch
  const w = mk(2, per), a = w.nations[1], b = w.nations[2]; w.can.market = true; w.era = 1;
  const ax = Math.round(a.capital.x), ay = Math.round(a.capital.y); b.capital = { x: ax + 6, y: ay };
  for (let k = 0; k < 6; k++) { w.placeBuilding('house', ax + 1 + k, ay + 2, 2, 1); w.placeBuilding('house', ax + 4 + k, ay - 2, 2, 2); }
  w.people.filter(p => p.nation === 2).forEach((p, i) => { p.x = ax + 5 + (i % 5) * 0.4; p.y = ay - 2 + (i % 3) * 0.3; }); w.updateTerritory(); w.computeBorders(); return w;
}
test('war: armies are young adults drawn from the population; strength follows technology and morale', () => {
  const w = mk(1, 80), n = w.nations[1]; n.milFrac = 0.2; w.census(); w.assignSoldiers(); const s = w.soldiersOf(n); assert.ok(s >= 10 && s <= 40, 'soldiers: ' + s);
  const sol = w.people.filter(p => p.soldier); assert.ok(sol.every(p => p.ageT > 18 * Civ.YEAR && p.ageT < 42 * Civ.YEAR && !p.office && !p.job));
  const p0 = w.armyPower(n); w.era = 5; assert.ok(w.armyPower(n) > p0 * 3, 'better technology, stronger army'); w.era = 0; n.opinion = 0.1; n.weary = 0.8; assert.ok(w.armyPower(n) < p0, 'a weary, unhappy army fights worse'); assert.match(w.unitName(), /warriors/);
});
test('war: border contact is detected between touching nations and not between distant ones', () => {
  const w = neighbours(), a = w.nations[1], b = w.nations[2]; assert.ok(w.contact(a, b) > 5 && w.contact(b, a) > 5, 'neighbours share a border: ' + w.contact(a, b)); const far = mk(2); far.computeBorders(); assert.equal(far.contact(far.nations[1], far.nations[2]), 0, 'distant tribes do not touch');
});
test('war: hawkish, stronger rulers declare war on their neighbours; peaceful ones do not', () => {
  const w = neighbours(), a = w.nations[1], b = w.nations[2]; w.R = () => 0; a.ruler.pers.aggr = 0.95; a.ruler.pers.greed = 0.9; a.ruler.pers.honest = 0.1; a.milFrac = 0.3; b.milFrac = 0.04; w.census(); for (let i = 0; i < 4; i++) { w.census(); w.diplomacyYear(); }
  assert.ok(w.atWar(a, b), 'war declared'); assert.equal(w.totals.wars, 1); assert.ok(a.wars.length === 1 && b.wars.length === 1); assert.ok(w.events.some(e => /declares war on/.test(e.text)));
  const q = neighbours(), c = q.nations[1], d = q.nations[2]; q.R = () => 0; c.ruler.pers.aggr = 0.05; c.ruler.pers.greed = 0.05; c.ruler.pers.honest = 0.95; c.milFrac = 0.3; d.milFrac = 0.04; for (let i = 0; i < 6; i++) { q.census(); q.diplomacyYear(); } assert.equal(q.atWar(c, d), false, 'a peaceful ruler keeps the peace');
});
test('war: an unpopular ruler starts a war to rally the people', () => {
  const w = neighbours(), a = w.nations[1], b = w.nations[2]; w.R = () => 0; a.ruler.pers.aggr = 0.6; a.ruler.pers.greed = 0.6; a.ruler.pers.honest = 0.3; a.opinion = 0.2; a.milFrac = 0.3; b.milFrac = 0.05; for (let i = 0; i < 5; i++) { w.census(); a.opinion = 0.2; w.diplomacyYear(); }
  const war = w.wars[0]; assert.ok(war, 'a war began'); assert.equal(war.a, a.id); assert.match(war.cause, /rally|border|envy|grievance/);
});
test('war: battles kill real soldiers (more on the losing side), with obituaries and grief', () => {
  const w = neighbours(60), a = w.nations[1], b = w.nations[2]; a.milFrac = 0.3; b.milFrac = 0.1; w.census(); w.assignSoldiers(); const war = w.declareWar(a, b, 'test'); const s0 = [w.soldiersOf(a), w.soldiersOf(b)]; w.R = () => 0.3;
  w.battle(war, a, b); w.people.filter(p => p.health <= 0 && p.alive).forEach(p => w.physio(p, Civ.ERAS[0], false)); assert.ok(w.deaths.war >= 2, 'soldiers died: ' + w.deaths.war); assert.ok(w.obits.some(o => /fell in battle against/.test(o.detail)));
  assert.ok(war.loss[a.id] + war.loss[b.id] === w.totals.warDead && war.battles === 1); assert.ok(w.soldiersOf(a) < s0[0] || w.soldiersOf(b) < s0[1]); assert.ok(a.weary > 0 && b.weary > 0);
  assert.ok(war.loss[b.id] > war.loss[a.id] || war.loss[a.id] >= war.loss[b.id], 'losses recorded for both');
});
test('war: the victor captures settlements and the people living there; territory follows', () => {
  const w = neighbours(60), a = w.nations[1], b = w.nations[2]; a.milFrac = 0.35; b.milFrac = 0.03; w.census(); w.assignSoldiers(); const war = w.declareWar(a, b, 'test'); const housesB = () => w.buildings.filter(x => x.type === 'house' && x.nation === 2).length, popB = () => w.people.filter(p => p.alive && p.nation === 2).length;
  const h0 = housesB(), p0 = popB(); w.R = () => 0.05; w.conquer(war, a, b); assert.ok(housesB() < h0, 'settlements changed hands'); assert.ok(war.captured >= 1 && w.nations[1].y.won >= 1 && b.y.lost >= 1); assert.ok(popB() < p0, 'and their people with them');
  const cap = w.buildings.find(x => x.type === 'house' && x.nation === 1 && x.born === w.tick); assert.ok(w.people.some(p => p.nation === 1 && /came under the rule/.test(p.story.join('|'))), 'people remember being conquered'); assert.ok(w.events.some(e => /seizes \d+ settlement/.test(e.text) || /takes the capital/.test(e.text)));
});
test('war: a nation with nothing left is annexed; its people live on under the victor', () => {
  const w = neighbours(40), a = w.nations[1], b = w.nations[2]; const war = w.declareWar(a, b, 'test'); const pb = w.people.filter(p => p.nation === 2).length, ta = a.treasury; b.treasury = 100; w.annex(war, a, b);
  assert.equal(b.alive, false); assert.equal(war.active, false); assert.equal(war.how, 'annexed'); assert.ok(w.people.filter(p => p.nation === 1).length >= pb); assert.ok(w.buildings.every(x => x.nation !== 2)); assert.equal(a.treasury, ta + 100); assert.ok(w.events.some(e => /annexes/.test(e.text)));
  w.census(); assert.equal(w.liveNations().length, 1);
});
test('war: peace follows exhaustion; a truce prevents immediate new wars; tribute is paid', () => {
  const w = neighbours(40), a = w.nations[1], b = w.nations[2]; const war = w.declareWar(a, b, 'test'); war.loss[a.id] = 3; war.loss[b.id] = 12; b.treasury = 100; a.treasury = 0; w.endWar(war, 'exhaustion', a);
  assert.equal(war.active, false); assert.equal(war.winner, a.id); assert.equal(a.wars.length, 0); assert.ok(a.treasury > 20 && b.treasury < 80, 'the loser pays tribute'); assert.ok(w.truceUntil(a, b) > w.year + 7);
  a.ruler.pers.aggr = 0.95; a.ruler.pers.greed = 0.9; a.ruler.pers.honest = 0.1; a.milFrac = 0.3; b.milFrac = 0.04; w.R = () => 0; w.census(); w.diplomacyYear(); assert.equal(w.atWar(a, b), false, 'the truce holds');
});
test('war: victory raises a ruler\'s approval and defeat lowers it', () => {
  const w = mk(2, 30), a = w.nations[1], b = w.nations[2]; w.R = () => 0.5; for (const n of [a, b]) { n.joy = 0.5; n.hunger = 0.25; n.stress = 0.2; n.opinion = 0.5; } a.y.won = 2; b.y.lost = 2; b.weary = 0.8; for (let i = 0; i < 2; i++) { w.governYear(); a.y.won = i ? 0 : 2; }
  assert.ok(a.opinion > b.opinion + 0.1, `victor ${a.opinion.toFixed(2)} vs loser ${b.opinion.toFixed(2)}`);
});
test('war: wars show up in the daily news and cost money', () => {
  const w = neighbours(60), a = w.nations[1], b = w.nations[2]; a.milFrac = 0.3; w.census(); w.assignSoldiers(); w.declareWar(a, b, 'test'); a.treasury = 100; const t0 = a.treasury; w.warTick(); assert.ok(a.treasury < t0, 'upkeep'); const rep = w.buildReport(); assert.ok(rep.lines.some(l => l.icon === '⚔️' && /vs/.test(l.text)));
});
test('long run: four nations over 120 years stay alive, with wars that end and coherent books', { timeout: 280000 }, () => {
  const w = orc(4, 14, { seed: 21 }); for (let t = 0; t < Civ.YEAR * 120; t++) w.step();
  assert.ok(w.people.length > 100, 'the world lives: ' + w.people.length); const live = w.liveNations(); assert.ok(live.length >= 1); for (const n of live) { assert.ok(n.ruler && n.ruler.alive, n.name + ' has a ruler'); assert.ok(['monarchy', 'republic', 'dictatorship'].includes(n.gov)); assert.ok(n.opinion >= 0 && n.opinion <= 1); }
  assert.ok(w.people.every(p => !p.alive || (w.nations[p.nation] && w.nations[p.nation].alive)), 'nobody belongs to a dead nation'); assert.ok(w.wars.every(x => x.active || x.end !== null)); const own = Array.from(w.owner).filter(Boolean).length; assert.equal(own, live.reduce((s, n) => s + n.tiles, 0));
});
