// Living World UI: map rendering with day/night, daily-news toasts, clock, tabs (person, language, economy, infrastructure,
// society, news), god powers, and audio for the invented words.
(function (G) {
  const { Civ, Brain, Viz } = G, $ = id => document.getElementById(id), TILE = 12, CW = 960, CH = 624, TPD = Civ.TPD;
  const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256];
  const S = { world: null, paused: false, sel: null, tool: 'inspect', speedIdx: 2, layer: 'terrain', frame: 0, rateT: performance.now(), rateY: 0, logN: 0, smoke: [], acc: 0, lightR: 1, lastFrame: performance.now(), pending: [], lastToast: 0, tab: 'person', synth: null, lastHeard: 0, talkSeen: 0, dayShown: 0, toastCount: 0 };
  const base = document.createElement('canvas'); base.width = Civ.W; base.height = Civ.H; const bctx = base.getContext('2d'), img = bctx.createImageData(Civ.W, Civ.H);
  const dark = document.createElement('canvas'); dark.width = CW; dark.height = CH; const dctx = dark.getContext('2d');
  const glow = document.createElement('canvas'); glow.width = glow.height = 96; { const g = glow.getContext('2d'), gr = g.createRadialGradient(48, 48, 0, 48, 48, 48); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 96, 96); }
  const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'], CICON = { greet: '👋', food: '🍖', danger: '⚠️', shelter: '🏠', sick: '🤒', love: '❤️', wood: '🪵', stone: '🪨' };

  function newWorld(seed) {
    const founders = G.CIV_FOUNDERS, n = 36;
    const brains = Array.from({ length: n }, (_, i) => { if (!founders || !founders.length) return new Brain(Civ.N_IN, [24, 16], Civ.N_OUT, false); const b = Brain.fromJSON(founders[i % founders.length]); if (i >= founders.length) for (let k = 0; k < b.genome.length; k++) if (Math.random() < 0.02) b.genome[k] += (Math.random() - 0.5) * 0.1; return b; });
    const w = new Civ.World({ seed, brains }); S.world = w; S.sel = null; S.logN = 0; S.pending = []; S.talkSeen = 0; S.acc = 0; $('log').innerHTML = ''; $('days').innerHTML = ''; $('toasts').innerHTML = ''; $('banner').style.display = 'none';
    w.onDay = rep => { S.pending.push(rep); };
    w.log('Humanity begins with ' + n + ' people. They have no words yet. The Stone Age dawns.', 'era');
  }

  // ---------- rendering
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const C = { deep: hex('#143761'), water: hex('#2c75b0'), sand: hex('#dccb8e'), grassD: hex('#a3a45c'), grassL: hex('#58a040'), forest: hex('#2c6b34'), hill: hex('#8d8767'), mount: hex('#9ca2a8'), snow: hex('#eef3f6'), farm: hex('#d2b84c'), white: hex('#f2f6fa'), dry: hex('#c9b27a'), road: hex('#9a7b52') };
  function paintTerrain(w) {
    const d = img.data, T = Civ.T, wint = w.winter ? 0.38 : (w.season > 0.65 ? 0.12 : 0), dr = w.drought > 0 ? 0.35 : 0, N = Civ.W * Civ.H;
    const dens = S.layer === 'density' ? new Float32Array(N) : null;
    if (dens) for (const p of w.people) { const i = Math.round(p.y) * Civ.W + Math.round(p.x); if (i >= 0 && i < N) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = i + dy * Civ.W + dx; if (j >= 0 && j < N) dens[j] += 0.35; } }
    for (let i = 0; i < N; i++) {
      const t = w.terrain[i]; let c;
      if (t === T.DEEP) c = C.deep; else if (t === T.WATER) c = C.water; else if (t === T.SAND) c = C.sand;
      else if (t === T.GRASS) c = w.farm[i] ? mix(C.dry, C.farm, Math.min(1, w.food[i] / w.foodMax[i])) : mix(C.grassD, C.grassL, Math.min(1, w.food[i] / Math.max(1, w.foodMax[i])));
      else if (t === T.FOREST) c = mix(C.grassD, C.forest, 0.35 + 0.65 * Math.min(1, w.wood[i] / Math.max(1, w.woodMax[i])));
      else if (t === T.HILL) c = mix(C.hill, C.grassD, 0.3); else c = mix(C.mount, C.snow, Math.min(1, ((i * 7919) % 100) / 220 + 0.15));
      if (t >= T.SAND) { if (wint) c = mix(c, C.white, wint); if (dr) c = mix(c, C.dry, dr); if (w.road[i]) c = mix(c, C.road, 0.75); }
      if (dens) c = mix(mix(c, [20, 24, 40], 0.65), [255, 170, 60], Math.min(1, dens[i]));
      if (S.layer === 'homes') { const b = w.bGrid[i]; if (b >= 0 && w.buildings[b].type === 'house') c = [255, 170, 60]; else c = mix(c, [20, 24, 40], 0.6); }
      if (S.layer === 'traffic') c = mix(mix(c, [20, 24, 40], 0.6), [120, 220, 255], Math.min(1, w.traffic[i] / 40));
      d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
    }
    bctx.putImageData(img, 0, 0);
  }
  function drawBuilding(c, b, t) {
    const x = b.x * TILE + 6, y = b.y * TILE + 6; c.save(); c.translate(x, y);
    if (b.type === 'fire') { const f = 0.7 + 0.3 * Math.sin(t / 90 + b.id); c.fillStyle = `rgba(255,150,40,${0.25 * f})`; c.beginPath(); c.arc(0, 0, 9, 0, 7); c.fill(); c.fillStyle = '#ff9a2a'; c.beginPath(); c.arc(0, 0, 3 * f + 1, 0, 7); c.fill(); c.fillStyle = '#ffe08a'; c.beginPath(); c.arc(0, -1, 1.5, 0, 7); c.fill(); }
    else if (b.type === 'monument') { c.fillStyle = '#e8e2d0'; c.beginPath(); c.moveTo(0, -11); c.lineTo(5, 5); c.lineTo(-5, 5); c.closePath(); c.fill(); c.strokeStyle = '#8b8470'; c.stroke(); }
    else if (b.type === 'hospital') { c.fillStyle = '#f2f4f8'; c.fillRect(-7, -6, 14, 12); c.strokeStyle = '#9aa3b5'; c.strokeRect(-7, -6, 14, 12); c.fillStyle = '#e03a4a'; c.fillRect(-1.5, -4, 3, 8); c.fillRect(-4, -1.5, 8, 3); }
    else if (b.type === 'police') { c.fillStyle = '#2a4a8a'; c.fillRect(-7, -5, 14, 11); c.fillStyle = '#9ec0ff'; c.fillRect(-7, -7, 14, 3); c.fillStyle = '#ffd24a'; c.beginPath(); c.moveTo(0, -3); c.lineTo(3, -1); c.lineTo(2, 3); c.lineTo(-2, 3); c.lineTo(-3, -1); c.closePath(); c.fill(); }
    else if (b.type === 'market') { c.fillStyle = '#7a5a3a'; c.fillRect(-7, -1, 14, 6); for (let k = 0; k < 4; k++) { c.fillStyle = k % 2 ? '#ffffff' : '#e0503a'; c.fillRect(-7 + k * 3.5, -6, 3.5, 5); } c.fillStyle = '#ffd24a'; c.fillRect(-1, 1, 2, 2); }
    else if (b.type === 'school') { c.fillStyle = '#c9a56a'; c.fillRect(-6, -3, 12, 8); c.fillStyle = '#5b3a8a'; c.beginPath(); c.moveTo(-7, -3); c.lineTo(0, -9); c.lineTo(7, -3); c.closePath(); c.fill(); c.fillStyle = '#ffd24a'; c.fillRect(-0.7, -13, 1.4, 5); c.fillRect(0, -13, 4, 2.5); }
    else if (b.type === 'house') {
      const tr = b.tier;
      if (tr === 0) { c.fillStyle = '#7a5a3a'; c.beginPath(); c.moveTo(0, -6); c.lineTo(6, 5); c.lineTo(-6, 5); c.closePath(); c.fill(); c.fillStyle = '#3a2a1a'; c.fillRect(-1.5, 1, 3, 4); }
      else if (tr === 1) { c.fillStyle = '#a0764a'; c.fillRect(-5, -1, 10, 6); c.fillStyle = '#d2b36a'; c.beginPath(); c.moveTo(-7, -1); c.lineTo(0, -8); c.lineTo(7, -1); c.closePath(); c.fill(); }
      else if (tr === 2) { c.fillStyle = '#c9b48a'; c.fillRect(-5, -2, 10, 7); c.fillStyle = '#b5532f'; c.beginPath(); c.moveTo(-7, -2); c.lineTo(0, -8); c.lineTo(7, -2); c.closePath(); c.fill(); c.fillStyle = '#4a3a2a'; c.fillRect(-1, 1, 2.5, 4); }
      else if (tr === 3) { c.fillStyle = '#a8553f'; c.fillRect(-5.5, -3, 11, 8); c.fillStyle = '#6b3a2e'; c.beginPath(); c.moveTo(-7, -3); c.lineTo(0, -9); c.lineTo(7, -3); c.closePath(); c.fill(); c.fillStyle = '#ffd98a'; c.fillRect(-3, -1, 2, 2); c.fillRect(1, -1, 2, 2); }
      else if (tr === 4) { c.fillStyle = '#b9b3a6'; c.fillRect(-5, -7, 10, 12); c.fillStyle = '#7a3b30'; c.beginPath(); c.moveTo(-6.5, -7); c.lineTo(0, -12); c.lineTo(6.5, -7); c.closePath(); c.fill(); c.fillStyle = '#ffd98a'; c.fillRect(-3, -5, 2, 2); c.fillRect(1, -5, 2, 2); c.fillRect(-3, -1, 2, 2); c.fillRect(1, -1, 2, 2); }
      else if (tr === 5) { c.fillStyle = '#7d4a3a'; c.fillRect(-6, -4, 12, 9); c.fillStyle = '#4a4a52'; c.fillRect(2, -11, 3, 8); if (Math.random() < 0.05) S.smoke.push({ x: x + 3.5, y: y - 11, a: 1 }); c.fillStyle = '#ffd98a'; c.fillRect(-4, -2, 2, 2); c.fillRect(-1, -2, 2, 2); }
      else { c.fillStyle = '#5b7fa6'; c.fillRect(-4, -13, 8, 18); c.fillStyle = '#cfe6ff'; for (let k = 0; k < 4; k++) { c.fillRect(-3, -11 + k * 4, 2, 2); c.fillRect(1, -11 + k * 4, 2, 2); } }
    }
    c.restore();
  }
  const speedNow = () => SPEEDS[S.speedIdx], dayRate = () => speedNow() * 60 / TPD;
  function hourNow() { const w = S.world, sub = speedNow() < 1 ? S.acc : 0; return (((w.tick % TPD) + sub) / TPD) * 24; }
  function render(t, dt) {
    const w = S.world, cv = $('map'), c = cv.getContext('2d'); paintTerrain(w);
    c.imageSmoothingEnabled = false; c.drawImage(base, 0, 0, CW, CH);
    for (const b of w.buildings) if (b.type) drawBuilding(c, b, t);
    for (const s of S.smoke) { c.fillStyle = `rgba(200,200,205,${s.a * 0.5})`; c.beginPath(); c.arc(s.x, s.y, 2.5 + (1 - s.a) * 3, 0, 7); c.fill(); s.y -= 0.25; s.a -= 0.012; } S.smoke = S.smoke.filter(s => s.a > 0);
    c.fillStyle = 'rgba(30,30,40,.75)'; for (const g of w.graves) { const gx = g.x * TILE + 6, gy = g.y * TILE + 6; c.fillRect(gx - 0.7, gy - 3, 1.4, 5); c.fillRect(gx - 2, gy - 1.5, 4, 1.2); }
    const night = w.night, slow = speedNow() <= 4;
    if (S.layer !== 'density') for (const p of w.people) {
      const child = p.ageT < 10 * Civ.YEAR, x = p.x * TILE + 6, y = p.y * TILE + 6;
      const col = p.jail > 0 ? '#8b97c4' : p.job === 'police' ? '#2b55d6' : p.job === 'doctor' ? '#ffffff' : child ? '#ffffff' : p.sick > 0.3 ? '#9be37a' : p.female ? '#ff9ecb' : '#6ea0ff';
      c.fillStyle = col; c.beginPath(); c.arc(x, y, child ? 1.6 : 2.6, 0, 7); c.fill();
      if (p.job === 'police') { c.strokeStyle = '#ffd24a'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, 3.6, 0, 7); c.stroke(); }
      else if (p.job === 'doctor') { c.fillStyle = '#e03a4a'; c.fillRect(x - 0.6, y - 2, 1.2, 4); c.fillRect(x - 2, y - 0.6, 4, 1.2); }
      if (p.wanted > 0) { c.strokeStyle = '#ff3b3b'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 4.2, 0, 7); c.stroke(); }
      if (p.preg > 0) { c.strokeStyle = '#ff9ecb'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, 4, 0, 7); c.stroke(); }
      if (p.mood === 'Angry' && !child) { c.fillStyle = '#ff3b3b'; c.fillRect(x - 0.6, y - 6, 1.2, 2.4); }
      if (slow && p.act === Civ.A.rest && (night || p.fatigue > 0.6) && !child) { c.fillStyle = 'rgba(190,210,255,.9)'; c.font = '8px ui-monospace,monospace'; c.fillText('z', x + 3, y - 3); }
    }
    // speech bubbles: the words people are saying right now
    if ($('bubbles').checked && speedNow() <= 2) { c.font = 'bold 9px ui-monospace,monospace'; c.textAlign = 'center'; for (const tk of w.talks.slice(-14)) { const age = w.tick - tk.t; if (age > 5) continue; const sp = w.byId.get(tk.a), li = w.byId.get(tk.b); if (!sp) continue; const sx = sp.x * TILE + 6, sy = sp.y * TILE + 6;
      if (li) { c.strokeStyle = tk.ok ? 'rgba(93,255,160,.5)' : 'rgba(255,107,107,.45)'; c.lineWidth = 1; c.beginPath(); c.moveTo(sx, sy); c.lineTo(li.x * TILE + 6, li.y * TILE + 6); c.stroke(); }
      const tw = c.measureText(tk.word).width + 8; c.fillStyle = 'rgba(14,20,46,.88)'; c.fillRect(sx - tw / 2, sy - 20, tw, 12); c.strokeStyle = tk.ok ? '#5dffa0' : '#ff9a6b'; c.strokeRect(sx - tw / 2, sy - 20, tw, 12); c.fillStyle = '#ffd37a'; c.fillText(tk.word, sx, sy - 11); } c.textAlign = 'left'; }
    if (S.sel && S.sel.alive) { const x = S.sel.x * TILE + 6, y = S.sel.y * TILE + 6; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 8, 0, 7); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.arc(x, y, 7 * TILE, 0, 7); c.stroke(); }
    // day / night: a smoothed light level (so fast-forward doesn't strobe) with glowing windows and fires
    const target = w.lightAt(hourNow()), tau = Math.min(4, Math.max(0.02, 0.08 * dayRate())), a = 1 - Math.exp(-dt / 1000 / tau); S.lightR += (target - S.lightR) * Math.min(1, a);
    const dk = $('nightOn').checked ? 1 - S.lightR : 0;
    if (dk > 0.02) {
      dctx.globalCompositeOperation = 'source-over'; dctx.clearRect(0, 0, CW, CH); dctx.fillStyle = `rgba(6,10,40,${0.66 * dk})`; dctx.fillRect(0, 0, CW, CH); dctx.globalCompositeOperation = 'destination-out'; dctx.globalAlpha = Math.min(1, dk * 1.4);
      for (const b of w.buildings) { if (!b.type) continue; const r = b.type === 'fire' ? 30 + 5 * Math.sin(t / 110 + b.id) : b.type === 'house' ? 15 + b.tier * 1.5 : 22; dctx.drawImage(glow, b.x * TILE + 6 - r, b.y * TILE + 6 - r, r * 2, r * 2); }
      dctx.globalAlpha = 1; c.drawImage(dark, 0, 0);
      c.fillStyle = 'rgba(255,214,120,.85)'; for (const b of w.buildings) if (b.type === 'house' && dk > 0.4) c.fillRect(b.x * TILE + 5, b.y * TILE + 5, 2, 2);
    }
  }

  // ---------- clock, ribbon, toasts
  function drawClock(h, light) {
    const c = $('clock').getContext('2d'), s = 92, r = 40; c.clearRect(0, 0, s, s); c.save(); c.translate(46, 46);
    c.fillStyle = light > 0.3 ? 'rgba(255,214,120,.25)' : 'rgba(80,100,200,.35)'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 2; c.stroke();
    c.fillStyle = 'rgba(255,255,255,.7)'; for (let k = 0; k < 12; k++) { const a = k / 12 * 6.2832; c.fillRect(Math.sin(a) * (r - 6) - 1, -Math.cos(a) * (r - 6) - 1, 2, 2); }
    const ha = (h % 12) / 12 * 6.2832, ma = (h % 1) * 6.2832; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(ha) * 20, -Math.cos(ha) * 20); c.stroke(); c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(ma) * 30, -Math.cos(ma) * 30); c.stroke();
    c.font = '15px system-ui'; c.textAlign = 'center'; c.fillText(light > 0.3 ? '☀️' : '🌙', 0, 28); c.restore();
  }
  function renderRibbon() {
    const w = S.world, h = hourNow(), hh = Math.floor(h), mm = Math.floor((h - hh) * 60), alive = w.people.length, season = SEASONS[Math.min(3, (w.season * 4) | 0)];
    const temp = Math.round(11 + 13 * Math.sin((w.season - 0.15) * 6.2832) - (w.night ? 5 : 0) + 3 * S.lightR);
    $('rDay').textContent = w.dayNo.toLocaleString(); $('rClock').textContent = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); $('rYear').textContent = `Y${Math.floor(w.year).toLocaleString()} · d${w.dayOfYear}/${Civ.DPY} · ${season}`;
    $('rEra').textContent = Civ.ERAS[w.era].name; $('rPop').textContent = alive; $('rSick').textContent = w.people.filter(p => p.sick > 0.2).length; $('rDead').textContent = Object.values(w.deaths).reduce((a, b) => a + b, 0).toLocaleString();
    $('rTre').textContent = w.can.market ? w.treasury.toFixed(0) + 'c' : '—'; $('rTemp').textContent = temp + '°C'; drawClock(h, w.lightAt(h));
  }
  function mergeReports(reps) {
    if (reps.length === 1) return { head: `Day ${reps[0].day.toLocaleString()} · Year ${Math.floor(reps[0].year)} · ${reps[0].era}`, lines: reps[0].lines, kind: classify(reps[0].lines) };
    const first = reps[0], last = reps[reps.length - 1], seen = new Set(), all = []; let delta = 0;
    for (const r of reps) { delta += r.delta; for (const l of r.lines) if (!seen.has(l.text) && !/^(\d+ born|\d+ conversations|Treasury|A quiet|\d+ building|\d+ accident)/.test(l.text)) { seen.add(l.text); all.push(l); } }
    const order = { era: 0, tech: 1, first: 2, bad: 3 }; all.sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9)); const lines = all.slice(0, 7); if (all.length > 7) lines.push({ icon: '…', kind: 'info', text: `and ${all.length - 7} more events` });
    lines.unshift({ icon: '👥', kind: 'pop', text: `Population ${last.pop} (${delta >= 0 ? '+' : ''}${delta} over ${reps.length} days)` });
    return { head: `Days ${first.day.toLocaleString()}–${last.day.toLocaleString()} · Year ${Math.floor(last.year)} · ${last.era}`, lines, kind: classify(lines) };
  }
  const classify = ls => ls.some(l => l.kind === 'era') ? 'era' : ls.some(l => l.kind === 'tech') ? 'tech' : ls.some(l => l.kind === 'bad') ? 'bad' : '';
  function showToast(m) {
    const box = $('toasts'), el = document.createElement('div'); el.className = 'toast' + (m.kind ? ' t-' + m.kind : ''); S.toastCount++;
    el.innerHTML = `<h4>${m.head}</h4>` + m.lines.map(l => `<div class="l l-${l.kind}">${l.icon} ${l.text}</div>`).join(''); box.appendChild(el);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, m.kind === 'tech' || m.kind === 'era' ? 7500 : 4800);
  }
  function flushToasts(now) {
    // one toast per day when time is slow; fast-forward groups days into a digest. Never more than one every 1.3 s of real time at speed.
    const gap = dayRate() > 1.5 ? 1300 : 0; if (!S.pending.length || now - S.lastToast < gap) return;
    const reps = S.pending.splice(0, S.pending.length); S.lastToast = now; if ($('toastOn').checked) showToast(mergeReports(reps));
    for (const r of reps) { const el = document.createElement('div'); el.className = 'day'; el.innerHTML = `<b>Day ${r.day.toLocaleString()}</b> · Y${Math.floor(r.year)} · pop ${r.pop} (${r.delta >= 0 ? '+' : ''}${r.delta})<br>` + r.lines.map(l => `<span class="${l.kind}">${l.icon} ${l.text}</span>`).join('<br>'); $('days').insertBefore(el, $('days').firstChild); }
    while ($('days').children.length > 60) $('days').removeChild($('days').lastChild);
  }

  // ---------- audio: say the words
  function ensureSynth() { try { S.synth = S.synth || new G.VoiceSynth(); S.synth.resume(); return true; } catch (e) { return false; } }
  function playWord(w, vol) { if (!ensureSynth()) return; const syn = S.synth; w.forEach((ph, i) => { setTimeout(() => syn.set(Object.assign({}, Civ.phoneme(ph), { v: vol || 0.9 })), i * 270); }); setTimeout(() => syn.silence(), w.length * 270 + 200); }
  function listenTick(now) {
    const w = S.world; if (!$('hearOn').checked || speedNow() > 4) { S.talkSeen = w.talks.length ? w.talks[w.talks.length - 1].t : 0; return; }
    const fresh = w.talks.filter(t => t.t > S.talkSeen); if (fresh.length) S.talkSeen = fresh[fresh.length - 1].t; if (now - S.lastHeard < 1400 || !fresh.length) return;
    const tk = S.sel ? (fresh.find(t => t.a === S.sel.id || t.b === S.sel.id) || fresh[0]) : fresh[0]; S.lastHeard = now; playWord(tk.w, 0.8);
  }

  // ---------- panels
  const bar = (v, col) => `<div class="bar2"><i style="width:${Math.max(0, Math.min(1, v)) * 100}%;background:${col}"></i></div>`, row = (k, v, extra) => `<span>${k}</span>${v}<span>${extra}</span>`;
  const pct = v => (v * 100).toFixed(0) + '%';
  function renderCommon() {
    const w = S.world, e = Civ.ERAS[w.era], nx = Civ.ERAS[w.era + 1], ps = w.people, st = w.stats[w.stats.length - 1] || {};
    $('eraName').textContent = e.name; $('eraDesc').textContent = e.desc;
    $('eraBar').innerHTML = Civ.ERAS.map((_, i) => `<i class="${i < w.era ? 'on' : i === w.era ? 'cur' : ''}" title="${Civ.ERAS[i].name}"></i>`).join('');
    $('eraProg').textContent = (nx ? `Knowledge ${w.K.toFixed(0)} / ${nx.at}  →  ${nx.name}  (${Math.min(100, (w.K - e.at) / (nx.at - e.at) * 100).toFixed(0)}%)` : `Knowledge ${w.K.toFixed(0)} — the modern age`) + ` · ${w.inventions.length}/${Civ.INVENTIONS.length} inventions`;
    const houses = w.buildings.filter(b => b.type === 'house'), deaths = Object.values(w.deaths).reduce((a, b) => a + b, 0), inf = w.infra;
    const cards = [['Population', ps.length, `${w.births} born · ${deaths} died`], ['Generation', (st.gen || 0).toFixed(1), `avg age ${(st.age || 0).toFixed(0)}y`], ['Houses', houses.length, `${pct(st.homed || 0)} housed`],
      ['Hospitals', w.count('hospital'), `${w.doctors} doctors`], ['Police', w.count('police'), `${w.officers} officers · ${w.arrests} arrests`], ['Crimes', w.crimes, `${w.thefts} thefts · ${w.murders} murders`],
      ['Language', pct(st.agree || 0), `agreement · ${st.vocab || 0} words`], ['Mood', (st.joy || 0).toFixed(2), `stress ${(st.stress || 0).toFixed(2)} · tired ${(st.fatigue || 0).toFixed(2)}`], ['Infrastructure', inf ? inf.overall.toFixed(0) : '–', inf ? inf.ageName + ' level' : 'evaluated yearly'],
      ['Treasury', w.can.market ? w.treasury.toFixed(0) + 'c' : 'no money', `GDP ${w.gdp.toFixed(0)}`], ['Ill now', st.sick || 0, `${w.accidents} accidents`], ['Cooperation', w.shares + w.taught, `${w.shares} shared · ${w.taught} taught`]];
    $('stats').innerHTML = cards.map(c => `<div class="stat"><div class="k">${c[0]}</div><div class="n">${c[1]}</div><div class="h">${c[2]}</div></div>`).join('');
    const s = w.stats, xl = { xlabel: 'time' };
    Viz.drawChart($('chPop'), [{ data: s.map(x => x.pop), color: '#6ea0ff' }, { data: s.map(x => x.houses), color: '#ffb347' }, { data: s.map(x => x.farms), color: '#5dffa0' }], { min: 0, xlabel: 'time' });
    Viz.drawChart($('chTr'), [{ data: s.map(x => x.int), color: '#b98cff' }, { data: s.map(x => x.str), color: '#ff6b6b' }, { data: s.map(x => x.hard), color: '#5dffa0' }, { data: s.map(x => x.fert), color: '#ffb347' }], xl);
    Viz.drawChart($('chK'), [{ data: s.map(x => Math.log10(x.K + 1)), color: '#ffb347' }, { data: s.map(x => x.age / 10), color: '#6ea0ff' }, { data: s.map(x => x.gen / 10), color: '#5dffa0' }], { min: 0, xlabel: 'time' });
    Viz.drawChart($('chSoc'), [{ data: s.map(x => x.wanted), color: '#ff6b6b' }, { data: s.map(x => x.jailed), color: '#8b97c4' }, { data: s.map(x => x.sick), color: '#5dffa0' }, { data: s.map(x => x.partnered * 100), color: '#ffb347' }], { min: 0, xlabel: 'time' });
    Viz.drawChart($('chMood'), [{ data: s.map(x => x.joy), color: '#5dffa0' }, { data: s.map(x => x.stress), color: '#ffb347' }, { data: s.map(x => x.anger), color: '#ff6b6b' }, { data: s.map(x => x.fatigue || 0), color: '#b98cff' }], { min: 0, max: 1, xlabel: 'time' });
    Viz.drawChart($('chPers'), ['brave', 'social', 'greed', 'aggr', 'honest', 'curious'].map((k, i) => ({ data: s.map(x => x[k]), color: ['#6ea0ff', '#5dffa0', '#ffb347', '#ff6b6b', '#b98cff', '#ffffff'][i] })), { min: 0, max: 1, xlabel: 'time' });
    Viz.drawChart($('chEco'), [{ data: s.map(x => x.coin || 0), color: '#ffb347' }, { data: s.map(x => (x.gini || 0) * 10), color: '#ff6b6b' }, { data: s.map(x => (x.treasury || 0) / 100), color: '#5dffa0' }], { min: 0, xlabel: 'time' });
    Viz.drawChart($('chLang'), [{ data: s.map(x => (x.agree || 0) * 100), color: '#ffb347' }, { data: s.map(x => (x.understood || 0) * 100), color: '#5dffa0' }, { data: s.map(x => (x.vocab || 0) / 5), color: '#6ea0ff' }], { min: 0, xlabel: 'time' });
    Viz.drawChart($('chInfra'), [{ data: s.map(x => x.infra || 0), color: '#5dffa0' }, { data: s.map(x => (x.inventions || 0) * 2), color: '#ffb347' }, { data: s.map(x => (x.roads || 0) / 4), color: '#6ea0ff' }], { min: 0, xlabel: 'time' });
  }
  function renderPerson() {
    const w = S.world, p = S.sel; if (!p) return;
    const moodCol = { Joyful: '#5dffa0', Content: '#8fd3ff', Sad: '#8b97c4', Lonely: '#8b97c4', Stressed: '#ffb347', Exhausted: '#b98cff', Angry: '#ff6b6b', Hurting: '#ff9a6b', Grieving: '#b98cff' }[p.mood] || '#fff';
    $('pName').textContent = `${p.name}${p.alive ? '' : ' ☠'} · ${p.female ? '♀' : '♂'} · ${(p.ageT / Civ.YEAR).toFixed(0)}y${p.job ? ' · ' + p.job : p.occ ? ' · ' + p.occ : ''}${p.wanted > 0 ? ' · WANTED' : ''}${p.jail > 0 ? ' · JAILED' : ''}`;
    $('pMood').innerHTML = `<b style="color:${moodCol}">${p.mood}</b>`;
    $('pInfo').innerHTML = row('health', bar(p.health, '#5dffa0'), (p.health * 100).toFixed(0)) + row('hunger', bar(p.hunger, '#ff6b6b'), (p.hunger * 100).toFixed(0)) + row('tiredness', bar(1 - p.energy, '#ffb347'), ((1 - p.energy) * 100).toFixed(0)) + row('exhaustion', bar(p.fatigue, '#b98cff'), (p.fatigue * 100).toFixed(0))
      + row('joy', bar(p.joy, '#5dffa0'), (p.joy * 100).toFixed(0)) + row('stress', bar(p.stress, '#ffb347'), (p.stress * 100).toFixed(0)) + row('anger', bar(p.anger, '#ff6b6b'), (p.anger * 100).toFixed(0))
      + (p.sick > 0.02 ? row('illness', bar(p.sick, '#9be37a'), (p.sick * 100).toFixed(0)) : '') + (p.injury > 0.02 ? row('injury', bar(p.injury, '#ff9a6b'), (p.injury * 100).toFixed(0)) : '') + (p.preg > 0 ? row('pregnant', bar(1 - p.preg / 70, '#ff9ecb'), '') : '')
      + row('carry', `<span>🍖${p.f.toFixed(1)} 🪵${p.w.toFixed(1)} 🪨${p.s.toFixed(1)} 🪙${p.coin.toFixed(1)}</span>`, '') + row('traits', `<span>int ${p.tr.int.toFixed(2)} str ${p.tr.str.toFixed(2)} hard ${p.tr.hard.toFixed(2)}</span>`, '') + row('standing', bar(p.rep, '#b98cff'), `${p.crimes} crimes`);
    $('pPers').innerHTML = Civ.PERS.map((k, i) => row(Civ.PERS_LABEL[i].toLowerCase(), bar(p.pers[k], '#6ea0ff'), p.pers[k].toFixed(2))).join('');
    const rk = a => { const key = Civ.ACTION_RISK[Civ.ACTIONS[a]]; const r = key ? Civ.riskOf(w, p, key) : null; return r ? r.text : ''; };
    $('pAct').textContent = '· now: ' + Civ.ACTIONS[p.act];
    $('pDec').innerHTML = p.ranked.map((a, i) => `<div style="${i ? 'color:var(--mut)' : 'color:var(--tx)'}">${i + 1}. <b>${Civ.ACTIONS[a]}</b> <span class="hint">(brain score ${(p.out[2 + a] || 0).toFixed(2)})</span> ${rk(a) ? '<span style="color:' + (a === Civ.A.steal || a === Civ.A.attack ? '#ff6b6b' : '#ffb347') + '">⚠ ' + rk(a) + '</span>' : ''}</div>`).join('');
    const nm = o => o ? o.name : '—', fr = [], en = []; for (const [id, v] of p.bonds) { const o = w.byId.get(id); if (!o) continue; if (v > 0.25) fr.push(`${o.name} (${v.toFixed(2)})`); else if (v < -0.3) en.push(`${o.name} (${v.toFixed(2)})`); }
    $('pRel').innerHTML = `<div>Partner: <b>${p.partner && p.partner.alive ? p.partner.name : 'none'}</b> · Parents: ${nm(p.mother)} &amp; ${nm(p.father)} · Children: ${p.kids}</div><div style="color:var(--grn)">Friends: ${fr.slice(0, 5).join(', ') || 'none yet'}</div><div style="color:var(--red)">Enemies: ${en.slice(0, 4).join(', ') || 'none'}</div>`;
    $('pLex').innerHTML = Civ.CONCEPTS.map(c => { const e = p.lex.get(c); const best = e && e.length ? e.reduce((a, b) => (b.s > a.s ? b : a)) : null; return `<span style="display:inline-block;min-width:48%">${CICON[c]} ${c}: <span class="word" style="font-size:12px">${best ? Civ.wordStr(best.w) : '—'}</span></span>`; }).join('');
    $('pStory').innerHTML = p.story.slice().reverse().map(t => `<div style="padding:1px 0;border-bottom:1px solid var(--line)">${t}</div>`).join('');
    Viz.drawNetwork($('net'), p.brain, { in: Civ.INPUT_NAMES, out: Civ.OUTPUT_NAMES });
    $('outs').innerHTML = ['dir x', 'dir y', ...Civ.ACTIONS].map((n, i) => { const v = p.out[i] || 0, wd = Math.abs(v) * 50; return i < 2 || i - 2 === p.act ? `<span>${n}</span><div class="bar"><b style="left:${v < 0 ? 50 - wd : 50}%;width:${wd}%;background:${v >= 0 ? '#5dffa0' : '#ff6b6b'}"></b></div><span>${v.toFixed(2)}</span>` : ''; }).join('');
  }
  function renderLang() {
    const w = S.world, d = w.dictionary(), st = w.stats[w.stats.length - 1] || {}; $('langHead').textContent = `· agreement ${pct(st.agree || 0)} · ${w.langStats.invented} words invented`;
    $('dict').innerHTML = d.map(x => `<tr><td>${CICON[x.concept]} ${x.concept}</td><td class="word">${x.text}</td><td>${x.word ? pct(x.share) : '—'}</td><td>${x.variants}</td><td>${x.word ? `<button data-w="${x.word.join(',')}" style="padding:1px 7px">▶</button>` : ''}</td></tr>`).join('');
    $('convs').innerHTML = w.talks.slice(-16).reverse().map(t => `<div style="padding:2px 0;border-bottom:1px solid var(--line)">${t.an} → ${t.bn}: <span class="word" style="font-size:12px">${t.word}</span> <span class="hint">(${CICON[t.c]} ${t.c})</span> <span style="color:${t.ok ? '#5dffa0' : '#ff9a6b'}">${t.ok ? '✓' : '✗'}${t.hint ? ' ➜' : ''}</span> <button data-w="${t.w.join(',')}" style="padding:0 5px;font-size:10px">▶</button></div>`).join('') || '<div class="hint">No one has spoken yet.</div>';
  }
  function renderEcon() {
    const w = S.world, st = w.stats[w.stats.length - 1] || {}, ps = w.people, adults = ps.filter(p => p.ageT > 14 * Civ.YEAR), employed = adults.filter(p => p.job || p.occ).length;
    const cards = [['Treasury', w.can.market ? w.treasury.toFixed(0) + 'c' : '—', w.can.market ? 'taxes fund wages' : 'needs Currency'], ['GDP (year)', w.gdp.toFixed(0), 'value produced'], ['Avg wealth', (st.coin || 0).toFixed(1) + 'c', `${adults.filter(p => p.coin > 1).length} hold coins`], ['Inequality', (w.gini).toFixed(2), 'Gini (0 equal, 1 one holder)'], ['Trade volume', w.tradeVolume.toFixed(0), `${w.trades} trades ever`], ['Employed', pct(employed / Math.max(1, adults.length)), `${w.unpaidQuits} quit unpaid`]];
    $('ecoStats').innerHTML = cards.map(c => `<div class="stat"><div class="k">${c[0]}</div><div class="n" style="font-size:16px">${c[1]}</div><div class="h">${c[2]}</div></div>`).join('');
    $('prices').innerHTML = ['food', 'wood', 'stone'].map(k => `<tr><td>${k}</td><td>${w.market.price[k].toFixed(2)}c</td><td>${w.market.stock[k].toFixed(0)}</td></tr>`).join(''); $('priceNote').textContent = w.can.market ? 'Prices rise when stock runs low and fall when it piles up.' : 'No market yet: people barter surpluses. Currency (an invention) opens markets.';
    const wf = w.workforce, tot = Object.values(wf).reduce((a, b) => a + b, 0) || 1; $('work').innerHTML = Object.entries(wf).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div style="display:grid;grid-template-columns:90px 1fr 36px;gap:6px;align-items:center;font-size:12px"><span>${k}</span>${bar(v / tot, '#6ea0ff')}<span class="hint">${v}</span></div>`).join('') || '<div class="hint">Professions are assigned after the first year.</div>';
  }
  function renderInfra() {
    const w = S.world, inf = w.infra || w.evaluateInfra(), ers = Civ.ERAS; const lag = inf.lag;
    $('infraHead').innerHTML = `<div style="font-size:26px;font-weight:700">${inf.overall.toFixed(0)}<span class="hint"> / 100</span></div><div>Infrastructure is at <b style="color:var(--org)">${inf.ageName}</b> level; knowledge is in the <b>${ers[w.era].name}</b>.</div><div class="hint">${lag > 0 ? 'The infrastructure lags the knowledge: ideas have outrun what has been built.' : lag < 0 ? 'The society has built beyond its knowledge age.' : 'Infrastructure matches the knowledge age.'}</div>`;
    $('infraBars').innerHTML = Object.entries(inf.scores).map(([k, v]) => `<div style="display:grid;grid-template-columns:100px 1fr 34px;gap:6px;align-items:center;font-size:12px"><span>${k}</span>${bar(v / 100, v < 35 ? '#ff6b6b' : v < 65 ? '#ffb347' : '#5dffa0')}<span class="hint">${v.toFixed(0)}</span></div>`).join('');
    $('infraWeak').innerHTML = inf.weak.length ? 'Weakest: ' + inf.weak.join(' · ') : 'No major gaps right now.';
    const next = Civ.INVENTIONS.filter(i => !w.invSet.has(i.id) && i.k).slice(0, 3);
    $('inv').innerHTML = w.inventions.slice().reverse().map(i => `<div style="padding:3px 0;border-bottom:1px solid var(--line)"><span class="tech">💡 <b>${i.name}</b></span> <span class="hint">day ${i.day.toLocaleString()} · year ${Math.floor(i.year)}</span><br><span class="hint">${Civ.INVENTIONS.find(x => x.id === i.id).desc}</span></div>`).join('') + next.map(i => `<div style="padding:3px 0;color:var(--mut)">🔒 ${i.name} <span class="hint">at knowledge ${i.k}</span></div>`).join('');
  }
  function renderSoc() {
    const w = S.world, e = Civ.ERAS[w.era], ps = w.people;
    $('outbreaks').innerHTML = w.outbreaks.filter(o => o.id > 0 || o.infected).map(o => ({ o, a: ps.filter(p => p.sick > 0 && p.disease === o.id).length })).reverse().map(({ o, a }) => `<tr><td>${o.name}</td><td>Y${Math.floor(o.start)}</td><td style="color:${a ? '#ff9a6b' : 'inherit'}">${a}</td><td>${o.dead}</td><td>${o.recovered}</td></tr>`).join('') || '<tr><td colspan="5" class="hint">No outbreaks yet.</td></tr>';
    const dummy = { x: 0, y: 0, health: 1, fatigue: 0, tr: { str: 1, int: 1, hard: 1, fert: 1 } }; $('riskEra').textContent = '· ' + e.name;
    $('risks').innerHTML = ['hunt', 'mine', 'chop', 'build', 'wade', 'steal', 'attack', 'childbirth'].map(k => { const r = Civ.riskOf(w, dummy, k); return `<div>${r ? r.text : k}</div>`; }).join('');
    $('obits').innerHTML = w.obits.slice(-14).reverse().map(o => `<div style="padding:2px 0;border-bottom:1px solid var(--line)"><b>${o.name}</b>, ${o.age} — ${o.detail} <span class="hint">(Y${o.year}, gen ${o.gen})</span></div>`).join('') || '<div class="hint">No one has died yet.</div>';
  }
  function renderLog() { const w = S.world; while (S.logN < w.events.length) { const ev = w.events[S.logN++]; $('log').insertAdjacentHTML('afterbegin', `<div class="${ev.kind}"><b>Y${ev.year.toLocaleString()}</b> ${ev.text}</div>`); } }
  function renderPanels() {
    renderRibbon(); renderCommon(); renderLog(); const w = S.world;
    ({ person: renderPerson, lang: renderLang, econ: renderEcon, infra: renderInfra, soc: renderSoc, log: () => {} })[S.tab]();
    if (!w.people.length) { $('banner').style.display = 'flex'; $('bannerText').textContent = `Humanity went extinct in year ${Math.floor(w.year)} (${Civ.ERAS[w.era].name})`; }
  }

  // ---------- loop
  function stepWorld(budgetMs) {
    const w = S.world, t0 = performance.now(), sp = speedNow(); S.acc += sp; let n = Math.floor(S.acc); S.acc -= n;
    for (let i = 0; i < n && w.people.length; i++) { w.step(); if (performance.now() - t0 > budgetMs) { S.acc = 0; break; } }
  }
  function frame(t) {
    const dt = Math.min(100, t - S.lastFrame); S.lastFrame = t; const w = S.world;
    if (!S.paused && w.people.length) stepWorld(16);
    render(t, dt); flushToasts(t); listenTick(t);
    if (S.frame++ % 6 === 0) { renderPanels(); const now = performance.now(); if (now - S.rateT > 1000) { const r = (w.year - S.rateY) / ((now - S.rateT) / 1000); S.rateY = w.year; S.rateT = now; $('rate').textContent = S.paused ? 'paused' : `${r.toFixed(2)} years / second · ${dayRate().toFixed(1)} days/s`; } }
    requestAnimationFrame(frame);
  }

  // ---------- input
  function pos(e) { const r = $('map').getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * Civ.W - 0.5, y: (e.clientY - r.top) / r.height * Civ.H - 0.5 }; }
  $('map').addEventListener('click', e => {
    const p = pos(e), w = S.world;
    if (S.tool === 'bloom') { w.bloom(p.x, p.y, 7); w.log('A blessing makes the land bloom', 'first'); }
    else if (S.tool === 'plague') w.plague(p.x, p.y, 'A plague is unleashed');
    else if (S.tool === 'meteor') { w.meteor(p.x, p.y, 5); w.log('A meteor strikes the land', 'bad'); }
    else { let b = null, bd = 3; for (const q of w.people) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; b = q; } } S.sel = b; if (b) setTab('person'); }
  });
  document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { S.tool = b.dataset.tool; document.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x === b)); });
  function setTab(t) { S.tab = t; document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.p === t)); document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + t)); renderPanels(); }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setTab(b.dataset.p));
  document.addEventListener('click', e => { const b = e.target.closest('button[data-w]'); if (b) playWord(b.dataset.w.split(',').map(Number)); });
  $('play').onclick = () => { S.paused = !S.paused; $('play').textContent = S.paused ? 'Resume' : 'Pause'; };
  const spd = () => { S.speedIdx = +$('speed').value; $('speedV').textContent = SPEEDS[S.speedIdx] + ' ticks/frame'; }; $('speed').oninput = spd; spd();
  $('seed').oninput = () => { $('seedV').textContent = $('seed').value; }; $('seedV').textContent = $('seed').value;
  $('newWorld').onclick = $('again').onclick = () => newWorld(+$('seed').value);
  $('plusDay').onclick = () => { const w = S.world, t0 = w.tick; while (w.tick < t0 + TPD && w.people.length) w.step(); };
  $('plusYear').onclick = () => { const w = S.world, t0 = w.tick; while (w.tick < t0 + Civ.YEAR && w.people.length) w.step(); };
  $('drought').onclick = () => { S.world.drought = 150; S.world.log('The gods send a drought', 'bad'); };
  $('migrants').onclick = () => { S.world.migrants(10); S.world.log('Ten migrants arrive', 'pop'); };
  $('layer').onchange = () => { S.layer = $('layer').value; };
  $('hearOn').onchange = () => { if ($('hearOn').checked) ensureSynth(); else if (S.synth) S.synth.silence(); };
  window.addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return; if (e.key === ' ') { e.preventDefault(); $('play').click(); } });

  newWorld(+$('seed').value); requestAnimationFrame(frame);
  G.__world = { S, newWorld, renderPanels, setTab, playWord };
})(window);
