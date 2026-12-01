// Political history of one world. usage: node tools/politics.js [years=300] [seed=100] [nations=4]
const fs = require('fs'), path = require('path'); ['kernels_wasm.js','kernels.js','worldgen.js','nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js','civ_events.js','civ_resources.js'].forEach(f => require('../js/' + f));
const { Civ, Brain } = globalThis, years = +process.argv[2] || 300, seed = +process.argv[3] || 100, N = +process.argv[4] || 4;
const f = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'js', 'founders.js'), 'utf8').match(/CIV_FOUNDERS = (.*);/s)[1]);
const w = new Civ.World({ seed, nations: N, brains: Array.from({ length: 14 * N }, (_, i) => Brain.fromJSON(f[i % f.length])) });
const t0 = Date.now(); for (let t = 0; t < years * Civ.YEAR; t++) { w.step(); if (!w.people.length) break; }
console.log(`seed ${seed}: ${years} years in ${((Date.now() - t0) / 1000).toFixed(0)}s, population ${w.people.length}, era ${Civ.ERAS[w.era].name}`);
for (const n of w.nations.filter(Boolean)) console.log(`  ${n.name.padEnd(10)} ${n.alive ? 'alive' : 'GONE '} ${n.gov.padEnd(12)} ${w.rulerLabel(n).padEnd(22)} pop ${String(n.pop).padStart(3)} opinion ${n.opinion.toFixed(2)} unrest ${n.unrest.toFixed(2)} tax ${n.tax.toFixed(2)} repression ${n.repression.toFixed(2)} reigns ${n.history.length} soldiers ${w.soldiersOf(n)}${n.parent ? ' (split from #' + n.parent + ')' : ''}`);
const ev = w.events.filter(e => /overthrown|seizes|terrorises|Civil war|voted out|re-elected|wins the election|takes power|takes the throne|declares war|annexes|Peace between|seizes \d+ settle|takes the capital/.test(e.text)); const kinds = {};
for (const e of ev) { const k = /declares war/.test(e.text) ? 'wars' : /annexes/.test(e.text) ? 'annexed' : /Peace between/.test(e.text) ? 'peace' : /overthrown/.test(e.text) ? 'overthrow' : /seizes/.test(e.text) ? 'dictatorship' : /terrorises/.test(e.text) ? 'terror' : /Civil war/.test(e.text) ? 'civil war' : /voted out/.test(e.text) ? 'voted out' : /re-elected/.test(e.text) ? 're-elected' : 'succession'; kinds[k] = (kinds[k] || 0) + 1; }
console.log('  events:', JSON.stringify(kinds), '| totals', JSON.stringify(w.totals), '| violence deaths', w.deaths.violence);
for (const e of ev.filter(e => /declares war|annexes|Civil war|seizes absolute/.test(e.text)).slice(0, 7)) console.log('    Y' + e.year, e.text);
