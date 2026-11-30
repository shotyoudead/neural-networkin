const { parentPort } = require('worker_threads');
const { train } = require('./lib');
parentPort.on('message', job => {
  const evo = train(job.cfg, job.plan, job.gens, job.opts || {});
  const h = evo.history, tail = h.slice(-8), m = k => tail.reduce((a, b) => a + b[k], 0) / tail.length;
  parentPort.postMessage({ id: job.id, group: job.group, seed: job.seed,
    final: { score: m('score'), food: m('food'), corr: m('signalCorr'), cohesion: m('cohesion'), survival: m('survival'), hits: m('hits'), div: m('div'), info: m('info'), vocab: m('vocab') },
    curve: h.map(x => +x.score.toFixed(3)), tags: h.map(x => x.tag),
    best: job.keepBest ? evo.best.toJSON() : undefined });
});
