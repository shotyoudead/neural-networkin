const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path');
['nn.js', 'export.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Brain, makeGameCode, makeBrainJson } = globalThis;
const NIN = 81, NOUT = 21;

test('genome length matches layer sizes', () => { assert.equal(new Brain(NIN, [24, 16], NOUT, false).genome.length, (NIN + 1) * 24 + 25 * 16 + 17 * NOUT); });
test('forward returns bounded outputs of the right size and keeps activations for the inspector', () => {
  const b = new Brain(NIN, [24, 16], NOUT, false), out = b.forward(Float32Array.from({ length: NIN }, (_, i) => Math.sin(i)));
  assert.equal(out.length, NOUT); out.forEach(v => assert.ok(v >= -1 && v <= 1)); assert.equal(b.acts.length, 4);
});
test('JSON round trip preserves behaviour', () => {
  const a = new Brain(NIN, [10], NOUT, true), b = Brain.fromJSON(JSON.parse(makeBrainJson(a))), x = Float32Array.from({ length: NIN }, () => Math.random());
  const ya = Array.from(a.forward(x)), yb = Array.from(b.forward(x)); ya.forEach((v, i) => assert.ok(Math.abs(v - yb[i]) < 1e-3));
});
test('recurrent memory changes the next output and reset clears it; feed-forward brains are stateless', () => {
  const r = new Brain(NIN, [8], NOUT, true), x = Float32Array.from({ length: NIN }, (_, i) => (i % 3) - 1), first = Array.from(r.forward(x)); assert.notDeepEqual(first, Array.from(r.forward(x))); r.reset(); assert.deepEqual(Array.from(r.forward(x)), first);
  const f = new Brain(NIN, [8], NOUT, false); assert.deepEqual(Array.from(f.forward(x)), Array.from(f.forward(x)));
});
test('clone is independent; setOutputBias targets one output', () => {
  const a = new Brain(NIN, [6], NOUT, false), c = a.clone(); c.genome[0] += 5; assert.notEqual(a.genome[0], c.genome[0]);
  const z = new Brain(NIN, [4], NOUT, false, new Float32Array(Brain.genomeLength([NIN, 4, NOUT]))); z.setOutputBias(3, 0.5); const out = z.forward(new Float32Array(NIN)); assert.ok(Math.abs(out[3] - Math.tanh(0.5)) < 1e-6); assert.equal(out[0], 0);
});
for (const recurrent of [false, true]) test(`exported game code reproduces the brain (recurrent=${recurrent})`, () => {
  const b = new Brain(NIN, [9, 5], NOUT, recurrent), code = makeGameCode(b, { in: ['a', 'b'], out: ['x', 'y'] }); assert.match(code, /INPUTS, in order/); assert.match(code, /a, b/);
  const NPC = new Function(code + '; return NPCBrain;')(), npc = new NPC();
  for (let step = 0; step < 5; step++) { const x = Float32Array.from({ length: NIN }, () => Math.random() * 2 - 1), want = b.forward(x), got = npc.think(x); want.forEach((v, i) => assert.ok(Math.abs(v - got[i]) < 5e-3, `step ${step} out ${i}`)); }
});
