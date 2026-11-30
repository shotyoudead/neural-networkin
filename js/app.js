(function (G) {
  const { Sim, Evolution, Evo, Viz } = G, $ = id => document.getElementById(id);
  const cfg = Object.assign({}, Evo.DEFAULTS);
  const opts = { comms: true, seed: 1, ticks: 1200, rewards: undefined };
  let evo, world, sel = null, follow = true, paused = false, speed = 4, tab = 'json', frame = 0, runs = [];
  let ep = 0, accFits = null, accSum = null;
  try { runs = JSON.parse(localStorage.getItem('nn_runs') || '[]'); } catch (e) { runs = []; }

  Object.entries(Sim.TASKS).forEach(([k, t]) => {
    $('task').add(new Option(t.name, k));
    $('cases').insertAdjacentHTML('beforeend', `<label class="chk" style="margin:3px 0"><input type="checkbox" data-case="${k}" ${['forage', 'coop', 'evade'].includes(k) ? 'checked' : ''}><span>${t.name}</span></label>`);
  });
  // ---- live parameter sliders (write straight into the evolution config)
  const sliders = [
    ['speed', 'speedV', v => { speed = +v; return v + '×'; }], ['pop', 'popV', v => v], ['ticks', 'ticksV', v => v + ' ticks'],
    ['mr', 'mrV', v => { cfg.mutRate = v / 100; return v + '%'; }], ['ms', 'msV', v => { cfg.mutStr = v / 100; if (evo) evo.str = v / 100; return (v / 100).toFixed(2); }],
    ['el', 'elV', v => { cfg.elite = v / 100; return v + '%'; }], ['every', 'everyV', v => v + ' gens'],
    ['episodes', 'epV', v => { cfg.episodes = +v; return v; }], ['tourn', 'tournV', v => { cfg.tourn = +v; return v; }],
    ['xover', 'xoverV', v => { cfg.xover = v / 100; return v + '%'; }], ['imm', 'immV', v => { cfg.immigrants = v / 100; return v + '%'; }],
    ['decay', 'decayV', v => { cfg.decay = v / 100; return v >= 100 ? 'off' : (v / 100).toFixed(2); }]];
  function setSlider(i, val) { $(i).value = val; $(i).dispatchEvent(new Event('input')); }
  sliders.forEach(([i, o, f]) => { const upd = () => { $(o).textContent = f($(i).value); }; $(i).addEventListener('input', upd); upd(); });
  $('adaptive').onchange = () => { cfg.adaptive = $('adaptive').checked; };

  // ---- reward editor
  const rwRows = Object.entries(Sim.REWARD_INFO).map(([k, [label, min, max, step]]) =>
    `<label>${label} <span class="v" id="rw_${k}V"></span></label><input type="range" data-rw="${k}" min="${min}" max="${max}" step="${step}">`).join('');
  $('rewards').innerHTML = rwRows;
  function rewardValues() { const o = {}; document.querySelectorAll('[data-rw]').forEach(el => o[el.dataset.rw] = +el.value); return o; }
  function syncRewards() {
    const custom = $('customRw').checked, task = world ? world.taskId : plan().cases[0], d = Sim.rewardsFor(task);
    document.querySelectorAll('[data-rw]').forEach(el => { if (!custom) el.value = d[el.dataset.rw]; el.disabled = !custom; $('rw_' + el.dataset.rw + 'V').textContent = (+el.value).toString(); });
    opts.rewards = custom ? rewardValues() : undefined; $('rwState').textContent = custom ? 'custom' : 'case defaults';
  }
  document.querySelectorAll('[data-rw]').forEach(el => el.addEventListener('input', syncRewards));
  $('customRw').onchange = syncRewards;

  // ---- plan (single / loop / mix)
  function plan() {
    const mode = $('mode').value;
    if (mode === 'single') return { mode, cases: [$('task').value], every: 1 };
    const cases = [...document.querySelectorAll('[data-case]')].filter(c => c.checked).map(c => c.dataset.case);
    return { mode, cases: cases.length ? cases : ['forage'], every: +$('every').value };
  }
  $('mode').onchange = () => { const m = $('mode').value; $('singleBox').style.display = m === 'single' ? '' : 'none'; $('loopBox').style.display = m === 'single' ? 'none' : ''; restart(); };
  document.querySelectorAll('[data-case]').forEach(c => c.onchange = () => { if (world && world.tick === 0) newWorld(); });

  function parseHidden() {
    const h = $('hidden').value.split(',').map(s => parseInt(s, 10)).filter(n => n >= 1 && n <= 32).slice(0, 3);
    return h.length ? h : [8];
  }
  function logRun() {
    if (!evo || !evo.history.length) return;
    const h = evo.history, last = h.slice(-5), avg = k => last.reduce((a, b) => a + b[k], 0) / last.length, p = plan();
    const name = p.mode === 'single' ? Sim.TASKS[p.cases[0]].name : (p.mode === 'loop' ? 'Loop(' : p.mode === 'seq' ? 'Seq(' : 'Mix(') + p.cases.length + ')';
    runs.push({ label: `${name} [${cfg.hidden}]${cfg.recurrent ? 'R' : ''}${opts.comms ? '' : ' mute'}${opts.rewards ? ' rw*' : ''}`, gens: h.length, best: evo.bestFit, score: avg('score'), corr: avg('info') });
    runs = runs.slice(-12); localStorage.setItem('nn_runs', JSON.stringify(runs));
  }
  function restart(seedJson) {
    logRun();
    cfg.hidden = parseHidden(); cfg.recurrent = $('recurrent').checked; cfg.quiet = $('quiet').checked; cfg.pop = +$('pop').value; opts.ticks = +$('ticks').value; $('hidden').value = cfg.hidden.join(',');
    evo = new Evolution(cfg); evo.cfg = cfg; evo.str = cfg.mutStr;
    if (seedJson) { evo.seed(seedJson); $('hidden').value = cfg.hidden.join(','); $('recurrent').checked = cfg.recurrent; }
    ep = 0; accFits = null; accSum = null; newWorld(); renderRuns(); refreshExport();
  }
  function newWorld() {
    const task = Evo.caseFor(plan(), evo.gen);
    opts.seed = evo.gen * 7919 + ep * 104729 + 13;
    evo.pop.forEach(b => b.reset());
    world = new Sim.World(task, evo.pop, opts); sel = null;
    $('taskDesc').textContent = Sim.TASKS[task].desc; syncRewards();
  }
  function endEpisode() {
    const S = world.summarize(), n = world.agents.length, E = cfg.episodes;
    accFits = accFits || new Array(n).fill(0); accSum = accSum || {};
    world.agents.forEach((a, i) => accFits[i] += world.fitnessOf(a) / E);
    for (const k of ['food', 'hits', 'signalCorr', 'cohesion', 'comms', 'score', 'survival', 'info', 'vocab']) accSum[k] = (accSum[k] || 0) + S[k] / E;
    ep++;
    if (ep >= E) { evo.advance(accFits, accSum, world.taskId); ep = 0; accFits = null; accSum = null; refreshExport(); }
    newWorld();
  }
  function best() { return world.agents.reduce((b, a) => (!b || world.fitnessOf(a) > world.fitnessOf(b) ? a : b), null); }

  function refreshExport() {
    const b = evo.best || (world && best() && best().brain); if (!b) return;
    $('io').value = tab === 'json' ? JSON.stringify(b.toJSON()) : G.makeGameCode(b);
  }
  function renderRuns() {
    $('runs').querySelector('tbody').innerHTML = runs.map((r, i) => `<tr><td>${i + 1}. ${r.label}</td><td>${r.gens}</td><td>${r.best.toFixed(0)}</td><td>${(r.score ?? r.food ?? 0).toFixed(1)}</td><td>${r.corr.toFixed(2)}</td></tr>`).join('') || '<tr><td colspan="5" style="color:var(--mut)">No finished runs yet</td></tr>';
  }
  function renderFindings() {
    const L = G.LABDATA; if (!L) return;
    $('findings').innerHTML = `<div style="margin-bottom:6px">${L.summary}</div>` + L.sections.map(s => `<div style="margin:8px 0 3px;color:var(--tx);font-weight:600">${s.title}</div><div style="margin-bottom:3px">${s.note || ''}</div>
      <table><thead><tr>${s.head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${s.rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('');
  }
  function renderStats() {
    const h = evo.history, l = h[h.length - 1], alive = world.agents.filter(a => a.alive).length;
    const live = Math.max(...world.agents.map(a => world.fitnessOf(a)));
    const cards = [['Generation', evo.gen, `tick ${world.tick}/${world.maxTicks}` + (cfg.episodes > 1 ? ` · ep ${ep + 1}/${cfg.episodes}` : '')], ['Case', Sim.TASKS[world.taskId].name, plan().mode],
      ['Best ever', evo.bestFit > -1e9 ? evo.bestFit.toFixed(1) : '–', 'fitness'], ['This gen (live)', live.toFixed(1), `${alive}/${world.agents.length} alive`],
      ['Case score', l ? l.score.toFixed(2) : '–', 'food − hits (+cohesion)'], ['Voice info', l ? l.info.toFixed(2) + ' bit' : '–', 'what voice tells about "I see food"'],
      ['Cohesion', l ? l.cohesion.toFixed(0) + 'px' : '–', 'avg dist to nearest ally'], ['Vocabulary', l ? l.vocab.toFixed(2) + ' bit' : '–', `phoneme entropy · σ ${evo.str.toFixed(2)}`]];
    $('stats').innerHTML = cards.map(c => `<div class="stat"><div class="k">${c[0]}</div><div class="n" style="${String(c[1]).length > 8 ? 'font-size:14px;line-height:25px' : ''}">${c[1]}</div><div class="h">${c[2]}</div></div>`).join('');
    Viz.drawChart($('chFit'), [{ data: h.map(x => x.best), color: '#5dffa0' }, { data: h.map(x => x.avg), color: '#6ea0ff' }, { data: h.map(x => x.worst), color: '#ff6b6b' }]);
    Viz.drawChart($('chBeh'), [{ data: h.map(x => x.score), color: '#ffb347' }, { data: h.map(x => x.info * 10), color: '#b98cff' }, { data: h.map(x => x.vocab), color: '#6ea0ff' }]);
  }
  function renderOuts() {
    if (!sel) return;
    $('selName').textContent = '#' + sel.id + (sel.alive ? '' : ' (dead)');
    $('outs').innerHTML = Sim.OUTPUT_NAMES.map((n, i) => { const v = sel.out[i] || 0, w = Math.abs(v) * 50;
      return `<span>${n}</span><div class="bar"><b style="left:${v < 0 ? 50 - w : 50}%;width:${w}%;background:${v >= 0 ? '#5dffa0' : '#ff6b6b'}"></b></div><span>${v.toFixed(2)}</span>`; }).join(''); }

  // ---- voice lab state
  let synth = null, vhist = [], vhistFor = null, vpoints = [];
  $('hearVoice').onchange = () => { if ($('hearVoice').checked) { try { synth = synth || new G.VoiceSynth(); synth.resume(); } catch (e) { $('hearVoice').checked = false; alert('Audio not available in this browser.'); } } else if (synth) synth.silence(); };
  function voiceTick() {
    if (sel !== vhistFor) { vhist = []; vhistFor = sel; }
    if (sel) { vhist.push(Object.assign({}, sel.voice)); if (vhist.length > 240) vhist.shift(); }
    if (frame % 2 === 0) for (const a of world.agents) if (a.alive && a.voice.v > 0.25) vpoints.push({ p: a.voice.p, v: a.voice.v, f1: a.voice.f1, f2: a.voice.f2, age: 1 });
    vpoints.forEach(q => q.age -= 0.012); vpoints = vpoints.filter(q => q.age > 0); if (vpoints.length > 700) vpoints.splice(0, vpoints.length - 700);
    if (synth && $('hearVoice').checked && sel && sel.alive && !paused) synth.set(sel.voice); else if (synth) synth.silence();
  }

  function loop() {
    if (!paused) for (let i = 0; i < speed; i++) { world.step(); if (world.done) { endEpisode(); break; } }
    if (follow || !sel) sel = best();
    Viz.drawArena($('arena'), world, sel, $('rays').checked);
    Viz.drawNetwork($('net'), sel && sel.brain);
    $('hud').textContent = `gen ${evo.gen} · tick ${world.tick}/${world.maxTicks} · ${Sim.TASKS[world.taskId].name}`;
    voiceTick(); Viz.drawVowelSpace($('vowel'), vpoints); Viz.drawVoiceTrace($('trace'), vhist);
    if (frame++ % 8 === 0) { renderStats(); renderOuts(); renderLeaderboard(); }
    requestAnimationFrame(loop);
  }
  function skipGen() { const g0 = evo.gen; let guard = 0; while (evo.gen === g0 && guard++ < 50) { while (!world.done) world.step(); endEpisode(); } }

  $('arena').addEventListener('click', e => {
    const r = e.target.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * world.W, y = (e.clientY - r.top) / r.height * world.H;
    if (tool === 'food') return world.addFood(x, y, false);
    if (tool === 'heavy') return world.addFood(x, y, true);
    if (tool === 'hazard') return world.addHazard(x, y, false);
    if (tool === 'wolf') return world.addHazard(x, y, true);
    if (tool === 'erase') return world.eraseNear(x, y);
    let b = null, bd = 1e9; for (const a of world.agents) { const d = Math.hypot(a.x - x, a.y - y); if (d < bd) { bd = d; b = a; } }
    if (b && bd < 40) { sel = b; follow = false; }
  });
  $('follow').onclick = () => { follow = true; };
  $('play').onclick = () => { paused = !paused; $('play').textContent = paused ? 'Resume' : 'Pause'; };
  $('skip').onclick = skipGen;
  $('skip10').onclick = () => { for (let i = 0; i < 10; i++) skipGen(); };
  $('reset').onclick = () => restart();
  $('task').onchange = () => restart();
  $('comms').onchange = () => { opts.comms = $('comms').checked; };
  $('clearRuns').onclick = () => { runs = []; localStorage.removeItem('nn_runs'); renderRuns(); };
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b)); tab = b.dataset.t; refreshExport(); });
  $('copy').onclick = () => { $('io').select(); document.execCommand('copy'); };
  $('download').onclick = () => {
    const a = document.createElement('a'), code = tab === 'code';
    a.href = URL.createObjectURL(new Blob([$('io').value], { type: 'text/plain' })); a.download = code ? 'npc-brain.js' : 'npc-brain.json'; a.click();
  };
  $('load').onclick = () => {
    try { const j = JSON.parse($('io').value); if (!j.weights || !j.nIn) throw 0; restart(j); }
    catch (e) { alert('Paste Brain JSON exported from this version (23 inputs / 7 outputs) to load it as a seed.'); }
  };


  // ================= sandbox tools =================
  let tool = 'inspect';
  function setTool(t) { tool = t; document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t)); $('arena').style.cursor = t === 'inspect' ? 'crosshair' : 'copy'; }
  document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
  $('clearWorld').onclick = () => { world.hazards.length = 0; };
  window.addEventListener('keydown', e => {
    const ae = document.activeElement; if (ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || (ae.tagName === 'INPUT' && (ae.type === 'text' || ae.type === 'number')))) return;
    const k = e.key; if (k >= '1' && k <= '6') setTool(['inspect', 'food', 'heavy', 'hazard', 'wolf', 'erase'][k - 1]);
    else if (k === ' ') { e.preventDefault(); $('play').click(); } else if (k === 'n' || k === 'N') skipGen();
  });

  // ================= presets =================
  const PRESETS = {
    quick: ['Quick start: Forage', { mode: 'single', task: 'forage' }],
    pack: ['Cooperative pack (Cooperate)', { mode: 'single', task: 'coop' }],
    wolves: ['Survive the wolves (Hunted)', { mode: 'single', task: 'hunted', rewards: { hit: 0.2, life: 0.006 } }],
    swarm: ['Swarm (Flock, cohesion reward)', { mode: 'single', task: 'flock', rewards: { cohere: 0.04 } }],
    voice: ['Voice bootstrap (taught → free Lookout)', { mode: 'seq', cases: ['lookoutTaught', 'lookout'], every: 40, quiet: true }],
    curr: ['Generalist curriculum (loop 5 cases)', { mode: 'loop', cases: ['forage', 'evade', 'coop', 'flock', 'hunted'], every: 4 }],
  };
  Object.entries(PRESETS).forEach(([k, v]) => $('preset').add(new Option(v[0], k)));
  $('preset').onchange = () => {
    const p = PRESETS[$('preset').value]; if (!p) return; const o = p[1];
    $('mode').value = o.mode; $('singleBox').style.display = o.mode === 'single' ? '' : 'none'; $('loopBox').style.display = o.mode === 'single' ? 'none' : '';
    if (o.task) $('task').value = o.task;
    if (o.cases) { document.querySelectorAll('[data-case]').forEach(c => { c.checked = o.cases.includes(c.dataset.case); }); setSlider('every', o.every); }
    $('quiet').checked = !!o.quiet; $('customRw').checked = !!o.rewards;
    if (o.rewards) document.querySelectorAll('[data-rw]').forEach(el => { if (o.rewards[el.dataset.rw] !== undefined) el.value = o.rewards[el.dataset.rw]; });
    restart();
    if (o.rewards) { $('customRw').checked = true; document.querySelectorAll('[data-rw]').forEach(el => { if (o.rewards[el.dataset.rw] !== undefined) el.value = o.rewards[el.dataset.rw]; }); syncRewards(); }
    $('preset').value = '';
  };

  // ================= leaderboard =================
  function renderLeaderboard() {
    const rows = world.agents.map(a => [a, world.fitnessOf(a)]).sort((a, b) => b[1] - a[1]).slice(0, 8);
    $('lb').querySelector('tbody').innerHTML = rows.map(([a, f]) => `<tr class="clk ${a === sel ? 'sel' : ''}" data-id="${a.id}"><td>#${a.id}${a.alive ? '' : ' ☠'}</td><td>${f.toFixed(1)}</td><td>${a.food}</td><td>${(a.energy * 100).toFixed(0)}%</td><td>${a.blind ? 'blind' : world.task.lookout ? 'scout' : '–'}</td></tr>`).join('');
  }
  $('lb').addEventListener('click', e => { const tr = e.target.closest('tr[data-id]'); if (!tr) return; sel = world.agents[+tr.dataset.id]; follow = false; });

  // ================= brain library =================
  let lib = []; try { lib = JSON.parse(localStorage.getItem('nn_lib_v2') || '[]'); } catch (e) { lib = []; }
  function saveLib() { try { localStorage.setItem('nn_lib_v2', JSON.stringify(lib)); } catch (e) { alert('Library full — delete some brains.'); } }
  function renderLib() {
    $('lib').innerHTML = lib.map((b, i) => `<div class="lib-row"><b title="${b.task} · ${b.date}">${b.name}</b><span class="hint">${b.fit.toFixed(0)}</span><button data-a="seed" data-i="${i}">Seed</button><button data-a="dl" data-i="${i}">⬇</button><button data-a="del" data-i="${i}">✕</button></div>`).join('') || '<div class="hint">Nothing saved yet. Save the best brain of a run to reuse or export it later.</div>';
  }
  $('libSave').onclick = () => {
    const b = evo.best || (best() && best().brain); if (!b) return;
    lib.push({ name: $('libName').value.trim() || `brain ${lib.length + 1}`, date: new Date().toISOString().slice(0, 10), task: Sim.TASKS[world.taskId].name, fit: evo.bestFit > -1e9 ? evo.bestFit : 0, brain: b.toJSON() });
    $('libName').value = ''; saveLib(); renderLib();
  };
  $('lib').addEventListener('click', e => {
    const bt = e.target.closest('button'); if (!bt) return; const i = +bt.dataset.i, b = lib[i];
    if (bt.dataset.a === 'del') { lib.splice(i, 1); saveLib(); renderLib(); }
    else if (bt.dataset.a === 'seed') { try { restart(b.brain); } catch (err) { alert('That brain has a different shape and cannot seed this engine version.'); } }
    else if (bt.dataset.a === 'dl') download(JSON.stringify(b.brain), b.name.replace(/\W+/g, '_') + '.json');
  });
  function download(text, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = name; a.click(); }

  // ================= benchmark =================
  let benching = false;
  $('bench').onclick = async () => {
    const bj = (evo.best || (best() && best().brain)); if (!bj || benching) return; benching = true; const json = bj.toJSON(), out = $('benchOut'), rows = [];
    const cases = Object.keys(Sim.TASKS), n = Math.max(8, cfg.pop);
    for (let ci = 0; ci < cases.length; ci++) {
      out.textContent = `Benchmarking ${Sim.TASKS[cases[ci]].name} (${ci + 1}/${cases.length})…`; await new Promise(r => setTimeout(r, 10));
      const run = comms => { let sc = 0, sv = 0; for (let s = 0; s < 3; s++) { const bs = Array.from({ length: n }, () => G.Brain.fromJSON(json));
        const r = Sim.runEpisode(bs, cases[ci], { comms, ticks: opts.ticks, seed: 70000 + s * 17 + ci }); sc += r.summary.score / 3; sv += r.summary.survival / 3; } return [sc, sv]; };
      const [on, sv] = run(true), [off] = run(false); rows.push({ c: cases[ci], on, off, sv });
    }
    const mx = Math.max(...rows.map(r => Math.max(r.on, r.off)), 1);
    out.innerHTML = `<table><thead><tr><th>case</th><th>score</th><th></th><th>muted</th><th>Δ voice</th><th>alive</th></tr></thead><tbody>${rows.map(r => `<tr><td>${Sim.TASKS[r.c].name}</td><td>${r.on.toFixed(1)}</td><td><span class="hm" style="width:${60 * Math.max(0, r.on) / mx}px;background:#5dffa0"></span></td><td>${r.off.toFixed(1)}</td><td style="color:${r.on - r.off >= 0 ? '#5dffa0' : '#ff6b6b'}">${(r.on - r.off >= 0 ? '+' : '') + (r.on - r.off).toFixed(1)}</td><td>${(r.sv * 100).toFixed(0)}%</td></tr>`).join('')}</tbody></table>`;
    benching = false;
  };

  // ================= CSV =================
  $('csv').onclick = () => {
    const h = evo.history; if (!h.length) return; const keys = ['gen', 'tag', 'best', 'avg', 'worst', 'score', 'food', 'hits', 'survival', 'info', 'vocab', 'signalCorr', 'cohesion', 'comms', 'div', 'str'];
    download(keys.join(',') + '\n' + h.map(r => keys.map(k => typeof r[k] === 'number' ? +r[k].toFixed(4) : (r[k] ?? '')).join(',')).join('\n'), 'neural-networkin-history.csv');
  };

  G.__setDefaults = d => { // applied by lab-derived defaults
    $('hidden').value = d.hidden.join(','); $('recurrent').checked = !!d.recurrent; $('quiet').checked = !!d.quiet; cfg.quiet = !!d.quiet; setSlider('pop', d.pop);
    setSlider('mr', Math.round(d.mutRate * 100)); setSlider('ms', Math.round(d.mutStr * 100)); setSlider('el', Math.round(d.elite * 100));
    setSlider('episodes', d.episodes); setSlider('tourn', d.tourn); setSlider('xover', Math.round(d.xover * 100)); setSlider('imm', Math.round(d.immigrants * 100));
    setSlider('decay', Math.round(d.decay * 100)); $('adaptive').checked = !!d.adaptive; cfg.adaptive = !!d.adaptive;
  };
  if (G.LABDATA && G.LABDATA.defaults) G.__setDefaults(G.LABDATA.defaults);
  renderFindings(); renderLib(); restart(); loop();
  G.__nn = { get evo() { return evo; }, get world() { return world; }, skipGen };
})(window);
