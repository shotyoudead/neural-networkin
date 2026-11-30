// Stage 3: can we make communication pay? hearing mode x honest-signal reward.
const fs = require('fs'), runJobs = require('./pool');
const GENS = 60, SEEDS = 6;
const tuned = { pop: 24, hidden: [12, 8], recurrent: false, elite: 0.15, mutRate: 0.04, mutStr: 0.25, adaptive: false, decay: 0.99, tourn: 3, xover: 0.5, immigrants: 0, episodes: 2 };
const groups = {};
for (const c of ['scout', 'coop']) for (const hear of ['nearest', 'loudest']) for (const w of [0.012, 0.03])
  groups[`hear=${hear} honest=${w}|${c}`] = { c, opts: { comms: true, hear, rewards: { honest: w } } };
for (const c of ['scout', 'coop']) groups[`hear=loudest honest=0|${c}`] = { c, opts: { comms: true, hear: 'loudest', rewards: { honest: 0 } } };
const jobs = []; let id = 0;
for (const [g, d] of Object.entries(groups)) for (let s = 0; s < SEEDS; s++)
  jobs.push({ id: id++, group: g, seed: s, cfg: tuned, plan: { mode: 'single', cases: [d.c] }, gens: GENS, opts: Object.assign({ ticks: 1000 }, d.opts) });
console.log(jobs.length, 'runs'); const t0 = Date.now();
runJobs(jobs, (d, n) => { if (d % 12 === 0) console.log(`${d}/${n} ${((Date.now() - t0) / 60000).toFixed(1)}min`); }).then(res => { fs.writeFileSync(__dirname + '/stage3.json', JSON.stringify(res)); console.log('done'); });
