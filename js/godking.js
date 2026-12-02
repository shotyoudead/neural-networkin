// The God-King: choose one young colony and keep it alive. You hold divine powers (fuelled by mana, which grows with a fed, happy people)
// and the colony's laws (tax, army, rations). Survive until the target year; lose if it dies, is conquered, or rises up against you.
(function (G) {
  const $ = id => document.getElementById(id), GK = { active: false, phase: 'off', nat: null, mana: 0, cd: {}, tool: null, over: null, alerts: [], lastDay: 0, stats: {} };
  const A = () => G.__world, W = () => A().S.world, Civ = () => G.Civ, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), pct = v => Math.round(v * 100) + '%';
  const DIFF = { easy: { disasterMult: 0.7, hawk: 0.08, regen: 1.3 }, normal: { disasterMult: 1.5, hawk: 0.2, regen: 1 }, hard: { disasterMult: 2.4, hawk: 0.32, regen: 0.8 } };
  const MAPS = ['continents', 'pangaea', 'twin', 'islands', 'inland', 'lakes'];

  // ---------------------------------------------------------------- the powers
  const inCircle = (w, x, y, r, f) => w.people.filter(p => p.alive && Math.hypot(p.x - x, p.y - y) <= r && (!f || f(p)));
  const POWERS = [
    { id: 'bless', key: '1', icon: '🌿', name: 'Bless the land', cost: 20, cd: 2, target: 7, desc: 'Fields and forests bloom in a wide circle.', apply: (w, n, x, y) => { w.bloom(x, y, 7); for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) { const xx = Math.round(x) + dx, yy = Math.round(y) + dy; if (xx < 0 || yy < 0 || xx >= w.W || yy >= w.H || dx * dx + dy * dy > 49) continue; const i = yy * w.W + xx; if (w.farm[i]) w.food[i] = w.foodMax[i]; } return 'The land blooms.'; } },
    { id: 'rain', key: '2', icon: '🌧️', name: 'Summon rain', cost: 25, cd: 6, desc: 'Ends a drought and refreshes every field of the colony.', apply: (w, n) => { w.drought = 0; let k = 0; for (let i = 0; i < w.owner.length; i++) if (w.owner[i] === n.id && w.foodMax[i] > 0) { w.food[i] = Math.min(w.foodMax[i], w.food[i] + w.foodMax[i] * 0.5); k++; } return `Rain falls on ${k} tiles of your land.`; } },
    { id: 'heal', key: '3', icon: '✨', name: 'Healing light', cost: 25, cd: 2, target: 9, desc: 'Cures the sick and wounded around a point.', apply: (w, n, x, y) => { const ps = inCircle(w, x, y, 9); let k = 0; for (const p of ps) { if (p.sick > 0.1 || p.injury > 0.1 || p.health < 0.7) { p.sick = 0; p.injury = 0; p.health = Math.min(1, p.health + 0.4); k++; } } return k ? `${k} people are healed.` : 'Nobody here needed healing.'; } },
    { id: 'manna', key: '4', icon: '🍞', name: 'Manna', cost: 30, cd: 8, desc: 'Grain fills the granaries and the hungriest are fed at once.', apply: (w, n) => { w.foodState(n); const g0 = n.grain; n.grain = Math.min(w.grainCapacity(n) * 1.6, n.grain + 80); const added = Math.round(n.grain - g0); let k = 0; for (const p of w.people.filter(q => q.alive && q.nation === n.id && q.hunger > 0.5).sort((a, b) => b.hunger - a.hunger).slice(0, 40)) { p.f = Math.min(14, p.f + 3); k++; } return `+${added} grain (more granaries hold more); ${k} hungry people fed.`; } },
    { id: 'shield', key: '5', icon: '🛡️', name: 'Divine shield', cost: 55, cd: 25, desc: 'For two years: no plague, no disasters, and enemy armies fall faster.', apply: (w, n) => { n.shield = w.year + 2; return 'A shimmering ward settles over the colony for two years.'; } },
    { id: 'smite', key: '6', icon: '⚡', name: 'Smite', cost: 35, cd: 4, target: 6, desc: 'Strikes down enemy soldiers and raiders near a point.', apply: (w, n, x, y) => { const foes = inCircle(w, x, y, 6, p => p.nation !== n.id && (p.soldier || p.wanted > 0 || w.atWar(n, w.nations[p.nation] || n))); foes.forEach(p => { p.health = 0; w.hit(p, 'war', 'struck down by divine wrath'); }); (w.marks = w.marks || []).push({ x, y, t: w.tick, win: n.id }); return foes.length ? `${foes.length} enemies are struck down.` : 'The bolt finds nothing but earth.'; } },
    { id: 'inspire', key: '7', icon: '🎶', name: 'Inspire', cost: 20, cd: 5, desc: 'Joy fills the people; unrest and grievance fall.', apply: (w, n) => { for (const p of w.people) if (p.alive && p.nation === n.id) { p.joy = Math.min(1, p.joy + 0.25); p.stress = Math.max(0, p.stress - 0.2); p.anger = Math.max(0, p.anger - 0.2); } n.unrest = Math.max(0, n.unrest - 0.3); n.grievance = Math.max(0, n.grievance - 0.2); n.opinion = Math.min(0.98, n.opinion + 0.05); return 'Your people sing your name.'; } },
    { id: 'enlighten', key: '8', icon: '💡', name: 'Enlighten', cost: 30, cd: 10, desc: 'Sparks of insight: the whole world’s knowledge leaps ahead.', apply: (w, n) => { const k = 40 + 0.03 * w.K; w.K += k; n.edge = (n.edge || 0) + 0.4; return `+${Math.round(k)} knowledge.`; } },
    { id: 'settlers', key: '9', icon: '🧑‍🤝‍🧑', name: 'Call settlers', cost: 40, cd: 12, desc: 'Ten strangers arrive and join your colony.', apply: (w, n) => { const made = Civ().eventContext(w, n).newcomers(10); return made ? `${made} settlers join you.` : 'The land is full.'; } },
    { id: 'peace', key: '0', icon: '🕊️', name: 'Divine peace', cost: 50, cd: 20, desc: 'Ends your wars and eases tension with every neighbour.', apply: (w, n) => { let k = 0; for (const wr of w.wars.slice()) if (wr.active && (wr.a === n.id || wr.d === n.id)) { w.endWar(wr, 'truce', null); k++; } for (const o of w.liveNations()) if (o !== n) { if (n.tension) n.tension[o.id] = Math.max(0, (n.tension[o.id] || 0) - 0.4); if (o.tension) o.tension[n.id] = Math.max(0, (o.tension[n.id] || 0) - 0.4); } return k ? `${k} war${k > 1 ? 's' : ''} ended; hearts soften.` : 'Tensions ease.'; } },
  ];
  GK.powers = POWERS;
  const maxMana = () => 100 + Math.min(70, (GK.nat.pop || 0) * 0.12);

  // ---------------------------------------------------------------- start, choose, play
  GK.start = (opts = {}) => {
    const a = A(), d = DIFF[opts.difficulty] || DIFF.normal; GK.opts = opts; GK.diff = d;
    a.newWorld({ seed: 1 + Math.floor(Math.random() * 99999), mapType: opts.mapType || MAPS[Math.floor(Math.random() * MAPS.length)], nations: 4, size: 'small', scenario: 'balanced', extra: { disasterMult: d.disasterMult, hawk: d.hawk } });
    const w = W(); w.opts.noEvents = false; for (let i = 0; i < 120 * 3; i++) w.step();
    Object.assign(GK, { active: true, phase: 'choose', nat: null, mana: 0, cd: {}, tool: null, over: null, alerts: [], stats: { peak: 0, healed: 0 }, targetYears: opts.years || 120, hover: null, msg: null });
    document.body.classList.add('mode-god'); a.S.paused = false; a.S.speedIdx = 6; a.UIMap.layer = 'political'; a.UIMap.fit(); GK.render();
  };
  GK.choose = id => {
    const w = W(), n = w.nations[id]; if (!n || !n.alive) return; GK.nat = n; n.player = true; w.foodState(n); n.rationLock = true; GK.startYear = w.year; GK.mana = 60; GK.phase = 'play'; GK.lastDay = w.dayNo; GK.msg = `You are the God-King of ${n.name}. Keep it alive for ${GK.targetYears} years.`;
    w.log(`The gods choose ${n.name} for their favour`, 'era'); const a = A(); a.S.speedIdx = 7; a.UIMap.focus(n.capital.x, n.capital.y, 9); GK.render();
  };
  GK.stop = () => { if (GK.nat) GK.nat.player = false; if (A() && A().UIMap) A().UIMap.hoverR = 0; GK.active = false; GK.phase = 'off'; document.body.classList.remove('mode-god'); const ui = $('godUI'); if (ui) { ui.innerHTML = ''; ui.__h = ''; } };
  GK.setSpeed = i => { A().S.speedIdx = i; A().S.paused = i < 0; };
  GK.cast = (id, x, y) => {
    const pw = POWERS.find(p => p.id === id), w = W(), n = GK.nat; if (!pw || GK.phase !== 'play') return false; if ((GK.cd[id] || 0) > 0) { GK.msg = `${pw.name} is recharging (${Math.ceil(GK.cd[id])} days).`; return false; } if (GK.mana < pw.cost) { GK.msg = `Not enough mana for ${pw.name} (${pw.cost}).`; return false; }
    if (pw.target && (x === undefined)) { GK.tool = id; A().UIMap.hoverR = pw.target; GK.msg = `${pw.name}: click the map to choose where.`; return false; }
    GK.mana -= pw.cost; GK.cd[id] = pw.cd; GK.tool = null; A().UIMap.hoverR = 0; GK.msg = pw.apply(w, n, x, y); GK.stats.casts = (GK.stats.casts || 0) + 1; w.log(`The God-King casts ${pw.name.toLowerCase()}: ${GK.msg}`, 'first'); GK.render(); return true;
  };
  GK.onMapClick = (x, y) => { if (!GK.active || GK.phase !== 'play') return false; if (GK.tool) { GK.cast(GK.tool, x, y); return true; } return false; };
  GK.edict = (k, v) => { const n = GK.nat, w = W(); if (!n) return; if (k === 'tax') n.tax = clamp(v / 100, 0.02, 0.4); else if (k === 'army') n.milFrac = clamp(v / 100, 0.02, 0.35); else if (k === 'ration') w.setRation(n, v, true); GK.render(); };

  // ---------------------------------------------------------------- the daily and yearly logic
  GK.day = () => {
    const w = W(), n = GK.nat, d = GK.diff; if (!n) return;
    const regen = Math.max(0.25, 0.45 + (n.pop || 0) * 0.011 + (n.opinion - 0.4) * 1.1 + (n.joy - 0.5) * 0.6) * d.regen; GK.mana = Math.min(maxMana(), GK.mana + regen); for (const k in GK.cd) if (GK.cd[k] > 0) GK.cd[k] = Math.max(0, GK.cd[k] - 1);
    GK.stats.peak = Math.max(GK.stats.peak, n.pop || 0);
    if (w.dayNo % 6 === 0) GK.scan();
    if (GK.phase === 'play') { if (!n.alive) GK.end(false, 'Your colony has been conquered and its people scattered.'); else if ((n.pop || 0) < 4 && w.liveNations().indexOf(n) >= 0 && w.people.filter(p => p.nation === n.id).length < 4) GK.end(false, 'Your colony has died out. The fields are silent.'); else if ((n.unrestYears || 0) >= 2) GK.end(false, 'The people have risen up and cast out their God-King.'); else if (w.year - GK.startYear >= GK.targetYears) GK.end(true, `The colony endures after ${GK.targetYears} years.`); }
  };
  GK.scan = () => {
    const w = W(), n = GK.nat, out = []; if (!n) return; const pop = Math.max(1, n.pop || 1), live = w.liveNations().filter(o => o !== n);
    for (const wr of w.wars) if (wr.active && (wr.a === n.id || wr.d === n.id)) { const o = w.nations[wr.a === n.id ? wr.d : wr.a]; out.push({ sev: 3, icon: '⚔️', text: `At war with ${o.name} (${w.soldiersOf(n)} vs ${w.soldiersOf(o)} soldiers)` }); }
    for (const o of live) { const tn = (o.tension && o.tension[n.id]) || 0, t2 = (n.tension && n.tension[o.id]) || 0; if (Math.max(tn, t2) > 0.65 && !w.atWar(n, o)) out.push({ sev: 2, icon: '🔥', text: `${o.name} is hostile (tension ${pct(Math.max(tn, t2))}): war may come` }); }
    w.foodState(n); if (n.hunger > 0.45) out.push({ sev: n.hunger > 0.6 ? 3 : 2, icon: '🍞', text: `Hunger is spreading (${pct(n.hunger)}); grain ${Math.round(n.grain)}` }); const sick = w.people.filter(p => p.nation === n.id && p.sick > 0.25).length; if (sick / pop > 0.06) out.push({ sev: sick / pop > 0.15 ? 3 : 2, icon: '☣️', text: `${sick} people are ill` });
    if (n.unrest > 0.6) out.push({ sev: n.unrest > 1 ? 3 : 2, icon: '😠', text: `Unrest is rising (${pct(clamp(n.unrest / 1.4, 0, 1))} of the breaking point)` }); if (w.drought > 0) out.push({ sev: 2, icon: '🌵', text: 'Drought grips the land' }); if (n.opinion < 0.35) out.push({ sev: 2, icon: '👎', text: `Your people’s approval is low (${pct(n.opinion)})` });
    const recent = w.events.slice(-12).filter(e => e.text.includes(n.name) && /sink|storm|quake|volcano|flood|locust|famine|bandit|plague|fire/i.test(e.text)).slice(-2); recent.forEach(e => out.push({ sev: 1, icon: '📜', text: e.text }));
    GK.alerts = out.sort((a, b) => b.sev - a.sev).slice(0, 7);
  };
  GK.score = () => { const w = W(), n = GK.nat, yrs = Math.floor(w.year - GK.startYear); return Math.round(yrs * 8 + (n.pop || 0) * 1.5 + (n.wonders ? n.wonders.length * 60 : 0) + w.K / 80 + (GK.over && GK.over.win ? 500 : 0)); };
  GK.end = (win, why) => { if (GK.phase === 'over') return; const w = W(); GK.phase = 'over'; GK.over = { win, why, years: Math.floor(w.year - GK.startYear), pop: GK.nat.pop || 0, peak: GK.stats.peak, casts: GK.stats.casts || 0 }; GK.over.score = GK.score(); A().S.paused = true; GK.render(); };
  GK.frame = (dt, t) => {
    const a = A(), w = W(); if (!w) return;
    if (GK.phase === 'play') { if (!a.S.paused) a.stepWorld(16); while (GK.lastDay < w.dayNo) { GK.lastDay++; GK.day(); if (GK.phase !== 'play') break; } }
    if (t - (GK.hudT || 0) > 180) { GK.hudT = t; GK.render(); }
  };

  // ---------------------------------------------------------------- the screen
  const bar = (v, col) => `<div class="gk-b"><i style="width:${Math.round(clamp(v, 0, 1) * 100)}%;background:${col}"></i></div>`;
  GK.render = () => {
    const ui = $('godUI'); if (!ui || !GK.active) return; const w = W(); let html = '', secs = {};
    if (GK.phase === 'choose') {
      html = `<div class="gk-choose"><h2>Choose your colony</h2><p>Four young peoples have settled this world. Pick the one you will protect. The others will play on without you, and some will want what you have.</p>
        <div class="gk-cards">${w.liveNations().map(n => { const tiles = n.tiles || 0; let fert = 0, cnt = 0; for (let i = 0; i < w.owner.length; i++) if (w.owner[i] === n.id) { fert += w.foodMax[i]; cnt++; } const nb = w.liveNations().filter(o => o !== n).map(o => Math.round(Math.hypot(o.capital.x - n.capital.x, o.capital.y - n.capital.y))); return `<button class="gk-card" data-n="${n.id}"><span class="swatch" style="background:${n.color}"></span><b>${n.name}</b><small>${n.pop} people · ${tiles} tiles · fertility ${(cnt ? fert / cnt : 0).toFixed(1)}</small><small>${w.rulerLabel(n)} · nearest rival ${nb.length ? Math.min(...nb) + ' tiles away' : 'none'}</small></button>`; }).join('')}</div></div>`;
    } else if (GK.nat) {
      const n = GK.nat, left = GK.targetYears - (w.year - GK.startYear), mx = maxMana(), P = Civ().FOOD_POLICIES; w.foodState(n);
      const sickN = w.people.filter(p => p.nation === n.id && p.sick > 0.25).length, pop = Math.max(1, n.pop || 1), atWar = n.wars && n.wars.some(id => w.wars[id] && w.wars[id].active), tmax = Math.max(0, ...w.liveNations().filter(o => o !== n).map(o => Math.max((o.tension && o.tension[n.id]) || 0, (n.tension && n.tension[o.id]) || 0)));
      secs.top = `<div class="gk-top"><div class="gk-title"><span class="swatch" style="background:${n.color}"></span><b>${n.name}</b> <span class="dimtxt">${Civ().ERAS[w.era].name} · year ${Math.floor(w.year)}</span></div><div class="gk-prog"><span>${Math.max(0, Math.ceil(left))} years to go</span>${bar(1 - left / GK.targetYears, '#f0d78a')}</div><div class="gk-mana"><span>✨ Mana ${Math.floor(GK.mana)}/${Math.floor(mx)}</span>${bar(GK.mana / mx, '#7aa8ff')}</div>
        <div class="gk-speed">${[['⏸', -1], ['1×', 7], ['2×', 8], ['4×', 9], ['8×', 10]].map(([l, i]) => `<button data-sp="${i}" class="${(i < 0 ? A().S.paused : !A().S.paused && A().S.speedIdx === i) ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
      secs.left = `<div class="gk-left"><div class="gk-h">THE COLONY</div><div class="gk-k"><span>People</span><b>${n.pop}</b></div><div class="gk-k"><span>Food</span>${bar(1 - n.hunger, '#ffb347')}</div><div class="gk-k"><span>Health</span>${bar(1 - Math.min(1, sickN / pop * 5), '#5dffa0')}</div><div class="gk-k"><span>Peace</span>${bar(atWar ? 0.05 : 1 - tmax, '#6ea0ff')}</div><div class="gk-k"><span>Order</span>${bar(1 - clamp(n.unrest / 1.4, 0, 1), '#b98cff')}</div><div class="gk-k"><span>Love</span>${bar(n.opinion, '#ffd24a')}</div><div class="gk-k"><span>Grain</span><b>${Math.round(n.grain)}/${w.grainCapacity(n)}</b></div>
        <div class="gk-h" style="margin-top:10px">THREATS</div>${(GK.alerts.length ? GK.alerts : [{ sev: 0, icon: '🌤️', text: 'All is calm' }]).map(a => `<div class="gk-al s${a.sev}">${a.icon} ${a.text}</div>`).join('')}</div>`;
      secs.right = `<div class="gk-right"><div class="gk-h">YOUR LAWS</div><label>Tax <b>${Math.round(n.tax * 100)}%</b></label><input type="range" min="2" max="40" value="${Math.round(n.tax * 100)}" data-e="tax"><label>Army <b>${Math.round(n.milFrac * 100)}%</b> of adults</label><input type="range" min="2" max="35" value="${Math.round(n.milFrac * 100)}" data-e="army"><label>Food policy</label><select data-e="ration">${['free', 'fair', 'strict'].map(k => `<option value="${k}" ${n.ration === k ? 'selected' : ''}>${P[k].name}</option>`).join('')}</select><div class="gk-hint">Low taxes win love; a big army wins wars but costs food and joy; strict rationing prevents famine at a price.</div></div>`;
      secs.bar = `<div class="gk-bar">${POWERS.map(p => { const cd = GK.cd[p.id] || 0, ok = GK.mana >= p.cost && cd <= 0; return `<button class="gk-pw ${GK.tool === p.id ? 'sel' : ''} ${ok ? '' : 'off'}" data-p="${p.id}" title="${p.name}: ${p.desc} (cost ${p.cost}, recharge ${p.cd} days)"><i>${p.icon}</i><small>${p.key}</small><em>${p.cost}</em>${cd > 0 ? `<u style="height:${Math.min(100, cd / p.cd * 100)}%"></u>` : ''}</button>`; }).join('')}</div>`;
      secs.msg = `<div class="gk-msg">${GK.msg || ''}</div>`;
      if (GK.phase === 'over' && GK.over) { const o = GK.over; secs.end = `<div class="gk-end"><div class="gk-endc ${o.win ? 'win' : 'lose'}"><h2>${o.win ? '🏆 The colony endures' : '💀 The colony is lost'}</h2><p>${o.why}</p><div class="gk-stats"><span>Years <b>${o.years}</b></span><span>People <b>${o.pop}</b></span><span>Peak <b>${o.peak}</b></span><span>Miracles <b>${o.casts}</b></span></div><div class="pz-score">Score <b>${o.score}</b></div><div class="mbtns">${o.win ? '<button class="mbtn" data-g="keep">Keep watching</button>' : ''}<button class="mbtn gold" data-g="again">Rule again</button><button class="mbtn" data-g="menu">Main menu</button></div></div></div>`; }
    }
    secs.choose = html;                                                                                      // (the colony chooser)
    for (const name of ['choose', 'top', 'left', 'right', 'bar', 'msg', 'end']) { let el = ui.querySelector(`[data-sec=${name}]`); if (!el) { el = document.createElement('div'); el.dataset.sec = name; ui.appendChild(el); } const h = secs[name] || ''; if (el.__h === h) continue; if (name === 'right' && el.contains(document.activeElement) && document.activeElement !== document.body) continue; el.__h = h; el.innerHTML = h; }
  };
  GK.init = () => {
    const ui = $('godUI');
    ui.addEventListener('click', e => { const c = e.target.closest('[data-n]'), p = e.target.closest('[data-p]'), s = e.target.closest('[data-sp]'), g = e.target.closest('[data-g]');
      if (c) GK.choose(+c.dataset.n); else if (p) { const pw = POWERS.find(x => x.id === p.dataset.p); if (GK.tool === pw.id) { GK.tool = null; A().UIMap.hoverR = 0; GK.msg = ''; GK.render(); } else GK.cast(pw.id); } else if (s) { GK.setSpeed(+s.dataset.sp); GK.render(); }
      else if (g) { if (g.dataset.g === 'again') GK.start(GK.opts); else if (g.dataset.g === 'menu') G.Menu.enter(true); else if (g.dataset.g === 'keep') { GK.phase = 'play'; GK.over = null; GK.targetYears = 9999; A().S.paused = false; GK.render(); } } });
    ui.addEventListener('input', e => { const t = e.target.closest('[data-e]'); if (t && t.tagName === 'INPUT') { const lab = t.previousElementSibling; if (lab) lab.querySelector('b').textContent = t.value + '%'; } });
    ui.addEventListener('change', e => { const t = e.target.closest('[data-e]'); if (t) GK.edict(t.dataset.e, t.dataset.e === 'ration' ? t.value : +t.value); });
    window.addEventListener('keydown', e => { if (!GK.active || GK.phase !== 'play') return; const pw = POWERS.find(p => p.key === e.key); if (pw) { e.preventDefault(); GK.cast(pw.id); } else if (e.key === 'Escape' && GK.tool) { GK.tool = null; A().UIMap.hoverR = 0; GK.msg = ''; e.preventDefault(); GK.render(); } else if (e.key === ' ') { e.preventDefault(); A().S.paused = !A().S.paused; GK.render(); } });
  };
  G.GodKing = GK; document.addEventListener('DOMContentLoaded', GK.init);
})(window);
