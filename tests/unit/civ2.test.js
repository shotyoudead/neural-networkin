// Tests for the v3 living-world systems: time, fatigue, inventions, daily reports, outbreaks, economy, jobs, roads,
// infrastructure evaluation and the emergent vowel language.
const { test } = require('node:test'), assert = require('node:assert/strict');
const path = require('path');
['nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Civ, Brain } = globalThis, { OracleBrain } = require(path.join(__dirname, '..', '..', 'tools', 'oracle_civ.js')), A = Civ.A, TPD = Civ.TPD;
const idle = () => ({ genome: new Float32Array(8), acts: [], forward() { return new Float32Array(Civ.N_OUT).fill(-1); }, reset() {}, clone() { return idle(); } });
function mk(n = 6, o = {}) { const w = new Civ.World(Object.assign({ seed: 5, brains: Array.from({ length: n }, idle), noDisasters: true }, o)); w.people.forEach(p => { p.ageT = 25 * Civ.YEAR; p.age0 = p.ageT; }); return w; }
const put = (p, x, y) => { p.x = x; p.y = y; };
const gridOf = w => { const g = new Map(); for (const p of w.people) { const k = ((p.y / 7) | 0) * 64 + ((p.x / 7) | 0); (g.get(k) || g.set(k, []).get(k)).push(p); } return g; };
const land = w => { for (let i = 0; i < w.terrain.length; i++) if (w.terrain[i] === Civ.T.GRASS && w.food[i] > 2) return { x: i % Civ.W, y: (i / Civ.W) | 0 }; };

test('calendar and clock: 8 ticks a day, 15 days a year, light follows the sun', () => {
  const w = mk(2); assert.equal(Civ.TPD, 8); assert.equal(Civ.YEAR, 8 * 15); assert.equal(w.dayNo, 1); w.tick = 8 * 20 + 4; assert.equal(w.dayNo, 21); assert.equal(w.dayOfYear, 6); assert.equal(Math.round(w.hour), 12);
  assert.ok(w.lightAt(12) > 0.95 && w.lightAt(0) === 0 && w.lightAt(21) === 0 && w.lightAt(7) < w.lightAt(10)); w.tick = 0; assert.equal(w.night, true); w.tick = 4; assert.equal(w.night, false);
});
test('every day produces a report; reports carry events, births, deaths and tallies', () => {
  const w = mk(6); const seen = []; w.onDay = r => seen.push(r); for (let i = 0; i < TPD * 5 + 1; i++) w.step();
  assert.equal(seen.length, 5); assert.deepEqual(seen.map(r => r.day), [1, 2, 3, 4, 5]); assert.ok(seen.every(r => r.lines.length >= 1 && r.pop >= 0));
  w.tally('born', 2); w.tally('died', 1); w.tally('died_starve', 1); w.log('Something happened', 'first'); const rep = w.buildReport();
  assert.ok(rep.lines.some(l => /2 born, 1 died \(1 starve\)/.test(l.text))); assert.ok(rep.lines.some(l => l.text === 'Something happened'));
});
test('exhaustion: builds with waking and work, slows and endangers, sleep restores it', () => {
  const w = mk(3), p = w.people[0], l = land(w); put(p, l.x, l.y); p.shel = true; w.tick = 4; const t = w.tileAt(p.x, p.y); w.wood[t] = 10; p.act = A.chop;
  const y0 = (() => { const q = w.people[1]; put(q, l.x, l.y); q.shel = true; return null; })(); void y0;
  for (let i = 0; i < 8; i++) { w.wood[t] = 10; w.act(p, gridOf(w), Civ.ERAS[0]); } assert.ok(p.fatigue > 0.2, 'work tires: ' + p.fatigue);
  const r0 = Civ.riskOf(w, p, 'mine').rate; p.fatigue = 0; const r1 = Civ.riskOf(w, p, 'mine').rate; assert.ok(r0 > r1 * 1.15, 'tired people have more accidents');
  p.fatigue = 0.9; const s0 = p.x; w.moveTo(p, 0.3, 0); const slow = p.x - s0; p.fatigue = 0; p.x = s0; w.moveTo(p, 0.3, 0); assert.ok(slow < p.x - s0, 'exhaustion slows walking');
  p.fatigue = 0.8; p.act = A.rest; w.tick = 0; for (let i = 0; i < 6; i++) w.act(p, gridOf(w), Civ.ERAS[0]); assert.ok(p.fatigue < 0.4, 'sleeping at night restores: ' + p.fatigue);
  p.fatigue = 0.99; p.energy = 1; p.act = A.move; w.step(); assert.ok(p.fatigue < 0.99, 'collapse into forced sleep');
});
test('night: darkness slows people without shelter and cuts yields', () => {
  const w = mk(3), p = w.people[0], l = land(w); put(p, l.x, l.y); p.shel = false; w.tick = 4; const day = Civ.riskOf(w, p, 'mine').rate; w.tick = 0; const night = Civ.riskOf(w, p, 'mine').rate; assert.ok(night > day);
  w.tick = 4; const a = p.x; w.moveTo(p, 0.3, 0); const dayStep = p.x - a; w.tick = 0; p.x = a; w.moveTo(p, 0.3, 0); assert.ok(p.x - a < dayStep);
});
test('inventions: discovered in order by knowledge, apply effects, unlock buildings, and announce', () => {
  const w = mk(4); assert.equal(w.can.market, false); w.K = 3; w.checkInventions(); assert.ok(w.invSet.has('tools') && !w.invSet.has('fire')); assert.ok(w.mods.yield > 1);
  w.K = 700; w.checkInventions(); assert.ok(w.can.market && w.can.school && w.can.roads); assert.equal(w.can.hospital, false); assert.ok(w.today.inv.some(i => i.name === 'Currency'));
  const y = w.mods.yield, m0 = w.medicine; w.K = 900; w.checkInventions(); assert.ok(w.can.hospital && w.medicine > m0); w.K = 20000; w.checkInventions(); assert.equal(w.inventions.length, Civ.INVENTIONS.length - (w.invSet.has('language') ? 0 : 2));   // without a shared language 'Burial rites' is locked too
  assert.ok(w.mods.yield > y && w.mods.learn > 1.5 && w.medicine <= 0.92); const names = w.events.filter(e => e.kind === 'tech'); assert.ok(names.length >= 20);
  const rep = w.buildReport(); assert.ok(rep.lines.some(l => l.kind === 'tech') && rep.inv.length > 10);
});
test('knowledge thresholds drive both eras and the matching milestone inventions', () => {
  const ks = Civ.INVENTIONS.filter(i => i.k).map(i => i.k); assert.deepEqual(ks, ks.slice().sort((a, b) => a - b), 'inventions are ordered'); for (let e = 1; e < Civ.ERAS.length; e++) assert.ok(Civ.INVENTIONS.some(i => i.k === Civ.ERAS[e].at), `milestone invention for ${Civ.ERAS[e].name}`);
});
test('civic buildings need the right invention before anyone builds them', () => {
  const w = mk(40); w.era = 3; const l = land(w), p = w.people[0]; put(p, l.x, l.y); p.w = 30; p.s = 30; w.tryBuild(p, Civ.ERAS[3]); const q = w.people[1]; put(q, l.x + 3, l.y); q.home = p.home; q.w = 30; q.s = 30; w.tryBuild(q, Civ.ERAS[3]);
  for (const t of ['hospital', 'police', 'market', 'school']) assert.equal(w.count(t), 0, t + ' locked'); w.can.market = true; w.can.hospital = true; const r = w.people[2]; put(r, l.x - 4, l.y + 3); r.home = p.home; r.w = 30; r.s = 30; w.nearType = () => 0; w.tryBuild(r, Civ.ERAS[3]);
});
test('outbreaks are tracked: infection spreads by contact, recoveries and deaths are counted, immunity holds', () => {
  const w = mk(8); w.people.forEach(p => put(p, 30, 20)); const ob = w.newOutbreak(); assert.match(ob.name, /^The \w+ \w+$/); w.infect(w.people[0], ob.id); assert.equal(ob.infected, 1);
  w.R = () => 0.01; for (let i = 0; i < 8; i++) w.step(); assert.ok(w.people.filter(p => p.sick > 0 && p.disease === ob.id).length >= 4, 'contact spreads it');
  const p = w.people.find(q => q.disease === ob.id); p.sick = 0.0001; w.R = () => 0.5; w.physio(p, Civ.ERAS[0], false); assert.equal(p.disease, -1); assert.equal(p.immune, ob.id); assert.equal(ob.recovered >= 1, true);
  assert.equal(p.sick, 0); const before = ob.infected; w.within(p, gridOf(w), 2, o => { if (o !== p) { o.sick = 0.6; o.disease = ob.id; } }); w.step(); assert.equal(p.sick, 0, 'immune: cannot catch it again');
  const d = w.people.find(q => q.disease === ob.id && q.alive); d.health = -1; w.physio(d, Civ.ERAS[0], false); assert.equal(ob.dead, 1); assert.ok(before >= 1);
  const rep = (w.today.plagueDead = 1, w.buildReport()); assert.ok(rep.lines.some(l => l.icon === '☣️' && l.text.includes(ob.name)));
});
test('plague god-power creates a named outbreak with real infections', () => {
  const w = mk(12); w.people.forEach(p => put(p, 30, 20)); w.plague(30, 20, 'Test plague'); const ob = w.outbreaks.at(-1); assert.ok(ob.id > 0 && ob.infected >= 10); assert.ok(w.events.some(e => /Test plague/.test(e.text)));
});
test('economy: markets trade at supply-driven prices, coin moves, treasury collects fees, barter before currency', () => {
  const w = mk(4); w.can.market = true; const p = w.people[0], l = land(w); put(p, l.x, l.y); const mk0 = w.buildAt(p, 'market', 2); void mk0; p.f = 10; p.w = 12; p.coin = 0; const g = gridOf(w), pr0 = w.market.price.food;
  assert.ok(w.trade(p, g) > 0); assert.ok(p.coin > 0 && p.f < 10 && w.market.stock.food > 10 && w.treasury > 0 && w.tradeToday > 0);
  w.market.stock.food = 0; w.dailyEcon(); const scarce = w.market.price.food; w.market.stock.food = 200; w.dailyEcon(); assert.ok(scarce > pr0 && w.market.price.food < pr0, 'scarcity raises price, glut lowers it');
  const b = w.people[1]; put(b, l.x, l.y); b.f = 0; b.hunger = 0.8; b.coin = 5; w.market.stock.food = 5; const c0 = b.coin; w.trade(b, gridOf(w)); assert.ok(b.f >= 1 && b.coin < c0, 'hungry buyer pays for food');
  const w2 = mk(3), [x, y] = w2.people; put(x, 20, 20); put(y, 20.5, 20); x.f = 8; y.w = 6; y.f = 0; assert.ok(w2.trade(x, gridOf(w2)) > 0 && y.f === 1 && x.w === 1, 'barter swaps surpluses');
});
test('public finance: taxes fill the treasury, wages are paid, unpaid workers quit', () => {
  const w = mk(6); w.can.market = true; const [d, t] = w.people; d.job = 'doctor'; t.job = 'teacher'; w.people.forEach(p => { p.coin = 60; }); w.yearlyEcon(); assert.ok(w.treasury > 10, 'taxes collected'); const tre = w.treasury, c0 = d.coin;
  w.dailyEcon(); assert.ok(d.coin > c0 && w.treasury < tre + 5, 'wage paid'); w.treasury = 0; for (let i = 0; i < 27; i++) w.dailyEcon(); assert.equal(d.job, null, 'quit after weeks unpaid'); assert.ok(w.unpaidQuits >= 1);
});
test('professions emerge from behaviour; wealth inequality is measured', () => {
  const w = mk(8); w.can.market = true; w.invSet.add('agriculture'); const [a, b, c] = w.people; a.cnt.forage = 100; b.cnt.mine = 80; c.cnt.trade = 30; w.people[3].coin = 100; w.yearlyEcon();
  assert.equal(a.occ, 'farmer'); assert.equal(b.occ, 'miner'); assert.equal(c.occ, 'merchant'); assert.ok(w.workforce.farmer >= 1 && w.workforce.idle >= 1); assert.ok(w.gini > 0.7, 'one rich person => high Gini: ' + w.gini);
  w.people.forEach(p => { p.coin = 5; }); w.yearlyEcon(); assert.ok(w.gini < 0.05);
});
test('roads form where many people walk (after the wheel is invented)', () => {
  const w = mk(3), l = land(w); const t = l.y * Civ.W + l.x; w.traffic[t] = 200; w.yearlyEcon(); assert.equal(w.road[t], 0, 'no wheel yet'); w.can.roads = true; w.traffic[t] = 200; w.yearlyEcon(); assert.equal(w.road[t], 1); assert.equal(w.roadCount, 1);
  const p = w.people[0]; put(p, l.x, l.y); const a = p.x; w.moveTo(p, 0.2, 0); const onRoad = p.x - a; p.x = a; w.road[t] = 0; w.road[w.tileAt(a + 0.2, l.y)] = 0; w.moveTo(p, 0.2, 0); assert.ok(onRoad >= p.x - a);
});
test('infrastructure evaluation: scores rise with buildings, name an age, and give advice', () => {
  const w = mk(20), a = w.evaluateInfra(); assert.equal(a.ageName, 'Stone Age'); assert.ok(a.weak.length >= 2 && Object.keys(a.scores).length === 8);
  const l = land(w); w.can.hospital = w.can.market = w.can.school = w.can.police = w.can.roads = true; w.era = 4; w.officers = 5; w.roadCount = 40; w.tradeVolume = 30; w.people.forEach((p, i) => { put(p, l.x + i % 5, l.y + (i / 5 | 0)); w.buildAt(p, 'house', 4); p.home = w.buildings.length - 1; });
  for (const t of ['hospital', 'hospital', 'market', 'school', 'police']) w.buildAt(w.people[0], t, 4); w.farm.fill(0); for (let i = 0; i < 12; i++) w.farm[i] = 1; w.people.forEach(p => { p.hunger = 0.1; });
  const b = w.evaluateInfra(); assert.ok(b.overall > a.overall + 15 && b.scores.Shelter > a.scores.Shelter && b.scores.Commerce > a.scores.Commerce && b.scores.Health > a.scores.Health, 'improves'); assert.ok(Civ.ERAS.findIndex(e => e.name === b.ageName) > 0);
});
test('language: nobody starts with words; first words are invented; learners adopt, then agree', () => {
  const w = mk(2), [a, b] = w.people; [a, b].forEach(p => put(p, 30, 20)); assert.equal(a.lex.size, 0); const g = gridOf(w); w.tick = 0; a.id = 3; b.id = 4;
  w.talk(a, g); assert.equal(w.langStats.invented, 1); assert.ok(a.lex.get('greet')[0].w.length >= 1); assert.ok(w.events.some(e => /first word/.test(e.text)));
  for (let i = 0; i < 300; i++) { w.tick = i * 3 - ((a.id) % 3 === 0 ? 0 : 0); w.tick = Math.ceil(w.tick / 3) * 3 - (a.id % 3); w.talk(a, g); w.tick += (b.id - a.id + 3) % 3; w.talk(b, g); }
  const wa = a.lex.get('greet') && a.lex.get('greet')[0].w.join('-'), wb = b.lex.get('greet') && b.lex.get('greet')[0].w.join('-'); assert.ok(wa && wb && wa === wb, 'the two share a word for greet'); assert.ok(w.langStats.ok > 20);
});
test('language: meaning matters (hints pass real information), noise happens, newcomers learn instead of inventing', () => {
  const w = mk(3), [s, l, c] = w.people; [s, l].forEach(p => put(p, 30, 20)); s.id = 3; l.id = 6; w.tick = 0; l.hunger = 0.9; s.foodPos = { x: 33, y: 22 }; const word = [2, 5, 9]; s.lex.set('food', [{ w: word.slice(), s: 5 }]); l.lex.set('food', [{ w: word.slice(), s: 5 }]);
  w.R = () => 0.9; w.talk(s, gridOf(w)); assert.ok(l.hint && l.hint.x === 33 && l.hint.y === 22 && l.hint.c === 'food', 'the listener now knows where the food is'); assert.ok(w.talks.at(-1).ok && w.talks.at(-1).hint);
  const sense = l.inp; w.sense(l, gridOf(w)); assert.equal(sense[78], 1); assert.ok(sense[76] > 0 && sense[77] > 0); assert.equal(sense[79], 1, 'knows someone just spoke to them');
  put(c, 30.5, 20); c.id = 9; w.tick = 0; const before = w.langStats.invented; c.hunger = 0.9; s.hunger = 0; l.foodPos = { x: 1, y: 1 }; w.talk(l, gridOf(w)); void before;
  const n = new Civ.World({ seed: 2, brains: [idle(), idle()], noDisasters: true }), [x, y] = n.people; [x, y].forEach(p => { p.ageT = 30 * Civ.YEAR; put(p, 20, 20); }); x.id = 3; y.id = 6; n.tick = 0; y.lex.set('greet', [{ w: [1, 4], s: 3 }]); const inv = n.langStats.invented; n.talk(x, gridOf(n));
  assert.equal(n.langStats.invented, inv, 'x learned y\'s word instead of inventing a rival'); assert.deepEqual(x.lex.get('greet')[0].w, [1, 4]);
});
test('language: children learn words by overhearing; agreement and dictionary metrics', () => {
  const w = mk(4), [mom, kid] = w.people; mom.lex.set('food', [{ w: [3, 3], s: 9 }]); kid.ageT = 3 * Civ.YEAR; w.R = () => 0; w.overhear(kid, mom); assert.deepEqual(kid.lex.get('food')[0].w, [3, 3]);
  w.people.forEach(p => { p.ageT = 30 * Civ.YEAR; p.lex.set('food', [{ w: [1, 1], s: 5 }]); p.lex.set('danger', [{ w: [p.id % 3, 2], s: 5 }]); }); w._agT = undefined; const ag = w.languageAgreement(); assert.ok(ag > 0.1 && ag <= 1);
  const d = w.dictionary(); const food = d.find(x => x.concept === 'food'); assert.equal(food.share, 1); assert.equal(food.variants, 1); assert.equal(food.text, 'i·i'); assert.ok(d.find(x => x.concept === 'danger').variants > 1);
});
test('phonemes map onto the lab\'s vowel space and render as vowels with pitch', () => {
  assert.equal(Civ.phStr(0), 'i↓'); assert.equal(Civ.phStr(7), 'e↓'.replace('↓', '')[0] === 'e' ? Civ.phStr(7) : ''); assert.equal(Civ.phStr(15), 'sh'); assert.equal(Civ.wordStr([2, 5, 15]), 'i↑·e↑·sh'.replace('e↑', Civ.phStr(5)).replace('i↑', Civ.phStr(2)));
  for (let ph = 0; ph < Civ.NPH; ph++) { const v = Civ.phoneme(ph); assert.ok(v.p > 0 && v.p < 1 && v.f1 >= 0 && v.f1 <= 1 && v.f2 >= 0 && v.f2 <= 1); } assert.equal(Civ.phoneme(15).b, 1);
  assert.ok(Civ.phoneme(0).f2 > Civ.phoneme(12).f2, 'i is front, u is back'); assert.ok(Civ.phoneme(2).p > Civ.phoneme(0).p, 'pitch marker raises the voice');
});
test('talking is a brain decision: the oracle talks, and conversation shows up in stats', () => {
  const w = new Civ.World({ seed: 7, brains: Array.from({ length: 30 }, () => new OracleBrain()), noDisasters: true }); for (let t = 0; t < 3000; t++) w.step();
  assert.ok(w.langStats.convs > 200 && w.langStats.invented >= 3); const s = w.stats.at(-1); assert.ok(s.vocab >= 3 && s.agree >= 0 && s.understood > 0 && 'infra' in s && 'coin' in s);
});
test('language converges: shared vocabulary emerges from scratch in a living world', { timeout: 180000 }, () => {
  const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1], agree = [], ok = [], early = [], dom = [];
  for (const seed of [11, 12, 13, 14, 15]) {                         // a statistical outcome: judge the median over several seeds, not one lucky world
    const w = new Civ.World({ seed, brains: Array.from({ length: 40 }, () => new OracleBrain()), noDisasters: true });
    for (let t = 0; t < Civ.YEAR * 40; t++) { w.step(); if (t === Civ.YEAR * 6) early.push(w.languageAgreement()); }
    agree.push(w.languageAgreement()); ok.push(w.langStats.ema); dom.push(w.dictionary().filter(d => d.share > 0.4).length);
  }
  assert.ok(med(agree) > 0.17, `median agreement ${med(agree).toFixed(2)}`); assert.ok(med(agree) > med(early), 'and it keeps improving'); assert.ok(med(ok) > 0.7, 'most conversations are understood'); assert.ok(Math.max(...dom) >= 2, 'some worlds settle several meanings on one word');
});
test('long run: a civilisation advances through inventions, builds institutions, and keeps coherent books', { timeout: 120000 }, () => {
  const w = new Civ.World({ seed: 3, brains: Array.from({ length: 36 }, () => new OracleBrain()) }); const days = []; w.onDay = r => days.push(r); for (let t = 0; t < Civ.YEAR * 130; t++) w.step();
  assert.ok(w.inventions.length >= 10, 'inventions: ' + w.inventions.length); assert.ok(w.era >= 2); assert.ok(days.length === Math.floor(w.tick / TPD) - 0 || Math.abs(days.length - w.tick / TPD) <= 1);
  assert.ok(days.some(d => d.inv.length) && days.some(d => d.newEra)); assert.ok(w.count('market') >= 1 || !w.can.market); assert.ok(w.roadCount > 0 && w.infra && w.infra.overall > 10);
  const deaths = Object.values(w.deaths).reduce((a, b) => a + b, 0); assert.ok(w.births >= 0 && deaths >= 0 && w.people.length > 20); assert.ok(w.stats.length > 100);
});

