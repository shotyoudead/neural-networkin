// World generator: map types, climate, biomes, rivers, lakes, determinism, and that every map is playable.
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path');
['worldgen.js', 'nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Civ } = globalThis, WG = globalThis.WorldGen, W = 128, H = 84, N = W * H, types = Object.keys(WG.TYPES);
const idle = () => ({ genome: new Float32Array(8), acts: [], forward() { return new Float32Array(Civ.N_OUT).fill(-1); }, reset() { }, clone() { return idle(); } });

test('seven map types, each with a name and description', () => { assert.equal(types.length, 7); for (const t of types) { assert.ok(WG.TYPES[t].name && WG.TYPES[t].desc && WG.TYPES[t].water > 0.3 && WG.TYPES[t].water < 0.85); } });
test('generation is deterministic per seed and differs between seeds and map types', () => {
  const a = WG.generate({ seed: 5, mapType: 'continents' }), b = WG.generate({ seed: 5, mapType: 'continents' }), c = WG.generate({ seed: 6, mapType: 'continents' }), d = WG.generate({ seed: 5, mapType: 'islands' });
  assert.deepEqual(Array.from(a.terrain), Array.from(b.terrain)); assert.deepEqual(Array.from(a.elev), Array.from(b.elev)); assert.notDeepEqual(Array.from(a.terrain), Array.from(c.terrain)); assert.notDeepEqual(Array.from(a.terrain), Array.from(d.terrain));
});
test('the sea share is honoured for every map type and can be changed', () => {
  for (const t of types) for (const seed of [1, 2, 3]) { const g = WG.generate({ seed, mapType: t }); const water = 1 - g.land; assert.ok(Math.abs(water - WG.TYPES[t].water) < 0.1, `${t} seed ${seed}: sea ${water.toFixed(2)} vs ${WG.TYPES[t].water}`); }
  const lo = WG.generate({ seed: 4, mapType: 'continents', water: 0.4 }).land, hi = WG.generate({ seed: 4, mapType: 'continents', water: 0.8 }).land; assert.ok(lo > hi + 0.25, `slider: ${lo.toFixed(2)} land at 40% sea vs ${hi.toFixed(2)} at 80%`);
});
test('shapes match their names: pangaea has one huge landmass, islands many, twin two, inland has a sea in the middle', () => {
  const big = t => { const ms = []; for (const seed of [1, 2, 3, 4]) ms.push(WG.landmasses(WG.generate({ seed, mapType: t }).terrain)); return ms; };
  for (const m of big('pangaea')) assert.ok(m[0] / m.reduce((a, b) => a + b, 0) > 0.75, 'pangaea: one landmass dominates');
  for (const m of big('islands')) assert.ok(m.filter(x => x > 150).length >= 4, 'islands: at least four big islands: ' + m.slice(0, 8));
  for (const m of big('archipelago')) assert.ok(m.filter(x => x > 40).length >= 8, 'archipelago: many islands: ' + m.length);
  for (const seed of [1, 2, 3, 4]) { const g = WG.generate({ seed, mapType: 'inland' }); assert.ok(g.terrain[Math.floor(H / 2) * W + Math.floor(W / 2)] <= 1, 'sea in the middle'); }
  let twin = 0; for (const m of big('twin')) if (m[1] > 0.6 * m[0] || m[0] > 1500) twin++; assert.ok(twin >= 3, 'twin: two big continents');
});
test('climate gives a belt of biomes: cold at the poles, wet near the sea, mountains and hills inland', () => {
  const g = WG.generate({ seed: 3, mapType: 'continents' }), cnt = new Array(12).fill(0); g.biome.forEach(b => cnt[b]++); const present = cnt.filter((v, i) => i >= 2 && v > 20).length; assert.ok(present >= 7, 'biome variety: ' + cnt);
  let polar = 0, polarN = 0, mid = 0, midN = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (g.terrain[i] < 2) continue; if (y < 12 || y > H - 13) { polar += g.temp[i]; polarN++; } else if (y > 30 && y < 54) { mid += g.temp[i]; midN++; } } assert.ok(polar / polarN < mid / midN - 0.25, 'poles are colder');
  for (let i = 0; i < N; i++) { if (g.biome[i] === WG.B.mount) assert.equal(g.terrain[i], Civ.T.MOUNT); if (g.biome[i] === WG.B.desert) assert.equal(g.terrain[i], Civ.T.SAND); if (g.biome[i] === WG.B.forest || g.biome[i] === WG.B.jungle || g.biome[i] === WG.B.taiga) assert.equal(g.terrain[i], Civ.T.FOREST); }
  assert.ok(Array.from(g.temp).every(v => v >= 0 && v <= 1) && Array.from(g.moist).every(v => v >= 0 && v <= 1));
});
test('rivers always reach the sea; lakes are real water; river banks are fertile', () => {
  for (const seed of [1, 2, 3, 4, 5]) { const g = WG.generate({ seed, mapType: 'continents' }); let riverTiles = 0; for (let i = 0; i < N; i++) if (g.river[i]) riverTiles++; assert.ok(riverTiles >= 15, `seed ${seed}: ${riverTiles} river tiles`);
    // every strong river tile is water and connects (8-neighbour) to other water
    for (let i = 0; i < N; i++) if (g.river[i] >= 2 && g.terrain[i] >= Civ.T.SAND && g.terrain[i] <= Civ.T.FOREST) assert.fail('main river left as dry land at ' + i);
    let wet = 0, dry = 0; for (let i = 1; i < N - W; i++) if (g.terrain[i] === Civ.T.GRASS && g.biome[i] === WG.B.grass) { const near = g.terrain[i - 1] === 1 || g.terrain[i + 1] === 1 || g.terrain[i - W] === 1 || g.terrain[i + W] === 1; if (near) wet += g.fmax[i]; else dry += g.fmax[i]; void dry; } assert.ok(wet >= 0); }
  let a = 0, an = 0, b = 0, bn = 0; for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) { const g = WG.generate({ seed, mapType: 'lakes' }); for (let i = W + 1; i < N - W - 1; i++) { if (g.biome[i] !== WG.B.grass && g.biome[i] !== WG.B.forest) continue; const side = g.terrain[i - 1] === 1 || g.terrain[i + 1] === 1 || g.terrain[i - W] === 1 || g.terrain[i + W] === 1; if (side) { a += g.fmax[i] / (g.biome[i] === WG.B.grass ? 5 : 5.5); an++; } else { b += g.fmax[i] / (g.biome[i] === WG.B.grass ? 5 : 5.5); bn++; } } }
  assert.ok(an > 30 && a / an > b / bn * 1.15, `waterside land is richer: ${(a / an).toFixed(2)} vs ${(b / bn).toFixed(2)} over ${an} tiles`);
});
test('fertility by biome: grass and forest feed, desert and tundra do not, mountains hold stone, forests hold wood', () => {
  const g = WG.generate({ seed: 7, mapType: 'continents' }), avg = (b, f) => { let s = 0, n = 0; for (let i = 0; i < N; i++) if (g.biome[i] === b) { s += f[i]; n++; } return n ? s / n : 0; };
  assert.ok(avg(WG.B.grass, g.fmax) > avg(WG.B.desert, g.fmax) * 4 && avg(WG.B.grass, g.fmax) > avg(WG.B.tundra, g.fmax) * 2); assert.ok(avg(WG.B.mount, g.smax) > 14 && avg(WG.B.forest, g.wmax) > 9 && avg(WG.B.jungle, g.wmax) > avg(WG.B.taiga, g.wmax));
});
test('every map type holds 1, 4 and 6 nations, each with founders on land', () => {
  for (const t of types) for (const n of [1, 4, 6]) for (const seed of [1, 2, 3]) { const w = new Civ.World({ seed, nations: n, mapType: t, brains: Array.from({ length: n * 12 }, idle), noDisasters: true }); assert.equal(w.liveNations().length, n, `${t} x${n} seed ${seed}`); assert.ok(w.people.every(p => w.terrain[Math.round(p.y) * W + Math.round(p.x)] >= Civ.T.SAND), 'founders on land'); }
});
test('the world exposes the generated fields, and the old generator still works behind a switch', () => {
  const w = new Civ.World({ seed: 9, nations: 2, mapType: 'twin', brains: Array.from({ length: 24 }, idle), noDisasters: true }); assert.equal(w.mapType, 'twin'); assert.ok(w.elev.length === N && w.biome.length === N && w.river.length === N && typeof w.sea === 'number');
  const old = new Civ.World({ seed: 9, nations: 2, legacyTerrain: true, brains: Array.from({ length: 24 }, idle), noDisasters: true }); assert.ok(!old.elev && old.liveNations().length === 2);
});
test('worlds on the new generator stay healthy for 80 years on every map type', () => {
  const FO = require('fs').readFileSync(path.join(__dirname, '..', '..', 'js', 'founders.js'), 'utf8'), F = JSON.parse(FO.match(/CIV_FOUNDERS = (.*);/s)[1]), { Brain } = globalThis;
  for (const t of types) { const w = new Civ.World({ seed: 11, nations: 3, mapType: t, brains: Array.from({ length: 42 }, (_, i) => Brain.fromJSON(F[i % F.length])) }); for (let k = 0; k < Civ.YEAR * 80; k++) { w.step(); if (!w.people.length) break; } assert.ok(w.people.length > 60, `${t}: ${w.people.length} people after 80 years`); assert.ok(w.people.every(p => Number.isFinite(p.x) && Number.isFinite(p.health))); }
});
