// Neuroevolution: elitism + tournament selection + uniform crossover + gaussian mutation.
(function (G) {
  const { Brain, gauss } = G;
  class Evolution {
    constructor(cfg) { this.cfg = cfg; this.reset(); }
    reset() {
      const c = this.cfg; this.gen = 0; this.history = []; this.best = null; this.bestFit = -Infinity;
      this.pop = Array.from({ length: c.pop }, () => new Brain(17, c.hidden, 4, c.recurrent));
    }
    seed(brainJson) {
      const b = Brain.fromJSON(brainJson); this.cfg.hidden = b.hidden; this.cfg.recurrent = b.recurrent;
      this.pop = Array.from({ length: this.cfg.pop }, (_, i) => { const c = b.clone(); if (i) this.mutate(c.genome, 0.2, 0.3); return c; });
    }
    mutate(g, rate, strength) {
      for (let i = 0; i < g.length; i++) if (Math.random() < rate) g[i] += gauss() * strength;
    }
    // fits: array of fitness aligned with this.pop; summary: world stats
    advance(fits, summary) {
      const c = this.cfg, n = this.pop.length, idx = [...Array(n).keys()].sort((a, b) => fits[b] - fits[a]);
      const gb = fits[idx[0]], avg = fits.reduce((a, b) => a + b, 0) / n, worst = fits[idx[n - 1]];
      if (gb > this.bestFit) { this.bestFit = gb; this.best = this.pop[idx[0]].clone(); }
      // diversity: mean per-weight std dev
      const L = this.pop[0].genome.length; let div = 0;
      for (let k = 0; k < L; k += Math.max(1, (L / 60) | 0)) {
        let m = 0, v = 0; for (const b of this.pop) m += b.genome[k]; m /= n;
        for (const b of this.pop) v += (b.genome[k] - m) ** 2; div += Math.sqrt(v / n);
      }
      div /= Math.ceil(L / Math.max(1, (L / 60) | 0));
      this.history.push({ gen: this.gen, best: gb, avg, worst, food: summary.food, hits: summary.hits, corr: summary.signalCorr, cohesion: summary.cohesion, comms: summary.comms, div });
      const elites = Math.max(1, Math.round(n * c.elite)), next = [];
      for (let i = 0; i < elites; i++) { const e = this.pop[idx[i]].clone(); e.reset(); next.push(e); }
      const pick = () => { let b = -1; for (let k = 0; k < 3; k++) { const j = idx[(Math.random() * Math.max(2, n * 0.6)) | 0]; if (b < 0 || fits[j] > fits[b]) b = j; } return this.pop[b]; };
      while (next.length < n) {
        const a = pick(), b = pick(), child = a.clone(); child.reset();
        for (let i = 0; i < child.genome.length; i++) if (Math.random() < 0.5) child.genome[i] = b.genome[i];
        this.mutate(child.genome, c.mutRate, c.mutStr); next.push(child);
      }
      this.pop = next; this.gen++;
    }
  }
  G.Evolution = Evolution;
})(window);
