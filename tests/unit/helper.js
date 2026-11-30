// Loads the browser engine into Node (the files attach to globalThis when no window exists).
const path = require('path');
['nn.js', 'sim.js', 'evo.js', 'export.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Brain, Sim, Evolution, Evo, makeGameCode } = globalThis;
const zeros = n => new Float32Array(n);
// a brain whose output is a fixed function of nothing: all weights zero, only chosen output biases set
function constBrain(outs) { const b = new Brain(Sim.N_IN, [4], Sim.N_OUT, false, new Float32Array(Brain.genomeLength([Sim.N_IN, 4, Sim.N_OUT])));
  outs.forEach((v, j) => b.setOutputBias(j, v)); return b; }
function world(task, n, opts) { const brains = Array.from({ length: n }, () => constBrain([0, 0, 0, -9, 0, 0, -9]));
  return new Sim.World(task, brains, Object.assign({ seed: 1, ticks: 500, comms: true }, opts)); }
module.exports = { Brain, Sim, Evolution, Evo, makeGameCode, zeros, constBrain, world };
