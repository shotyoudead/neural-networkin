const { test } = require('node:test'), assert = require('node:assert/strict');
const { Brain, Sim, zeros, constBrain } = require('./helper');

test('genome length matches layer sizes', () => {
  const b = new Brain(23, [12, 8], 7, false);
  assert.equal(b.genome.length, 24 * 12 + 13 * 8 + 9 * 7);
});
test('forward returns bounded outputs of the right size', () => {
  const b = new Brain(23, [12, 8], 7, false), out = b.forward(Float32Array.from({ length: 23 }, (_, i) => Math.sin(i)));
  assert.equal(out.length, 7); out.forEach(v => assert.ok(v >= -1 && v <= 1));
  assert.equal(b.acts.length, 4); // input + 2 hidden + output activations kept for visualisation
});
test('JSON round trip preserves behaviour', () => {
  const a = new Brain(23, [10], 7, true), b = Brain.fromJSON(JSON.parse(JSON.stringify(a.toJSON())));
  const x = Float32Array.from({ length: 23 }, () => Math.random());
  const ya = Array.from(a.forward(x)), yb = Array.from(b.forward(x));
  ya.forEach((v, i) => assert.ok(Math.abs(v - yb[i]) < 1e-3));
});
test('recurrent memory changes the next output and reset clears it', () => {
  const b = new Brain(23, [8], 7, true), x = Float32Array.from({ length: 23 }, (_, i) => (i % 3) - 1);
  const first = Array.from(b.forward(x)), second = Array.from(b.forward(x));
  assert.notDeepEqual(first, second);
  b.reset(); assert.deepEqual(Array.from(b.forward(x)), first);
});
test('feed-forward brains are stateless', () => {
  const b = new Brain(23, [8], 7, false), x = Float32Array.from({ length: 23 }, () => Math.random());
  assert.deepEqual(Array.from(b.forward(x)), Array.from(b.forward(x)));
});
test('clone is independent', () => {
  const a = new Brain(23, [6], 7, false), c = a.clone(); c.genome[0] += 5; assert.notEqual(a.genome[0], c.genome[0]);
});
test('setOutputBias targets the intended output', () => {
  const b = constBrain([0, 0, 0, 0.5, 0, 0, 0]), out = b.forward(zeros(23));
  assert.ok(Math.abs(out[3] - Math.tanh(0.5)) < 1e-6); assert.equal(out[0], 0); assert.equal(out[6], 0);
});
