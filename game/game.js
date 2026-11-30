// Colony Keeper: a small game whose colonists are driven by evolved neural networks (same engine as the lab).
(function (G) {
  const { Sim, Brain, Viz, gauss } = G, $ = id => document.getElementById(id);
  const DT = 1 / 60, SEED_COST = 12, LANTERN_COST = 28, MANA_REGEN = 9, MAX_COLONISTS = 36, START = 14;
  Sim.TASKS.colony = { name: 'Colony', desc: 'Colony Keeper', food: 5, hazards: 0, chase: true, respawn: false, coop: false };

  const S = { world: null, key: null, mana: 100, time: 0, wave: 0, nextWave: 14, nextFood: 3, bred: 0, over: true, paused: false, sel: null,
    mouse: { x: 450, y: 300 }, lantern: false, space: false, rmb: false, acc: 0, last: 0, births: 0, deaths: 0, best: +localStorage.getItem('colony_best') || 0, eaten: 0 };

  function mutate(brain, rate, str) { const g = brain.genome; for (let i = 0; i < g.length; i++) if (Math.random() < rate) g[i] += gauss() * str; }

  function start(key) {
    const sp = G.GAME_BRAINS[key];
    const brains = Array.from({ length: START }, () => Brain.fromJSON(sp.brain));
    const w = new Sim.World('colony', brains, { seed: (Math.random() * 1e6) | 0, ticks: 1e12, comms: true, rewards: {} });
    w.agents.forEach(a => { a.x = 450 + (Math.random() - 0.5) * 220; a.y = 300 + (Math.random() - 0.5) * 160; });
    Object.assign(S, { world: w, key, mana: 100, time: 0, wave: 0, nextWave: 14, nextFood: 2, bred: 0, over: false, sel: null, births: 0, deaths: 0, eaten: 0, acc: 0 });
    $('start').classList.add('hide'); $('over').classList.add('hide');
    $('spInfo').innerHTML = `<b style="color:var(--tx)">${sp.name}</b><br>${sp.blurb}<br>Lab score on Hunted: ${sp.hunted.score.toFixed(1)} food/agent, survival ${(sp.hunted.survival * 100).toFixed(0)}%`;
  }

  function spawnWolf() {
    const w = S.world, side = (Math.random() * 4) | 0, x = side === 0 ? 10 : side === 1 ? w.W - 10 : Math.random() * w.W, y = side === 2 ? 10 : side === 3 ? w.H - 10 : Math.random() * w.H;
    w.addHazard(x, y, true);
  }

  function update() {
    const w = S.world; w.step(); S.time += DT;
    const alive = w.agents.filter(a => a.alive);
    S.deaths = w.agents.length - alive.length;
    // keeper powers
    S.mana = Math.min(100, S.mana + MANA_REGEN * DT);
    S.lantern = (S.space || S.rmb) && S.mana > 0;
    if (S.lantern) {
      S.mana = Math.max(0, S.mana - LANTERN_COST * DT);
      for (const h of w.hazards) { const dx = h.x - S.mouse.x, dy = h.y - S.mouse.y, d = Math.hypot(dx, dy) || 1;
        if (d < 140) { h.vx += dx / d * 0.7; h.vy += dy / d * 0.7; const v = Math.hypot(h.vx, h.vy); if (v > 3) { h.vx *= 3 / v; h.vy *= 3 / v; } } }
    }
    // world rules: sparse regrowth, waves of wolves, births
    S.nextFood -= DT; if (S.nextFood <= 0 && w.foods.length < 7) { w.foods.push(w.spawnFood()); S.nextFood = 3.2; }
    S.nextWave -= DT;
    if (S.nextWave <= 0) { S.wave++; S.nextWave = 22; const target = Math.min(7, 1 + Math.ceil(S.wave * 0.8)); while (w.hazards.length < target) spawnWolf(); for (let i = 0; i < 3; i++) w.foods.push(w.spawnFood()); }
    S.eaten = w.totalFood;
    if (S.eaten - S.bred >= 10 && alive.length && alive.length < MAX_COLONISTS) {
      S.bred += 10; const par = alive[(Math.random() * alive.length) | 0], b = par.brain.clone(); mutate(b, 0.05, 0.15);
      w.addAgent(b, par.x + 12, par.y); S.births++;
    }
    if (!alive.length && !S.over) gameOver();
  }

  function score() { return Math.floor(S.time * 10) + S.eaten * 25; }
  function gameOver() {
    S.over = true; const sc = score(), newBest = sc > S.best; if (newBest) { S.best = sc; localStorage.setItem('colony_best', sc); }
    $('overTitle').textContent = newBest ? 'New best colony!' : 'Colony lost';
    $('overText').textContent = `Survived ${S.time.toFixed(0)}s, ${S.eaten} food eaten, ${S.births} born, wave ${S.wave}. Score ${sc}${newBest ? ' (new best)' : ' (best ' + S.best + ')'}.`;
    $('over').classList.remove('hide');
  }

  function render() {
    const w = S.world; if (!w) return;
    if (S.sel && !S.sel.alive) S.sel = null;
    const c = $('game'); Viz.drawArena(c, w, S.sel, false);
    const ctx = c.getContext('2d'); ctx.setTransform(c.width / w.W, 0, 0, c.height / w.H, 0, 0);
    const m = S.mouse;
    if (S.lantern) { const g = ctx.createRadialGradient(m.x, m.y, 5, m.x, m.y, 140); g.addColorStop(0, 'rgba(255,230,150,.35)'); g.addColorStop(1, 'rgba(255,230,150,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, 140, 0, 7); ctx.fill(); }
    else { ctx.strokeStyle = S.mana >= SEED_COST ? 'rgba(93,255,160,.7)' : 'rgba(255,107,107,.5)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(m.x, m.y, 9, 0, 7); ctx.stroke(); }
    $('mana').style.width = S.mana + '%'; $('manaV').textContent = S.mana.toFixed(0);
    const alive = w.agents.filter(a => a.alive).length;
    $('hud').textContent = `${S.time.toFixed(0)}s · wave ${S.wave} · ${w.hazards.length} wolves${S.paused ? ' · PAUSED' : ''}`;
    $('gstats').innerHTML = [['Colonists', alive, `${S.births} born · ${S.deaths} lost`], ['Food eaten', S.eaten, `next birth in ${10 - (S.eaten - S.bred)}`], ['Score', score(), 'time + food'], ['Best', S.best, 'this browser']]
      .map(c => `<div class="stat"><div class="k">${c[0]}</div><div class="n">${c[1]}</div><div class="h">${c[2]}</div></div>`).join('');
    if (S.sel) {
      Viz.drawNetwork($('net'), S.sel.brain); $('selName').textContent = '#' + S.sel.id + ' · energy ' + (S.sel.energy * 100).toFixed(0) + '%';
      $('outs').innerHTML = Sim.OUTPUT_NAMES.map((n, i) => { const v = S.sel.out[i] || 0, wd = Math.abs(v) * 50;
        return `<span>${n}</span><div class="bar"><b style="left:${v < 0 ? 50 - wd : 50}%;width:${wd}%;background:${v >= 0 ? '#5dffa0' : '#ff6b6b'}"></b></div><span>${v.toFixed(2)}</span>`; }).join('');
    } else { Viz.drawNetwork($('net'), null); $('selName').textContent = '(click a colonist)'; $('outs').innerHTML = ''; }
  }

  function frame(t) {
    if (!S.last) S.last = t; S.acc += Math.min(0.1, (t - S.last) / 1000); S.last = t;
    if (S.world && !S.over && !S.paused) while (S.acc >= DT) { update(); S.acc -= DT; } else S.acc = 0;
    render(); requestAnimationFrame(frame);
  }

  // ---- input
  function pos(e) { const r = $('game').getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * 900, y: (e.clientY - r.top) / r.height * 600 }; }
  const cv = $('game');
  cv.addEventListener('mousemove', e => { S.mouse = pos(e); });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('mousedown', e => {
    S.mouse = pos(e); if (!S.world || S.over) return;
    if (e.button === 2) { S.rmb = true; return; }
    let b = null, bd = 18; for (const a of S.world.agents) if (a.alive) { const d = Math.hypot(a.x - S.mouse.x, a.y - S.mouse.y); if (d < bd) { bd = d; b = a; } }
    if (b) { S.sel = b; return; }
    if (S.mana >= SEED_COST && !S.paused) { S.mana -= SEED_COST; S.world.addFood(S.mouse.x, S.mouse.y); }
  });
  window.addEventListener('mouseup', e => { if (e.button === 2) S.rmb = false; });
  window.addEventListener('keydown', e => { if (e.code === 'Space') { S.space = true; e.preventDefault(); } if (e.code === 'KeyP') S.paused = !S.paused; });
  window.addEventListener('keyup', e => { if (e.code === 'Space') S.space = false; });

  $('species').innerHTML = Object.entries(G.GAME_BRAINS).map(([k, sp]) =>
    `<div class="sp" data-k="${k}"><b>${sp.name}</b><div class="hint" style="margin-top:4px">${sp.blurb}</div><div class="s">Hunted score ${sp.hunted.score.toFixed(1)}</div><div class="bar2"><i style="width:${Math.min(100, sp.hunted.survival * 100)}%;background:var(--grn)"></i></div><div class="hint">survival ${(sp.hunted.survival * 100).toFixed(0)}%</div></div>`).join('');
  document.querySelectorAll('#species .sp').forEach(el => el.onclick = () => start(el.dataset.k));
  $('again').onclick = () => { $('over').classList.add('hide'); $('start').classList.remove('hide'); };

  G.__game = { S, start, update, score, frames: 0 };
  requestAnimationFrame(frame);
})(window);
