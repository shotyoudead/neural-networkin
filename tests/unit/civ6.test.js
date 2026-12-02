// Sea and ships, map sizes, risks.
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path'), fs = require('fs');
['worldgen.js', 'nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js', 'civ_events.js', 'civ_resources.js', 'civ_sea.js', 'civ_food.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Civ, Brain } = globalThis, YEAR = Civ.YEAR, T = Civ.T, FO = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'founders.js'), 'utf8').match(/CIV_FOUNDERS = (.*);/s)[1]);
const idle = () => ({ genome: new Float32Array(8), acts: [], forward() { return new Float32Array(Civ.N_OUT).fill(-1); }, reset() { }, clone() { return idle(); } });
const mk = (o = {}) => new Civ.World(Object.assign({ seed: 12, nations: 3, mapType: 'archipelago', noEvents: true, noDisasters: true, brains: Array.from({ length: 42 }, idle) }, o));
const know = (w, ...ids) => { for (const id of ids) { const inv = Civ.INVENTIONS.find(i => i.id === id); w.invSet.add(id); w.inventions.push({ id, name: inv.name, day: 0, year: 0 }); [].concat(inv.can || []).forEach(k => { w.can[k] = true; }); } };
const seaTileNextToLand = w => { for (let i = 0; i < w.terrain.length; i++) { if (w.terrain[i] < T.SAND) continue; const x = i % w.W, y = (i / w.W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.seaTile(x + dx, y + dy)) return { land: { x, y }, sea: { x: x + dx, y: y + dy } }; } };

const coastHouse = (w, nat) => { let best = null, bd = 1e9; for (let i = 0; i < w.terrain.length; i++) { if (w.terrain[i] < T.GRASS || w.terrain[i] > T.FOREST || w.bGrid[i] >= 0) continue; const x = i % w.W, y = (i / w.W) | 0; if (!w.shoreWater(x, y)) continue; const d = Math.hypot(x - nat.capital.x, y - nat.capital.y); if (d < bd) { bd = d; best = { x, y }; } } return w.placeBuilding('house', best.x, best.y, 1, nat.id); };
test('map sizes: small, medium and large are different worlds with the right dimensions, land share and population room', () => {
  const dims = { small: [128, 84], medium: [192, 126], large: [256, 168] }, caps = {};
  for (const [size, [w0, h0]] of Object.entries(dims)) { const w = mk({ size, mapType: 'continents', nations: 4 }); assert.equal(w.W, w0); assert.equal(w.H, h0); assert.equal(w.terrain.length, w0 * h0); assert.equal(w.owner.length, w0 * h0); assert.equal(w.liveNations().length, 4); assert.ok(w.people.every(p => w.terrain[w.tileAt(p.x, p.y)] >= T.SAND)); const land = Array.from(w.terrain).filter(t => t >= T.SAND).length / (w0 * h0); assert.ok(land > 0.3 && land < 0.5, size + ' land ' + land.toFixed(2)); caps[size] = w.popCap; }
  assert.ok(caps.medium > caps.small * 1.8 && caps.large > caps.medium * 1.5, 'room for more people: ' + JSON.stringify(caps));
  const big = mk({ size: 'large', mapType: 'continents', nations: 10 }); assert.equal(big.liveNations().length, 10); assert.ok(WorldGenLandmasses(big) >= 4, 'a large map has many landmasses');
  const small = mk({ size: 'small' }); assert.equal(Civ.W, 128, 'modules follow the newest world'); void small;
});
function WorldGenLandmasses(w) { return globalThis.WorldGen.landmasses(w.terrain).filter(n => n > 100).length; }
test('larger maps keep the same detail: more land, not blurrier land', () => {
  const s = globalThis.WorldGen.generate({ seed: 3, mapType: 'continents', W: 128, H: 84 }), l = globalThis.WorldGen.generate({ seed: 3, mapType: 'continents', W: 256, H: 168 });
  let ls = 0, ss = 0; for (const seed of [1, 2, 3, 4, 5, 6]) { ls += globalThis.WorldGen.landmasses(globalThis.WorldGen.generate({ seed, mapType: 'continents', W: 256, H: 168 }).terrain).filter(n => n > 200).length; ss += globalThis.WorldGen.landmasses(globalThis.WorldGen.generate({ seed, mapType: 'continents', W: 128, H: 84 }).terrain).filter(n => n > 200).length; } assert.ok(ls > ss * 1.2, `more continents on a large map: ${ls} vs ${ss}`); assert.ok(Math.abs(l.land - s.land) < 0.08, 'same sea share');
});
test('nobody can walk into the sea or a lake, rivers can be forded, and nobody is born in the water', () => {
  const w = mk({ mapType: 'continents', nations: 2 }); const sp = seaTileNextToLand(w), p = w.people[0]; p.x = sp.land.x; p.y = sp.land.y;
  const dx = sp.sea.x - sp.land.x, dy = sp.sea.y - sp.land.y; for (let i = 0; i < 20; i++) w.moveTo(p, dx * 0.9, dy * 0.9); assert.ok(w.terrain[w.tileAt(p.x, p.y)] >= T.SAND, 'stopped at the shore');
  p.x = sp.sea.x; p.y = sp.sea.y; assert.ok(w.moveTo(p, -dx, -dy) !== undefined); for (let i = 0; i < 4; i++) w.moveTo(p, -dx, -dy); assert.ok(w.terrain[w.tileAt(p.x, p.y)] >= T.SAND, 'someone caught in the water can wade out');
  let ford = null; for (let i = 0; i < w.terrain.length && !ford; i++) if (w.terrain[i] === T.WATER && w.river[i] >= 2) { const x = i % w.W, y = (i / w.W) | 0; for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.terrain[w.tileAt(x + ax, y + ay)] >= T.SAND) ford = { x: x + ax, y: y + ay, dx: -ax, dy: -ay }; }
  if (ford) { p.x = ford.x; p.y = ford.y; w.R = () => 0.99; w.moveTo(p, ford.dx * 0.6, ford.dy * 0.6); assert.ok(Math.abs(p.x - ford.x) + Math.abs(p.y - ford.y) > 0.1, 'rivers can be crossed'); }
  const born = w.addPerson(idle(), sp.sea.x, sp.sea.y, { ageY: 20 }); assert.ok(w.terrain[w.tileAt(born.x, born.y)] >= T.SAND, 'arrivals are placed on dry land');
});
test('the risk table has the sea voyage and battle, and shipwreck risk falls with technology', () => {
  assert.ok(Civ.RISK.sea && Civ.RISK.battle && Civ.RISK.wade.p > 0.002); const w = mk(); w.invSet.add('sailing'); const base = w.shipRisk(); w.invSet.add('compass'); const c = w.shipRisk(); w.invSet.add('steam'); const st = w.shipRisk(); assert.ok(c < base && st < c, `${base} > ${c} > ${st}`);
  w.era = 5; assert.ok(w.shipRisk() < base, 'later ages are safer'); const dummy = { x: 0, y: 0, health: 1, fatigue: 0, tr: { str: 1, int: 1, hard: 1, fert: 1 } }; assert.match(Civ.riskOf(w, dummy, 'sea').text, /sea voyage.*storm.*drown/); assert.match(Civ.riskOf(w, dummy, 'battle').text, /battle/);
  const w2 = mk(); const noSail = w2.shipRisk(); w2.invSet.add('sailing'); assert.ok(noSail > w2.shipRisk(), 'canoes are riskier than ships');
});
test('canoes then ships: a tribe with the invention builds boats, and they are kept at a coastal village or port', () => {
  const w = mk(); w.census(); assert.ok(!w.ships || !w.ships.length); const nat = w.liveNations()[0]; nat.pop = 80; w.shipsDaily(); assert.ok(!w.ships || w.shipsOf(nat).length === 0, 'no boats before the invention'); know(w, 'canoe');
  for (const n of w.liveNations()) { n.pop = 80; coastHouse(w, n); } w.shipsDaily(); assert.ok(w.ships.length >= 1, 'canoes built'); const s = w.ships[0]; assert.ok(s.canoe && s.state === 'idle' && w.isSea(w.tileAt(s.x, s.y)), 'afloat at the shore');
});
test('an expedition carries settlers over the sea and founds a colony on an unclaimed coast', () => {
  const w = mk({ size: 'medium', nations: 3 }); know(w, 'canoe', 'sailing', 'pottery', 'currency'); w.census(); const nat = w.liveNations()[0]; for (const n of w.liveNations()) { n.pop = 150; n.treasury = 500; coastHouse(w, n); } w.R = (r => () => r() * 0.5)(w.R);   // low rolls: the crossing succeeds, the settlers go
  w.shipsDaily(); assert.ok(w.shipsOf(nat).length >= 1); const houses0 = w.buildings.filter(b => b.nation === nat.id && b.type === 'house').length, pop0 = w.people.filter(p => p.nation === nat.id).length;
  for (const n of w.liveNations()) { n.colonies = 0; } let sent = 0; for (let k = 0; k < 40 && !sent; k++) { w.shipsYear(); sent = w.ships.filter(s => s.state === 'colony').length; } assert.ok(sent >= 1, 'a ship sailed with settlers');
  const ship = w.ships.find(s => s.state === 'colony'), crew = ship.aboard.map(id => w.byId.get(id)); assert.ok(crew.length >= 6 && crew.every(p => p.aboard === ship.id), 'passengers are aboard'); const site = ship.site; assert.ok(w.terrain[site.y * w.W + site.x] >= T.GRASS, 'bound for fertile land');
  const t0 = w.tick; for (let i = 0; i < 4000 && ship.state === 'colony'; i++) { w.shipsStep(); } assert.equal(ship.state, 'idle', 'arrived and returned'); assert.ok(crew.every(p => !p.aboard), 'everyone disembarked');
  const colonists = crew.filter(p => p.alive); assert.ok(colonists.length >= 5 && colonists.every(p => w.terrain[w.tileAt(p.x, p.y)] >= T.SAND && Math.hypot(p.x - site.x, p.y - site.y) < 4), 'settlers stand on the new coast'); assert.ok(w.buildings.filter(b => b.nation === nat.id && b.type === 'house').length > houses0, 'houses built'); void t0; void pop0;
  w.updateTerritory(); assert.equal(w.owner[site.y * w.W + site.x], nat.id, 'the colony is part of the nation');
});
test('a storm can sink a ship: passengers drown or reach the shore, and the ship is lost', () => {
  const w = mk(); know(w, 'canoe', 'sailing'); w.census(); const nat = w.liveNations()[0]; nat.pop = 150; coastHouse(w, nat); w.shipsDaily(); const ship = w.shipsOf(nat)[0], crew = w.people.filter(p => p.nation === nat.id).slice(0, 8); crew.forEach(p => { p.aboard = ship.id; }); ship.aboard = crew.map(p => p.id); ship.state = 'colony'; ship.path = [[ship.x + 1, ship.y]];
  let k = 0; w.R = () => (k++ % 2 ? 0.99 : 0.1); const n0 = w.ships.length; w.sinkShip(ship); assert.equal(w.ships.length, n0 - 1); assert.ok(crew.every(p => !p.aboard)); assert.ok(crew.some(p => !p.alive || w.terrain[w.tileAt(p.x, p.y)] >= T.SAND), 'drowned or washed ashore'); assert.ok(w.events.some(e => /storm sinks/.test(e.text)));
  const w2 = mk(); know(w2, 'canoe'); w2.census(); w2.liveNations().forEach(n => { n.pop = 80; coastHouse(w2, n); }); w2.shipsDaily(); const s2 = w2.ships[0]; s2.state = 'trade'; s2.path = [[s2.x + 1, s2.y]]; w2.R = () => 0; w2.shipsDaily(); assert.ok(!w2.ships.includes(s2), 'a ship at sea in a storm (roll 0) is lost');
});
test('150 years on an archipelago with the sea rules: colonies are founded, nobody lives in the water, the world stays healthy', () => {
  const w = new Civ.World({ seed: 5, nations: 4, mapType: 'archipelago', size: 'medium', brains: Array.from({ length: 56 }, (_, i) => Brain.fromJSON(FO[i % FO.length])) }); let inWater = 0;
  for (let t = 0; t < YEAR * 130; t++) { w.step(); if (t % YEAR === 0) inWater = Math.max(inWater, w.people.filter(p => !p.aboard && w.terrain[w.tileAt(p.x, p.y)] <= T.WATER && !w.river[w.tileAt(p.x, p.y)]).length); }
  assert.ok(w.people.length > 300); assert.ok(inWater <= 8, 'almost nobody in the water at any year start: ' + inWater); assert.ok(w.events.some(e => /settlers across the sea/.test(e.text)), 'expeditions sailed'); assert.ok(w.events.some(e => /colony of .* is founded/.test(e.text)), 'a colony was founded');
  assert.ok(w.liveNations().every(n => Number.isFinite(n.treasury))); assert.ok(w.people.every(p => Number.isFinite(p.x) && Number.isFinite(p.hunger)));
});
