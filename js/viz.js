(function (G) {
  // Drawing helpers: neural-network activations, time-series charts, and the vowel chart used for the invented language.
  function fit(canvas) {
    const r = canvas.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== (r.width * d | 0) || canvas.height !== (r.height * d | 0)) { canvas.width = r.width * d; canvas.height = r.height * d; }
    const c = canvas.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return { c, w: r.width, h: r.height };
  }

  function drawNetwork(canvas, brain, names) {
    const INN = (names && names.in) || [], OUTN = (names && names.out) || [];
    const { c, w, h } = fit(canvas); c.clearRect(0, 0, w, h);
    if (!brain) return;
    const sizes = brain.sizes, acts = brain.acts, L = sizes.length, padX = 70, padR = 62, padY = 12;
    const pos = sizes.map((n, l) => Array.from({ length: n }, (_, i) => ({
      x: padX + (w - padX - padR) * l / (L - 1), y: padY + (h - padY * 2) * (i + 0.5) / n })));
    let o = 0; const g = brain.genome;
    for (let l = 1; l < L; l++) for (let j = 0; j < sizes[l]; j++) {
      for (let i = 0; i < sizes[l - 1]; i++) {
        const wv = g[o++], a = Math.min(1, Math.abs(wv) / 2);
        const src = acts[l - 1] ? acts[l - 1][i] || 0 : 0;
        if (a < 0.12) continue;
        c.strokeStyle = wv > 0 ? `rgba(90,160,255,${0.1 + a * 0.45 * (0.4 + Math.abs(src))})` : `rgba(255,110,110,${0.1 + a * 0.45 * (0.4 + Math.abs(src))})`;
        c.lineWidth = 0.4 + a * 1.4; c.beginPath(); c.moveTo(pos[l - 1][i].x, pos[l - 1][i].y); c.lineTo(pos[l][j].x, pos[l][j].y); c.stroke();
      }
      o++;
    }
    c.font = '9px ui-monospace,monospace'; c.textBaseline = 'middle';
    for (let l = 0; l < L; l++) for (let i = 0; i < sizes[l]; i++) {
      const p = pos[l][i], v = acts[l] ? acts[l][i] || 0 : 0, r = Math.min(7, 130 / sizes[l] / 2 + 2);
      c.beginPath(); c.arc(p.x, p.y, r, 0, 7);
      c.fillStyle = v >= 0 ? `rgba(93,255,160,${0.15 + v * 0.85})` : `rgba(255,107,107,${0.15 - v * 0.85})`; c.fill();
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1; c.stroke();
      if (l === 0 && i < INN.length) { c.fillStyle = '#8b97c4'; c.textAlign = 'right'; c.fillText(INN[i], p.x - r - 4, p.y); }
      if (l === sizes.length - 1) { c.fillStyle = '#cfd6ff'; c.textAlign = 'left'; c.fillText(OUTN[i], p.x + r + 4, p.y); }
    }
  }

  function drawChart(canvas, series, opts = {}) {
    const { c, w, h } = fit(canvas); c.clearRect(0, 0, w, h);
    const pl = 34, pb = 16, pt = 8, pr = 8, n = Math.max(...series.map(s => s.data.length), 0);
    let lo = Infinity, hi = -Infinity;
    for (const s of series) for (const v of s.data) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (opts.min !== undefined) lo = opts.min; if (opts.max !== undefined) hi = opts.max;
    if (!isFinite(lo)) { c.fillStyle = '#5b6694'; c.font = '11px system-ui'; c.fillText('Waiting for first generation…', pl + 8, h / 2); return; }
    if (hi - lo < 1e-6) hi = lo + 1;
    c.strokeStyle = 'rgba(255,255,255,.08)'; c.fillStyle = '#6b77a8'; c.font = '9px ui-monospace,monospace'; c.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const y = pt + (h - pt - pb) * i / 4, v = hi - (hi - lo) * i / 4;
      c.beginPath(); c.moveTo(pl, y); c.lineTo(w - pr, y); c.stroke(); c.fillText(Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1), pl - 4, y + 3);
    }
    c.textAlign = 'center'; c.fillText((opts.xlabel || 'generation') + ' →', (w + pl) / 2, h - 3);
    for (const s of series) {
      c.strokeStyle = s.color; c.lineWidth = 1.8; c.beginPath();
      s.data.forEach((v, i) => { const x = pl + (w - pl - pr) * (n > 1 ? i / (n - 1) : 0.5), y = pt + (h - pt - pb) * (1 - (v - lo) / (hi - lo)); i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.stroke();
    }
  }
  // Vowel chart (F2 on x reversed, F1 on y, like phonetics charts): the five vowels, each word's phonemes, and recent sounds.
  const VOWELS = [['i', 0.083, 0.8], ['e', 0.33, 0.65], ['a', 0.83, 0.3], ['o', 0.38, 0.075], ['u', 0.117, 0.05]];
  function drawVowelChart(canvas, dots) {
    const { c, w, h } = fit(canvas); c.clearRect(0, 0, w, h);
    const X = f2 => 16 + (w - 32) * (1 - f2), Y = f1 => 14 + (h - 28) * f1;
    c.strokeStyle = 'rgba(255,255,255,.08)'; c.strokeRect(16, 14, w - 32, h - 28);
    for (const d of dots) { c.fillStyle = `hsla(${25 + d.p * 235},85%,62%,${0.12 + d.age * 0.5})`; c.beginPath(); c.arc(X(d.f2), Y(d.f1), 2 + d.age * 2, 0, 7); c.fill(); }
    c.font = 'bold 14px ui-monospace,monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const v of VOWELS) { c.fillStyle = 'rgba(255,255,255,.6)'; c.fillText(v[0], X(v[2]), Y(v[1])); }
    c.font = '9px ui-monospace,monospace'; c.fillStyle = '#6b77a8'; c.textAlign = 'left'; c.fillText('← F2 (tongue front)', 18, h - 3); c.textAlign = 'right'; c.fillText('F1 (jaw) ↓', w - 18, 10);
  }
  G.Viz = { drawNetwork, drawChart, drawVowelChart, VOWELS };
})(window);
