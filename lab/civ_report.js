// Diagnostic: run the world and print society statistics. usage: node lab/civ_report.js [oracle|founders.json] [years] [seed]
const fs = require('fs'); require('../js/nn.js'); require('../js/civ.js');
const { Civ, Brain } = globalThis, { OracleBrain } = require('./oracle_civ');
const who = process.argv[2] || 'oracle', years = +process.argv[3] || 300, seed = +process.argv[4] || 3;
let brains; if (who === 'oracle') brains = Array.from({ length: 36 }, () => new OracleBrain()); else { const f = JSON.parse(fs.readFileSync(who)); brains = Array.from({ length: 36 }, (_, i) => Brain.fromJSON(f[i % f.length])); }
const w = new Civ.World({ seed, brains }), t0 = Date.now(), step = Math.round(years / 8);
for (let t = 0; t < years * 100; t++) { w.step(); if (t % (step * 100) === step * 100 - 1) { const s = w.stats[w.stats.length - 1];
  console.log(`y${Math.round(w.year)} ${Civ.ERAS[w.era].name.padEnd(10)} pop ${String(w.people.length).padStart(3)} houses ${s.houses} hosp ${w.count('hospital')} police ${w.count('police')} (${w.officers} officers, ${w.doctors} doctors) | crimes ${w.crimes} arrests ${w.arrests} jailed ${s.jailed} sick ${s.sick} | joy ${s.joy.toFixed(2)} stress ${s.stress.toFixed(2)} partnered ${(s.partnered * 100).toFixed(0)}%`); } if (!w.people.length) { console.log('EXTINCT y' + Math.round(w.year)); break; } }
console.log('births', w.births, 'deaths', JSON.stringify(w.deaths), 'couples', w.couples, 'accidents', w.accidents, 'hospital visits', w.hospitalVisits, 'thefts', w.thefts, 'murders', w.murders, (Date.now() - t0) + 'ms');
console.log('events:'); w.events.filter(e => e.kind === 'first' || e.kind === 'era').slice(0, 24).forEach(e => console.log('  Y' + e.year, e.text));
