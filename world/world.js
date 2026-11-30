// Living World UI: renders the Civ world, drives time, god powers, charts, chronicle and the person inspector.
(function (G) {
  const { Civ, Brain, Viz } = G, $ = id => document.getElementById(id), TILE = 12, CW = 960, CH = 624;
  const SPEEDS = [1, 2, 4, 8, 16, 32, 64, 128, 256];
  const S = { world: null, paused: false, sel: null, tool: 'inspect', speedIdx: 3, layer: 'terrain', frame: 0, rateT: performance.now(), rateY: 0, rate: 0, logN: 0, smoke: [] };
  const base = document.createElement('canvas'); base.width = Civ.W; base.height = Civ.H; const bctx = base.getContext('2d'), img = bctx.createImageData(Civ.W, Civ.H);
  const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

  function newWorld(seed) {
    const founders = G.CIV_FOUNDERS, n = 36;
    const brains = Array.from({ length: n }, (_, i) => { if (!founders || !founders.length) return new Brain(Civ.N_IN, [24, 16], Civ.N_OUT, false); const b = Brain.fromJSON(founders[i % founders.length]); if (i >= founders.length) for (let k = 0; k < b.genome.length; k++) if (Math.random() < 0.02) b.genome[k] += (Math.random() - 0.5) * 0.1; return b; });
    S.world = new Civ.World({ seed, brains }); S.sel = null; S.logN = 0; $('log').innerHTML = ''; $('banner').style.display = 'none'; S.world.log('Humanity begins with ' + n + ' people. The Stone Age dawns.', 'era');
  }

  // ---------- rendering
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const C = { deep: hex('#143761'), water: hex('#2c75b0'), sand: hex('#dccb8e'), grassD: hex('#a3a45c'), grassL: hex('#58a040'), forest: hex('#2c6b34'), hill: hex('#8d8767'), mount: hex('#9ca2a8'), snow: hex('#eef3f6'), farm: hex('#d2b84c'), white: hex('#f2f6fa'), dry: hex('#c9b27a') };
  function paintTerrain(w) {
    const d = img.data, T = Civ.T, wint = w.winter ? 0.38 : (w.season > 0.65 ? 0.12 : 0), dr = w.drought > 0 ? 0.35 : 0;
    const dens = S.layer === 'density' ? new Float32Array(Civ.W * Civ.H) : null;
    if (dens) for (const p of w.people) { const i = Math.round(p.y) * Civ.W + Math.round(p.x); if (i >= 0 && i < dens.length) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = i + dy * Civ.W + dx; if (j >= 0 && j < dens.length) dens[j] += 0.35; } }
    for (let i = 0; i < Civ.W * Civ.H; i++) {
      const t = w.terrain[i]; let c;
      if (t === T.DEEP) c = C.deep; else if (t === T.WATER) c = C.water; else if (t === T.SAND) c = C.sand;
      else if (t === T.GRASS) c = w.farm[i] ? mix(C.dry, C.farm, Math.min(1, w.food[i] / w.foodMax[i])) : mix(C.grassD, C.grassL, Math.min(1, w.food[i] / Math.max(1, w.foodMax[i])));
      else if (t === T.FOREST) c = mix(C.grassD, C.forest, 0.35 + 0.65 * Math.min(1, w.wood[i] / Math.max(1, w.woodMax[i])));
      else if (t === T.HILL) c = mix(C.hill, C.grassD, 0.3); else c = mix(C.mount, C.snow, Math.min(1, ((i * 7919) % 100) / 220 + 0.15));
      if (t >= T.SAND) { if (wint) c = mix(c, C.white, wint); if (dr) c = mix(c, C.dry, dr); }
      if (dens) c = mix(mix(c, [20, 24, 40], 0.65), [255, 170, 60], Math.min(1, dens[i]));
      if (S.layer === 'homes') { const b = w.bGrid[i]; if (b >= 0 && w.buildings[b].type === 'house') c = [255, 170, 60]; else c = mix(c, [20, 24, 40], 0.6); }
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
  function render(t) {
    const w = S.world, cv = $('map'), c = cv.getContext('2d'); paintTerrain(w);
    c.imageSmoothingEnabled = false; c.drawImage(base, 0, 0, CW, CH);
    for (const b of w.buildings) if (b.type) drawBuilding(c, b, t);
    for (const s of S.smoke) { c.fillStyle = `rgba(200,200,205,${s.a * 0.5})`; c.beginPath(); c.arc(s.x, s.y, 2.5 + (1 - s.a) * 3, 0, 7); c.fill(); s.y -= 0.25; s.a -= 0.012; } S.smoke = S.smoke.filter(s => s.a > 0);
    c.fillStyle = 'rgba(30,30,40,.75)'; for (const g of w.graves) { const gx = g.x * TILE + 6, gy = g.y * TILE + 6; c.fillRect(gx - 0.7, gy - 3, 1.4, 5); c.fillRect(gx - 2, gy - 1.5, 4, 1.2); }
    if (S.layer !== 'density') for (const p of w.people) {
      const child = p.ageT < 1000, x = p.x * TILE + 6, y = p.y * TILE + 6;
      const col = p.jail > 0 ? '#8b97c4' : p.job === 'police' ? '#2b55d6' : p.job === 'doctor' ? '#ffffff' : child ? '#ffffff' : p.sick > 0.3 ? '#9be37a' : p.female ? '#ff9ecb' : '#6ea0ff';
      c.fillStyle = col; c.beginPath(); c.arc(x, y, child ? 1.6 : 2.6, 0, 7); c.fill();
      if (p.job === 'police') { c.strokeStyle = '#ffd24a'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, 3.6, 0, 7); c.stroke(); }
      else if (p.job === 'doctor') { c.fillStyle = '#e03a4a'; c.fillRect(x - 0.6, y - 2, 1.2, 4); c.fillRect(x - 2, y - 0.6, 4, 1.2); }
      if (p.wanted > 0) { c.strokeStyle = '#ff3b3b'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 4.2, 0, 7); c.stroke(); }
      if (p.preg > 0) { c.strokeStyle = '#ff9ecb'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, 4, 0, 7); c.stroke(); }
      if (p.mood === 'Angry' && !child) { c.fillStyle = '#ff3b3b'; c.fillRect(x - 0.6, y - 6, 1.2, 2.4); }
    }
    if (S.sel && S.sel.alive) { const x = S.sel.x * TILE + 6, y = S.sel.y * TILE + 6; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 8, 0, 7); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.arc(x, y, 7 * TILE, 0, 7); c.stroke(); }
    const night = 0; void night;
  }

  // ---------- panels
  function renderPanels() {
    const w = S.world, e = Civ.ERAS[w.era], nx = Civ.ERAS[w.era + 1], ps = w.people, st = w.stats[w.stats.length - 1] || {};
    $('hud').textContent = `Year ${Math.floor(w.year).toLocaleString()} · ${SEASONS[Math.min(3, (w.season * 4) | 0)]}${w.drought > 0 ? ' · DROUGHT' : ''} · ${ps.length} people`;
    $('eraName').textContent = e.name; $('eraDesc').textContent = e.desc;
    $('eraBar').innerHTML = Civ.ERAS.map((_, i) => `<i class="${i < w.era ? 'on' : i === w.era ? 'cur' : ''}" title="${Civ.ERAS[i].name}"></i>`).join('');
    $('eraProg').textContent = nx ? `Knowledge ${w.K.toFixed(0)} / ${nx.at}  →  ${nx.name}  (${Math.min(100, (w.K - e.at) / (nx.at - e.at) * 100).toFixed(0)}%)` : `Knowledge ${w.K.toFixed(0)} — the modern age`;
    const houses = w.buildings.filter(b => b.type === 'house'), deaths = Object.values(w.deaths).reduce((a, b) => a + b, 0), adults = ps.filter(p => p.ageT > 1000);
    const cards = [['Population', ps.length, `${w.births} born · ${deaths} died`], ['Generation', st.gen !== undefined ? st.gen.toFixed(1) : 0, `avg age ${st.age ? st.age.toFixed(0) : 0}y`], ['Houses', houses.length, `${((st.homed || 0) * 100).toFixed(0)}% housed · top tier ${houses.reduce((m, b) => Math.max(m, b.tier), 0)}`],
      ['Hospitals', w.count('hospital'), `${Civ.BEDS[w.era] * w.count('hospital')} beds · ${w.doctors} doctors`], ['Police', w.count('police'), `${w.officers} officers · ${w.arrests} arrests`], ['Crimes', w.crimes, `${w.thefts} thefts · ${w.murders} murders`],
      ['Couples', Math.round((st.partnered || 0) * ps.length / 2), `${((st.partnered || 0) * 100).toFixed(0)}% partnered`], ['Mood', (st.joy || 0).toFixed(2), `stress ${(st.stress || 0).toFixed(2)} · anger ${(st.anger || 0).toFixed(2)}`],
      ['Ill now', st.sick || 0, `${w.accidents} accidents so far`], ['Intelligence', (st.int || 1).toFixed(2), 'avg trait (start 1.00)'], ['Strength', (st.str || 1).toFixed(2), 'avg trait'], ['Cooperation', w.shares + w.taught, `${w.shares} shared · ${w.taught} taught`]];
    void adults; $('stats').innerHTML = cards.map(c => `<div class="stat"><div class="k">${c[0]}</div><div class="n">${c[1]}</div><div class="h">${c[2]}</div></div>`).join('');
    const s = w.stats, xl = { xlabel: 'time' };
    Viz.drawChart($('chPop'), [{ data: s.map(x => x.pop), color: '#6ea0ff' }, { data: s.map(x => x.houses), color: '#ffb347' }, { data: s.map(x => x.farms), color: '#5dffa0' }], { min: 0, xlabel: 'time' });
    Viz.drawChart($('chTr'), [{ data: s.map(x => x.int), color: '#b98cff' }, { data: s.map(x => x.str), color: '#ff6b6b' }, { data: s.map(x => x.hard), color: '#5dffa0' }, { data: s.map(x => x.fert), color: '#ffb347' }], xl);
    Viz.drawChart($('chK'), [{ data: s.map(x => Math.log10(x.K + 1)), color: '#ffb347' }, { data: s.map(x => x.age / 10), color: '#6ea0ff' }, { data: s.map(x => x.gen / 10), color: '#5dffa0' }], { min: 0, xlabel: 'time' });
    Viz.drawChart($('chSoc'), [{ data: s.map(x => x.wanted), color: '#ff6b6b' }, { data: s.map(x => x.jailed), color: '#8b97c4' }, { data: s.map(x => x.sick), color: '#5dffa0' }, { data: s.map(x => x.partnered * 100), color: '#ffb347' }], { min: 0, xlabel: 'time' });
    Viz.drawChart($('chMood'), [{ data: s.map(x => x.joy), color: '#5dffa0' }, { data: s.map(x => x.stress), color: '#ffb347' }, { data: s.map(x => x.anger), color: '#ff6b6b' }], { min: 0, max: 1, xlabel: 'time' });
    Viz.drawChart($('chPers'), [{ data: s.map(x => x.brave), color: '#6ea0ff' }, { data: s.map(x => x.social), color: '#5dffa0' }, { data: s.map(x => x.greed), color: '#ffb347' }, { data: s.map(x => x.aggr), color: '#ff6b6b' }, { data: s.map(x => x.honest), color: '#b98cff' }, { data: s.map(x => x.curious), color: '#ffffff' }], { min: 0, max: 1, xlabel: 'time' });
    // risk table (exact odds the simulation uses) for an average healthy person
    const dummy = { x: 0, y: 0, health: 1, tr: { str: 1, int: 1, hard: 1, fert: 1 } }; $('riskEra').textContent = '· ' + e.name;
    $('risks').innerHTML = ['hunt', 'mine', 'chop', 'build', 'wade', 'steal', 'attack', 'childbirth'].map(k => { const r = Civ.riskOf(w, dummy, k); return `<div>${r ? r.text : k}</div>`; }).join('');
    $('obits').innerHTML = w.obits.slice(-14).reverse().map(o => `<div style="padding:2px 0;border-bottom:1px solid var(--line)"><b>${o.name}</b>, ${o.age} — ${o.detail} <span class="hint">(Y${o.year}, gen ${o.gen})</span></div>`).join('') || '<div class="hint">No one has died yet.</div>';
    while (S.logN < w.events.length) { const ev = w.events[S.logN++]; $('log').insertAdjacentHTML('afterbegin', `<div class="${ev.kind}"><b>Y${ev.year.toLocaleString()}</b> ${ev.text}</div>`); }
    const p = S.sel;
    if (p) {
      const bar = (v, col) => `<div class="bar2"><i style="width:${Math.max(0, Math.min(1, v)) * 100}%;background:${col}"></i></div>`, row = (k, v, extra) => `<span>${k}</span>${v}<span>${extra}</span>`;
      const moodCol = { Joyful: '#5dffa0', Content: '#8fd3ff', Sad: '#8b97c4', Lonely: '#8b97c4', Stressed: '#ffb347', Angry: '#ff6b6b', Hurting: '#ff9a6b', Grieving: '#b98cff' }[p.mood] || '#fff';
      $('pName').textContent = `${p.name}${p.alive ? '' : ' ☠'} · ${p.female ? '♀' : '♂'} · ${(p.ageT / 100).toFixed(0)}y${p.job ? ' · ' + p.job : ''}${p.wanted > 0 ? ' · WANTED' : ''}${p.jail > 0 ? ' · JAILED' : ''}`;
      $('pMood').innerHTML = `<b style="color:${moodCol}">${p.mood}</b>`;
      $('pInfo').innerHTML = row('health', bar(p.health, '#5dffa0'), (p.health * 100).toFixed(0)) + row('hunger', bar(p.hunger, '#ff6b6b'), (p.hunger * 100).toFixed(0)) + row('energy', bar(p.energy, '#ffb347'), (p.energy * 100).toFixed(0))
        + row('joy', bar(p.joy, '#5dffa0'), (p.joy * 100).toFixed(0)) + row('stress', bar(p.stress, '#ffb347'), (p.stress * 100).toFixed(0)) + row('anger', bar(p.anger, '#ff6b6b'), (p.anger * 100).toFixed(0))
        + (p.sick > 0.02 ? row('illness', bar(p.sick, '#9be37a'), (p.sick * 100).toFixed(0)) : '') + (p.injury > 0.02 ? row('injury', bar(p.injury, '#ff9a6b'), (p.injury * 100).toFixed(0)) : '') + (p.preg > 0 ? row('pregnant', bar(1 - p.preg / 70, '#ff9ecb'), '') : '')
        + row('carry', `<span>🍖${p.f.toFixed(1)} 🪵${p.w.toFixed(1)} 🪨${p.s.toFixed(1)}</span>`, '') + row('traits', `<span>int ${p.tr.int.toFixed(2)} str ${p.tr.str.toFixed(2)} hard ${p.tr.hard.toFixed(2)}</span>`, '') + row('standing', bar(p.rep, '#b98cff'), `${p.crimes} crimes`);
      $('pPers').innerHTML = Civ.PERS.map((k, i) => row(Civ.PERS_LABEL[i].toLowerCase(), bar(p.pers[k], '#6ea0ff'), p.pers[k].toFixed(2))).join('');
      const rk = (a) => { const key = Civ.ACTION_RISK[Civ.ACTIONS[a]]; const r = key ? Civ.riskOf(w, p, key) : null; return r ? r.text : 'no particular risk'; };
      $('pAct').textContent = '· now: ' + Civ.ACTIONS[p.act];
      $('pDec').innerHTML = p.ranked.map((a, i) => `<div style="${i ? 'color:var(--mut)' : 'color:var(--tx)'}">${i + 1}. <b>${Civ.ACTIONS[a]}</b> <span class="hint">(brain score ${(p.out[2 + a] || 0).toFixed(2)})</span> ${rk(a) !== 'no particular risk' ? '<span style="color:' + (a === Civ.A.steal || a === Civ.A.attack ? '#ff6b6b' : '#ffb347') + '">⚠ ' + rk(a) + '</span>' : ''}</div>`).join('');
      const nm = o => o ? o.name : '—', fr = [], en = []; for (const [id, v] of p.bonds) { const o = w.byId.get(id); if (!o) continue; if (v > 0.25) fr.push(`${o.name} (${v.toFixed(2)})`); else if (v < -0.3) en.push(`${o.name} (${v.toFixed(2)})`); }
      $('pRel').innerHTML = `<div>Partner: <b>${p.partner && p.partner.alive ? p.partner.name : 'none'}</b> · Parents: ${nm(p.mother)} &amp; ${nm(p.father)} · Children: ${p.kids}</div><div style="color:var(--grn)">Friends: ${fr.slice(0, 5).join(', ') || 'none yet'}</div><div style="color:var(--red)">Enemies: ${en.slice(0, 4).join(', ') || 'none'}</div>`;
      $('pStory').innerHTML = p.story.slice().reverse().map(t => `<div style="padding:1px 0;border-bottom:1px solid var(--line)">${t}</div>`).join('');
      Viz.drawNetwork($('net'), p.brain, { in: Civ.INPUT_NAMES, out: Civ.OUTPUT_NAMES });
      $('outs').innerHTML = ['dir x', 'dir y', ...Civ.ACTIONS].map((n, i) => { const v = p.out[i] || 0, wd = Math.abs(v) * 50; return i < 2 || i - 2 === p.act ? `<span>${n}</span><div class="bar"><b style="left:${v < 0 ? 50 - wd : 50}%;width:${wd}%;background:${v >= 0 ? '#5dffa0' : '#ff6b6b'}"></b></div><span>${v.toFixed(2)}</span>` : ''; }).join('');
    }
    if (!ps.length) { $('banner').style.display = 'flex'; $('bannerText').textContent = `Humanity went extinct in year ${Math.floor(w.year)} (${e.name})`; }
  }

  // ---------- loop
  function frame(t) {
    const w = S.world;
    if (!S.paused && w.people.length) { const t0 = performance.now(), n = SPEEDS[S.speedIdx]; for (let i = 0; i < n && performance.now() - t0 < 16; i++) w.step(); }
    render(t);
    if (S.frame++ % 6 === 0) { renderPanels(); const now = performance.now(); if (now - S.rateT > 1000) { S.rate = (w.year - S.rateY) / ((now - S.rateT) / 1000); S.rateY = w.year; S.rateT = now; $('rate').textContent = S.paused ? 'paused' : `${S.rate.toFixed(1)} years / second`; } }
    requestAnimationFrame(frame);
  }

  // ---------- input
  function pos(e) { const r = $('map').getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * Civ.W - 0.5, y: (e.clientY - r.top) / r.height * Civ.H - 0.5 }; }
  $('map').addEventListener('click', e => {
    const p = pos(e), w = S.world;
    if (S.tool === 'bloom') { w.bloom(p.x, p.y, 7); w.log('A blessing makes the land bloom', 'first'); }
    else if (S.tool === 'plague') w.plague(p.x, p.y, 'A plague is unleashed');
    else if (S.tool === 'meteor') { w.meteor(p.x, p.y, 5); w.log('A meteor strikes the land', 'bad'); }
    else { let b = null, bd = 3; for (const q of w.people) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; b = q; } } S.sel = b; }
  });
  document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { S.tool = b.dataset.tool; document.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x === b)); });
  $('play').onclick = () => { S.paused = !S.paused; $('play').textContent = S.paused ? 'Resume' : 'Pause'; };
  const spd = () => { S.speedIdx = +$('speed').value; $('speedV').textContent = SPEEDS[S.speedIdx] + ' ticks/frame'; }; $('speed').oninput = spd; spd();
  $('seed').oninput = () => { $('seedV').textContent = $('seed').value; }; $('seedV').textContent = $('seed').value;
  $('newWorld').onclick = $('again').onclick = () => newWorld(+$('seed').value);
  $('drought').onclick = () => { S.world.drought = 150; S.world.log('The gods send a drought', 'bad'); };
  $('migrants').onclick = () => { S.world.migrants(10); S.world.log('Ten migrants arrive', 'pop'); };
  $('layer').onchange = () => { S.layer = $('layer').value; };
  window.addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return; if (e.key === ' ') { e.preventDefault(); $('play').click(); } });

  newWorld(+$('seed').value); requestAnimationFrame(frame);
  G.__world = { S, newWorld };
})(window);
