// Multi-agent world: NPCs sense, think (neural net), move, and talk to each other.
(function (G) {
  const W = 900, H = 600, RAYS = [-60, -30, 0, 30, 60].map(d => d * Math.PI / 180);
  const VISION = 160, COMM = 240, MAXV = 3.2, RAD = 7;
  const INPUT_NAMES = ['ray-60 obst', 'ray-30 obst', 'ray0 obst', 'ray+30 obst', 'ray+60 obst',
    'ray-60 food', 'ray-30 food', 'ray0 food', 'ray+30 food', 'ray+60 food',
    'food angle', 'food near', 'ally angle', 'ally near', 'ally sig A', 'ally sig B', 'energy'];
  const OUTPUT_NAMES = ['turn', 'thrust', 'signal A', 'signal B'];
  const DEFAULT_REWARDS = { food: 10, approach: 1, hit: 0.05, wall: 1, life: 0.002, cohere: 0, honest: 0 };
  const REWARD_INFO = {
    food: ['Food collected', 0, 30, 0.5], approach: ['Approach shaping', 0, 4, 0.1], hit: ['Hazard hit penalty', 0, 0.5, 0.01],
    wall: ['Wall bump penalty', 0, 5, 0.1], life: ['Survival per tick', 0, 0.02, 0.001], cohere: ['Stay near ally / tick', 0, 0.1, 0.002], honest: ['Honest signal / tick', 0, 0.02, 0.001] };
  const TASKS = {
    forage: { name: 'Forage', desc: 'Each NPC finds and collects food on its own. Baseline movement and navigation.', food: 22, hazards: 0, coop: false },
    coop: { name: 'Cooperate', desc: 'Heavy food needs TWO NPCs touching it at once. Agents must find each other, so signals and ally-sensing matter.', food: 10, hazards: 0, coop: true },
    evade: { name: 'Forage + Evade', desc: 'Roaming hazards drain energy. NPCs must trade off reward against risk.', food: 18, hazards: 7, coop: false },
    flock: { name: 'Flock', desc: 'Collect food while staying close to allies. Goal = food AND group cohesion.', food: 12, hazards: 0, coop: false, flock: true, rewards: { cohere: 0.02 } },
    scout: { name: 'Scout & Signal', desc: 'Tiny vision range: NPCs barely see food, so telling allies where it is pays off.', food: 14, hazards: 0, coop: false, vision: 70, rewards: { honest: 0.004 } },
    survival: { name: 'Survival', desc: 'Scarce food, many hazards, faster energy drain. Stay alive.', food: 8, hazards: 10, coop: false, decay: 1.5, rewards: { hit: 0.1, life: 0.004 } },
  };
  function rewardsFor(task, override) { return Object.assign({}, DEFAULT_REWARDS, TASKS[task].rewards || {}, override || {}); }

  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function rayBox(x, y, dx, dy) {
    let t = 1e9;
    if (dx > 0) t = Math.min(t, (W - x) / dx); else if (dx < 0) t = Math.min(t, -x / dx);
    if (dy > 0) t = Math.min(t, (H - y) / dy); else if (dy < 0) t = Math.min(t, -y / dy);
    return t;
  }
  function rayCircle(x, y, dx, dy, cx, cy, r) {
    const ox = cx - x, oy = cy - y, p = ox * dx + oy * dy;
    if (p < 0) return 1e9;
    const d2 = ox * ox + oy * oy - p * p;
    if (d2 > r * r) return 1e9;
    return p - Math.sqrt(r * r - d2);
  }

  class World {
    constructor(task, brains, opts) {
      this.task = TASKS[task]; this.taskId = task; this.opts = opts; this.R = rng(opts.seed);
      this.vision = this.task.vision || VISION; this.decay = this.task.decay || 1;
      this.tick = 0; this.maxTicks = opts.ticks; this.W = W; this.H = H;
      this.agents = brains.map((b, i) => ({
        id: i, brain: b, x: this.R() * (W - 80) + 40, y: this.R() * (H - 80) + 40, a: this.R() * 6.283, v: 0,
        energy: 1, food: 0, hits: 0, shape: 0, wallHits: 0, cohere: 0, honest: 0, alive: true, life: 0, sig: [0, 0],
        inputs: new Float32Array(17), out: [0, 0, 0, 0], seesFood: 0, lastFoodD: null, nearAlly: 0,
      }));
      this.foods = []; for (let i = 0; i < this.task.food; i++) this.foods.push(this.spawnFood());
      this.hazards = []; for (let i = 0; i < this.task.hazards; i++) {
        const a = this.R() * 6.283; this.hazards.push({ x: this.R() * W, y: this.R() * H, vx: Math.cos(a) * 1.4, vy: Math.sin(a) * 1.4, r: 16 });
      }
      this.stats = { signalCorr: 0, cohesion: 0, comms: 0, sx: 0, sy: 0, sxy: 0, sxx: 0, syy: 0, n: 0, cohSum: 0, cohN: 0 };
      this.totalFood = 0;
    }
    // reward weights are read live so they can be edited mid-run in the UI
    get rewards() { return rewardsFor(this.taskId, this.opts.rewards); }
    spawnFood() { return { x: this.R() * (W - 60) + 30, y: this.R() * (H - 60) + 30, heavy: this.task.coop }; }
    get done() { return this.tick >= this.maxTicks || !this.agents.some(a => a.alive); }

    sense(ag) {
      const inp = ag.inputs, V = this.vision;
      for (let r = 0; r < 5; r++) {
        const ang = ag.a + RAYS[r], dx = Math.cos(ang), dy = Math.sin(ang);
        let obst = Math.min(rayBox(ag.x, ag.y, dx, dy), V), food = 1e9;
        for (const h of this.hazards) obst = Math.min(obst, rayCircle(ag.x, ag.y, dx, dy, h.x, h.y, h.r));
        for (const f of this.foods) food = Math.min(food, rayCircle(ag.x, ag.y, dx, dy, f.x, f.y, 9));
        inp[r] = 1 - Math.min(obst, V) / V;
        inp[5 + r] = food < V ? 1 - food / V : 0;
      }
      let bd = 1e9, bf = null;
      for (const f of this.foods) { const d = Math.hypot(f.x - ag.x, f.y - ag.y); if (d < bd) { bd = d; bf = f; } }
      if (bf && bd < V) {
        inp[10] = wrap(Math.atan2(bf.y - ag.y, bf.x - ag.x) - ag.a) / Math.PI; inp[11] = 1 - bd / V; ag.seesFood = 1;
        if (ag.lastFoodD !== null) ag.shape += Math.max(-2, Math.min(2, ag.lastFoodD - bd)) * 0.04;
        ag.lastFoodD = bd;
      } else { inp[10] = 0; inp[11] = 0; ag.seesFood = 0; ag.lastFoodD = null; }
      let ad = 1e9, al = null;
      for (const o of this.agents) { if (o === ag || !o.alive) continue; const d = Math.hypot(o.x - ag.x, o.y - ag.y); if (d < ad) { ad = d; al = o; } }
      if (this.opts.comms && this.opts.hear === 'loudest') { // tune in to the loudest ally in range instead of the nearest
        let loud = 0.3;
        for (const o of this.agents) { if (o === ag || !o.alive) continue; const d = Math.hypot(o.x - ag.x, o.y - ag.y), m = Math.abs(o.sig[0]); if (d < COMM && m > loud) { loud = m; al = o; ad = d; } }
      }
      if (al && ad < COMM) {
        inp[12] = wrap(Math.atan2(al.y - ag.y, al.x - ag.x) - ag.a) / Math.PI; inp[13] = 1 - ad / COMM;
        const on = this.opts.comms;
        inp[14] = on ? al.sig[0] : 0; inp[15] = on ? al.sig[1] : 0; ag.nearAlly = ad;
        if (on && (Math.abs(al.sig[0]) > 0.3 || Math.abs(al.sig[1]) > 0.3)) this.stats.comms++;
      } else { inp[12] = inp[13] = inp[14] = inp[15] = 0; ag.nearAlly = 0; }
      inp[16] = ag.energy * 2 - 1;
    }

    step() {
      const S = this.stats;
      for (const ag of this.agents) {
        if (!ag.alive) continue;
        this.sense(ag);
        const out = ag.brain.forward(ag.inputs); ag.out = out;
        ag.a += out[0] * 0.18;
        const target = (out[1] + 1) / 2 * MAXV; ag.v += (target - ag.v) * 0.3;
        ag.x += Math.cos(ag.a) * ag.v; ag.y += Math.sin(ag.a) * ag.v;
        let bump = false;
        if (ag.x < RAD) { ag.x = RAD; bump = true; } if (ag.x > W - RAD) { ag.x = W - RAD; bump = true; }
        if (ag.y < RAD) { ag.y = RAD; bump = true; } if (ag.y > H - RAD) { ag.y = H - RAD; bump = true; }
        if (bump) ag.wallHits++;
        ag.sig = [out[2], out[3]];
        ag.energy -= (0.0006 + ag.v * 0.0001) * this.decay; ag.life++;
        if (ag.energy <= 0) ag.alive = false;
        if (ag.nearAlly && ag.nearAlly < 70) ag.cohere++;
        if ((ag.sig[0] > 0) === (ag.seesFood === 1)) ag.honest++;
        const x = ag.seesFood, y = ag.sig[0]; S.sx += x; S.sy += y; S.sxy += x * y; S.sxx += x * x; S.syy += y * y; S.n++;
        if (ag.nearAlly) { S.cohSum += ag.nearAlly; S.cohN++; }
      }
      for (const h of this.hazards) {
        h.x += h.vx; h.y += h.vy;
        if (h.x < h.r || h.x > W - h.r) h.vx *= -1; if (h.y < h.r || h.y > H - h.r) h.vy *= -1;
        for (const ag of this.agents) if (ag.alive && Math.hypot(ag.x - h.x, ag.y - h.y) < h.r + RAD) { ag.energy -= 0.012; ag.hits++; }
      }
      for (let i = 0; i < this.foods.length; i++) {
        const f = this.foods[i]; const near = [];
        for (const ag of this.agents) if (ag.alive && Math.hypot(ag.x - f.x, ag.y - f.y) < (f.heavy ? 26 : 12)) near.push(ag);
        if (near.length >= (f.heavy ? 2 : 1)) {
          for (const ag of near) { ag.food++; ag.energy = Math.min(1, ag.energy + (f.heavy ? 0.5 : 0.4)); }
          this.totalFood++; this.foods[i] = this.spawnFood();
        }
      }
      this.tick++;
    }

    // Fitness = weighted sum of reward components (the "goal" you define).
    fitnessOf(ag) {
      const r = this.rewards;
      return ag.food * r.food + ag.shape * r.approach - ag.wallHits * 0.02 * r.wall - ag.hits * r.hit + ag.life * r.life + ag.cohere * r.cohere + ag.honest * r.honest;
    }
    // Reward-independent score so runs with different reward settings stay comparable.
    scoreOf(ag) { return ag.food - 0.1 * ag.hits + (this.task.flock ? 8 * ag.cohere / Math.max(1, ag.life) : 0); }
    summarize() {
      const S = this.stats, n = S.n || 1, A = this.agents, m = A.length;
      const cov = S.sxy / n - (S.sx / n) * (S.sy / n), vx = S.sxx / n - (S.sx / n) ** 2, vy = S.syy / n - (S.sy / n) ** 2;
      S.signalCorr = vx > 1e-6 && vy > 1e-6 ? cov / Math.sqrt(vx * vy) : 0;
      S.cohesion = S.cohN ? S.cohSum / S.cohN : COMM;
      S.food = A.reduce((a, b) => a + b.food, 0) / m; S.hits = A.reduce((a, b) => a + b.hits, 0) / m;
      S.score = A.reduce((a, b) => a + this.scoreOf(b), 0) / m;
      S.survival = A.reduce((a, b) => a + b.life, 0) / m / this.maxTicks;
      return S;
    }
  }
  function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }

  // Headless: run one full episode, return per-agent fitness + summary.
  function runEpisode(brains, task, opts) {
    brains.forEach(b => b.reset());
    const w = new World(task, brains, opts);
    while (!w.done) w.step();
    return { fits: w.agents.map(a => w.fitnessOf(a)), summary: Object.assign({}, w.summarize()) };
  }
  G.Sim = { World, TASKS, DEFAULT_REWARDS, REWARD_INFO, rewardsFor, runEpisode, INPUT_NAMES, OUTPUT_NAMES, W, H, VISION, COMM, RAYS, RAD };
})(typeof window !== "undefined" ? window : globalThis);
