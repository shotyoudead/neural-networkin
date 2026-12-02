// Living world, part 2: inventions, daily reports, outbreak tracking, jobs, economy (coins, market, taxes, wages),
// emergent roads, and the infrastructure evaluation ("which age is this society's infrastructure in?").
(function (G) {
  const { Civ } = G, { World, ERAS, TPD, DPY, YEAR, clamp, A, T, BEDS } = Civ;
  let W = Civ.W, H = Civ.H; Civ._hooks.push(() => { W = Civ.W; H = Civ.H; });

  const INVENTIONS = [
    { id: 'tools', name: 'Stone tools', k: 2, desc: 'Sharper flakes make gathering a little faster', fx: { yield: 0.05 } },
    { id: 'fire', name: 'Controlled fire', k: 6, desc: 'Campfires warm and protect the tribe', fx: { med: 0.01, safety: -0.03 } },
    { id: 'spear', name: 'Spears', k: 14, desc: 'Hunting becomes safer and more productive', fx: { safety: -0.05, yield: 0.03 } },
    { id: 'language', name: 'Shared language', ord: 45, cond: w => w.languageAgreement() >= 0.5 && w.langStats.ok >= 40, desc: 'A common vocabulary spreads knowledge faster', fx: { learn: 0.12 } },
    { id: 'baskets', name: 'Baskets & rope', k: 30, desc: 'Carrying food becomes easier', fx: { yield: 0.04 } },
    { id: 'agriculture', name: 'Agriculture', k: 100, desc: 'Seeds are planted: farming begins (Neolithic)', fx: { farm: 0.1 } },
    { id: 'pottery', name: 'Pottery', k: 150, desc: 'Stored grain lasts through the winter', fx: { farm: 0.12 } },
    { id: 'weaving', name: 'Weaving', k: 210, desc: 'Warm clothes against the cold', fx: { med: 0.01 } },
    { id: 'wheel', name: 'The wheel', k: 290, desc: 'Carts and tracks: roads start to form where people walk', fx: { trade: 0.1 }, can: 'roads' },
    { id: 'bronze', name: 'Bronze working', k: 400, desc: 'Bronze tools and weapons (Bronze Age)', fx: { yield: 0.1 } },
    { id: 'writing', name: 'Writing', k: 520, desc: 'Records are kept and schools become possible', fx: { learn: 0.1 }, can: 'school' },
    { id: 'currency', name: 'Currency', k: 650, desc: 'Coins are minted and markets open', fx: { trade: 0.2 }, can: 'market' },
    { id: 'medicine', name: 'Medicine', k: 800, desc: 'Healers study herbs and wounds; hospitals open', fx: { med: 0.05 }, can: 'hospital' },
    { id: 'iron', name: 'Iron working', k: 1100, desc: 'Iron tools transform farming and building (Iron Age)', fx: { yield: 0.1 } },
    { id: 'law', name: 'Law & courts', k: 1400, desc: 'Written laws: a police force can be raised', fx: {}, can: 'police' },
    { id: 'math', name: 'Mathematics', k: 1750, desc: 'Counting, surveying and engineering', fx: { learn: 0.1, safety: -0.05 } },
    { id: 'masonry', name: 'Masonry & castles', k: 2600, desc: 'Great stone buildings (Medieval)', fx: { safety: -0.08 } },
    { id: 'paper', name: 'Paper', k: 3100, desc: 'Cheap writing spreads ideas', fx: { learn: 0.1 } },
    { id: 'printing', name: 'Printing press', k: 3900, desc: 'Books for everyone', fx: { learn: 0.15 } },
    { id: 'steam', name: 'Steam engine', k: 5500, desc: 'Factories and railways (Industrial)', fx: { yield: 0.3, trade: 0.2 } },
    { id: 'germ', name: 'Germ theory', k: 6600, desc: 'Hygiene and vaccines: plagues lose their grip', fx: { med: 0.12 } },
    { id: 'electric', name: 'Electricity', k: 7900, desc: 'Light, power and machines', fx: { yield: 0.2, safety: -0.1 } },
    { id: 'antibiotics', name: 'Antibiotics', k: 9300, desc: 'Infections become curable', fx: { med: 0.15 } },
    { id: 'computers', name: 'Computers', k: 11000, desc: 'The information age (Modern)', fx: { learn: 0.2 } },
    { id: 'internet', name: 'The internet', k: 12500, desc: 'Everyone is connected', fx: { trade: 0.25, learn: 0.2 } },
    // ---- content pack 1: 41 more inventions (small effects: the big ones above stay the milestones). req = prerequisite ids.
    { id: 'hides', name: 'Tanned hides', k: 4, desc: 'Leather clothes and tents', fx: { med: 0.005 } },
    { id: 'bow', name: 'Bow & arrow', k: 20, req: ['spear'], desc: 'Hunters strike from far away', fx: { yield: 0.03, safety: -0.03 } },
    { id: 'cooking', name: 'Cooking', k: 9, req: ['fire'], desc: 'Cooked food is safer and richer', fx: { med: 0.01, yield: 0.02 } },
    { id: 'dogs', name: 'Tamed dogs', k: 25, req: ['fire'], desc: 'Dogs guard camps and help the hunt', fx: { safety: -0.03 } },
    { id: 'fishing', name: 'Fishing nets', k: 40, req: ['baskets'], desc: 'Rivers and shores feed more mouths', fx: { yield: 0.03 } },
    { id: 'shelters', name: 'Thatched roofs', k: 55, desc: 'Dry homes in wet seasons', fx: { med: 0.005 } },
    { id: 'burial', name: 'Burial rites', k: 70, req: ['fire'], desc: 'Grief gets a ceremony; the dead are remembered', fx: { learn: 0.03 } },
    { id: 'canoe', name: 'Canoes', k: 120, req: ['baskets'], desc: 'Rivers become roads', fx: { trade: 0.04 } },
    { id: 'sickle', name: 'Sickles', k: 130, req: ['agriculture'], desc: 'Harvests go faster', fx: { farm: 0.04 } },
    { id: 'granary', name: 'Granaries', k: 180, req: ['pottery'], desc: 'Surplus grain is stored for lean years', fx: { farm: 0.05 } },
    { id: 'domestic', name: 'Domestic animals', k: 240, req: ['agriculture'], desc: 'Goats, sheep and oxen join the farm', fx: { farm: 0.05, yield: 0.02 } },
    { id: 'plough', name: 'The plough', k: 330, req: ['domestic', 'wheel'], desc: 'Oxen pull the soil open', fx: { farm: 0.08 } },
    { id: 'brewing', name: 'Brewing', k: 270, req: ['pottery'], desc: 'Beer and wine: safe drink and good company', fx: { med: 0.005 } },
    { id: 'copper', name: 'Copper smelting', k: 340, req: ['fire', 'pottery'], desc: 'Metal from rock', fx: { yield: 0.04 } },
    { id: 'calendar', name: 'Calendar', k: 360, req: ['agriculture'], desc: 'Farmers know when to sow', fx: { farm: 0.05 } },
    { id: 'irrigation', name: 'Irrigation', k: 450, req: ['plough'], desc: 'Canals bring water to dry fields', fx: { farm: 0.07 } },
    { id: 'sailing', name: 'Sailing', k: 520, req: ['canoe', 'weaving'], desc: 'Sails carry goods and ideas along the coast', fx: { trade: 0.08 } },
    { id: 'alphabet', name: 'Alphabet', k: 600, req: ['writing'], desc: 'A few symbols write any word', fx: { learn: 0.06 } },
    { id: 'astronomy', name: 'Astronomy', k: 700, req: ['calendar', 'writing'], desc: 'The stars guide planting and travel', fx: { learn: 0.05, farm: 0.02 } },
    { id: 'paved', name: 'Paved roads', k: 900, req: ['wheel', 'bronze'], desc: 'Stone roads connect towns', fx: { trade: 0.08 } },
    { id: 'aqueducts', name: 'Aqueducts', k: 1250, req: ['bronze'], desc: 'Clean water flows into town', fx: { med: 0.03 } },
    { id: 'rotation', name: 'Crop rotation', k: 2900, req: ['iron'], desc: 'Fields stay fertile longer', fx: { farm: 0.06 } },
    { id: 'watermill', name: 'Watermills', k: 2750, req: ['wheel', 'iron'], desc: 'Rivers grind the grain', fx: { yield: 0.04 } },
    { id: 'windmill', name: 'Windmills', k: 3300, req: ['watermill'], desc: 'Wind does the same on dry land', fx: { yield: 0.04 } },
    { id: 'collar', name: 'Horse collar', k: 3000, req: ['plough'], desc: 'Horses plough faster than oxen', fx: { farm: 0.05 } },
    { id: 'compass', name: 'Compass', k: 3500, req: ['sailing'], desc: 'Ships cross open seas', fx: { trade: 0.1 } },
    { id: 'gunpowder', name: 'Gunpowder', k: 3700, req: ['iron'], desc: 'Fire and thunder change war and mining', fx: { safety: -0.03 } },
    { id: 'banking', name: 'Banking', k: 3800, req: ['currency', 'paper'], desc: 'Loans fund trade and building', fx: { trade: 0.1 } },
    { id: 'university', name: 'Universities', k: 4200, req: ['paper', 'math'], desc: 'Scholars gather and teach', fx: { learn: 0.1 } },
    { id: 'optics', name: 'Lenses & optics', k: 4600, req: ['math'], desc: 'Spectacles, microscopes and telescopes', fx: { learn: 0.05, med: 0.02 } },
    { id: 'steel', name: 'Steel', k: 5200, req: ['iron'], desc: 'Strong, cheap metal for machines', fx: { yield: 0.06 } },
    { id: 'sanitation', name: 'Sewers & sanitation', k: 5800, req: ['steam'], desc: 'Cities stop poisoning themselves', fx: { med: 0.06 } },
    { id: 'railways', name: 'Railways', k: 6000, req: ['steam', 'steel'], desc: 'Goods and people cross land quickly', fx: { trade: 0.12 } },
    { id: 'telegraph', name: 'Telegraph', k: 6800, req: ['steam'], desc: 'News travels at the speed of lightning', fx: { learn: 0.05, trade: 0.05 } },
    { id: 'fertiliser', name: 'Artificial fertiliser', k: 7200, req: ['germ'], desc: 'Yields rise sharply', fx: { farm: 0.08 } },
    { id: 'vaccines', name: 'Vaccines', k: 7600, req: ['germ'], desc: 'Old killers are held back', fx: { med: 0.08 } },
    { id: 'refrigeration', name: 'Refrigeration', k: 8200, req: ['electric'], desc: 'Food keeps for weeks', fx: { farm: 0.06 } },
    { id: 'automobile', name: 'Automobiles', k: 8800, req: ['steel', 'electric'], desc: 'Personal travel', fx: { trade: 0.1 } },
    { id: 'flight', name: 'Flight', k: 9600, req: ['automobile'], desc: 'Distances shrink', fx: { trade: 0.1 } },
    { id: 'radio', name: 'Radio', k: 9000, req: ['electric'], desc: 'Voices reach everyone', fx: { learn: 0.06 } },
    { id: 'plastics', name: 'Plastics', k: 10000, req: ['steel'], desc: 'Cheap, light, everywhere', fx: { yield: 0.04 } },
    { id: 'nuclear', name: 'Nuclear power', k: 10500, req: ['electric', 'math'], desc: 'Vast energy, vast risk', fx: { yield: 0.1, safety: 0.02 } },
    { id: 'satellites', name: 'Satellites', k: 11500, req: ['radio', 'flight'], desc: 'Eyes and ears in orbit', fx: { learn: 0.06, trade: 0.05 } },
    { id: 'genetics', name: 'Genetics', k: 12000, req: ['computers', 'vaccines'], desc: 'Medicine reads the code of life', fx: { med: 0.1, farm: 0.05 } },
    { id: 'ai', name: 'Artificial intelligence', k: 13500, req: ['internet'], desc: 'Machines learn too', fx: { learn: 0.15, yield: 0.1 } },
  ];
  { const key = i => (i.k !== undefined ? i.k : i.ord); INVENTIONS.sort((a, b) => key(a) - key(b)); }                       // discovery list stays in knowledge order
  const JOBS = [null, 'farmer', 'hunter', 'woodcutter', 'miner', 'builder', 'teacher', 'merchant', 'doctor', 'police'];
  const BASE = { food: 1, wood: 1.4, stone: 2.2 };
  const INFRA_AGE = [0, 26, 34, 44, 56, 70, 84];

  Object.assign(World.prototype, {
    initSystems() {
      this.today = {}; this.reports = []; this.outbreaks = []; this.invSet = new Set(); this.inventions = []; this.evMark = 0; this.popPrev = 0;
      this.mods = { yield: 1, farm: 1, med: 0, safety: 1, trade: 1, learn: 1, war: 0 }; this.can = { roads: false, school: false, market: false, hospital: false, police: false };
      this.market = { stock: { food: 10, wood: 6, stone: 4 }, price: Object.assign({}, BASE) }; this.traffic = new Uint16Array(W * H); this.road = new Uint8Array(W * H); this.roadCount = 0; this.plots = [];
      this.gdpDays = []; this.gdp = 0; this.tradeToday = 0; this.tradeVolume = 0; this.trades = 0; this.gini = 0; this.workforce = {}; this.infra = null; this.unpaidQuits = 0;
      this.outbreaks.push({ id: 0, name: 'Common ailments', start: 0, infected: 0, dead: 0, recovered: 0 });
      if (this.initLang) this.initLang(); if (this.initResources) this.initResources();
    },
    jobCode(p) { return Math.max(0, JOBS.indexOf(p.job || p.occ)) / 9; },
    produce(c, a, nid) { const n = this.nations[nid] || this.nations[1]; if (n) n.produced[c] += a; },

    // ---- inventions
    checkInventions() {
      for (const inv of INVENTIONS) {
        if (this.invSet.has(inv.id)) continue; if (inv.cond ? !inv.cond(this) : this.K < inv.k) continue; if (inv.req && !inv.req.every(r => this.invSet.has(r))) continue;
        this.invSet.add(inv.id); this.inventions.push({ id: inv.id, name: inv.name, day: this.dayNo, year: this.year });
        for (const [k, v] of Object.entries(inv.fx || {})) { if (k === 'safety') this.mods.safety *= 1 + v; else this.mods[k] += v; }
        if (inv.can) [].concat(inv.can).forEach(k => { this.can[k] = true; });
        (this.today.inv = this.today.inv || []).push({ name: inv.name, desc: inv.desc }); this.log(`Invention: ${inv.name}. ${inv.desc}`, 'tech');
      }
    },

    // ---- one day passes: economy, inventions, report
    dailyTick() {
      if (this.census) this.census(); this.checkInventions(); this.dailyEcon(); this.publicWorks(); if (this.shipsDaily) this.shipsDaily(); if (this.buildWorks) { this.buildWorks(); this.staffWorks(); this.dailyResources(); if (this.dayNo % 4 === 0) this.tradeTick(); } if (this.foodTick) this.foodTick(); this.marketTrips(); this.farming(); this.spend(); if (this.warTick && this.dayNo % 4 === 0) this.warTick(); const rep = this.buildReport(); this.reports.push(rep); if (this.reports.length > 400) this.reports.shift();
      this.today = {}; if (this.onDay) this.onDay(rep);
    },
    dailyEcon() {
      const n = this.people.length, m = this.market, target = Math.max(8, n * 0.12), money = this.can.market || this.can.school || this.can.hospital;
      m.stock.food *= 0.97; for (const c of ['food', 'wood', 'stone']) m.price[c] = BASE[c] * clamp(2.3 - 1.8 * m.stock[c] / target, 0.35, 3);
      let day = 0;
      for (const nat of this.liveNations()) { const pr = nat.produced, v = pr.f * m.price.food + pr.w * m.price.wood + pr.s * m.price.stone; day += v; nat.gdpDay = v; if (money) nat.treasury += nat.tax * v; nat.produced = { f: 0, w: 0, s: 0 }; }   // each nation taxes its own production
      this.gdpDays.push(day); if (this.gdpDays.length > DPY) this.gdpDays.shift(); this.gdp = this.gdpDays.reduce((a, b) => a + b, 0);
      this.tradeVolume = this.tradeToday; this.tradeToday = 0;
      if (money) for (const p of this.people) if (p.alive && p.job) { const wage = this.wage ? this.wage(p) : 0.5, nat = this.nat(p);
        if (nat.treasury >= wage) { nat.treasury -= wage; p.coin += wage; p.unpaid = 0; } else { p.unpaid = (p.unpaid || 0) + 1; if (p.unpaid > 25) { this.story(p, `quit the ${p.job} job: unpaid`); p.job = null; p.unpaid = 0; this.unpaidQuits++; this.tally('quits'); } } }
    },
    yearlyEcon() {
      const adults = this.people.filter(p => p.ageT > 14 * YEAR);
      if (this.can.market) for (const p of adults) { if (p.coin > 6) { const nat = this.nat(p), tax = nat.tax * 0.5 * (p.coin - 5); p.coin -= tax; nat.treasury += tax; } }
      // emergent professions from what people actually do
      const wf = {}; for (const p of adults) { const c = p.cnt; let occ = p.job; if (!occ) { const sc = { farmer: c.forage + (this.invSet.has('agriculture') ? 0 : -999), hunter: c.hunt * 6, woodcutter: c.chop, miner: c.mine, builder: c.build * 8, teacher: c.teach * 4, merchant: c.trade * 3 };
        if (!this.invSet.has('agriculture')) sc.forager = c.forage; let best = null, bv = 0.5; for (const [k, v] of Object.entries(sc)) if (v > bv) { bv = v; best = k; } occ = best; } p.occ = occ; if (occ) wf[occ] = (wf[occ] || 0) + 1; for (const k in c) c[k] = Math.floor(c[k] * 0.3); }
      wf.idle = adults.filter(p => !p.occ).length; this.workforce = wf;
      const coins = adults.map(p => p.coin).sort((a, b) => a - b), tot = coins.reduce((a, b) => a + b, 0);
      if (tot > 0) { let cum = 0; for (let i = 0; i < coins.length; i++) cum += (i + 1) * coins[i]; this.gini = clamp(2 * cum / (coins.length * tot) - (coins.length + 1) / coins.length, 0, 1); } else this.gini = 0;
      this.formRoads();
      this.upgradeHousing(); if (this.updateTerritory) this.updateTerritory(); this.evaluateInfra();
    },

    // roads: the busiest footpaths harden into roads, up to about 4% of the land
    formRoads() {
      const cap = Math.floor(this.landTiles() * 0.04); const cand = [];
      if (this.can.roads && this.roadCount < cap) for (let i = 0; i < this.traffic.length; i++) if (this.traffic[i] >= 40 && !this.road[i] && this.terrain[i] >= T.SAND && this.terrain[i] <= T.HILL && !this.farm[i] && this.bGrid[i] < 0) cand.push(i);
      cand.sort((a, b) => this.traffic[b] - this.traffic[a]); for (const i of cand) { if (this.roadCount >= cap) break; this.road[i] = 1; this.roadCount++; this.first('road', 'The first roads form where people walk most'); }
      for (let i = 0; i < this.traffic.length; i++) this.traffic[i] = (this.traffic[i] * 0.6) | 0;
    },
    landTiles() { if (this._land === undefined) { let n = 0; for (let i = 0; i < this.terrain.length; i++) if (this.terrain[i] >= T.SAND) n++; this._land = n; } return this._land; },

    // ---- farming: after Agriculture, households plant fields beside their homes and harvest them every day
    farming() {
      if (!this.invSet.has('agriculture')) return; const era = ERAS[this.era], maxPlots = 2 + (era.tier >> 1);
      for (const p of this.people) {                                          // plant
        if (!p.alive || p.home < 0 || p.ageT < 14 * YEAR || p.plots >= maxPlots || this.R() > 0.3) continue; const h = this.buildings[p.home]; if (!h || !h.type) continue;
        for (let k = 0; k < 8; k++) { const x = Math.round(h.x + (this.R() - 0.5) * 7), y = Math.round(h.y + (this.R() - 0.5) * 7); if (x < 0 || y < 0 || x >= W || y >= H) continue; const i = y * W + x;
          if (this.terrain[i] !== T.GRASS || this.farm[i] || this.bGrid[i] >= 0 || this.road[i]) continue;
          this.farm[i] = 1; this.foodMax[i] = 8 + this.era * 1.6; this.food[i] = Math.max(this.food[i], 2); this.plots.push({ t: i, owner: p.id }); p.plots++; this.first('farm', 'The first farm is planted'); break; } }
      const keep = [];
      for (const pl of this.plots) {                                          // harvest
        const p = this.byId.get(pl.owner); if (!p || !p.alive) { continue; }
        const ym = era.yield * this.mods.yield * (0.6 + 0.5 * p.tr.str) * (1 + ((this.nations[p.nation] || {}).toolBonus || 0)), a = Math.min(this.food[pl.t], 0.12 * ym, 14 - p.f);
        if (a > 0.005) { this.food[pl.t] -= a; p.f += a; p.cnt.forage += 3; this.produce('f', a, p.nation); if (this.tithe) this.tithe(p, a); } keep.push(pl);
      }
      for (const p of this.people) p.plots = 0; for (const pl of keep) { const p = this.byId.get(pl.owner); if (p) p.plots++; } this.plots = keep;
    },

    // ---- housing: houses are rebuilt to the standard of the age (by the village before money, paid from the nation's treasury after)
    upgradeHousing() {
      const tier = ERAS[this.era].tier;
      for (const nat of this.liveNations()) {
        const old = this.buildings.filter(b => b.type === 'house' && b.nation === nat.id && b.tier < tier).sort((a, b) => a.tier - b.tier || a.born - b.born); if (!old.length) continue;
        let free = Math.max(1, Math.ceil(old.length * 0.12)), budget = this.can.market || this.can.school ? nat.treasury * 0.4 : 0;
        for (const b of old) { const [w, s] = Civ.COST[b.tier + 1] || Civ.COST[tier], cost = w * BASE.wood + s * BASE.stone;
          if (free > 0) { free--; } else if (budget >= cost) { budget -= cost; nat.treasury -= cost; } else break; b.tier = Math.min(tier, b.tier + 1); this.tally('upgraded'); }
      }
      this.first('tier' + tier + '_town', `Houses across the land are rebuilt in the style of the ${ERAS[this.era].name}`, 'first');
    },
    // ---- each treasury at work: research (a nation's research edge), famine relief
    spend() {
      for (const nat of this.liveNations()) {
        const mine = this.people.filter(p => p.alive && p.nation === nat.id), staff = mine.reduce((n, p) => n + (p.job ? 1 : 0), 0), reserve = 60 + 25 * staff;       // keep a wage reserve before funding research
        if (nat.treasury > reserve && this.countN('school', nat.id) > 0) { const s = 0.03 * (nat.treasury - reserve) * (1 - nat.milFrac * 2); nat.treasury -= s; this.K += s * 0.15; nat.edge += s * 0.01; this.tally('research', s); }
        if (nat.treasury > 30) { let n = 0; for (const p of mine) { if (n >= 6) break; if (p.hunger > 0.9 && p.f < 0.5 && nat.treasury >= 2) { nat.treasury -= 2; p.f += 2; n++; this.tally('relief'); nat.y.relief++; } } }
      }
    },

    // ---- trade: market with prices when one exists, simple barter otherwise
    trade(p, grid, force) {
      const m = this.market, pr = m.price, near = this.can.market && (force || this.nearType(p, 'market', 3) >= 0); let did = 0;
      if (near) {
        const sell = (k, have, keep, c) => { const u = Math.min(2, Math.floor(have - keep)); if (u <= 0) return 0; p[k] -= u; m.stock[c] += u; const pay = u * pr[c] * 0.96; p.coin += pay; this.nat(p).treasury += u * pr[c] * 0.04; this.tradeToday += pay; return u; };
        did += sell('f', p.f, 5, 'food'); did += sell('w', p.w, p.home >= 0 ? 6 : 10, 'wood'); did += sell('s', p.s, p.home >= 0 ? 6 : 10, 'stone');
        if (p.hunger > 0.3 && p.f < 2 && p.coin >= pr.food && m.stock.food >= 1) { p.coin -= pr.food * 1.04; m.stock.food -= 1; p.f += 1; this.tradeToday += pr.food; did++; }
        if (p.home < 0 && p.w < 3 && p.coin >= pr.wood && m.stock.wood >= 1) { p.coin -= pr.wood * 1.04; m.stock.wood -= 1; p.w += 1; this.tradeToday += pr.wood; did++; }
        if (p.home < 0 && p.s < 3 && p.coin >= pr.stone && m.stock.stone >= 1) { p.coin -= pr.stone * 1.04; m.stock.stone -= 1; p.s += 1; this.tradeToday += pr.stone; did++; }
      } else if (!this.can.market) {                                    // barter: swap surpluses with a neighbour who needs them
        const o = this.nearest(p, grid, q => q.alive && !q.jail, 2.2); if (!o) return 0;
        if (p.f > 5 && o.w > 4 && o.f < 2) { p.f -= 1; o.f += 1; o.w -= 1; p.w += 1; did++; } else if (p.w > 8 && o.f > 4 && p.f < 2) { p.w -= 1; o.w += 1; o.f -= 1; p.f += 1; did++; }
        if (did) { this.bond(p, o, 0.05); this.bond(o, p, 0.05); this.tradeToday += 1; }
      }
      if (did) { this.trades += did; p.cnt.trade += did; this.tally('trades', did); this.first('trade', near ? 'Merchants start selling goods at the market' : 'The first barter: goods change hands'); return 0.001 * did; }
      return 0;
    },

    // ---- public works: once a technology exists and the treasury can pay, the community raises the building (people still staff and use it)
    civicSite(nat) {
      const hs = this.buildings.filter(b => b.type === 'house' && b.nation === nat.id), seed = hs.length ? hs[(this.R() * hs.length) | 0] : nat.capital;
      for (let r = 2; r <= 9; r++) for (let k = 0; k < 14; k++) {
        const a = this.R() * 6.283, x = Math.round(seed.x + Math.cos(a) * r), y = Math.round(seed.y + Math.sin(a) * r); if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        const i = y * W + x; if (this.terrain[i] >= T.SAND && this.terrain[i] <= T.HILL && !this.farm[i] && this.bGrid[i] < 0) return { x, y };
      } return null;
    },
    publicWorks() {
      const tier = ERAS[this.era].tier;
      for (const nat of this.liveNations()) {
        const n = this.people.reduce((c, p) => c + (p.alive && p.nation === nat.id ? 1 : 0), 0); if (n < 25) continue;
        const plan = [['hospital', this.can.hospital, Math.max(1, Math.floor(n / 80)), 60, this.era >= 4 ? 'The first hospital opens its doors' : "A healer's house opens: the first hospital"], ['school', this.can.school && n >= 40, Math.max(1, Math.floor(n / 130)), 35, 'The first school opens: knowledge is taught to all'],
          ['market', this.can.market && n >= 30, Math.max(1, Math.floor(n / 110)), 40, 'The first marketplace opens: trade begins'], ['police', this.can.police && n >= 40, Math.max(1, Math.floor(n / 100)), 50, 'The first police station is founded: law enforcement begins']];
        for (const [type, ok, want, cost, text] of plan) { if (!ok || this.countN(type, nat.id) >= want || nat.treasury < cost) continue; const site = this.civicSite(nat); if (!site) continue; nat.treasury -= cost; this.placeBuilding(type, site.x, site.y, tier, nat.id); nat.y.built++; this.first(type, `${text} (${nat.name})`, 'first'); this.tally('publicWorks'); }
      }
    },
    // people near a market make their shopping trips during the day (abstracted: it keeps coins and prices alive)
    marketTrips() {
      if (!this.can.market) return; const ms = this.buildings.filter(b => b.type === 'market'); if (!ms.length) return;
      for (const p of this.people) { if (!p.alive || p.ageT < 14 * YEAR || p.jail) continue; let near = false; for (const m of ms) if (Math.abs(m.x - p.x) < 12 && Math.abs(m.y - p.y) < 12) { near = true; break; } if (near && this.R() < 0.35) this.trade(p, null, true); }
    },

    // ---- infrastructure evaluation
    evaluateInfra() {
      const ps = this.people, n = ps.length || 1, houses = this.buildings.filter(b => b.type === 'house'), housed = ps.filter(p => p.home >= 0).length / n, avgTier = houses.length ? houses.reduce((a, b) => a + b.tier, 0) / houses.length : 0;
      const beds = BEDS[this.era] * this.count('hospital'), farms = this.farm.reduce((a, b) => a + b, 0), hunger = ps.reduce((a, p) => a + p.hunger, 0) / n, adultDeaths = this.obits.filter(o => o.cause !== 'infant').slice(-60), life = adultDeaths.length ? adultDeaths.reduce((a, o) => a + o.age, 0) / adultDeaths.length : 30;
      const sc = {
        Shelter: 100 * (0.55 * housed + 0.45 * avgTier / 6),
        'Food security': 100 * clamp(0.55 * (1 - hunger) + 0.45 * Math.min(1, farms / (n / 8)), 0, 1),
        Health: 100 * clamp(0.5 * Math.min(1, beds / (n * 0.05)) + 0.5 * Math.min(1, life / 55), 0, 1),
        Safety: this.can.police ? 100 * clamp(0.6 * Math.min(1, this.officers / (n / 40)) + 0.4 * (1 - Math.min(1, this.crimeYear / Math.max(4, n * 0.1))), 0, 1) : 100 * clamp(0.5 * (1 - Math.min(1, this.crimes / Math.max(20, n))), 0, 0.5),
        Commerce: this.can.market ? 100 * clamp(0.6 * Math.min(1, this.count('market') / (n / 110 + 1)) + 0.4 * Math.min(1, this.tradeVolume / Math.max(1, n * 0.15)), 0, 1) : Math.min(25, this.trades / 20),
        Education: 100 * clamp(0.5 * Math.min(1, this.count('school') / (n / 130 + 1)) + 0.5 * this.inventions.length / INVENTIONS.length, 0, 1),
        Transport: this.can.roads ? 100 * Math.min(1, this.roadCount / Math.max(10, n * 0.6)) : 0,
        Culture: 100 * clamp(0.5 * this.languageAgreement() + 0.5 * Math.min(1, this.count('monument') / Math.max(1, n / 90)), 0, 1),
      };
      const wts = { Shelter: 0.2, 'Food security': 0.2, Health: 0.15, Safety: 0.1, Commerce: 0.1, Education: 0.1, Transport: 0.05, Culture: 0.1 };
      let overall = 0; for (const k in sc) overall += sc[k] * wts[k]; let age = 0; for (let i = 0; i < INFRA_AGE.length; i++) if (overall >= INFRA_AGE[i]) age = i;
      const advice = { Shelter: 'build more and better houses', 'Food security': 'plant more farms', Health: 'open hospitals and train doctors', Safety: 'found police stations', Commerce: 'open markets', Education: 'build schools', Transport: 'roads need more foot traffic', Culture: 'build monuments and share a language' };
      const weak = Object.entries(sc).filter(([, v]) => v < 35).sort((a, b) => a[1] - b[1]).slice(0, 3).map(([k]) => `${k}: ${advice[k]}`);
      this.infra = { scores: sc, overall, age, ageName: ERAS[age].name, lag: this.era - age, weak, life };
      return this.infra;
    },

    // ---- the daily news
    buildReport() {
      const t = this.today, n = this.people.length, lines = [], day = this.tick / TPD, delta = n - this.popPrev; this.popPrev = n;
      const evs = this.events.slice(this.evMark); this.evMark = this.events.length;
      if (t.era) lines.push({ icon: '🏛', kind: 'era', text: `A new age dawns: ${t.era}` });
      for (const inv of t.inv || []) lines.push({ icon: '💡', kind: 'tech', text: `Invention: ${inv.name}: ${inv.desc}` });
      for (const e of evs) if (e.kind !== 'era' && e.kind !== 'tech' && e.kind !== 'info') lines.push({ icon: e.kind === 'bad' ? '⚠️' : e.kind === 'first' ? '⭐' : '📣', kind: e.kind, text: e.text });
      if (t.born || t.died) { const why = Object.keys(t).filter(k => k.startsWith('died_')).map(k => `${t[k]} ${k.slice(5)}`).join(', '); lines.push({ icon: '👪', kind: 'pop', text: `${t.born || 0} born, ${t.died || 0} died${why ? ' (' + why + ')' : ''}` }); }
      const act = this.outbreaks.filter(o => o.id > 0).map(o => ({ o, active: this.people.filter(p => p.sick > 0 && p.disease === o.id).length })).filter(x => x.active > 0 || (t.plagueDead && x.o.dead > 0 && this.year - x.o.start < 3));
      for (const { o, active } of act.slice(0, 3)) lines.push({ icon: '☣️', kind: 'bad', text: `${o.name}: ${active} sick (${(active / Math.max(1, n) * 100).toFixed(1)}%), ${o.dead} dead, ${o.recovered} recovered` });
      for (const w of this.wars) if (w.active) lines.push({ icon: '⚔️', kind: 'bad', text: `${this.nations[w.a].name} vs ${this.nations[w.d].name}: ${w.battles} battles, ${w.loss[w.a] + w.loss[w.d]} soldiers dead, ${w.captured} settlements changed hands` });
      if (t.crimes || t.arrests) lines.push({ icon: '🚨', kind: 'bad', text: `${t.crimes || 0} crimes, ${t.arrests || 0} arrests` });
      if (t.accidents) lines.push({ icon: '🩹', kind: 'info', text: `${t.accidents} accident${t.accidents > 1 ? 's' : ''}` });
      if (t.convs) lines.push({ icon: '🗣', kind: 'lang', text: `${t.convs} conversations, ${Math.round(100 * (t.convOk || 0) / t.convs)}% understood${t.words ? `, ${t.words} new word${t.words > 1 ? 's' : ''}` : ''}` });
      if (this.can.market) lines.push({ icon: '🪙', kind: 'econ', text: `Treasury ${this.treasury.toFixed(0)}c · food ${this.market.price.food.toFixed(2)}c · ${(t.trades || 0)} trades` });
      if (t.built) lines.push({ icon: '🏗', kind: 'info', text: `${t.built} building${t.built > 1 ? 's' : ''} raised` });
      if (!lines.length) lines.push({ icon: '☀️', kind: 'info', text: 'A quiet day' });
      return { day, year: this.year, era: ERAS[this.era].name, pop: n, delta, lines, inv: (t.inv || []).map(i => i.name), newEra: t.era || null, sick: this.people.filter(p => p.sick > 0.2).length };
    },
    sampleExtra(last) {
      const ps = this.people, n = ps.length || 1; last.coin = ps.reduce((a, p) => a + p.coin, 0) / n; last.gini = this.gini; last.treasury = this.treasury; last.gdp = this.gdp; last.trade = this.tradeVolume;
      last.fatigue = ps.reduce((a, p) => a + p.fatigue, 0) / n; last.infra = this.infra ? this.infra.overall : 0; last.inventions = this.inventions.length; last.roads = this.roadCount; { const live = this.liveNations ? this.liveNations() : []; last.nations = live.length; last.wars = (this.wars || []).filter(w => w.active).length; last.dicts = live.filter(n => n.gov === 'dictatorship').length; }
      if (this.langSample) this.langSample(last);
    },
  });
  Civ.INVENTIONS = INVENTIONS; Civ.JOBS = JOBS; Civ.BASE_PRICE = BASE; Civ.INFRA_AGE = INFRA_AGE;
})(typeof window !== "undefined" ? window : globalThis);
