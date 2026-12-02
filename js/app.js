// Living World UI: a full-screen map with a camera, floating panels and windows, daily news, nations, language and economy views,
// god powers, scenarios and the export tools. (Map drawing is in ui_map.js, floating windows in ui_windows.js.)
(function (G) {
  const { Civ, Brain, Viz, UIMap, Win } = G, $ = id => document.getElementById(id), TPD = Civ.TPD;
  const SPEEDS = [0.01, 0.02, 0.035, 0.06, 0.1, 0.18, 0.3, 0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256];   // ticks per frame; at 60 fps and 8 ticks per day the slowest makes one day last 13 s
  const S = { mode: 'menu', world: null, paused: false, sel: null, tool: 'inspect', speedIdx: 7, frame: 0, rateT: performance.now(), rateY: 0, logN: 0, acc: 0, lastFrame: performance.now(), pending: [], lastToast: 0, synth: null, lastHeard: 0, talkSeen: 0, toastCount: 0, pin: null, natSel: 0, scenario: 'balanced', night: true, bubbles: true, ioTab: 'json', legendKey: '' };
  const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'], CICON = { greet: '👋', food: '🍖', danger: '⚠️', shelter: '🏠', sick: '🤒', love: '❤️', wood: '🪵', stone: '🪨' }, TERR = ['Deep sea', 'Shallows', 'Beach', 'Grassland', 'Forest', 'Hills', 'Mountains'];
  const SCENARIOS = {
    balanced: { name: 'Balanced world', nations: 4, opts: {}, desc: 'Four tribes on a varied land. A bit of everything.' },
    lonely: { name: 'One lonely tribe', nations: 1, opts: {}, desc: 'A single people, no neighbours: watch one civilisation grow, split and change alone.' },
    crowded: { name: 'Crowded continent', nations: 6, opts: {}, desc: 'Six tribes and little room: borders, rivalry and wars come early.' },
    eden: { name: 'Fertile Eden', nations: 4, opts: { foodMult: 1.4, disasterMult: 0.4 }, desc: 'Rich land and few disasters: fast growth and early cities.' },
    harsh: { name: 'Harsh land', nations: 3, opts: { foodMult: 0.65, disasterMult: 2 }, desc: 'Scarce food, frequent plagues and droughts. Survival is hard.' },
    iceage: { name: 'Ice age', nations: 2, opts: { foodMult: 0.6, disasterMult: 1.3 }, desc: 'Two small tribes against the cold and hunger: fire and shelter decide everything.' },
    peaceful: { name: 'Peaceful valley', nations: 4, opts: { hawk: 0, disasterMult: 0.6 }, desc: 'Gentle rulers and kind weather: do borders and trade stay peaceful?' },
    plagueworld: { name: 'Plague world', nations: 3, opts: { disasterMult: 3, foodMult: 0.9 }, desc: 'Constant outbreaks and droughts: medicine is the race you must win.' },
    bronze: { name: 'Bronze Age start', nations: 4, opts: { startK: 450 }, desc: 'Begin with farming, pottery, the wheel and bronze already known.' },
    iron: { name: 'Iron Age empires', nations: 4, opts: { startK: 1200, hawk: 0.15 }, desc: 'Law, iron and currency from the start: wars come quickly.' },
    medieval: { name: 'Medieval kingdoms', nations: 5, opts: { startK: 2800, hawk: 0.15 }, desc: 'Castles, paper and crowded kingdoms: feudal politics from day one.' },
    industrial: { name: 'Industrial rivals', nations: 4, opts: { startK: 5700, hawk: 0.2 }, desc: 'Steam, factories and big armies: modern problems early.' },
    duel: { name: 'Two superpowers', nations: 2, opts: { startK: 1200, hawk: 0.25 }, desc: 'Two large iron-age nations and no one else: a cold war or a hot one.' },
    warring: { name: 'Warring states', nations: 4, opts: { hawk: 0.25 }, desc: 'Hawkish rulers: expect many wars and shifting borders.' },
  };
  const speedNow = () => SPEEDS[S.speedIdx], dayRate = () => speedNow() * 60 / TPD;
  function hourNow() { const w = S.world, sub = speedNow() < 1 ? S.acc : 0; return (((w.tick % TPD) + sub) / TPD) * 24; }

  // ---------- worlds
  function makeBrains(n, brainJson) {
    const founders = G.CIV_FOUNDERS;
    return Array.from({ length: n }, (_, i) => {
      if (brainJson) { const b = Brain.fromJSON(brainJson); if (i) for (let k = 0; k < b.genome.length; k++) if (Math.random() < 0.02) b.genome[k] += (Math.random() - 0.5) * 0.08; return b; }
      if (!founders || !founders.length) return new Brain(Civ.N_IN, [24, 16], Civ.N_OUT, false);
      const b = Brain.fromJSON(founders[i % founders.length]); if (i >= founders.length) for (let k = 0; k < b.genome.length; k++) if (Math.random() < 0.02) b.genome[k] += (Math.random() - 0.5) * 0.1; return b;
    });
  }
  function newWorld(spec = {}) {
    const sc = SCENARIOS[spec.scenario || S.scenario] || SCENARIOS.balanced, N = spec.nations || +$('nats').value || sc.nations, seed = spec.seed || +$('seed').value || 7, mapType = spec.mapType || $('mapType').value || 'continents', size = spec.size || $('mapSize').value || 'small', water = spec.water != null ? spec.water : +$('water').value / 100;
    const ex = spec.extra || {}, w = new Civ.World(Object.assign({ seed, nations: N, mapType, size, water, brains: makeBrains(((sc.opts.startK || ex.startK) ? 30 : 14) * N, spec.brainJson) }, sc.opts, ex));
    S.world = w; S.sel = null; S.pin = null; S.natSel = 0; S.logN = 0; S.pending = []; S.talkSeen = 0; S.acc = 0; S.dictKey = ''; $('log').innerHTML = ''; $('days').innerHTML = ''; $('toasts').innerHTML = ''; $('banner').style.display = 'none';
    w.onDay = rep => { S.pending.push(rep); };
    w.log(`${N} tribe${N > 1 ? 's' : ''} begin${N > 1 ? '' : 's'}: ${w.liveNations().map(n => n.name).join(', ')}. They have no words yet. The Stone Age dawns.`, 'era');
    UIMap.sel = null; UIMap.fit(); S.scenarioName = sc.name; S.legendKey = '';
  }

  function drawClock(h, light) {
    const c = $('clock').getContext('2d'), s = 92, r = 40; c.clearRect(0, 0, s, s); c.save(); c.translate(46, 46);
    c.fillStyle = light > 0.3 ? 'rgba(255,214,120,.25)' : 'rgba(80,100,200,.35)'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 2; c.stroke();
    c.fillStyle = 'rgba(255,255,255,.7)'; for (let k = 0; k < 12; k++) { const a = k / 12 * 6.2832; c.fillRect(Math.sin(a) * (r - 6) - 1, -Math.cos(a) * (r - 6) - 1, 2, 2); }
    const ha = (h % 12) / 12 * 6.2832, ma = (h % 1) * 6.2832; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(ha) * 20, -Math.cos(ha) * 20); c.stroke(); c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(ma) * 30, -Math.cos(ma) * 30); c.stroke();
    c.font = '15px system-ui'; c.textAlign = 'center'; c.fillText(light > 0.3 ? '☀️' : '🌙', 0, 28); c.restore();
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
    const shown = m.lines.slice(0, 4); el.innerHTML = `<h4>${m.head}</h4>` + shown.map(l => `<div class="l l-${l.kind}">${l.icon} ${l.text}</div>`).join('') + (m.lines.length > 4 ? `<div class="l dimtxt">+ ${m.lines.length - 4} more in News</div>` : ''); box.appendChild(el);
    while (box.children.length > 2) box.removeChild(box.firstChild);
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


  // ---------- panels (kept)
  const bar = (v, col) => `<div class="bar2"><i style="width:${Math.max(0, Math.min(1, v)) * 100}%;background:${col}"></i></div>`, row = (k, v, extra) => `<span>${k}</span>${v}<span>${extra}</span>`;
  const pct = v => (v * 100).toFixed(0) + '%';
  function renderCommon() {
    const w = S.world, e = Civ.ERAS[w.era], nx = Civ.ERAS[w.era + 1], ps = w.people, st = w.stats[w.stats.length - 1] || {};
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
    Viz.drawChart($('chNat'), [{ data: s.map(x => x.nations || 0), color: '#6ea0ff' }, { data: s.map(x => (x.wars || 0) * 5), color: '#ff6b6b' }, { data: s.map(x => (x.dicts || 0) * 5), color: '#ffb347' }], { min: 0, xlabel: 'time' });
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
  function renderEcon() {
    const w = S.world, st = w.stats[w.stats.length - 1] || {}, ps = w.people, adults = ps.filter(p => p.ageT > 14 * Civ.YEAR), employed = adults.filter(p => p.job || p.occ).length;
    const cards = [['Treasury', w.can.market ? w.treasury.toFixed(0) + 'c' : '—', w.can.market ? 'taxes fund wages' : 'needs Currency'], ['GDP (year)', w.gdp.toFixed(0), 'value produced'], ['Avg wealth', (st.coin || 0).toFixed(1) + 'c', `${adults.filter(p => p.coin > 1).length} hold coins`], ['Inequality', (w.gini).toFixed(2), 'Gini (0 equal, 1 one holder)'], ['Trade volume', w.tradeVolume.toFixed(0), `${w.trades} trades ever`], ['Employed', pct(employed / Math.max(1, adults.length)), `${w.unpaidQuits} quit unpaid`]];
    $('ecoStats').innerHTML = cards.map(c => `<div class="stat"><div class="k">${c[0]}</div><div class="n" style="font-size:16px">${c[1]}</div><div class="h">${c[2]}</div></div>`).join('');
    $('prices').innerHTML = ['food', 'wood', 'stone'].map(k => `<tr><td>${k}</td><td>${w.market.price[k].toFixed(2)}c</td><td>${w.market.stock[k].toFixed(0)}</td></tr>`).join(''); $('priceNote').textContent = w.can.market ? 'Prices rise when stock runs low and fall when it piles up.' : 'No market yet: people barter surpluses. Currency (an invention) opens markets.';
    const wf = w.workforce, tot = Object.values(wf).reduce((a, b) => a + b, 0) || 1; $('work').innerHTML = Object.entries(wf).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div style="display:grid;grid-template-columns:90px 1fr 36px;gap:6px;align-items:center;font-size:12px"><span>${k}</span>${bar(v / tot, '#6ea0ff')}<span class="hint">${v}</span></div>`).join('') || '<div class="hint">Professions are assigned after the first year.</div>';
    // nations' stockpiles, production and trade routes (content pack 2)
    if (w.dep) { const live = w.liveNations(), G = Civ.GOODS, icons = { copper: '🟠', iron: '⚙️', coal: '⚫', salt: '🧂', clay: '🟤' };
      $('stockTable').innerHTML = `<thead><tr><th>nation</th>${G.map(g => `<th title="${g}">${icons[g]}</th>`).join('')}<th title="yield bonus from tools">🔧</th><th title="tariff">tariff</th></tr></thead><tbody>` + live.map(n => { w.res(n); return `<tr><td><span class="swatch" style="background:${n.color}"></span>${n.name}</td>${G.map(g => `<td>${n.stock[g].toFixed(0)}</td>`).join('')}<td>+${(n.toolBonus * 100).toFixed(0)}%</td><td>${pct(n.tariff)}</td></tr>`; }).join('') + '</tbody>';
      const rt = Object.values(w.routes).sort((x, y) => y.value - x.value).slice(0, 8); $('routes').innerHTML = rt.length ? rt.map(r => { const a1 = w.nations[r.from], b1 = w.nations[r.to]; return `<div><b>${a1.name}</b> → <b>${b1.name}</b> <span class="dimtxt">${Object.entries(r.goods).map(([g, q]) => q.toFixed(0) + ' ' + g).join(', ')} · ${r.value.toFixed(0)}c</span></div>`; }).join('') : '<span class="dimtxt">no trade routes yet: nations need a shared border or ports, and surplus to sell</span>';
      const emb = live.flatMap(n => n.embargo.map(id => `${n.name} bans trade with ${(w.nations[id] || {}).name}`)); $('embargoes').innerHTML = emb.length ? emb.map(e => `<div class="bad">${e}</div>`).join('') : '<span class="dimtxt">no embargoes</span>';
      if (w.foodState) { const P = Civ.FOOD_POLICIES; $('foodTable').innerHTML = '<thead><tr><th>nation</th><th>grain</th><th>policy</th><th title="spoiled this year">spoiled</th><th title="rationed out this year">fed</th></tr></thead><tbody>' + live.map(n => { w.foodState(n); const fy = n.fsYear || {}; return `<tr><td><span class="swatch" style="background:${n.color}"></span>${n.name}</td><td>${n.grain.toFixed(0)}/${w.grainCapacity(n)}</td><td>${P[n.ration].name}${n.rationLock ? ' 🔒' : ''}</td><td>${(fy.spoil || 0).toFixed(0)}</td><td>${(fy.ration || 0).toFixed(0)}</td></tr>`; }).join('') + '</tbody>'; }
      $('fleet').innerHTML = (w.ships && w.ships.length) ? live.map(n => { const ss = w.shipsOf(n); if (!ss.length) return ''; const sea = ss.filter(x => x.state !== 'idle'), crew = ss.reduce((a, x) => a + x.aboard.length, 0); return `<div><span class="swatch" style="background:${n.color}"></span><b>${n.name}</b> ${ss.length} ${ss.some(x => !x.canoe) ? 'ships' : 'canoes'}, ${sea.length} at sea${crew ? ', ' + crew + ' settlers aboard' : ''} <span class="dimtxt">${n.colonies || 0} colonies sent</span></div>`; }).join('') || '<span class="dimtxt">none</span>' : '<span class="dimtxt">no boats yet: tribes build canoes once they learn them, ships after sailing</span>';
      const bt = {}; for (const b of w.buildings) if (b.type && Civ.RES_BUILDINGS[b.type]) bt[b.type] = (bt[b.type] || 0) + 1; $('newBuildings').innerHTML = Object.keys(Civ.RES_BUILDINGS).map(t => `<span class="chip" title="${Civ.RES_BUILDINGS[t].label}">${Civ.RES_BUILDINGS[t].label} <b>${bt[t] || 0}</b></span>`).join(' ');
    }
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
    $('risks').innerHTML = ['hunt', 'mine', 'chop', 'build', 'wade', 'sea', 'battle', 'steal', 'attack', 'childbirth'].map(k => { const r = Civ.riskOf(w, dummy, k); return `<div>${r ? r.text : k}</div>`; }).join('');
    $('obits').innerHTML = w.obits.slice(-14).reverse().map(o => `<div style="padding:2px 0;border-bottom:1px solid var(--line)"><b>${o.name}</b>, ${o.age} — ${o.detail} <span class="hint">(Y${o.year}, gen ${o.gen})</span></div>`).join('') || '<div class="hint">No one has died yet.</div>';
  }
  function renderLog() { const w = S.world; while (S.logN < w.events.length) { const ev = w.events[S.logN++]; $('log').insertAdjacentHTML('afterbegin', `<div class="${ev.kind}"><b>Y${ev.year.toLocaleString()}</b> ${ev.text}</div>`); } }

  // ---------- floating panels: time, location, chronicle, legend
  function renderTime() {
    const w = S.world, e = Civ.ERAS[w.era], nx = Civ.ERAS[w.era + 1], h = hourNow(), hh = Math.floor(h), mm = Math.floor((h - hh) * 60), live = w.liveNations();
    const temp = Math.round(11 + 13 * Math.sin((w.season - 0.15) * 6.2832) - (w.night ? 5 : 0) + 3 * (UIMap.lightR || 1));
    $('tpYear').textContent = `Year ${Math.floor(w.year).toLocaleString()}`; $('tpEra').textContent = `${e.name} · ${SEASONS[Math.min(3, (w.season * 4) | 0)]}${w.drought > 0 ? ' · DROUGHT' : ''}`; $('tpMode').textContent = `${S.scenarioName || ''} · ${(UIMap.layers.find(l => l[0] === UIMap.layer) || [])[1]}`;
    $('tpDay').textContent = w.dayNo.toLocaleString(); $('tpClock').textContent = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); $('tpTemp').textContent = temp + '°C'; $('tpPop').textContent = w.people.length.toLocaleString(); $('tpNations').textContent = live.length;
    $('tpLangs').textContent = new Set(live.map(n => n.lang.name || n.name)).size; $('tpWars').textContent = w.wars.filter(x => x.active).length; $('tpSick').textContent = w.people.filter(p => p.sick > 0.2).length; $('tpDead').textContent = Object.values(w.deaths).reduce((a, b) => a + b, 0).toLocaleString();
    drawClock(h, w.lightAt(h));
    $('eraBar').innerHTML = Civ.ERAS.map((_, i) => `<i class="${i < w.era ? 'on' : i === w.era ? 'cur' : ''}" title="${Civ.ERAS[i].name}"></i>`).join('');
    $('eraProg').textContent = (nx ? `Knowledge ${w.K.toFixed(0)} / ${nx.at}  →  ${nx.name}  (${Math.min(100, (w.K - e.at) / (nx.at - e.at) * 100).toFixed(0)}%)` : `Knowledge ${w.K.toFixed(0)}: the modern age`) + ` · ${w.inventions.length}/${Civ.INVENTIONS.length} inventions`;
  }
  const lr = (a, b) => `<div class="lp-r"><span>${a}</span><span>${b}</span></div>`;
  const inMap = p => p && p.x >= 0 && p.y >= 0 && p.x < Civ.W && p.y < Civ.H;
  function renderTip() {                                                                         // small hover tooltip next to the cursor
    const tip = $('tip'), hv = UIMap.hover, m = UIMap.mouse; if (!hv || !m || S.tool !== 'inspect' || !inMap({ x: Math.floor(hv.x), y: Math.floor(hv.y) })) { tip.style.display = 'none'; return; }
    const w = S.world, x = Math.floor(hv.x), y = Math.floor(hv.y), i = y * Civ.W + x, n = w.nations[w.owner[i]], bi = w.bGrid[i], b = bi >= 0 ? w.buildings[bi] : null;
    let near = 0; for (const q of w.people) if (Math.abs(q.x - hv.x) < 3 && Math.abs(q.y - hv.y) < 3) near++;
    let h = lr('Terrain', TERR[w.terrain[i]] + (w.road[i] ? ' · road' : '') + (w.farm[i] ? ' · farm' : '')); if (b && b.type) h += lr('Building', b.type); if (w.dep && w.dep[i]) h += lr('Deposit', w.depKnown(w.dep[i]) ? `${Civ.DEPOSITS[w.dep[i]].name} (${w.depAmt[i].toFixed(0)})` : 'something underground?'); if (w.farm[i]) { const pl = (w.plots || []).find(q => q.t === i), fo = pl && w.byId.get(pl.owner); h += lr('Farm', `crop ${Math.round(100 * w.food[i] / Math.max(1, w.foodMax[i]))}%${fo ? ' · ' + fo.name : ''}`); } if (near) h += lr('People nearby', near);
    if (n) h += lr('Nation', `<span class="swatch" style="background:${n.color}"></span><span class="nm">${n.name}</span>`) + lr('Ruler', w.rulerLabel(n)) + lr('Language', n.lang.name || '—');
    $('tipTitle').textContent = `(${x}, ${y})`; $('tipBody').innerHTML = h; tip.style.display = 'block';
    const r = tip.getBoundingClientRect(); tip.style.left = Math.min(m.x + 16, innerWidth - r.width - 8) + 'px'; tip.style.top = Math.min(m.y + 14, innerHeight - r.height - 8) + 'px';
  }
  function renderLoc() {                                                                         // full details of the pinned place (Place pane)
    const w = S.world, p = S.pin; if (!inMap(p)) { $('locTitle').textContent = 'Click the map'; $('locBody').innerHTML = '<span class="dimtxt">Click any spot on the map to pin it here.</span>'; return; }
    const i = p.y * Civ.W + p.x, t = w.terrain[i], n = w.nations[w.owner[i]], bi = w.bGrid[i], b = bi >= 0 ? w.buildings[bi] : null; let h = '<div class="lp-h">GEOGRAPHY</div>' + lr('Terrain', TERR[t] + (w.road[i] ? ' (road)' : '') + (w.farm[i] ? ' (farm)' : ''));
    if (w.foodMax[i]) h += lr('Food', `${w.food[i].toFixed(1)} / ${w.foodMax[i].toFixed(0)}`); if (w.woodMax[i]) h += lr('Wood', w.wood[i].toFixed(1)); if (w.stoneMax[i]) h += lr('Stone', w.stone[i].toFixed(1)); if (w.dep && w.dep[i]) h += lr('Deposit', w.depKnown(w.dep[i]) ? `${Civ.DEPOSITS[w.dep[i]].name}, ${w.depAmt[i].toFixed(0)} left` : 'not discovered yet'); if (w.farm[i]) { const pl = (w.plots || []).find(q => q.t === i), fo = pl && w.byId.get(pl.owner); h += lr('Farm', `crop ${Math.round(100 * w.food[i] / Math.max(1, w.foodMax[i]))}% ripe${fo ? ', worked by ' + fo.name : ''}`); } if (b && b.type) h += lr('Building', `${b.type}${b.type === 'house' ? ' (tier ' + b.tier + ')' : ''}${b.nation && w.nations[b.nation] ? ' · ' + w.nations[b.nation].name : ''}`);
    if (n) {
      h += '<div class="lp-h">NATION</div>' + lr('Name', `<span class="swatch" style="background:${n.color}"></span><span class="nm">${n.name}</span>`) + lr('Government', Civ.GOV_NAME[n.gov]) + lr('Ruler', w.rulerLabel(n)) + lr('Approval', `${pct(n.popularity)}${n.gov === 'dictatorship' ? ' (propaganda)' : ''}`) + lr('Unrest', pct(Math.min(1, n.unrest))) + lr('Founded', `Year ${Math.floor(n.founded)}`) + lr('Territory', `${n.tiles} tiles · ${n.cities} homes`) + lr('Population', n.pop);
      h += '<div class="lp-h">ECONOMY</div>' + lr('Treasury', n.treasury.toFixed(0) + ' coins') + lr('Taxes', pct(n.tax)) + lr('Repression', pct(n.repression)) + lr('Research edge', n.edge.toFixed(1));
      const sol = w.soldiersOf(n), wars = w.warsOf(n); h += '<div class="lp-h">MILITARY</div>' + lr('Soldiers', `${sol} (${pct(n.milFrac)} of adults)`) + lr('Power', w.armyPower(n).toFixed(0)) + lr('Forces', w.unitName()) + lr('Weariness', pct(n.weary));
      for (const wr of wars) { const o = w.nations[wr.a === n.id ? wr.d : wr.a]; h += lr(`<span class="bad">AT WAR</span>`, `${wr.a === n.id ? 'attacking' : 'defending vs'} ${o.name}`) + lr('', `<span class="dimtxt">${wr.battles} battles · ${wr.loss[n.id]} lost · ${wr.captured} settlements</span>`); }
      h += '<div class="lp-h">LANGUAGE</div>' + lr('Language', n.lang.name || '—') + lr('Greeting', `<span class="word" style="font-size:12px">${n.lang.greet}</span>`) + lr('Agreement', pct(w.languageAgreement(n.id)));
      if (n.wonders && n.wonders.length) h += '<div class="lp-h">WONDERS</div>' + n.wonders.map(x => `<div class="dimtxt">${x.name} (Y${x.year})</div>`).join('');
      const ev = w.events.filter(e => e.text.includes(n.name)).slice(-3).reverse(); if (ev.length) h += '<div class="lp-h">RECENT HISTORY</div>' + ev.map(e => `<div class="dimtxt">[Y${e.year}] ${e.text}</div>`).join('');
    } else h += '<div class="lp-h">NATION</div>' + lr('Unclaimed', t >= 2 ? 'free land' : 'open water');
    $('locTitle').textContent = `Place (${p.x}, ${p.y})`; $('locBody').innerHTML = h;
  }
  function renderChronicle() { const ev = S.world.events, e = ev[ev.length - 1], t = $('ticker'); if (!e) { t.textContent = ''; return; } const txt = `${e.year.toLocaleString()} CE · ${e.text}`; if (t.textContent !== txt) { t.textContent = txt; t.className = e.kind || ''; } }
  function renderLegend() {
    const w = S.world, L = UIMap.layer; let key = '', html = '';
    if (L === 'political') html = w.liveNations().map(n => `<span><i style="background:${n.color}"></i>${n.name}</span>`).join('');
    else if (L === 'language') html = w.liveNations().map(n => `<span><i style="background:hsl(${UIMap.langHue(n)},70%,55%)"></i>${n.lang.name || n.name}</span>`).join('');
    else if (L === 'government') html = Object.entries(UIMap.GOVCOL).map(([g, c]) => `<span><i style="background:rgb(${c})"></i>${Civ.GOV_NAME[g]}</span>`).join('');
    else if (L === 'resources') html = Object.values(Civ.DEPOSITS).map(d => `<span><i style="background:${d.col}"></i>${d.name}${w.depKnown ? '' : ''}</span>`).join('') + '<span>dim = not discovered yet</span>';
    else if (L === 'food') html = '<span><i style="background:#e04a3c"></i>barren</span><span><i style="background:#d6c24a"></i>grazed</span><span><i style="background:#46d268"></i>lush</span><span>bright edge = farms</span>';
    else if (L === 'density') html = '<span>darker = emptier, orange = crowded</span>'; else if (L === 'traffic') html = '<span>blue = busy footpaths and roads</span>'; else if (L === 'homes') html = '<span>orange = houses</span>';
    key = L + html; if (key !== S.legendKey) { S.legendKey = key; $('legendKey').innerHTML = html; $('legendMap').textContent = 'Map: ' + (UIMap.layers.find(l => l[0] === L) || [])[1]; }
  }
  function setLayer(id) { UIMap.layer = id; $('layer').value = id; S.legendKey = ''; renderLegend(); }

  // ---------- nations, languages, wars (windows)
  function selectNation(id, focus) { S.natSel = id; const n = S.world.nations[id]; if (n && focus) UIMap.focus(n.capital.x + 0.5, n.capital.y + 0.5, 12); Win.open('nations'); renderNations(); }
  function foodBlock(n) {
    const w = S.world; if (!w.foodState) return ''; w.foodState(n); const P = Civ.FOOD_POLICIES, cap = w.grainCapacity(n), pol = P[n.ration] || P.free, fy = n.fsYear || {};
    const opt = (k, t) => `<option value="${k}"${(k === 'auto' ? !n.rationLock : n.rationLock && n.ration === k) ? ' selected' : ''}>${t}</option>`;
    return `<div class="kv" style="margin:4px 0"><span>grain</span>${bar(Math.min(1, n.grain / cap), '#e6c86a')}<span>${n.grain.toFixed(0)}/${cap}</span></div>
      <label>Policy ${n.rationLock ? '<span class="hint">(set by you)</span>' : '<span class="hint">(chosen by the ruler)</span>'}</label><select id="rationSel" data-n="${n.id}">${opt('auto', 'Let the ruler decide')}${opt('free', P.free.name)}${opt('fair', P.fair.name)}${opt('strict', P.strict.name)}</select>
      <div class="hint">${pol.name}: ${pol.desc}</div><div class="small" style="margin-top:4px">This year: <b>${fy.spoil ? fy.spoil.toFixed(0) : 0}</b> food spoiled · <b>${fy.ration ? fy.ration.toFixed(0) : 0}</b> rationed out · <b>${fy.tithe ? fy.tithe.toFixed(0) : 0}</b> levied · <b>${fy.requisition ? fy.requisition.toFixed(0) : 0}</b> requisitioned. Spoilage falls with pottery, granaries, salt and refrigeration.</div>`;
  }
  function renderNations() {
    const w = S.world, ns = w.nations.filter(Boolean).sort((a, b) => (b.alive - a.alive) || b.pop - a.pop); if (!S.natSel || !w.nations[S.natSel]) S.natSel = (ns.find(n => n.alive) || ns[0] || {}).id || 0;
    $('natTable').querySelector('tbody').innerHTML = ns.map(n => `<tr class="clk ${n.id === S.natSel ? 'sel' : ''}" data-n="${n.id}"><td><span class="swatch" style="background:${n.color}"></span></td><td><b>${n.name}</b>${n.alive ? '' : ' ☠'}</td><td>${Civ.GOV_NAME[n.gov]}<br><span class="hint">${n.alive ? w.rulerLabel(n) : 'fallen'}</span></td><td>${n.pop}</td><td>${n.alive ? pct(n.popularity) : '—'}</td><td>${n.alive ? w.soldiersOf(n) : 0}</td><td class="word" style="font-size:11px">${n.lang.name || '—'}</td></tr>`).join('');
  $('natDetail').addEventListener('change', e => { if (e.target.id !== 'rationSel') return; const n = S.world.nations[+e.target.dataset.n]; if (!n) return; if (e.target.value === 'auto') { n.rationLock = false; } else S.world.setRation(n, e.target.value, true); renderNations(); });
    const n = w.nations[S.natSel]; if (!n) return; const live = w.liveNations().filter(o => o.id !== n.id);
    const reigns = n.history.slice(-6).reverse().map(h => `<tr><td>${h.title} ${h.name}</td><td>${Civ.GOV_NAME[h.gov]}</td><td>Y${Math.floor(h.from)}–${Math.floor(h.to)}</td><td>${h.ended}</td></tr>`).join('');
    const wars = w.wars.filter(x => x.a === n.id || x.d === n.id).slice(-6).reverse().map(x => { const o = w.nations[x.a === n.id ? x.d : x.a]; return `<div class="small">${x.active ? '<span class="bad">⚔ ongoing</span>' : '🕊 ended Y' + Math.floor(x.end) + ' (' + x.how + (x.winner ? ', ' + (x.winner === n.id ? 'won' : 'lost') : '') + ')'}: ${x.a === n.id ? 'vs' : 'attacked by'} ${o.name} (${x.cause}) · ${x.loss[n.id]} soldiers lost</div>`; }).join('');
    const rel = live.map(o => `<tr><td><span class="swatch" style="background:${o.color}"></span>${o.name}</td><td>${w.atWar(n, o) ? '<span class="bad">at war</span>' : w.truceUntil(n, o) > w.year ? 'truce' : w.contact(n, o) ? 'border' : 'distant'}</td><td>tension ${((n.tension[o.id] || 0) * 100).toFixed(0)}%</td><td>words in common ${(w.languageSimilarity(n.id, o.id) * 100).toFixed(0)}%</td></tr>`).join('');
    $('natDetail').innerHTML = `<div class="sec"><span class="swatch" style="background:${n.color}"></span>${n.name} ${n.alive ? '' : '(fallen)'}</div><div class="small">${n.alive ? `${w.rulerLabel(n)} · ${Civ.GOV_NAME[n.gov]} · dynasty ${n.dynasty}${n.parent ? ' · broke away from ' + (w.nations[n.parent] || {}).name : ''}` : ''}</div>
      <div class="kv" style="margin:6px 0"><span>approval</span>${bar(n.popularity, '#5dffa0')}<span>${pct(n.popularity)}</span><span>unrest</span>${bar(Math.min(1, n.unrest), '#ff6b6b')}<span>${pct(Math.min(1, n.unrest))}</span><span>repression</span>${bar(n.repression, '#b98cff')}<span>${pct(n.repression)}</span><span>taxes</span>${bar(n.tax / 0.4, '#ffb347')}<span>${pct(n.tax)}</span><span>war weariness</span>${bar(n.weary, '#ff9a6b')}<span>${pct(n.weary)}</span></div>
      <div class="sec">Food <span class="hint">stores, spoilage and rationing</span></div>${foodBlock(n)}<div class="sec">Wonders</div><div class="small">${(n.wonders || []).map(x => `${x.name} (Y${x.year})`).join('<br>') || '<span class="dimtxt">none yet</span>'}</div><div class="sec">Rulers</div><table class="t"><tbody>${reigns || '<tr><td class="hint">no reign has ended yet</td></tr>'}</tbody></table><div class="sec">Relations</div><table class="t"><tbody>${rel || '<tr><td class="hint">no neighbours</td></tr>'}</tbody></table><div class="sec">Wars</div>${wars || '<div class="hint">no wars yet</div>'}`;
  }
  function renderLang() {
    const w = S.world, live = w.liveNations(), key = live.map(n => n.id).join(); if (S.dictKey !== key) { S.dictKey = key; const cur = $('dictNation').value; $('dictNation').innerHTML = '<option value="">All nations</option>' + live.map(n => `<option value="${n.id}">${n.name}</option>`).join(''); $('dictNation').value = cur; }
    const nid = $('dictNation').value ? +$('dictNation').value : undefined, d = w.dictionary(nid), st = w.stats[w.stats.length - 1] || {}; $('langHead').textContent = `· ${pct(nid ? w.languageAgreement(nid) : st.agree || 0)} agree · ${w.langStats.invented} words invented`;
    $('langNations').querySelector('tbody').innerHTML = live.map(n => `<tr class="clk" data-n="${n.id}"><td><span class="swatch" style="background:${n.color}"></span><b>${n.name}</b></td><td class="word" style="font-size:12px">${n.lang.name || '—'}</td><td class="word" style="font-size:12px">${n.lang.greet}</td><td>${pct(w.languageAgreement(n.id))}</td></tr>`).join('');
    $('dict').innerHTML = d.map(x => `<tr><td>${CICON[x.concept]} ${x.concept}</td><td class="word">${x.text}</td><td>${x.word ? pct(x.share) : '—'}</td><td>${x.variants}</td><td>${x.word ? `<button data-w="${x.word.join(',')}" style="padding:1px 7px">▶</button>` : ''}</td></tr>`).join('');
    const dots = []; w.talks.slice(-40).forEach((t, k, arr) => { for (const ph of t.w) { const v = Civ.phoneme(ph); dots.push({ p: v.p, f1: v.f1, f2: v.f2, age: (k + 1) / arr.length }); } }); Viz.drawVowelChart($('vowel'), dots);
    $('convs').innerHTML = w.talks.slice(-14).reverse().map(t => `<div style="padding:2px 0;border-bottom:1px solid var(--line)">${t.an} → ${t.bn}: <span class="word" style="font-size:12px">${t.word}</span> <span class="hint">(${CICON[t.c]} ${t.c})</span> <span style="color:${t.ok ? '#5dffa0' : '#ff9a6b'}">${t.ok ? '✓' : '✗'}${t.hint ? ' ➜' : ''}</span> <button data-w="${t.w.join(',')}" style="padding:0 5px;font-size:10px">▶</button></div>`).join('') || '<div class="hint">No one has spoken yet.</div>';
  }
  function renderWars() {
    const w = S.world, ws = w.wars.slice().sort((a, b) => (b.active - a.active) || b.start - a.start).slice(0, 10);
    $('warList').innerHTML = ws.map(x => `<div style="padding:2px 0;border-bottom:1px solid var(--line)">${x.active ? '<span class="bad">⚔</span>' : '🕊'} <b>${w.nations[x.a].name}</b> vs <b>${w.nations[x.d].name}</b> <span class="hint">(${x.cause}, Y${Math.floor(x.start)}${x.active ? '' : '–' + Math.floor(x.end) + ', ' + x.how})</span><br><span class="hint">${x.battles} battles · ${x.loss[x.a] + x.loss[x.d]} soldiers dead · ${x.captured} settlements changed hands</span></div>`).join('') || '<div class="hint">No wars so far.</div>';
  }

  // ---------- tools: export, library, CSV, notable people
  const download = (text, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = name; a.click(); };
  function refreshIO() { const b = S.sel && S.sel.brain; $('io').value = !b ? 'Select a person on the map first.' : S.ioTab === 'json' ? G.makeBrainJson(b) : G.makeGameCode(b, { in: Civ.INPUT_NAMES, out: Civ.OUTPUT_NAMES }); }
  let lib = []; try { lib = JSON.parse(localStorage.getItem('nn_lib_v3') || '[]'); } catch (e) { lib = []; }
  const saveLib = () => { try { localStorage.setItem('nn_lib_v3', JSON.stringify(lib)); } catch (e) { alert('Library full: delete some brains.'); } };
  function renderLib() { $('lib').innerHTML = lib.map((b, i) => `<div class="lib-row"><b title="${b.note}">${b.name}</b><button data-a="seed" data-i="${i}">New world</button><button data-a="dl" data-i="${i}">⬇</button><button data-a="del" data-i="${i}">✕</button></div>`).join('') || '<div class="hint">Nothing saved yet. Select a person, then Save.</div>'; }
  function selectPerson(p, focus) { S.sel = p; UIMap.sel = p; Win.open('person'); if (focus) UIMap.focus(p.x + 0.5, p.y + 0.5, 14); renderPerson(); }
  function renderNotables() {
    const w = S.world, ps = w.people, top = (f, n = 3) => ps.slice().sort((a, b) => f(b) - f(a)).slice(0, n), chip = p => `<a href="#" data-pid="${p.id}" style="color:#8fb4ff">${p.name}</a> <span class="hint">${(w.nations[p.nation] || {}).name || ''}</span>`;
    const rulers = w.liveNations().filter(n => n.ruler).map(n => `<div>${w.rulerLabel(n)} <span class="hint">of ${n.name}</span> · <a href="#" data-pid="${n.ruler.id}" style="color:#8fb4ff">inspect</a></div>`).join('');
    const greats = (w.greats || []).slice(-8).reverse().map(g => `<div>${g.name} <span class="hint">${g.kind} of ${g.nation} · Y${g.year}</span></div>`).join(''), wonders = w.liveNations().flatMap(n => (n.wonders || []).map(x => `<div>${x.name} <span class="hint">Y${x.year}</span></div>`)).join('');
    $('notables').innerHTML = `<div class="hint">Wonders</div>${wonders || '<div class="hint">none yet</div>'}<div class="hint" style="margin-top:6px">Great people</div>${greats || '<div class="hint">none yet</div>'}<div class="hint" style="margin-top:6px">Rulers</div>${rulers}<div class="hint" style="margin-top:6px">Oldest</div>${top(p => p.ageT).map(p => `<div>${chip(p)} · ${(p.ageT / Civ.YEAR).toFixed(0)}y</div>`).join('')}<div class="hint" style="margin-top:6px">Most children</div>${top(p => p.kids).map(p => `<div>${chip(p)} · ${p.kids}</div>`).join('')}<div class="hint" style="margin-top:6px">Richest</div>${top(p => p.coin).map(p => `<div>${chip(p)} · ${p.coin.toFixed(0)}c</div>`).join('')}<div class="hint" style="margin-top:6px">Most wanted (crimes)</div>${top(p => p.crimes).filter(p => p.crimes).map(p => `<div>${chip(p)} · ${p.crimes}</div>`).join('') || '<div class="hint">none</div>'}`;
  }

  function renderPanels(force) {
    renderTime(); renderTip(); renderChronicle(); renderLegend(); const w = S.world, open = id => force || Win.isOpen(id); if (open('place')) renderLoc();
    if (open('person')) renderPerson(); if (open('lang')) renderLang(); if (open('econ')) renderEcon(); if (open('infra')) renderInfra(); if (open('soc')) { renderSoc(); renderWars(); } if (open('news')) renderLog();
    if (open('charts')) renderCommon(); if (open('nations')) renderNations(); if (open('tools')) { renderNotables(); renderLib(); }
    if (!w.people.length) { $('banner').style.display = 'flex'; $('bannerText').textContent = `Humanity went extinct in year ${Math.floor(w.year)} (${Civ.ERAS[w.era].name})`; }
  }

  // ---------- loop
  function stepWorld(budgetMs) {
    const w = S.world, t0 = performance.now(), sp = speedNow(); S.acc += sp; const n = Math.floor(S.acc); S.acc -= n;
    for (let i = 0; i < n && w.people.length; i++) { w.step(); if (performance.now() - t0 > budgetMs) { S.acc = 0; break; } }
  }
  function frame(t) {
    const dt = Math.min(100, t - S.lastFrame); S.lastFrame = t; const w = S.world;
    UIMap.step(dt / 1000); const M = S.mode, eng = M === 'peasant' ? G.Peasant : M === 'god' ? G.GodKing : null;
    if (M === 'menu') { if (G.Menu) G.Menu.frame(dt, t); if (w.people.length) stepWorld(10); UIMap.sel = null; UIMap.render(t, dt, speedNow()); requestAnimationFrame(frame); return; }
    if (eng && eng.active) eng.frame(dt, t); else if (!S.paused && w.people.length) stepWorld(16);
    UIMap.sel = S.sel; UIMap.render(t, dt, speedNow()); flushToasts(t); listenTick(t);
    if (S.frame++ % 6 === 0) { renderPanels(); const now = performance.now(); if (now - S.rateT > 1000) { const r = (w.year - S.rateY) / ((now - S.rateT) / 1000); S.rateY = w.year; S.rateT = now; $('rate').textContent = S.paused ? 'paused' : `${r.toFixed(2)} yr/s · ${dayRate().toFixed(1)} days/s`; } }
    requestAnimationFrame(frame);
  }

  // ---------- input
  UIMap.onHover = () => renderTip();
  UIMap.onClick = (x, y) => {
    if (S.mode === 'god' && G.GodKing.onMapClick(x, y)) return; if (S.mode === 'peasant' || S.mode === 'menu') return;
    const w = S.world, s = UIMap.cam.s, tx = Math.floor(x), ty = Math.floor(y);
    if (S.tool === 'bloom') { w.bloom(tx, ty, 7); w.log('A blessing makes the land bloom', 'first'); return; }
    if (S.tool === 'food') { w.bloom(tx, ty, 2); w.log('Food is scattered over the land', 'first'); return; }
    if (S.tool === 'plague') { w.plague(tx, ty, 'A plague is unleashed'); return; }
    if (S.tool === 'meteor') { w.meteor(tx, ty, 5); w.log('A meteor strikes the land', 'bad'); return; }
    let best = null, bd = Math.max(1.0, 9 / s); for (const q of w.people) { const d = Math.hypot(q.x + 0.5 - x, q.y + 0.5 - y); if (d < bd) { bd = d; best = q; } }
    if (best) { selectPerson(best, false); S.pin = { x: tx, y: ty }; }
    else { S.pin = S.pin && S.pin.x === tx && S.pin.y === ty ? null : { x: tx, y: ty }; }
    const nid = w.owner[ty * Civ.W + tx]; if (nid) S.natSel = nid; if (!best) { if (S.pin) Win.open('place'); else if (Win.isOpen('place')) Win.close('place'); } renderPanels(true);
  };
  const spd = () => { S.speedIdx = +$('speed').value; const sp = SPEEDS[S.speedIdx], dps = sp * 60 / TPD; $('speedV').textContent = sp + ' ticks/frame · ' + (dps >= 1 ? dps.toFixed(dps < 10 ? 1 : 0) + ' days/s' : '1 day = ' + (1 / dps).toFixed(0) + ' s'); $('spLabel').textContent = '×' + sp; };
  function setSpeed(d) { $('speed').value = Math.max(0, Math.min(SPEEDS.length - 1, +$('speed').value + d)); spd(); }
  function togglePause() { S.paused = !S.paused; $('play').textContent = S.paused ? 'Resume' : 'Pause'; }
  $('speed').max = SPEEDS.length - 1; $('speed').value = S.speedIdx; $('speed').oninput = spd; spd(); $('spSlow').onclick = () => setSpeed(-1); $('spFast').onclick = () => setSpeed(1); $('play').onclick = togglePause;
  $('plusDay').onclick = () => { const w = S.world, t0 = w.tick; while (w.tick < t0 + TPD && w.people.length) w.step(); };
  $('plusYear').onclick = () => { const w = S.world, t0 = w.tick; while (w.tick < t0 + Civ.YEAR && w.people.length) w.step(); };
  $('fitBtn').onclick = () => UIMap.fit(); const toggleHud = () => document.body.classList.toggle('nohud'); $('hudBtn').onclick = toggleHud;
  $('layer').innerHTML = UIMap.layers.map(l => `<option value="${l[0]}">${l[1]}</option>`).join(''); $('layer').onchange = () => setLayer($('layer').value);
  $('scenario').innerHTML = Object.entries(SCENARIOS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
  $('scenario').onchange = () => { S.scenario = $('scenario').value; const sc = SCENARIOS[S.scenario]; $('nats').value = sc.nations; $('natsV').textContent = sc.nations; $('scenarioDesc').textContent = sc.desc; };
  $('nats').oninput = () => { $('natsV').textContent = $('nats').value; }; $('seed').oninput = () => { $('seedV').textContent = ''; }; $('scenario').onchange(); $('seed').oninput();
  const WG = G.WorldGen; if (WG) {                                                         // world generator controls
    $('mapType').innerHTML = Object.entries(WG.TYPES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
    $('mapType').onchange = () => { const t = WG.TYPES[$('mapType').value]; $('water').value = Math.round(t.water * 100); $('waterV').textContent = $('water').value + '%'; $('mapDesc').textContent = t.desc; };
    $('water').oninput = () => { $('waterV').textContent = $('water').value + '%'; }; $('mapType').onchange();
  }
  $('dice').onclick = () => { $('seed').value = 1 + Math.floor(Math.random() * 99999); newWorld(); };
  $('detail').onchange = () => UIMap.setDetail($('detail').value);
  $('newWorld').onclick = $('again').onclick = () => newWorld();
  document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { S.tool = b.dataset.tool; document.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x === b)); UIMap.canvas.style.cursor = S.tool === 'inspect' ? '' : 'crosshair'; });
  $('drought').onclick = () => { S.world.drought = 150; S.world.log('The gods send a drought', 'bad'); }; $('migrants').onclick = () => { S.world.migrants(10); S.world.log('Ten migrants arrive', 'pop'); };
  $('nightOn').onchange = () => { S.night = $('nightOn').checked; }; $('bubbles').onchange = () => { S.bubbles = $('bubbles').checked; };
  $('hearOn').onchange = () => { if ($('hearOn').checked) ensureSynth(); else if (S.synth) S.synth.silence(); };
  document.addEventListener('click', e => { const b = e.target.closest('button[data-w]'); if (b) playWord(b.dataset.w.split(',').map(Number)); const a = e.target.closest('a[data-pid]'); if (a) { e.preventDefault(); const p = S.world.byId.get(+a.dataset.pid); if (p) selectPerson(p, true); } });
  $('natTable').addEventListener('click', e => { const tr = e.target.closest('tr[data-n]'); if (tr) selectNation(+tr.dataset.n, true); });
  $('langNations').addEventListener('click', e => { const tr = e.target.closest('tr[data-n]'); if (tr) { $('dictNation').value = tr.dataset.n; renderLang(); } }); $('dictNation').onchange = renderLang;
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b)); S.ioTab = b.dataset.t; refreshIO(); });
  $('copy').onclick = () => { $('io').select(); document.execCommand('copy'); };
  $('download').onclick = () => download($('io').value, S.ioTab === 'code' ? 'npc-brain.js' : 'npc-brain.json');
  $('load').onclick = () => { try { const j = JSON.parse($('io').value); if (!j.weights || j.nIn !== Civ.N_IN || j.nOut !== Civ.N_OUT) throw 0; newWorld({ brainJson: j }); } catch (e) { alert('Paste Brain JSON exported from this version (' + Civ.N_IN + ' inputs, ' + Civ.N_OUT + ' outputs).'); } };
  $('libSave').onclick = () => { const p = S.sel; if (!p) { alert('Select a person on the map first.'); return; } lib.push({ name: $('libName').value.trim() || `${p.name} (gen ${p.gen})`, note: `${p.name}, generation ${p.gen}, ${(w => (w.nations[p.nation] || {}).name)(S.world)}`, brain: p.brain.toJSON() }); $('libName').value = ''; saveLib(); renderLib(); };
  $('lib').addEventListener('click', e => { const bt = e.target.closest('button'); if (!bt) return; const i = +bt.dataset.i, b = lib[i]; if (bt.dataset.a === 'del') { lib.splice(i, 1); saveLib(); renderLib(); } else if (bt.dataset.a === 'seed') newWorld({ brainJson: b.brain }); else if (bt.dataset.a === 'dl') download(JSON.stringify(b.brain), b.name.replace(/\W+/g, '_') + '.json'); });
  $('csv').onclick = () => { const h = S.world.stats; if (!h.length) return; const keys = ['year', 'pop', 'houses', 'farms', 'K', 'era', 'nations', 'wars', 'dicts', 'str', 'int', 'hard', 'fert', 'gen', 'age', 'joy', 'stress', 'anger', 'sick', 'crimes', 'arrests', 'coin', 'gini', 'treasury', 'gdp', 'agree', 'vocab', 'infra', 'inventions', 'roads']; download(keys.join(',') + '\n' + h.map(r => keys.map(k => typeof r[k] === 'number' ? +r[k].toFixed(4) : (r[k] ?? '')).join(',')).join('\n'), 'living-world-history.csv'); };
  const DRAWER_KEYS = { g: 'world', n: 'nations', p: 'person', l: 'lang', e: 'econ', r: 'infra', o: 'soc', j: 'news', c: 'charts', t: 'tools' };
  window.addEventListener('keydown', e => {
    const t = (e.target || {}).tagName; if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return; const k = e.key; if (S.mode !== 'idle') { if (!(S.mode === 'god' && 'fFhH'.indexOf(k) >= 0)) return; }
    if (k >= '1' && k <= '9') setLayer(UIMap.layers[+k - 1][0]); else if (k === ' ') { e.preventDefault(); togglePause(); } else if (k === '.' || k === '>') setSpeed(1); else if (k === ',' || k === '<') setSpeed(-1);
    else if (k === 'f' || k === 'F') UIMap.fit(); else if (k === 'h' || k === 'H') toggleHud(); else if (k === 'Escape') { if (Win.cur || S.pin || S.sel) e.preventDefault(); if (Win.cur) Win.close(); else { S.pin = null; S.sel = null; UIMap.sel = null; } $('help').classList.remove('on'); }
    else if (k === '?') $('help').classList.toggle('on'); else if (DRAWER_KEYS[k.toLowerCase()] && !e.ctrlKey && !e.metaKey && !e.altKey) Win.toggle(DRAWER_KEYS[k.toLowerCase()]);
  });

  // ---------- windows
  document.querySelectorAll('#sources section').forEach(sec => Win.make(sec.dataset.win, sec.dataset.title, sec, { w: +sec.dataset.w }));
  document.querySelectorAll('#rail button').forEach(b => b.onclick = () => Win.toggle(b.dataset.win)); $('ticker').onclick = () => Win.open('news'); $('helpBtn').onclick = () => $('help').classList.toggle('on'); Win.onOpen = id => { renderPanels(true); if (id === 'tools') refreshIO(); };
  // panels re-render every few frames: skip writes that would not change anything, so buttons and rows are never replaced under the cursor
  { const d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML'); document.querySelectorAll('#drawerBody [id]').forEach(el => Object.defineProperty(el, 'innerHTML', { get() { return d.get.call(this); }, set(v) { v = String(v); if (this.__h !== v) { this.__h = v; d.set.call(this, v); } }, configurable: true })); }
  UIMap.init($('map'), S); (G.Kernels ? G.Kernels.ready : Promise.resolve()).then(() => {
    newWorld(); const q = new URLSearchParams(location.search).get('mode');
    if (G.Menu) { G.Menu.init(G.__world); if (q === 'idle') { document.body.classList.remove('menu-mode'); S.mode = 'idle'; } else G.Menu.enter(true); } else { document.body.classList.remove('menu-mode'); S.mode = 'idle'; }
    requestAnimationFrame(frame);
  });   // the Rust kernels compile asynchronously in browsers
  G.__world = { S, newWorld, renderPanels, playWord, UIMap, Win, SCENARIOS, selectPerson, SPEEDS, stepWorld, speedNow, setLayer, Civ, toastText: text => showToast({ head: 'Living World', lines: [{ icon: '✨', kind: 'first', text }], kind: '' }) };
})(window);
