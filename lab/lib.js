// Node harness: loads the same engine the browser uses.
const path = require('path'), J = f => require(path.join(__dirname, '..', 'js', f));
['nn.js', 'sim.js', 'evo.js'].forEach(J);
const { Evolution, Evo, Sim } = globalThis;
// Train one run; returns per-generation history. `plan`: {mode, cases, every}
function train(cfg, plan, gens, opts = {}) {
  const evo = new Evolution(cfg), o = Object.assign({ comms: true, ticks: 1000 }, opts);
  for (let g = 0; g < gens; g++) Evo.runGeneration(evo, plan, o);
  return evo;
}
module.exports = { train, Evolution, Evo, Sim };
