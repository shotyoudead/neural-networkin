// Full-screen map: camera (pan / zoom), switchable layers, borders, labels, buildings, people, war fronts, day and night.
(function (G) {
  const { Civ } = G, W = Civ.W, H = Civ.H, TPD = Civ.TPD, TILE = 12;
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const C = { deep: hex('#143761'), water: hex('#2c75b0'), sand: hex('#dccb8e'), grassD: hex('#a3a45c'), grassL: hex('#58a040'), forest: hex('#2c6b34'), hill: hex('#8d8767'), mount: hex('#9ca2a8'), snow: hex('#eef3f6'), farm: hex('#d2b84c'), white: hex('#f2f6fa'), dry: hex('#c9b27a'), road: hex('#9a7b52'), ink: [20, 24, 40] };
  const LAYERS = [['terrain', 'Terrain'], ['political', 'Political'], ['language', 'Language'], ['government', 'Government'], ['density', 'Population'], ['homes', 'Housing'], ['traffic', 'Traffic'], ['resources', 'Resources']];
  const GOVCOL = { monarchy: [230, 190, 70], republic: [90, 150, 240], dictatorship: [220, 70, 70] };
  const M = { cam: { x: W / 2, y: H / 2, s: 8 }, layer: 'terrain', S: null, smoke: [], lightR: 1, edges: [], edgeVer: -1, labels: [], sel: null, hover: null, drag: null, onClick: null, onHover: null, flash: 0 };
  const base = document.createElement('canvas'); base.width = W; base.height = H; const bctx = base.getContext('2d'), img = bctx.createImageData(W, H);
  const dark = document.createElement('canvas'), dctx = dark.getContext('2d');
  const glow = document.createElement('canvas'); glow.width = glow.height = 96; { const g = glow.getContext('2d'), gr = g.createRadialGradient(48, 48, 0, 48, 48, 48); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 96, 96); }
  const langHue = n => { const s = (n.lang && n.lang.name) || n.name; let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; };

  M.init = function (canvas, S) { M.canvas = canvas; M.ctx = canvas.getContext('2d'); M.S = S; M.resize(); window.addEventListener('resize', M.resize); bind(canvas); M.fit(); };
  M.resize = function () { const d = Math.min(2, window.devicePixelRatio || 1), c = M.canvas; c.width = Math.round(innerWidth * d); c.height = Math.round(innerHeight * d); c.style.width = innerWidth + 'px'; c.style.height = innerHeight + 'px'; M.dpr = d; dark.width = c.width; dark.height = c.height; };
  M.fit = function () { const ins = M.inset(); M.cam.s = Math.min((innerWidth - ins) / W, (innerHeight - 40) / H) * 0.96; M.cam.x = W / 2 - ins / 2 / M.cam.s; M.cam.y = H / 2; };
  M.toWorld = (sx, sy) => ({ x: (sx - innerWidth / 2) / M.cam.s + M.cam.x, y: (sy - innerHeight / 2) / M.cam.s + M.cam.y });
  M.toScreen = (x, y) => ({ x: (x - M.cam.x) * M.cam.s + innerWidth / 2, y: (y - M.cam.y) * M.cam.s + innerHeight / 2 });
  M.zoom = function (f, sx, sy) { const before = M.toWorld(sx, sy), s = Math.max(1.6, Math.min(70, M.cam.s * f)); M.cam.s = s; const after = M.toWorld(sx, sy); M.cam.x += before.x - after.x; M.cam.y += before.y - after.y; };
  M.pan = function (dx, dy) { M.cam.x += dx / M.cam.s; M.cam.y += dy / M.cam.s; M.cam.x = Math.max(-5, Math.min(W + 5, M.cam.x)); M.cam.y = Math.max(-5, Math.min(H + 5, M.cam.y)); };
  // pixels at the left covered by the rail and the open drawer: the world is centred in what is left
  M.inset = function () { const d = document.getElementById('drawer'), r = document.getElementById('rail'); return (r ? r.offsetWidth : 0) + (d && d.offsetParent !== null ? d.offsetWidth : 0); };
  M.focus = function (x, y, s) { if (s) M.cam.s = Math.max(M.cam.s, s); M.cam.x = x - M.inset() / 2 / M.cam.s; M.cam.y = y; };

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
  function paint(w) {
    const d = img.data, T = Civ.T, wint = w.winter ? 0.38 : (w.season > 0.65 ? 0.12 : 0), dr = w.drought > 0 ? 0.35 : 0, N = W * H, L = M.layer, own = w.owner;
    const dens = L === 'density' ? new Float32Array(N) : null; if (dens) for (const p of w.people) { const i = Math.round(p.y) * W + Math.round(p.x); if (i >= 0 && i < N) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = i + dy * W + dx; if (j >= 0 && j < N) dens[j] += 0.3; } }
    const nat = w.nations; const polit = L === 'political' || L === 'language' || L === 'government';
    for (let i = 0; i < N; i++) {
      const t = w.terrain[i]; let c;
      if (t === T.DEEP) c = C.deep; else if (t === T.WATER) c = C.water; else if (t === T.SAND) c = C.sand;
      else if (t === T.GRASS) c = w.farm[i] ? mix(C.dry, C.farm, Math.min(1, w.food[i] / w.foodMax[i])) : mix(C.grassD, C.grassL, Math.min(1, w.food[i] / Math.max(1, w.foodMax[i])));
      else if (t === T.FOREST) c = mix(C.grassD, C.forest, 0.35 + 0.65 * Math.min(1, w.wood[i] / Math.max(1, w.woodMax[i])));
      else if (t === T.HILL) c = mix(C.hill, C.grassD, 0.3); else c = mix(C.mount, C.snow, Math.min(1, ((i * 7919) % 100) / 220 + 0.15));
      if (t >= T.SAND) { if (wint) c = mix(c, C.white, wint); if (dr) c = mix(c, C.dry, dr); if (w.road[i]) c = mix(c, C.road, 0.75); }
      if (w.dep && w.dep[i]) { const kd = Civ.DEPOSITS[w.dep[i]], known = w.depKnown(w.dep[i]); if (L === 'resources') c = known ? hexRgb(kd.col) : mix(c, C.ink, 0.5); else if (known) c = mix(c, hexRgb(kd.col), 0.45); }
      else if (L === 'resources' && t >= T.SAND) c = mix(c, C.ink, 0.65);
      if (polit && t >= T.SAND) { const n = nat[own[i]]; if (n) { let col = n.rgb; if (L === 'language') col = Civ.hslToRgb(langHue(n), 0.7, 0.55); else if (L === 'government') col = GOVCOL[n.gov] || n.rgb; c = mix(mix(c, C.ink, 0.15), col, 0.55); } else c = mix(c, C.ink, 0.35); }
      else if (L === 'density') c = mix(mix(c, C.ink, 0.65), [255, 170, 60], Math.min(1, dens[i]));
      else if (L === 'homes') { const b = w.bGrid[i]; c = b >= 0 && w.buildings[b].type === 'house' ? [255, 170, 60] : mix(c, C.ink, 0.6); }
      else if (L === 'traffic') c = mix(mix(c, C.ink, 0.6), [120, 220, 255], Math.min(1, w.traffic[i] / 40));
      d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
    }
    bctx.putImageData(img, 0, 0);
  }
  // border segments and label anchors are rebuilt only when territory changes
  function rebuild(w) {
    M.edgeVer = w.ownerVer; const own = w.owner, e = []; const sums = {};
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = own[y * W + x]; if (!o) continue; const s = sums[o] || (sums[o] = { x: 0, y: 0, n: 0 }); s.x += x; s.y += y; s.n++;
      if (x + 1 < W && own[y * W + x + 1] !== o) e.push([x + 1, y, 0, o]); else if (x + 1 >= W) e.push([x + 1, y, 0, o]); if (y + 1 < H && own[(y + 1) * W + x] !== o) e.push([x, y + 1, 1, o]); }
    M.edges = e; M.sums = sums;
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
    paint(w); if (M.edgeVer !== w.ownerVer) rebuild(w);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#071027'; c.fillRect(0, 0, c.width, c.height);
    c.setTransform(d, 0, 0, d, 0, 0); const ox = innerWidth / 2 - cam.x * s, oy = innerHeight / 2 - cam.y * s;
    c.imageSmoothingEnabled = false; c.drawImage(base, ox, oy, W * s, H * s);
    const vis = (x, y, m = 2) => { const sx = x * s + ox, sy = y * s + oy; return sx > -m * s && sx < innerWidth + m * s && sy > -m * s && sy < innerHeight + m * s; };
    // borders
    const polit = L === 'political' || L === 'language' || L === 'government' || s > 5;
    if (polit && M.edges.length) { c.lineWidth = Math.max(1, s * 0.12); c.lineCap = 'round'; for (const [x, y, dir, o] of M.edges) { if (!vis(x, y)) continue; const n = w.nations[o]; c.strokeStyle = n ? (L === 'political' || s > 5 ? `rgba(${n.rgb[0]},${n.rgb[1]},${n.rgb[2]},.95)` : 'rgba(255,255,255,.4)') : 'rgba(255,255,255,.3)'; c.beginPath(); c.moveTo(x * s + ox, y * s + oy); c.lineTo((x + (dir === 1 ? 1 : 0)) * s + ox, (y + (dir === 0 ? 1 : 0)) * s + oy); c.stroke(); } }
    // buildings
    const k = s / TILE, tt = performance.now();
    for (const b of w.buildings) { if (!b.type || !vis(b.x, b.y)) continue; const px = b.x * s + ox + s / 2, py = b.y * s + oy + s / 2;
      if (s < 7) { const n = w.nations[b.nation]; c.fillStyle = b.type === 'fire' ? '#ff9a2a' : b.type === 'hospital' ? '#fff' : b.type === 'police' ? '#6b9bff' : b.type === 'market' ? '#ff8a4a' : b.type === 'school' ? '#b07aff' : MINI[b.type] ? MINI[b.type] : n ? `rgb(${n.rgb[0]},${n.rgb[1]},${n.rgb[2]})` : '#c9a56a'; const r = Math.max(1.2, s * (b.type === 'house' ? 0.28 : 0.4)); c.fillRect(px - r, py - r, r * 2, r * 2); }
      else { c.save(); c.translate(b.x * s + ox + s / 2 - 6 * k, b.y * s + oy + s / 2 - 6 * k); c.scale(k, k); drawBuilding(c, { x: 0, y: 0, wx: b.x, wy: b.y, type: b.type, tier: b.tier, id: b.id }, tt, true); c.restore(); } }
    for (const sm of M.smoke) { c.fillStyle = `rgba(200,200,205,${sm.a * 0.5})`; c.beginPath(); c.arc(sm.x * s + ox, sm.y * s + oy, (2.5 + (1 - sm.a) * 3) * k, 0, 7); c.fill(); sm.y -= 0.02; sm.a -= 0.012; } M.smoke = M.smoke.filter(q => q.a > 0);
    if (s > 9) { c.fillStyle = 'rgba(30,30,40,.75)'; for (const g of w.graves) { if (!vis(g.x, g.y)) continue; const gx = g.x * s + ox, gy = g.y * s + oy; c.fillRect(gx - 0.7 * k, gy - 3 * k, 1.4 * k, 5 * k); c.fillRect(gx - 2 * k, gy - 1.5 * k, 4 * k, 1.2 * k); } }
    // people
    const night = w.night; if (L !== 'density') for (const p of w.people) {
      if (!vis(p.x, p.y, 1)) continue; const x = p.x * s + ox + s / 2, y = p.y * s + oy + s / 2, child = p.ageT < 10 * Civ.YEAR, r = Math.max(0.9, s * (child ? 0.13 : 0.2)), nat = w.nations[p.nation];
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
