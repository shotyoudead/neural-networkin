(function (G) {
  const { Sim, Evolution, Viz, Brain } = G, $ = id => document.getElementById(id);
  const cfg = { task: 'forage', hidden: [12, 8], recurrent: false, pop: 24, ticks: 1200, mutRate: 0.08, mutStr: 0.25, elite: 0.15 };
  const opts = { comms: true, seed: 1, ticks: cfg.ticks };
  let evo, world, sel = null, follow = true, paused = false, speed = 4, tab = 'json', frame = 0, runs = [];
  try { runs = JSON.parse(localStorage.getItem('nn_runs') || '[]'); } catch (e) { runs = []; }

  Object.entries(Sim.TASKS).forEach(([k, t]) => $('task').add(new Option(t.name, k)));
  const sliders = [['speed', 'speedV', v => { speed = +v; return v + '×'; }], ['pop', 'popV', v => v], ['ticks', 'ticksV', v => v + ' ticks'],
    ['mr', 'mrV', v => { cfg.mutRate = v / 100; return v + '%'; }], ['ms', 'msV', v => { cfg.mutStr = v / 100; return (v / 100).toFixed(2); }],
    ['el', 'elV', v => { cfg.elite = v / 100; return v + '%'; }]];
  sliders.forEach(([i, o, f]) => { const upd = () => { $(o).textContent = f($(i).value); }; $(i).addEventListener('input', upd); upd(); });

  function parseHidden() {
    const h = $('hidden').value.split(',').map(s => parseInt(s, 10)).filter(n => n >= 1 && n <= 32).slice(0, 3);
    return h.length ? h : [8];
  }
  function logRun() {
    if (!evo || !evo.history.length) return;
    const h = evo.history, last = h.slice(-5), avg = k => last.reduce((a, b) => a + b[k], 0) / last.length;
    runs.push({ label: `${Sim.TASKS[cfg.task].name} [${cfg.hidden}]${cfg.recurrent ? 'R' : ''}${opts.comms ? '' : ' mute'}`, gens: h.length, best: evo.bestFit, food: avg('food'), corr: avg('corr') });
    runs = runs.slice(-12); localStorage.setItem('nn_runs', JSON.stringify(runs));
  }
  function restart(seedJson) {
    logRun();
    cfg.task = $('task').value; cfg.hidden = parseHidden(); cfg.recurrent = $('recurrent').checked;
    cfg.pop = +$('pop').value; cfg.ticks = +$('ticks').value; $('hidden').value = cfg.hidden.join(',');
    evo = new Evolution(cfg); if (seedJson) { evo.seed(seedJson); $('hidden').value = cfg.hidden.join(','); $('recurrent').checked = cfg.recurrent; }
    newWorld(); renderRuns(); refreshExport();
  }
  function newWorld() {
    opts.seed = evo.gen * 7919 + 13; opts.ticks = cfg.ticks;
    evo.pop.forEach(b => b.reset());
    world = new Sim.World(cfg.task, evo.pop, opts); sel = null; $('taskDesc').textContent = Sim.TASKS[cfg.task].desc;
  }
  function endGen() {
    const S = world.summarize(), n = world.agents.length, fits = world.agents.map(a => world.fitnessOf(a));
    evo.advance(fits, { food: world.agents.reduce((a, b) => a + b.food, 0) / n, hits: world.agents.reduce((a, b) => a + b.hits, 0) / n, signalCorr: S.signalCorr, cohesion: S.cohesion, comms: S.comms });
    newWorld(); refreshExport();
  }
  function best() { return world.agents.reduce((b, a) => (!b || world.fitnessOf(a) > world.fitnessOf(b) ? a : b), null); }

  function refreshExport() {
    const b = evo.best || (world && best() && best().brain); if (!b) return;
    $('io').value = tab === 'json' ? JSON.stringify(b.toJSON()) : G.makeGameCode(b);
  }
  function renderRuns() {
    $('runs').querySelector('tbody').innerHTML = runs.map((r, i) => `<tr><td>${i + 1}. ${r.label}</td><td>${r.gens}</td><td>${r.best.toFixed(0)}</td><td>${r.food.toFixed(1)}</td><td>${r.corr.toFixed(2)}</td></tr>`).join('') || '<tr><td colspan="5" style="color:var(--mut)">No finished runs yet</td></tr>';
  }
  function renderStats() {
    const h = evo.history, l = h[h.length - 1], alive = world.agents.filter(a => a.alive).length;
    const live = Math.max(...world.agents.map(a => world.fitnessOf(a)));
    const cards = [['Generation', evo.gen, `tick ${world.tick}/${world.maxTicks}`], ['Best ever', evo.bestFit > -1e9 ? evo.bestFit.toFixed(1) : '–', 'fitness'],
      ['This gen (live)', live.toFixed(1), `${alive}/${world.agents.length} alive`], ['Food / agent', l ? l.food.toFixed(1) : '–', 'last gen'],
      ['Signal↔sight', l ? l.corr.toFixed(2) : '–', 'corr of signal A with seeing food'], ['Cohesion', l ? l.cohesion.toFixed(0) + 'px' : '–', 'avg dist to nearest ally'],
      ['Hits / agent', l ? l.hits.toFixed(1) : '–', 'hazard contacts'], ['Signals heard', l ? l.comms : '–', 'strong signals received']];
    $('stats').innerHTML = cards.map(c => `<div class="stat"><div class="k">${c[0]}</div><div class="n">${c[1]}</div><div class="h">${c[2]}</div></div>`).join('');
    Viz.drawChart($('chFit'), [{ data: h.map(x => x.best), color: '#5dffa0' }, { data: h.map(x => x.avg), color: '#6ea0ff' }, { data: h.map(x => x.worst), color: '#ff6b6b' }]);
    Viz.drawChart($('chBeh'), [{ data: h.map(x => x.food), color: '#ffb347' }, { data: h.map(x => x.corr * 10), color: '#b98cff' }, { data: h.map(x => x.div * 10), color: '#6ea0ff' }]);
  }
  function renderOuts() {
    if (!sel) return;
    $('selName').textContent = '#' + sel.id + (sel.alive ? '' : ' (dead)');
    $('outs').innerHTML = Sim.OUTPUT_NAMES.map((n, i) => { const v = sel.out[i] || 0, w = Math.abs(v) * 50;
      return `<span>${n}</span><div class="bar"><b style="left:${v < 0 ? 50 - w : 50}%;width:${w}%;background:${v >= 0 ? '#5dffa0' : '#ff6b6b'}"></b></div><span>${v.toFixed(2)}</span>`; }).join('');
  }

  function loop() {
    if (!paused) {
      for (let i = 0; i < speed; i++) { world.step(); if (world.done) { endGen(); break; } }
    }
    if (follow || !sel) sel = best();
    Viz.drawArena($('arena'), world, sel, $('rays').checked);
    Viz.drawNetwork($('net'), sel && sel.brain);
    $('hud').textContent = `gen ${evo.gen} · tick ${world.tick}/${world.maxTicks} · ${Sim.TASKS[cfg.task].name}`;
    if (frame++ % 8 === 0) { renderStats(); renderOuts(); }
    requestAnimationFrame(loop);
  }

  $('arena').addEventListener('click', e => {
    const r = e.target.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * world.W, y = (e.clientY - r.top) / r.height * world.H;
    let b = null, bd = 1e9; for (const a of world.agents) { const d = Math.hypot(a.x - x, a.y - y); if (d < bd) { bd = d; b = a; } }
    if (b && bd < 40) { sel = b; follow = false; $('follow').textContent = 'Follow best'; }
  });
  $('follow').onclick = () => { follow = true; };
  $('play').onclick = () => { paused = !paused; $('play').textContent = paused ? 'Resume' : 'Pause'; };
  $('skip').onclick = () => { let g = 0; while (!world.done && g++ < 5000) world.step(); endGen(); };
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
    catch (e) { alert('Paste Brain JSON (from the “Brain JSON” tab) to load it as a seed.'); }
  };

  restart(); loop();
  G.__nn = { get evo() { return evo; }, get world() { return world; } };
})(window);
