const { test } = require('node:test'), assert = require('node:assert/strict');
const { Brain, Sim, makeGameCode } = require('./helper');

for (const recurrent of [false, true]) test(`exported game code reproduces the brain (recurrent=${recurrent})`, () => {
  const b = new Brain(Sim.N_IN, [9, 5], Sim.N_OUT, recurrent), NPC = new Function(makeGameCode(b) + '; return NPCBrain;')(), npc = new NPC();
  for (let step = 0; step < 5; step++) { // several steps so memory is exercised
    const x = Float32Array.from({ length: Sim.N_IN }, () => Math.random() * 2 - 1), want = b.forward(x), got = npc.think(x);
    want.forEach((v, i) => assert.ok(Math.abs(v - got[i]) < 5e-3, `step ${step} out ${i}`));
  }
});
