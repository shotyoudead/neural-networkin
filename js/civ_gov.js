// Living world, part 5: government. Every nation has a head of state (King / Queen / President). Rulers are real people with
// personalities. Popularity comes from what citizens actually feel plus the ruler's good and bad acts. Unpopular rulers are
// voted out, overthrown, or answer with terror: bad rulers loot the treasury and may seize absolute power.
(function (G) {
  const { Civ } = G, { World, YEAR, ERAS, clamp } = Civ;
  const leadScore = p => 0.35 * p.tr.int + 0.2 * p.tr.str + 0.25 * p.pers.social + 0.2 * p.pers.honest + 0.15 * p.pers.brave + 0.3 * p.rep + 0.1 * Math.min(2, p.kids);
  const ruthless = p => 0.4 * p.pers.aggr + 0.3 * p.tr.str + 0.1 * p.pers.greed + 0.2 * p.tr.int;
  const dispo = p => p.pers.aggr + p.pers.greed - p.pers.honest;                           // tyrant disposition, about -1 .. 2
  const GOV_NAME = { monarchy: 'Monarchy', republic: 'Republic', dictatorship: 'Dictatorship' };

  Object.assign(World.prototype, {
    initGovTotals() { this.totals = { terror: 0, overthrows: 0, dictators: 0, civilwars: 0, wars: 0 }; },
    titleOf(nat, p) {
      const king = p && p.female ? 'Queen' : 'King';
      if (nat.gov === 'republic') return 'President'; if (nat.gov === 'monarchy') return king; return nat.style === 'president' ? 'President' : king;
    },
    rulerLabel(nat) { if (nat.player) return 'the God-King (you)'; return nat.ruler ? `${this.titleOf(nat, nat.ruler)} ${nat.ruler.name}` : 'no ruler'; },
    candidates(nat, minAge = 22, maxAge = 72) { return this.people.filter(p => p.alive && p.nation === nat.id && p.ageT > minAge * YEAR && p.ageT < maxAge * YEAR && !p.jail && p !== nat.ruler); },
    best(list, score) { let b = null, bs = -1e9; for (const p of list) { const s = score(p); if (s > bs) { bs = s; b = p; } } return b; },
    govSnapshot(nat) { return { name: nat.ruler ? nat.ruler.name : '-', title: nat.ruler ? this.titleOf(nat, nat.ruler) : '-', gov: nat.gov, from: nat.rulerSince, to: this.year, popularity: nat.opinion, ended: '' }; },

    setRuler(nat, p, how) {
      const old = nat.ruler; if (old && old.alive) old.office = null;
      if (old) { const h = this.govSnapshot(nat); h.ended = how; nat.history.push(h); if (nat.history.length > 30) nat.history.shift(); }
      nat.ruler = p; nat.rulerSince = this.year; p.office = { nation: nat.id, since: this.year }; p.job = null; nat.title = this.titleOf(nat, p);
      nat.opinion = clamp(nat.opinion, 0.35, 0.7) + (how === 'election' ? 0.08 : 0); nat.popularity = nat.opinion; nat.unrest = Math.max(0, nat.unrest - 0.5);
      this.story(p, `became ${nat.title} of ${nat.name}`); return p;
    },
    initGovernments() { for (const nat of this.liveNations()) if (!nat.ruler) { const c = this.best(this.candidates(nat, 18, 70), leadScore); if (c) { nat.gov = 'monarchy'; nat.style = 'king'; this.setRuler(nat, c, 'founded'); this.log(`${nat.title} ${c.name} leads the new tribe of ${nat.name}`, 'pop'); } } },

    // ---- succession (the hook is called when a ruler dies) and the guarantee that every nation has a head of state
    rulerDied(p) { const nat = this.nations[p.office ? p.office.nation : p.nation]; if (!nat || nat.ruler !== p) return; p.office = null; this.succeed(nat, 'died'); },
    heirOf(nat, old) {
      const kids = this.people.filter(q => q.alive && q.nation === nat.id && q.ageT > 18 * YEAR && (q.mother === old || q.father === old) && !q.jail); if (kids.length) return kids.sort((a, b) => b.ageT - a.ageT)[0];
      const kin = this.people.filter(q => q.alive && q.nation === nat.id && q.ageT > 18 * YEAR && q !== old && this.kin(old, q) && !q.jail); return kin.length ? this.best(kin, leadScore) : null;
    },
    succeed(nat, why) {
      const old = nat.ruler; let p = null, how = 'succession';
      if (nat.gov === 'monarchy') { p = this.heirOf(nat, old); if (p && p.nation === nat.id) nat.dynasty += 0; else p = null; if (!p) { p = this.best(this.candidates(nat), leadScore); how = 'chosen by the elders'; } }
      else if (nat.gov === 'republic') { p = this.election(nat, null); how = 'election'; }
      else if (this.R() < 0.4 && why === 'died') { nat.gov = this.era >= 3 && this.R() < 0.6 ? 'republic' : 'monarchy'; nat.style = nat.gov === 'republic' ? 'president' : 'king'; nat.repression = 0; nat.grievance *= 0.3; p = nat.gov === 'republic' ? this.election(nat, null) : this.best(this.candidates(nat), leadScore); how = 'reform after the tyrant'; }
      else { p = this.best(this.candidates(nat, 20, 65), ruthless); how = 'succession struggle'; }
      if (!p) { nat.ruler = null; return null; } this.setRuler(nat, p, why); nat.lastElection = this.year;
      this.log(`${nat.title} ${p.name} takes the throne of ${nat.name} (${how})`.replace('takes the throne', nat.gov === 'republic' ? 'is elected to lead' : 'takes power in'), 'pop'); return p;
    },
    ensureRulers() { for (const nat of this.liveNations()) if (!nat.ruler || !nat.ruler.alive) { nat.ruler = null; const p = this.best(this.candidates(nat, 18, 75), leadScore); if (p) { this.setRuler(nat, p, 'vacancy'); this.log(`${nat.title} ${p.name} takes over ${nat.name}`, 'pop'); } } },

    // elections: a handful of candidates, votes weighted by merit, reputation and (for the incumbent) approval
    election(nat, incumbent) {
      const c = this.candidates(nat, 25, 66).sort((a, b) => leadScore(b) - leadScore(a)).slice(0, 6); if (incumbent && incumbent.alive) c.push(incumbent); if (!c.length) return null;
      let best = null, bs = -1e9; for (const p of c) { const s = (p === incumbent ? 1.1 * nat.opinion + 0.15 : 0.5 * leadScore(p) / 1.6 + 0.25 * p.rep + 0.12) + (this.R() - 0.5) * 0.18; if (s > bs) { bs = s; best = p; } } return best;
    },

    // ---- the yearly business of government
    countDeath(p, cause) { const n = this.nations[p.nation]; if (!n) return; n.y.died++; if (cause === 'starve') n.y.starved++; },
    governYear() {
      for (const nat of this.liveNations()) {
        if (!nat.ruler || !nat.ruler.alive) continue; const r = nat.ruler, y = nat.y;
        // acts and approval
        nat.acts.good = nat.acts.good * 0.55 + 0.015 * Math.min(y.relief, 20) + 0.12 * y.built + 0.4 * y.won;
        nat.acts.bad = nat.acts.bad * 0.55 + 0.012 * Math.min(y.starved, 40) + 0.35 * y.lost + 0.08 * Math.min(y.terror, 10) + 0.3 * Math.min(1, y.loot / 200);
        const S = 0.5 + 0.9 * (nat.joy - 0.5) - 0.8 * (nat.hunger - 0.25) - 0.5 * (nat.stress - 0.2) - 1.6 * (nat.tax - 0.12) - 0.3 * nat.weary, acts = clamp(0.5 * Math.tanh(nat.acts.good - nat.acts.bad), -0.4, 0.4);
        nat.opinion += (clamp(S + acts, 0.02, 0.98) - nat.opinion) * 0.6;
        nat.popularity = nat.gov === 'dictatorship' ? 0.5 * nat.opinion + 0.5 * (0.45 + 0.35 * nat.repression) : nat.opinion;              // a dictator's propaganda flatters the numbers
        if (nat.player) {                                                                                           // the God-King's colony: you set the laws; the people judge you through unrest
          nat.unrest = clamp(nat.unrest + (0.45 - nat.opinion) * 0.9 + 0.3 * nat.grievance - 0.1, 0, 1.6); nat.grievance = Math.max(0, nat.grievance - 0.05); nat.unrestYears = nat.unrest > 1.35 ? (nat.unrestYears || 0) + 1 : 0; nat.y = { starved: 0, relief: 0, built: 0, terror: 0, won: 0, lost: 0, loot: 0, died: 0 }; continue;
        }
        // policy follows the ruler's character
        const benevolent = r.pers.honest > 0.55 && r.pers.social > 0.4, predatory = r.pers.greed > 0.6 && r.pers.honest < 0.45, militarist = r.pers.aggr > 0.6;
        const taxT = (benevolent ? 0.09 : predatory ? 0.24 : 0.13) - (benevolent && nat.hunger > 0.5 ? 0.03 : 0); nat.tax = clamp(nat.tax + clamp(taxT - nat.tax, -0.03, 0.03), 0.02, 0.4);
        const repT = nat.gov === 'dictatorship' ? 0.5 + 0.4 * r.pers.aggr : predatory ? 0.12 : 0; nat.repression = clamp(nat.repression + clamp(repT - nat.repression, -0.08, 0.08), 0, 1);
        const milT = (militarist ? 0.2 : benevolent ? 0.05 : 0.09) + (nat.wars.length ? 0.12 : 0); nat.milFrac = clamp(nat.milFrac + clamp(milT - nat.milFrac, -0.02, 0.02), 0.02, 0.35);
        // corruption
        const loot = nat.treasury * 0.05 * r.pers.greed * (1 - r.pers.honest) * (nat.gov === 'dictatorship' ? 1.8 : 1); if (loot > 1) { nat.treasury -= loot; r.coin += loot; y.loot += loot; }
        // a frightened tyrant takes absolute power
        if (nat.gov !== 'dictatorship' && dispo(r) > 0.9 && nat.opinion < 0.55 && this.R() < 0.18) this.seizePower(nat);
        // terror against their own people
        const tyrant = (nat.gov === 'dictatorship' && dispo(r) > 0.6) || (nat.gov === 'monarchy' && dispo(r) > 1.1 && nat.opinion < 0.4);
        if (tyrant && this.R() < (nat.unrest > 0.3 || nat.grievance > 0.3 ? 0.55 : 0.2)) this.terror(nat);          // purges come in waves, in answer to dissent
        else nat.grievance = Math.max(0, nat.grievance - 0.04);
        // unrest, elections, coups and revolutions
        const drive = 0.45 - nat.opinion; nat.unrest = clamp(nat.unrest + drive * 1.0 + 0.45 * nat.grievance * (nat.gov === 'dictatorship' ? 1 : 0.3) - nat.repression * 0.3 * (drive + nat.grievance > 0 ? 1 : 0.3), 0, 1.3);
        if (nat.gov === 'republic') {
          if (this.year - nat.lastElection >= 4) { nat.lastElection = this.year; const w = this.election(nat, r); if (w && w !== r) { this.log(`${nat.title} ${r.name} is voted out in ${nat.name}`, 'pop'); this.setRuler(nat, w, 'election'); this.log(`${nat.title} ${w.name} wins the election in ${nat.name}`, 'pop'); } else this.log(`${nat.title} ${r.name} is re-elected in ${nat.name}`, 'info'); }
          else if (nat.unrest > 1.0 && this.R() < 0.5) this.overthrow(nat, 'impeachment');
        } else if (nat.gov === 'monarchy' && nat.unrest > 0.75 && this.R() < 0.5) this.overthrow(nat, this.R() < 0.55 ? 'revolution' : 'coup');
        else if (nat.gov === 'dictatorship' && nat.unrest > 0.8 && this.R() < 0.45) { const u = this.R(); if (u < 0.3 && this.nationPop(nat) > 120) this.civilWar(nat); else this.overthrow(nat, u < 0.7 ? 'revolution' : 'coup'); }
        nat.y = { starved: 0, relief: 0, built: 0, terror: 0, won: 0, lost: 0, loot: 0, died: 0 };
      }
    },
    nationPop(nat) { let n = 0; for (const p of this.people) if (p.alive && p.nation === nat.id) n++; return n; },

    seizePower(nat) {
      const r = nat.ruler; nat.gov = 'dictatorship'; nat.style = nat.title === 'President' ? 'president' : 'king'; nat.title = this.titleOf(nat, r); nat.repression = Math.max(nat.repression, 0.55); nat.lastElection = this.year;
      this.totals.dictators++; this.story(r, `seized absolute power in ${nat.name}`); this.log(`${nat.title} ${r.name} seizes absolute power: ${nat.name} becomes a dictatorship`, 'bad'); this.tally('dictators');
    },
    terror(nat) {
      const r = nat.ruler, pop = this.nationPop(nat), n = Math.min(Math.ceil(pop * 0.006 * (0.5 + dispo(r))), Math.max(1, Math.floor(pop * 0.015))); if (n < 1 || pop < 8) return;
      const vic = this.people.filter(p => p.alive && p.nation === nat.id && p !== r && !p.office && p.ageT > 12 * YEAR).sort((a, b) => (b.anger + 0.3 * (1 - b.rep)) - (a.anger + 0.3 * (1 - a.rep))).slice(0, n); let dead = 0, jailed = 0;
      for (const p of vic) { if (this.R() < 0.55) { p.health = 0; this.hit(p, 'violence', `executed on the orders of ${nat.title} ${r.name}`); dead++; } else { p.jail = 400; jailed++; this.story(p, 'thrown in prison by the regime'); }
        for (const q of this.people) if (q.alive && q !== p && this.kin(p, q)) { q.anger = Math.min(1, q.anger + 0.4); this.bond(q, r, -0.6); q.stress = Math.min(1, q.stress + 0.2); } }
      nat.y.terror += dead + jailed; nat.repression = Math.min(1, nat.repression + 0.03); nat.grievance = Math.min(1.5, nat.grievance + 0.08 + 0.5 * (dead + jailed) / Math.max(20, pop)); this.tally('terror', dead); this.totals.terror += dead; this.log(`${nat.title} ${r.name} terrorises ${nat.name}: ${dead} executed, ${jailed} imprisoned`, 'bad');
    },
    overthrow(nat, kind) {
      const old = nat.ruler, oldTitle = nat.title, wasTyrant = nat.gov === 'dictatorship' || dispo(old) > 0.9;
      let next = null; const era = this.era;
      if (kind === 'revolution' || kind === 'impeachment') { nat.gov = era >= 3 && this.R() < 0.55 ? 'republic' : 'monarchy'; nat.style = nat.gov === 'republic' ? 'president' : 'king'; nat.repression = 0; nat.dynasty += nat.gov === 'monarchy' ? 1 : 0; }
      else if (kind === 'coup') { nat.dynasty += 1; }
      const pool = this.candidates(nat, 22, 70); next = nat.gov === 'republic' ? this.election(nat, null) : this.best(pool, kind === 'coup' ? ruthless : leadScore);
      if (!next) return; nat.title = this.titleOf(nat, next); this.setRuler(nat, next, kind);
      if (old && old.alive && kind !== 'impeachment' && wasTyrant && this.R() < 0.45) { old.health = 0; this.hit(old, 'violence', `executed by the revolutionaries of ${nat.name}`); }
      else if (old && old.alive) { old.anger = Math.min(1, old.anger + 0.4); this.story(old, `was overthrown as ${oldTitle} of ${nat.name}`); }
      nat.unrest = 0.1; nat.grievance = 0; nat.lastElection = this.year; this.tally('overthrows'); this.totals.overthrows++;
      this.log(`${oldTitle} ${old ? old.name : '?'} of ${nat.name} is overthrown (${kind}); ${nat.title} ${next.name} takes power${nat.gov === 'republic' ? ': a republic is born' : ''}`, 'bad');
    },
    // a hated regime splits the country: a rebel region declares independence
    civilWar(nat) {
      const mine = this.buildings.filter(b => b.type === 'house' && b.nation === nat.id); if (mine.length < 8) return;
      const far = mine.sort((a, b) => Math.hypot(b.x - nat.capital.x, b.y - nat.capital.y) - Math.hypot(a.x - nat.capital.x, a.y - nat.capital.y))[0]; if (Math.hypot(far.x - nat.capital.x, far.y - nat.capital.y) < 8) return;
      const rebels = this.people.filter(p => p.alive && p.nation === nat.id && !p.office && Math.hypot(p.x - far.x, p.y - far.y) < 14); if (rebels.length < 12) return;
      const nn = this.newNation({ x: far.x, y: far.y }); nn.treasury = nat.treasury * 0.25; nat.treasury *= 0.75; nn.gov = 'republic'; nn.style = 'president'; nn.parent = nat.id;
      for (const p of rebels) p.nation = nn.id; for (const b of this.buildings) if (b.type && b.nation === nat.id && Math.hypot(b.x - far.x, b.y - far.y) < 14) b.nation = nn.id;
      const lead = this.best(rebels.filter(p => p.ageT > 20 * YEAR), leadScore); if (lead) this.setRuler(nn, lead, 'founded'); nn.lastElection = this.year; nn.opinion = 0.65; nn.popularity = 0.65; nat.unrest = 0.4; this.tally('civilwars'); this.totals.civilwars++;
      this.log(`Civil war! ${nn.name} breaks away from the dictatorship of ${nat.name}`, 'bad'); if (this.declareWar) this.declareWar(nn, nat, 'independence'); this.updateTerritory();
    },
  });
  Civ.GOV_NAME = GOV_NAME; Civ.leadScore = leadScore; Civ.dispo = dispo;
})(typeof window !== "undefined" ? window : globalThis);
