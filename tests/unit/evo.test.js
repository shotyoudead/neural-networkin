const { test } = require('node:test'), assert = require('node:assert/strict');
const { Brain, Sim, Evolution, Evo, zeros } = require('./helper');
const summary = { food: 1, hits: 0, signalCorr: 0, cohesion: 100, comms: 0, score: 1, survival: 1, info: 0, vocab: 0 };

test('population size is constant and history grows', () => {
  const e = new Evolution({ pop: 12 }); for (let g = 0; g < 4; g++) { e.advance(e.pop.map(() => Math.random()), summary, 'forage'); assert.equal(e.pop.length, 12); }
  assert.equal(e.history.length, 4); assert.equal(e.gen, 4);
});
test('elites survive unchanged', () => {
  const e = new Evolution({ pop: 10, elite: 0.2 }); const fits = e.pop.map((_, i) => i); const top = Array.from(e.pop[9].genome);
  e.advance(fits, summary); assert.deepEqual(Array.from(e.pop[0].genome), top);
});
test('best-ever brain is tracked', () => {
  const e = new Evolution({ pop: 6 }); e.advance([1, 2, 3, 9, 5, 4], summary); assert.equal(e.bestFit, 9); e.advance(e.pop.map(() => 1), summary); assert.equal(e.bestFit, 9);
});
test('mutation decay and adaptive schedule move sigma', () => {
  const d = new Evolution({ pop: 6, mutStr: 0.3, decay: 0.9 }); d.advance([1, 2, 3, 4, 5, 6], summary); assert.ok(d.str < 0.3);
  const a = new Evolution({ pop: 6, mutStr: 0.3, adaptive: true }); a.advance([1, 2, 3, 4, 5, 6], summary); a.advance([0, 0, 0, 0, 0, 0], summary); assert.ok(a.str > 0.25 && a.str <= 0.6);
});
test('random immigrants are new genomes', () => {
  const e = new Evolution({ pop: 10, immigrants: 0.3, elite: 0.1 }); const old = new Set(e.pop.map(b => b.genome[0])); e.advance(e.pop.map((_, i) => i), summary); assert.equal(e.pop.length, 10);
  assert.ok(e.pop.slice(-3).every(b => !old.has(b.genome[0])));
});
test('quiet start biases volume and breath low', () => {
  const loud = new Evolution({ pop: 20 }), quiet = new Evolution({ pop: 20, quiet: true }), mean = (e, j) => e.pop.reduce((s, b) => s + b.forward(zeros(Sim.N_IN))[j], 0) / e.pop.length;
  assert.ok(mean(quiet, 3) < -0.5 && mean(quiet, 3) < mean(loud, 3)); assert.ok(mean(quiet, 6) < mean(loud, 6));
});
test('curriculum plans pick the right case', () => {
  assert.equal(Evo.caseFor({ mode: 'single', cases: ['coop'] }, 99), 'coop');
  const loop = { mode: 'loop', cases: ['a', 'b', 'c'], every: 2 }; assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(g => Evo.caseFor(loop, g)), ['a', 'a', 'b', 'b', 'c', 'c', 'a']);
  const seq = { mode: 'seq', cases: ['taught', 'free'], every: 3 }; assert.deepEqual([0, 2, 3, 50].map(g => Evo.caseFor(seq, g)), ['taught', 'taught', 'free', 'free']);
  assert.ok(['a', 'b'].includes(Evo.caseFor({ mode: 'mix', cases: ['a', 'b'] }, 7)));
});
test('seeding rejects brains from another engine version', () => {
  const e = new Evolution({ pop: 6 }); assert.throws(() => e.seed(new Brain(17, [4], 4, false).toJSON()), /shape/);
  e.seed(new Brain(Sim.N_IN, [5], Sim.N_OUT, false).toJSON()); assert.equal(e.pop[0].hidden[0], 5);
});
test('runGeneration averages episodes and evolves', () => {
  const e = new Evolution({ pop: 8, episodes: 2 }); const s = Evo.runGeneration(e, { mode: 'single', cases: ['forage'] }, { comms: true, ticks: 150 });
  assert.equal(e.gen, 1); assert.ok(Number.isFinite(s.score)); assert.equal(e.history[0].tag, 'forage');
});
