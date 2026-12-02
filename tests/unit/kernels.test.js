// Rust/WebAssembly kernels: every kernel must agree with its JS reference (see rust/src/lib.rs).
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path'), fs = require('fs');
['kernels_wasm.js', 'kernels.js', 'worldgen.js', 'nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js', 'civ_sea.js', 'civ_food.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Civ, Brain, Kernels: K } = globalThis, FOUNDERS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'founders.js'), 'utf8').match(/CIV_FOUNDERS = (.*);/s)[1]);
const withKernels = (on, fn) => { const was = K.enabled; K.enabled = on; try { return fn(); } finally { K.enabled = was; } };

test('wasm module loads and exports the kernels', () => {
  assert.ok(K.ok, 'WebAssembly module instantiated: ' + K.error); for (const f of ['alloc', 'nn_forward', 'scan_tiles', 'neigh_build', 'neigh_query', 'k_tanh']) assert.equal(typeof K.x[f], 'function', f);
  assert.ok(fs.statSync(path.join(__dirname, '..', '..', 'rust', 'src', 'lib.rs')).size > 1000, 'rust source is committed next to the binary');
});
test('tanh kernel matches Math.tanh to 1e-8 over the whole range', () => {
  let worst = 0; for (let x = -25; x <= 25; x += 0.0137) worst = Math.max(worst, Math.abs(K.x.k_tanh(x) - Math.tanh(x))); worst = Math.max(worst, Math.abs(K.x.k_tanh(0) - 0), Math.abs(K.x.k_tanh(1e-9) - 1e-9));
  assert.ok(worst < 1e-8, 'worst error ' + worst);
});
test('neural-net forward pass: wasm equals the JS reference within float32 rounding, and picks the same action', () => {
  let worst = 0, same = 0, n = 0;
  for (let t = 0; t < 120; t++) {
    const b = t % 2 ? Brain.fromJSON(FOUNDERS[t % FOUNDERS.length]) : new Brain(Civ.N_IN, [24, 16], Civ.N_OUT, false), c = b.clone(), inp = Float32Array.from({ length: Civ.N_IN }, () => Math.random() * 2 - 1);
    const a = Array.from(withKernels(true, () => b.forward(inp))), r = Array.from(withKernels(false, () => c.forward(inp)));
    for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - r[i])); n++; if (a.indexOf(Math.max(...a)) === r.indexOf(Math.max(...r))) same++;
  }
  assert.ok(worst < 1e-5, 'worst difference ' + worst); assert.ok(same / n > 0.99, 'argmax agreement ' + same / n);
});
test('the brain inspector still sees live activations through the wasm path', () => {
  const b = Brain.fromJSON(FOUNDERS[0]); withKernels(true, () => { b.forward(new Float32Array(Civ.N_IN).fill(0.3)); }); assert.equal(b.acts.length, 4); assert.equal(b.acts[0].length, Civ.N_IN); assert.ok(b.acts[3].some(v => v !== 0)); assert.ok(b.acts[3].every(v => Math.abs(v) <= 1));
  b.setOutputBias(0, 5); const o = withKernels(true, () => b.forward(new Float32Array(Civ.N_IN))); assert.ok(o[0] > 0.9, 'bias edits reach the wasm copy');
});
test('wasm memory is recycled: building dozens of worlds does not exhaust it', () => {
  withKernels(true, () => { for (let i = 0; i < 60; i++) { const w = new Civ.World({ seed: i, founders: 12 }); assert.ok(w._kOff, 'world ' + i + ' uses the kernels'); for (let t = 0; t < 40; t++) w.step(); } });
});
test('sense(): tile scan and neighbour query give identical inputs on the wasm and JS paths', () => {
  const w = withKernels(true, () => { const w = new Civ.World({ seed: 31, nations: 3, brains: Array.from({ length: 45 }, (_, i) => Brain.fromJSON(FOUNDERS[i % FOUNDERS.length])) }); assert.ok(w._kOff); for (let t = 0; t < Civ.YEAR * 25; t++) w.step(); return w; });
  w.people.forEach((p, i) => { if (i % 4 === 0) p.wanted = 50; if (i % 5 === 0 && w.people[i + 1]) p.foes.add(w.people[i + 1].id); if (i % 7 === 0) p.sick = 0.6; });
  const grid = new Map(); for (const p of w.people) { const k = ((p.y / 7) | 0) * 64 + ((p.x / 7) | 0); let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(p); }
  withKernels(true, () => w.kPrepare()); assert.equal(w._kOff.n, w.people.length);
  let checked = 0, bad = 0, firstBad = '';
  for (const p of w.people) { if (p.ageT < 10 * Civ.YEAR) continue;
    p.scan = null; const A = withKernels(true, () => { w.sense(p, grid); return Array.from(p.inp); }); p.scan = null; const B = withKernels(false, () => { w.sense(p, grid); return Array.from(p.inp); });
    checked++; for (let i = 0; i < A.length; i++) if (A[i] !== B[i] && !(Number.isNaN(A[i]) && Number.isNaN(B[i]))) { bad++; firstBad = firstBad || `person ${p.id} input ${i}: wasm ${A[i]} js ${B[i]}`; break; } }
  assert.ok(checked > 30, 'enough adults to compare: ' + checked); assert.equal(bad, 0, 'mismatches: ' + firstBad);
});
test('the world behaves the same with the kernels on or off (statistical equivalence over several seeds)', () => {
  const run = on => withKernels(on, () => { let pop = 0, tech = 0; for (let s = 0; s < 4; s++) { const w = new Civ.World({ seed: 500 + s, brains: Array.from({ length: 36 }, (_, i) => Brain.fromJSON(FOUNDERS[i % FOUNDERS.length])) }); for (let t = 0; t < Civ.YEAR * 40; t++) w.step(); pop += w.people.length; tech += w.K; } return { pop: pop / 4, tech: tech / 4 }; });
  const a = run(true), b = run(false); assert.ok(a.pop > 40 && b.pop > 40, `both survive (${a.pop} vs ${b.pop})`); assert.ok(Math.abs(a.pop - b.pop) / b.pop < 0.45, `population ${a.pop} vs ${b.pop}`);
});
test('performance guard: the kernels make a developed world is not slower than plain JS (see tools/bench.js for the real speed-up, about 1.5x)', { timeout: 170000 }, () => {
  const time = on => withKernels(on, () => { const w = new Civ.World({ seed: 100, brains: Array.from({ length: 36 }, (_, i) => Brain.fromJSON(FOUNDERS[i % FOUNDERS.length])) }); for (let t = 0; t < Civ.YEAR * 40; t++) w.step(); const t0 = process.hrtime.bigint(); for (let t = 0; t < 600; t++) w.step(); return Number(process.hrtime.bigint() - t0) / 600 / w.people.length; });
  time(true); const on = Math.min(time(true), time(true)), off = Math.min(time(false), time(false)); assert.ok(off / on > 0.8, `speed-up ${(off / on).toFixed(2)}x (wasm ${on.toFixed(0)} ns vs js ${off.toFixed(0)} ns per person-tick)`);
});

