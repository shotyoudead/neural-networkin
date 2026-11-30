// Multi-agent world: NPCs sense, think (neural net), move, and talk to each other.
(function (G) {
  const W = 900, H = 600, RAYS = [-60, -30, 0, 30, 60].map(d => d * Math.PI / 180);
  const VISION = 160, COMM = 240, HEAR = 420, MAXV = 3.2, RAD = 7;
  // ---- voice model: pitch, volume, two formants (vowel), breathiness. Hearing = 6-band cochlea + pan.
  const BANDS = [150, 282, 530, 997, 1875, 3500], NB = BANDS.length;
  const N_IN = 23, N_OUT = 7;
  const INPUT_NAMES = ['ray-60 obst', 'ray-30 obst', 'ray0 obst', 'ray+30 obst', 'ray+60 obst',
    'ray-60 food', 'ray-30 food', 'ray0 food', 'ray+30 food', 'ray+60 food',
    'food angle', 'food near', 'ally angle', 'ally near',
    'ear 150Hz', 'ear 280Hz', 'ear 530Hz', 'ear 1.0k', 'ear 1.9k', 'ear 3.5k', 'sound left/right', 'sound front/back', 'energy'];
  const OUTPUT_NAMES = ['turn', 'thrust', 'pitch', 'volume', 'F1 (jaw)', 'F2 (tongue)', 'breath'];
  const VOWELS = [['i', 0.083, 0.8], ['e', 0.33, 0.65], ['a', 0.83, 0.3], ['o', 0.38, 0.075], ['u', 0.117, 0.05]]; // (F1n, F2n) anchors
  const pitchHz = p => 80 * Math.pow(5, p), f1Hz = f => 250 + f * 600, f2Hz = f => 700 + f * 2000;
  function vowelOf(f1, f2) { let b = 0, bd = 9; VOWELS.forEach((v, i) => { const d = (v[1] - f1) ** 2 + (v[2] - f2) ** 2; if (d < bd) { bd = d; b = i; } }); return b; }
  // discrete "phoneme" for statistics: 0 silence, 1..15 vowel x pitch-bin, 16 fricative
  function symbolOf(v) {
    if (v.v < 0.25) return 0; if (v.b > 0.6) return 16;
    return 1 + vowelOf(v.f1, v.f2) * 3 + Math.min(2, (v.p * 3) | 0);
  }
  const gband = (c, m, sg) => { const z = Math.log(c / m) / sg; return Math.exp(-0.5 * z * z); };
  function spectrum(v, out) { // energy a speaker puts into each cochlear band
    const pitch = pitchHz(v.p), F1 = f1Hz(v.f1), F2 = f2Hz(v.f2);
    for (let i = 0; i < NB; i++) {
      const c = BANDS[i];
      out[i] = v.v * ((1 - v.b) * (0.5 * gband(c, pitch, 0.3) + gband(c, F1, 0.28) + 0.8 * gband(c, F2, 0.25)) + v.b * 0.6 * Math.pow(c / 3500, 0.7));
    }
  }
  const DEFAULT_REWARDS = { food: 10, approach: 1, hit: 0.05, wall: 1, life: 0.002, cohere: 0, honest: 0, assist: 0 };
  const REWARD_INFO = {
    food: ['Food collected', 0, 30, 0.5], approach: ['Approach shaping', 0, 4, 0.1], hit: ['Hazard hit penalty', 0, 0.5, 0.01],
    wall: ['Wall bump penalty', 0, 5, 0.1], life: ['Survival per tick', 0, 0.02, 0.001], cohere: ['Stay near ally / tick', 0, 0.1, 0.002],
    honest: ['Honest voice / tick', 0, 0.02, 0.001], assist: ['Assist: caller led ally to food', 0, 6, 0.25] };
  const TASKS = {
    forage: { name: 'Forage', desc: 'Each NPC finds and collects food on its own. Baseline movement and navigation.', food: 22, hazards: 0, coop: false },
    coop: { name: 'Cooperate', desc: 'Heavy food needs TWO NPCs touching it at once. Agents must find each other, so voice and ally-sensing matter.', food: 10, hazards: 0, coop: true },
    evade: { name: 'Forage + Evade', desc: 'Roaming hazards drain energy. NPCs must trade off reward against risk.', food: 18, hazards: 7, coop: false },
    flock: { name: 'Flock', desc: 'Collect food while staying close to allies. Goal = food AND group cohesion.', food: 12, hazards: 0, coop: false, flock: true, rewards: { cohere: 0.02 } },
    scout: { name: 'Scout & Signal', desc: 'Tiny vision range: NPCs barely see food, so telling allies where it is pays off.', food: 14, hazards: 0, coop: false, vision: 70, rewards: { honest: 0.004 } },
    lookoutTaught: { name: 'Lookout (taught)', desc: 'Lookout with a scripted teacher: scouts always shout a loud "a" when they see food, so blind NPCs can learn to listen and follow. Use as the first stage of a sequence, then switch to Lookout.', food: 14, hazards: 0, coop: false, lookout: true, teacher: true, rewards: { assist: 3 } },
    lookout: { name: 'Lookout (voice)', desc: 'Only 25% of NPCs can see food; the rest are blind. Scouts must call, blind NPCs must listen and follow the sound. Callers earn an assist when an ally they called reaches food.', food: 14, hazards: 0, coop: false, lookout: true, rewards: { assist: 3 } },
    hunted: { name: 'Hunted', desc: 'Predators chase the NPCs. Collect food while fleeing; contact drains energy fast.', food: 16, hazards: 4, chase: true, coop: false, rewards: { hit: 0.1, life: 0.004 } },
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
      this.agents = brains.map((b, i) => this.makeAgent(b, i));
      if (this.task.lookout) { // 25% scouts (can see food); everyone else is blind. Roles are shuffled every episode.
        const idx = this.agents.map((_, k) => k); for (let k = idx.length - 1; k > 0; k--) { const j = (this.R() * (k + 1)) | 0; [idx[k], idx[j]] = [idx[j], idx[k]]; }
        idx.slice(Math.round(idx.length * 0.25)).forEach(k => { this.agents[k].blind = true; });
      }
      this.foods = []; for (let i = 0; i < this.task.food; i++) this.foods.push(this.spawnFood());
      this.hazards = []; for (let i = 0; i < this.task.hazards; i++) {
        const a = this.R() * 6.283; this.hazards.push({ x: this.R() * W, y: this.R() * H, vx: Math.cos(a) * 1.4, vy: Math.sin(a) * 1.4, r: 16, chase: !!this.task.chase });
      }
      this.stats = { signalCorr: 0, cohesion: 0, comms: 0, sx: 0, sy: 0, sxy: 0, sxx: 0, syy: 0, n: 0, cohSum: 0, cohN: 0 };
      this.symCount = Array.from({ length: 17 }, () => [0, 0]);
      this.totalFood = 0;
    }
    makeAgent(brain, id, x, y) {
      return {
        id, brain, x: x !== undefined ? x : this.R() * (W - 80) + 40, y: y !== undefined ? y : this.R() * (H - 80) + 40, a: this.R() * 6.283, v: 0,
        energy: 1, food: 0, hits: 0, shape: 0, wallHits: 0, cohere: 0, honest: 0, assist: 0, alive: true, life: 0,
        voice: { p: 0.5, v: 0, f1: 0.5, f2: 0.5, b: 0 }, spec: new Float32Array(NB), hear: new Float32Array(NB), lastVoice: -999, blind: false,
        inputs: new Float32Array(N_IN), out: new Array(N_OUT).fill(0), seesFood: 0, lastFoodD: null, nearAlly: 0,
      };
    }
    // live editing / game hooks
    addAgent(brain, x, y) { brain.reset(); const a = this.makeAgent(brain, this.agents.length, x, y); this.agents.push(a); return a; }
    addFood(x, y, heavy) { this.foods.push({ x, y, heavy: !!heavy }); }
    addHazard(x, y, chase) { const a = this.R() * 6.283; this.hazards.push({ x, y, vx: Math.cos(a) * 1.4, vy: Math.sin(a) * 1.4, r: 16, chase: !!chase }); }
    eraseNear(x, y) {
      let best = null, bd = 30, list = null;
      for (const l of [this.foods, this.hazards]) for (const o of l) { const d = Math.hypot(o.x - x, o.y - y); if (d < bd) { bd = d; best = o; list = l; } }
      if (best) list.splice(list.indexOf(best), 1); return !!best;
    }
    get rewards() { return rewardsFor(this.taskId, this.opts.rewards); }
    spawnFood() { return { x: this.R() * (W - 60) + 30, y: this.R() * (H - 60) + 30, heavy: this.task.coop }; }
    get done() { return this.tick >= this.maxTicks || !this.agents.some(a => a.alive); }

    sense(ag) {
      const inp = ag.inputs, V = this.vision, comms = this.opts.comms;
      for (let r = 0; r < 5; r++) {
        const ang = ag.a + RAYS[r], dx = Math.cos(ang), dy = Math.sin(ang);
        let obst = Math.min(rayBox(ag.x, ag.y, dx, dy), V), food = 1e9;
        for (const h of this.hazards) obst = Math.min(obst, rayCircle(ag.x, ag.y, dx, dy, h.x, h.y, h.r));
        if (!ag.blind) for (const f of this.foods) food = Math.min(food, rayCircle(ag.x, ag.y, dx, dy, f.x, f.y, 9));
        inp[r] = 1 - Math.min(obst, V) / V;
        inp[5 + r] = food < V ? 1 - food / V : 0;
      }
      let bd = 1e9, bf = null;
      if (!ag.blind) for (const f of this.foods) { const d = Math.hypot(f.x - ag.x, f.y - ag.y); if (d < bd) { bd = d; bf = f; } }
      if (bf && bd < V) {
        inp[10] = wrap(Math.atan2(bf.y - ag.y, bf.x - ag.x) - ag.a) / Math.PI; inp[11] = 1 - bd / V; ag.seesFood = 1;
        if (ag.lastFoodD !== null) ag.shape += Math.max(-2, Math.min(2, ag.lastFoodD - bd)) * 0.04;
        ag.lastFoodD = bd;
      } else { inp[10] = 0; inp[11] = 0; ag.seesFood = 0; ag.lastFoodD = null; }
      // nearest ally (sight) + the sound field (hearing): all voices in range mix, fade with distance
      let ad = 1e9, al = null, px = 0, py = 0; const e = this._e || (this._e = new Float32Array(NB)); e.fill(0);
      for (const o of this.agents) {
        if (o === ag || !o.alive) continue;
        const dx = o.x - ag.x, dy = o.y - ag.y, d = Math.hypot(dx, dy);
        if (d < ad) { ad = d; al = o; }
        if (comms && d < HEAR && o.voice.v > 0.02) {
          const att = 1 / (1 + (d / 70) * (d / 70)), rel = Math.atan2(dy, dx) - ag.a, w = o.voice.v * att;
          for (let b = 0; b < NB; b++) e[b] += o.spec[b] * att;
          px += w * Math.sin(rel); py += w * Math.cos(rel);
        }
      }
      if (al && ad < COMM) { inp[12] = wrap(Math.atan2(al.y - ag.y, al.x - ag.x) - ag.a) / Math.PI; inp[13] = 1 - ad / COMM; ag.nearAlly = ad; }
      else { inp[12] = inp[13] = 0; ag.nearAlly = 0; }
      let tot = 0;
      for (let b = 0; b < NB; b++) {
        const heard = comms ? Math.tanh(1.6 * e[b]) + 0.03 * this.R() : 0; // ambient noise floor
        ag.hear[b] = 0.5 * ag.hear[b] + 0.5 * heard; inp[14 + b] = ag.hear[b]; tot += ag.hear[b];
      }
      inp[20] = comms ? Math.tanh(1.5 * px) : 0; inp[21] = comms ? Math.tanh(1.5 * py) : 0;
      if (tot > 0.6) this.stats.comms++;
      inp[22] = ag.energy * 2 - 1;
    }

    step() {
      const S = this.stats;
      for (const ag of this.agents) if (ag.alive) spectrum(ag.voice, ag.spec);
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
        // vocal tract: articulators glide toward the commanded targets
        const vo = ag.voice, k = 0.35;
        let t = [(out[2] + 1) / 2, (out[3] + 1) / 2, (out[4] + 1) / 2, (out[5] + 1) / 2, (out[6] + 1) / 2];
        if (this.task.teacher && !ag.blind) t = ag.seesFood ? [0.5, 0.9, 0.83, 0.3, 0] : [0.5, 0, 0.5, 0.5, 0]; // scripted call: loud "a" when food is in sight
        vo.p += (t[0] - vo.p) * k; vo.v += (t[1] - vo.v) * k; vo.f1 += (t[2] - vo.f1) * k; vo.f2 += (t[3] - vo.f2) * k; vo.b += (t[4] - vo.b) * k;
        if (vo.v > 0.4) ag.lastVoice = this.tick;
        ag.energy -= (0.0006 + ag.v * 0.0001) * this.decay + 0.0005 * vo.v; ag.life++;  // talking costs energy
        if (ag.energy <= 0) ag.alive = false;
        if (ag.nearAlly && ag.nearAlly < 70) ag.cohere++;
        if ((vo.v > 0.5) === (ag.seesFood === 1)) ag.honest++;
        const x = ag.seesFood, y = vo.v; S.sx += x; S.sy += y; S.sxy += x * y; S.sxx += x * x; S.syy += y * y; S.n++;
        this.symCount[symbolOf(vo)][ag.seesFood]++;
        if (ag.nearAlly) { S.cohSum += ag.nearAlly; S.cohN++; }
      }
      for (const h of this.hazards) {
        if (h.chase) { // predators home in on the nearest living NPC (slower than a sprinting NPC, so fleeing works)
          let t = null, bd = 300; for (const ag of this.agents) if (ag.alive) { const d = Math.hypot(ag.x - h.x, ag.y - h.y); if (d < bd) { bd = d; t = ag; } }
          if (t) { const an = Math.atan2(t.y - h.y, t.x - h.x); h.vx += (Math.cos(an) * 1.9 - h.vx) * 0.05; h.vy += (Math.sin(an) * 1.9 - h.vy) * 0.05; }
        }
        h.x += h.vx; h.y += h.vy;
        if (h.x < h.r || h.x > W - h.r) h.vx *= -1; if (h.y < h.r || h.y > H - h.r) h.vy *= -1;
        for (const ag of this.agents) if (ag.alive && Math.hypot(ag.x - h.x, ag.y - h.y) < h.r + RAD) { ag.energy -= 0.012; ag.hits++; }
      }
      for (let i = 0; i < this.foods.length; i++) {
        const f = this.foods[i]; const near = [];
        for (const ag of this.agents) if (ag.alive && Math.hypot(ag.x - f.x, ag.y - f.y) < (f.heavy ? 26 : 12)) near.push(ag);
        if (near.length >= (f.heavy ? 2 : 1)) {
          for (const ag of near) { ag.food++; ag.energy = Math.min(1, ag.energy + (f.heavy ? 0.5 : 0.4)); }
          // assist: allies who were calling near this food shortly before an ally got there
          for (const a of this.agents) if (a.alive && !near.includes(a) && this.tick - a.lastVoice < 90 && Math.hypot(a.x - f.x, a.y - f.y) < 160) a.assist++;
          this.totalFood++; if (this.task.respawn === false) { this.foods.splice(i, 1); i--; } else this.foods[i] = this.spawnFood();
        }
      }
      this.tick++;
    }

    fitnessOf(ag) {
      const r = this.rewards;
      return ag.food * r.food + ag.shape * r.approach - ag.wallHits * 0.02 * r.wall - ag.hits * r.hit + ag.life * r.life + ag.cohere * r.cohere + ag.honest * r.honest + ag.assist * r.assist;
    }
    scoreOf(ag) { return ag.food - 0.1 * ag.hits + (this.task.flock ? 8 * ag.cohere / Math.max(1, ag.life) : 0); }
    // information (bits) the voice carries about "I can see food", and vocabulary size (entropy of phoneme use)
    voiceStats() {
      const c = this.symCount; let n = 0, nx = [0, 0]; c.forEach(r => { n += r[0] + r[1]; nx[0] += r[0]; nx[1] += r[1]; });
      if (!n) return { info: 0, vocab: 0 };
      let info = 0, vocab = 0;
      for (const r of c) { const ns = r[0] + r[1]; if (!ns) continue; vocab -= ns / n * Math.log2(ns / n);
        for (let x = 0; x < 2; x++) if (r[x]) info += r[x] / n * Math.log2((r[x] / n) / ((ns / n) * (nx[x] / n))); }
      return { info: Math.max(0, info), vocab };
    }
    summarize() {
      const S = this.stats, n = S.n || 1, A = this.agents, m = A.length;
      const cov = S.sxy / n - (S.sx / n) * (S.sy / n), vx = S.sxx / n - (S.sx / n) ** 2, vy = S.syy / n - (S.sy / n) ** 2;
      S.signalCorr = vx > 1e-6 && vy > 1e-6 ? cov / Math.sqrt(vx * vy) : 0;
      S.cohesion = S.cohN ? S.cohSum / S.cohN : COMM;
      S.food = A.reduce((a, b) => a + b.food, 0) / m; S.hits = A.reduce((a, b) => a + b.hits, 0) / m;
      S.score = A.reduce((a, b) => a + this.scoreOf(b), 0) / m;
      S.survival = A.reduce((a, b) => a + b.life, 0) / m / this.maxTicks;
      Object.assign(S, this.voiceStats());
      return S;
    }
  }
  function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }

  function runEpisode(brains, task, opts) {
    brains.forEach(b => b.reset());
    const w = new World(task, brains, opts);
    while (!w.done) w.step();
    return { fits: w.agents.map(a => w.fitnessOf(a)), summary: Object.assign({}, w.summarize()) };
  }
  G.Sim = { World, TASKS, DEFAULT_REWARDS, REWARD_INFO, rewardsFor, runEpisode, INPUT_NAMES, OUTPUT_NAMES, N_IN, N_OUT, VOWELS, BANDS, vowelOf, symbolOf, pitchHz, f1Hz, f2Hz, W, H, VISION, COMM, HEAR, RAYS, RAD };
})(typeof window !== "undefined" ? window : globalThis);
