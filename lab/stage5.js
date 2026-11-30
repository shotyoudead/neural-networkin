// Stage 5: can we bootstrap communication? quiet start + teacher curriculum (taught -> free).
const fs = require('fs'), runJobs = require('./pool');
const tuned = { pop: 24, hidden: [12, 8], recurrent: false, elite: 0.15, mutRate: 0.04, mutStr: 0.25, adaptive: false, decay: 0.99, tourn: 3, xover: 0.5, immigrants: 0, episodes: 2, quiet: false };
const quiet = Object.assign({}, tuned, { quiet: true });
const G = {}, add = (name, plan, o) => G[name] = Object.assign({ cfg: tuned, plan, gens: 100, seeds: 6, opts: { comms: true } }, o);
const single = c => ({ mode: 'single', cases: [c] });
add('A voice quiet-start|lookout', single('lookout'), { cfg: quiet });
add('B quiet + teacher 40 gens -> free|lookout', { mode: 'seq', every: 40, cases: ['lookoutTaught', 'lookout'] }, { cfg: quiet });
add('C teacher whole run|lookout', single('lookoutTaught'), { cfg: quiet });
add('D teacher 40 gens -> free (loud start)|lookout', { mode: 'seq', every: 40, cases: ['lookoutTaught', 'lookout'] }, {});
add('E muted quiet|lookout', single('lookout'), { cfg: quiet, opts: { comms: false } });
add('F voice quiet-start|coop', single('coop'), { cfg: quiet, gens: 60, seeds: 5 });
add('G muted quiet|coop', single('coop'), { cfg: quiet, gens: 60, seeds: 5, opts: { comms: false } });
const jobs = []; let id = 0;
for (const [g, d] of Object.entries(G)) for (let s = 0; s < d.seeds; s++)
  jobs.push({ id: id++, group: g, seed: s, cfg: d.cfg, plan: d.plan, gens: d.gens, opts: Object.assign({ ticks: 1000 }, d.opts) });
console.log(jobs.length, 'runs'); const t0 = Date.now();
runJobs(jobs, (d, n) => { if (d % 10 === 0) console.log(`${d}/${n} ${((Date.now() - t0) / 60000).toFixed(1)}min`); }).then(res => { fs.writeFileSync(__dirname + '/stage5.json', JSON.stringify(res)); console.log('done'); });
