(function (G) {
  const { Sim } = G;
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  function fit(canvas) {
    const r = canvas.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== (r.width * d | 0) || canvas.height !== (r.height * d | 0)) { canvas.width = r.width * d; canvas.height = r.height * d; }
    const c = canvas.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return { c, w: r.width, h: r.height };
  }

  const pitchHue = p => 25 + p * 235;           // low pitch = warm, high pitch = cool
  const vowelLetter = v => v.b > 0.6 ? 'sh' : Sim.VOWELS[Sim.vowelOf(v.f1, v.f2)][0];

  function drawArena(canvas, world, sel, showRays) {
    const c = canvas.getContext('2d'), sx = canvas.width / world.W, sy = canvas.height / world.H;
    c.setTransform(sx, 0, 0, sy, 0, 0);
    c.fillStyle = '#0b1020'; c.fillRect(0, 0, world.W, world.H);
    c.strokeStyle = 'rgba(120,150,255,.06)'; c.lineWidth = 1;
    for (let x = 0; x < world.W; x += 50) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, world.H); c.stroke(); }
    for (let y = 0; y < world.H; y += 50) { c.beginPath(); c.moveTo(0, y); c.lineTo(world.W, y); c.stroke(); }
    for (const f of world.foods) {
      c.beginPath(); c.arc(f.x, f.y, f.heavy ? 11 : 6, 0, 7);
      c.fillStyle = f.heavy ? '#ffb347' : '#5dffa0'; c.shadowColor = c.fillStyle; c.shadowBlur = 12; c.fill(); c.shadowBlur = 0;
      if (f.heavy) { c.strokeStyle = 'rgba(255,179,71,.35)'; c.beginPath(); c.arc(f.x, f.y, 26, 0, 7); c.stroke(); }
    }
    for (const h of world.hazards) {
      if (h.chase) { // predator: spiky body + eyes facing travel direction
        const ang = Math.atan2(h.vy, h.vx); c.save(); c.translate(h.x, h.y); c.rotate(ang);
        c.beginPath(); for (let k = 0; k < 14; k++) { const a = k / 14 * 6.2832, r = k % 2 ? h.r * 0.75 : h.r * 1.15; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath();
        c.fillStyle = 'rgba(190,30,60,.8)'; c.shadowColor = '#ff2a55'; c.shadowBlur = 18; c.fill(); c.shadowBlur = 0;
        c.fillStyle = '#fff'; c.beginPath(); c.arc(7, -4, 2.4, 0, 7); c.arc(7, 4, 2.4, 0, 7); c.fill(); c.restore(); continue;
      }
      c.beginPath(); c.arc(h.x, h.y, h.r, 0, 7); c.fillStyle = 'rgba(255,70,90,.55)'; c.shadowColor = '#ff465a'; c.shadowBlur = 16; c.fill(); c.shadowBlur = 0;
    }
    const mute = !world.opts.comms;
    for (const a of world.agents) {  // sound rings first (under bodies)
      const v = a.voice; if (!a.alive || v.v < 0.25) continue;
      c.strokeStyle = `hsla(${pitchHue(v.p)},85%,65%,${mute ? 0.12 : 0.4})`; c.lineWidth = 1.5 + v.v * 2;
      c.beginPath(); c.arc(a.x, a.y, 12 + v.v * 26, 0, 7); c.stroke();
      c.beginPath(); c.arc(a.x, a.y, 20 + v.v * 44, 0, 7); c.globalAlpha = 0.35; c.stroke(); c.globalAlpha = 1;
    }
    for (const a of world.agents) {
      if (!a.alive) { c.fillStyle = 'rgba(120,120,140,.35)'; c.beginPath(); c.arc(a.x, a.y, 4, 0, 7); c.fill(); continue; }
      const col = a.blind ? 'hsl(220,18%,52%)' : 'hsl(200,80%,62%)';
      c.save(); c.translate(a.x, a.y); c.rotate(a.a);
      c.fillStyle = col; c.shadowColor = col; c.shadowBlur = a === sel ? 18 : 6;
      c.beginPath(); c.moveTo(10, 0); c.lineTo(-7, 6); c.lineTo(-4, 0); c.lineTo(-7, -6); c.closePath(); c.fill(); c.shadowBlur = 0;
      c.restore();
      c.fillStyle = 'rgba(255,255,255,.15)'; c.fillRect(a.x - 8, a.y - 14, 16, 2);
      c.fillStyle = a.energy > .3 ? '#5dffa0' : '#ff6b6b'; c.fillRect(a.x - 8, a.y - 14, 16 * a.energy, 2);
    }
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    for (const a of world.agents) {  // speech bubbles: the vowel/consonant being sounded, coloured by pitch
      const v = a.voice; if (!a.alive || v.v < 0.3) continue;
      c.font = `bold ${10 + v.v * 12}px ui-monospace,monospace`;
      c.fillStyle = `hsl(${pitchHue(v.p)},90%,70%)`; c.globalAlpha = mute ? 0.35 : 1; c.shadowColor = c.fillStyle; c.shadowBlur = 8;
      c.fillText(vowelLetter(v), a.x, a.y - 20 - v.v * 6); c.shadowBlur = 0; c.globalAlpha = 1;
    }
    if (sel && sel.alive) {
      c.strokeStyle = '#fff'; c.lineWidth = 1.2; c.beginPath(); c.arc(sel.x, sel.y, 16, 0, 7); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.07)'; c.beginPath(); c.arc(sel.x, sel.y, world.vision, 0, 7); c.stroke();
      if (showRays) for (let r = 0; r < 5; r++) {
        const ang = sel.a + Sim.RAYS[r], L = world.vision * (1 - sel.inputs[r] * 0.6);
        c.strokeStyle = sel.inputs[5 + r] > 0 ? 'rgba(93,255,160,.8)' : sel.inputs[r] > 0.2 ? 'rgba(255,100,100,.6)' : 'rgba(255,255,255,.18)';
        c.beginPath(); c.moveTo(sel.x, sel.y); c.lineTo(sel.x + Math.cos(ang) * L, sel.y + Math.sin(ang) * L); c.stroke();
      }
      // arrow toward where the selected NPC hears sound coming from (lateral = sin, front = cos of relative bearing)
      const pl = sel.inputs[20], pf = sel.inputs[21];
      if (Math.hypot(pl, pf) > 0.05) {
        const bearing = sel.a + Math.atan2(pl, pf);
        c.strokeStyle = 'rgba(185,140,255,.9)'; c.lineWidth = 2.5; c.beginPath();
        c.moveTo(sel.x, sel.y); c.lineTo(sel.x + Math.cos(bearing) * 38, sel.y + Math.sin(bearing) * 38); c.stroke();
      }
    }
  }

  // Vowel space: F2 on x (reversed, like phonetics charts), F1 on y. Dots = recent voiced sounds from every NPC.
  function drawVowelSpace(canvas, points) {
    const { c, w, h } = fit(canvas); c.clearRect(0, 0, w, h);
    const X = f2 => 14 + (w - 28) * (1 - f2), Y = f1 => 12 + (h - 24) * f1;
    c.strokeStyle = 'rgba(255,255,255,.07)'; c.strokeRect(14, 12, w - 28, h - 24);
    for (const p of points) {
      c.fillStyle = `hsla(${pitchHue(p.p)},85%,62%,${0.1 + p.age * 0.45})`; c.beginPath(); c.arc(X(p.f2), Y(p.f1), 1.5 + p.v * 3, 0, 7); c.fill();
    }
    c.font = 'bold 13px ui-monospace,monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const v of Sim.VOWELS) { c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText(v[0], X(v[2]), Y(v[1])); }
    c.font = '9px ui-monospace,monospace'; c.fillStyle = '#6b77a8'; c.textAlign = 'left'; c.fillText('← F2 (tongue front)', 16, h - 3); c.textAlign = 'right'; c.fillText('F1 (jaw) ↓', w - 16, 9);
  }

  // Spectrogram-style strip for one NPC: pitch track (hue = vowel), F1/F2 tracks and volume envelope.
  function drawVoiceTrace(canvas, hist) {
    const { c, w, h } = fit(canvas); c.clearRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,.07)'; c.strokeRect(0.5, 0.5, w - 1, h - 1);
    if (!hist.length) return;
    const n = hist.length, dx = w / 240, y = (v, a, b) => a + (b - a) * (1 - v);
    for (let i = 0; i < n; i++) { // volume envelope coloured by vowel
      const v = hist[i], x = (240 - n + i) * dx, vi = Sim.vowelOf(v.f1, v.f2);
      c.fillStyle = v.b > 0.6 ? `rgba(220,220,220,${0.15 + v.v * 0.5})` : `hsla(${vi * 70},75%,60%,${0.15 + v.v * 0.6})`;
      c.fillRect(x, h - 4 - v.v * (h * 0.38), dx + 0.5, v.v * (h * 0.38) + 2);
    }
    const track = (key, col, y0, y1) => { c.strokeStyle = col; c.lineWidth = 1.4; c.beginPath();
      hist.forEach((v, i) => { const x = (240 - n + i) * dx, yy = y(v[key], y0, y1); i ? c.lineTo(x, yy) : c.moveTo(x, yy); }); c.stroke(); };
    track('p', 'rgba(255,200,120,.95)', 6, h * 0.5); track('f1', 'rgba(110,160,255,.9)', 6, h * 0.5); track('f2', 'rgba(93,255,160,.9)', 6, h * 0.5);
  }

  function drawNetwork(canvas, brain, names) {
    const INN = (names && names.in) || Sim.INPUT_NAMES, OUTN = (names && names.out) || Sim.OUTPUT_NAMES;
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
  G.Viz = { drawArena, drawNetwork, drawChart, drawVowelSpace, drawVoiceTrace };
})(typeof window !== "undefined" ? window : globalThis);
