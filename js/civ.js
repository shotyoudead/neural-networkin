// Living world: Earth-like tile map, seasons, and people with neural-network brains who forage, hunt, farm, build,
// court, raise children, steal, police, heal and teach. People have personalities, moods, relationships and risky
// choices. Knowledge accumulates into eras (Stone Age -> Modern) that unlock hospitals, police and better homes.
// Brains + traits + personalities evolve by natural selection; teaching spreads brain weights culturally.
(function (G) {
  const { Brain } = G;
  let W = 128, H = 84; const TPD = 8, DPY = 15, YEAR = TPD * DPY, R = 7, POPCAP = [260, 300, 360, 430, 520, 620, 740], MAXPOP = POPCAP[0];   // a day is 8 ticks (3 hours each); a year is 15 days
  const btypeCode = t => t === 'hospital' ? 1 : t === 'market' ? 2 : (t === 'house' || t === 'fire') ? 3 : 4;   // for the tile-scan kernel
  const T = { DEEP: 0, WATER: 1, SAND: 2, GRASS: 3, FOREST: 4, HILL: 5, MOUNT: 6 };
  const SPEED = [0, 0.45, 0.9, 1, 0.7, 0.6, 0.35];
  const ERAS = [
    { name: 'Stone Age', at: 0, yield: 1, farm: 0, med: 0, tier: 0, desc: 'Hunter-gatherers sheltering in lean-tos around campfires. Justice is vengeance.' },
    { name: 'Neolithic', at: 100, yield: 1.25, farm: 0.012, med: 0.06, tier: 1, desc: 'Farming begins; wooden huts; the dead are buried.' },
    { name: 'Bronze Age', at: 400, yield: 1.6, farm: 0.018, med: 0.14, tier: 2, desc: 'Timber-and-stone houses; healers open the first hospitals.' },
    { name: 'Iron Age', at: 1100, yield: 2.0, farm: 0.024, med: 0.24, tier: 3, desc: 'Brick houses, monuments, and the first police.' },
    { name: 'Medieval', at: 2600, yield: 2.5, farm: 0.03, med: 0.34, tier: 4, desc: 'Two-storey stone towns, guards and infirmaries.' },
    { name: 'Industrial', at: 5500, yield: 3.4, farm: 0.04, med: 0.55, tier: 5, desc: 'Factories, chimneys, crowded streets and modern policing.' },
    { name: 'Modern', at: 11000, yield: 4.6, farm: 0.055, med: 0.8, tier: 6, desc: 'Towers, big hospitals and long lives.' },
  ];
  const COST = [[3, 0], [5, 0], [4, 4], [2, 8], [6, 6], [6, 10], [8, 16]];       // house cost [wood, stone] by tier
  const CIVIC = { hospital: [6, 8], police: [4, 8], market: [6, 4], school: [5, 6] };
  const CAP = [2, 3, 4, 5, 6, 9, 16], BEDS = [0, 0, 3, 4, 8, 14, 24], OFFICERS = [0, 0, 0, 2, 3, 4, 6];
  const ACTIONS = ['move', 'forage', 'chop', 'mine', 'eat', 'build', 'rest', 'mate', 'share', 'teach', 'farm', 'steal', 'hunt', 'heal', 'arrest', 'treat', 'attack', 'talk', 'trade'];
  const A = {}; ACTIONS.forEach((n, i) => { A[n] = i; });
  const N_IN = 81, N_OUT = 2 + ACTIONS.length;
  const INPUT_NAMES = ['hunger', 'energy', 'health', 'age', 'season sin', 'season cos', 'carry food', 'carry wood', 'carry stone', 'has home', 'home dx', 'home dy',
    'food dx', 'food dy', 'food amt', 'wood dx', 'wood dy', 'wood amt', 'stone dx', 'stone dy', 'stone amt', 'water dx', 'water dy', 'water',
    'person dx', 'person dy', 'person near', 'mate dx', 'mate dy', 'mate ok', 'shelter dx', 'shelter dy', 'shelter', 'food here', 'wood here', 'stone here', 'on water', 'tech', 'crowding',
    'bravery', 'sociable', 'greed', 'aggression', 'honesty', 'curiosity', 'joy', 'stress', 'anger', 'sick', 'injured', 'pregnant', 'reputation',
    'partner dx', 'partner dy', 'partner', 'threat dx', 'threat dy', 'threat', 'hospital dx', 'hospital dy', 'hospital', 'patient dx', 'patient dy', 'patient', 'is police', 'is doctor', 'wanted', 'daylight', 'hour sin', 'hour cos', 'exhaustion', 'wealth', 'job', 'market dx', 'market dy', 'market', 'hint dx', 'hint dy', 'hint', 'spoken to', 'bias'];
  const OUTPUT_NAMES = ['dir x', 'dir y', ...ACTIONS];

  // ---- the risk table: one source of truth for what the simulation rolls AND what the UI shows
  const RISK = {
    battle: { label: 'battle', per: 'battle' },
    mine: { p: 0.0035, injury: 0.35, dmg: 0.15, death: 0.06, label: 'mine collapse', per: 'tick' },
    chop: { p: 0.0012, injury: 0.25, dmg: 0.1, death: 0.03, label: 'logging accident', per: 'tick' },
    build: { p: 0.0006, injury: 0.3, dmg: 0.12, death: 0.04, label: 'fall while building', per: 'tick' },
    wade: { p: 0.0022, injury: 0.2, dmg: 0.25, death: 0.12, label: 'drowning while fording a river', per: 'tick' },
    sea: { p: 0.0065, death: 0.7, label: 'shipwreck', per: 'day at sea' },
    hunt: { p: 0.12, success: 0.62, injury: 0.25, dmg: 0.15, death: 0.025, label: 'hunting accident', per: 'attempt' },
    steal: { success: 0.55, label: 'theft', per: 'attempt' },
    attack: { dmg: 0.12, label: 'violence', per: 'blow' },
    childbirth: { death: 0.04, infant: 0.14, label: 'childbirth', per: 'birth' },
  };
  function riskOf(w, p, key) { // returns probabilities for a person doing `key` right now
    const e = ERAS[w.era], r = RISK[key]; if (!r) return null; const med = w.medicine, safety = 1 / (1 + 0.22 * e.tier) * Math.max(0.5, 1.25 - 0.25 * p.tr.hard) * (w.mods ? w.mods.safety : 1) * (1 + (p.fatigue || 0) * 0.8) * (w.night && !p.shel ? 1.3 : 1);
    const frail = 1 + (1 - p.health), strong = Math.max(0.6, 1.4 - 0.4 * p.tr.str);
    if (key === 'hunt') { const succ = Math.max(0.3, Math.min(0.9, r.success + 0.12 * (p.tr.str - 1) + 0.08 * (p.tr.int - 1)));
      const inj = r.injury * safety * (1 + (1 - succ)), death = Math.min(0.5, r.death * safety * strong * frail); return { success: succ, injury: inj, death, rate: r.p, text: `hunt: ${(succ * 100).toFixed(0)}% success, ${(inj * 100).toFixed(0)}% injury, ${(death * 100).toFixed(1)}% death per attempt` }; }
    if (key === 'sea') { const days = 20, ship = w.shipRisk ? w.shipRisk() : r.p, v = 1 - Math.pow(1 - ship, days); return { rate: ship, death: r.death, text: `sea voyage: ${(ship * 100).toFixed(2)}% chance of a storm sinking the ship per day (${(v * 100).toFixed(0)}% on a 20-day crossing); ${(r.death * 100).toFixed(0)}% of those aboard drown` }; }
    if (key === 'battle') return { text: 'battle (every 4 days of war): 3-6% of the winning army and 6-14% of the losing army fall; a ruler can lose a war, a city, or the throne' };
    if (key === 'steal') { const pol = w.policeNear(p, 8) ? 0.2 : 0, succ = Math.max(0.15, Math.min(0.85, r.success + 0.12 * (p.tr.int - 1) - pol)); return { success: succ, text: `steal: ${(succ * 100).toFixed(0)}% success, caught & hunted by ${(w.hasPolice ? 80 : 45)}% of witnesses${pol ? ' (police nearby)' : ''}` }; }
    if (key === 'attack') return { text: 'attack: wounds the victim, wounded back; killing is murder (wanted for years)' };
    if (key === 'childbirth') { const hosp = w.hospitalNear(p, 3, true), md = r.death * (1 - med) * (hosp ? 0.12 : 1) * frail, inf = r.infant * (1 - med * 0.8) * (hosp ? 0.25 : 1);
      return { death: md, infant: inf, text: `childbirth: ${(md * 100).toFixed(1)}% mother dies, ${(inf * 100).toFixed(0)}% infant dies${hosp ? ' (hospital)' : ''}` }; }
    const acc = r.p * safety * (key === 'build' && e.tier >= 4 ? 2.6 : 1), death = Math.min(0.5, r.death * safety * strong * frail);
    return { rate: acc, injury: r.injury, death, text: `${key}: ${(acc * 100).toFixed(2)}% accident per tick (${r.label}); ${(death * 100).toFixed(1)}% of accidents fatal` };
  }
  const ACTION_RISK = { mine: 'mine', chop: 'chop', build: 'build', hunt: 'hunt', steal: 'steal', attack: 'attack', mate: 'childbirth' };

  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(ix, iy, s) { let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(s, 2147483647); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
  function vnoise(x, y, s) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (hash(ix, iy, s) * (1 - u) + hash(ix + 1, iy, s) * u) * (1 - v) + (hash(ix, iy + 1, s) * (1 - u) + hash(ix + 1, iy + 1, s) * u) * v; }
  function fbm(x, y, s) { let a = 1, f = 1, t = 0, n = 0; for (let o = 0; o < 4; o++) { t += a * vnoise(x * f, y * f, s + o * 17); n += a; a *= 0.5; f *= 2; } return t / n; }
  const SYL = ['ka', 'ru', 'mo', 'ta', 'ni', 'lo', 'sa', 'be', 'or', 'an', 'el', 'ur', 'gi', 'da', 'ze', 'mi'];
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const PERS = ['brave', 'social', 'greed', 'aggr', 'honest', 'curious'], PERS_LABEL = ['Bravery', 'Sociability', 'Greed', 'Aggression', 'Honesty', 'Curiosity'];

  class World {
    constructor(o = {}) {
      const dim = G.Civ.sizes[o.size] || G.Civ.sizes.small; G.Civ.setSize(dim[0], dim[1]); this.area = W * H / 10752; this.regrow = o.regrow || 1; this.size = o.size && G.Civ.sizes[o.size] ? o.size : 'small';   // map size: every module follows through a hook
      this.opts = o; this.seed = o.seed || 1; this.R = rng(this.seed * 7 + 3); this.W = W; this.H = H; this.tick = 0; this.nextId = 1;
      this.K = 0; this.era = 0; this.people = []; this.buildings = []; this.events = []; this.stats = []; this.obits = []; this.graves = []; this.byId = new Map();
      this.births = 0; this.deaths = { starve: 0, cold: 0, age: 0, disease: 0, accident: 0, childbirth: 0, infant: 0, violence: 0, war: 0, other: 0 };
      this.eaten = 0; this.built = 0; this.shares = 0; this.taught = 0; this.drought = 0; this.crimes = 0; this.arrests = 0; this.thefts = 0; this.murders = 0; this.crimeYear = 0; this.accidents = 0; this.hospitalVisits = 0; this.couples = 0;
      this.firsts = {}; this.milestone = 100; this.recentStarve = 0; this.hasPolice = false; this.staffed = 0; this.doctors = 0; this.officers = 0; this.nations = [null]; this.owner = globalThis.Kernels ? globalThis.Kernels.array(Uint8Array, W * H, this) : new Uint8Array(W * H); this.totals = { terror: 0, overthrows: 0, dictators: 0, civilwars: 0, wars: 0, warDead: 0 }; this.wars = [];
      this.genTerrain(); if (this.river && !o.regrow) this.regrow = 1.3; this.bGrid = new Int16Array(W * H).fill(-1); this._kOff = this.kernelSetup(); if (this.initSystems) this.initSystems();
      const brains = o.brains || Array.from({ length: o.founders || 30 }, () => new Brain(N_IN, [24, 16], N_OUT, false));
      this.placeFounders(brains); if (this.opts.startK) this.headStart(this.opts.startK); this.sample();
    }
    get popCap() { return Math.round(POPCAP[this.era] * this.area * (1 + 0.17 * (this.liveNations().length - 1 || 0) / Math.sqrt(this.area))); }                         // carrying capacity rises with each age (farming, medicine, cities)
    get treasury() { let t = 0; for (const n of this.nations) if (n) t += n.treasury; return t; }
    set treasury(v) { if (this.nations[1]) this.nations[1].treasury = v; }
    nat(p) { return this.nations[p.nation] || this.nations[1]; }
    countN(type, nid) { let n = 0; for (const b of this.buildings) if (b.type === type && b.nation === nid) n++; return n; }
    liveNations() { return this.nations.filter(n => n && n.alive); }
    get year() { return this.tick / YEAR; }
    get dayNo() { return Math.floor(this.tick / TPD) + 1; }
    get hour() { return (this.tick % TPD) / TPD * 24; }
    get dayOfYear() { return Math.floor((this.tick % YEAR) / TPD) + 1; }
    lightAt(h) { return h >= 6 && h <= 18 ? clamp(Math.sin(Math.PI * (h - 6) / 12) * 1.6 + 0.05, 0, 1) : 0; }
    get light() { return this.lightAt(this.hour); }
    get night() { return this.light < 0.3; }
    get medicine() { return Math.min(0.92, ERAS[this.era].med + (this.mods ? this.mods.med : 0)); }
    get eraInfo() { return ERAS[this.era]; }
    get season() { return (this.tick % YEAR) / YEAR; }
    get winter() { return this.season >= 0.75; }
    growth() { return (this.drought > 0 ? 0.25 : 1) * [1, 1.3, 0.9, 0.12][Math.min(3, (this.season * 4) | 0)]; }
    gauss() { const u = this.R() || 1e-9, v = this.R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

    genTerrain() {
      const s = this.seed, N = W * H, K = globalThis.Kernels, A = K ? (T, n) => K.array(T, n, this) : (T, n) => new T(n);   // the arrays the Rust kernels read live in wasm memory
      this.terrain = A(Uint8Array, N); this.bType = A(Uint8Array, N);
      const food = this.food = A(Float32Array, N), fmax = this.foodMax = A(Float32Array, N), wood = this.wood = A(Float32Array, N), wmax = this.woodMax = A(Float32Array, N);
      const stone = this.stone = A(Float32Array, N), smax = this.stoneMax = A(Float32Array, N); this.farm = A(Uint8Array, N);
      const WG = globalThis.WorldGen;
      if (WG && !this.opts.legacyTerrain) {                                                  // the world generator (js/worldgen.js): map types, climate, biomes, rivers, lakes
        const g = WG.generate({ seed: s, mapType: this.opts.mapType, water: this.opts.water, W, H }), fm = this.opts.foodMult || 1;
        this.terrain.set(g.terrain); this.biome = g.biome; this.river = g.river; this.elev = g.elev; this.sea = g.sea; this.mapType = g.type; this.climate = { temp: g.temp, moist: g.moist }; fmax.set(g.fmax); wmax.set(g.wmax); smax.set(g.smax);
        for (let i = 0; i < N; i++) { fmax[i] *= fm; const r = hash(i % W, (i / W) | 0, s + 5); food[i] = fmax[i] * (0.6 + 0.4 * r); wood[i] = wmax[i] * 0.8; stone[i] = smax[i]; } return;
      }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, nx = x / W * 2 - 1, ny = y / H * 2 - 1;
        const e = fbm(x / 14, y / 14, s) * 1.15 - 0.45 * Math.pow(Math.hypot(nx, ny * 1.15), 2.2) + 0.12, m = fbm(x / 11 + 40, y / 11 + 40, s + 99);
        let t; if (e < 0.30) t = T.DEEP; else if (e < 0.36) t = T.WATER; else if (e < 0.40) t = T.SAND; else if (e < 0.66) t = m > 0.52 ? T.FOREST : T.GRASS; else if (e < 0.78) t = T.HILL; else t = T.MOUNT;
        this.terrain[i] = t; const r = hash(x, y, s + 5);
        if (t === T.WATER) fmax[i] = 4; else if (t === T.SAND) fmax[i] = 1.2; else if (t === T.GRASS) fmax[i] = 4.5 + r; else if (t === T.FOREST) { fmax[i] = 5.5; wmax[i] = 10 + r * 4; } else if (t === T.HILL) { fmax[i] = 2; wmax[i] = 3; smax[i] = 8 + r * 3; } else if (t === T.MOUNT) { smax[i] = 16 + r * 6; }
        fmax[i] *= (this.opts.foodMult || 1); food[i] = fmax[i] * (0.6 + 0.4 * r); wood[i] = wmax[i] * 0.8; stone[i] = smax[i];
      }
    }
    headStart(K) {                                                                           // scenarios that begin in a later age: knowledge, inventions and era are granted up front
      this.K = K; while (this.era < ERAS.length - 1 && this.K >= ERAS[this.era + 1].at) this.era++; for (let i = 0; i < 8; i++) if (this.checkInventions) this.checkInventions();
      for (const p of this.people) { p.w = 40; p.s = 40; p.f = 8; }                         // a civilisation that starts in a later age brings its tools and stores
    }
    placeFounders(brains) {
      if (this.foundNations) return this.foundNations(brains, this.opts.nations || 1);
      let best = 0, bs = -1;
      for (let k = 0; k < 400; k++) { const x = 8 + ((this.R() * (W - 16)) | 0), y = 8 + ((this.R() * (H - 16)) | 0); let sc = 0; const ok = this.terrain[y * W + x] === T.GRASS;
        for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 2) { const t = this.terrain[(y + dy) * W + x + dx]; sc += t === T.GRASS ? 1 : t === T.FOREST ? 1.4 : t === T.WATER ? 1.2 : t === T.HILL ? 0.6 : t === T.DEEP ? -0.5 : 0; }
        if (ok && sc > bs) { bs = sc; best = y * W + x; } }
      this.start = { x: best % W, y: (best / W) | 0 };
      brains.forEach((b, i) => { let x, y, g = 0; do { x = this.start.x + (this.R() - 0.5) * 9; y = this.start.y + (this.R() - 0.5) * 9; g++; } while (g < 30 && this.terrain[Math.round(y) * W + Math.round(x)] <= T.WATER);
        this.addPerson(b, x, y, { female: i % 2 === 0, ageY: 16 + this.R() * 14, gen: 0 }); });
    }
    addPerson(brain, x, y, o = {}) {
      if (this.river) { const ti = this.tileAt(x, y); if (this.terrain[ti] <= T.WATER && !(this.river[ti] >= 2)) { const s = this.dryNear(x, y); x = s.x; y = s.y; } }          // nobody is born or arrives in the sea
      const rr = () => this.R(), tr = o.traits || { str: 0.85 + rr() * 0.3, int: 0.85 + rr() * 0.3, hard: 0.85 + rr() * 0.3, fert: 0.85 + rr() * 0.3 };
      const pers = o.pers || { brave: 0.15 + rr() * 0.7, social: 0.15 + rr() * 0.7, greed: 0.15 + rr() * 0.7, aggr: 0.15 + rr() * 0.7, honest: 0.2 + rr() * 0.7, curious: 0.15 + rr() * 0.7 };
      const nm = SYL[(rr() * 16) | 0] + SYL[(rr() * 16) | 0];
      const p = { id: this.nextId++, brain, x, y, female: o.female !== undefined ? o.female : rr() < 0.5, ageT: (o.ageY || 0) * YEAR, age0: (o.ageY || 0) * YEAR, hunger: 0.2, energy: 1, health: 1, f: 0, w: 0, s: 0,
        home: -1, tr, pers, gen: o.gen || 0, mother: o.mother || null, father: o.father || null, alive: true, act: 0, cd: 0, kids: 0, builtN: 0, eatenN: 0, bornT: this.tick, mx: 0, my: 0,
        fatigue: 0, coin: 0, occ: null, shel: false, scan: null, foodPos: null, woodPos: null, stonePos: null, gF: 0, gW: 0, gS: 0, lastHit: null, shared: 0, taughtN: 0, teachCd: 0, plots: 0, nation: o.nation || 1, office: null, soldier: false, cause: null, detail: null, cured: 0, unpaid: 0, disease: -1, immune: -1, lex: new Map(), hint: null, heardT: -99, cnt: { forage: 0, hunt: 0, chop: 0, mine: 0, build: 0, teach: 0, trade: 0, talk: 0 }, joy: 0.6, stress: 0.15, anger: 0, grief: 0, sick: 0, injury: 0, preg: 0, dadRef: null, partner: null, bonds: new Map(), foes: new Set(), ni: -1, aboard: 0, player: false, goal: null, overseas: false, rep: 0.5, job: null, jail: 0, wanted: 0, crimes: 0, record: 0, story: [], ranked: [0, 0, 0], risk: '', mood: 'Content',
        inp: new Float32Array(N_IN), out: new Float32Array(N_OUT), name: nm[0].toUpperCase() + nm.slice(1) };
      p.story.push(`Born in year ${Math.floor(this.year)}${o.mother ? ' to ' + o.mother.name + (o.father ? ' and ' + o.father.name : '') : ''}`);
      this.people.push(p); this.byId.set(p.id, p); return p;
    }
    log(text, kind) { this.events.push({ year: Math.floor(this.year), text, kind: kind || 'info' }); if (this.events.length > 500) this.events.shift(); }
    first(key, text, kind) { if (!this.firsts[key]) { this.firsts[key] = this.year; this.log(text, kind || 'first'); } }
    dryNear(x, y) { for (let r = 1; r <= 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const xx = Math.round(x) + dx, yy = Math.round(y) + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && this.terrain[yy * W + xx] >= T.SAND) return { x: xx, y: yy }; } return { x, y }; }
    tileAt(x, y) { return clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1); }
    story(p, text) { p.story.push(`Y${Math.floor(this.year)}: ${text}`); if (p.story.length > 14) p.story.splice(1, 1); }
    placeBuilding(type, x, y, tier, nation) { const i = this.tileAt(x, y), b = { id: this.buildings.length, x: i % W, y: (i / W) | 0, type, tier, occ: 0, used: 0, owner: 0, nation: nation || 1, born: this.tick }; this.buildings.push(b); this.bGrid[i] = b.id; this.bType[i] = btypeCode(type); this.built++; this.tally('built'); return b; }
    buildAt(p, type, tier) {
      const i = this.tileAt(p.x, p.y), b = { id: this.buildings.length, x: i % W, y: (i / W) | 0, type, tier, occ: 0, used: 0, owner: p.id, nation: p.nation, born: this.tick };
      this.buildings.push(b); this.bGrid[i] = b.id; this.bType[i] = btypeCode(type); this.built++; p.builtN++; this.tally('built'); return b;
    }
    // ---- relationships
    bond(p, o, d) { if (p === o) return; const v = clamp((p.bonds.get(o.id) || 0) + d, -1, 1); p.bonds.set(o.id, v); if (v < -0.3) p.foes.add(o.id); else if (p.foes.size) p.foes.delete(o.id);
      if (p.bonds.size > 12) { let wk = null, wv = 9; for (const [k, x] of p.bonds) if (Math.abs(x) < wv && (!p.partner || p.partner.id !== k)) { wv = Math.abs(x); wk = k; } if (wk !== null) { p.bonds.delete(wk); p.foes.delete(wk); } } }
    kin(p, o) { return !!((p.mother && p.mother === o) || (p.father && p.father === o) || (o.mother && o.mother === p) || (o.father && o.father === p) || (p.mother && p.mother === o.mother)); }
    policeNear(p, rad) { if (!this.officers) return false; for (const o of this.people) if (o.job === 'police' && o.alive && Math.abs(o.x - p.x) < rad && Math.abs(o.y - p.y) < rad) return true; return false; }
    hospitalNear(p, rad, needStaff) { const px = Math.round(p.x), py = Math.round(p.y); for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const x = px + dx, y = py + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const b = this.bGrid[y * W + x]; if (b >= 0 && this.buildings[b].type === 'hospital' && (!needStaff || (this.nations[this.buildings[b].nation] || {}).staffed > 0.3)) return this.buildings[b]; } return null; }
    nearType(p, type, rad) { const px = Math.round(p.x), py = Math.round(p.y); for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const x = px + dx, y = py + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const b = this.bGrid[y * W + x]; if (b >= 0 && this.buildings[b].type === type) return b; } return -1; }
    count(type) { let n = 0; for (const b of this.buildings) if (b.type === type) n++; return n; }

    // ---- sensing
    kPrepare() {                                                                             // snapshot positions for the Rust neighbour grid (once per tick)
      const o = this._kOff, P = this.people, n = P.length; o.n = 0; if (n > o.cap) return;
      const lo = 14 * YEAR, hi = 50 * YEAR; this._snap = P.slice();
      for (let i = 0; i < n; i++) { const q = P[i]; q.ni = i; o.xs[i] = q.x; o.ys[i] = q.y; o.fl[i] = (q.female ? 1 : 0) | (q.ageT > lo && q.ageT < hi && !q.preg ? 2 : 0) | (q.cd === 0 ? 4 : 0) | (q.wanted > 0 ? 8 : 0) | (q.sick > 0.25 || q.injury > 0.3 ? 16 : 0); }
      const K = globalThis.Kernels; if (K.x.neigh_build(n, K.offset(o.xs), K.offset(o.ys), K.offset(o.fl))) o.n = n;
    }
    ecoSetup(K) {                                                                            // buffers for the regrowth, territory and sea-route kernels (null: those run in JS)
      const N = W * H, MAXST = 24000, o = a => K.offset(a); if (!o(this.foodMax) || !o(this.woodMax) || !o(this.stoneMax) || !o(this.farm) || !o(this.owner)) return null;
      const best = K.array(Float32Array, N, this), stamps = K.array(Int32Array, MAXST * 4, this), sea = K.array(Uint8Array, N, this), goal = K.array(Uint8Array, N, this), par = K.array(Int32Array, N, this), queue = K.array(Int32Array, N, this);
      if (![best, stamps, sea, goal, par, queue].every(a => o(a))) return null; return { best, stamps, sea, goal, par, queue, maxStamps: MAXST, seaReady: false };
    }
    kernelSetup() {                                                                          // offsets of the shared arrays for the Rust tile-scan kernel (null: pure-JS path)
      const K = globalThis.Kernels; if (!K || !K.ok || !K.enabled) return null;
      const f = K.offset(this.food), w = K.offset(this.wood), s = K.offset(this.stone), t = K.offset(this.terrain), b = K.offset(this.bType), out = K.alloc(24 * 8, this);
      if (!f || !w || !s || !t || !b || !out) return null; const CAP = 8192, xs = K.array(Float64Array, CAP, this), ys = K.array(Float64Array, CAP, this), fl = K.array(Uint8Array, CAP, this), nout = K.alloc(14 * 8, this), lidx = K.alloc(96 * 4, this), ld = K.alloc(96 * 4, this);
      if (!K.offset(xs) || !K.offset(ys) || !K.offset(fl) || !nout || !lidx || !ld) return null;
      const eco = this.ecoSetup(K); return { eco, food: f, wood: w, stone: s, terr: t, bt: b, out, ov: new Float64Array(K.mem.buffer, out, 24), xs, ys, fl, cap: CAP, n: 0, nout, nv: new Float64Array(K.mem.buffer, nout, 14), lidx, ld, li: new Uint32Array(K.mem.buffer, lidx, 96), ldv: new Float32Array(K.mem.buffer, ld, 96) };
    }
    sense(p, grid) {
      const KO = globalThis.Kernels && globalThis.Kernels.ok && globalThis.Kernels.enabled ? globalThis.Kernels : null;
      const inp = p.inp, px = clamp(Math.round(p.x), 0, W - 1), py = clamp(Math.round(p.y), 0, H - 1), t0 = py * W + px;
      let bf = 1e9, fx = 0, fy = 0, fa = 0, bw = 1e9, wx = 0, wy = 0, wa = 0, bs = 1e9, sx = 0, sy = 0, sa = 0, bq = 1e9, qx = 0, qy = 0, bb = 1e9, hx = 0, hy = 0, hs = 0, bh = 1e9, hox = 0, hoy = 0, hop = 0, bm = 1e9, mkx = 0, mky = 0, mkp = 0;
      // the tile scan (resources, water, buildings) is cached per person: it only changes when they move or resources regrow
      const sc = p.scan || (p.scan = new Array(33).fill(0));
      if (!(sc[32] === 1 && this.tick - sc[0] <= 8 && Math.abs(sc[1] - p.x) < 1.5 && Math.abs(sc[2] - p.y) < 1.5)) {
      if (KO && this._kOff) { const o = this._kOff; KO.x.scan_tiles(o.food, o.wood, o.stone, o.terr, o.bt, W, H, px, py, R, 52, o.out); const q = o.ov;
        bf = q[0]; fx = q[1]; fy = q[2]; fa = q[3]; bw = q[4]; wx = q[5]; wy = q[6]; wa = q[7]; bs = q[8]; sx = q[9]; sy = q[10]; sa = q[11]; bq = q[12]; qx = q[13]; qy = q[14]; bb = q[15]; hx = q[16]; hy = q[17]; hs = bb < 1e8 ? 1 : 0; bh = q[18]; hox = q[19]; hoy = q[20]; hop = bh < 1e8 ? 1 : 0; bm = q[21]; mkx = q[22]; mky = q[23]; mkp = bm < 1e8 ? 1 : 0;
      } else {
      for (let dy = -R; dy <= R; dy++) { const y = py + dy; if (y < 0 || y >= H) continue;
        for (let dx = -R; dx <= R; dx++) { const x = px + dx; if (x < 0 || x >= W) continue; const d2 = dx * dx + dy * dy; if (d2 > 52) continue; const i = y * W + x;
          if (this.food[i] > 0.5 && d2 < bf) { bf = d2; fx = dx; fy = dy; fa = this.food[i]; }
          if (this.wood[i] > 1 && d2 < bw) { bw = d2; wx = dx; wy = dy; wa = this.wood[i]; }
          if (this.stone[i] > 1 && d2 < bs) { bs = d2; sx = dx; sy = dy; sa = this.stone[i]; }
          if (this.terrain[i] <= T.WATER && d2 < bq) { bq = d2; qx = dx; qy = dy; }
          const b = this.bGrid[i]; if (b >= 0) { const B = this.buildings[b];
            if (B.type === 'hospital' && d2 < bh) { bh = d2; hox = dx; hoy = dy; hop = 1; }
            else if (B.type === 'market' && d2 < bm) { bm = d2; mkx = dx; mky = dy; mkp = 1; }
            else if ((B.type === 'house' || B.type === 'fire') && d2 < bb) { bb = d2; hx = dx; hy = dy; hs = 1; } } } }
      }
        sc[0] = this.tick; sc[1] = p.x; sc[2] = p.y; sc[3] = px; sc[4] = py; sc[5] = bf; sc[6] = fx; sc[7] = fy; sc[8] = fa; sc[9] = bw; sc[10] = wx; sc[11] = wy; sc[12] = wa; sc[13] = bs; sc[14] = sx; sc[15] = sy; sc[16] = sa; sc[17] = bq; sc[18] = qx; sc[19] = qy;
        sc[20] = hs; sc[21] = hx; sc[22] = hy; sc[23] = hop; sc[24] = hox; sc[25] = hoy; sc[26] = mkp; sc[27] = mkx; sc[28] = mky; sc[29] = bb; sc[30] = bh; sc[31] = bm; sc[32] = 1;
      } else {
        const ox = sc[3] - px, oy = sc[4] - py; bf = sc[5]; fx = sc[6] + ox; fy = sc[7] + oy; fa = sc[8]; bw = sc[9]; wx = sc[10] + ox; wy = sc[11] + oy; wa = sc[12]; bs = sc[13]; sx = sc[14] + ox; sy = sc[15] + oy; sa = sc[16]; bq = sc[17]; qx = sc[18] + ox; qy = sc[19] + oy;
        hs = sc[20]; hx = sc[21] + ox; hy = sc[22] + oy; hop = sc[23]; hox = sc[24] + ox; hoy = sc[25] + oy; mkp = sc[26]; mkx = sc[27] + ox; mky = sc[28] + oy; bb = sc[29]; bh = sc[30]; bm = sc[31];
      }
      inp[0] = p.hunger; inp[1] = p.energy; inp[2] = p.health; inp[3] = Math.min(1, p.ageT / YEAR / 70);
      const sn = this.season * 6.2832; inp[4] = Math.sin(sn); inp[5] = Math.cos(sn);
      inp[6] = Math.min(1, p.f / 8); inp[7] = Math.min(1, p.w / 8); inp[8] = Math.min(1, p.s / 8);
      if (p.home >= 0) { const h = this.buildings[p.home]; inp[9] = 1; inp[10] = clamp((h.x - p.x) / 12, -1, 1); inp[11] = clamp((h.y - p.y) / 12, -1, 1); } else { inp[9] = inp[10] = inp[11] = 0; }
      p.foodPos = bf < 1e8 ? { x: px + fx, y: py + fy } : null; p.woodPos = bw < 1e8 ? { x: px + wx, y: py + wy } : null; p.stonePos = bs < 1e8 ? { x: px + sx, y: py + sy } : null;
      inp[12] = fx / R; inp[13] = fy / R; inp[14] = Math.min(1, fa / 6); inp[15] = wx / R; inp[16] = wy / R; inp[17] = Math.min(1, wa / 10); inp[18] = sx / R; inp[19] = sy / R; inp[20] = Math.min(1, sa / 10);
      inp[21] = qx / R; inp[22] = qy / R; inp[23] = bq < 1e8 ? 1 : 0;
      let pd = 1e9, pxo = 0, pyo = 0, md = 1e9, mxo = 0, myo = 0, mok = 0, crowd = 0, td = 1e9, txo = 0, tyo = 0, tp = 0, atd = 1e9, axo = 0, ayo = 0, ap = 0;
      const cx = (p.x / 7) | 0, cy = (p.y / 7) | 0, kn = KO && this._kOff && p.ni >= 0 && p.ni < this._kOff.n ? this._kOff : null;
      if (kn) {                                                                                   // Rust neighbour query over the tick-start snapshot (same cell order and tie-breaks as the JS loop below)
        KO.x.neigh_query(p.ni, p.x, p.y, p.female ? 1 : 0, kn.nout); const v = kn.nv;
        crowd = v[0]; pd = v[1]; pxo = v[2]; pyo = v[3]; md = v[4]; mxo = v[5]; myo = v[6]; mok = v[7]; td = v[8]; txo = v[9]; tyo = v[10]; tp = td < 1e8 ? 1 : 0; atd = v[11]; axo = v[12]; ayo = v[13]; ap = atd < 1e8 ? 1 : 0;
        if (p.foes.size) for (const id of p.foes) { const o = this.byId.get(id); if (!o || o.ni < 0 || o.ni >= kn.n) continue;           // foes count as threats too (a Set lookup, so it stays in JS)
          if (Math.abs(((kn.ys[o.ni] / 7) | 0) - cy) > 1 || Math.abs(((kn.xs[o.ni] / 7) | 0) - cx) > 1) continue;
          const dx = kn.xs[o.ni] - p.x, dy = kn.ys[o.ni] - p.y, d2 = dx * dx + dy * dy; if (d2 < td) { td = d2; txo = dx; tyo = dy; tp = 1; } }
      } else
      for (let gy = cy - 1; gy <= cy + 1; gy++) for (let gx = cx - 1; gx <= cx + 1; gx++) { const cell = grid.get(gy * 64 + gx); if (!cell) continue;
        for (const o of cell) { if (o === p) continue; const dx = o.x - p.x, dy = o.y - p.y, d2 = dx * dx + dy * dy; if (d2 < 16) crowd++;
          if (d2 < pd) { pd = d2; pxo = dx; pyo = dy; }
          if (o.female !== p.female && d2 < md && o.ageT > 14 * YEAR && o.ageT < 50 * YEAR && !o.preg) { md = d2; mxo = dx; myo = dy; mok = o.cd === 0 ? 1 : 0.3; }
          if (d2 < td && (o.wanted > 0 || (p.foes.size && p.foes.has(o.id)))) { td = d2; txo = dx; tyo = dy; tp = 1; }
          if ((o.sick > 0.25 || o.injury > 0.3) && d2 < atd) { atd = d2; axo = dx; ayo = dy; ap = 1; } } }
      inp[24] = pd < 1e8 ? clamp(pxo / R, -1, 1) : 0; inp[25] = pd < 1e8 ? clamp(pyo / R, -1, 1) : 0; inp[26] = pd < 1e8 ? 1 - Math.min(1, Math.sqrt(pd) / R) : 0;
      inp[27] = md < 1e8 ? clamp(mxo / R, -1, 1) : 0; inp[28] = md < 1e8 ? clamp(myo / R, -1, 1) : 0; inp[29] = md < 1e8 ? mok : 0;
      inp[30] = hs ? hx / R : 0; inp[31] = hs ? hy / R : 0; inp[32] = hs;
      inp[33] = Math.min(1, this.food[t0] / 6); inp[34] = Math.min(1, this.wood[t0] / 10); inp[35] = Math.min(1, this.stone[t0] / 10); inp[36] = this.terrain[t0] <= T.WATER ? 1 : 0;
      inp[37] = this.era / 6; inp[38] = Math.min(1, crowd / 8);
      const ps = p.pers; inp[39] = ps.brave; inp[40] = ps.social; inp[41] = ps.greed; inp[42] = ps.aggr; inp[43] = ps.honest; inp[44] = ps.curious;
      inp[45] = p.joy; inp[46] = p.stress; inp[47] = p.anger; inp[48] = p.sick; inp[49] = p.injury; inp[50] = p.preg > 0 ? 1 : 0; inp[51] = p.rep;
      if (p.partner && p.partner.alive) { const dx = p.partner.x - p.x, dy = p.partner.y - p.y; inp[52] = clamp(dx / 14, -1, 1); inp[53] = clamp(dy / 14, -1, 1); inp[54] = Math.hypot(dx, dy) < 18 ? 1 : 0.4; } else { inp[52] = inp[53] = inp[54] = 0; }
      inp[55] = tp ? clamp(txo / R, -1, 1) : 0; inp[56] = tp ? clamp(tyo / R, -1, 1) : 0; inp[57] = tp;
      inp[58] = hop ? hox / R : 0; inp[59] = hop ? hoy / R : 0; inp[60] = hop;
      inp[61] = ap ? clamp(axo / R, -1, 1) : 0; inp[62] = ap ? clamp(ayo / R, -1, 1) : 0; inp[63] = ap;
      inp[64] = p.job === 'police' ? 1 : 0; inp[65] = p.job === 'doctor' ? 1 : 0; inp[66] = p.wanted > 0 ? 1 : 0;
      const lt = this.light, hr = this.hour / 24 * 6.2832; inp[67] = lt; inp[68] = Math.sin(hr); inp[69] = Math.cos(hr); inp[70] = p.fatigue; inp[71] = clamp(p.coin / 30, 0, 1); inp[72] = this.jobCode ? this.jobCode(p) : 0;
      inp[73] = mkp ? clamp(mkx / R, -1, 1) : 0; inp[74] = mkp ? clamp(mky / R, -1, 1) : 0; inp[75] = mkp;
      if (p.hint && this.tick - p.hint.t < 80) { inp[76] = clamp((p.hint.x - p.x) / R, -1, 1); inp[77] = clamp((p.hint.y - p.y) / R, -1, 1); inp[78] = 1; } else { inp[76] = inp[77] = inp[78] = 0; }
      inp[79] = this.tick - p.heardT < 12 ? 1 : 0; inp[80] = 1;
      for (let k = 0; k < N_IN; k++) { const v = inp[k]; if (!(v >= -1 && v <= 1)) inp[k] = v > 1 ? 1 : v < -1 ? -1 : 0; }      // sanitise: brains only ever see finite values in [-1, 1]
    }
    sheltered(p) {
      if (p.home >= 0) { const h = this.buildings[p.home]; if (h.type && Math.abs(h.x - p.x) < 2.2 && Math.abs(h.y - p.y) < 2.2) return true; }
      const px = Math.round(p.x), py = Math.round(p.y);
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = px + dx, y = py + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const b = this.bGrid[y * W + x]; if (b >= 0) { const t = this.buildings[b].type; if (t && t !== 'monument' && Math.abs(dx) + Math.abs(dy) <= 4) return true; } }
      return false;
    }
    // the people near p, nearest first, from the Rust neighbour grid (tick-start positions); null when the kernels are off
    neigh(p, rad) {
      const kn = this._kOff, K = globalThis.Kernels; if (!kn || !K || !K.enabled || p.ni < 0 || p.ni >= kn.n || !this._snap) return null;
      if (this._nlT !== this.tick || this._nlP !== p) { const c = K.x.neigh_list(p.ni, p.x, p.y, 72.25, kn.lidx, kn.ld, 96), out = this._nl || (this._nl = []), s = this._snap, li = kn.li; out.length = c; for (let k = 0; k < c; k++) out[k] = s[li[k]]; this._nlC = c; this._nlT = this.tick; this._nlP = p; }   // one scan of radius 8.5 serves every query this person makes this tick
      const r2 = rad * rad, ld = kn.ldv; let n = 0; while (n < this._nlC && ld[n] < r2) n++; this._nlN = n; return this._nl;
    }
    nearest(p, grid, pred, rad) {
      const L = this.neigh(p, rad); if (L) { for (let k = 0, n = this._nlN; k < n; k++) { const o = L[k]; if (pred(o)) return o; } return null; }
      let best = null, bd = rad * rad; const cx = (p.x / 7) | 0, cy = (p.y / 7) | 0;
      for (let gy = cy - 1; gy <= cy + 1; gy++) for (let gx = cx - 1; gx <= cx + 1; gx++) { const cell = grid.get(gy * 64 + gx); if (!cell) continue;
        for (const o of cell) { const dx = o.x - p.x, dy = o.y - p.y, d = dx * dx + dy * dy; if (d >= bd || o === p || !pred(o)) continue; bd = d; best = o; } }
      return best;
    }
    within(p, grid, rad, fn) { const L = this.neigh(p, rad); if (L) { const n = this._nlN, tmp = n < 24 ? L.slice(0, n) : L.slice(0, n); for (let k = 0; k < n; k++) { const o = tmp[k]; if (o.alive) fn(o); } return; } const cx = (p.x / 7) | 0, cy = (p.y / 7) | 0, r2 = rad * rad; for (let gy = cy - 1; gy <= cy + 1; gy++) for (let gx = cx - 1; gx <= cx + 1; gx++) { const cell = grid.get(gy * 64 + gx); if (!cell) continue; for (const o of cell) if (o !== p && o.alive && (o.x - p.x) ** 2 + (o.y - p.y) ** 2 < r2) fn(o); } }

    schoolCover() { const n = this.people.length || 1, sch = this.count('school'); return Math.min(1, sch * 130 / n); }
    tally(k, n) { this.today[k] = (this.today[k] || 0) + (n === undefined ? 1 : n); }
    shielded(p) { const n = this.nations[p.nation]; return !!(n && n.shield > this.year); }
    infect(o, disease) { if (disease > 0 && this.shielded(o)) return; o.sick = 0.45 + this.R() * 0.35; o.disease = disease; const ob = this.outbreaks[disease]; if (ob) { ob.infected++; this.tally('infected'); } this.story(o, 'caught ' + (ob ? ob.name : 'an illness')); }
    hit(p, cause, detail) { p.lastHit = { cause, detail, t: this.tick }; }
    deathCause(p) { const h = p.lastHit; if (h && this.tick - h.t < 300) return h; if (p.hunger >= 1) return { cause: 'starve' }; if (p.sick > 0.2) return { cause: 'disease' }; if (this.winter && !p.shel) return { cause: 'cold' }; if (p.ageT / YEAR > 50) return { cause: 'age' }; return { cause: 'other' }; }
    // ---- accidents: roll the risk table
    accident(p, key) {
      const r = riskOf(this, p, key); if (!r || this.R() >= r.rate) return false; const base = RISK[key];
      p.injury = Math.min(1, p.injury + r.injury); p.health -= base.dmg; p.stress = Math.min(1, p.stress + 0.2); p.joy = Math.max(0, p.joy - 0.1); this.hit(p, 'accident', base.label); this.accidents++; this.tally('accidents');
      this.story(p, `injured in a ${base.label}`);
      if (this.R() < r.death) { p.health = 0; } return true;
    }

    // ---- one tick
    step() {
      if (this.tick % TPD === 0 && this.tick > 0 && this.dailyTick) this.dailyTick();
      const era = ERAS[this.era], g = this.growth() * (this.mods ? this.mods.farm : 1);
      if (this.tick % 15 === 0 && this._kOff && this._kOff.eco && globalThis.Kernels.enabled) { const K = globalThis.Kernels, o = this._kOff, RG = 15; K.x.regrow(W * H, o.food, K.offset(this.foodMax), o.wood, K.offset(this.woodMax), o.stone, K.offset(this.stoneMax), K.offset(this.farm), era.farm * g * RG, 0.003 * g * RG * (this.regrow || 1), 0.0006 * RG, 0.00012 * RG); }
      else if (this.tick % 15 === 0) { const RG = 15, RGF = this.regrow || 1; for (let i = 0; i < W * H; i++) {                     // resources regrow every 15 ticks (x15): same rate, a third of the work
        if (this.farm[i]) { if (this.food[i] < this.foodMax[i]) this.food[i] = Math.min(this.foodMax[i], this.food[i] + era.farm * g * RG); }
        else if (this.food[i] < this.foodMax[i]) this.food[i] = Math.min(this.foodMax[i], this.food[i] + 0.003 * g * RG * RGF);
        if (this.wood[i] < this.woodMax[i]) this.wood[i] = Math.min(this.woodMax[i], this.wood[i] + 0.0006 * RG);
        if (this.stone[i] < this.stoneMax[i]) this.stone[i] = Math.min(this.stoneMax[i], this.stone[i] + 0.00012 * RG);
      } }
      if (this.shipsStep) this.shipsStep();
      const grid = new Map(); for (const p of this.people) { const k = ((p.y / 7) | 0) * 64 + ((p.x / 7) | 0); let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(p); }
      if (this._kOff && globalThis.Kernels.enabled) this._kOff.n = 0, this.kPrepare();
      for (const b of this.buildings) b.used = 0;
      let kGain = 0;
      for (const p of this.people) {
        if (!p.alive) continue;
        const ageY = p.ageT / YEAR, child = ageY < 10; p.ageT++; if (p.cd > 0) p.cd--; if (p.teachCd > 0) p.teachCd--; if (p.wanted > 0) p.wanted--; if (p.grief > 0) p.grief--;
        if ((this.tick + p.id) % 6 === 0) p.shel = this.sheltered(p);
        this.physio(p, era, child);
        if (!p.alive) continue;
        if (p.aboard) { const sh = this.ships && this.ships.find(x => x.id === p.aboard); if (sh) { p.x = sh.x; p.y = sh.y; p.act = A.rest; if (p.hunger > 0.5 && p.f >= 1) { p.f -= 1; p.hunger = Math.max(0, p.hunger - 0.35); } continue; } p.aboard = 0; }          // passengers ride along
        if (p.sick > 0.3 && p.disease > 0 && (this.tick + p.id) % 2 === 0) this.within(p, grid, 1.8, o => { if (o.sick === 0 && o.immune !== p.disease && this.R() < 0.03 * (1 - o.tr.hard * 0.25) * (1 - this.medicine * 0.7)) this.infect(o, p.disease); });
        if (p.jail > 0) { p.jail--; p.hunger = Math.min(p.hunger, 0.55); p.energy = Math.min(1, p.energy + 0.004); p.anger = Math.max(0, p.anger - 0.002); continue; }
        if (p.player) { if (this.playerTick) this.playerTick(p); continue; }                                                   // a human controls this person: no autonomous decisions
        if (this.tick % 25 === 0 && p.job) p.f = Math.min(14, p.f + 1);                                                              // public ration in food
        if (child) { this.childStep(p, grid); continue; }
        if (p.home < 0) { const px = Math.round(p.x), py = Math.round(p.y);
          for (let dy = -2; dy <= 2 && p.home < 0; dy++) for (let dx = -2; dx <= 2; dx++) { const x = px + dx, y = py + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const b = this.bGrid[y * W + x];
            if (b >= 0) { const B = this.buildings[b]; if (B.type === 'house' && B.occ < CAP[B.tier]) { p.home = b; B.occ++; break; } } } }
        if (p.home < 0 && p.hunger < 0.75 && (this.tick + p.id) % 5 === 0) kGain += this.tryBuild(p, era) * p.tr.int;                    // nesting instinct
        if (p.job !== 'police' && p.act !== A.rest && (this.tick + p.id) % 3 === 0) {                                              // impulses: desperation theft and rage, driven by personality and mood
          if (p.hunger > 0.85 && p.f < 0.5 && p.pers.honest < 0.5 && this.R() < 0.15 * (0.5 + p.pers.greed)) this.steal(p, grid);
          else if (p.anger > 0.75 && p.pers.aggr > 0.55 && p.foes.size && this.R() < 0.07) this.attack(p, grid);
        }
        if ((this.tick + p.id) % 3 === 0 && this.duty(p, grid)) continue;                                                       // public duty: police arrest, doctors treat, the sick seek hospitals
        if (p.hunger > 0.8 && p.f >= 1) { p.f -= 1; p.hunger = Math.max(0, p.hunger - 0.35); this.eaten++; p.eatenN++; }               // starving reflex
        if (p.energy <= 0.02 || p.fatigue > 0.92) { p.act = A.rest; p.energy = Math.min(1, p.energy + 0.02); p.fatigue = Math.max(0, p.fatigue - 0.08); if (p.fatigue > 0.95) p.health -= 0.0004; continue; }   // collapse into sleep
        const asleep = p.act === A.rest && this.night && p.fatigue > 0.2;                                                  // sleepers do not re-decide until morning
        if (!asleep && (this.tick + p.id) % 3 === 0) {
          this.sense(p, grid); const out = p.brain.forward(p.inp); p.out = out; p.mx = out[0]; p.my = out[1];
          let a = -1, bv = 0, r1 = -9, r2 = -9, r3 = -9, i1 = 0, i2 = 0, i3 = 0;
          for (let k = 0; k < ACTIONS.length; k++) { const v = out[2 + k]; if (v > bv) { bv = v; a = k; } if (v > r1) { r3 = r2; i3 = i2; r2 = r1; i2 = i1; r1 = v; i1 = k; } else if (v > r2) { r3 = r2; i3 = i2; r2 = v; i2 = k; } else if (v > r3) { r3 = v; i3 = k; } }
          p.act = a < 0 ? 0 : a; p.ranked = [i1, i2, i3]; const rk = ACTION_RISK[ACTIONS[p.act]]; p.risk = rk ? (riskOf(this, p, rk) || {}).text || '' : '';
          if (((this.tick + p.id) / 3 | 0) % 2 === 0) this.mind(p, grid);
        }
        kGain += this.act(p, grid, era) * p.tr.int * (0.7 + 0.5 * p.pers.curious) * (p.joy > 0.7 ? 1.15 : 1) * (this.mods ? this.mods.learn : 1);
      }
      this.K += kGain * 0.9 + this.people.length * 0.000062 * (1 + 0.25 * this.era) * (this.mods ? this.mods.learn : 1) * (1 + 0.8 * this.schoolCover()) * (1 + this.K / 6000);   // ideas build on ideas
      if (this.era < ERAS.length - 1 && this.K >= ERAS[this.era + 1].at && !this.opts.freezeTech) { this.era++; this.log(`${ERAS[this.era].name} begins: ${ERAS[this.era].desc}`, 'era'); this.tally('eras'); this.today.era = ERAS[this.era].name; for (const b of this.buildings) if (b.type === 'hospital' || b.type === 'police' || b.type === 'school' || b.type === 'market') b.tier = this.era; }
      if (this.people.some(p => !p.alive)) this.people = this.people.filter(p => p.alive);
      if (this.drought > 0) this.drought--;
      if (this.tick % 25 === 0) this.staff();
      if (!this.opts.training && this.tick % YEAR === 0 && this.tick > 0) this.yearly();
      this.tick++; if (this.tick % 25 === 0) this.sample();
      if (this.people.length >= this.milestone) { this.log(`Population reaches ${this.milestone}`, 'pop'); this.milestone *= 2; }
    }

    // body: hunger, cold, sickness, injury, pregnancy, ageing -> health
    physio(p, era, child) {
      if (p.health <= 0 && p.alive) { const d = this.deathCause(p); this.kill(p, d.cause, d.detail); return; }          // lethal blows are final: check death before any regeneration
      const tr = p.tr, shelter = p.shel, winter = this.winter, ageY = p.ageT / YEAR, night = this.night, med = this.medicine;
      p.hunger = Math.min(1, p.hunger + 0.0022 * (0.7 + 0.3 * tr.str + 0.1 * tr.int) * (child ? 0.5 : 1) * (p.preg ? 1.25 : 1));
      p.energy = Math.max(0, p.energy - 0.0010 * (child ? 0.5 : 1) * (night ? 1.6 : 1));
      if (!child) if (p.act !== A.rest) p.fatigue = clamp(p.fatigue + 0.02 * (night ? 2.2 : 1) * (p.energy < 0.25 ? 2 : 1), 0, 1);       // sleep debt / exhaustion builds while awake
      if (p.hunger >= 1) { p.health -= 0.0035; }
      if (winter && !shelter) { p.health -= 0.0022 * (1.2 - 0.5 * tr.hard) * (1 - med * 0.5); }
      if (p.sick > 0) { p.health -= 0.0014 * p.sick * (1 - med * 0.5); p.sick = Math.max(0, p.sick - 0.0007 * (1 + tr.hard * 0.4) * (shelter ? 1.3 : 1)); if (p.sick === 0 && p.disease >= 0) { const ob = this.outbreaks[p.disease]; if (ob) { ob.recovered++; this.tally('recovered'); } p.immune = p.disease; p.disease = -1; } }
      else if (this.R() < 0.00002 * (1 + p.stress * 2 + p.hunger + p.fatigue) * (1 - med * 0.6)) { this.infect(p, 0); }
      if (p.injury > 0) { if (p.injury > 0.5) { p.health -= 0.0006 * (p.injury - 0.5); } p.injury = Math.max(0, p.injury - 0.0005 * (1 + med) * (shelter ? 1.5 : 1)); }
      if (p.hunger < 0.6 && p.energy > 0.2 && p.injury < 0.5 && p.sick < 0.3 && p.fatigue < 0.85) p.health = Math.min(1, p.health + 0.0007 * (1 + med) * (shelter ? 1.5 : 1));
      if (ageY > 50) { p.health -= 0.00035 * ((ageY - 50) / 10) * (1 - med * 0.6); }
      if (p.stress > 0.85) p.health -= 0.0004;
      if (p.preg > 0) { p.preg--; if (p.preg === 0) this.deliver(p); }
      if (p.health <= 0 && p.alive) { const d = this.deathCause(p); this.kill(p, d.cause, d.detail); }
    }
    // mood, relationships and inner life (every decision tick)
    mind(p, grid) {
      const era = ERAS[this.era], ps = p.pers; let friends = 0, partnerNear = 0, threats = 0;
      this.within(p, grid, 5, o => { const b = p.bonds.get(o.id) || 0; if (b > 0.25) friends++; if (b < -0.3 || o.wanted > 0) threats++; if (p.partner === o) partnerNear = 1; });
      const near = this.nearest(p, grid, o => o.alive && !o.jail, 3);
      if (near) { const hostile = near.anger > 0.6 || p.anger > 0.6; this.bond(p, near, hostile ? -0.02 : 0.024 * (0.4 + 0.6 * ps.social) * (this.kin(p, near) ? 2 : 1)); }
      const joyT = clamp(0.55 + (p.shel ? 0.15 : -0.1) - 0.55 * p.hunger + 0.12 * Math.min(2, friends) * ps.social + 0.12 * partnerNear - 0.3 * p.injury - 0.3 * p.sick - (p.grief > 0 ? 0.35 : 0) - 0.15 * (p.jail > 0 ? 1 : 0), 0, 1);
      const stT = clamp(0.1 + 0.5 * p.hunger + (this.winter && !p.shel ? 0.25 : 0) + 0.3 * p.fatigue + 0.25 * Math.min(2, threats) + 0.3 * p.sick + 0.25 * p.injury + 0.1 * (1 - ps.brave) * (threats ? 1 : 0), 0, 1);
      p.joy += (joyT - p.joy) * 0.12; p.stress += (stT - p.stress) * 0.16;
      p.anger = clamp(p.anger + (p.hunger > 0.7 && p.stress > 0.55 ? 0.02 * ps.aggr : 0) - 0.008, 0, 1);
      p.mood = p.grief > 0 ? 'Grieving' : p.anger > 0.55 ? 'Angry' : p.fatigue > 0.75 ? 'Exhausted' : p.stress > 0.65 ? 'Stressed' : p.sick > 0.4 || p.injury > 0.4 ? 'Hurting' : p.joy > 0.72 ? 'Joyful' : p.joy < 0.3 ? 'Sad' : (friends === 0 && ps.social > 0.65 && p.joy < 0.55) ? 'Lonely' : 'Content';
    }
    // duties that come with a job (or with being ill) are habits, not whims: returns true when the person spent this turn on them
    duty(p, grid) {
      const toward = (o, sp) => { const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1; this.moveTo(p, dx / d * sp, dy / d * sp); return d; };
      if (p.job === 'police') { const c = this.nearest(p, grid, q => q.alive && q.wanted > 0 && !q.jail, 8); if (c) { if (toward(c, 0.4) < 1.9) this.arrest(p, grid); return true; } }
      else if (p.job === 'doctor') { const c = this.nearest(p, grid, q => q.alive && (q.sick > 0.2 || q.injury > 0.2), 8); if (c) { if (toward(c, 0.36) < 2.3) this.treat(p, grid); return true; } }
      if ((p.sick > 0.4 || p.injury > 0.5) && this.buildings.length) { let best = null, bd = 100; for (const b of this.buildings) if (b.type === 'hospital') { const d = (b.x - p.x) ** 2 + (b.y - p.y) ** 2; if (d < bd) { bd = d; best = b; } }
        if (best) { if (toward(best, 0.34) < 1.9) this.heal(p); return true; } }
      return false;
    }
    childStep(p, grid) {
      const par = (p.mother && p.mother.alive) ? p.mother : (p.father && p.father.alive) ? p.father : this.nearest(p, grid, o => o.alive && o.ageT > 14 * YEAR, 8);
      if (!par) return; const dx = par.x - p.x, dy = par.y - p.y, d = Math.hypot(dx, dy);
      if (d > 1.8) this.moveTo(p, dx / d * 0.28, dy / d * 0.28);
      if (p.hunger > 0.35 && d < 3 && par.f >= 1) { par.f -= 1; p.hunger = Math.max(0, p.hunger - 0.35); }
      if (p.energy < 0.4) p.energy += 0.01; if (this.tick % 9 === 0) { this.mind(p, grid); if (this.overhear) this.overhear(p, par); }
    }
    moveTo(p, dx, dy) {
      const nx = clamp(p.x + dx, 0, W - 1), ny = clamp(p.y + dy, 0, H - 1), ti = this.tileAt(nx, ny), t = this.terrain[ti]; if (t === T.DEEP) return false;
      if (t === T.WATER && this.river && !(this.river[ti] >= 2) && this.terrain[this.tileAt(p.x, p.y)] >= T.SAND) return false;                    // seas and lakes cannot be walked (rivers can be forded, at a risk); ships cross water
      const sp = SPEED[t] * (1 - 0.5 * p.injury) * (1 - 0.3 * p.fatigue) * (p.preg ? 0.8 : 1) * (this.road && this.road[this.tileAt(nx, ny)] ? 1.4 : 1) * (this.night && !p.shel ? 0.85 : 1), fx = clamp(p.x + dx * sp, 0, W - 1), fy = clamp(p.y + dy * sp, 0, H - 1);
      if (this.river && this.terrain[this.tileAt(p.x, p.y)] >= T.SAND) { const fi = this.tileAt(fx, fy); if (this.terrain[fi] <= T.WATER && !(this.river[fi] >= 2)) return false; }    // a fast step (roads) must not overshoot into the water either
      p.x = fx; p.y = fy; if (this.traffic) { const k = this.tileAt(p.x, p.y); if (this.traffic[k] < 60000) this.traffic[k]++; }
      if (t === T.WATER && this.accident(p, 'wade')) p.cause = 'accident'; return true;
    }

    // returns knowledge gained
    act(p, grid, era) {
      const t = this.tileAt(p.x, p.y), ym = era.yield * (this.mods ? this.mods.yield : 1) * (0.6 + 0.5 * p.tr.str) * (1 - 0.4 * p.injury) * (1 - 0.35 * p.fatigue) * (this.night && !p.shel ? 0.7 : 1) * (1 + ((this.nations[p.nation] || {}).toolBonus || 0)), cn = p.cnt;
      switch (p.act) {
        case A.move: { const m = Math.hypot(p.mx, p.my); if (m < 0.1) return 0; const s = 0.3 * (0.6 + 0.4 * p.energy); this.moveTo(p, p.mx / m * s, p.my / m * s); return 0; }
        case A.forage: { const a = Math.min(this.food[t], 0.5 * ym, 14 - p.f); if (a > 0.01) { this.food[t] -= a; p.f += a; p.gF = (p.gF || 0) + a; cn.forage++; p.fatigue = Math.min(1, p.fatigue + 0.012); this.produce('f', a, p.nation); return 0.0006; } return 0; }
        case A.chop: { const a = Math.min(this.wood[t], 0.35 * ym, 14 - p.w); if (a > 0.01) { this.wood[t] -= a; p.w += a; p.gW = (p.gW || 0) + a; cn.chop++; p.fatigue = Math.min(1, p.fatigue + 0.03); this.produce('w', a, p.nation); this.accident(p, 'chop'); return 0.0005; } return 0; }
        case A.mine: { const a = Math.min(this.stone[t], 0.25 * ym, 14 - p.s); if (a > 0.01) { this.stone[t] -= a; p.s += a; p.gS = (p.gS || 0) + a; cn.mine++; p.fatigue = Math.min(1, p.fatigue + 0.035); this.produce('s', a, p.nation); this.accident(p, 'mine'); return 0.0007; } return 0; }
        case A.eat: if (p.f >= 1 && p.hunger > 0.15) { p.f -= 1; p.hunger = Math.max(0, p.hunger - 0.35); this.eaten++; p.eatenN++; } return 0;
        case A.build: { const k = this.tryBuild(p, era); if (k) { this.accident(p, 'build'); cn.build++; p.fatigue = Math.min(1, p.fatigue + 0.04); } return k; }
        case A.rest: { const sleep = this.night ? 2 : 1; p.energy = Math.min(1, p.energy + (p.shel ? 0.012 : 0.006) * sleep); p.fatigue = Math.max(0, p.fatigue - (p.shel ? 0.09 : 0.05) * (this.night ? 1.6 : 1)); return 0; }
        case A.mate: return this.tryMate(p, grid);
        case A.share: return this.share(p, grid);
        case A.teach: { if (p.teachCd > 0) return 0; const o = this.nearest(p, grid, q => q.alive && q.ageT > 6 * YEAR && q.ageT < p.ageT, 2.5); if (!o || p.energy < 0.15) return 0;
          const a = o.brain.genome, b = p.brain.genome; for (let i = 0; i < a.length; i++) if (this.R() < 0.02) a[i] += 0.2 * (b[i] - a[i]); p.teachCd = 24; p.energy -= 0.002; this.taught++; p.taughtN = (p.taughtN || 0) + 1; cn.teach++; this.bond(p, o, 0.05); this.bond(o, p, 0.05); return 0.004 * (this.nearType(p, 'school', 4) >= 0 ? 3 : 1); }
        case A.farm: { if (this.era < 1 || this.terrain[t] !== T.GRASS || this.farm[t] || this.bGrid[t] >= 0 || p.w < 1) return 0;
          p.w -= 1; this.farm[t] = 1; this.foodMax[t] = 8 + this.era * 1.6; this.food[t] = Math.max(this.food[t], 2); this.first('farm', 'The first farm is planted'); return 0.05; }
        case A.steal: return this.steal(p, grid);
        case A.hunt: return this.hunt(p, t, ym);
        case A.heal: return this.heal(p);
        case A.arrest: return this.arrest(p, grid);
        case A.treat: return this.treat(p, grid);
        case A.attack: return this.attack(p, grid);
        case A.talk: return this.talk ? this.talk(p, grid) : 0;
        case A.trade: return this.trade ? this.trade(p, grid) : 0;
      }
      return 0;
    }

    hunt(p, t, ym) {
      const ter = this.terrain[t]; if (ter < T.GRASS || ter > T.HILL || this.food[t] < 1 || p.preg) return 0; const r = riskOf(this, p, 'hunt'); if (this.R() >= r.rate) return 0;
      const u = this.R();
      if (u < r.success) { const y = (3 + this.R() * 2.5) * ym * 0.8; p.f = Math.min(14, p.f + y); this.food[t] -= 1; p.gF = (p.gF || 0) + y; p.cnt.hunt++; p.fatigue = Math.min(1, p.fatigue + 0.12); this.produce('f', y, p.nation); p.joy = Math.min(1, p.joy + 0.06); this.first('hunt', 'The first big-game hunt feeds the tribe'); return 0.002; }
      if (u < r.success + r.injury * (1 - r.success)) { p.injury = Math.min(1, p.injury + 0.35); p.health -= RISK.hunt.dmg; p.stress = Math.min(1, p.stress + 0.2); this.hit(p, 'accident', RISK.hunt.label); this.accidents++; this.story(p, 'gored while hunting');
        if (this.R() < r.death / Math.max(0.05, 1 - r.success)) p.health = 0; }
      return 0;
    }
    heal(p) {
      const med = this.medicine, h = this.hospitalNear(p, 2, false);
      if (h && h.used < BEDS[h.tier]) { h.used++; this.hospitalVisits++; const k = 1 + 0.8 * ((this.nations[h.nation] || {}).staffed || 0); p.sick = Math.max(0, p.sick - 0.012 * (1 + med) * k); p.injury = Math.max(0, p.injury - 0.014 * (1 + med) * k); p.health = Math.min(1, p.health + 0.003 * (1 + 2 * med) * k); p.stress = Math.max(0, p.stress - 0.01); p.energy = Math.min(1, p.energy + 0.01); p.cured = (p.cured || 0) + 1; return 0.001; }
      p.energy = Math.min(1, p.energy + 0.004); return 0;
    }
    treat(p, grid) {
      const o = this.nearest(p, grid, q => q.alive && (q.sick > 0.15 || q.injury > 0.15), 2.3); if (!o) return 0;
      const eff = (p.job === 'doctor' ? 1 : 0.35) * (this.hospitalNear(p, 3, false) ? 2 : 1) * (0.6 + 0.4 * p.tr.int);
      o.sick = Math.max(0, o.sick - 0.03 * eff); o.injury = Math.max(0, o.injury - 0.03 * eff); o.joy = Math.min(1, o.joy + 0.02); this.bond(o, p, 0.04); p.rep = Math.min(1, p.rep + 0.002); return 0.003;
    }
    share(p, grid) {
      if (p.f < 2) return 0; let best = null, bs = 0.15;
      this.within(p, grid, 2.2, q => { if (q.hunger < 0.45 || q.f >= 3) return; const s = q.hunger + 0.8 * (p.bonds.get(q.id) || 0) + (this.kin(p, q) ? 0.5 : 0) + (p.partner === q ? 0.6 : 0) + 0.3 * p.pers.social - 0.2 * p.pers.greed; if (s > bs) { bs = s; best = q; } });
      if (!best) return 0; p.f -= 1; best.hunger = Math.max(0, best.hunger - 0.35); this.shares++; p.shared = (p.shared || 0) + 1; this.bond(best, p, 0.15); this.bond(p, best, 0.08);
      p.joy = Math.min(1, p.joy + 0.03 * p.pers.social); best.joy = Math.min(1, best.joy + 0.08); p.rep = Math.min(1, p.rep + 0.01); return 0.002;
    }

    // ---- crime and law
    steal(p, grid) {
      if (p.job === 'police') return 0; const v = this.nearest(p, grid, q => q.alive && !q.jail && (q.f > 1 || q.w > 1 || q.s > 1), 2.2); if (!v) return 0;
      const r = riskOf(this, p, 'steal'); this.thefts++;
      if (this.R() < r.success) { const f = Math.min(v.f, 2), w = Math.min(v.w, 1), s = Math.min(v.s, 1); v.f -= f; v.w -= w; v.s -= s; p.f = Math.min(14, p.f + f); p.w = Math.min(14, p.w + w); p.s = Math.min(14, p.s + s); p.joy = Math.min(1, p.joy + 0.04); this.reportCrime(p, v, 1, 'theft', false); }
      else { if (this.R() < 0.5) { p.injury = Math.min(1, p.injury + 0.15); p.health -= 0.05 * v.tr.str; this.hit(p, 'violence', 'beaten while stealing'); } this.reportCrime(p, v, 1, 'theft', true); }
      return 0;
    }
    attack(p, grid) {
      let v = null, bs = 0.15; this.within(p, grid, 2.2, q => { if (q.jail) return; const s = -(p.bonds.get(q.id) || 0) + (q.wanted > 0 ? 1 : 0); if (s > bs) { bs = s; v = q; } }); if (!v) return 0;   // only ever strikes someone it has a quarrel with (or a known criminal)
      const dmg = 0.1 + 0.12 * p.tr.str; v.health -= dmg; v.injury = Math.min(1, v.injury + 0.25); this.hit(v, 'violence', `killed by ${p.name}`); v.anger = Math.min(1, v.anger + 0.4); p.health -= 0.04 * v.tr.str; p.injury = Math.min(1, p.injury + 0.08);
      this.bond(v, p, -0.8); p.stress = Math.min(1, p.stress + 0.1 * p.pers.honest + 0.05);
      const lawful = v.wanted > 0 && !(this.nat(p) && this.nat(p).hasPolice); // vigilante justice against a known criminal is tolerated
      if (v.health <= 0) { this.murders++; this.reportCrime(p, v, lawful ? 0 : 3, 'murder', false); this.story(p, `killed ${v.name}`); }
      else if (!lawful) this.reportCrime(p, v, 1.5, 'assault', false);
      return 0;
    }
    reportCrime(p, v, sev, kind, failed) {
      if (!sev) return; this.crimes++; this.crimeYear++; this.tally('crimes'); p.crimes++; p.rep = Math.max(0, p.rep - 0.1 * sev);
      this.bond(v, p, -0.7); v.anger = Math.min(1, v.anger + 0.5); v.stress = Math.min(1, v.stress + 0.25); v.joy = Math.max(0, v.joy - 0.2);
      if (this.kin(v, p) === false) for (const o of this.people) if (o !== p && o !== v && o.alive && this.kin(v, o)) this.bond(o, p, -0.25 * sev);
      let seen = 0; for (const o of this.people) if (o !== p && o !== v && o.alive && Math.abs(o.x - p.x) < 5 && Math.abs(o.y - p.y) < 5 && this.R() < 0.75) { seen++; this.bond(o, p, -0.25); o.stress = Math.min(1, o.stress + 0.08); }
      const reported = (this.nat(p) && this.nat(p).hasPolice) ? (seen > 0 || this.R() < 0.4 || kind === 'murder') : (seen > 0 || this.R() < 0.3); p.wanted = reported ? (kind === 'murder' ? 3000 : 900) : p.wanted;
      this.first('crime', `Crime appears: the first ${kind}`, 'bad'); if (this.crimes % 25 === 0) this.log(`${this.crimes} crimes have been committed so far`, 'bad');
      this.story(p, failed ? `caught trying to ${kind === 'theft' ? 'steal from' : 'hurt'} ${v.name}` : `${kind} against ${v.name}`);
    }
    arrest(p, grid) {
      if (p.job !== 'police') return 0; const c = this.nearest(p, grid, q => q.alive && q.wanted > 0 && !q.jail, 1.9); if (!c) return 0;
      if (this.R() < clamp(0.85 - 0.15 * (c.tr.str - 1), 0.4, 0.95)) {
        c.record++; c.jail = Math.min(1200, 300 * (1 + 0.5 * (c.record - 1)) * (c.crimes > 3 ? 1.5 : 1)); c.wanted = 0; c.anger = Math.min(1, c.anger + 0.3); this.arrests++; this.tally('arrests'); p.rep = Math.min(1, p.rep + 0.02);
        const st = this.buildings.find(b => b.type === 'police'); if (st) { c.x = st.x; c.y = st.y; } this.story(c, 'arrested and jailed'); this.first('arrest', 'The first criminal is arrested', 'first');
      } else if (this.R() < 0.06) { p.injury = Math.min(1, p.injury + 0.2); p.health -= 0.05; }
      return 0.001;
    }
    // jobs: police, doctors and teachers are recruited by each nation for its own buildings and paid from its treasury
    staff() {
      let D = 0, O = 0; const live = this.liveNations();
      for (const nat of live) {
        const nid = nat.id, nH = this.countN('hospital', nid), nP = this.countN('police', nid), nS = this.countN('school', nid), mine = this.people.filter(p => p.alive && p.nation === nid);
        const adults = mine.filter(p => p.ageT > 20 * YEAR && p.ageT < 58 * YEAR && !p.jail && !p.office && !p.player);
        const docNeed = nH ? Math.ceil(BEDS[this.era] / 4) * nH : 0, offNeed = OFFICERS[this.era] * nP, tchNeed = nS * 2, have = j => mine.filter(p => p.job === j).length;
        let d = have('doctor'), o = have('police'), tch = have('teacher');
        if (tch < tchNeed) for (const p of adults.filter(p => !p.job).sort((a, b) => (b.tr.int + b.pers.curious + b.pers.social) - (a.tr.int + a.pers.curious + a.pers.social))) { if (tch >= tchNeed) break; p.job = 'teacher'; tch++; this.story(p, 'became a teacher'); }
        if (d < docNeed) for (const p of adults.filter(p => !p.job).sort((a, b) => (b.tr.int + b.pers.curious + b.pers.honest) - (a.tr.int + a.pers.curious + a.pers.honest))) { if (d >= docNeed) break; p.job = 'doctor'; d++; this.story(p, 'became a doctor'); }
        if (o < offNeed) for (const p of adults.filter(p => !p.job && !p.record && !p.soldier).sort((a, b) => (b.pers.honest + b.pers.brave + 0.3 * b.tr.str - 0.3 * b.pers.aggr) - (a.pers.honest + a.pers.brave + 0.3 * a.tr.str - 0.3 * a.pers.aggr))) { if (o >= offNeed) break; p.job = 'police'; o++; this.story(p, 'joined the police'); }
        nat.doctors = d; nat.officers = o; nat.hasPolice = o > 0 && nP > 0; nat.staffed = docNeed ? Math.min(1, d / docNeed) : 0; D += d; O += o;
      }
      this.doctors = D; this.officers = O; this.hasPolice = live.some(n => n.hasPolice); this.staffed = live.length ? live.reduce((a, n) => a + n.staffed, 0) / live.length : 0;
    }

    tryBuild(p, era) {
      const t = this.tileAt(p.x, p.y), ter = this.terrain[t], tier = era.tier; if (ter < T.SAND || ter > T.HILL || this.farm[t] || this.bGrid[t] >= 0) return 0;
      if (p.home >= 0) { const h = this.buildings[p.home];
        if (h.type === 'house' && h.tier < tier && Math.abs(h.x - p.x) < 2.5 && Math.abs(h.y - p.y) < 2.5 && p.w >= COST[tier][0] && p.s >= COST[tier][1]) { p.w -= COST[tier][0]; p.s -= COST[tier][1]; h.tier = tier; this.built++; this.noteTier(tier); return 0.5; }
        if (this.nearType(p, 'fire', 4) < 0 && p.w >= 2) { p.w -= 2; this.buildAt(p, 'fire', 0); this.first('fire', 'The first communal campfire is lit'); return 0.15; }
        const n = this.people.length;
        if (this.can.hospital && n >= 25 && this.count('hospital') < Math.max(1, Math.floor(n / 80)) && p.w >= CIVIC.hospital[0] && p.s >= CIVIC.hospital[1] && !this.hospitalNear(p, 9, false)) { p.w -= CIVIC.hospital[0]; p.s -= CIVIC.hospital[1]; this.buildAt(p, 'hospital', tier); this.first('hospital', this.era >= 4 ? 'The first hospital opens its doors' : "A healer's house opens: the first hospital", 'first'); return 1; }
        if (this.can.police && n >= 40 && this.count('police') < Math.max(1, Math.floor(n / 100)) && p.w >= CIVIC.police[0] && p.s >= CIVIC.police[1] && this.nearType(p, 'police', 9) < 0) { p.w -= CIVIC.police[0]; p.s -= CIVIC.police[1]; this.buildAt(p, 'police', tier); this.first('police', 'The first police station is founded: law enforcement begins', 'first'); return 1; }
        if (this.can.market && n >= 30 && this.count('market') < Math.max(1, Math.floor(n / 110)) && p.w >= CIVIC.market[0] && p.s >= CIVIC.market[1] && this.nearType(p, 'market', 8) < 0) { p.w -= CIVIC.market[0]; p.s -= CIVIC.market[1]; this.buildAt(p, 'market', tier); this.first('market', 'The first marketplace opens: trade begins', 'first'); return 1; }
        if (this.can.school && n >= 40 && this.count('school') < Math.max(1, Math.floor(n / 130)) && p.w >= CIVIC.school[0] && p.s >= CIVIC.school[1] && this.nearType(p, 'school', 8) < 0) { p.w -= CIVIC.school[0]; p.s -= CIVIC.school[1]; this.buildAt(p, 'school', tier); this.first('school', 'The first school opens: knowledge is taught to all', 'first'); return 1; }
        if (this.era >= 3 && p.s >= 10 && p.w >= 4 && this.count('monument') < n / 70) { p.s -= 10; p.w -= 4; this.buildAt(p, 'monument', tier); this.first('monument', 'A monument is raised'); return 1.5; }
        return 0; }
      const [w, s] = COST[tier]; if (p.w < w || p.s < s) return 0;
      p.w -= w; p.s -= s; const b = this.buildAt(p, 'house', tier); b.occ = 1; p.home = b.id; this.first('house', 'The first shelter is built'); this.noteTier(tier); this.story(p, 'built a home'); return 0.5;
    }
    noteTier(t) { const names = ['lean-to', 'hut', 'stone-and-timber house', 'brick house', 'two-storey house', 'factory-age tenement', 'tower block']; if (t > 0) this.first('tier' + t, `The first ${names[t]} is built`); }

    // ---- love, pregnancy, birth
    tryMate(p, grid) {
      if (p.cd > 0 || p.preg || p.ageT < 14 * YEAR || p.ageT > 50 * YEAR || p.energy < 0.25 || p.hunger > 0.85 || this.people.length >= this.popCap) return 0;
      const ok = q => q.alive && !q.jail && q.female !== p.female && q.cd === 0 && !q.preg && q.ageT > 14 * YEAR && q.ageT < 50 * YEAR && q.energy > 0.25 && q.hunger < 0.85;
      let o = (p.partner && p.partner.alive && ok(p.partner) && Math.hypot(p.partner.x - p.x, p.partner.y - p.y) < 2.3) ? p.partner : this.nearest(p, grid, ok, 2);
      if (!o) return 0; const mom = p.female ? p : o, dad = p.female ? o : p, couple = p.partner === o;
      if (this.R() > 0.05 * mom.tr.fert * (1 - mom.hunger * 0.7) * (0.6 + 0.8 * mom.joy) * (couple ? 1.5 : 1)) return 0;
      mom.preg = 70; mom.dadRef = dad; mom.cd = 260; dad.cd = 60; this.bond(p, o, 0.25); this.bond(o, p, 0.25); mom.joy = Math.min(1, mom.joy + 0.1); dad.joy = Math.min(1, dad.joy + 0.1);
      if ((!p.partner || !p.partner.alive) && (!o.partner || !o.partner.alive) && (p.bonds.get(o.id) || 0) > 0.15) { p.partner = o; o.partner = p; this.couples++; this.story(p, `partnered with ${o.name}`); this.story(o, `partnered with ${p.name}`); if (this.couples <= 6 || this.couples % 40 === 0) this.log(`${p.name} and ${o.name} become partners`, 'pop'); }
      this.story(mom, `pregnant by ${dad.name}`); return 0.1;
    }
    deliver(mom) {
      if (this.people.length >= this.popCap + 10) { mom.dadRef = null; return; }                       // hard limit: no room, the pregnancy is lost
      const dad = mom.dadRef, rk = riskOf(this, mom, 'childbirth'); mom.dadRef = null;
      const infantDies = this.R() < rk.infant * (1 + mom.hunger * 0.4), momDies = this.R() < rk.death;
      if (momDies) { mom.health = 0; this.hit(mom, 'childbirth', 'childbirth'); }
      if (infantDies) { this.deaths.infant++; this.births++; this.tally('infantDeaths'); mom.grief = 350; mom.joy = Math.max(0, mom.joy - 0.4); this.story(mom, 'lost a newborn child'); if (dad && dad.alive) { dad.grief = 250; dad.joy = Math.max(0, dad.joy - 0.3); }
        this.first('infant', 'The first infant dies at birth', 'bad'); this.obits.push({ year: Math.floor(this.year), name: 'Infant of ' + mom.name, age: 0, cause: 'infant', detail: this.hospitalNear(mom, 3, true) ? 'despite hospital care' : 'no medical help', gen: mom.gen + 1 }); return; }
      const kid = this.birth(mom, dad && dad.alive ? dad : mom); mom.joy = Math.min(1, mom.joy + 0.2); if (dad && dad.alive) dad.joy = Math.min(1, dad.joy + 0.15);
      this.story(mom, `gave birth to ${kid.name}`); if (this.hospitalNear(mom, 3, true)) this.first('hbirth', 'The first baby is born in a hospital', 'first');
      if (this.births === 1) this.log(`${kid.name}, the first child, is born`, 'pop');
    }
    birth(mom, dad) {
      const mg = mom.brain.genome, dg = dad.brain.genome, c = mom.brain.clone(), cg = c.genome, rate = this.opts.mutRate || 0.03, str = this.opts.mutStr || 0.12;
      for (let i = 0; i < cg.length; i++) { if (this.R() < 0.5) cg[i] = dg[i]; if (this.R() < rate) cg[i] += this.gauss() * str; } void mg;
      // Mendelian-style inheritance: each trait comes from one parent (+ mutation), so variation survives and selection can act
      const tr = {}; for (const k of ['str', 'int', 'hard', 'fert']) tr[k] = clamp((this.R() < 0.5 ? mom : dad).tr[k] + this.gauss() * 0.06, 0.5, 1.7);
      const pers = {}; for (const k of PERS) pers[k] = clamp((this.R() < 0.5 ? mom : dad).pers[k] + this.gauss() * 0.08, 0.02, 0.98);
      const kid = this.addPerson(c, mom.x + 0.3, mom.y, { traits: tr, pers, gen: Math.max(mom.gen, dad.gen) + 1, mother: mom, father: dad, nation: mom.nation });
      kid.home = mom.home; if (kid.home >= 0) { const B = this.buildings[kid.home]; if (B.occ < CAP[B.tier] + 2) B.occ++; else kid.home = -1; }
      mom.kids++; dad.kids++; mom.health -= 0.06; mom.hunger = Math.min(1, mom.hunger + 0.12); this.births++; this.tally('born'); return kid;
    }
    kill(p, cause, detail) {
      if (!p.alive) return; p.alive = false; const k = this.deaths[cause] !== undefined ? cause : 'other'; this.deaths[k]++; this.tally('died'); this.tally('died_' + k); if (p.disease > 0 && this.outbreaks[p.disease]) { this.outbreaks[p.disease].dead++; this.tally('plagueDead'); } if (cause === 'starve') this.recentStarve++;
      if (p.home >= 0) { const B = this.buildings[p.home]; if (B) B.occ = Math.max(0, B.occ - 1); }
      if (p.job) p.job = null; this.byId.delete(p.id);
      const ageY = p.ageT / YEAR, txt = { starve: 'starvation', cold: 'the winter cold', age: 'old age', disease: 'illness', accident: detail || 'an accident', childbirth: 'childbirth', violence: detail || 'violence', war: detail || 'war', other: 'unknown causes' }[k];
      this.obits.push({ year: Math.floor(this.year), name: p.name, age: Math.floor(ageY), cause: k, detail: txt, gen: p.gen, female: p.female }); if (this.obits.length > 80) this.obits.shift();
      this.first('death_' + k, `The first death from ${k === 'accident' ? 'an accident' : txt}: ${p.name}, age ${Math.floor(ageY)}`, 'bad');
      if (this.era >= 1 && this.graves.length < 260) this.graves.push({ x: p.x, y: p.y }); else if (this.era >= 1) this.graves[(this.deaths.age + this.tick) % 260] = { x: p.x, y: p.y };
      // the people who loved them grieve; a partner is widowed
      for (const o of this.people) { if (!o.alive || o === p) continue; const kin = this.kin(p, o), s = Math.max(o.bonds.get(p.id) || 0, kin ? 0.6 : 0); if (s > 0.25) { o.grief = Math.max(o.grief, 150 + 250 * s); o.joy = Math.max(0, o.joy - 0.35 * s); o.stress = Math.min(1, o.stress + 0.2 * s); } }   // everyone who loved them mourns
      if (p.partner && p.partner.alive) { p.partner.partner = null; p.partner.grief = Math.max(p.partner.grief, 500); this.story(p.partner, `lost their partner ${p.name}`); }
      if (cause === 'violence') for (const o of this.people) if (o.alive && this.kin(p, o)) o.anger = Math.min(1, o.anger + 0.5);
      if (this.countDeath) this.countDeath(p, k); if (p.office && this.rulerDied) this.rulerDied(p);
    }

    yearly() {
      const era = ERAS[this.era], n = this.people.length; void era; if (this.yearlyEcon) this.yearlyEcon(); if (this.governYear) this.governYear(); if (this.diplomacyYear) this.diplomacyYear(); if (this.tradeYear) this.tradeYear(); if (this.shipsYear) this.shipsYear(); if (this.foodYear) this.foodYear(); if (this.eventsYear) this.eventsYear();
      if (!this.opts.noDisasters) {
        if (this.R() < 0.012 * (this.opts.disasterMult || 1)) { this.drought = 150; this.log('A drought withers the land', 'bad'); }
        if (this.R() < Math.pow(n / 450, 2) * 0.05 * (this.opts.disasterMult || 1) * (1 - this.medicine)) this.plague(null, null, 'A plague sweeps through the crowded settlements');
      }
      if (this.recentStarve > Math.max(6, n * 0.08)) this.log(`Famine: ${this.recentStarve} starved this year`, 'bad'); this.recentStarve = 0;
      if (this.crimeYear > Math.max(4, n * 0.05)) this.log(`A crime wave: ${this.crimeYear} crimes this year`, 'bad'); this.crimeYear = 0;
      if (!n) this.log('The last person has died. Humanity is extinct.', 'bad');
    }
    plague(x, y, msg) {
      const target = x === null ? this.people[(this.R() * this.people.length) | 0] : { x, y }; if (!target) return; const ob = this.newOutbreak(), id = ob.id; let hit = 0;
      for (const p of this.people) if (Math.hypot(p.x - target.x, p.y - target.y) < 14 && p.sick === 0 && p.immune !== id) { this.infect(p, id); p.sick = Math.min(0.95, (0.45 + this.R() * 0.5) * (1 - p.tr.hard * 0.2) * (1 - this.medicine * 0.5)); hit++; }
      this.log(`${msg || 'A plague is unleashed'}: ${ob.name} (${hit} infected)`, 'bad');
    }
    newOutbreak() { const ADJ = ['Red', 'Grey', 'Black', 'Wasting', 'Weeping', 'Pale', 'Burning', 'Shaking', 'Yellow', 'Creeping'], NOUN = ['Fever', 'Cough', 'Pox', 'Rot', 'Sweat', 'Chill', 'Blight', 'Plague'];
      const ob = { id: this.outbreaks.length, name: `The ${ADJ[(this.R() * ADJ.length) | 0]} ${NOUN[(this.R() * NOUN.length) | 0]}`, start: this.year, infected: 0, dead: 0, recovered: 0 }; this.outbreaks.push(ob); this.tally('newOutbreak'); return ob; }
    bloom(x, y, r) { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = Math.round(x) + dx, yy = Math.round(y) + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H || dx * dx + dy * dy > r * r) continue; const i = yy * W + xx; this.food[i] = this.foodMax[i]; this.wood[i] = this.woodMax[i]; } }
    meteor(x, y, r) { for (const p of this.people) if (Math.hypot(p.x - x, p.y - y) < r) { p.health = 0; this.hit(p, 'other', 'a meteor strike'); } for (const b of this.buildings) if (b.type && Math.hypot(b.x - x, b.y - y) < r) { b.type = null; this.bGrid[b.y * W + b.x] = -1; this.bType[b.y * W + b.x] = 0; for (const p of this.people) if (p.home === b.id) p.home = -1; } }
    migrants(n) { for (let i = 0; i < n; i++) { const src = this.people[(this.R() * this.people.length) | 0]; if (!src || this.people.length >= this.popCap) break; this.addPerson(src.brain.clone(), src.x + (this.R() - 0.5) * 4, src.y + (this.R() - 0.5) * 4, { ageY: 18 + this.R() * 10, traits: Object.assign({}, src.tr), pers: Object.assign({}, src.pers), gen: src.gen }); } }

    sample() {
      const ps = this.people, n = ps.length || 1, avg = f => ps.reduce((s, p) => s + f(p), 0) / n;
      this.stats.push({ year: this.year, pop: ps.length, houses: this.count('house'), farms: this.farm.reduce((a, b) => a + b, 0), K: this.K, era: this.era,
        str: avg(p => p.tr.str), int: avg(p => p.tr.int), hard: avg(p => p.tr.hard), fert: avg(p => p.tr.fert), gen: avg(p => p.gen), age: avg(p => p.ageT / YEAR),
        hunger: avg(p => p.hunger), homed: avg(p => p.home >= 0 ? 1 : 0), births: this.births, deaths: Object.values(this.deaths).reduce((a, b) => a + b, 0), shares: this.shares, taught: this.taught,
        joy: avg(p => p.joy), stress: avg(p => p.stress), anger: avg(p => p.anger), sick: ps.filter(p => p.sick > 0.2).length, crimes: this.crimes, arrests: this.arrests, jailed: ps.filter(p => p.jail > 0).length,
        wanted: ps.filter(p => p.wanted > 0).length, partnered: avg(p => p.partner ? 1 : 0), brave: avg(p => p.pers.brave), aggr: avg(p => p.pers.aggr), honest: avg(p => p.pers.honest), social: avg(p => p.pers.social), greed: avg(p => p.pers.greed), curious: avg(p => p.pers.curious) });
      const last = this.stats[this.stats.length - 1]; if (this.sampleExtra) this.sampleExtra(last);
      if (this.stats.length > 3000) this.stats = this.stats.filter((_, i) => i % 2 === 0 || i > this.stats.length - 200);
    }
  }
  function fitness(p) { return (p.ageT - p.age0) * 0.01 + (p.gF || 0) * 2 + (p.gW || 0) * 0.6 + (p.gS || 0) * 0.5 + p.eatenN * 4 + p.builtN * 40 + p.kids * 50 + (p.shared || 0) + (p.taughtN || 0) * 0.3; }
  G.Civ = { World, TPD, DPY, clamp, rng, ERAS, T, W, H, YEAR, N_IN, N_OUT, INPUT_NAMES, OUTPUT_NAMES, ACTIONS, A, COST, CIVIC, CAP, BEDS, OFFICERS, MAXPOP, POPCAP, fitness, SPEED, RISK, riskOf, ACTION_RISK, PERS, PERS_LABEL };
  G.Civ._hooks = []; G.Civ.sizes = { small: [128, 84], medium: [192, 126], large: [256, 168] };
  G.Civ.setSize = (w, h) => { W = w; H = h; G.Civ.W = w; G.Civ.H = h; G.Civ._hooks.forEach(f => f()); };
})(typeof window !== "undefined" ? window : globalThis);
