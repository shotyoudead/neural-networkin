// Pre-trains the first humans: neuroevolution inside the living-world engine (Stone Age, no tech, no disasters).
// usage: node lab/train_founders.js <gens> <seed> [outfile]
const fs = require('fs'), path = require('path');
require('../js/nn.js'); require('../js/evo.js'); require('../js/civ.js');
const { Evolution, Civ, Brain } = globalThis;
const GENS = +process.argv[2] || 80, SEED = +process.argv[3] || 1, OUT = process.argv[4], TICKS = 2400, EPS = 2, POP = 32;
const evo = new Evolution({ pop: POP, hidden: [16, 10], nIn: Civ.N_IN, nOut: Civ.N_OUT, elite: 0.12, mutRate: 0.05, mutStr: 0.3, decay: 0.992, episodes: 1, tourn: 3 });
let bestEver = -1, bestBrains = [];
for (let g = 0; g < GENS; g++) {
  const fits = new Array(POP).fill(0), stat = { kids: 0, built: 0, alive: 0, eaten: 0 };
  for (let e = 0; e < EPS; e++) {
    const w = new Civ.World({ seed: SEED * 1000 + g * 7 + e, brains: evo.pop, training: true, freezeTech: true, noDisasters: true });
    const founders = w.people.slice(); evo.pop.forEach(b => b.reset());
    for (let t = 0; t < TICKS; t++) { w.step(); if (!w.people.length) break; }
    founders.forEach((p, i) => { fits[i] += Civ.fitness(p) / EPS; stat.kids += p.kids / EPS / POP; stat.built += p.builtN / EPS / POP; stat.eaten += p.eatenN / EPS / POP; if (p.alive) stat.alive += 1 / EPS / POP; });
  }
  evo.advance(fits, { score: 0 }, 'founders');
  const h = evo.history[evo.history.length - 1];
  if (g % 5 === 0 || g === GENS - 1) console.log(`gen ${g} best ${h.best.toFixed(0)} avg ${h.avg.toFixed(0)} | alive ${(stat.alive * 100).toFixed(0)}% eaten ${stat.eaten.toFixed(1)} built ${stat.built.toFixed(2)} kids ${stat.kids.toFixed(2)}`);
}
// keep the final population's top brains (diverse founders for the real world)
const brains = evo.pop.slice(0, 12).map(b => b.toJSON());
if (OUT) { fs.writeFileSync(OUT, JSON.stringify(brains)); console.log('wrote', OUT); }
