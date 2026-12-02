// Speed check: ms per tick at a developed population. usage: node tools/bench.js [years=80] [seed=100]
const fs = require('fs'), path = require('path'); ['kernels_wasm.js','kernels.js','worldgen.js','nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js','civ_events.js','civ_resources.js','civ_sea.js','civ_food.js'].forEach(f => require('../js/' + f));
const { Civ, Brain, Kernels } = globalThis, years = +process.argv[2] || 80, seed = +process.argv[3] || 100; if (process.env.NOWASM) Kernels.enabled = false;
const f = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'js', 'founders.js'), 'utf8').match(/CIV_FOUNDERS = (.*);/s)[1]);
const w = new Civ.World({ seed, brains: Array.from({ length: 36 }, (_, i) => Brain.fromJSON(f[i % f.length])) });
for (let t = 0; t < Civ.YEAR * years; t++) w.step();
const N = 1200, t0 = process.hrtime.bigint(); for (let t = 0; t < N; t++) w.step(); const ms = Number(process.hrtime.bigint() - t0) / N / 1e6;
console.log(`population ${w.people.length}: ${ms.toFixed(2)} ms/tick = ${(1000 / ms / Civ.YEAR).toFixed(1)} simulated years per second`);
