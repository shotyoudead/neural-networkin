// Minimal feed-forward / Elman-style recurrent network. Genome = flat Float32Array.
(function (G) {
  class Brain {
    constructor(nIn, hidden, nOut, recurrent, genome) {
      this.nIn = nIn; this.hidden = hidden.slice(); this.nOut = nOut; this.recurrent = !!recurrent;
      this.sizes = [nIn + (this.recurrent && hidden.length ? hidden[0] : 0), ...hidden, nOut];
      this.genome = genome || Brain.randomGenome(this.sizes);
      this.mem = new Float32Array(hidden.length ? hidden[0] : 0);
      this.acts = [];
    }
    static genomeLength(sizes) {
      let n = 0; for (let l = 1; l < sizes.length; l++) n += (sizes[l - 1] + 1) * sizes[l]; return n;
    }
    static randomGenome(sizes) {
      const g = new Float32Array(Brain.genomeLength(sizes));
      let o = 0;
      for (let l = 1; l < sizes.length; l++) {
        const nin = sizes[l - 1], s = Math.sqrt(2 / (nin + sizes[l]));
        for (let j = 0; j < sizes[l]; j++) {
          for (let i = 0; i < nin; i++) g[o++] = gauss() * s * 1.5;
          g[o++] = 0;
        }
      }
      return g;
    }
    reset() { this.mem.fill(0); }
    setOutputBias(j, val) { const nPrev = this.sizes[this.sizes.length - 2], off = this.genome.length - this.nOut * (nPrev + 1); this.genome[off + j * (nPrev + 1) + nPrev] = val; return this; }
    forward(input) {
      let x = new Float32Array(this.sizes[0]);
      x.set(input);
      if (this.recurrent && this.mem.length) x.set(this.mem, this.nIn);
      const acts = [x]; let o = 0; const g = this.genome;
      for (let l = 1; l < this.sizes.length; l++) {
        const nin = this.sizes[l - 1], nout = this.sizes[l], y = new Float32Array(nout);
        for (let j = 0; j < nout; j++) {
          let s = 0;
          for (let i = 0; i < nin; i++) s += g[o++] * x[i];
          s += g[o++];
          y[j] = Math.tanh(s);
        }
        acts.push(y); x = y;
      }
      if (this.recurrent && this.mem.length) this.mem.set(acts[1]);
      this.acts = acts;
      return x;
    }
    clone() { return new Brain(this.nIn, this.hidden, this.nOut, this.recurrent, new Float32Array(this.genome)); }
    toJSON() {
      return { nIn: this.nIn, hidden: this.hidden, nOut: this.nOut, recurrent: this.recurrent,
        weights: Array.from(this.genome, v => +v.toFixed(4)) };
    }
    static fromJSON(j) { return new Brain(j.nIn, j.hidden, j.nOut, j.recurrent, Float32Array.from(j.weights)); }
  }
  function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  G.Brain = Brain; G.gauss = gauss;
})(typeof window !== "undefined" ? window : globalThis);
