// Seafaring: the sea and lakes cannot be walked, so separate landmasses only meet by ship. Nations with a port and the invention of sailing build
// ships; ships carry colonists to unclaimed coasts (a new settlement), and they link ports that no road reaches for trade.
// Storms sink ships; the risk shrinks with technology (see RISK.sea). Everything here is inert in worlds without a generated sea.
(function (G) {
  const Civ = G.Civ, World = Civ.World, YEAR = Civ.YEAR, TPD = Civ.TPD, ERAS = Civ.ERAS, T = Civ.T, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let W = Civ.W, H = Civ.H; Civ._hooks.push(() => { W = Civ.W; H = Civ.H; });
  const SHIP = { cost: 40, speed: 0.2, cap: 10, maxPerNation: 3 };
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

  Object.assign(World.prototype, {
    isSea(i) { return this.terrain[i] <= T.WATER && !(this.river && this.river[i]); },
    seaTile(x, y) { return x >= 0 && y >= 0 && x < W && y < H && this.isSea(y * W + x); },
    // a sea tile touching this land tile (or null)
    shoreWater(x, y) { for (const [dx, dy] of NB) if (this.seaTile(x + dx, y + dy)) return { x: x + dx, y: y + dy }; return null; },
    // breadth-first route over sea tiles, never cutting a land corner; returns [[x, y], ...] or null
    seaPath(from, goals) {
      const K = globalThis.Kernels, eco = this._kOff && this._kOff.eco;
      if (eco && K.enabled) {                                                                  // Rust breadth-first search
        const N = W * H; if (!eco.seaReady) { for (let i = 0; i < N; i++) eco.sea[i] = this.isSea(i) ? 1 : 0; eco.seaReady = true; }
        eco.goal.fill(0); for (const g of goals) eco.goal[g.y * W + g.x] = 1; const hit = K.x.sea_bfs(K.offset(eco.sea), K.offset(eco.goal), W, H, from.y * W + from.x, K.offset(eco.par), K.offset(eco.queue)); if (hit < 0) return null;
        const path = []; for (let i = hit; i >= 0; i = eco.par[i]) path.push([i % W, (i / W) | 0]); return path.reverse();
      }
      const N = W * H, par = this._sp && this._sp.length === N ? this._sp : (this._sp = new Int32Array(N)); par.fill(-2); const goalSet = new Set(goals.map(g => g.y * W + g.x)), s = from.y * W + from.x; if (!this.isSea(s)) return null;
      const q = [s]; par[s] = -1; let hit = -1;
      for (let h = 0; h < q.length; h++) { const i = q[h]; if (goalSet.has(i)) { hit = i; break; } const x = i % W, y = (i / W) | 0;
        for (const [dx, dy] of NB) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (par[j] !== -2 || !this.isSea(j)) continue; if (dx && dy && (!this.isSea(y * W + xx) || !this.isSea(yy * W + x))) continue; par[j] = i; q.push(j); } }
      if (hit < 0) return null; const path = []; for (let i = hit; i >= 0; i = par[i]) path.push([i % W, (i / W) | 0]); return path.reverse();
    },
    // nearest sea tile within r tiles of a point
    seaNear(x, y, r) { let best = null, bd = 1e9; x = Math.round(x); y = Math.round(y); for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (this.seaTile(x + dx, y + dy) && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = { x: x + dx, y: y + dy }; } return best; },
    // where a nation keeps its boats: a port, or before ports exist, a coastal village (tribes launch canoes from the beach)
    dockOf(nat, k = 0) {
      const ports = this.portsOf(nat); if (ports.length) { const b = ports[k % ports.length], w = this.seaNear(b.x, b.y, 2); return w ? { x: b.x, y: b.y, water: w, id: b.id } : null; }
      const hs = this.buildings.filter(b => b.nation === nat.id && (b.type === 'house' || b.type === 'fire')); const coastal = []; for (const b of hs) { const w = this.seaNear(b.x, b.y, 4); if (w) coastal.push({ x: b.x, y: b.y, water: w, id: b.id }); } return coastal.length ? coastal[k % coastal.length] : null;
    },
    shipsOf(nat) { return (this.ships || []).filter(s => s.nation === nat.id); },
    portsOf(nat) { return this.buildings.filter(b => b.type === 'port' && b.nation === nat.id); },
    shipRisk() {                                                                              // chance per day at sea that a storm sinks the ship
      const e = ERAS[this.era], tier = e.tier, r = Civ.RISK.sea; return r.p / (1 + 0.3 * tier) * (this.invSet.has('sailing') ? 1 : 1.8) * (this.invSet.has('compass') ? 0.65 : 1) * (this.invSet.has('steam') ? 0.5 : 1) * (this.winter ? 1.5 : 1);
    },

    // ---- fleets: a nation with ports keeps a few ships docked at its first ports
    shipsDaily() {
      if (!this.river || !this.invSet.has('canoe')) return; this.ships = this.ships || []; this.nextShip = this.nextShip || 1; const money = this.can.market || this.can.school || this.can.hospital;
      for (const nat of this.liveNations()) { const ports = this.portsOf(nat), have = this.shipsOf(nat).length, want = ports.length ? Math.min(SHIP.maxPerNation, ports.length + (nat.pop > 220 ? 1 : 0)) : ((nat.pop || 0) >= 45 ? 1 : 0);
        if (have >= want) continue; const dock = this.dockOf(nat, have); if (!dock) continue; const pay = money && nat.treasury >= SHIP.cost + 40; if (!pay && money) continue;       // before money exists a tribe builds its canoes from common labour
        if (pay) nat.treasury -= SHIP.cost; this.ships.push({ id: this.nextShip++, nation: nat.id, x: dock.water.x, y: dock.water.y, state: 'idle', path: null, i: 0, aboard: [], kind: 'trade', home: dock.id, born: this.year, voyages: 0, canoe: !this.invSet.has('sailing') }); this.first('ships' + nat.id, `${nat.name} ${this.invSet.has('sailing') ? 'launches its first ship' : 'builds its first canoes'}`, 'first'); }
      // storms
      const p = this.shipRisk(); for (const s of this.ships.slice()) { if (s.state === 'idle' || !s.path) continue; if (this.R() < p) this.sinkShip(s); }
    },
    sinkShip(s) {
      const nat = this.nations[s.nation], crew = s.aboard.map(id => this.byId.get(id)).filter(p => p && p.alive); let lost = 0, saved = 0;
      for (const p of crew) { p.aboard = 0; if (this.R() < Civ.RISK.sea.death) { p.health = 0; this.hit(p, 'accident', 'drowned when their ship sank'); lost++; } else { const land = this.nearestLand(s.x, s.y, 7); if (land) { p.x = land.x; p.y = land.y; saved++; } else { p.health = 0; this.hit(p, 'accident', 'drowned when their ship sank'); lost++; } } }
      this.ships = this.ships.filter(x => x !== s); this.tally('shipwrecks'); this.log(crew.length ? `A storm sinks a ship of ${nat.name}: ${lost} drowned${saved ? ', ' + saved + ' reach the shore' : ''}` : `A storm sinks an empty ship of ${nat.name}`, 'bad');
    },
    nearestLand(x, y, r) { let best = null, bd = 1e9; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = Math.round(x) + dx, yy = Math.round(y) + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; if (this.terrain[yy * W + xx] >= T.SAND && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = { x: xx, y: yy }; } } return best; },

    // ---- expeditions: settlers sail to an unclaimed, fertile coast
    colonySite(nat, port) {
      const wtr = port.water; if (!wtr) return null; const maxD = this.invSet.has('sailing') ? 110 : 30; let best = null, bs = -1e9;
      for (let k = 0; k < 160; k++) { const x = 2 + ((this.R() * (W - 4)) | 0), y = 2 + ((this.R() * (H - 4)) | 0), i = y * W + x, t = this.terrain[i];
        if ((t !== T.GRASS && t !== T.FOREST) || this.owner[i] || this.bGrid[i] >= 0 || this.foodMax[i] < 3.2) continue; const d = Math.hypot(x - port.x, y - port.y); if (d < 8 || d > maxD) continue; const sw = this.shoreWater(x, y); if (!sw) continue;
        let free = 0; for (let dy = -4; dy <= 4; dy += 2) for (let dx = -4; dx <= 4; dx += 2) { const xx = x + dx, yy = y + dy; if (xx > 0 && yy > 0 && xx < W - 1 && yy < H - 1 && this.terrain[yy * W + xx] >= T.GRASS && !this.owner[yy * W + xx]) free++; }
        const sc = this.foodMax[i] + free * 0.25 - d * 0.03 + this.R(); if (sc > bs) { bs = sc; best = { x, y, sw }; } }
      if (!best) return null; const goals = []; for (const [dx, dy] of NB) if (this.seaTile(best.x + dx, best.y + dy)) goals.push({ x: best.x + dx, y: best.y + dy }); const path = this.seaPath(wtr, goals); return path ? { site: best, path } : null;
    },
    shipsYear() {
      if (!this.ships || !this.river) return;
      for (const nat of this.liveNations()) {
        const idle = this.shipsOf(nat).find(s => s.state === 'idle'); const money = this.can.market || this.can.school || this.can.hospital; if (!idle || (nat.pop || 0) < 70 || (money && nat.treasury < 70)) continue; nat.colonies = nat.colonies || 0; if (nat.colonies >= 6) continue;
        const crowded = (nat.pop || 0) > 140 || nat.hunger > 0.45; if (this.R() > (crowded ? 0.7 : 0.3)) continue;
        const port = this.dockOf(nat); if (!port) continue; let trip = null; for (let k = 0; k < 6 && !trip; k++) trip = this.colonySite(nat, port); if (!trip) continue;
        const crew = this.people.filter(p => p.alive && p.nation === nat.id && p.ageT > 18 * YEAR && p.ageT < 45 * YEAR && !p.office && !p.soldier && !p.jail && !p.aboard).sort((a, b) => Math.hypot(a.x - port.x, a.y - port.y) - Math.hypot(b.x - port.x, b.y - port.y)).slice(0, 6 + ((this.R() * 5) | 0));
        if (crew.length < 6) continue; if (money) nat.treasury -= 25;
        for (const p of crew) { if (p.home >= 0) { const h = this.buildings[p.home]; if (h && h.occ > 0) h.occ--; p.home = -1; } p.aboard = idle.id; p.f = Math.min(14, p.f + 6); p.x = idle.x; p.y = idle.y; this.story(p, `sailed with the settlers of ${nat.name}`); }
        Object.assign(idle, { state: 'colony', path: trip.path, i: 0, aboard: crew.map(p => p.id), site: trip.site, kind: 'colony' }); const days = trip.path.length / (SHIP.speed * TPD), risk = 1 - Math.pow(1 - this.shipRisk(), days);
        this.log(`${nat.name} sends ${crew.length} settlers across the sea (${(risk * 100).toFixed(0)}% risk of shipwreck)`, 'first'); nat.colonies++; this.tally('expeditions');
      }
    },

    // ---- every tick: ships follow their route
    shipsStep() {
      if (!this.ships || !this.ships.length) return;
      for (const s of this.ships) { if (!s.path || s.state === 'idle') continue; let budget = SHIP.speed;
        while (budget > 0 && s.i < s.path.length) { const t = s.path[s.i], dx = t[0] - s.x, dy = t[1] - s.y, d = Math.hypot(dx, dy); if (d <= budget) { s.x = t[0]; s.y = t[1]; budget -= d; s.i++; } else { s.x += dx / d * budget; s.y += dy / d * budget; s.dir = Math.atan2(dy, dx); budget = 0; } }
        if (s.i >= s.path.length) this.shipArrive(s); }
    },
    shipArrive(s) {
      const nat = this.nations[s.nation]; s.path = null;
      if (s.state === 'colony' && s.site) {
        const crew = s.aboard.map(id => this.byId.get(id)).filter(p => p && p.alive), st = s.site, tier = ERAS[this.era].tier; s.aboard = [];
        for (const p of crew) { p.aboard = 0; p.x = st.x + (this.R() - 0.5) * 1.6; p.y = st.y + (this.R() - 0.5) * 1.6; if (this.terrain[this.tileAt(p.x, p.y)] < T.SAND) { p.x = st.x; p.y = st.y; } }
        if (crew.length) { const h1 = this.placeBuilding('house', st.x, st.y, Math.min(tier, 2), nat.id), h2 = this.placeAround('house', st, nat, Math.min(tier, 2)); this.placeAround('fire', st, nat, 0);
          for (const p of crew) { const h = [h1, h2].find(x => x && x.occ < Civ.CAP[x.tier]); if (h) { p.home = h.id; h.occ++; } }
          nat.y.built += 2; this.updateTerritory(); this.first('colony' + nat.id + Math.floor(this.year), `A colony of ${nat.name} is founded overseas by ${crew.length} settlers`, 'first'); this.tally('colonies'); }
        this.recallShip(s, nat);
      } else this.recallShip(s, nat);
    },
    placeAround(type, st, nat, tier) { for (let r = 1; r <= 3; r++) for (const [dx, dy] of NB) { const x = st.x + dx * r, y = st.y + dy * r; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue; const i = y * W + x; if (this.terrain[i] >= T.GRASS && this.terrain[i] <= T.HILL && this.bGrid[i] < 0 && !this.farm[i]) return this.placeBuilding(type, x, y, tier, nat.id); } return null; },
    recallShip(s, nat) { const port = this.buildings.find(b => b.id === s.home && b.type) || this.portsOf(nat)[0]; const w = (port && this.seaNear(port.x, port.y, 4)) || (this.dockOf(nat) || {}).water; if (w) { s.x = w.x; s.y = w.y; } s.state = 'idle'; s.kind = 'trade'; s.path = null; s.site = null; s.voyages++; },
    // a trade voyage between two ports: purely visual and risky; the goods move when the ship leaves (see tradeTick)
    sailTrade(a, b) {
      if (!this.ships) return false; const ship = this.shipsOf(a).find(s => s.state === 'idle') || this.shipsOf(b).find(s => s.state === 'idle'); if (!ship) return false; const pa = this.portsOf(a)[0], pb = this.portsOf(b)[0]; if (!pa || !pb) return false;
      const from = this.shoreWater(pa.x, pa.y), to = this.shoreWater(pb.x, pb.y); if (!from || !to) return false; const path = this.seaPath(from, [to]); if (!path) return false;
      Object.assign(ship, { state: 'trade', path, i: 0, x: from.x, y: from.y, kind: 'trade' }); return true;
    },
  });
  Civ.SHIP = SHIP;
})(typeof window !== 'undefined' ? window : globalThis);
