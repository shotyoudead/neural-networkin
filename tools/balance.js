// Multi-seed health check of the Living World. Runs several worlds in parallel with the shipped founders and prints
// the vital signs, so balance changes can be judged on evidence.
// usage: node tools/balance.js [years=200] [seeds=8] [founders.json]
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const fs = require('fs'), path = require('path'), os = require('os');

function load() { ['kernels_wasm.js','kernels.js','worldgen.js','nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js','civ_events.js','civ_resources.js','civ_sea.js','civ_food.js'].forEach(f => require(path.join(__dirname, '..', 'js', f))); return globalThis; }
function founders(file) {
  const txt = file ? fs.readFileSync(file, 'utf8') : fs.readFileSync(path.join(__dirname, '..', 'js', 'founders.js'), 'utf8');
  const m = txt.match(/CIV_FOUNDERS = (.*);/s); return JSON.parse(m ? m[1] : txt);
}

if (!isMainThread) {
  const { Civ, Brain } = load(), { seed, years, file, opts } = workerData, f = founders(file);
  const w = new Civ.World(Object.assign({ seed, brains: Array.from({ length: 36 }, (_, i) => Brain.fromJSON(f[i % f.length])) }, opts || {}));
  const t0 = Date.now(), marks = [], every = Math.max(10, Math.round(years / 8)); let eraAt = {}, extinct = null;
  for (let t = 0; t < years * Civ.YEAR; t++) {
    w.step(); if (w.era > 0 && eraAt[w.era] === undefined) eraAt[w.era] = Math.round(w.year);
    if (!w.people.length) { extinct = Math.round(w.year); break; }
    if (t % (every * Civ.YEAR) === every * Civ.YEAR - 1) { const houses = w.buildings.filter(b => b.type === 'house');
      marks.push({ y: Math.round(w.year), pop: w.people.length, era: w.era, houses: houses.length, tier: houses.length ? houses.reduce((a, b) => a + b.tier, 0) / houses.length : 0, farms: w.farm.reduce((a, b) => a + b, 0), roads: w.roadCount, treasury: w.treasury, agree: w.languageAgreement(), infra: w.infra ? w.infra.overall : 0 }); }
  }
  const ms = Date.now() - t0, s = w.stats[w.stats.length - 1] || {}, deaths = Object.values(w.deaths).reduce((a, b) => a + b, 0), yrs = Math.min(years, w.year) || 1;
  parentPort.postMessage({ seed, extinct, marks, eraAt, ms, ticks: w.tick, pop: w.people.length, births: w.births, deaths: w.deaths, deathTotal: deaths, crimes: w.crimes, arrests: w.arrests, murders: w.murders, thefts: w.thefts, inventions: w.inventions.length,
    hospitals: w.count('hospital'), police: w.count('police'), markets: w.count('market'), schools: w.count('school'), monuments: w.count('monument'), roads: w.roadCount, agree: s.agree || 0, understood: s.understood || 0, vocab: s.vocab || 0,
    infra: w.infra ? w.infra.overall : 0, infraAge: w.infra ? w.infra.ageName : '-', gini: w.gini, treasury: w.treasury, quits: w.unpaidQuits, joy: s.joy || 0, taught: w.taught, workforce: w.workforce, perYear: { crimes: w.crimes / yrs, starve: w.deaths.starve / yrs } });
} else {
  const years = +process.argv[2] || 200, N = +process.argv[3] || 8, file = process.argv[4], { Civ } = load(); const seeds = Array.from({ length: N }, (_, i) => 100 + i * 7);
  const results = []; let next = 0, running = 0; const t0 = Date.now();
  const launch = () => { while (running < Math.min(os.cpus().length, N) && next < N) { const seed = seeds[next++]; running++;
    const w = new Worker(__filename, { workerData: { seed, years, file } }); w.on('message', r => { results.push(r); }); w.on('error', e => { console.error('worker error', e); }); w.on('exit', () => { running--; if (next < N) launch(); else if (!running) report(); }); } };
  const mean = (a, f) => a.reduce((s, x) => s + f(x), 0) / a.length, pct = x => (x * 100).toFixed(0) + '%';
  function report() {
    results.sort((a, b) => a.seed - b.seed); const ok = results.filter(r => !r.extinct);
    console.log(`\n${N} worlds x ${years} years  (${((Date.now() - t0) / 1000).toFixed(0)}s wall)\n`);
    console.log('seed  extinct pop  era-years(1..6)                     houses tier farms roads hosp pol mkt sch | crimes arrests murders starve% agree vocab  joy  infra(age)         ms/tick');
    for (const r of results) { const e = [1, 2, 3, 4, 5, 6].map(k => r.eraAt[k] || '-').join('/'), last = r.marks[r.marks.length - 1] || {}, ds = r.deathTotal || 1;
      console.log(`${String(r.seed).padEnd(5)} ${String(r.extinct || '-').padEnd(7)} ${String(r.pop).padStart(3)}  ${e.padEnd(34)} ${String(last.houses || 0).padStart(5)} ${(last.tier || 0).toFixed(1).padStart(4)} ${String(last.farms || 0).padStart(5)} ${String(r.roads).padStart(5)} ${String(r.hospitals).padStart(4)} ${String(r.police).padStart(3)} ${String(r.markets).padStart(3)} ${String(r.schools).padStart(3)} | ${String(r.crimes).padStart(6)} ${String(r.arrests).padStart(7)} ${String(r.murders).padStart(7)} ${pct(r.deaths.starve / ds).padStart(7)} ${pct(r.agree).padStart(5)} ${String(r.vocab).padStart(5)} ${r.joy.toFixed(2)}  ${(r.infra.toFixed(0) + ' ' + r.infraAge).padEnd(18)} ${(r.ms / Math.max(1, r.ticks)).toFixed(2)}`); }
    console.log('\nMEAN (surviving worlds): ' + (ok.length ? `pop ${mean(ok, r => r.pop).toFixed(0)} | crimes/yr ${mean(ok, r => r.perYear.crimes).toFixed(1)} | starvation deaths/yr ${mean(ok, r => r.perYear.starve).toFixed(1)} | era reached ${mean(ok, r => Math.max(...Object.keys(r.eraAt).map(Number), 0)).toFixed(1)} | agreement ${pct(mean(ok, r => r.agree))} | infra ${mean(ok, r => r.infra).toFixed(0)} | gini ${mean(ok, r => r.gini).toFixed(2)} | treasury ${mean(ok, r => r.treasury).toFixed(0)} | unpaid quits ${mean(ok, r => r.quits).toFixed(0)}` : 'none'));
    console.log(`survived: ${ok.length}/${N}`);
    console.log('\npopulation / houses / farms / era over time (mean of surviving worlds):');
    if (ok.length) { const n = ok[0].marks.length; for (let i = 0; i < n; i++) { const m = ok.map(r => r.marks[i]).filter(Boolean); if (m.length) console.log(`  y${String(m[0].y).padEnd(4)} pop ${mean(m, x => x.pop).toFixed(0).padStart(4)}  houses ${mean(m, x => x.houses).toFixed(0).padStart(3)} (tier ${mean(m, x => x.tier).toFixed(1)})  farms ${mean(m, x => x.farms).toFixed(0).padStart(4)}  roads ${mean(m, x => x.roads).toFixed(0).padStart(4)}  treasury ${mean(m, x => x.treasury).toFixed(0).padStart(6)}  agree ${pct(mean(m, x => x.agree))}  infra ${mean(m, x => x.infra).toFixed(0)}  era ${mean(m, x => x.era).toFixed(1)}`); } }
    console.log('\nworkforce (first surviving world):', JSON.stringify((ok[0] || {}).workforce));
  }
  launch();
}
