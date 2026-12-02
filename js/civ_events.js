// Content pack 1: the event deck, wonders and great people. Pure data + a small engine; effects only use rules that already exist
// (feelings, health, food, treasury, knowledge, the ruler's acts ledger), so every entry is cheap to add or rebalance.
// Each nation draws from the deck once a year. An event is { id, kind, w: weight, era: earliest era, pop: min people, cond?, run(c) -> text | null }.
(function (G) {
  const Civ = G.Civ, World = Civ.World, YEAR = Civ.YEAR, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------------------------------------------------------------- helpers (a small context object per event)
  function ctx(w, n) {
    const adults = w.people.filter(p => p.alive && p.nation === n.id && p.ageT >= 16 * YEAR), all = w.people.filter(p => p.alive && p.nation === n.id);
    const c = {
      w, n, adults, all, N: n.name, cap: n.capital, r: () => w.R(),
      pick: (a = adults) => a[(w.R() * a.length) | 0],
      each: (a, f) => { for (const p of a) f(p); },
      some: (p, f) => all.filter(() => w.R() < p).forEach(f),                        // a random fraction of the nation
      mood: (dj, ds) => all.forEach(p => { p.joy = clamp(p.joy + dj, 0, 1); p.stress = clamp(p.stress + (ds || 0), 0, 1); }),
      good: x => { n.y.relief += x; }, bad: x => { n.y.starved += x; }, coin: x => { n.treasury = Math.max(0, n.treasury + x); },
      know: x => { w.K += x; }, hurt: (p, d) => { p.health = clamp(p.health - d, 0.02, 1); }, feed: (p, a) => { p.f = Math.min(14, p.f + a); },
      heal: p => { p.sick = 0; p.injury = 0; p.health = Math.min(1, p.health + 0.3); }, injure: (p, a) => { p.injury = clamp(p.injury + a, 0, 1); },
      unrest: x => { n.unrest = clamp(n.unrest + x, 0, 1.5); }, grudge: x => { n.grievance = clamp(n.grievance + x, 0, 1.5); },
      sick: (k, d) => all.filter(() => w.R() < k).forEach(p => w.infect(p, d == null ? 0 : d)),
      bloom: (r, x, y) => w.bloom(x == null ? n.capital.x : x, y == null ? n.capital.y : y, r),
      blight: (r) => { const cx = Math.round(n.capital.x), cy = Math.round(n.capital.y); for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= Civ.W || y >= Civ.H || dx * dx + dy * dy > r * r) continue; w.food[y * Civ.W + x] *= 0.2; } },
      newcomers: k => { const src = c.pick(all); if (!src) return 0; let made = 0; for (let i = 0; i < k && w.people.length < w.popCap; i++) { const p = w.addPerson(src.brain.clone(), n.capital.x + (w.R() - 0.5) * 6, n.capital.y + (w.R() - 0.5) * 6, { female: i % 2 === 0, ageY: 16 + w.R() * 14, gen: 0, nation: n.id }); if (p) made++; } return made; },
      emigrants: k => { const m = adults.slice(0, k); m.forEach(p => { p.health = 0; w.hit && w.hit(p, 'other', 'left to seek a new home'); }); return m.length; },
      great: (kind, p, text) => { w.story(p, text); p.rep = Math.min(1, p.rep + 0.3); (w.greats = w.greats || []).push({ year: Math.floor(w.year), name: p.name, kind, nation: n.name, text }); if (w.greats.length > 60) w.greats.shift(); },
    };
    return c;
  }

  // ---------------------------------------------------------------- the deck: [id, kind, weight, min era, min people, run]
  // kinds: nature | people | politics | trade | culture | discovery | danger
  const E = (id, kind, w, era, pop, run, cond) => ({ id, kind, w, era, pop, run, cond });
  const DECK = [
    // ---- nature
    E('good_harvest', 'nature', 9, 1, 25, c => { c.bloom(7); c.some(0.5, p => c.feed(p, 3)); c.good(6); return `${c.N} enjoys a bumper harvest`; }),
    E('bad_harvest', 'nature', 6, 1, 25, c => { c.blight(8); c.some(0.4, p => { p.hunger = clamp(p.hunger + 0.2, 0, 1); }); c.bad(4); return `${c.N}'s harvest fails; granaries run low`; }),
    E('mild_winter', 'nature', 6, 0, 15, c => { c.mood(0.04); return `A mild winter spares ${c.N}`; }),
    E('hard_winter', 'nature', 6, 0, 15, c => { c.some(0.3, p => c.hurt(p, 0.12)); c.mood(-0.05, 0.08); return `A brutal winter grips ${c.N}`; }),
    E('locusts', 'nature', 3, 1, 30, c => { c.blight(10); c.bad(6); return `Locusts strip the fields of ${c.N}`; }),
    E('flood', 'nature', 4, 1, 25, c => { c.some(0.2, p => c.injure(p, 0.3)); c.bloom(5); c.bad(3); return `Floods sweep ${c.N}, but leave rich soil behind`; }),
    E('wildfire', 'nature', 4, 0, 20, c => { c.some(0.15, p => c.injure(p, 0.35)); c.blight(7); return `A wildfire burns through the forests near ${c.N}`; }),
    E('earthquake', 'danger', 2, 1, 40, c => { const hit = c.some(0.1, p => c.injure(p, 0.5)); c.mood(-0.08, 0.15); c.bad(5); return `An earthquake shakes ${c.N}`; }),
    E('comet', 'nature', 2, 0, 20, c => { c.mood(-0.03, 0.1); c.unrest(0.04); return `A comet blazes over ${c.N}: people argue over what it means`; }),
    E('eclipse', 'nature', 2, 0, 20, c => { c.mood(-0.02, 0.06); c.know(8); return `An eclipse darkens the sky over ${c.N}; the wise take notes`; }),
    E('great_herd', 'nature', 5, 0, 15, c => { c.some(0.6, p => c.feed(p, 4)); return `A great herd passes near ${c.N}: the hunters feast`; }),
    E('fish_run', 'nature', 4, 0, 15, c => { c.some(0.5, p => c.feed(p, 3)); c.good(3); return `Fish swarm the rivers of ${c.N}`; }),
    E('wolf_pack', 'danger', 4, 0, 15, c => { const v = c.pick(); if (!v) return null; c.injure(v, 0.5); c.mood(-0.02, 0.08); return `A wolf pack harries the outskirts of ${c.N}; ${v.name} is mauled`; }),
    E('bear', 'danger', 2, 0, 12, c => { const v = c.pick(); if (!v) return null; c.injure(v, 0.6); c.great('hero', c.pick(c.adults) || v, 'drove off a bear'); return `A hunter of ${c.N} drives off a bear`; }),
    E('spring', 'nature', 3, 0, 15, c => { c.bloom(5); c.mood(0.03); return `A hidden spring brings green to the land of ${c.N}`; }),
    E('volcano', 'danger', 1, 1, 40, c => { c.blight(9); c.mood(-0.06, 0.2); c.some(0.08, p => c.injure(p, 0.5)); c.unrest(0.05); return `A volcano rumbles over ${c.N}; ash falls on the fields`; }),
    // ---- people & family
    E('baby_boom', 'people', 6, 0, 30, c => { c.newcomers(Math.max(2, Math.round(c.all.length * 0.04))); c.mood(0.04); return `A baby boom blesses ${c.N}`; }),
    E('twins_festival', 'people', 3, 1, 20, c => { c.mood(0.05); c.good(2); return `${c.N} celebrates a year of many weddings`; }),
    E('migrants', 'people', 6, 0, 30, c => { const k = c.newcomers(3 + Math.round(c.all.length * 0.03)); if (!k) return null; return `${k} wanderers settle in ${c.N}`; }),
    E('refugees', 'people', 4, 1, 40, c => { const k = c.newcomers(4 + Math.round(c.all.length * 0.04)); if (!k) return null; c.n.y.relief += 4; return `Refugees fleeing hunger arrive in ${c.N}; the ruler gives them shelter`; }),
    E('exodus', 'people', 3, 1, 80, c => { if (c.n.unrest < 0.3 && c.n.hunger < 0.5) return null; const k = c.emigrants(Math.max(2, Math.round(c.adults.length * 0.05))); c.unrest(0.05); return `${k} families leave ${c.N}, tired of hardship`; }),
    E('long_life', 'people', 3, 0, 15, c => { const p = c.pick(c.all.filter(x => x.ageT > 50 * YEAR)); if (!p) return null; c.mood(0.02); return `${p.name} of ${c.N} reaches a great old age; the young gather to listen`; }),
    E('feud', 'people', 5, 0, 20, c => { const a = c.pick(), b = c.pick(); if (!a || !b || a === b) return null; w2bond(c.w, a, b, -0.6); w2bond(c.w, b, a, -0.6); a.anger = clamp(a.anger + 0.3, 0, 1); return `${a.name} and ${b.name} of ${c.N} begin a bitter feud`; }),
    E('great_wedding', 'people', 4, 0, 20, c => { const a = c.pick(c.adults.filter(p => !p.female)), b = c.pick(c.adults.filter(p => p.female)); if (!a || !b) return null; w2bond(c.w, a, b, 0.8); w2bond(c.w, b, a, 0.8); c.mood(0.05); return `${a.name} and ${b.name} wed; all of ${c.N} is invited`; }),
    E('orphans', 'people', 3, 0, 30, c => { c.mood(-0.03, 0.05); c.good(2); return `${c.N} takes in the orphans of the last hard years`; }),
    // ---- politics
    E('palace_intrigue', 'politics', 5, 2, 60, c => { c.grudge(0.08); c.unrest(0.06); return `Whispers of intrigue at the court of ${c.N}`; }, (w, n) => n.ruler && n.gov !== 'republic'),
    E('ruler_feast', 'politics', 5, 1, 50, c => { c.mood(0.05); c.coin(-c.n.treasury * 0.05); c.good(3); return `The ruler of ${c.N} throws a great feast`; }, (w, n) => n.ruler),
    E('tax_revolt', 'politics', 4, 2, 80, c => { if (c.n.tax < 0.16) return null; c.unrest(0.15); c.n.tax = clamp(c.n.tax - 0.04, 0.02, 0.4); return `Citizens of ${c.N} refuse to pay taxes; the ruler backs down`; }),
    E('reform', 'politics', 4, 2, 60, c => { c.unrest(-0.12); c.grudge(-0.1); c.good(5); return `The ruler of ${c.N} announces popular reforms`; }, (w, n) => n.ruler && n.opinion < 0.55),
    E('scandal', 'politics', 4, 2, 60, c => { c.n.opinion = clamp(c.n.opinion - 0.08, 0.02, 0.98); c.unrest(0.1); return `A scandal shakes the ruler of ${c.N}`; }, (w, n) => n.ruler),
    E('loyal_guard', 'politics', 3, 2, 60, c => { c.n.repression = clamp(c.n.repression + 0.05, 0, 1); c.unrest(-0.1); return `The guards of ${c.N} crush a plot before it starts`; }, (w, n) => n.gov !== 'republic'),
    E('heir_born', 'politics', 4, 1, 40, c => { c.mood(0.05); c.n.opinion = clamp(c.n.opinion + 0.05, 0.02, 0.98); return `An heir is born to the ruler of ${c.N}`; }, (w, n) => n.gov === 'monarchy' && n.ruler),
    E('public_works', 'politics', 5, 2, 60, c => { c.n.y.built += 3; c.coin(-c.n.treasury * 0.08); return `${c.N} pays for a public works programme`; }, (w, n) => n.treasury > 40),
    E('treasure_found', 'politics', 3, 1, 30, c => { c.coin(20 + c.all.length * 0.4); return `Treasure is unearthed in ${c.N}`; }),
    E('embezzler', 'politics', 4, 2, 60, c => { const t = Math.min(c.n.treasury, 25); c.coin(-t); c.grudge(0.1); return `An official of ${c.N} is caught stealing from the treasury`; }, (w, n) => n.treasury > 25),
    E('border_incident', 'politics', 4, 1, 60, c => { const o = c.w.liveNations().filter(x => x !== c.n); if (!o.length) return null; const x = o[(c.r() * o.length) | 0]; c.mood(-0.02, 0.06); const rel = c.w.relation && c.w.relation(c.n, x); if (rel && rel.tension != null) rel.tension = clamp(rel.tension + 0.1, 0, 1); return `Herders of ${c.N} and ${x.name} quarrel over a border pasture`; }),
    E('peace_fest', 'politics', 3, 1, 60, c => { const o = c.w.liveNations().filter(x => x !== c.n); if (!o.length) return null; const x = o[(c.r() * o.length) | 0]; const rel = c.w.relation && c.w.relation(c.n, x); if (rel && rel.tension != null) rel.tension = clamp(rel.tension - 0.15, 0, 1); c.mood(0.03); return `${c.N} and ${x.name} hold a joint festival`; }),
    // ---- trade & economy
    E('trade_boom', 'trade', 5, 2, 60, c => { c.coin(15 + c.all.length * 0.3); c.mood(0.03); return `Merchants make ${c.N} rich this year`; }),
    E('caravan', 'trade', 5, 1, 40, c => { c.coin(10); c.know(6); return `A foreign caravan visits ${c.N} and brings news and goods`; }),
    E('merchant_robbed', 'trade', 3, 2, 50, c => { c.coin(-8); c.mood(-0.02, 0.05); return `Bandits rob a merchant train bound for ${c.N}`; }),
    E('market_fire', 'trade', 3, 2, 80, c => { c.coin(-12); c.bad(2); return `Fire destroys part of the market of ${c.N}`; }, (w, n) => w.count('market') > 0),
    E('silver_vein', 'trade', 2, 2, 40, c => { c.coin(25 + c.all.length * 0.5); c.good(4); return `Miners strike a silver vein in ${c.N}`; }),
    E('inflation', 'trade', 3, 3, 100, c => { c.mood(-0.03, 0.05); c.n.opinion = clamp(c.n.opinion - 0.03, 0.02, 0.98); return `Prices soar in ${c.N}`; }),
    E('strike', 'trade', 3, 5, 150, c => { c.coin(-10); c.unrest(0.06); return `Workers in ${c.N} down tools`; }),
    // ---- culture
    E('festival', 'culture', 7, 1, 30, c => { c.mood(0.06); c.coin(-c.n.treasury * 0.02); c.good(3); return `${c.N} holds its midsummer festival`; }),
    E('bard', 'culture', 5, 0, 20, c => { const p = c.pick(); if (!p) return null; c.great('bard', p, 'sang songs that people still know'); c.mood(0.05); return `${p.name} of ${c.N} composes songs that spread far`; }),
    E('cave_art', 'culture', 3, 0, 15, c => { c.mood(0.04); c.know(4); return `Painters of ${c.N} decorate their sacred caves`; }),
    E('storyteller', 'culture', 4, 0, 15, c => { c.mood(0.03); c.know(6); return `An elder of ${c.N} tells the old stories; the children listen`; }),
    E('rite_of_age', 'culture', 3, 0, 20, c => { c.mood(0.03); c.good(1); return `${c.N} establishes a coming-of-age ritual`; }),
    E('games', 'culture', 3, 2, 60, c => { c.mood(0.06); c.some(0.03, p => c.injure(p, 0.2)); return `${c.N} holds athletic games; crowds cheer the winners`; }),
    E('theatre', 'culture', 3, 3, 80, c => { c.mood(0.05); c.know(10); return `The first plays are staged in ${c.N}`; }),
    E('epic', 'culture', 3, 3, 60, c => { const p = c.pick(); if (!p) return null; c.great('poet', p, 'wrote an epic about their people'); c.mood(0.04); c.know(15); return `${p.name} writes an epic poem of ${c.N}`; }),
    E('carnival', 'culture', 3, 4, 120, c => { c.mood(0.07); c.unrest(-0.05); return `${c.N}'s streets fill with a great carnival`; }),
    E('radio_show', 'culture', 3, 6, 200, c => { c.mood(0.04); c.know(20); return `A new broadcast captivates ${c.N}`; }),
    // ---- discovery
    E('wise_woman', 'discovery', 5, 0, 15, c => { const p = c.pick(c.adults.filter(x => x.pers.curious > 0.5)) || c.pick(); if (!p) return null; c.great('sage', p, 'became known for wisdom'); c.know(20 + 8 * c.w.era); return `${p.name} of ${c.N} becomes a renowned sage`; }),
    E('healer_rises', 'discovery', 4, 1, 20, c => { const p = c.pick(); if (!p) return null; c.great('healer', p, 'cured many of the sick'); c.all.filter(x => x.sick > 0.2).slice(0, 8).forEach(c.heal); return `${p.name} of ${c.N} cures the sick with herbs`; }),
    E('inventor', 'discovery', 4, 2, 40, c => { const p = c.pick(c.adults.filter(x => x.tr && x.tr.int > 0.9)) || c.pick(); if (!p) return null; c.great('inventor', p, 'made a clever invention'); c.know(35 + 12 * c.w.era); return `${p.name} of ${c.N} builds a clever device`; }),
    E('prophet', 'discovery', 3, 1, 30, c => { const p = c.pick(); if (!p) return null; c.great('prophet', p, 'preached and gathered followers'); c.mood(0.06, -0.05); c.unrest(-0.06); return `${p.name} of ${c.N} is hailed as a prophet`; }),
    E('explorer', 'discovery', 3, 2, 40, c => { const p = c.pick(c.adults.filter(x => x.pers.brave > 0.5)) || c.pick(); if (!p) return null; c.great('explorer', p, 'returned from a long journey'); c.know(25); c.coin(10); return `${p.name} of ${c.N} returns from a great journey with tales and goods`; }),
    E('library_gift', 'discovery', 2, 3, 60, c => { c.know(40); return `A traveller donates a trove of scrolls to ${c.N}`; }),
    E('academy', 'discovery', 3, 4, 100, c => { c.know(60); c.coin(-10); return `Scholars of ${c.N} found an academy`; }),
    E('breakthrough', 'discovery', 3, 5, 150, c => { c.know(100); return `A scientific breakthrough comes out of ${c.N}`; }),
    // ---- danger
    E('wolf_year', 'danger', 3, 0, 20, c => { c.some(0.1, p => c.injure(p, 0.3)); c.mood(-0.02, 0.05); return `A hard year of wolves and raiders troubles ${c.N}`; }),
    E('bandits', 'danger', 4, 1, 40, c => { c.some(0.05, p => c.injure(p, 0.3)); c.coin(-8); c.mood(-0.02, 0.06); c.unrest(0.04); return `Bandits terrorise the roads of ${c.N}`; }),
    E('mine_collapse', 'danger', 3, 2, 50, c => { const p = c.pick(c.adults.filter(x => x.job === 'miner')); if (!p) return null; c.injure(p, 0.8); c.mood(-0.03, 0.08); return `A mine collapses in ${c.N}; ${p.name} is badly hurt`; }),
    E('house_fire', 'danger', 4, 1, 40, c => { c.some(0.05, p => c.injure(p, 0.3)); c.bad(2); return `Fire sweeps through a district of ${c.N}`; }),
    E('epidemic', 'danger', 3, 1, 60, c => { c.sick(0.1, 0); c.mood(-0.04, 0.1); return `A fever spreads through ${c.N}`; }, w => w.medicine < 0.6),
    E('cult', 'danger', 2, 2, 60, c => { c.grudge(0.1); c.unrest(0.08); return `A secretive cult spreads through ${c.N}`; }),
    E('poison_wells', 'danger', 2, 2, 60, c => { c.sick(0.07, 0); c.grudge(0.1); return `Someone poisons wells in ${c.N}`; }),
    E('plague_rats', 'danger', 2, 3, 80, c => { c.sick(0.12, 0); c.mood(-0.05, 0.12); return `Rats carry sickness through ${c.N}`; }, w => w.medicine < 0.5),
    E('industrial_smog', 'danger', 3, 5, 200, c => { c.some(0.1, p => c.hurt(p, 0.08)); c.unrest(0.03); return `Smog hangs over the factories of ${c.N}`; }),
  ];
  function w2bond(w, a, b, d) { w.bond(a, b, d); }

  // ---------------------------------------------------------------- wonders: a nation with money and an age of tools builds one
  const WONDERS = [
    { id: 'monument', name: 'Great Standing Stones', era: 1, cost: 40, fx: 'joy +', yr: c => c.mood(0.004) },
    { id: 'temple', name: 'Grand Temple', era: 2, cost: 90, fx: 'calm +', yr: c => { c.mood(0.003, -0.004); } },
    { id: 'lighthouse', name: 'Great Lighthouse', era: 2, cost: 110, fx: 'trade income', yr: c => c.coin(4) },
    { id: 'library', name: 'Great Library', era: 3, cost: 160, fx: 'knowledge', yr: c => c.know(3) },
    { id: 'ziggurat', name: 'Royal Ziggurat', era: 3, cost: 180, fx: 'joy +', yr: c => c.mood(0.005) },
    { id: 'wall', name: 'Great Wall', era: 3, cost: 220, fx: 'order', yr: c => { c.n.unrest = clamp(c.n.unrest - 0.01, 0, 1.5); } },
    { id: 'aqueduct', name: 'Grand Aqueduct', era: 3, cost: 200, fx: 'health', yr: c => c.some(0.03, c.heal) },
    { id: 'cathedral', name: 'Great Cathedral', era: 4, cost: 320, fx: 'calm +', yr: c => c.mood(0.004, -0.006) },
    { id: 'university', name: 'Royal University', era: 4, cost: 340, fx: 'knowledge', yr: c => c.know(5) },
    { id: 'canal', name: 'Grand Canal', era: 5, cost: 600, fx: 'trade income', yr: c => c.coin(10) },
    { id: 'tower', name: 'Iron Tower', era: 5, cost: 700, fx: 'joy +', yr: c => c.mood(0.005) },
    { id: 'observatory', name: 'Great Observatory', era: 6, cost: 1200, fx: 'knowledge', yr: c => c.know(8) },
    { id: 'spaceport', name: 'Spaceport', era: 6, cost: 2400, fx: 'knowledge', yr: c => c.know(14) },
  ];

  Object.assign(World.prototype, {
    eventsYear() {
      if (this.opts.noEvents) return; const w = this; w.eventLog = w.eventLog || {};
      for (const n of this.liveNations()) {
        const pop = n.pop || 0; if (pop < 10) continue; n.y = n.y || {}; const c = ctx(w, n);
        // wonders: yearly benefits, and a new one when the nation can afford it
        n.wonders = n.wonders || []; for (const wd of n.wonders) WONDERS.find(x => x.id === wd.id).yr(c);
        const next = WONDERS.find(x => this.era >= x.era && !n.wonders.some(o => o.id === x.id) && n.treasury >= x.cost && pop >= 40 + x.era * 15 && n.opinion > 0.35);
        if (next && this.R() < 0.35) { n.treasury -= next.cost * 0.6; const nm = `${next.name} of ${n.name}`; n.wonders.push({ id: next.id, name: nm, year: Math.floor(this.year) }); n.y.built += 8; c.mood(0.05); this.log(`${n.name} completes the ${nm}`, 'first'); }
        // events: up to two a year, weighted, filtered by age, size and condition
        const draws = pop > 120 ? 2 : 1;
        for (let d = 0; d < draws; d++) {
          if (this.R() > 0.6) continue;
          const ok = DECK.filter(e => !(n.shield > this.year && (e.kind === 'danger' || e.kind === 'nature' && /fail|brutal|locust|flood|fire|volcano|quake/.test(e.id))) && this.era >= e.era && pop >= e.pop && (!e.cond || e.cond(this, n)) && (this.eventLog[n.id + e.id] || -99) < this.year - 6), tot = ok.reduce((a, e) => a + e.w, 0); if (!ok.length) break;
          let r = this.R() * tot, ev = ok[0]; for (const e of ok) { r -= e.w; if (r <= 0) { ev = e; break; } }
          const msg = ev.run(ctx(w, n)); if (!msg) continue; this.eventLog[n.id + ev.id] = this.year; this.tally && this.tally('events');
          this.log(msg, ev.kind === 'danger' || /fail|brutal|poison|bandit|collapse|revolt|scandal|steal|feud/.test(msg) ? 'bad' : ev.kind === 'discovery' || ev.kind === 'culture' ? 'first' : '');
        }
      }
    },
  });
  Civ.EVENT_DECK = DECK; Civ.WONDERS = WONDERS; Civ.eventContext = ctx;
})(typeof window !== 'undefined' ? window : globalThis);
