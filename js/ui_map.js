// Full-screen map: camera (pan / zoom), switchable layers, borders, labels, buildings, people, war fronts, day and night.
(function (G) {
  const { Civ } = G, TPD = Civ.TPD, TILE = 12; let W = Civ.W, H = Civ.H;
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const C = { deep: hex('#143761'), water: hex('#2c75b0'), sand: hex('#dccb8e'), grassD: hex('#a3a45c'), grassL: hex('#58a040'), forest: hex('#2c6b34'), hill: hex('#8d8767'), mount: hex('#9ca2a8'), snow: hex('#eef3f6'), farm: hex('#d2b84c'), white: hex('#f2f6fa'), dry: hex('#c9b27a'), road: hex('#9a7b52'), ink: [20, 24, 40] };
  const LAYERS = [['terrain', 'Terrain'], ['political', 'Political'], ['language', 'Language'], ['government', 'Government'], ['density', 'Population'], ['homes', 'Housing'], ['traffic', 'Traffic'], ['resources', 'Resources'], ['food', 'Food']];
  const GOVCOL = { monarchy: [230, 190, 70], republic: [90, 150, 240], dictatorship: [220, 70, 70] };
  const M = { cam: { x: W / 2, y: H / 2, s: 8 }, layer: 'terrain', S: null, smoke: [], lightR: 1, edges: [], edgeVer: -1, labels: [], sel: null, hover: null, drag: null, onClick: null, onHover: null, flash: 0 };
  // Terrain is baked once per world at R pixels per tile (smooth coasts, shading, texture); everything that changes (crops, roads, territory,
  // season, layers) is a small per-tile overlay that is smoothed, clipped to the land and composited on top.
  const mk = () => document.createElement('canvas');
  const base = mk(), mask = mk(), ov = mk(), ovHi = mk(), comp = mk(); ov.width = W; ov.height = H; const octx = ov.getContext('2d'); let ovImg = octx.createImageData(W, H);
  Civ._hooks.push(() => { W = Civ.W; H = Civ.H; ov.width = W; ov.height = H; ovImg = octx.createImageData(W, H); M.bakedFor = null; patch.ok = false; });
  M.R = 8; M.detail = { low: 4, normal: 8, high: 12 };
  const dark = document.createElement('canvas'), dctx = dark.getContext('2d');
  const glow = document.createElement('canvas'); glow.width = glow.height = 96; { const g = glow.getContext('2d'), gr = g.createRadialGradient(48, 48, 0, 48, 48, 48); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 96, 96); }
  const langHue = n => { const s = (n.lang && n.lang.name) || n.name; let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; };

  M.init = function (canvas, S) { M.canvas = canvas; M.ctx = canvas.getContext('2d'); M.S = S; M.resize(); window.addEventListener('resize', M.resize); bind(canvas); M.fit(); };
  M.resize = function () { const d = Math.min(2, window.devicePixelRatio || 1), c = M.canvas; c.width = Math.round(innerWidth * d); c.height = Math.round(innerHeight * d); c.style.width = innerWidth + 'px'; c.style.height = innerHeight + 'px'; M.dpr = d; dark.width = c.width; dark.height = c.height; };
  M.fit = function () { const ins = M.inset(); M.cam.s = Math.min((innerWidth - ins) / W, (innerHeight - 40) / H) * 0.96; M.cam.x = W / 2 - ins / 2 / M.cam.s; M.cam.y = H / 2; };
  M.toWorld = (sx, sy) => ({ x: (sx - innerWidth / 2) / M.cam.s + M.cam.x, y: (sy - innerHeight / 2) / M.cam.s + M.cam.y });
  M.toScreen = (x, y) => ({ x: (x - M.cam.x) * M.cam.s + innerWidth / 2, y: (y - M.cam.y) * M.cam.s + innerHeight / 2 });
  M.zoom = function (f, sx, sy) { M.moved = performance.now(); const before = M.toWorld(sx, sy), s = Math.max(1.6, Math.min(70, M.cam.s * f)); M.cam.s = s; const after = M.toWorld(sx, sy); M.cam.x += before.x - after.x; M.cam.y += before.y - after.y; };
  M.pan = function (dx, dy) { M.moved = performance.now(); M.cam.x += dx / M.cam.s; M.cam.y += dy / M.cam.s; M.cam.x = Math.max(-5, Math.min(W + 5, M.cam.x)); M.cam.y = Math.max(-5, Math.min(H + 5, M.cam.y)); };
  // pixels at the left covered by the rail and the open drawer: the world is centred in what is left
  M.inset = function () { const d = document.getElementById('drawer'), r = document.getElementById('rail'); return (r ? r.offsetWidth : 0) + (d && d.offsetParent !== null ? d.offsetWidth : 0); };
  M.focus = function (x, y, s) { M.moved = performance.now(); if (s) M.cam.s = Math.max(M.cam.s, s); M.cam.x = x - M.inset() / 2 / M.cam.s; M.cam.y = y; };

  function bind(c) {
    c.addEventListener('mousedown', e => { M.drag = { x: e.clientX, y: e.clientY, moved: false, btn: e.button }; });
    window.addEventListener('mousemove', e => { const d = M.drag; if (d) { const dx = e.clientX - d.x, dy = e.clientY - d.y; if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true; if (d.moved) { M.pan(-dx, -dy); d.x = e.clientX; d.y = e.clientY; c.style.cursor = 'grabbing'; } } else if (e.target === c) { M.hover = M.toWorld(e.clientX, e.clientY); M.mouse = { x: e.clientX, y: e.clientY }; if (M.onHover) M.onHover(M.hover); } else M.hover = null; });
    window.addEventListener('mouseup', e => { const d = M.drag; M.drag = null; c.style.cursor = ''; if (d && !d.moved && e.target === c && M.onClick) { const p = M.toWorld(e.clientX, e.clientY); M.onClick(p.x, p.y, e); } });
    c.addEventListener('wheel', e => { e.preventDefault(); M.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016)), e.clientX, e.clientY); }, { passive: false });
    c.addEventListener('contextmenu', e => e.preventDefault());
  }
  const keys = {}; M.keys = keys;
  window.addEventListener('keydown', e => { if (/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName)) return; keys[e.key.toLowerCase()] = true; });
  window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
  M.step = function (dt) { const v = 520 * dt; let dx = 0, dy = 0; if (keys.arrowleft || keys.a) dx -= v; if (keys.arrowright || keys.d) dx += v; if (keys.arrowup || keys.w) dy -= v; if (keys.arrowdown || keys.s) dy += v; if (dx || dy) M.pan(dx, dy);
    if (keys['+'] || keys['=']) M.zoom(1 + 1.6 * dt, innerWidth / 2, innerHeight / 2); if (keys['-'] || keys._) M.zoom(1 - 1.4 * dt, innerWidth / 2, innerHeight / 2); };

  // ---- the base image: terrain plus whichever layer is showing
  const MINI = { mine: '#d9824a', smithy: '#ff6a3a', granary: '#e6c86a', temple: '#f2e6ff', barracks: '#d04a4a', walls: '#9a9a9a', port: '#4aa3ff', library: '#7a5cff', tavern: '#c9863a', workshop: '#b0794a' };
  const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const PAL = ['#123a66', '#2f7fb5', '#e2d29b', '#dcc07c', '#6aa84a', '#b8b45c', '#2f7a3a', '#436f5a', '#a4b394', '#1f6b34', '#8f8b66', '#9ea3a8'].map(hexRgb);   // biome colours (see worldgen BIOMES)
  const TEX = [0.04, 0.05, 0.1, 0.09, 0.14, 0.14, 0.2, 0.18, 0.1, 0.22, 0.16, 0.14], SNOW = hexRgb('#f1f5f8'), SHALLOW = PAL[1], DEEPC = PAL[0];
  const sstep = t => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }, vn = Civ.WorldGenNoise || (G.WorldGen && G.WorldGen.vnoise);
  const LEG_E = [0.12, 0.3, 0.39, 0.5, 0.55, 0.68, 0.85], LEG_B = [0, 1, 2, 4, 6, 10, 11];
  // tile fields for the baker: real elevation and biome from the generator, or (older worlds) derived from the terrain classes
  function tileFields(w) {
    const N = W * H; if (w.elev && w.biome) return { E: w.elev, B: w.biome, sea: w.sea };
    let E = new Float32Array(N), B = new Uint8Array(N); for (let i = 0; i < N; i++) { E[i] = LEG_E[w.terrain[i]] + ((i * 2654435761 >>> 0) % 1000) / 1000 * 0.03; B[i] = LEG_B[w.terrain[i]]; }
    for (let k = 0; k < 2; k++) { const o = new Float32Array(N); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) { s += E[yy * W + xx]; n++; } } o[y * W + x] = s / n; } E = o; }
    return { E, B, sea: 0.34 };
  }
  // bake a rectangle of tiles (x0,y0,tw,th) at R pixels per tile into two canvases: colour and a land mask. Noise is sampled in world units so
  // every resolution shows the same coastline; above 8 px/tile extra fine octaves add grass, canopy and rock detail.
  function bakeRegion(f, seed, x0, y0, tw, th, R, outBase, outMask) {
    const E = f.E, Bm = f.B, sea = f.sea, sd = seed * 13, PW = tw * R, PH = th * R, N = W * H, fine = R > 9 ? Math.min(1, (R - 8) / 20) : 0, noise = vn || (() => 0.5);
    outBase.width = PW; outBase.height = PH; outMask.width = PW; outMask.height = PH;
    const bi = outBase.getContext('2d').createImageData(PW, PH), mi = outMask.getContext('2d').createImageData(PW, PH), bd = bi.data, md = mi.data;
    let mountAt = 9, maxE = 0; for (let i = 0; i < N; i++) { if (Bm[i] === 11 && E[i] < mountAt) mountAt = E[i]; if (E[i] > maxE) maxE = E[i]; }
    const land = new Uint8Array(N); for (let i = 0; i < N; i++) land[i] = E[i] > sea ? 1 : 0; const ci = [0, 0, 0, 0], wk = [0, 0, 0, 0];
    for (let py = 0; py < PH; py++) {
      const wy = y0 + (py + 0.5) / R, fy = wy - 0.5, iy = Math.floor(fy), v = fy - iy, yy0 = iy < 0 ? 0 : iy, yy1 = iy + 1 >= H ? H - 1 : iy + 1, Y8 = wy * 8;
      for (let px = 0; px < PW; px++) {
        const wx = x0 + (px + 0.5) / R, fx = wx - 0.5, ix = Math.floor(fx), u = fx - ix, xx0 = ix < 0 ? 0 : ix, xx1 = ix + 1 >= W ? W - 1 : ix + 1, X8 = wx * 8;
        ci[0] = yy0 * W + xx0; ci[1] = yy0 * W + xx1; ci[2] = yy1 * W + xx0; ci[3] = yy1 * W + xx1; wk[0] = (1 - u) * (1 - v); wk[1] = u * (1 - v); wk[2] = (1 - u) * v; wk[3] = u * v;
        const e00 = E[ci[0]], e10 = E[ci[1]], e01 = E[ci[2]], e11 = E[ci[3]], e = e00 * wk[0] + e10 * wk[1] + e01 * wk[2] + e11 * wk[3];
        const ep = e + (noise(X8 / 3.3, Y8 / 3.3, sd) - 0.5) * 0.05 + (noise(X8 / 10, Y8 / 10, sd + 1) - 0.5) * 0.05, o = (py * PW + px) * 4, a = sstep((ep - sea) / 0.012 + 0.5);
        let r, g, bl;
        if (a > 0) {
          let sr = 0, sg = 0, sb = 0, ws = 0, dom = 0, dw = -1;
          for (let k = 0; k < 4; k++) { const wgt = wk[k] * (land[ci[k]] ? 1 : 0.03), col = PAL[Bm[ci[k]]]; sr += col[0] * wgt; sg += col[1] * wgt; sb += col[2] * wgt; ws += wgt; if (wgt > dw) { dw = wgt; dom = Bm[ci[k]]; } }
          r = sr / ws; g = sg / ws; bl = sb / ws; const tex = TEX[dom];
          let sh = 1 + (noise(X8 / 2.1, Y8 / 2.1, sd + 2) - 0.5) * tex * 1.6 + (noise(X8 / 5.5, Y8 / 5.5, sd + 3) - 0.5) * tex;
          if (fine) sh += (noise(wx * 14, wy * 14, sd + 6) - 0.5) * tex * 1.5 * fine + (noise(wx * 32, wy * 32, sd + 7) - 0.5) * tex * 1.1 * fine;     // grass blades, grit
          if (dom === 6 || dom === 7 || dom === 9) { const tr = noise(X8 / 1.7, Y8 / 1.7, sd + 4); sh *= 0.82 + 0.3 * sstep((tr - 0.42) * 5); if (fine) sh *= 0.9 + 0.2 * sstep((noise(wx * 22, wy * 22, sd + 8) - 0.45) * 5) * fine + 0.1 * (1 - fine); }
          const dEx = (e10 - e00) * (1 - v) + (e11 - e01) * v, dEy = (e01 - e00) * (1 - u) + (e11 - e10) * u; sh *= Math.max(0.68, Math.min(1.28, 1 - (dEx * 0.7 + dEy * 0.9) * 2.4));
          let epS = ep;
          if (dom >= 10) {                                                                                            // rocky micro-relief: ridges and gullies instead of flat tile-sized patches
            const rel = (xx, yy) => noise(xx / 6, yy / 6, sd + 10) * 0.55 + noise(xx / 13, yy / 13, sd + 11) * 0.3 + noise(xx / 3, yy / 3, sd + 12) * 0.15, r0 = rel(X8, Y8), rx = rel(X8 + 1.3, Y8), ry = rel(X8, Y8 + 1.3);
            sh *= Math.max(0.5, Math.min(1.45, 1 - ((rx - r0) * 0.8 + (ry - r0) * 1.1) * (dom === 11 ? 8 : 4))) * (0.9 + (r0 - 0.5) * 0.35); epS = ep + (r0 - 0.5) * 0.14;
            if (fine) sh *= 1 + (noise(wx * 26, wy * 26, sd + 13) - 0.5) * 0.35 * fine;
          }
          r *= sh; g *= sh; bl *= sh;
          if (dom === 11) { const sn = sstep(((epS - mountAt) / Math.max(0.05, maxE - mountAt)) * 1.6 - 0.1); if (sn > 0) { r += (SNOW[0] * sh - r) * sn; g += (SNOW[1] * sh - g) * sn; bl += (SNOW[2] * sh - bl) * sn; } }
          const wet = 1 - sstep((ep - sea) / 0.03); if (wet > 0) { r = r * (1 - wet * 0.55) + PAL[2][0] * wet * 0.55; g = g * (1 - wet * 0.55) + PAL[2][1] * wet * 0.55; bl = bl * (1 - wet * 0.55) + PAL[2][2] * wet * 0.55; }
        }
        if (a < 1) {
          const dpt = sea - ep, d = sstep(dpt / 0.24), s2 = 1 + (noise(X8 / 4, Y8 / 4, sd + 5) - 0.5) * 0.06 + (fine ? (noise(wx * 18, wy * 18, sd + 9) - 0.5) * 0.04 * fine : 0), wr = (SHALLOW[0] + (DEEPC[0] - SHALLOW[0]) * d) * s2, wg = (SHALLOW[1] + (DEEPC[1] - SHALLOW[1]) * d) * s2, wb = (SHALLOW[2] + (DEEPC[2] - SHALLOW[2]) * d) * s2;
          const foam = dpt > 0 && dpt < 0.02 ? (1 - dpt / 0.02) * 0.22 : 0;
          if (a > 0) { r = r * a + (wr + foam * 80) * (1 - a); g = g * a + (wg + foam * 80) * (1 - a); bl = bl * a + (wb + foam * 80) * (1 - a); } else { r = wr + foam * 90; g = wg + foam * 90; bl = wb + foam * 90; }
        }
        bd[o] = r; bd[o + 1] = g; bd[o + 2] = bl; bd[o + 3] = 255; md[o] = 255; md[o + 1] = 255; md[o + 2] = 255; md[o + 3] = a * 255;
      }
    }
    outBase.getContext('2d').putImageData(bi, 0, 0); outMask.getContext('2d').putImageData(mi, 0, 0);
  }
  M.bake = function (w) { M.fields = tileFields(w); for (const c of [ovHi, comp]) { c.width = W * M.R; c.height = H * M.R; } bakeRegion(M.fields, w.seed || 1, 0, 0, W, H, M.R, base, mask); M.bakedFor = w; M.bakedR = M.R; M.dirty = true; M.patch = null; };
  // ---- zoom-in detail: when you look closely, the visible part is re-baked at up to 32 px per tile (only once the camera has settled)
  const patch = { base: mk(), mask: mk(), comp: mk(), ovHi: mk(), x0: 0, y0: 0, tw: 0, th: 0, R: 0, ok: false, dirty: false };
  function wantPatch(w, s, ox, oy) {
    if (s < 12) { patch.ok = false; return; }
    const x0 = Math.max(0, Math.floor(-ox / s) - 1), y0 = Math.max(0, Math.floor(-oy / s) - 1), x1 = Math.min(W, Math.ceil((innerWidth - ox) / s) + 1), y1 = Math.min(H, Math.ceil((innerHeight - oy) / s) + 1), tw = x1 - x0, th = y1 - y0; if (tw < 1 || th < 1) return;
    const R = Math.max(8, Math.min(32, Math.floor(Math.sqrt(1.15e6 / (tw * th))), Math.ceil(s * (M.dpr || 1) / 1.3)));
    const covers = patch.ok && x0 >= patch.x0 && y0 >= patch.y0 && x1 <= patch.x0 + patch.tw && y1 <= patch.y0 + patch.th && patch.R >= R * 0.7;
    const now = performance.now(), still = now - (M.moved || 0) > 220; if (covers || !still || now - (patch.t || 0) < 400) return;
    const mx = Math.min(2, Math.floor((tw + 2) / 6)), px0 = Math.max(0, x0 - mx), py0 = Math.max(0, y0 - mx), px1 = Math.min(W, x1 + mx), py1 = Math.min(H, y1 + mx), ptw = px1 - px0, pth = py1 - py0, R2 = Math.max(8, Math.min(32, Math.floor(Math.sqrt(1.4e6 / (ptw * pth))), R));
    bakeRegion(M.fields, w.seed || 1, px0, py0, ptw, pth, R2, patch.base, patch.mask); patch.comp.width = ptw * R2; patch.comp.height = pth * R2; patch.ovHi.width = ptw * R2; patch.ovHi.height = pth * R2;
    Object.assign(patch, { x0: px0, y0: py0, tw: ptw, th: pth, R: R2, ok: true, dirty: true, t: now });
  }
  function composePatch() {
    const c = patch.comp.getContext('2d'), h = patch.ovHi.getContext('2d'), PW = patch.comp.width, PH = patch.comp.height; c.globalCompositeOperation = 'source-over'; c.drawImage(patch.base, 0, 0);
    h.globalCompositeOperation = 'source-over'; h.clearRect(0, 0, PW, PH); h.imageSmoothingEnabled = true; h.imageSmoothingQuality = 'high'; h.drawImage(ov, patch.x0, patch.y0, patch.tw, patch.th, 0, 0, PW, PH); h.globalCompositeOperation = 'destination-in'; h.drawImage(patch.mask, 0, 0); h.globalCompositeOperation = 'source-over'; c.drawImage(patch.ovHi, 0, 0); patch.dirty = false;
  }
  // ---- the per-tile overlay (alpha-blended colour per tile)
  function paintOverlay(w) {
    const d = ovImg.data, T = Civ.T, wint = w.winter ? 0.38 : (w.season > 0.65 ? 0.12 : 0), dr = w.drought > 0 ? 0.35 : 0, N = W * H, L = M.layer, own = w.owner, nat = w.nations, terr = w.terrain;
    const dens = L === 'density' ? new Float32Array(N) : null; if (dens) for (const p of w.people) { const i = Math.round(p.y) * W + Math.round(p.x); if (i >= 0 && i < N) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = i + dy * W + dx; if (j >= 0 && j < N) dens[j] += 0.3; } }
    const polit = L === 'political' || L === 'language' || L === 'government', dim = L === 'density' || L === 'homes' || L === 'traffic' || L === 'resources' || L === 'food';
    for (let i = 0; i < N; i++) {
      let r = 0, g = 0, b = 0, a = 0; const t = terr[i], o = i * 4;
      const over = (cr, cg, cb, ca) => { if (ca <= 0) return; const na = ca + a * (1 - ca); r = (cr * ca + r * a * (1 - ca)) / na; g = (cg * ca + g * a * (1 - ca)) / na; b = (cb * ca + b * a * (1 - ca)) / na; a = na; };
      if (t >= T.SAND) {
        if (!dim) {
          const fm = w.foodMax[i]; if (t >= T.GRASS && t <= T.FOREST && !w.farm[i] && fm > 1) { const ratio = Math.min(1, w.food[i] / fm); if (ratio < 0.5) over(190, 165, 100, (0.5 - ratio) * 0.4); }     // grazed-out land dries
          if (w.farm[i]) over(214, 184, 80, 0.35 + 0.35 * Math.min(1, w.food[i] / Math.max(1, w.foodMax[i])));
          if (w.road[i]) over(154, 123, 82, 0.7); if (dr) over(201, 178, 122, dr); if (wint) over(242, 246, 250, wint);
        } else over(20, 24, 40, 0.62);
        if (w.dep && w.dep[i]) { const kd = Civ.DEPOSITS[w.dep[i]], known = w.depKnown(w.dep[i]), col = hexRgb(kd.col); if (L === 'resources') over(col[0], col[1], col[2], known ? 0.95 : 0.12); else if (known) over(col[0], col[1], col[2], 0.5); }
        if (polit) { const n = nat[own[i]]; if (n) { let col = n.rgb; if (L === 'language') col = Civ.hslToRgb(langHue(n), 0.7, 0.55); else if (L === 'government') col = GOVCOL[n.gov] || n.rgb; over(col[0], col[1], col[2], 0.4); } }
        else if (L === 'food') { const fm = w.foodMax[i]; if (fm > 0.8) { const r = Math.min(1, w.food[i] / fm); over(255 * (1 - r) * 1.1, 70 + 170 * r, 60 + 40 * r, 0.75 + (w.farm[i] ? 0.2 : 0)); } }
        else if (L === 'density') over(255, 170, 60, Math.min(1, dens[i]) * 0.9);
        else if (L === 'homes') { const bb = w.bGrid[i]; if (bb >= 0 && w.buildings[bb].type === 'house') over(255, 170, 60, 0.95); }
        else if (L === 'traffic') over(120, 220, 255, Math.min(1, w.traffic[i] / 40) * 0.9);
      }
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = a * 255;
    }
    octx.putImageData(ovImg, 0, 0);
  }
  // base + smoothed overlay clipped to the land -> comp (redone every few frames, or at once when something big changed)
  function compose(w) {
    if (M.bakedFor !== w || M.bakedR !== M.R) M.bake(w); paintOverlay(w); patch.dirty = patch.ok;
    const c = comp.getContext('2d'), h = ovHi.getContext('2d'), HW = comp.width, HH = comp.height; c.globalCompositeOperation = 'source-over'; c.drawImage(base, 0, 0);
    h.globalCompositeOperation = 'source-over'; h.clearRect(0, 0, HW, HH); h.imageSmoothingEnabled = true; h.imageSmoothingQuality = 'high'; h.drawImage(ov, 0, 0, HW, HH); h.globalCompositeOperation = 'destination-in'; h.drawImage(mask, 0, 0); h.globalCompositeOperation = 'source-over';
    c.drawImage(ovHi, 0, 0); M.dirty = false;
  }
  M.patchInfo = () => ({ ok: patch.ok, R: patch.R, tw: patch.tw, th: patch.th, x0: patch.x0, y0: patch.y0 });
  M.baseSize = () => ({ w: base.width, h: base.height });
  M.setDetail = function (name) { const r = M.detail[name] || 8; if (r !== M.R) { M.R = r; M.dirty = true; } };
  // border segments and label anchors are rebuilt only when territory changes
  function rebuild(w) {
    M.edgeVer = w.ownerVer; const own = w.owner, sums = {}, T = Civ.T, terr = w.terrain, per = {}; const D = 0.07;
    // directed boundary edges (owner on the right-hand side) between this nation's land and any other land, chained into polylines and smoothed
    const SIDES = [[0, -1, 0, 0, 1, 0], [1, 0, 1, 0, 1, 1], [0, 1, 1, 1, 0, 1], [-1, 0, 0, 1, 0, 0]];                     // dx, dy, then the edge's start and end vertex offsets
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = own[y * W + x]; if (!o) continue; const s = sums[o] || (sums[o] = { x: 0, y: 0, n: 0 }); s.x += x; s.y += y; s.n++;
      for (const [dx, dy, sx, sy, ex, ey] of SIDES) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (terr[j] < T.SAND || own[j] === o) continue;
        (per[o] || (per[o] = [])).push({ x1: x + sx, y1: y + sy, x2: x + ex, y2: y + ey, used: false }); } }
    const paths = [];
    for (const o of Object.keys(per)) { const es = per[o], outs = new Map(), ends = new Set(), key = (x, y) => y * 1000 + x;
      for (const e of es) { const k = key(e.x1, e.y1); if (!outs.has(k)) outs.set(k, []); outs.get(k).push(e); ends.add(key(e.x2, e.y2)); }
      const chain = start => { const pts = [start]; let cur = start; cur.used = true; for (;;) { const nx = (outs.get(key(cur.x2, cur.y2)) || []).find(q => !q.used); if (!nx) break; nx.used = true; pts.push(nx); cur = nx; } return pts; };
      const runs = []; for (const e of es) if (!e.used && !ends.has(key(e.x1, e.y1))) runs.push(chain(e)); for (const e of es) if (!e.used) runs.push(chain(e));
      for (const run of runs) {
        // vertices pushed toward the owner by the average normal of the edges that meet there, then Chaikin-smoothed twice
        const norm = e => { const dx = e.x2 - e.x1, dy = e.y2 - e.y1; return [-dy, dx]; }; let pts = []; const closed = run.length > 2 && run[0].x1 === run[run.length - 1].x2 && run[0].y1 === run[run.length - 1].y2;
        for (let k = 0; k <= run.length; k++) { const prev = run[k - 1] || (closed ? run[run.length - 1] : null), next = run[k] || (closed ? run[0] : null), v = next ? [next.x1, next.y1] : [prev.x2, prev.y2]; let nx = 0, ny = 0, c = 0; for (const e of [prev, next]) if (e) { const q = norm(e); nx += q[0]; ny += q[1]; c++; } pts.push([v[0] + D * nx / c, v[1] + D * ny / c]); }
        if (closed) pts.pop();
        for (let it = 0; it < 2; it++) { const out = []; const n = pts.length, lim = closed ? n : n - 1; if (!closed) out.push(pts[0]); for (let k = 0; k < lim; k++) { const p0 = pts[k], p1 = pts[(k + 1) % n]; out.push([0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1]], [0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1]]); } if (!closed) out.push(pts[n - 1]); pts = out; }
        paths.push({ o: +o, pts, closed }); } }
    M.paths = paths; M.edges = paths; M.sums = sums;
  }

    function drawBuilding(c, b, t, local) {
    const x = 6, y = 6; c.save(); c.translate(x, y);
    if (b.type === 'fire') { const f = 0.7 + 0.3 * Math.sin(t / 90 + b.id); c.fillStyle = `rgba(255,150,40,${0.25 * f})`; c.beginPath(); c.arc(0, 0, 9, 0, 7); c.fill(); c.fillStyle = '#ff9a2a'; c.beginPath(); c.arc(0, 0, 3 * f + 1, 0, 7); c.fill(); c.fillStyle = '#ffe08a'; c.beginPath(); c.arc(0, -1, 1.5, 0, 7); c.fill(); }
    else if (b.type === 'monument') { c.fillStyle = '#e8e2d0'; c.beginPath(); c.moveTo(0, -11); c.lineTo(5, 5); c.lineTo(-5, 5); c.closePath(); c.fill(); c.strokeStyle = '#8b8470'; c.stroke(); }
    else if (b.type === 'hospital') { c.fillStyle = '#f2f4f8'; c.fillRect(-7, -6, 14, 12); c.strokeStyle = '#9aa3b5'; c.strokeRect(-7, -6, 14, 12); c.fillStyle = '#e03a4a'; c.fillRect(-1.5, -4, 3, 8); c.fillRect(-4, -1.5, 8, 3); }
    else if (b.type === 'police') { c.fillStyle = '#2a4a8a'; c.fillRect(-7, -5, 14, 11); c.fillStyle = '#9ec0ff'; c.fillRect(-7, -7, 14, 3); c.fillStyle = '#ffd24a'; c.beginPath(); c.moveTo(0, -3); c.lineTo(3, -1); c.lineTo(2, 3); c.lineTo(-2, 3); c.lineTo(-3, -1); c.closePath(); c.fill(); }
    else if (b.type === 'market') { c.fillStyle = '#7a5a3a'; c.fillRect(-7, -1, 14, 6); for (let k = 0; k < 4; k++) { c.fillStyle = k % 2 ? '#ffffff' : '#e0503a'; c.fillRect(-7 + k * 3.5, -6, 3.5, 5); } c.fillStyle = '#ffd24a'; c.fillRect(-1, 1, 2, 2); }
    else if (b.type === 'school') { c.fillStyle = '#c9a56a'; c.fillRect(-6, -3, 12, 8); c.fillStyle = '#5b3a8a'; c.beginPath(); c.moveTo(-7, -3); c.lineTo(0, -9); c.lineTo(7, -3); c.closePath(); c.fill(); c.fillStyle = '#ffd24a'; c.fillRect(-0.7, -13, 1.4, 5); c.fillRect(0, -13, 4, 2.5); }
    else if (b.type === 'mine') { c.fillStyle = '#6b6258'; c.beginPath(); c.moveTo(-7, 5); c.lineTo(-5, -3); c.lineTo(5, -3); c.lineTo(7, 5); c.closePath(); c.fill(); c.fillStyle = '#1a1612'; c.fillRect(-2.5, 0, 5, 5); c.fillStyle = '#8b5a2b'; c.fillRect(-3, -3, 6, 1.5); }
    else if (b.type === 'smithy') { c.fillStyle = '#5a4a40'; c.fillRect(-6, -2, 12, 7); c.fillStyle = '#2d2622'; c.fillRect(-7, -4, 14, 3); c.fillStyle = '#ff7a2a'; c.fillRect(-2, 0, 4, 3); c.fillStyle = '#3a3a42'; c.fillRect(3, -9, 2.5, 6); if (Math.random() < 0.04) M.smoke.push({ x: b.wx + 0.35, y: b.wy - 0.8, a: 1 }); }
    else if (b.type === 'granary') { c.fillStyle = '#c9a85a'; c.fillRect(-5, -2, 10, 7); c.fillStyle = '#8a6a2a'; c.beginPath(); c.moveTo(-6, -2); c.lineTo(0, -8); c.lineTo(6, -2); c.closePath(); c.fill(); c.fillStyle = '#5a3f1a'; c.fillRect(-1.5, 1, 3, 4); }
    else if (b.type === 'temple') { c.fillStyle = '#efe6d2'; c.fillRect(-6, -3, 12, 8); c.fillStyle = '#d8c9a6'; c.beginPath(); c.moveTo(-7, -3); c.lineTo(0, -9); c.lineTo(7, -3); c.closePath(); c.fill(); c.fillStyle = '#b89b5a'; for (let k = 0; k < 4; k++) c.fillRect(-5 + k * 3.2, -3, 1.3, 8); }
    else if (b.type === 'barracks') { c.fillStyle = '#6a3a3a'; c.fillRect(-7, -3, 14, 8); c.fillStyle = '#a84444'; c.fillRect(-7, -5, 14, 2.5); c.fillStyle = '#ffd24a'; c.fillRect(-0.6, -11, 1.2, 7); c.fillStyle = '#d04a4a'; c.fillRect(0.6, -11, 4, 2.5); }
    else if (b.type === 'walls') { c.fillStyle = '#9a968c'; c.fillRect(-7, -2, 14, 7); c.fillStyle = '#7a766c'; for (let k = 0; k < 4; k++) c.fillRect(-7 + k * 4, -5, 2.4, 3.5); c.fillStyle = '#4a3a2a'; c.fillRect(-1.5, 1, 3, 4); }
    else if (b.type === 'port') { c.fillStyle = '#7a5a3a'; c.fillRect(-7, 2, 14, 3); c.fillStyle = '#c9a56a'; c.fillRect(-1, -8, 1.6, 10); c.fillStyle = '#f2f2f2'; c.beginPath(); c.moveTo(0.6, -8); c.lineTo(6, -2); c.lineTo(0.6, -2); c.closePath(); c.fill(); c.fillStyle = '#5a3a2a'; c.fillRect(-6, 0, 12, 2.5); }
    else if (b.type === 'library') { c.fillStyle = '#7a5cff'; c.fillRect(-6, -3, 12, 8); c.fillStyle = '#4a3a9a'; c.beginPath(); c.moveTo(-7, -3); c.lineTo(0, -9); c.lineTo(7, -3); c.closePath(); c.fill(); c.fillStyle = '#ffe9a8'; for (let k = 0; k < 3; k++) c.fillRect(-4 + k * 3.3, -1, 2, 5); }
    else if (b.type === 'tavern') { c.fillStyle = '#9a6a3a'; c.fillRect(-6, -3, 12, 8); c.fillStyle = '#6a3a1a'; c.beginPath(); c.moveTo(-7, -3); c.lineTo(0, -8); c.lineTo(7, -3); c.closePath(); c.fill(); c.fillStyle = '#ffd98a'; c.fillRect(-4, -1, 2.4, 2.4); c.fillStyle = '#e8c070'; c.beginPath(); c.arc(4, -4, 2, 0, 7); c.fill(); }
    else if (b.type === 'workshop') { c.fillStyle = '#b0794a'; c.fillRect(-6, -2, 12, 7); c.fillStyle = '#5a4030'; c.beginPath(); c.moveTo(-7, -2); c.lineTo(-4, -7); c.lineTo(7, -7); c.lineTo(7, -2); c.closePath(); c.fill(); c.fillStyle = '#e8d8b0'; c.fillRect(-4, 0, 3, 3); c.fillRect(1, 0, 3, 3); }
    else if (b.type === 'house') {
      const tr = b.tier;
      if (tr === 0) { c.fillStyle = '#7a5a3a'; c.beginPath(); c.moveTo(0, -6); c.lineTo(6, 5); c.lineTo(-6, 5); c.closePath(); c.fill(); c.fillStyle = '#3a2a1a'; c.fillRect(-1.5, 1, 3, 4); }
      else if (tr === 1) { c.fillStyle = '#a0764a'; c.fillRect(-5, -1, 10, 6); c.fillStyle = '#d2b36a'; c.beginPath(); c.moveTo(-7, -1); c.lineTo(0, -8); c.lineTo(7, -1); c.closePath(); c.fill(); }
      else if (tr === 2) { c.fillStyle = '#c9b48a'; c.fillRect(-5, -2, 10, 7); c.fillStyle = '#b5532f'; c.beginPath(); c.moveTo(-7, -2); c.lineTo(0, -8); c.lineTo(7, -2); c.closePath(); c.fill(); c.fillStyle = '#4a3a2a'; c.fillRect(-1, 1, 2.5, 4); }
      else if (tr === 3) { c.fillStyle = '#a8553f'; c.fillRect(-5.5, -3, 11, 8); c.fillStyle = '#6b3a2e'; c.beginPath(); c.moveTo(-7, -3); c.lineTo(0, -9); c.lineTo(7, -3); c.closePath(); c.fill(); c.fillStyle = '#ffd98a'; c.fillRect(-3, -1, 2, 2); c.fillRect(1, -1, 2, 2); }
      else if (tr === 4) { c.fillStyle = '#b9b3a6'; c.fillRect(-5, -7, 10, 12); c.fillStyle = '#7a3b30'; c.beginPath(); c.moveTo(-6.5, -7); c.lineTo(0, -12); c.lineTo(6.5, -7); c.closePath(); c.fill(); c.fillStyle = '#ffd98a'; c.fillRect(-3, -5, 2, 2); c.fillRect(1, -5, 2, 2); c.fillRect(-3, -1, 2, 2); c.fillRect(1, -1, 2, 2); }
      else if (tr === 5) { c.fillStyle = '#7d4a3a'; c.fillRect(-6, -4, 12, 9); c.fillStyle = '#4a4a52'; c.fillRect(2, -11, 3, 8); if (Math.random() < 0.05) M.smoke.push({ x: b.wx + 0.3, y: b.wy - 0.9, a: 1 }); c.fillStyle = '#ffd98a'; c.fillRect(-4, -2, 2, 2); c.fillRect(-1, -2, 2, 2); }
      else { c.fillStyle = '#5b7fa6'; c.fillRect(-4, -13, 8, 18); c.fillStyle = '#cfe6ff'; for (let k = 0; k < 4; k++) { c.fillRect(-3, -11 + k * 4, 2, 2); c.fillRect(1, -11 + k * 4, 2, 2); } }
    }
    c.restore();
  }


  M.render = function (t, dt, speed) {
    const w = M.S.world, c = M.ctx, d = M.dpr, cam = M.cam, s = cam.s, L = M.layer; if (!w) return;
    M.frameN = (M.frameN || 0) + 1; if (M.dirty || M.bakedFor !== w || M.layer !== M.lastLayer || M.frameN % 6 === 0) { compose(w); M.lastLayer = M.layer; } if (M.edgeVer !== w.ownerVer) rebuild(w);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#071027'; c.fillRect(0, 0, c.width, c.height);
    c.setTransform(d, 0, 0, d, 0, 0); const ox = innerWidth / 2 - cam.x * s, oy = innerHeight / 2 - cam.y * s;
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(comp, ox, oy, W * s, H * s);
    wantPatch(w, s, ox, oy); if (patch.ok) { if (patch.dirty) composePatch(); c.drawImage(patch.comp, patch.x0 * s + ox, patch.y0 * s + oy, patch.tw * s, patch.th * s); }
    const vis = (x, y, m = 2) => { const sx = x * s + ox, sy = y * s + oy; return sx > -m * s && sx < innerWidth + m * s && sy > -m * s && sy < innerHeight + m * s; };
    // farms: ploughed fields with furrows, green while the crop grows and gold when it is ripe
    if (s >= 5 && w.plots && w.plots.length && L !== 'density' && L !== 'homes' && L !== 'traffic' && L !== 'resources') for (const pl of w.plots) { const t = pl.t, x = t % W, y = (t / W) | 0; if (!vis(x, y, 1)) continue; const ratio = Math.min(1, w.food[t] / Math.max(1, w.foodMax[t])), X = x * s + ox, Y = y * s + oy, ins = s * 0.07;
      c.fillStyle = `rgb(${Math.round(78 + 150 * ratio)},${Math.round(128 + 52 * ratio)},${Math.round(52 + 12 * ratio)})`; c.fillRect(X + ins, Y + ins, s - 2 * ins, s - 2 * ins);
      if (s >= 9) { c.strokeStyle = 'rgba(70,45,15,.38)'; c.lineWidth = Math.max(1, s * 0.035); c.beginPath(); const n = Math.max(3, Math.round(s / 4.5)); for (let k = 1; k < n; k++) { const yy = Y + ins + (s - 2 * ins) * k / n; c.moveTo(X + ins, yy); c.lineTo(X + s - ins, yy); } c.stroke(); }
      c.strokeStyle = 'rgba(88,58,20,.75)'; c.lineWidth = Math.max(1, s * 0.05); c.strokeRect(X + ins, Y + ins, s - 2 * ins, s - 2 * ins); }
    // borders
    const polit = L === 'political' || L === 'language' || L === 'government' || s > 5;
    if (polit && M.paths && M.paths.length) { c.lineWidth = Math.max(1.2, s * 0.1); c.lineCap = 'round'; c.lineJoin = 'round'; for (const pa of M.paths) { const n = w.nations[pa.o]; c.strokeStyle = n ? (L === 'political' || s > 5 ? `rgba(${n.rgb[0]},${n.rgb[1]},${n.rgb[2]},.95)` : 'rgba(255,255,255,.4)') : 'rgba(255,255,255,.3)'; c.beginPath(); pa.pts.forEach((q, k) => { const X = q[0] * s + ox, Y = q[1] * s + oy; k ? c.lineTo(X, Y) : c.moveTo(X, Y); }); if (pa.closed) c.closePath(); c.stroke(); } }
    // buildings
    const k = s / TILE, tt = performance.now();
    for (const b of w.buildings) { if (!b.type || !vis(b.x, b.y)) continue; const px = b.x * s + ox + s / 2, py = b.y * s + oy + s / 2;
      if (s < 7) { const n = w.nations[b.nation]; c.fillStyle = b.type === 'fire' ? '#ff9a2a' : b.type === 'hospital' ? '#fff' : b.type === 'police' ? '#6b9bff' : b.type === 'market' ? '#ff8a4a' : b.type === 'school' ? '#b07aff' : MINI[b.type] ? MINI[b.type] : n ? `rgb(${n.rgb[0]},${n.rgb[1]},${n.rgb[2]})` : '#c9a56a'; const r = Math.max(1.2, s * (b.type === 'house' ? 0.28 : 0.4)); c.fillRect(px - r, py - r, r * 2, r * 2); }
      else { c.save(); c.translate(b.x * s + ox + s / 2 - 6 * k, b.y * s + oy + s / 2 - 6 * k); c.scale(k, k); drawBuilding(c, { x: 0, y: 0, wx: b.x, wy: b.y, type: b.type, tier: b.tier, id: b.id }, tt, true); c.restore(); } }
    for (const sm of M.smoke) { c.fillStyle = `rgba(200,200,205,${sm.a * 0.5})`; c.beginPath(); c.arc(sm.x * s + ox, sm.y * s + oy, (2.5 + (1 - sm.a) * 3) * k, 0, 7); c.fill(); sm.y -= 0.02; sm.a -= 0.012; } M.smoke = M.smoke.filter(q => q.a > 0);
    if (s > 9) { c.fillStyle = 'rgba(30,30,40,.75)'; for (const g of w.graves) { if (!vis(g.x, g.y)) continue; const gx = g.x * s + ox, gy = g.y * s + oy; c.fillRect(gx - 0.7 * k, gy - 3 * k, 1.4 * k, 5 * k); c.fillRect(gx - 2 * k, gy - 1.5 * k, 4 * k, 1.2 * k); } }
    // ships: hull, sail in the nation's colour, a wake while sailing
    if (w.ships && w.ships.length) for (const sh of w.ships) { if (!vis(sh.x, sh.y, 3)) continue; const nat = w.nations[sh.nation], px = sh.x * s + ox + s / 2, py = sh.y * s + oy + s / 2, k2 = Math.max(0.5, s / 9), moving = sh.state !== 'idle' && sh.path, dir = moving ? (sh.dir || 0) : 0;
      c.save(); c.translate(px, py); c.rotate(dir);
      if (moving) { c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = Math.max(1, k2 * 1.2); c.beginPath(); c.moveTo(-5 * k2, 0); c.lineTo(-16 * k2, -2 * k2); c.moveTo(-5 * k2, 0); c.lineTo(-16 * k2, 2 * k2); c.stroke(); }
      c.fillStyle = sh.canoe ? '#8a6a3a' : '#6b4a2a'; c.beginPath(); c.moveTo(-6 * k2, -2.2 * k2); c.lineTo(6 * k2, -1.4 * k2); c.lineTo(8 * k2, 0); c.lineTo(6 * k2, 1.4 * k2); c.lineTo(-6 * k2, 2.2 * k2); c.closePath(); c.fill(); c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 0.8; c.stroke();
      if (!sh.canoe) { c.fillStyle = '#f4f1e6'; c.beginPath(); c.moveTo(0, -1 * k2); c.lineTo(0, -9 * k2); c.lineTo(5 * k2, -2 * k2); c.closePath(); c.fill(); c.fillStyle = nat ? `rgb(${nat.rgb[0]},${nat.rgb[1]},${nat.rgb[2]})` : '#ccc'; c.fillRect(-0.5 * k2, -9 * k2, 3 * k2, 1.6 * k2); }
      c.restore(); if (sh.aboard && sh.aboard.length && s > 5) { c.fillStyle = '#fff'; c.font = `bold ${Math.max(9, s * 0.6)}px system-ui`; c.textAlign = 'center'; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 2; c.strokeText(sh.aboard.length, px, py - 10 * k2); c.fillText(sh.aboard.length, px, py - 10 * k2); } }
    // people
    const night = w.night; if (L !== 'density') for (const p of w.people) {
      if (p.aboard || !vis(p.x, p.y, 1)) continue; const x = p.x * s + ox + s / 2, y = p.y * s + oy + s / 2, child = p.ageT < 10 * Civ.YEAR, r = Math.max(0.9, s * (child ? 0.13 : 0.2)), nat = w.nations[p.nation];
      c.fillStyle = p.jail > 0 ? '#8b97c4' : p.job === 'police' ? '#2b55d6' : p.job === 'doctor' ? '#ffffff' : p.office ? '#ffd24a' : p.soldier && s > 5 ? '#ff7a5a' : child ? '#ffffff' : p.sick > 0.3 ? '#9be37a' : (L === 'political' && nat) ? `rgb(${nat.rgb[0]},${nat.rgb[1]},${nat.rgb[2]})` : p.female ? '#ff9ecb' : '#6ea0ff';
      c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); if (r < 2) continue; if (nat && s > 6) { c.strokeStyle = `rgba(${nat.rgb[0]},${nat.rgb[1]},${nat.rgb[2]},.9)`; c.lineWidth = Math.max(1, r * 0.35); c.stroke(); }
      if (p.office) { c.fillStyle = '#ffd24a'; c.font = `${Math.max(8, s * 0.7)}px system-ui`; c.textAlign = 'center'; c.fillText('♛', x, y - r - 2); }
      if (p.wanted > 0) { c.strokeStyle = '#ff3b3b'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, r + 2, 0, 7); c.stroke(); } if (p.preg > 0) { c.strokeStyle = '#ff9ecb'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, r + 1.6, 0, 7); c.stroke(); }
      if (s > 10 && speed <= 4 && p.act === Civ.A.rest && (night || p.fatigue > 0.6) && !child) { c.fillStyle = 'rgba(190,210,255,.9)'; c.font = `${s * 0.6}px ui-monospace,monospace`; c.fillText('z', x + r + 1, y - r); } }
    // conversations
    if (M.S.bubbles && s > 9 && speed <= 2) { c.font = `bold ${Math.min(13, s * 0.75)}px ui-monospace,monospace`; c.textAlign = 'center'; for (const tk of w.talks.slice(-14)) { if (w.tick - tk.t > 5) continue; const sp = w.byId.get(tk.a), li = w.byId.get(tk.b); if (!sp) continue; const sx = sp.x * s + ox + s / 2, sy = sp.y * s + oy + s / 2;
      if (li) { c.strokeStyle = tk.ok ? 'rgba(93,255,160,.5)' : 'rgba(255,107,107,.45)'; c.lineWidth = 1; c.beginPath(); c.moveTo(sx, sy); c.lineTo(li.x * s + ox + s / 2, li.y * s + oy + s / 2); c.stroke(); }
      const tw = c.measureText(tk.word).width + 8; c.fillStyle = 'rgba(14,20,46,.88)'; c.fillRect(sx - tw / 2, sy - 20, tw, 13); c.strokeStyle = tk.ok ? '#5dffa0' : '#ff9a6b'; c.strokeRect(sx - tw / 2, sy - 20, tw, 13); c.fillStyle = '#ffd37a'; c.fillText(tk.word, sx, sy - 10); } }
    // wars: dashed lines between the capitals of nations at war, and flashes where battles were fought
    for (const wr of w.wars) { if (!wr.active) continue; const A = w.nations[wr.a], D = w.nations[wr.d]; const a = M.toScreen(A.capital.x + 0.5, A.capital.y + 0.5), b = M.toScreen(D.capital.x + 0.5, D.capital.y + 0.5);
      c.strokeStyle = 'rgba(255,70,70,.85)'; c.lineWidth = 2; c.setLineDash([8, 6]); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.setLineDash([]); c.font = '18px system-ui'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText('⚔', (a.x + b.x) / 2, (a.y + b.y) / 2 + 6); }
    for (const m of w.marks || []) { const age = w.tick - m.t; if (age > 40) continue; const p = M.toScreen(m.x + 0.5, m.y + 0.5), r = (6 + age * 0.9) * Math.max(1, s / 8); c.strokeStyle = `rgba(255,${120 - age * 2},60,${1 - age / 40})`; c.lineWidth = 3; c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.stroke(); }
    // nation labels (and capitals)
    c.textAlign = 'center'; for (const n of w.liveNations()) { const sm = M.sums && M.sums[n.id]; if (!sm || sm.n < 6) continue; const cx = sm.x / sm.n, cy = sm.y / sm.n, p = M.toScreen(cx + 0.5, cy + 0.5); if (p.x < -100 || p.x > innerWidth + 100 || p.y < -50 || p.y > innerHeight + 50) continue;
      const fs = Math.max(10, Math.min(30, 5 + Math.sqrt(sm.n) * s * 0.18)); c.font = `bold ${fs}px system-ui`; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.65)'; c.fillStyle = '#fff'; c.strokeText(n.name, p.x, p.y); c.fillText(n.name, p.x, p.y);
      if (fs > 15) { c.font = `${Math.max(9, fs * 0.5)}px system-ui`; const sub = `${n.ruler ? w.rulerLabel(n) : ''}${L === 'language' ? ' · ' + n.lang.name : ''}`; c.lineWidth = 2.5; c.strokeText(sub, p.x, p.y + fs * 0.7); c.fillStyle = '#ffe9a8'; c.fillText(sub, p.x, p.y + fs * 0.7); }
      const cp = M.toScreen(n.capital.x + 0.5, n.capital.y + 0.5); if (s > 4) { c.fillStyle = '#ffd24a'; c.font = `${Math.max(10, s * 0.9)}px system-ui`; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 2; c.strokeText('★', cp.x, cp.y); c.fillText('★', cp.x, cp.y); } }
    // selection
    if (M.sel && M.sel.alive) { const p = M.toScreen(M.sel.x + 0.5, M.sel.y + 0.5), r = Math.max(7, s * 0.6); c.strokeStyle = '#fff'; c.lineWidth = 1.6; c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.arc(p.x, p.y, 7 * s, 0, 7); c.stroke(); }
    if (M.hover && M.hoverR) { const hp = M.toScreen(M.hover.x + 0.5, M.hover.y + 0.5); c.strokeStyle = 'rgba(255,230,140,.9)'; c.fillStyle = 'rgba(255,230,140,.12)'; c.lineWidth = 2; c.beginPath(); c.arc(hp.x, hp.y, M.hoverR * s, 0, 7); c.fill(); c.stroke(); }
    if (M.hover && s > 3) { const hx = Math.floor(M.hover.x), hy = Math.floor(M.hover.y); const p = M.toScreen(hx, hy); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1; c.strokeRect(p.x, p.y, s, s); }
    // day and night: a smoothed light level so fast-forward never strobes
    const hour = (((w.tick % TPD) + (speed < 1 ? M.S.acc : 0)) / TPD) * 24, target = w.lightAt(hour), dayRate = speed * 60 / TPD, tau = Math.min(4, Math.max(0.02, 0.08 * dayRate)), a = 1 - Math.exp(-dt / 1000 / tau); M.lightR += (target - M.lightR) * Math.min(1, a); M.hour = hour;
    const dk = M.S.night ? 1 - M.lightR : 0;
    if (dk > 0.02) { dctx.globalCompositeOperation = 'source-over'; dctx.setTransform(1, 0, 0, 1, 0, 0); dctx.clearRect(0, 0, dark.width, dark.height); dctx.fillStyle = `rgba(6,10,40,${0.62 * dk})`; dctx.fillRect(0, 0, dark.width, dark.height); dctx.globalCompositeOperation = 'destination-out'; dctx.globalAlpha = Math.min(1, dk * 1.4);
      for (const b of w.buildings) { if (!b.type || !vis(b.x, b.y, 4)) continue; const r = (b.type === 'fire' ? 2.5 + 0.4 * Math.sin(tt / 110 + b.id) : b.type === 'house' ? 1.2 + b.tier * 0.12 : 1.8) * s * d; dctx.drawImage(glow, (b.x * s + ox + s / 2) * d - r, (b.y * s + oy + s / 2) * d - r, r * 2, r * 2); }
      dctx.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(dark, 0, 0); c.setTransform(d, 0, 0, d, 0, 0); }
  };
  M.layers = LAYERS; M.langHue = langHue; M.GOVCOL = GOVCOL;
  G.UIMap = M;
})(window);
