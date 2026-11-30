const { test } = require('node:test'), assert = require('node:assert/strict');
const { Brain, Sim, zeros, constBrain, world } = require('./helper');

const stationary = () => constBrain([0, -9, 0, -9, 0, 0, -9]); // never moves, never speaks

test('episodes are deterministic for a given seed', () => {
  const g = new Brain(Sim.N_IN, [8], Sim.N_OUT, false).genome;
  const run = () => Sim.runEpisode(Array.from({ length: 8 }, () => new Brain(Sim.N_IN, [8], Sim.N_OUT, false, new Float32Array(g))), 'evade', { seed: 5, ticks: 300, comms: true }).summary;
  const a = run(), b = run(); assert.equal(a.score, b.score); assert.equal(a.food, b.food); assert.equal(a.cohesion, b.cohesion);
});
test('single food needs one agent, heavy food needs two', () => {
  const w = world('coop', 2, {}); w.foods.length = 0;
  w.agents.forEach(a => { a.brain = stationary(); a.x = 100; a.y = 100; });
  w.agents[1].x = 400; w.addFood(100, 100, true); w.step();
  assert.equal(w.totalFood, 0, 'one agent alone cannot lift heavy food');
  w.agents[1].x = 105; w.agents[1].y = 100; w.step();
  assert.equal(w.totalFood, 1); assert.equal(w.agents[0].food + w.agents[1].food, 2);
  const f = world('forage', 1, {}); f.foods.length = 0; f.agents[0].brain = stationary(); f.agents[0].x = f.agents[0].y = 100; f.addFood(100, 100); f.step();
  assert.equal(f.totalFood, 1);
});
test('hazards cost energy and count hits', () => {
  const w = world('evade', 1, {}); w.hazards.length = 0; const a = w.agents[0]; a.brain = stationary(); a.x = a.y = 200; w.addHazard(200, 200, false);
  const e0 = a.energy; w.step(); assert.ok(a.energy < e0 - 0.01); assert.equal(a.hits, 1);
});
test('predators chase the nearest agent', () => {
  const w = world('hunted', 1, {}); w.hazards.length = 0; const a = w.agents[0]; a.brain = stationary(); a.x = 700; a.y = 300; w.addHazard(450, 300, true);
  const d0 = Math.hypot(700 - 450, 0); for (let i = 0; i < 60; i++) w.step();
  assert.ok(Math.hypot(a.x - w.hazards[0].x, a.y - w.hazards[0].y) < d0 - 30);
});
test('lookout: exactly 25% scouts, blind agents get no food senses', () => {
  const w = world('lookout', 24, {}); assert.equal(w.agents.filter(a => !a.blind).length, 6);
  const blind = w.agents.find(a => a.blind); w.addFood(blind.x + 20, blind.y); w.sense(blind);
  for (let i = 5; i < 12; i++) assert.equal(blind.inputs[i], 0);
});
test('hearing: voices reach the ears, fade with distance, and respect the mute switch', () => {
  const mk = comms => { const w = world('forage', 2, { comms }); const [s, l] = w.agents; s.brain = l.brain = stationary(); s.x = 100; s.y = 100; l.x = 160; l.y = 100; l.a = 0;
    s.voice = { p: 0.5, v: 1, f1: 0.8, f2: 0.3, b: 0 }; w.step(); w.step(); return { w, s, l }; };
  const on = mk(true); assert.ok(Array.from(on.l.inputs.slice(14, 20)).some(v => v > 0.1), 'listener hears');
  assert.ok(on.l.inputs[21] < -0.1, 'speaker is behind the listener (facing +x, speaker at lower x)'); assert.ok(Math.abs(on.l.inputs[20]) < 0.05, 'and dead centre left/right');
  const ahead = mk(true); ahead.l.x = 40; ahead.w.step(); ahead.w.step(); assert.ok(ahead.l.inputs[21] > 0.1, 'speaker ahead gives positive front');
  const off = mk(false); assert.ok(Array.from(off.l.inputs.slice(14, 22)).every(v => v === 0), 'muted: ears disconnected');
  const far = mk(true); far.l.x = 800; far.l.y = 500; far.w.step(); far.w.step(); assert.ok(Array.from(far.l.inputs.slice(14, 20)).every(v => v < 0.2), 'out of range is quiet');
});
test('formants shape the spectrum: vowel i is brighter than u', () => {
  const sp = v => { const o = new Float32Array(6); Sim.World; return o; };
  const w = world('forage', 2, {}); const [a, b] = w.agents; a.voice = { p: 0.5, v: 1, f1: 0.083, f2: 0.8, b: 0 }; b.voice = { p: 0.5, v: 1, f1: 0.117, f2: 0.05, b: 0 };
  const listen = ag => { w.agents.forEach(x => x.brain = stationary()); w.step(); return Array.from(ag.spec); };
  const si = listen(a), su = listen(b); void sp;
  assert.ok(si[4] > su[4], 'i has more energy near 1.9kHz than u');
});
test('symbols and vowel anchors', () => {
  Sim.VOWELS.forEach((v, i) => assert.equal(Sim.vowelOf(v[1], v[2]), i));
  assert.equal(Sim.symbolOf({ p: 0.5, v: 0, f1: 0.5, f2: 0.5, b: 0 }), 0);
  assert.equal(Sim.symbolOf({ p: 0.5, v: 1, f1: 0.5, f2: 0.5, b: 0.9 }), 16);
  for (let k = 0; k < 200; k++) { const s = Sim.symbolOf({ p: Math.random(), v: Math.random(), f1: Math.random(), f2: Math.random(), b: Math.random() }); assert.ok(s >= 0 && s <= 16); }
});
test('voice information: constant voice carries 0 bits, a perfect report carries ~1 bit', () => {
  const w = world('forage', 1, {}); w.symCount = Array.from({ length: 17 }, () => [0, 0]); w.symCount[3] = [50, 50];
  assert.ok(w.voiceStats().info < 1e-9);
  w.symCount = Array.from({ length: 17 }, () => [0, 0]); w.symCount[0] = [100, 0]; w.symCount[1] = [0, 100];
  assert.ok(Math.abs(w.voiceStats().info - 1) < 1e-6); assert.ok(Math.abs(w.voiceStats().vocab - 1) < 1e-6);
});
test('teacher case: scouts shout "a" when they see food', () => {
  const w = world('lookoutTaught', 8, {}); const sc = w.agents.find(a => !a.blind); sc.brain = stationary(); w.foods.length = 0; w.addFood(sc.x + 30, sc.y);
  for (let i = 0; i < 40; i++) w.step(); assert.ok(sc.voice.v > 0.7); assert.equal(Sim.vowelOf(sc.voice.f1, sc.voice.f2), 2);
});
test('rewards: fitness is the weighted sum and overrides apply live', () => {
  const w = world('forage', 1, {}); const a = w.agents[0]; a.food = 2; a.hits = 10;
  const f1 = w.fitnessOf(a); w.opts.rewards = { food: 20, hit: 0 }; const f2 = w.fitnessOf(a);
  assert.ok(f2 - f1 > 15);
  assert.equal(Sim.rewardsFor('flock').cohere, 0.02); assert.equal(Sim.rewardsFor('flock', { cohere: 0.5 }).cohere, 0.5);
});
test('world editing hooks: addAgent, eraseNear, respawn:false', () => {
  const w = world('forage', 2, {}); const n = w.agents.length; w.addAgent(constBrain([0, 0, 0, 0, 0, 0, 0]), 50, 50); assert.equal(w.agents.length, n + 1);
  w.foods.length = 0; w.addFood(300, 300); assert.ok(w.eraseNear(305, 300)); assert.equal(w.foods.length, 0);
  Sim.TASKS._t = { name: 't', food: 1, hazards: 0, respawn: false }; const g = world('_t', 1, {}); g.agents[0].brain = stationary(); g.agents[0].x = g.foods[0].x; g.agents[0].y = g.foods[0].y; g.step(); assert.equal(g.foods.length, 0); delete Sim.TASKS._t;
});
test('energy drains, agents die, and episode ends', () => {
  const w = world('survival', 3, { ticks: 100000 }); w.foods.length = 0; w.agents.forEach(a => a.brain = stationary()); let n = 0; while (!w.done && n++ < 5000) w.step();
  assert.ok(w.agents.every(a => !a.alive)); assert.ok(w.done);
});
test('talking costs energy', () => {
  const mk = vol => { const w = world('forage', 1, {}); w.agents[0].brain = constBrain([0, -9, 0, vol, 0, 0, -9]); for (let i = 0; i < 200; i++) w.step(); return w.agents[0].energy; };
  assert.ok(mk(9) < mk(-9));
});
test('every case runs a full episode and reports sane summaries', () => {
  for (const c of Object.keys(Sim.TASKS)) {
    const r = Sim.runEpisode(Array.from({ length: 6 }, () => new Brain(Sim.N_IN, [6], Sim.N_OUT, false)), c, { seed: 2, ticks: 150, comms: true });
    assert.equal(r.fits.length, 6); r.fits.forEach(f => assert.ok(Number.isFinite(f), c));
    const s = r.summary; assert.ok(s.info >= 0 && s.info <= 1.0001, c); assert.ok(s.vocab >= 0 && s.vocab <= Math.log2(17) + 1e-9, c); assert.ok(s.survival >= 0 && s.survival <= 1.0001, c);
  }
});