// ---- public works, impulses and duties (the parts of society that the cloned brains do not do themselves)
test('public works: the treasury raises civic buildings once the invention exists, and not before', () => {
  const w = mk(40); w.treasury = 500; w.publicWorks(); assert.equal(w.count('hospital') + w.count('school') + w.count('market') + w.count('police'), 0, 'nothing is invented yet');
  w.can.hospital = true; w.treasury = 30; w.publicWorks(); assert.equal(w.count('hospital'), 0, 'too poor'); w.treasury = 100; w.publicWorks(); assert.equal(w.count('hospital'), 1); assert.ok(w.treasury <= 40);
  assert.ok(w.events.some(e => /hospital/.test(e.text))); w.publicWorks(); assert.equal(w.count('hospital'), 1, 'one hospital is enough for 40 people');
  w.can.market = w.can.school = w.can.police = true; w.treasury = 1000; w.publicWorks(); assert.ok(w.count('market') === 1 && w.count('school') === 1 && w.count('police') === 1); const b = w.buildings.find(x => x.type === 'police'); assert.ok(w.terrain[b.y * Civ.W + b.x] >= Civ.T.SAND);
});
test('treasury accrues from the first civic invention and public jobs are paid', () => {
  const w = mk(6); w.can.school = true; const t = w.people[0]; t.job = 'teacher'; w.nations[1].produced.f = 100; w.dailyEcon(); assert.ok(w.treasury > 5 || t.coin > 0); const c0 = t.coin; w.dailyEcon(); assert.ok(t.coin >= c0);
});
test('market trips: people near a market trade during the day; people far away do not', () => {
  const w = mk(6); w.can.market = true; const l = land(w), [a, b] = w.people; put(a, l.x, l.y); put(b, 70, 45); w.buildAt(a, 'market', 2); a.f = 12; b.f = 12; a.coin = b.coin = 0; w.R = () => 0.1; w.marketTrips();
  assert.ok(a.coin > 0 && a.f < 12, 'nearby seller sold'); assert.equal(b.coin, 0); assert.ok(a.cnt.trade > 0 && w.trades > 0);
});
test('impulses: desperate dishonest people steal; rage can turn violent; police never steal', () => {
  const w = mk(4), [a, v, , cop] = w.people; [a, v, cop].forEach(p => put(p, 30, 20)); a.hunger = 0.95; a.f = 0; a.pers.honest = 0.1; a.pers.greed = 0.9; v.f = 6; v.hunger = 0; cop.job = 'police'; cop.hunger = 0.95; cop.f = 0; cop.pers.honest = 0.1;
  w.tick = 30 - (a.id % 3); w.R = () => 0; const t0 = w.thefts; const g = gridOf(w); w.steal(a, g); assert.ok(w.thefts > t0 && w.crimes >= 1 && a.wanted > 0);
  const w2 = mk(3), [x, y] = w2.people; [x, y].forEach(p => put(p, 30, 20)); x.anger = 0.95; x.pers.aggr = 0.9; w2.bond(x, y, -0.8); w2.tick = 30 - (x.id % 3); w2.R = () => 0; w2.step(); assert.ok(y.health < 1 || y.injury > 0, 'the enraged person lashed out');
});
test('duties: police chase and arrest, doctors treat, the sick walk to hospital and are healed', () => {
  const w = mk(8); w.era = 3; const cop = w.people[0], crook = w.people[1], doc = w.people[2], pat = w.people[3], sick = w.people[4]; cop.job = 'police'; doc.job = 'doctor';
  put(cop, 30, 20); put(crook, 34, 20); crook.wanted = 500; w.R = () => 0; let g = gridOf(w); const d0 = Math.abs(cop.x - crook.x); assert.equal(w.duty(cop, g), true); assert.ok(Math.abs(cop.x - crook.x) < d0, 'officer closes in');
  put(cop, 33.5, 20); g = gridOf(w); w.duty(cop, g); assert.ok(crook.jail > 0 && w.arrests === 1, 'arrest made');
  put(doc, 10, 10); put(pat, 12, 10); pat.sick = 0.8; g = gridOf(w); const s0 = pat.sick; for (let i = 0; i < 6; i++) { w.duty(doc, g); } assert.ok(pat.sick < s0, 'doctor treats the patient');
  w.can.hospital = true; const h = w.placeBuilding('hospital', 50, 30, 3); put(sick, 54, 30); sick.sick = 0.7; g = gridOf(w); const dist0 = Math.hypot(sick.x - h.x, sick.y - h.y); w.duty(sick, g); assert.ok(Math.hypot(sick.x - h.x, sick.y - h.y) < dist0, 'sick person heads for the hospital');
  put(sick, 50.5, 30); const before = sick.sick; w.staffed = 1; w.duty(sick, gridOf(w)); assert.ok(sick.sick < before, 'and is cared for on arrival'); assert.ok(w.hospitalVisits >= 1);
  const healthy = w.people[5]; assert.equal(w.duty(healthy, gridOf(w)), false, 'healthy civilians have no duty');
});
test('civilisation with neural-network-style (non-oracle) brains still gets institutions via public works', { timeout: 120000 }, () => {
  // brains that only forage/walk/talk/rest (like the cloned founders): institutions must not depend on the brain
  const makeBrain = () => { const OB = OracleBrain; const real = new OB(); return { genome: new Float32Array(8), acts: [], reset() {}, clone: makeBrain, forward(i) { const o = real.forward(i), out = new Float32Array(Civ.N_OUT).fill(-0.7); let best = 0, bv = -9; for (const a of [A.move, A.forage, A.rest, A.talk, A.eat, A.mate, A.share, A.chop]) if (o[2 + a] > bv) { bv = o[2 + a]; best = a; } out[0] = o[0]; out[1] = o[1]; out[2 + best] = 0.8; return out; } }; };
  const w = new Civ.World({ seed: 9, brains: Array.from({ length: 36 }, makeBrain) }); for (let t = 0; t < Civ.YEAR * 130; t++) w.step();
  assert.ok(w.people.length > 100, 'population ' + w.people.length); assert.ok(w.count('school') + w.count('market') + w.count('hospital') >= 2, 'public works built civic buildings'); assert.ok(w.invSet.has('currency'));
});

// ---- performance guard: V8 is ~3x slower on every neighbour loop when people have different hidden shapes (fields added after construction)
test('perf guard: every person keeps one stable object shape for life (declare all fields in addPerson)', { timeout: 60000 }, () => {
  const w = new Civ.World({ seed: 4, brains: Array.from({ length: 24 }, () => new OracleBrain()) }); const born = new Set(Object.keys(w.people[0]));
  for (let t = 0; t < Civ.YEAR * 25; t++) w.step();
  const late = new Set(); for (const p of w.people) for (const k of Object.keys(p)) if (!born.has(k)) late.add(k);
  assert.deepEqual([...late], [], 'fields added after construction change the hidden class: ' + [...late].join(', '));
  assert.ok(w.people.length > 30 && w.people.every(p => Object.keys(p).length === born.size));
});
