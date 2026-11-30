const { test } = require('node:test'), assert = require('node:assert/strict');
const { Evolution, Evo } = require('./helper');
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

test('evolution learns to forage (integration)', { timeout: 120000 }, () => {
  const e = new Evolution({ pop: 24, hidden: [12, 8], decay: 0.99, mutRate: 0.04 });
  for (let g = 0; g < 30; g++) Evo.runGeneration(e, { mode: 'single', cases: ['forage'] }, { comms: true, ticks: 800 });
  const first = mean(e.history.slice(0, 3).map(h => h.score)), last = mean(e.history.slice(-3).map(h => h.score));
  assert.ok(last > first * 2 && last > 4, `food/agent should at least double: ${first.toFixed(2)} -> ${last.toFixed(2)}`);
});
