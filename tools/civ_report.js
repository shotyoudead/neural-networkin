// Diagnostic: run the world and print society statistics. usage: node lab/civ_report.js [oracle|founders.json] [years] [seed]
const fs = require('fs'); ['kernels_wasm.js','kernels.js','worldgen.js','nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js','civ_events.js','civ_resources.js','civ_sea.js','civ_food.js'].forEach(f => require('../js/' + f));
const { Civ, Brain } = globalThis, { OracleBrain } = require('./oracle_civ');
const who = process.argv[2] || 'oracle', years = +process.argv[3] || 300, seed = +process.argv[4] || 3;
let brains; if (who === 'oracle') brains = Array.from({ length: 36 }, () => new OracleBrain()); else { const f = JSON.parse(fs.readFileSync(who)); brains = Array.from({ length: 36 }, (_, i) => Brain.fromJSON(f[i % f.length])); }
const w = new Civ.World({ seed, brains }), t0 = Date.now(), step = Math.round(years / 8);
for (let t = 0; t < years * Civ.YEAR; t++) { w.step(); if (t % (step * Civ.YEAR) === step * Civ.YEAR - 1) { const s = w.stats[w.stats.length - 1], d = w.dictionary();
  console.log(`y${Math.round(w.year)} ${Civ.ERAS[w.era].name.padEnd(10)} pop ${String(w.people.length).padStart(3)} h${s.houses} hosp${w.count('hospital')} pol${w.count('police')} mkt${w.count('market')} sch${w.count('school')} roads${w.roadCount} | crimes ${w.crimes} sick ${s.sick} | joy ${s.joy.toFixed(2)} fat ${s.fatigue.toFixed(2)} | coin ${s.coin.toFixed(1)} gini ${w.gini.toFixed(2)} treas ${w.treasury.toFixed(0)} | lang agree ${(s.agree * 100).toFixed(0)}% ok ${(s.understood * 100).toFixed(0)}% vocab ${s.vocab} | infra ${w.infra ? w.infra.overall.toFixed(0) + ' (' + w.infra.ageName + ')' : '-'}`); } if (!w.people.length) { console.log('EXTINCT y' + Math.round(w.year)); break; } }
console.log('births', w.births, 'deaths', JSON.stringify(w.deaths), 'inventions', w.inventions.length, 'convs', w.langStats.convs, (Date.now() - t0) + 'ms');
console.log('dictionary:', w.dictionary().map(d => `${d.concept}=${d.text}(${(d.share * 100).toFixed(0)}%)`).join('  '));
console.log('inventions:', w.inventions.map(i => i.name + '@y' + Math.floor(i.year)).join(', '));
console.log('workforce:', JSON.stringify(w.workforce));
