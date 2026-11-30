// Stage 2: baseline vs tuned across all cases + communication ablation + reward ablations.
const fs = require('fs'), runJobs = require('./pool');
const GENS = 60, SEEDS = 5, CASES = ['forage', 'coop', 'evade', 'flock', 'scout', 'survival'];
const base = { pop: 24, hidden: [12, 8], recurrent: false, elite: 0.15, mutRate: 0.08, mutStr: 0.25, adaptive: false, decay: 1, tourn: 3, xover: 0.5, immigrants: 0, episodes: 1 };
const tuned = Object.assign({}, base, { decay: 0.99, mutRate: 0.04, episodes: 2 });
const groups = {};
for (const c of CASES) {
  groups[`baseline|${c}`] = { cfg: base, c };
  groups[`tuned|${c}`] = { cfg: tuned, c };
  groups[`tuned-mute|${c}`] = { cfg: tuned, c, opts: { comms: false } };
}
for (const w of [0.004, 0.012]) groups[`tuned honest=${w}|scout`] = { cfg: tuned, c: 'scout', opts: { rewards: { honest: w } } };
for (const w of [0, 0.01]) groups[`tuned honest=${w}|coop`] = { cfg: tuned, c: 'coop', opts: { rewards: { honest: w } } };
for (const w of [0, 0.05]) groups[`tuned cohere=${w}|flock`] = { cfg: tuned, c: 'flock', opts: { rewards: { cohere: w } } };
for (const w of [0.01, 0.03]) groups[`tuned cohere=${w}|coop`] = { cfg: tuned, c: 'coop', opts: { rewards: { cohere: w } } };
const jobs = []; let id = 0;
for (const [g, d] of Object.entries(groups)) for (let s = 0; s < SEEDS; s++)
  jobs.push({ id: id++, group: g, seed: s, cfg: d.cfg, plan: { mode: 'single', cases: [d.c] }, gens: GENS, opts: Object.assign({ comms: true, ticks: 1000 }, d.opts || {}) });
console.log(jobs.length, 'runs');
const t0 = Date.now();
runJobs(jobs, (d, n) => { if (d % 20 === 0) console.log(`${d}/${n} ${((Date.now() - t0) / 60000).toFixed(1)}min`); }).then(res => {
  fs.writeFileSync(__dirname + '/stage2.json', JSON.stringify(res)); console.log('done');
});