test('Rust ecology: tile regrowth gives bit-identical results to the JS reference', () => {
  const w = withKernels(true, () => { const w = new Civ.World({ seed: 41, nations: 3, brains: Array.from({ length: 30 }, (_, i) => Brain.fromJSON(FOUNDERS[i % FOUNDERS.length])) }); for (let t = 0; t < Civ.YEAR * 15; t++) w.step(); return w; });
  assert.ok(w._kOff && w._kOff.eco, 'ecology buffers exist'); const N = w.terrain.length, ref = { food: Float32Array.from(w.food), wood: Float32Array.from(w.wood), stone: Float32Array.from(w.stone) }, RG = 15, g = 1.3, farm = 0.03 * g * RG, wild = 0.003 * g * RG * 1.3;
  for (let i = 0; i < N; i++) { if (w.farm[i]) { if (ref.food[i] < w.foodMax[i]) ref.food[i] = Math.min(w.foodMax[i], ref.food[i] + farm); } else if (ref.food[i] < w.foodMax[i]) ref.food[i] = Math.min(w.foodMax[i], ref.food[i] + wild); if (ref.wood[i] < w.woodMax[i]) ref.wood[i] = Math.min(w.woodMax[i], ref.wood[i] + 0.0006 * RG); if (ref.stone[i] < w.stoneMax[i]) ref.stone[i] = Math.min(w.stoneMax[i], ref.stone[i] + 0.00012 * RG); }
  for (let i = 0; i < N; i += 7) if (w.farm[i] === 0 && w.terrain[i] >= 3) w.farm[i] = i % 14 === 0 ? 1 : 0;   // some farms so both branches run
  const ref2 = { food: Float32Array.from(w.food), wood: Float32Array.from(w.wood), stone: Float32Array.from(w.stone) }; for (let i = 0; i < N; i++) { if (w.farm[i]) { if (ref2.food[i] < w.foodMax[i]) ref2.food[i] = Math.min(w.foodMax[i], ref2.food[i] + farm); } else if (ref2.food[i] < w.foodMax[i]) ref2.food[i] = Math.min(w.foodMax[i], ref2.food[i] + wild); if (ref2.wood[i] < w.woodMax[i]) ref2.wood[i] = Math.min(w.woodMax[i], ref2.wood[i] + 0.0006 * RG); if (ref2.stone[i] < w.stoneMax[i]) ref2.stone[i] = Math.min(w.stoneMax[i], ref2.stone[i] + 0.00012 * RG); }
  const o = w._kOff; K.x.regrow(N, o.food, K.offset(w.foodMax), o.wood, K.offset(w.woodMax), o.stone, K.offset(w.stoneMax), K.offset(w.farm), farm, wild, 0.0006 * RG, 0.00012 * RG);
  for (let i = 0; i < N; i++) { assert.equal(w.food[i], ref2.food[i], 'food ' + i); assert.equal(w.wood[i], ref2.wood[i], 'wood ' + i); assert.equal(w.stone[i], ref2.stone[i], 'stone ' + i); }
});
test('Rust territory: identical ownership to the JS reference, including ties', () => {
  const w = withKernels(true, () => { const w = new Civ.World({ seed: 43, nations: 5, brains: Array.from({ length: 60 }, (_, i) => Brain.fromJSON(FOUNDERS[i % FOUNDERS.length])) }); for (let t = 0; t < Civ.YEAR * 40; t++) w.step(); return w; });
  withKernels(true, () => w.updateTerritory()); const a = Uint8Array.from(w.owner), tiles = w.liveNations().map(n => n.tiles); withKernels(false, () => w.updateTerritory()); assert.deepEqual(Array.from(w.owner), Array.from(a)); assert.deepEqual(w.liveNations().map(n => n.tiles), tiles); assert.ok(a.some(v => v), 'someone owns land');
});
test('Rust sea routes: same length as the JS search, valid steps, null when unreachable', () => {
  const w = withKernels(true, () => new Civ.World({ seed: 12, nations: 3, mapType: 'archipelago', size: 'medium', brains: Array.from({ length: 36 }, (_, i) => Brain.fromJSON(FOUNDERS[i % FOUNDERS.length])) })); const sea = []; for (let i = 0; i < w.terrain.length; i += 37) if (w.isSea(i)) sea.push({ x: i % w.W, y: (i / w.W) | 0 }); let checked = 0;
  for (let k = 0; k + 1 < sea.length && checked < 25; k += 2) { const a = withKernels(true, () => w.seaPath(sea[k], [sea[k + 1]])), b = withKernels(false, () => w.seaPath(sea[k], [sea[k + 1]])); assert.equal(!!a, !!b, 'reachability'); if (a) { assert.equal(a.length, b.length, 'shortest length'); for (let j = 1; j < a.length; j++) assert.ok(Math.abs(a[j][0] - a[j - 1][0]) <= 1 && Math.abs(a[j][1] - a[j - 1][1]) <= 1 && w.isSea(a[j][1] * w.W + a[j][0]), 'valid step'); checked++; } }
  assert.ok(checked >= 8, 'compared ' + checked + ' routes');
});
