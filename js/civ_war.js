// Living world, part 6: military and war. Armies are a fraction of a nation's adults; their strength follows the age's
// technology. Tension builds along borders; hawkish or desperate rulers declare war. Battles kill real soldiers, victors
// capture settlements and the people in them, and wars end in peace, surrender or annexation.
(function (G) {
  const { Civ } = G, { World, YEAR, ERAS, clamp } = Civ;
  let W = Civ.W, H = Civ.H; Civ._hooks.push(() => { W = Civ.W; H = Civ.H; });

  const TECH = [1, 1.15, 1.5, 2, 2.8, 4.2, 6.5], UNITS = ['warriors', 'bronze spearmen', 'iron legions', 'knights', 'musketeers', 'riflemen', 'armoured divisions'];

  Object.assign(World.prototype, {
    unitName() { return UNITS[ERAS[this.era].tier]; },
    atWar(a, b) { return this.wars.some(w => w.active && ((w.a === a.id && w.d === b.id) || (w.a === b.id && w.d === a.id))); },
    warsOf(nat) { return this.wars.filter(w => w.active && (w.a === nat.id || w.d === nat.id)); },
    soldiersOf(nat) { let n = 0; for (const p of this.people) if (p.alive && p.soldier && p.nation === nat.id) n++; return n; },
    armyPower(nat) {
      const r = nat.ruler, lead = r ? 0.9 + 0.3 * r.pers.brave + 0.2 * r.tr.int : 1, morale = clamp(0.55 + 0.8 * nat.opinion - 0.4 * nat.weary, 0.3, 1.3);
      return this.soldiersOf(nat) * TECH[ERAS[this.era].tier] * (1 + nat.edge * 0.04) * morale * lead;
    },
    // soldiers are young, strong adults; wartime levies raise the share of the population under arms
    assignSoldiers() {
      for (const p of this.people) p.soldier = false;
      for (const nat of this.liveNations()) {
        const pool = this.people.filter(p => p.alive && p.nation === nat.id && p.ageT > 18 * YEAR && p.ageT < 42 * YEAR && !p.job && !p.office && !p.jail && !p.preg);
        const want = Math.round(pool.length * clamp(nat.milFrac * (1 + (this.warsOf(nat).length ? 0.7 : 0)), 0, 0.5) * 1.6); pool.sort((a, b) => b.tr.str - a.tr.str + (this.R() - 0.5) * 0.3); for (let i = 0; i < want && i < pool.length; i++) pool[i].soldier = true;
      }
    },
    // how long a border two nations share (tiles of one within a few tiles of the other); sea gaps count a little
    computeBorders() {
      const own = this.owner, b = {}; const off = [[2, 0], [-2, 0], [0, 2], [0, -2], [4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, -3], [3, -3], [-3, 3]];
      for (let y = 2; y < H - 2; y += 1) for (let x = 2; x < W - 2; x += 1) { const o = own[y * W + x]; if (!o) continue; for (const [dx, dy] of off) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const q = own[yy * W + xx]; if (q && q !== o) { const k = o * 64 + q; b[k] = (b[k] || 0) + 1; } } }
      this.border = b;
    },
    contact(a, b) { return (this.border && this.border[a.id * 64 + b.id]) || 0; },
    truceUntil(a, b) { return a.truce[b.id] || 0; },

    declareWar(a, d, cause) {
      if (this.atWar(a, d)) return null; const war = { id: this.wars.length, a: a.id, d: d.id, cause, start: this.year, end: null, active: true, loss: { [a.id]: 0, [d.id]: 0 }, captured: 0, battles: 0, winner: null, how: '' };
      this.wars.push(war); a.wars.push(war.id); d.wars.push(war.id); a.weary = Math.max(a.weary, 0.05); d.weary = Math.max(d.weary, 0.05); this.totals.wars++; this.tally('wars');
      this.log(`${a.name} declares war on ${d.name} (${cause})`, 'bad'); return war;
    },
    endWar(war, how, winner) {
      if (!war.active) return; war.active = false; war.end = this.year; war.how = how; war.winner = winner ? winner.id : null; const A = this.nations[war.a], D = this.nations[war.d];
      for (const n of [A, D]) { n.wars = n.wars.filter(id => id !== war.id); n.tension[n === A ? D.id : A.id] = 0; } A.truce[D.id] = D.truce[A.id] = this.year + 15;
      if (winner && how !== 'annexed' && how !== 'collapse') { const loser = winner === A ? D : A, tribute = loser.treasury * 0.25; loser.treasury -= tribute; winner.treasury += tribute; }
      this.tally('peace'); this.log(how === 'annexed' ? `${winner.name} annexes ${(winner === A ? D : A).name}` : `Peace between ${A.name} and ${D.name} (${how}${winner ? ', victory for ' + winner.name : ''})`, 'pop');
    },

    // ---- every year: tension, declarations
    diplomacyYear() {
      this.assignSoldiers(); this.computeBorders(); const live = this.liveNations(), land = Math.max(1, live.reduce((s, n) => s + n.tiles, 0));
      for (const a of live) {
        if (!this.warsOf(a).length) a.weary *= 0.6; const rA = a.ruler; const hawk = (rA ? 0.4 * rA.pers.aggr + 0.3 * rA.pers.greed + 0.2 * (1 - rA.pers.honest) : 0.2) + (this.opts.hawk || 0);
        for (const b of live) { if (a === b) continue; const c = this.contact(a, b), pa = this.armyPower(a), pb = this.armyPower(b), ratio = pa / (pb + 1); let t = a.tension[b.id] || 0;
          t = t * 0.85 + (c > 8 ? 0.1 : c > 0 ? 0.05 : 0) + 0.18 * hawk + (ratio > 1.3 ? 0.06 : 0) + (a.opinion < 0.4 ? 0.06 : 0) - (this.truceUntil(a, b) > this.year ? 0.3 : 0) + 0.2 * Math.max(0, b.tiles / land - 0.3) * 3 - 0.2 * Math.max(0, a.tiles / land - 0.35) * 3;   // neighbours turn on a rising hegemon; an overstretched one loses its appetite
          t = clamp(t, 0, 1.5); a.tension[b.id] = t;
          if (this.era >= 1 && a.pop >= 50 && c > 0 && t > 0.55 && !this.atWar(a, b) && this.warsOf(a).length < 2 && b.alive && this.truceUntil(a, b) <= this.year && ratio > 0.9 && rA && hawk > 0.35 && this.R() < 0.3) {
            const cause = a.opinion < 0.4 ? 'to rally the people' : b.treasury / (b.pop || 1) > 1.4 * a.treasury / (a.pop || 1) ? 'envy of its wealth' : (a.tension[b.id] > 1 ? 'old grievances' : 'border dispute'); this.declareWar(a, b, cause); }
        }
      }
    },

    // ---- every few days: a round of fighting in each war
    warTick() {
      for (const war of this.wars) { if (!war.active) continue; const A = this.nations[war.a], D = this.nations[war.d]; if (!A.alive || !D.alive) { this.endWar(war, 'collapse', null); continue; } this.battle(war, A, D); }
      for (const nat of this.liveNations()) if (nat.treasury > 0) nat.treasury -= this.soldiersOf(nat) * (nat.wars.length ? 0.05 : 0.012) * 0.5;      // armies cost money
    },
    battle(war, A, D) {
      const sa = this.soldiersOf(A), sd = this.soldiersOf(D); war.battles++;
      const pa = this.armyPower(A), pd = this.armyPower(D) * 1.3 * (D.shield > this.year ? 1.7 : 1) * (1 + (this.wallBonus ? this.wallBonus(D) : 0)) * (ERAS[this.era].tier >= 4 ? 1.1 : 1), ratio = pa / (pa + pd + 1e-9), attackerWins = ratio + (this.R() - 0.5) * 0.35 > 0.5; war.lastRatio = ratio;
      const win = attackerWins ? A : D, lose = attackerWins ? D : A, sw = attackerWins ? sa : sd, sl = attackerWins ? sd : sa, k = 0.04 + 0.05 * this.R();
      const cw = Math.max(sw > 0 ? 1 : 0, Math.round(sw * k * 0.7)), cl = Math.max(sl > 0 ? 1 : 0, Math.round(sl * k * 1.5)); this.casualties(win, cw, lose); this.casualties(lose, cl, win);
      { const fp = this.frontPoint(win, lose).front || { x: (A.capital.x + D.capital.x) / 2, y: (A.capital.y + D.capital.y) / 2 }; (this.marks = this.marks || []).push({ x: fp.x, y: fp.y, t: this.tick, win: win.id }); if (this.marks.length > 24) this.marks.shift(); }
      war.loss[win.id] += cw; war.loss[lose.id] += cl; win.weary = clamp(win.weary + 0.03 + cw / Math.max(10, sw) * 0.5, 0, 1); lose.weary = clamp(lose.weary + 0.06 + cl / Math.max(10, sl) * 0.6, 0, 1);
      if (attackerWins ? this.R() < 0.55 : this.R() < 0.15) { this.conquer(war, win, lose); if (!war.active) return; }
      const weary = Math.max(A.weary, D.weary), long = this.year - war.start;
      if (this.R() < 0.06 + 0.45 * weary + (long > 15 ? 0.5 : 0)) { const lead = war.loss[A.id] < war.loss[D.id] ? A : D; this.endWar(war, 'exhaustion', Math.abs(war.loss[A.id] - war.loss[D.id]) > 2 ? lead : null); }
    },
    casualties(nat, n, enemy) {
      if (n <= 0) return; const sol = this.people.filter(p => p.alive && p.soldier && p.nation === nat.id); const pool = sol.length >= n ? sol : sol.concat(this.people.filter(p => p.alive && !p.soldier && p.nation === nat.id && p.ageT > 18 * YEAR && p.ageT < 45 * YEAR && !p.office));
      for (let i = 0; i < n && pool.length; i++) { const j = (this.R() * pool.length) | 0, p = pool.splice(j, 1)[0]; p.health = 0; this.hit(p, 'war', `fell in battle against ${enemy.name}`); }
      this.tally('warDead', n); this.totals.warDead = (this.totals.warDead || 0) + n;
    },
    // the place where two nations meet: the loser's building nearest to any building of the victor
    frontPoint(win, lose) {
      const theirs = this.buildings.filter(b => b.type && b.nation === lose.id && b.type !== 'fire'), mine = this.buildings.filter(b => b.type && b.nation === win.id && b.type !== 'fire').concat([{ x: win.capital.x, y: win.capital.y }]); let front = null, fd = 1e9;
      for (const b of theirs) for (const m of mine) { const d = Math.hypot(b.x - m.x, b.y - m.y); if (d < fd) { fd = d; front = b; } } return { front, theirs };
    },
    // the victor takes the loser's settlements nearest the front, and the people living there
    conquer(war, win, lose) {
      const { front, theirs } = this.frontPoint(win, lose);
      if (!theirs.length) { this.annex(war, win, lose); return; }
      const r = 2 + (ERAS[this.era].tier >> 2); let n = 0; const taken = new Set(); for (const b of theirs) if (Math.hypot(b.x - front.x, b.y - front.y) <= r) { b.nation = win.id; taken.add(b.id); n++; }
      for (const p of this.people) if (p.alive && p.nation === lose.id && !p.office && (taken.has(p.home) || Math.hypot(p.x - front.x, p.y - front.y) <= r + 1.5)) { p.nation = win.id; p.soldier = false; this.story(p, `came under the rule of ${win.name}`); }
      war.captured += n; win.y.won++; lose.y.lost++; this.tally('captured', n); this.updateTerritory();
      if (lose.ruler && lose.ruler.alive && Math.hypot(lose.ruler.x - front.x, lose.ruler.y - front.y) <= r + 4) { const old = lose.ruler; if (this.R() < 0.5) { old.health = 0; this.hit(old, 'war', `executed after the fall of ${lose.name}`); } else { old.nation = win.id; old.office = null; lose.ruler = null; } }
      if (this.nationAt(lose.capital.x, lose.capital.y) !== lose.id) { const left = this.buildings.filter(b => b.type === 'house' && b.nation === lose.id); if (!left.length) { this.annex(war, win, lose); return; } const c = left.sort((a, b) => Math.hypot(b.x - win.capital.x, b.y - win.capital.y) - Math.hypot(a.x - win.capital.x, a.y - win.capital.y))[0]; lose.capital = { x: c.x, y: c.y };
        lose.unrest = Math.min(1.3, lose.unrest + 0.4); this.log(`${win.name} takes the capital of ${lose.name}`, 'bad'); this.endWar(war, 'surrender', win); return; }
      this.log(`${win.name} seizes ${n} settlement${n > 1 ? 's' : ''} from ${lose.name}`, 'bad');
    },
    annex(war, win, lose) {
      for (const p of this.people) if (p.alive && p.nation === lose.id) { p.nation = win.id; p.soldier = false; p.office = null; } for (const b of this.buildings) if (b.nation === lose.id) b.nation = win.id;
      win.treasury += lose.treasury; lose.treasury = 0; lose.alive = false; lose.ruler = null; this.updateTerritory(); this.endWar(war, 'annexed', win);
    },
  });
  Civ.UNITS = UNITS; Civ.TECH = TECH;
})(typeof window !== "undefined" ? window : globalThis);
