// Living world: a tile map of the Earth-like land, seasons, people with neural-network brains who forage, farm,
// build, mate, share and teach. Knowledge accumulates into eras (Stone Age -> Modern). Brains + traits evolve by
// natural selection (inheritance with crossover + mutation) and spread culturally (teaching).
(function (G) {
  const { Brain, gauss } = G;
  const W = 80, H = 52, YEAR = 100, N_IN = 40, N_OUT = 13, R = 7, MAXPOP = 650;
  const T = { DEEP: 0, WATER: 1, SAND: 2, GRASS: 3, FOREST: 4, HILL: 5, MOUNT: 6 };
  const SPEED = [0, 0.45, 0.9, 1, 0.7, 0.6, 0.35];
  const ERAS = [
    { name: 'Stone Age', at: 0, yield: 1, farm: 0, med: 0, tier: 0, desc: 'Hunter-gatherers sheltering in lean-tos around campfires.' },
    { name: 'Neolithic', at: 120, yield: 1.25, farm: 0.012, med: 0.08, tier: 1, desc: 'Farming begins; wooden huts.' },
    { name: 'Bronze Age', at: 600, yield: 1.6, farm: 0.018, med: 0.16, tier: 2, desc: 'Timber-and-stone houses; metal tools.' },
    { name: 'Iron Age', at: 2000, yield: 2.0, farm: 0.024, med: 0.26, tier: 3, desc: 'Brick houses and monuments.' },
    { name: 'Medieval', at: 6000, yield: 2.5, farm: 0.03, med: 0.36, tier: 4, desc: 'Two-storey stone towns.' },
    { name: 'Industrial', at: 18000, yield: 3.4, farm: 0.04, med: 0.55, tier: 5, desc: 'Factories, chimneys and crowded streets.' },
    { name: 'Modern', at: 50000, yield: 4.6, farm: 0.055, med: 0.8, tier: 6, desc: 'Towers and medicine: long lives, big cities.' },
  ];
  const COST = [[3, 0], [5, 0], [4, 4], [2, 8], [6, 6], [6, 10], [8, 16]]; // [wood, stone] per house tier
  const CAP = [2, 3, 4, 5, 6, 9, 16];
  const ACTIONS = ['move', 'forage', 'chop', 'mine', 'eat', 'build', 'rest', 'mate', 'share', 'teach', 'farm'];
  const INPUT_NAMES = ['hunger', 'energy', 'health', 'age', 'season sin', 'season cos', 'carry food', 'carry wood', 'carry stone', 'has home', 'home dx', 'home dy',
    'food dx', 'food dy', 'food amt', 'wood dx', 'wood dy', 'wood amt', 'stone dx', 'stone dy', 'stone amt', 'water dx', 'water dy', 'water',
    'person dx', 'person dy', 'person near', 'mate dx', 'mate dy', 'mate ok', 'shelter dx', 'shelter dy', 'shelter', 'food here', 'wood here', 'stone here', 'on water', 'tech', 'crowding', 'bias'];
  const OUTPUT_NAMES = ['dir x', 'dir y', ...ACTIONS];

  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(ix, iy, s) { let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(s, 2147483647); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
  function vnoise(x, y, s) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (hash(ix, iy, s) * (1 - u) + hash(ix + 1, iy, s) * u) * (1 - v) + (hash(ix, iy + 1, s) * (1 - u) + hash(ix + 1, iy + 1, s) * u) * v; }
  function fbm(x, y, s) { let a = 1, f = 1, t = 0, n = 0; for (let o = 0; o < 4; o++) { t += a * vnoise(x * f, y * f, s + o * 17); n += a; a *= 0.5; f *= 2; } return t / n; }
  const SYL = ['ka', 'ru', 'mo', 'ta', 'ni', 'lo', 'sa', 'be', 'or', 'an', 'el', 'ur', 'gi', 'da', 'ze', 'mi'];

  class World {
    constructor(o = {}) {
      this.opts = o; this.seed = o.seed || 1; this.R = rng(this.seed * 7 + 3); this.W = W; this.H = H; this.tick = 0; this.nextId = 1;
      this.K = 0; this.era = 0; this.people = []; this.buildings = []; this.events = []; this.stats = [];
      this.births = 0; this.deaths = { starve: 0, cold: 0, age: 0, plague: 0, other: 0 }; this.eaten = 0; this.built = 0; this.shares = 0; this.taught = 0; this.drought = 0;
      this.firsts = {}; this.milestone = 100; this.recentStarve = 0;
      this.genTerrain(); this.bGrid = new Int16Array(W * H).fill(-1);
      const brains = o.brains || Array.from({ length: o.founders || 30 }, () => new Brain(N_IN, [16, 10], N_OUT, false));
      this.placeFounders(brains); this.sample();
    }
    get year() { return this.tick / YEAR; }
    get eraInfo() { return ERAS[this.era]; }
    get season() { return (this.tick % YEAR) / YEAR; }            // 0..1
    get winter() { return this.season >= 0.75; }
    growth() { return (this.drought > 0 ? 0.25 : 1) * [1, 1.3, 0.9, 0.12][Math.min(3, (this.season * 4) | 0)]; }

    genTerrain() {
      const s = this.seed, N = W * H; this.terrain = new Uint8Array(N);
      const food = this.food = new Float32Array(N), fmax = this.foodMax = new Float32Array(N), wood = this.wood = new Float32Array(N), wmax = this.woodMax = new Float32Array(N);
      const stone = this.stone = new Float32Array(N), smax = this.stoneMax = new Float32Array(N); this.farm = new Uint8Array(N);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, nx = x / W * 2 - 1, ny = y / H * 2 - 1;
        let e = fbm(x / 14, y / 14, s) * 1.15 - 0.45 * Math.pow(Math.hypot(nx * 1.0, ny * 1.15), 2.2) + 0.12;
        const m = fbm(x / 11 + 40, y / 11 + 40, s + 99);
        let t; if (e < 0.30) t = T.DEEP; else if (e < 0.36) t = T.WATER; else if (e < 0.40) t = T.SAND; else if (e < 0.66) t = m > 0.52 ? T.FOREST : T.GRASS; else if (e < 0.78) t = T.HILL; else t = T.MOUNT;
        this.terrain[i] = t;
        const r = hash(x, y, s + 5);
        if (t === T.WATER) fmax[i] = 4; else if (t === T.SAND) fmax[i] = 1.2; else if (t === T.GRASS) fmax[i] = 4.5 + r; else if (t === T.FOREST) { fmax[i] = 5.5; wmax[i] = 10 + r * 4; } else if (t === T.HILL) { fmax[i] = 2; wmax[i] = 3; smax[i] = 8 + r * 3; } else if (t === T.MOUNT) { smax[i] = 16 + r * 6; }
        food[i] = fmax[i] * (0.6 + 0.4 * r); wood[i] = wmax[i] * 0.8; stone[i] = smax[i];
      }
    }
    placeFounders(brains) {
      let best = 0, bs = -1; // most fertile spot: grass/forest/water near each other
      for (let k = 0; k < 400; k++) { const x = 8 + ((this.R() * (W - 16)) | 0), y = 8 + ((this.R() * (H - 16)) | 0); let sc = 0, ok = this.terrain[y * W + x] === T.GRASS;
        for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 2) { const t = this.terrain[(y + dy) * W + x + dx]; sc += t === T.GRASS ? 1 : t === T.FOREST ? 1.4 : t === T.WATER ? 1.2 : t === T.HILL ? 0.6 : t === T.DEEP ? -0.5 : 0; }
        if (ok && sc > bs) { bs = sc; best = y * W + x; } }
      this.start = { x: best % W, y: (best / W) | 0 };
      brains.forEach((b, i) => { let x, y, g = 0; do { x = this.start.x + (this.R() - 0.5) * 9; y = this.start.y + (this.R() - 0.5) * 9; g++; } while (g < 30 && this.terrain[Math.round(y) * W + Math.round(x)] <= T.WATER);
        this.addPerson(b, x, y, { female: i % 2 === 0, ageY: 16 + this.R() * 14, gen: 0 }); });
    }
    addPerson(brain, x, y, o = {}) {
      const tr = o.traits || { str: 1, int: 1, hard: 1, fert: 1 };
      const p = { id: this.nextId++, brain, x, y, female: o.female !== undefined ? o.female : this.R() < 0.5, ageT: (o.ageY || 0) * YEAR, hunger: 0.2, energy: 1, health: 1, f: 0, w: 0, s: 0,
        home: -1, tr, gen: o.gen || 0, mother: o.mother || null, father: o.father || null, alive: true, act: 0, cd: 0, kids: 0, builtN: 0, eatenN: 0, bornT: this.tick, mx: 0, my: 0,
        inp: new Float32Array(N_IN), out: new Float32Array(N_OUT), name: SYL[(this.R() * 16) | 0] + SYL[(this.R() * 16) | 0] };
      p.name = p.name[0].toUpperCase() + p.name.slice(1); this.people.push(p); return p;
    }
    log(text, kind) { this.events.push({ year: Math.floor(this.year), text, kind: kind || 'info' }); if (this.events.length > 400) this.events.shift(); }
    first(key, text) { if (!this.firsts[key]) { this.firsts[key] = this.year; this.log(text, 'first'); } }
    tileAt(x, y) { return Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x))); }

    buildAt(p, type, tier) {
      const i = this.tileAt(p.x, p.y), b = { id: this.buildings.length, x: i % W, y: (i / W) | 0, type, tier, occ: 0, owner: p.id, born: this.tick };
      this.buildings.push(b); this.bGrid[i] = b.id; this.built++; p.builtN++; return b;
    }

    // ---- sensing: fills p.inp (40 inputs)
    sense(p, grid) {
      const inp = p.inp, px = Math.round(p.x), py = Math.round(p.y), t0 = py * W + px;
      let bf = 1e9, fx = 0, fy = 0, fa = 0, bw = 1e9, wx = 0, wy = 0, wa = 0, bs = 1e9, sx = 0, sy = 0, sa = 0, bq = 1e9, qx = 0, qy = 0, bb = 1e9, hx = 0, hy = 0, hs = 0;
      for (let dy = -R; dy <= R; dy++) { const y = py + dy; if (y < 0 || y >= H) continue;
        for (let dx = -R; dx <= R; dx++) { const x = px + dx; if (x < 0 || x >= W) continue; const d2 = dx * dx + dy * dy; if (d2 > 52) continue; const i = y * W + x;
          if (this.food[i] > 0.5 && d2 < bf) { bf = d2; fx = dx; fy = dy; fa = this.food[i]; }
          if (this.wood[i] > 1 && d2 < bw) { bw = d2; wx = dx; wy = dy; wa = this.wood[i]; }
          if (this.stone[i] > 1 && d2 < bs) { bs = d2; sx = dx; sy = dy; sa = this.stone[i]; }
          if (this.terrain[i] <= T.WATER && d2 < bq) { bq = d2; qx = dx; qy = dy; }
          const b = this.bGrid[i]; if (b >= 0 && d2 < bb && this.buildings[b].type !== 'monument') { bb = d2; hx = dx; hy = dy; hs = 1; } } }
      inp[0] = p.hunger; inp[1] = p.energy; inp[2] = p.health; inp[3] = Math.min(1, p.ageT / YEAR / 70);
      const sn = this.season * 6.2832; inp[4] = Math.sin(sn); inp[5] = Math.cos(sn);
      inp[6] = Math.min(1, p.f / 8); inp[7] = Math.min(1, p.w / 8); inp[8] = Math.min(1, p.s / 8);
      if (p.home >= 0) { const h = this.buildings[p.home]; inp[9] = 1; inp[10] = Math.max(-1, Math.min(1, (h.x - p.x) / 12)); inp[11] = Math.max(-1, Math.min(1, (h.y - p.y) / 12)); } else { inp[9] = inp[10] = inp[11] = 0; }
      inp[12] = fx / R; inp[13] = fy / R; inp[14] = Math.min(1, fa / 6); inp[15] = wx / R; inp[16] = wy / R; inp[17] = Math.min(1, wa / 10); inp[18] = sx / R; inp[19] = sy / R; inp[20] = Math.min(1, sa / 10);
      inp[21] = qx / R; inp[22] = qy / R; inp[23] = bq < 1e8 ? 1 : 0;
      // people
      let pd = 1e9, pxo = 0, pyo = 0, md = 1e9, mxo = 0, myo = 0, mok = 0, crowd = 0; const cx = (p.x / 7) | 0, cy = (p.y / 7) | 0;
      for (let gy = cy - 1; gy <= cy + 1; gy++) for (let gx = cx - 1; gx <= cx + 1; gx++) { const cell = grid.get(gy * 64 + gx); if (!cell) continue;
        for (const o of cell) { if (o === p) continue; const dx = o.x - p.x, dy = o.y - p.y, d2 = dx * dx + dy * dy; if (d2 < 16) crowd++;
          if (d2 < pd) { pd = d2; pxo = dx; pyo = dy; } if (o.female !== p.female && d2 < md && o.ageT > 14 * YEAR && o.ageT < 50 * YEAR) { md = d2; mxo = dx; myo = dy; mok = o.cd === 0 ? 1 : 0.3; } } }
      inp[24] = pd < 1e8 ? pxo / R : 0; inp[25] = pd < 1e8 ? pyo / R : 0; inp[26] = pd < 1e8 ? 1 - Math.min(1, Math.sqrt(pd) / R) : 0;
      inp[27] = md < 1e8 ? mxo / R : 0; inp[28] = md < 1e8 ? myo / R : 0; inp[29] = md < 1e8 ? mok : 0;
      inp[30] = hs ? hx / R : 0; inp[31] = hs ? hy / R : 0; inp[32] = hs;
      inp[33] = Math.min(1, this.food[t0] / 6); inp[34] = Math.min(1, this.wood[t0] / 10); inp[35] = Math.min(1, this.stone[t0] / 10); inp[36] = this.terrain[t0] <= T.WATER ? 1 : 0;
      inp[37] = this.era / 6; inp[38] = Math.min(1, crowd / 8); inp[39] = 1;
    }

    sheltered(p) {
      if (p.home >= 0) { const h = this.buildings[p.home]; if (Math.abs(h.x - p.x) < 2.2 && Math.abs(h.y - p.y) < 2.2) return true; }
      const px = Math.round(p.x), py = Math.round(p.y);
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = px + dx, y = py + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const b = this.bGrid[y * W + x]; if (b >= 0 && this.buildings[b].type !== 'monument' && Math.abs(dx) + Math.abs(dy) <= 4) return true; }
      return false;
    }

    nearest(p, grid, pred, rad) {
      let best = null, bd = rad * rad; const cx = (p.x / 7) | 0, cy = (p.y / 7) | 0;
      for (let gy = cy - 1; gy <= cy + 1; gy++) for (let gx = cx - 1; gx <= cx + 1; gx++) { const cell = grid.get(gy * 64 + gx); if (!cell) continue;
        for (const o of cell) { if (o === p || !pred(o)) continue; const d = (o.x - p.x) ** 2 + (o.y - p.y) ** 2; if (d < bd) { bd = d; best = o; } } }
      return best;
    }

    // ---- one tick
    step() {
      const era = ERAS[this.era], g = this.growth(), tr = this.tick % 5 === 0;
      if (tr) for (let i = 0; i < W * H; i++) { // resources regrow (every 5th tick, x5)
        if (this.farm[i]) { if (this.food[i] < this.foodMax[i]) this.food[i] = Math.min(this.foodMax[i], this.food[i] + era.farm * g * 5); }
        else if (this.food[i] < this.foodMax[i]) this.food[i] = Math.min(this.foodMax[i], this.food[i] + 0.003 * g * 5);
        if (this.wood[i] < this.woodMax[i]) this.wood[i] = Math.min(this.woodMax[i], this.wood[i] + 0.0006 * 5);
        if (this.stone[i] < this.stoneMax[i]) this.stone[i] = Math.min(this.stoneMax[i], this.stone[i] + 0.00012 * 5);
      }
      const grid = new Map(); for (const p of this.people) { const k = ((p.y / 7) | 0) * 64 + ((p.x / 7) | 0); let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(p); }
      const winter = this.winter; let kGain = 0;
      for (const p of this.people) {
        if (!p.alive) continue;
        const ageY = p.ageT / YEAR, child = ageY < 10; p.ageT++; if (p.cd > 0) p.cd--;
        const tr_ = p.tr, shelter = this.sheltered(p);
        p.hunger = Math.min(1, p.hunger + 0.0022 * (0.7 + 0.3 * tr_.str + 0.1 * tr_.int) * (child ? 0.5 : 1));
        p.energy = Math.max(0, p.energy - 0.0010 * (child ? 0.5 : 1));
        if (p.hunger >= 1) { p.health -= 0.0035; p.cause = 'starve'; }
        if (winter && !shelter) { p.health -= 0.0022 * (1.2 - 0.5 * tr_.hard) * (1 - era.med * 0.5); p.cause = p.cause || 'cold'; }
        if (p.hunger < 0.6 && p.energy > 0.2) p.health = Math.min(1, p.health + 0.0007 * (1 + era.med) * (shelter ? 1.5 : 1));
        if (ageY > 50) { p.health -= 0.00035 * ((ageY - 50) / 10) * (1 - era.med * 0.6); p.cause = 'age'; }
        if (p.health <= 0) { this.kill(p, p.cause || 'other'); continue; }
        // home claim reflex
        if (p.home < 0 && !child) { const px = Math.round(p.x), py = Math.round(p.y);
          for (let dy = -2; dy <= 2 && p.home < 0; dy++) for (let dx = -2; dx <= 2; dx++) { const x = px + dx, y = py + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const b = this.bGrid[y * W + x];
            if (b >= 0) { const B = this.buildings[b]; if (B.type === 'house' && B.occ < CAP[B.tier]) { p.home = b; B.occ++; break; } } } }
        if (child) { this.childStep(p, grid); continue; }
        if (p.hunger > 0.8 && p.f >= 1) { p.f -= 1; p.hunger = Math.max(0, p.hunger - 0.35); this.eaten++; p.eatenN++; }       // starving reflex
        if (p.energy <= 0.02) { p.act = 6; p.energy += 0.02; continue; }                                                           // collapse into sleep
        if ((this.tick + p.id) % 3 === 0) { this.sense(p, grid); const out = p.brain.forward(p.inp); p.out = out; p.mx = out[0]; p.my = out[1];
          let a = -1, bv = 0; for (let k = 0; k < 11; k++) if (out[2 + k] > bv) { bv = out[2 + k]; a = k; } p.act = a < 0 ? 0 : a; }
        kGain += this.act(p, grid, era) * tr_.int;
      }
      this.K += kGain + this.people.length * 0.00004;
      // era progression
      if (this.era < ERAS.length - 1 && this.K >= ERAS[this.era + 1].at && !this.opts.freezeTech) { this.era++; this.log(`${ERAS[this.era].name} begins: ${ERAS[this.era].desc}`, 'era'); }
      // reap the dead
      if (this.people.some(p => !p.alive)) this.people = this.people.filter(p => p.alive);
      if (this.drought > 0) this.drought--;
      if (!this.opts.training && this.tick % YEAR === 0 && this.tick > 0) this.yearly();
      this.tick++; if (this.tick % 25 === 0) this.sample();
      if (this.people.length >= this.milestone) { this.log(`Population reaches ${this.milestone}`, 'pop'); this.milestone *= 2; }
    }

    childStep(p, grid) {
      let par = (p.mother && p.mother.alive) ? p.mother : (p.father && p.father.alive) ? p.father : this.nearest(p, grid, o => o.alive && o.ageT > 14 * YEAR, 8);
      if (!par) return; const dx = par.x - p.x, dy = par.y - p.y, d = Math.hypot(dx, dy);
      if (d > 1.8) { const s = 0.28; this.moveTo(p, dx / d * s, dy / d * s); }
      if (p.hunger > 0.35 && d < 3 && par.f >= 1) { par.f -= 1; p.hunger = Math.max(0, p.hunger - 0.35); }
      else if (p.hunger > 0.35 && d < 3 && par.hunger < 0.5 && par.home >= 0) { /* family hearth */ }
      if (p.energy < 0.4) p.energy += 0.01;
    }
    moveTo(p, dx, dy) { const nx = Math.max(0, Math.min(W - 1, p.x + dx)), ny = Math.max(0, Math.min(H - 1, p.y + dy)); const t = this.terrain[this.tileAt(nx, ny)]; if (t === T.DEEP) return false; const sp = SPEED[t]; p.x += dx * sp; p.y += dy * sp; return true; }

    // returns knowledge gained
    act(p, grid, era) {
      const t = this.tileAt(p.x, p.y), ym = era.yield * (0.6 + 0.5 * p.tr.str);
      switch (p.act) {
        case 0: { const m = Math.hypot(p.mx, p.my); if (m < 0.1) return 0; const s = 0.3 * (0.6 + 0.4 * p.energy); this.moveTo(p, p.mx / m * s, p.my / m * s); return 0; }
        case 1: { const a = Math.min(this.food[t], 0.5 * ym, 14 - p.f); if (a > 0.01) { this.food[t] -= a; p.f += a; return 0.0006; } return 0; }
        case 2: { const a = Math.min(this.wood[t], 0.35 * ym, 14 - p.w); if (a > 0.01) { this.wood[t] -= a; p.w += a; return 0.0005; } return 0; }
        case 3: { const a = Math.min(this.stone[t], 0.25 * ym, 14 - p.s); if (a > 0.01) { this.stone[t] -= a; p.s += a; return 0.0007; } return 0; }
        case 4: if (p.f >= 1 && p.hunger > 0.15) { p.f -= 1; p.hunger = Math.max(0, p.hunger - 0.35); this.eaten++; p.eatenN++; } return 0;
        case 5: return this.tryBuild(p, era);
        case 6: p.energy = Math.min(1, p.energy + (this.sheltered(p) ? 0.012 : 0.006)); return 0;
        case 7: return this.tryMate(p, grid);
        case 8: { if (p.f < 2) return 0; const o = this.nearest(p, grid, q => q.alive && q.hunger > 0.5 && q.f < 3, 2.2); if (o) { p.f -= 1; o.hunger = Math.max(0, o.hunger - 0.35); this.shares++; p.shared = (p.shared || 0) + 1; return 0.002; } return 0; }
        case 9: { const o = this.nearest(p, grid, q => q.alive && q.ageT > 6 * YEAR && q.ageT < p.ageT, 2.5); if (!o || p.energy < 0.15) return 0;
          const a = o.brain.genome, b = p.brain.genome; for (let i = 0; i < a.length; i++) if (Math.random() < 0.04) a[i] += 0.25 * (b[i] - a[i]); p.energy -= 0.002; this.taught++; p.taughtN = (p.taughtN || 0) + 1; return 0.004; }
        case 10: { if (this.era < 1 || this.terrain[t] !== T.GRASS || this.farm[t] || this.bGrid[t] >= 0 || p.w < 1) return 0;
          p.w -= 1; this.farm[t] = 1; this.foodMax[t] = 8 + this.era * 1.6; this.food[t] = Math.max(this.food[t], 2); this.first('farm', 'The first farm is planted'); return 0.05; }
      }
      return 0;
    }

    tryBuild(p, era) {
      const t = this.tileAt(p.x, p.y), ter = this.terrain[t], tier = era.tier; if (ter < T.SAND || ter > T.HILL || this.farm[t] || this.bGrid[t] >= 0) return 0;
      if (p.home >= 0) { const h = this.buildings[p.home];
        if (h.tier < tier && Math.abs(h.x - p.x) < 2.5 && Math.abs(h.y - p.y) < 2.5 && p.w >= COST[tier][0] && p.s >= COST[tier][1]) { p.w -= COST[tier][0]; p.s -= COST[tier][1]; h.tier = tier; this.built++; this.noteTier(tier); return 0.5; }
        if (this.nearType(p, 'fire', 4) < 0 && p.w >= 2) { p.w -= 2; this.buildAt(p, 'fire', 0); this.first('fire', 'The first communal campfire is lit'); return 0.15; }
        if (this.era >= 3 && p.s >= 10 && p.w >= 4 && this.buildings.filter(b => b.type === 'monument').length < this.people.length / 70) { p.s -= 10; p.w -= 4; this.buildAt(p, 'monument', tier); this.first('monument', 'A monument is raised'); return 1.5; }
        return 0; }
      const [w, s] = COST[tier]; if (p.w < w || p.s < s) return 0;
      p.w -= w; p.s -= s; const b = this.buildAt(p, 'house', tier); b.occ = 1; p.home = b.id; this.first('house', 'The first shelter is built'); this.noteTier(tier); return 0.5;
    }
    noteTier(t) { const names = ['lean-to', 'hut', 'stone-and-timber house', 'brick house', 'two-storey house', 'factory-age tenement', 'tower block']; if (t > 0) this.first('tier' + t, `The first ${names[t]} is built`); }
    nearType(p, type, rad) { const px = Math.round(p.x), py = Math.round(p.y); for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const x = px + dx, y = py + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const b = this.bGrid[y * W + x]; if (b >= 0 && this.buildings[b].type === type) return b; } return -1; }

    tryMate(p, grid) {
      if (p.cd > 0 || p.ageT < 14 * YEAR || p.ageT > 50 * YEAR || p.energy < 0.25 || p.hunger > 0.85 || this.people.length >= MAXPOP) return 0;
      const o = this.nearest(p, grid, q => q.alive && q.female !== p.female && q.cd === 0 && q.ageT > 14 * YEAR && q.ageT < 50 * YEAR && q.energy > 0.25 && q.hunger < 0.85, 2); if (!o) return 0;
      const mom = p.female ? p : o, dad = p.female ? o : p;
      if (Math.random() > 0.05 * mom.tr.fert * (1 - mom.hunger * 0.7)) return 0;
      this.birth(mom, dad); return 0.1;
    }
    birth(mom, dad) {
      const mg = mom.brain.genome, dg = dad.brain.genome, c = mom.brain.clone(), cg = c.genome, rate = this.opts.mutRate || 0.03, str = this.opts.mutStr || 0.12;
      for (let i = 0; i < cg.length; i++) { if (Math.random() < 0.5) cg[i] = dg[i]; if (Math.random() < rate) cg[i] += gauss() * str; }
      const tr = {}; for (const k of ['str', 'int', 'hard', 'fert']) tr[k] = Math.max(0.5, Math.min(1.7, (mom.tr[k] + dad.tr[k]) / 2 + gauss() * 0.05));
      const kid = this.addPerson(c, mom.x + 0.3, mom.y, { traits: tr, gen: Math.max(mom.gen, dad.gen) + 1, mother: mom, father: dad });
      kid.home = mom.home; if (kid.home >= 0) { const B = this.buildings[kid.home]; if (B.occ < CAP[B.tier] + 2) B.occ++; else kid.home = -1; }
      mom.cd = 260; dad.cd = 60; mom.kids++; dad.kids++; mom.health -= 0.06; mom.hunger = Math.min(1, mom.hunger + 0.12); this.births++;
    }
    kill(p, cause) {
      p.alive = false; this.deaths[cause === 'starve' || cause === 'cold' || cause === 'age' || cause === 'plague' ? cause : 'other']++;
      if (cause === 'starve') this.recentStarve++; if (p.home >= 0) { const B = this.buildings[p.home]; if (B) B.occ = Math.max(0, B.occ - 1); }
    }

    yearly() {
      const era = ERAS[this.era], n = this.people.length;
      if (!this.opts.noDisasters) {
        if (this.R() < 0.012) { this.drought = 150; this.log('A drought withers the land', 'bad'); }
        if (this.R() < Math.pow(n / 450, 2) * 0.05 * (1 - era.med)) this.plague(null, null, 'A plague sweeps through the crowded settlements');
      }
      if (this.recentStarve > Math.max(6, n * 0.08)) this.log(`Famine: ${this.recentStarve} starved this year`, 'bad'); this.recentStarve = 0;
      if (!n) { this.log('The last person has died. Humanity is extinct.', 'bad'); }
    }
    plague(x, y, msg) {
      const target = x === null ? this.people[(this.R() * this.people.length) | 0] : { x, y }; if (!target) return; let hit = 0;
      for (const p of this.people) if (Math.hypot(p.x - target.x, p.y - target.y) < 14) { const d = (0.25 + Math.random() * 0.5) * (1 - p.tr.hard * 0.3) * (1 - ERAS[this.era].med); p.health -= d; p.cause = 'plague'; hit++; }
      if (msg) this.log(msg + ` (${hit} infected)`, 'bad');
    }
    bloom(x, y, r) { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = Math.round(x) + dx, yy = Math.round(y) + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H || dx * dx + dy * dy > r * r) continue; const i = yy * W + xx; this.food[i] = this.foodMax[i]; this.wood[i] = this.woodMax[i]; } }
    meteor(x, y, r) { for (const p of this.people) if (Math.hypot(p.x - x, p.y - y) < r) { p.health = 0; p.cause = 'other'; } for (const b of this.buildings) if (b.type && Math.hypot(b.x - x, b.y - y) < r) { b.type = null; this.bGrid[b.y * W + b.x] = -1; } }
    migrants(n) { for (let i = 0; i < n; i++) { const src = this.people[(this.R() * this.people.length) | 0]; if (!src || this.people.length >= MAXPOP) break; const b = src.brain.clone(); const c = this.addPerson(b, src.x + (this.R() - 0.5) * 4, src.y + (this.R() - 0.5) * 4, { ageY: 18 + this.R() * 10, traits: Object.assign({}, src.tr), gen: src.gen }); void c; } }

    sample() {
      const ps = this.people, n = ps.length || 1, avg = f => ps.reduce((s, p) => s + f(p), 0) / n;
      this.stats.push({ year: this.year, pop: ps.length, houses: this.buildings.filter(b => b.type === 'house').length, farms: this.farm.reduce((a, b) => a + b, 0), K: this.K, era: this.era,
        str: avg(p => p.tr.str), int: avg(p => p.tr.int), hard: avg(p => p.tr.hard), fert: avg(p => p.tr.fert), gen: avg(p => p.gen), age: avg(p => p.ageT / YEAR),
        hunger: avg(p => p.hunger), homed: avg(p => p.home >= 0 ? 1 : 0), births: this.births, deaths: Object.values(this.deaths).reduce((a, b) => a + b, 0), shares: this.shares, taught: this.taught });
      if (this.stats.length > 3000) this.stats = this.stats.filter((_, i) => i % 2 === 0 || i > this.stats.length - 200);
    }
  }
  // Fitness used when pre-training founder brains headless (survive, eat, build, raise children, cooperate).
  function fitness(p) { return (p.alive ? 1 : 0) * 0 + p.ageT * 0.01 + p.eatenN * 3 + p.builtN * 40 + p.kids * 90 + (p.shared || 0) * 2 + (p.taughtN || 0) * 0.5; }
  G.Civ = { World, ERAS, T, W, H, YEAR, N_IN, N_OUT, INPUT_NAMES, OUTPUT_NAMES, ACTIONS, COST, CAP, MAXPOP, fitness, SPEED };
})(typeof window !== "undefined" ? window : globalThis);
