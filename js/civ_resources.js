// Content pack 2: mineral deposits, 10 new buildings, 8 new jobs, production chains (mine -> smithy -> tools), granaries, temples,
// barracks, walls, ports, libraries, taverns, workshops, and trade routes between nations with tariffs and embargoes.
// Everything runs at nation level once a day, on top of the existing economy; inventions unlock the buildings (see UNLOCK).
(function (G) {
  const Civ = G.Civ, World = Civ.World, YEAR = Civ.YEAR, TPD = Civ.TPD, ERAS = Civ.ERAS, T = Civ.T, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let W = Civ.W, H = Civ.H; Civ._hooks.push(() => { W = Civ.W; H = Civ.H; });
  // ---------------------------------------------------------------- data
  const DEPOSITS = {                          // kind code: name, invention that reveals it, base price per unit, stock kept for own use, colour
    1: { id: 'copper', name: 'Copper', know: 'copper', price: 2.0, keep: 12, col: '#d9824a' },
    2: { id: 'iron', name: 'Iron', know: 'iron', price: 3.0, keep: 12, col: '#8f9bb3' },
    3: { id: 'coal', name: 'Coal', know: 'steam', price: 1.6, keep: 8, col: '#3b3b44' },
    4: { id: 'salt', name: 'Salt', know: 'cooking', price: 1.4, keep: 20, col: '#f2f2f2' },
    5: { id: 'clay', name: 'Clay', know: 'pottery', price: 0.8, keep: 10, col: '#c27a52' },
  };
  const GOODS = ['copper', 'iron', 'coal', 'salt', 'clay'], KIND = Object.fromEntries(Object.entries(DEPOSITS).map(([k, d]) => [d.id, +k]));
  // type: [unlocking flag, coin cost, jobs it employs: [job, workers]]
  const BUILDINGS = {
    mine: { can: 'mine', cost: 45, jobs: ['miner', 3], label: 'Mine' }, smithy: { can: 'smithy', cost: 50, jobs: ['smith', 2], label: 'Smithy' },
    granary: { can: 'granary', cost: 30, jobs: null, label: 'Granary' }, temple: { can: 'temple', cost: 40, jobs: ['priest', 1], label: 'Temple' },
    barracks: { can: 'barracks', cost: 55, jobs: null, label: 'Barracks' }, walls: { can: 'walls', cost: 80, jobs: null, label: 'Walls' },
    port: { can: 'port', cost: 70, jobs: ['sailor', 3], label: 'Port' }, library: { can: 'library', cost: 80, jobs: ['scholar', 2], label: 'Library' },
    tavern: { can: 'tavern', cost: 35, jobs: ['brewer', 1], label: 'Tavern' }, workshop: { can: 'workshop', cost: 50, jobs: ['artisan', 3], label: 'Workshop' },
  };
  const NEW_JOBS = ['priest', 'smith', 'sailor', 'scholar', 'artisan', 'brewer'];                // ('miner' already existed)
  // which invention opens which building (several flags may share one invention)
  const UNLOCK = { copper: ['mine', 'smithy'], granary: ['granary'], burial: ['temple'], bronze: ['barracks'], masonry: ['walls'], canoe: ['port'], alphabet: ['library'], brewing: ['tavern'], weaving: ['workshop'] };
  const WAGE_NEW = 0.3;

  // cheap deterministic hash so deposit layout never touches the world's random stream
  const hash = (a, b, c) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  Object.assign(World.prototype, {
    // ---- deposits on the map
    initResources() {
      const N = W * H; this.dep = new Uint8Array(N); this.depAmt = new Float32Array(N); this.routes = {}; this.tradeLog = [];
      const near = (x, y, r, f) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = x + dx, yy = y + dy; if (xx > 0 && yy > 0 && xx < W - 1 && yy < H - 1 && f(this.terrain[yy * W + xx])) return true; } return false; };
      const ok = { 1: t => t === T.HILL || t === T.MOUNT, 2: t => t === T.HILL || t === T.MOUNT, 3: t => t === T.HILL || t === T.FOREST, 4: t => t === T.SAND, 5: t => t === T.SAND || t === T.GRASS };
      for (const k of [1, 2, 3, 4, 5]) {
        let placed = 0, tries = 0; const want = Math.round((k === 3 ? 4 : 5) * this.area);
        while (placed < want && tries++ < 400) {
          const x = 4 + Math.floor(hash(this.seed, k * 100 + tries, 1) * (W - 8)), y = 4 + Math.floor(hash(this.seed, k * 100 + tries, 2) * (H - 8)), t = this.terrain[y * W + x];
          if (!ok[k](t) || this.dep[y * W + x]) continue; if ((k === 4 || k === 5) && !near(x, y, 2, tt => tt <= T.WATER)) continue;
          const r = k === 4 ? 1 : 2; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = x + dx, yy = y + dy, i = yy * W + xx; if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1 || !ok[k](this.terrain[i]) || this.dep[i] || hash(this.seed, i, k) > 0.8) continue; this.dep[i] = k; this.depAmt[i] = 180 + hash(this.seed, i, k + 9) * 160; }
          placed++;
        }
      }
    },
    depKnown(k) { const d = DEPOSITS[k]; return !!d && this.invSet.has(d.know); },
    res(nat) { if (!nat.stock) { nat.stock = { copper: 0, iron: 0, coal: 0, salt: 0, clay: 0 }; nat.toolStock = 0; nat.toolBonus = 0; nat.tariff = 0.05; nat.embargo = []; nat.crafts = 0; nat.income = { trade: 0, port: 0, crafts: 0, sales: 0 }; nat.bcd = 0; nat.granCd = 0; } return nat.stock; },
    ownedBuildings(nat, type) { return this.buildings.filter(b => b.type === type && b.nation === nat.id); },
    staffedFrac(nat, type) { const spec = BUILDINGS[type]; const bs = this.ownedBuildings(nat, type); if (!spec || !spec.jobs || !bs.length) return 0; const need = spec.jobs[1] * bs.length; return Math.min(1, this.people.reduce((c, p) => c + (p.alive && p.nation === nat.id && p.job === spec.jobs[0] ? 1 : 0), 0) / need); },
    wage(p) { return NEW_JOBS.includes(p.job) ? WAGE_NEW : 0.5; },
    wallBonus(nat) { return 0.25 * Math.min(2, this.countN('walls', nat.id)); },

    // ---- build the new civic and industrial buildings (once a day, per nation)
    buildWorks() {
      const tier = ERAS[this.era].tier;
      for (const nat of this.liveNations()) {
        const pop = nat.pop || 0; if (pop < 30) continue; this.res(nat); if (nat.bcd > 0) { nat.bcd--; continue; }
        const own = t => this.countN(t, nat.id), tens = Math.max(0, ...Object.values(nat.tension || {}));
        const hasMetal = this.depKnown(1) || this.depKnown(2), plan = [
          ['granary', Math.max(1, Math.floor(pop / 90)), 'The first granary is filled: hard winters hurt less'], ['temple', Math.floor(pop / 70), 'A temple is raised: people gather to remember and pray'],
          ['tavern', Math.floor(pop / 100), 'The first tavern opens its doors'], ['workshop', Math.floor(pop / 90), 'Artisans open the first workshop'], ['library', Math.floor(pop / 160), 'The first library collects the written word'],
          ['smithy', hasMetal ? (pop > 200 ? 2 : 1) : 0, 'The first smithy rings with hammers'], ['port', Math.min(2, Math.floor(pop / 120)), 'The first port opens: ships can trade along the coast'],
          ['barracks', nat.milFrac > 0.07 ? Math.floor(pop / 150) : 0, 'Barracks are built for the army'], ['walls', tens > 0.5 || nat.wars.length || this.era >= 3 ? Math.min(3, 1 + Math.floor(pop / 200)) : 0, 'Walls rise around the capital'],
        ];
        for (const [type, want, text] of plan) {
          const spec = BUILDINGS[type]; if (!this.can[spec.can] || want <= own(type) || nat.treasury < spec.cost + 15) continue;
          const site = type === 'port' ? this.coastSite(nat) : type === 'walls' ? this.civicSite(nat, true) : this.civicSite(nat); if (!site) continue;
          nat.treasury -= spec.cost; const b = this.placeBuilding(type, site.x, site.y, tier, nat.id); nat.y.built++; nat.bcd = 2; this.first(type, `${text} (${nat.name})`, 'first'); this.tally('publicWorks'); void b; break;
        }
        // mines: one per revealed deposit kind inside the nation's land (two once it is big), re-opened when a seam runs dry
        if (this.can.mine && !nat.bcd) for (let k = 1; k <= 5; k++) {
          if (!this.depKnown(k) || k === 5 && !this.can.workshop) continue; const have = this.buildings.filter(b => b.type === 'mine' && b.nation === nat.id && b.dep === k).length, want = pop > 150 ? 2 : 1; if (have >= want || nat.treasury < 60) continue;
          const site = this.depositSite(nat, k); if (!site) continue; nat.treasury -= BUILDINGS.mine.cost; const b = this.placeBuilding('mine', site.x, site.y, tier, nat.id); b.dep = k; nat.y.built++; nat.bcd = 2;
          this.first('mine_' + DEPOSITS[k].id, `${nat.name} opens its first ${DEPOSITS[k].id} mine`, 'first'); this.tally('publicWorks'); break;
        }
      }
    },
    depositSite(nat, k) {                      // closest known deposit tile of this kind on the nation's land or free land within 18 tiles of its capital (a mine claims the ground around it)
      let best = null, bd = 1e9; const cap = nat.capital;
      for (let i = 0; i < W * H; i++) { if (this.dep[i] !== k || this.depAmt[i] <= 5 || this.bGrid[i] >= 0 || (this.owner[i] !== nat.id && this.owner[i] !== 0)) continue; const x = i % W, y = (i / W) | 0, d = Math.hypot(x - cap.x, y - cap.y); if (d > 18) continue; if (d < bd) { bd = d; best = { x, y }; } }
      return best;
    },
    coastSite(nat) {
      for (let tries = 0; tries < 60; tries++) { const hs = this.buildings.filter(b => b.type === 'house' && b.nation === nat.id); if (!hs.length) return null; const h = hs[(this.R() * hs.length) | 0];
        for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const x = Math.round(h.x) + dx, y = Math.round(h.y) + dy; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue; const i = y * W + x; if (this.terrain[i] !== T.SAND && this.terrain[i] !== T.GRASS || this.bGrid[i] >= 0 || this.farm[i] || this.owner[i] !== nat.id) continue;
          if (this.terrain[i - 1] <= T.WATER || this.terrain[i + 1] <= T.WATER || this.terrain[i - W] <= T.WATER || this.terrain[i + W] <= T.WATER) return { x, y }; } if (tries > 6) break; }
      return null;
    },

    // ---- staffing: unemployed adults take the new jobs a building creates
    staffWorks() {
      for (const nat of this.liveNations()) {
        const mine = this.people.filter(p => p.alive && p.nation === nat.id), adults = mine.filter(p => p.ageT > 18 * YEAR && p.ageT < 60 * YEAR && !p.jail && !p.office && !p.soldier);
        for (const [type, spec] of Object.entries(BUILDINGS)) {
          if (!spec.jobs) continue; const [job, per] = spec.jobs, need = per * this.countN(type, nat.id), have = mine.filter(p => p.job === job);
          if (have.length > need) { have.slice(need).forEach(p => { p.job = null; }); continue; }
          if (have.length < need) { const score = p => job === 'scholar' ? p.tr.int + p.pers.curious : job === 'priest' ? p.pers.honest + p.pers.social : job === 'smith' ? p.tr.str + p.tr.int : job === 'sailor' ? p.pers.brave + p.tr.str : job === 'brewer' ? p.pers.social : job === 'miner' ? p.tr.str + p.tr.hard : p.tr.int + p.pers.curious;
            let k = have.length; for (const p of adults.filter(p => !p.job).sort((a, b) => score(b) - score(a))) { if (k >= need) break; p.job = job; k++; this.story(p, `became a ${job}`); } }
        }
      }
    },

    // ---- one day of production, sales and effects
    dailyResources() {
      for (const nat of this.liveNations()) {
        const S = this.res(nat), pop = nat.pop || 0, inc = nat.income; for (const k in inc) inc[k] = inc[k] * 0.98;
        // mines
        const mf = this.staffedFrac(nat, 'mine');
        for (const b of this.buildings) { if (b.type !== 'mine' || b.nation !== nat.id) continue; const i = b.y * W + b.x, k = b.dep || this.dep[i]; if (!k) continue;
          const out = Math.min(this.depAmt[i], 1.2 * mf * (0.8 + 0.2 * this.mods.yield)); this.depAmt[i] -= out; S[DEPOSITS[k].id] += out;
          if (this.depAmt[i] <= 0.5) { b.type = null; this.bGrid[i] = -1; this.bType[i] = 0; this.dep[i] = 0; this.log(`A ${DEPOSITS[k].id} seam runs dry near ${nat.name}`, ''); } }
        // smithy: metal (+coal) -> tools; tools wear out
        const sf = this.staffedFrac(nat, 'smithy'), ns = this.countN('smithy', nat.id);
        if (ns && sf > 0) { const metal = S.iron >= 1 ? 'iron' : S.copper >= 1 ? 'copper' : null; if (metal) { const use = Math.min(S[metal], 0.8 * ns * sf), coal = Math.min(S.coal, use * 0.5); S[metal] -= use; S.coal -= coal; nat.toolStock += use * (metal === 'iron' ? 1.4 : 1) * (1 + coal / Math.max(use, 1e-6) * 0.5) * (1 + (this.invSet.has('steel') ? 0.3 : 0)); } }
        nat.toolStock *= 0.997; nat.toolBonus = Math.min(0.12, 0.03 * Math.sqrt(nat.toolStock) / Math.sqrt(Math.max(1, pop / 60)));
        // workshop crafts and port fishing + shipping
        const wf = this.staffedFrac(nat, 'workshop'), nw = this.countN('workshop', nat.id); if (nw && wf > 0) { const v = 0.7 * nw * wf * (1 + 0.3 * nat.toolBonus + (this.mods.trade - 1) * 0.5) * (S.clay > 0 ? 1.15 : 1); S.clay = Math.max(0, S.clay - 0.05 * nw * wf); nat.treasury += v; inc.crafts += v; nat.crafts += v; }
        const pf = this.staffedFrac(nat, 'port'), np = this.countN('port', nat.id); if (np && pf > 0) { const v = 0.6 * np * pf * (this.mods.trade) * (this.invSet.has('compass') ? 1.5 : 1), fish = 1.0 * np * pf * (this.invSet.has('fishing') ? 1.5 : 1); nat.treasury += v; inc.port += v; this.produce('f', fish, nat.id); }
        // library: scholars add to the world's knowledge
        const lf = this.staffedFrac(nat, 'library'), nl = this.countN('library', nat.id); if (nl && lf > 0) this.K += 0.09 * nl * lf * this.mods.learn;
        // temple and tavern lift spirits, granary feeds in famine
        const tf = this.staffedFrac(nat, 'temple'), nt = this.countN('temple', nat.id), vf = this.staffedFrac(nat, 'tavern'), nv = this.countN('tavern', nat.id), calm = Math.min(1, (nt * tf * 55 + nv * vf * 35) / Math.max(30, pop));
        if (calm > 0) { for (const p of this.people) if (p.alive && p.nation === nat.id) { p.joy = Math.min(1, p.joy + 0.0014 * calm); p.stress = Math.max(0, p.stress - 0.0016 * calm); } nat.unrest = Math.max(0, nat.unrest - 0.0006 * calm); }
        if (nat.granCd > 0) nat.granCd--; const ng = this.countN('granary', nat.id);
        if (ng && nat.granCd <= 0 && nat.hunger > 0.5) { let fed = 0; const hungry = this.people.filter(p => p.alive && p.nation === nat.id && p.hunger > 0.6 && p.f < 1).sort((a, b) => b.hunger - a.hunger); for (const p of hungry) { if (fed >= 25 * ng) break; p.f = Math.min(14, p.f + 3); fed++; } if (fed) { nat.granCd = 30; nat.y.relief += 1; this.log(`${nat.name}'s granaries feed ${fed} hungry people`, ''); } }
        // sell surplus metal and salt to the home market; banks pay interest on a rich treasury
        for (const g of GOODS) { const d = DEPOSITS[KIND[g]], extra = S[g] - d.keep; if (extra > 1) { const q = extra * 0.15, v = q * d.price * 0.8; S[g] -= q; nat.treasury += v; inc.sales += v; } }
        let upkeep = 0; for (const b of this.buildings) if (b.type && b.nation === nat.id && BUILDINGS[b.type]) upkeep += b.type === 'walls' || b.type === 'barracks' ? 0.12 : 0.05; nat.treasury = Math.max(0, nat.treasury - upkeep); nat.upkeep = upkeep;   // buildings cost money to keep up
        if (this.invSet.has('banking') && nat.treasury > 100) nat.treasury += Math.min(2, nat.treasury * 0.0004);
      }
    },

    // ---- trade between nations: surplus goods flow along open routes; rulers set tariffs and embargoes
    tradeTick() {
      const live = this.liveNations(); if (live.length < 2) return; const mult = this.invSet.has('railways') ? 2 : 1, ports = n => this.countN('port', n.id) > 0;
      for (const a of live) for (const b of live) {
        if (a === b || this.atWar(a, b) || a.embargo.includes && (a.embargo.includes(b.id) || b.embargo.includes(a.id))) continue;
        const byLand = this.contact && this.contact(a, b) > 0, bySea = !byLand && ports(a) && ports(b) && (!this.river || (this.invSet.has('sailing') && this.shipsOf && (this.shipsOf(a).some(s => s.state === 'idle') || this.shipsOf(b).some(s => s.state === 'idle')))); if (!byLand && !bySea) continue; if (bySea && this.river && this.R() < 0.5) continue; this.res(a); this.res(b);
        for (const g of GOODS) { const d = DEPOSITS[KIND[g]]; if (a.stock[g] < d.keep + 3 || b.stock[g] > d.keep * 0.5) continue;
          const q = Math.min(6 * mult, a.stock[g] - d.keep), scarcity = clamp(1 - b.stock[g] / d.keep, 0, 1), price = d.price * (0.9 + 0.5 * scarcity), cost = q * price, duty = cost * b.tariff; if (b.treasury < cost + duty) continue;
          if (bySea && this.river && !this.sailTrade(a, b)) continue; a.stock[g] -= q; b.stock[g] += q; b.treasury -= cost + duty; a.treasury += cost; b.treasury += duty; a.income.trade += cost; b.income.trade += duty; this.tradeToday += cost;
          const key = a.id + '>' + b.id, r = this.routes[key] || (this.routes[key] = { from: a.id, to: b.id, goods: {}, value: 0, year: this.year }); r.goods[g] = (r.goods[g] || 0) + q; r.value += cost; r.last = this.year;
          if (a.tension && a.tension[b.id] != null) { a.tension[b.id] = Math.max(0, a.tension[b.id] - 0.004 * q); if (b.tension) b.tension[a.id] = Math.max(0, (b.tension[a.id] || 0) - 0.004 * q); } }
      }
    },
    tradeYear() {                              // rulers adjust tariffs; hostile rulers embargo rivals and lift it when relations thaw
      const live = this.liveNations(); for (const n of live) { this.res(n); const r = n.ruler; if (!r) continue; const greedy = r.pers.greed > 0.6, open = r.pers.social > 0.55 || r.pers.honest > 0.6;
        n.tariff = clamp(n.tariff + clamp((greedy ? 0.22 : open ? 0.03 : 0.1) - n.tariff, -0.03, 0.03), 0, 0.35);
        for (const o of live) { if (o === n) continue; const t = (n.tension || {})[o.id] || 0, has = n.embargo.includes(o.id);
          if (!has && t > 0.8 && r.pers.aggr > 0.5) { n.embargo.push(o.id); this.log(`${n.name} bans trade with ${o.name}`, 'bad'); } else if (has && t < 0.4) { n.embargo = n.embargo.filter(x => x !== o.id); this.log(`${n.name} reopens trade with ${o.name}`, 'first'); } }
        n.embargo = n.embargo.filter(id => this.nations[id] && this.nations[id].alive); }
      for (const k of Object.keys(this.routes)) if (this.routes[k].last < this.year - 15) delete this.routes[k];
    },
    routesOf(nat) { return Object.values(this.routes).filter(r => r.from === nat.id || r.to === nat.id); },
  });

  // ---------------------------------------------------------------- wiring into the existing systems
  const wired = Civ.INVENTIONS;
  for (const [inv, cans] of Object.entries(UNLOCK)) { const i = wired.find(x => x.id === inv); if (i) i.can = i.can ? [].concat(i.can, cans) : cans; }
  for (const [id, fx] of Object.entries({ gunpowder: { war: 0.15 }, steel: { war: 0.1 }, bronze: { war: 0.05 }, iron: { war: 0.08 } })) { const i = wired.find(x => x.id === id); if (i) i.fx = Object.assign({}, i.fx, fx); }
  const baseArmy = World.prototype.armyPower;
  World.prototype.armyPower = function (nat) { const b = this.countN ? this.countN('barracks', nat.id) : 0; return baseArmy.call(this, nat) * (1 + (this.mods.war || 0)) * (1 + 0.12 * Math.min(3, b)); };
  const baseJob = World.prototype.jobCode; World.prototype.jobCode = function (p) { return NEW_JOBS.includes(p.job) ? 0.55 : baseJob.call(this, p); };       // the brains were trained on the old job codes
  Civ.DEPOSITS = DEPOSITS; Civ.RES_BUILDINGS = BUILDINGS; Civ.NEW_JOBS = NEW_JOBS; Civ.GOODS = GOODS; Civ.RES_UNLOCK = UNLOCK;
})(typeof window !== 'undefined' ? window : globalThis);
