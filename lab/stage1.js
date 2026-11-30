// Stage 1: one-factor-at-a-time sweep of evolution/architecture hyperparameters.
const fs = require('fs'), runJobs = require('./pool'), { mean, sd } = require('./stats');
const GENS = 60, SEEDS = 4, TASKS = ['forage', 'coop', 'evade'];
const base = { pop: 24, hidden: [12, 8], recurrent: false, elite: 0.15, mutRate: 0.08, mutStr: 0.25, adaptive: false, decay: 1, tourn: 3, xover: 0.5, immigrants: 0, episodes: 1 };
const variants = { baseline: {} };
const add = (k, vals) => vals.forEach(v => variants[`${k}=${JSON.stringify(v)}`] = { [k]: v });
add('pop', [16, 40]); add('hidden', [[6], [16, 16], [24, 12], [8, 8, 8], [32]]); add('recurrent', [true]);
add('mutRate', [0.02, 0.04, 0.15]); add('mutStr', [0.1, 0.4]); add('elite', [0.05, 0.3]); add('adaptive', [true]);
add('decay', [0.97, 0.99]); add('tourn', [2, 5]); add('xover', [0.2, 0.8]); add('immigrants', [0.1]); add('episodes', [2, 3]);
const jobs = []; let id = 0;
for (const [name, o] of Object.entries(variants)) for (const t of TASKS) for (let s = 0; s < SEEDS; s++)
  jobs.push({ id: id++, group: `${name}|${t}`, seed: s, cfg: Object.assign({}, base, o), plan: { mode: 'single', cases: [t] }, gens: GENS });
console.log(jobs.length, 'runs');
const t0 = Date.now();
runJobs(jobs, (d, n) => { if (d % 40 === 0) console.log(`${d}/${n} ${((Date.now() - t0) / 60000).toFixed(1)}min`); }).then(res => {
  fs.writeFileSync(__dirname + '/stage1.json', JSON.stringify(res));
  const by = {}; res.forEach(r => (by[r.group] ||= []).push(r.final.score));
  const rows = Object.keys(variants).map(v => {
    const per = TASKS.map(t => mean(by[`${v}|${t}`])), b = TASKS.map(t => mean(by[`baseline|${t}`]));
    return { v, per, rel: mean(per.map((x, i) => x / b[i])) };
  }).sort((a, b) => b.rel - a.rel);
  console.log('variant'.padEnd(26), TASKS.map(t => t.padStart(8)).join(''), '  rel-vs-baseline');
  rows.forEach(r => console.log(r.v.padEnd(26), r.per.map(x => x.toFixed(2).padStart(8)).join(''), '  ' + r.rel.toFixed(3)));
});
