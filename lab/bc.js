// Supervised training (Adam + backprop) for the Brain MLP: used to clone a teacher policy into a neural network.
function trainBrain(brain, X, Y, M, epochs, lr, batch = 128) {
  const sz = brain.sizes, L = sz.length, g = brain.genome, n = g.length, m1 = new Float32Array(n), m2 = new Float32Array(n), grad = new Float32Array(n);
  const offs = []; let o = 0; for (let l = 1; l < L; l++) { offs.push(o); o += (sz[l - 1] + 1) * sz[l]; }
  const N = X.length, idx = Int32Array.from({ length: N }, (_, i) => i); let step = 0, lossAvg = 0;
  for (let ep = 0; ep < epochs; ep++) {
    for (let i = N - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0, t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
    lossAvg = 0;
    for (let b0 = 0; b0 < N; b0 += batch) {
      grad.fill(0); const bs = Math.min(batch, N - b0);
      for (let k = 0; k < bs; k++) {
        const s = idx[b0 + k], acts = [X[s]];
        for (let l = 1; l < L; l++) { const nin = sz[l - 1], nout = sz[l], x = acts[l - 1], y = new Float32Array(nout); let q = offs[l - 1];
          for (let j = 0; j < nout; j++) { let a = 0; for (let i = 0; i < nin; i++) a += g[q++] * x[i]; a += g[q++]; y[j] = Math.tanh(a); } acts.push(y); }
        let delta = new Float32Array(sz[L - 1]); const out = acts[L - 1];
        for (let j = 0; j < delta.length; j++) { const e = (out[j] - Y[s][j]) * M[s][j]; lossAvg += e * e / N; delta[j] = e * (1 - out[j] * out[j]); }
        for (let l = L - 1; l >= 1; l--) { const nin = sz[l - 1], nout = sz[l], x = acts[l - 1], prev = new Float32Array(nin); let q = offs[l - 1];
          for (let j = 0; j < nout; j++) { const d = delta[j]; for (let i = 0; i < nin; i++) { grad[q + i] += d * x[i]; prev[i] += d * g[q + i]; } grad[q + nin] += d; q += nin + 1; }
          if (l > 1) for (let i = 0; i < nin; i++) prev[i] *= (1 - x[i] * x[i]); delta = prev; }
      }
      let gn = 0; for (let i = 0; i < n; i++) gn += grad[i] * grad[i]; gn = Math.sqrt(gn) / bs; const clip = gn > 4 ? 4 / gn : 1; for (let i = 0; i < n; i++) grad[i] *= clip; // gradient clipping
      step++; const bc1 = 1 - Math.pow(0.9, step), bc2 = 1 - Math.pow(0.999, step);
      for (let i = 0; i < n; i++) { const gr = grad[i] / bs; m1[i] = 0.9 * m1[i] + 0.1 * gr; m2[i] = 0.999 * m2[i] + 0.001 * gr * gr; g[i] -= lr * (m1[i] / bc1) / (Math.sqrt(m2[i] / bc2) + 1e-8); }
    }
  }
  return lossAvg;
}
module.exports = { trainBrain };
