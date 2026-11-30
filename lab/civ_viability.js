// Runs the world with a given policy and prints the trajectory. usage: node lab/civ_viability.js [oracle|founders.json] [years] [seeds...]
const fs = require('fs'); require('../js/nn.js'); require('../js/civ.js');
const { Civ, Brain } = globalThis, { OracleBrain } = require('./oracle_civ');
const who = process.argv[2] || 'oracle', years = +process.argv[3] || 300, seeds = process.argv.slice(4).map(Number); if (!seeds.length) seeds.push(3);
for (const seed of seeds) {
  let brains; if (who === 'oracle') brains = Array.from({ length: 32 }, () => new OracleBrain()); else { const f = JSON.parse(fs.readFileSync(who)); brains = Array.from({ length: 32 }, (_, i) => Brain.fromJSON(f[i % f.length])); }
  const w = new Civ.World({ seed, brains }); const t0 = Date.now(), line = [], step = Math.round(years / 6);
  for (let t = 0; t < years * 100; t++) { w.step(); if (t % (step * 100) === step * 100 - 1) line.push(`y${Math.round(w.year)}:${w.people.length}p/${w.buildings.filter(b => b.type === 'house').length}h/${Civ.ERAS[w.era].name.slice(0, 4)}`); if (!w.people.length) { line.push('EXTINCT y' + Math.round(w.year)); break; } }
  console.log('seed', seed, line.join(' '), '| K', w.K.toFixed(0), 'births', w.births, 'starved', w.deaths.starve, (Date.now() - t0) + 'ms');
}
