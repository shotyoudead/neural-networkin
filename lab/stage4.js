// Stage 4: does the voice system (pitch/volume/vowel/breath + cochlea) let NPCs communicate usefully?
const fs = require('fs'), runJobs = require('./pool');
const tuned = { pop: 24, hidden: [12, 8], recurrent: false, elite: 0.15, mutRate: 0.04, mutStr: 0.25, adaptive: false, decay: 0.99, tourn: 3, xover: 0.5, immigrants: 0, episodes: 2 };
const G = {};
const add = (name, c, o) => G[`${name}|${c}`] = Object.assign({ c, cfg: tuned, gens: 60, seeds: 5, opts: {} }, o);
add('voice assist=3', 'lookout', { gens: 100, seeds: 6, opts: { comms: true } });
add('muted assist=3', 'lookout', { gens: 100, seeds: 6, opts: { comms: false } });
add('voice assist=0', 'lookout', { gens: 100, seeds: 6, opts: { comms: true, rewards: { assist: 0 } } });
add('voice assist=6', 'lookout', { gens: 100, seeds: 6, opts: { comms: true, rewards: { assist: 6 } } });
add('voice recurrent', 'lookout', { gens: 100, seeds: 6, cfg: Object.assign({}, tuned, { recurrent: true }), opts: { comms: true } });
add('voice wide[24,12]', 'lookout', { gens: 100, seeds: 6, cfg: Object.assign({}, tuned, { hidden: [24, 12] }), opts: { comms: true } });
for (const c of ['coop', 'scout', 'forage']) { add('voice', c, { opts: { comms: true } }); add('muted', c, { opts: { comms: false } }); }
const jobs = []; let id = 0;
for (const [g, d] of Object.entries(G)) for (let s = 0; s < d.seeds; s++)
  jobs.push({ id: id++, group: g, seed: s, cfg: d.cfg, plan: { mode: 'single', cases: [d.c] }, gens: d.gens, opts: Object.assign({ ticks: 1000 }, d.opts) });
console.log(jobs.length, 'runs'); const t0 = Date.now();
runJobs(jobs, (d, n) => { if (d % 10 === 0) console.log(`${d}/${n} ${((Date.now() - t0) / 60000).toFixed(1)}min`); }).then(res => { fs.writeFileSync(__dirname + '/stage4.json', JSON.stringify(res)); console.log('done'); });
