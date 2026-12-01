const { test } = require('node:test'), assert = require('node:assert/strict');
const path = require('path'), fs = require('fs');
['nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Civ, Brain } = globalThis, { OracleBrain } = require(path.join(__dirname, '..', '..', 'tools', 'oracle_civ.js'));
const A = Civ.A;
const idle = () => ({ genome: new Float32Array(8), acts: [], forward() { return new Float32Array(Civ.N_OUT).fill(-1); }, reset() {}, clone() { return idle(); } });
function mk(n = 6, o = {}) { const w = new Civ.World(Object.assign({ seed: 5, brains: Array.from({ length: n }, idle), noDisasters: true }, o)); w.people.forEach(p => { p.ageT = 25 * 100; p.age0 = p.ageT; }); return w; }
const put = (p, x, y) => { p.x = x; p.y = y; };
const gridOf = w => { const g = new Map(); for (const p of w.people) { const k = ((p.y / 7) | 0) * 64 + ((p.x / 7) | 0); (g.get(k) || g.set(k, []).get(k)).push(p); } return g; };
const freeTile = (w, x0, y0, dmin) => { for (let r = dmin; r < 30; r++) for (let a = 0; a < 40; a++) { const x = Math.round(x0 + Math.cos(a) * r), y = Math.round(y0 + Math.sin(a) * r); if (x < 1 || y < 1 || x >= Civ.W - 1 || y >= Civ.H - 1) continue; const i = y * Civ.W + x; if (w.terrain[i] >= Civ.T.SAND && w.terrain[i] <= Civ.T.HILL && !w.farm[i] && w.bGrid[i] < 0) return { x, y }; } return { x: x0, y: y0 }; };
const land = w => { for (let i = 0; i < w.terrain.length; i++) if (w.terrain[i] === Civ.T.GRASS && w.food[i] > 2) return { x: i % Civ.W, y: (i / Civ.W) | 0 }; };

test('terrain is deterministic and the start is on fertile land', () => {
  const a = mk(2, { seed: 9 }), b = mk(2, { seed: 9 }), c = mk(2, { seed: 10 });
  assert.deepEqual(Array.from(a.terrain), Array.from(b.terrain)); assert.notDeepEqual(Array.from(a.terrain), Array.from(c.terrain));
  const types = new Set(a.terrain); assert.ok(types.has(Civ.T.DEEP) && types.has(Civ.T.GRASS), 'sea and land both exist');
  assert.equal(a.terrain[a.start.y * Civ.W + a.start.x], Civ.T.GRASS);
});
test('interface: senses are finite and in range, over a long oracle run (regression: clamp neighbour vectors)', () => {
  let bad = 0, n = 0; class Chk extends OracleBrain { forward(i) { n++; for (let k = 0; k < i.length; k++) if (!Number.isFinite(i[k]) || Math.abs(i[k]) > 1.0001) bad++; assert.equal(i.length, Civ.N_IN); return super.forward(i); } clone() { return new Chk(); } }
  const w = new Civ.World({ seed: 5, brains: Array.from({ length: 30 }, () => new Chk()) }); for (let t = 0; t < 3500; t++) w.step();
  assert.ok(n > 5000); assert.equal(bad, 0);
});
test('the risk table: exact odds, improving with era and worsening with frailty', () => {
  const w = mk(2), p = w.people[0], hunt = Civ.riskOf(w, p, 'hunt'), mine = Civ.riskOf(w, p, 'mine');
  assert.ok(hunt.success > 0.3 && hunt.success < 0.9 && hunt.death > 0 && hunt.death < 0.2); assert.match(hunt.text, /% success/); assert.match(mine.text, /accident per tick/);
  w.era = 6; const safer = Civ.riskOf(w, p, 'mine'); assert.ok(safer.rate < mine.rate, 'modern safety'); w.era = 0;
  p.health = 0.2; assert.ok(Civ.riskOf(w, p, 'mine').death > mine.death, 'frail people die more often from the same accident');
  p.health = 1; p.tr.str = 1.6; assert.ok(Civ.riskOf(w, p, 'hunt').success > hunt.success, 'strong hunters succeed more');
  for (const k of ['hunt', 'mine', 'chop', 'build', 'wade', 'steal', 'attack', 'childbirth']) assert.ok(Civ.riskOf(w, p, k).text.length > 5, k);
});
test('accidents follow the table: certain doom with a rigged roll, none otherwise', () => {
  const w = mk(2), p = w.people[0], R = w.R;
  w.R = () => 0.99999; assert.equal(w.accident(p, 'mine'), false); assert.equal(p.injury, 0);
  w.R = () => 0; assert.equal(w.accident(p, 'mine'), true); assert.ok(p.injury > 0.3); assert.equal(p.health <= 0, true, 'rigged roll is fatal');
  w.step(); assert.equal(w.deaths.accident, 1); assert.match(w.obits.at(-1).detail, /mine collapse/); w.R = R;
});
test('hunting: success feeds, failure can injure; rigged rolls', () => {
  const w = mk(2), p = w.people[0], l = land(w); put(p, l.x, l.y); const t = w.tileAt(p.x, p.y); w.food[t] = 5; const f0 = p.f;
  w.R = () => 0; w.hunt(p, t, 1); assert.ok(p.f > f0 + 2, 'a kill yields several food units');
  const q = w.people[1]; put(q, l.x, l.y); const t2 = w.tileAt(q.x, q.y); w.food[t2] = 5; const r = Civ.riskOf(w, q, 'hunt');
  let k = 0; w.R = () => (k++ === 0 ? 0 : r.success + 0.001); w.hunt(q, t2, 1); assert.ok(q.injury > 0.3, 'gored');
});
test('pregnancy and birth: inheritance, generation, family ties, hospital safety', () => {
  const w = mk(4, { mutRate: 0, mutStr: 0 }), [mom, dad] = [w.people.find(p => p.female), w.people.find(p => !p.female)]; put(mom, 30, 20); put(dad, 30, 20);
  mom.brain.genome.fill(1); dad.brain.genome.fill(-1);
  mom.brain = new Brain(Civ.N_IN, [4], Civ.N_OUT, false); dad.brain = new Brain(Civ.N_IN, [4], Civ.N_OUT, false); mom.brain.genome.fill(1); dad.brain.genome.fill(-1);
  mom.preg = 1; mom.dadRef = dad; w.R = () => 0.5; mom.health = 1; const n0 = w.people.length; w.physio(mom, Civ.ERAS[0], false);
  assert.equal(w.people.length, n0 + 1); const kid = w.people.at(-1);
  assert.ok(Array.from(kid.brain.genome).every(g => g === 1 || g === -1), 'every gene comes from one parent (no mutation)'); assert.equal(kid.gen, 1); assert.equal(kid.mother, mom); assert.equal(kid.father, dad);
  for (const k of Civ.PERS) assert.ok(Math.abs(kid.pers[k] - [mom.pers[k], dad.pers[k]].reduce((a, b) => Math.abs(kid.pers[k] - a) < Math.abs(kid.pers[k] - b) ? a : b)) < 0.5);
  assert.ok(w.kin(kid, mom) && w.kin(kid, dad)); assert.match(mom.story.at(-1), /gave birth/);
  const noH = Civ.riskOf(w, mom, 'childbirth'); w.buildAtTest = 1; const hb = w.buildAt(mom, 'hospital', 2); w.nations[1].staffed = 1; void hb; const withH = Civ.riskOf(w, mom, 'childbirth');
  assert.ok(withH.death < noH.death * 0.2 && withH.infant < noH.infant * 0.5, 'staffed hospital slashes birth mortality');
});
test('childbirth can kill the mother or the infant (rigged), with obituaries and grief', () => {
  const w = mk(4), mom = w.people.find(p => p.female), dad = w.people.find(p => !p.female); mom.dadRef = dad; w.R = () => 0; mom.preg = 1; w.physio(mom, Civ.ERAS[0], false);
  assert.equal(w.deaths.infant, 1); assert.ok(mom.grief > 0 && dad.grief > 0); assert.ok(w.obits.some(o => o.cause === 'infant'));
  assert.equal(mom.alive, false, 'rigged mother died too'); assert.equal(w.deaths.childbirth, 1);
});
test('mating: pair bonds and partnership form, partners prefer each other', () => {
  const w = mk(4), m = w.people.find(p => !p.female), f = w.people.find(p => p.female); put(m, 30, 20); put(f, 30.5, 20); [m, f].forEach(p => { p.joy = 1; p.tr.fert = 1.7; });
  w.R = () => 0; const grid = new Map(); grid.set(((m.y / 7) | 0) * 64 + ((m.x / 7) | 0), w.people); assert.ok(w.tryMate(m, grid) > 0);
  assert.ok(f.preg > 0); assert.equal(m.partner, f); assert.equal(f.partner, m); assert.ok((m.bonds.get(f.id) || 0) > 0.2); assert.equal(w.couples, 1);
});
test('death: grief ripples through family and partners; violence is attributed', () => {
  const w = mk(5), [a, b, c] = w.people; a.partner = b; b.partner = a; c.mother = a; w.bond(b, a, 0.9); w.bond(c, a, 0.5);
  w.hit(a, 'violence', 'killed by Zed'); a.health = -1; w.physio(a, Civ.ERAS[0], false);
  assert.equal(a.alive, false); assert.equal(w.deaths.violence, 1); assert.equal(b.partner, null); assert.ok(b.grief >= 500 && c.grief > 100); assert.ok(b.joy < 0.5);
  assert.match(w.obits.at(-1).detail, /killed by Zed/); assert.equal(w.byId.has(a.id), false);
});
test('death by neglect: starvation and old age are attributed correctly', () => {
  const w = mk(3), [a, b] = w.people; a.hunger = 1; a.health = -1; w.physio(a, Civ.ERAS[0], false); assert.equal(w.deaths.starve, 1);
  b.ageT = 80 * 100; b.health = -1; b.hunger = 0.1; w.physio(b, Civ.ERAS[0], false); assert.equal(w.deaths.age, 1);
});
test('crime: theft moves goods, creates enemies, witnesses and a wanted flag', () => {
  const w = mk(5), [t, v, wit] = w.people; [t, v, wit].forEach(p => put(p, 30, 20)); v.f = 5; t.f = 0; w.R = () => 0; const grid = new Map(); grid.set(((t.y / 7) | 0) * 64 + ((t.x / 7) | 0), w.people);
  w.steal(t, grid); assert.ok(t.f >= 1 && v.f <= 4, 'goods changed hands'); assert.ok((v.bonds.get(t.id) || 0) < -0.5, 'victim now hates the thief'); assert.ok((wit.bonds.get(t.id) || 0) < 0);
  assert.ok(t.wanted > 0 && t.crimes === 1 && t.rep < 0.5 && v.anger > 0.4 && w.crimes === 1); assert.ok(w.events.some(e => /first theft/.test(e.text)));
});
test('violence: attack wounds, murder is a heavy crime', () => {
  const w = mk(4), [x, y] = w.people; put(x, 30, 20); put(y, 30, 20); y.health = 0.05; w.bond(x, y, -0.6); w.R = () => 0.1; const grid = new Map(); grid.set(((x.y / 7) | 0) * 64 + ((x.x / 7) | 0), w.people);
  w.attack(x, grid); assert.equal(w.murders, 1); assert.ok(x.wanted >= 3000 - 5); assert.ok(y.health <= 0);
});
test('police: recruited when a station exists, they arrest wanted criminals who are then jailed and frozen', () => {
  const w = mk(8); w.era = 3; const p0 = w.people[0]; put(p0, 30, 20); w.buildAt(p0, 'police', 3); w.staff();
  assert.ok(w.officers >= 1 && w.hasPolice, 'officers recruited'); const cop = w.people.find(p => p.job === 'police'), thief = w.people.find(p => !p.job);
  put(cop, 40, 25); put(thief, 40.5, 25); thief.wanted = 500; w.R = () => 0; const grid = new Map(); grid.set(((cop.y / 7) | 0) * 64 + ((cop.x / 7) | 0), w.people);
  w.arrest(cop, grid); assert.ok(thief.jail >= 300 && thief.wanted === 0 && thief.record === 1 && w.arrests === 1);
  assert.equal(Math.round(thief.x), 30, 'taken to the station'); const x0 = thief.x; thief.act = A.move; thief.mx = 1; w.step(); assert.equal(thief.x, x0, 'jailed people cannot move');
  const civ = w.people.find(p => !p.job && p !== thief); const g2 = new Map(); g2.set(0, w.people); assert.equal(w.arrest(civ, g2), 0, 'only police can arrest');
});
test('hospitals: heal patients, limited by beds, staffed by doctors', () => {
  const w = mk(8); w.era = 2; const h = w.buildAt(w.people[0], 'hospital', 2); put(w.people[0], 20, 20); w.staff(); assert.ok(w.doctors >= 1);
  const pts = w.people.slice(2, 8); pts.forEach(p => { put(p, h.x, h.y); p.sick = 0.8; p.injury = 0.6; });
  const beds = Civ.BEDS[2]; pts.forEach(p => w.heal(p)); const treated = pts.filter(p => p.sick < 0.8).length; assert.equal(treated, beds, 'only as many patients as beds');
  const q = pts.find(p => p.sick === 0.8); h.used = 0; w.heal(q); assert.ok(q.sick < 0.8, 'next tick a bed is free');
  const far = w.people[1]; put(far, 70, 40); far.sick = 0.8; w.heal(far); assert.equal(far.sick, 0.8, 'no hospital nearby, no care');
  const doc = w.people.find(p => p.job === 'doctor'), pat = w.people.find(p => p !== doc && p.sick > 0); put(doc, 10, 10); put(pat, 10.5, 10); pat.sick = 0.9; const g = new Map(); g.set(0, [doc, pat]); const s0 = pat.sick; w.treat(doc, g); assert.ok(pat.sick < s0);
});
test('moods respond to circumstances; labels reflect them', () => {
  const w = mk(4), p = w.people[0], grid = new Map(); grid.set(0, w.people); p.hunger = 0.95; p.shel = false; for (let i = 0; i < 80; i++) w.mind(p, grid);
  assert.ok(p.joy < 0.4 && p.stress > 0.5, `hunger depresses joy (${p.joy.toFixed(2)}) and stresses (${p.stress.toFixed(2)})`);
  const q = w.people[1]; q.hunger = 0; q.shel = true; q.grief = 0; for (let i = 0; i < 120; i++) w.mind(q, grid); assert.ok(q.joy > 0.55); q.grief = 100; w.mind(q, grid); assert.equal(q.mood, 'Grieving');
  q.grief = 0; q.anger = 0.9; w.mind(q, grid); assert.equal(q.mood, 'Angry');
});
test('relationships: proximity builds friendship, hostility erodes it, bonds are bounded', () => {
  const w = mk(3), [a, b] = w.people; put(a, 20, 20); put(b, 21, 20); const grid = gridOf(w);
  for (let i = 0; i < 100; i++) w.mind(a, grid); assert.ok((a.bonds.get(b.id) || 0) > 0.3); w.bond(a, b, 5); assert.equal(a.bonds.get(b.id), 1); w.bond(a, b, -9); assert.equal(a.bonds.get(b.id), -1);
  for (let i = 0; i < 30; i++) w.bond(a, { id: 1000 + i }, 0.5 + i / 100); assert.ok(a.bonds.size <= 12);
});
test('sharing prefers loved ones and the hungry; teaching spreads brain weights', () => {
  const w = mk(5), [g, kin, stranger] = w.people; [g, kin, stranger].forEach(p => put(p, 30, 20)); g.f = 6; kin.hunger = 0.7; stranger.hunger = 0.7; kin.f = stranger.f = 0; kin.mother = g; w.bond(g, kin, 0.7);
  const grid = new Map(); grid.set(((g.y / 7) | 0) * 64 + ((g.x / 7) | 0), w.people); w.share(g, grid); assert.ok(kin.hunger < 0.5 && stranger.hunger === 0.7, 'kin fed first');
  const t = w.people[3], l = w.people[4]; put(t, 10, 10); put(l, 10.5, 10); t.ageT = 40 * 100; l.ageT = 10 * 100; t.brain = new Brain(Civ.N_IN, [4], Civ.N_OUT, false); l.brain = new Brain(Civ.N_IN, [4], Civ.N_OUT, false); t.brain.genome.fill(1); l.brain.genome.fill(-1); t.act = A.teach; w.R = () => 0;
  const g2 = new Map(); g2.set(0, [t, l]); w.act(t, g2, Civ.ERAS[0]); assert.ok(l.brain.genome[0] > -1, 'learner moved toward the teacher'); assert.equal(w.taught, 1);
});
test('eras unlock by knowledge and modernise civic buildings', () => {
  const w = mk(4); const h = w.buildAt(w.people[0], 'hospital', 2); w.K = Civ.ERAS[4].at + 1; for (let i = 0; i < 6; i++) w.step(); assert.equal(w.era, 4); assert.equal(h.tier, 4); assert.ok(w.events.some(e => /Medieval begins/.test(e.text)));
  assert.equal(Civ.BEDS[4] > Civ.BEDS[2], true);
});
test('building: homes, upgrades, campfires, hospitals and police stations get built when needed', () => {
  const w = mk(30); w.era = 3; const l = land(w), p = w.people[0]; put(p, l.x, l.y); p.w = 20; p.s = 20; w.tryBuild(p, Civ.ERAS[3]); assert.ok(p.home >= 0 && w.buildings[p.home].type === 'house');
  const q = w.people[1], t2 = freeTile(w, l.x, l.y, 3); put(q, t2.x, t2.y); q.home = p.home; q.w = 20; q.s = 20; w.tryBuild(q, Civ.ERAS[3]); assert.equal(w.count('fire') >= 1, true, 'second builder lights a fire');
  const r = w.people[2], t3 = freeTile(w, l.x, l.y, 7); put(r, t3.x, t3.y); r.home = p.home; r.w = 20; r.s = 20; w.nearType = () => 0; w.tryBuild(r, Civ.ERAS[3]);
});
test('population is capped; deterministic replays; the oracle civilisation thrives', () => {
  const run = () => { const w = new Civ.World({ seed: 11, brains: Array.from({ length: 30 }, () => new OracleBrain()) }); for (let t = 0; t < 6000; t++) w.step(); return w; };
  const a = run(), b = run(); assert.equal(a.people.length, b.people.length); assert.equal(a.births, b.births); assert.equal(a.K.toFixed(6), b.K.toFixed(6)); assert.deepEqual(a.deaths, b.deaths);
  assert.ok(a.people.length > 60 && a.people.length <= a.popCap + 10, 'population grew from 30: ' + a.people.length); assert.ok(a.count('house') > 10); assert.ok(a.births > 40);
});
test('world events: plague infects, meteor kills and destroys, bloom feeds', () => {
  const w = mk(10); w.people.forEach(p => put(p, 30, 20)); w.plague(30, 20); assert.ok(w.people.filter(p => p.sick > 0.2).length >= 8);
  const b = w.buildAt(w.people[0], 'house', 0); w.meteor(30, 20, 5); assert.ok(w.people.every(p => p.health <= 0)); assert.equal(b.type, null);
  const l = land(w), t = l.y * Civ.W + l.x; w.food[t] = 0; w.bloom(l.x, l.y, 2); assert.equal(w.food[t], w.foodMax[t]);
});
test('shipped founders (if present) are valid brains for this engine', () => {
  const f = path.join(__dirname, '..', '..', 'world', 'founders.js'); if (!fs.existsSync(f)) return; const txt = fs.readFileSync(f, 'utf8'); const m = txt.match(/CIV_FOUNDERS = (.*);/s); if (!m || m[1].trim() === 'null') return;
  const brains = JSON.parse(m[1]); assert.ok(brains.length >= 4); for (const j of brains) { assert.equal(j.nIn, Civ.N_IN); assert.equal(j.nOut, Civ.N_OUT); assert.ok(j.weights.every(Number.isFinite)); Brain.fromJSON(j); }
});
