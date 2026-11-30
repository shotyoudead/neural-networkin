// Neuroevolution: elitism + selection + crossover + gaussian mutation, with optional
// adaptive/decaying mutation, random immigrants, multi-episode evaluation and curriculum loops.
(function (G) {
  const { Brain, gauss } = G;
  const DEFAULTS = { pop: 24, hidden: [12, 8], recurrent: false, elite: 0.15, mutRate: 0.08, mutStr: 0.25,
    adaptive: false, decay: 1, tourn: 3, xover: 0.5, immigrants: 0, episodes: 1, quiet: false };

  class Evolution {
    constructor(cfg) { this.cfg = Object.assign({}, DEFAULTS, cfg); this.reset(); }
    newBrain() { // 'quiet' start: volume and breath biased low so NPCs don't begin as random noise-makers
      const c = this.cfg, b = new Brain(c.nIn || G.Sim.N_IN, c.hidden, c.nOut || G.Sim.N_OUT, c.recurrent);
      if (c.quiet && !c.nIn) { b.setOutputBias(3, -1.4); b.setOutputBias(6, -1); } return b;
    }
    reset() {
      const c = this.cfg; this.gen = 0; this.history = []; this.best = null; this.bestFit = -Infinity; this.str = c.mutStr; this.prevBest = -Infinity;
      this.pop = Array.from({ length: c.pop }, () => this.newBrain());
    }
    seed(brainJson) {
      const b = Brain.fromJSON(brainJson); if (b.nIn !== (this.cfg.nIn || G.Sim.N_IN) || b.nOut !== (this.cfg.nOut || G.Sim.N_OUT)) throw new Error('brain shape mismatch'); this.cfg.hidden = b.hidden; this.cfg.recurrent = b.recurrent;
      this.pop = Array.from({ length: this.cfg.pop }, (_, i) => { const c = b.clone(); if (i) this.mutate(c.genome, 0.2, 0.3); return c; });
    }
    mutate(g, rate, strength) { for (let i = 0; i < g.length; i++) if (Math.random() < rate) g[i] += gauss() * strength; }
    // fits aligned with this.pop; summary = averaged episode summary
    advance(fits, summary, tag) {
      const c = this.cfg, n = this.pop.length, idx = [...Array(n).keys()].sort((a, b) => fits[b] - fits[a]);
      const gb = fits[idx[0]], avg = fits.reduce((a, b) => a + b, 0) / n, worst = fits[idx[n - 1]];
      if (gb > this.bestFit) { this.bestFit = gb; this.best = this.pop[idx[0]].clone(); }
      const L = this.pop[0].genome.length, step = Math.max(1, (L / 60) | 0); let div = 0, cnt = 0;
      for (let k = 0; k < L; k += step) {
        let m = 0, v = 0; for (const b of this.pop) m += b.genome[k]; m /= n;
        for (const b of this.pop) v += (b.genome[k] - m) ** 2; div += Math.sqrt(v / n); cnt++;
      }
      div /= cnt;
      this.history.push(Object.assign({ gen: this.gen, best: gb, avg, worst, div, str: this.str, tag }, summary));
      // mutation schedule
      if (c.adaptive) { this.str *= gb > this.prevBest ? 0.97 : 1.03; this.str = Math.min(0.6, Math.max(0.04, this.str)); }
      else this.str = Math.max(0.02, this.str * c.decay);
      this.prevBest = Math.max(this.prevBest, gb * 0.98);
      const elites = Math.max(1, Math.round(n * c.elite)), next = [], imm = Math.round(n * c.immigrants);
      for (let i = 0; i < elites; i++) { const e = this.pop[idx[i]].clone(); e.reset(); next.push(e); }
      const pick = () => { let b = -1; for (let k = 0; k < c.tourn; k++) { const j = idx[(Math.random() * Math.max(2, n * 0.6)) | 0]; if (b < 0 || fits[j] > fits[b]) b = j; } return this.pop[b]; };
      while (next.length < n - imm) {
        const a = pick(), b = pick(), child = a.clone(); child.reset();
        if (Math.random() < 0.9) for (let i = 0; i < child.genome.length; i++) if (Math.random() < c.xover) child.genome[i] = b.genome[i];
        this.mutate(child.genome, c.mutRate, this.str); next.push(child);
      }
      while (next.length < n) next.push(this.newBrain());
      this.pop = next; this.gen++;
    }
  }

  // Which case runs in generation `gen`: single case, or a curriculum loop that cycles cases.
  function caseFor(plan, gen) {
    if (plan.mode === 'loop' && plan.cases.length) return plan.cases[Math.floor(gen / plan.every) % plan.cases.length];
    if (plan.mode === 'seq' && plan.cases.length) return plan.cases[Math.min(plan.cases.length - 1, Math.floor(gen / plan.every))];
    if (plan.mode === 'mix' && plan.cases.length) return plan.cases[(gen * 2654435761 >>> 0) % plan.cases.length];
    return plan.cases[0];
  }

  // Headless full-generation: evaluates the population on `episodes` seeded episodes and evolves.
  function runGeneration(evo, plan, opts) {
    const task = caseFor(plan, evo.gen), E = evo.cfg.episodes, n = evo.pop.length;
    const fits = new Array(n).fill(0), sum = {};
    for (let e = 0; e < E; e++) {
      const r = G.Sim.runEpisode(evo.pop, task, Object.assign({}, opts, { seed: evo.gen * 7919 + e * 104729 + 13 }));
      r.fits.forEach((f, i) => fits[i] += f / E);
      for (const k of ['food', 'hits', 'signalCorr', 'cohesion', 'comms', 'score', 'survival', 'info', 'vocab']) sum[k] = (sum[k] || 0) + r.summary[k] / E;
    }
    evo.advance(fits, sum, task);
    return sum;
  }
  G.Evolution = Evolution; G.Evo = { DEFAULTS, caseFor, runGeneration };
})(typeof window !== "undefined" ? window : globalThis);
