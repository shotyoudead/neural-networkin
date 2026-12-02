// Living world, part 4: nations. Several founding tribes start at distant fertile sites; each becomes a country with a
// capital, territory around its settlements, its own treasury, laws, ruler and language. (Government and war are layered on top.)
(function (G) {
  const { Civ, Brain } = G, { World, T, YEAR, ERAS, clamp } = Civ;
  let W = Civ.W, H = Civ.H; Civ._hooks.push(() => { W = Civ.W; H = Civ.H; });

  const SYL = ['ka', 'ru', 'mo', 'ta', 'ni', 'lo', 'sa', 'be', 'or', 'an', 'el', 'ur', 'gi', 'da', 'ze', 'mi', 'va', 'ho', 'ke', 'ra'], END = ['land', 'ia', 'mark', 'ora', 'heim', 'stan', 'ria', 'dor'];
  function hslToRgb(h, s, l) { h /= 360; const f = n => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)]; }

  Object.assign(World.prototype, {
    // ---- founding
    findSites(N) {
      const cands = [];
      for (let k = 0; k < 900; k++) {
        const x = 10 + ((this.R() * (W - 20)) | 0), y = 10 + ((this.R() * (H - 20)) | 0); if (this.terrain[y * W + x] !== T.GRASS) continue; let sc = 0;
        for (let dy = -8; dy <= 8; dy += 2) for (let dx = -8; dx <= 8; dx += 2) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const t = this.terrain[yy * W + xx]; sc += t === T.GRASS ? 1 : t === T.FOREST ? 1.4 : t === T.WATER ? 1.2 : t === T.HILL ? 0.6 : t === T.DEEP ? -0.5 : 0; }
        cands.push({ x, y, sc });
      }
      cands.sort((a, b) => b.sc - a.sc); const chosen = [];
      for (const minD of [28, 24, 20, 16, 12, 8]) { for (const c of cands) { if (chosen.length >= N) break; if (chosen.every(s => Math.hypot(s.x - c.x, s.y - c.y) >= minD)) chosen.push(c); } if (chosen.length >= N) break; }
      return chosen;
    },
    genNationName() { for (let t = 0; t < 30; t++) { const a = SYL[(this.R() * SYL.length) | 0], b = SYL[(this.R() * SYL.length) | 0], nm = (a + b + (this.R() < 0.5 ? END[(this.R() * END.length) | 0] : '')); const name = nm[0].toUpperCase() + nm.slice(1); if (!this.nations.some(n => n && n.name === name)) return name; } return 'Land ' + this.nations.length; },
    newNation(site, founded) {
      const id = this.nations.length, hue = (id * 137.5 + 20) % 360;
      const nat = { id, name: this.genNationName(), alive: true, color: `hsl(${hue.toFixed(0)},62%,52%)`, rgb: hslToRgb(hue, 0.62, 0.52), capital: { x: site.x, y: site.y }, founded: founded === undefined ? this.year : founded,
        treasury: 0, tax: 0.12, repression: 0, milFrac: 0.06, produced: { f: 0, w: 0, s: 0 }, gdpDay: 0, edge: 0, doctors: 0, officers: 0, hasPolice: false, staffed: 0, pop: 0, adults: 0, joy: 0.5, stress: 0.2, hunger: 0.2, wealth: 0, tiles: 0, cities: 0,
        gov: 'monarchy', style: 'king', title: 'King', ruler: null, rulerSince: this.year, popularity: 0.6, opinion: 0.6, unrest: 0, grievance: 0, dynasty: 1, lastElection: this.year, parent: null, history: [], acts: { good: 0, bad: 0 },
        y: { starved: 0, relief: 0, built: 0, terror: 0, won: 0, lost: 0, loot: 0, died: 0 }, wars: [], weary: 0, tension: {}, truce: {}, lang: { name: '', greet: '—' } };
      this.nations.push(nat); return nat;
    },
    foundNations(brains, N) {
      const sites = this.findSites(Math.max(1, N)); if (!sites.length) sites.push({ x: (W / 2) | 0, y: (H / 2) | 0, sc: 0 });
      this.start = sites[0]; const nats = sites.map(s => this.newNation(s, 0)), k = nats.length;
      brains.forEach((b, i) => {
        const g = i % k, site = sites[g], idx = (i / k) | 0; let x, y, tries = 0;
        do { x = site.x + (this.R() - 0.5) * 10; y = site.y + (this.R() - 0.5) * 10; tries++; } while (tries < 40 && this.terrain[this.tileAt(x, y)] <= T.WATER);
        this.addPerson(b, x, y, { female: idx % 2 === 0, ageY: 16 + this.R() * 14, gen: 0, nation: nats[g].id });
      });
      this.updateTerritory(); if (this.initGovernments) this.initGovernments(); this.census();
    },

    // ---- territory: every land tile belongs to the nation whose settlement is nearest (within reach)
    updateTerritory() {
      const K = globalThis.Kernels, eco = this._kOff && this._kOff.eco; let count = 0;
      if (eco && K.enabled) {                                                                  // Rust: list the circles in order, one call stamps them all
        const live = this.liveNations(), st = eco.stamps, add = (x, y, r, id) => { if (count < eco.maxStamps) { st[count * 4] = x; st[count * 4 + 1] = y; st[count * 4 + 2] = r; st[count * 4 + 3] = id; count++; } };
        for (const nn of live) add(Math.round(nn.capital.x), Math.round(nn.capital.y), 9, nn.id);
        for (const b of this.buildings) { if (!b.type || b.type === 'fire') continue; const nat = this.nations[b.nation]; if (!nat || !nat.alive) continue; add(b.x, b.y, 4 + (b.type === 'house' ? (b.tier >> 1) : 2), b.nation); }
        K.x.territory(this._kOff.terr, K.offset(this.owner), K.offset(eco.best), W, H, K.offset(st), count); const own = this.owner;
        for (const nn of live) { nn.tiles = 0; nn.cities = 0; } for (let i = 0; i < own.length; i++) if (own[i]) this.nations[own[i]].tiles++; for (const b of this.buildings) if (b.type === 'house' && this.nations[b.nation]) this.nations[b.nation].cities++;
        this.ownerVer = (this.ownerVer || 0) + 1; this.nameLanguages(); return;
      }
      const own = this.owner, best = this._best || (this._best = new Float32Array(W * H)), live = this.liveNations(); own.fill(0); best.fill(1e9);
      const stamp = (x, y, r, nid) => { for (let dy = -r; dy <= r; dy++) { const yy = y + dy; if (yy < 0 || yy >= H) continue; for (let dx = -r; dx <= r; dx++) { const xx = x + dx; if (xx < 0 || xx >= W) continue; const d2 = dx * dx + dy * dy; if (d2 > r * r) continue; const i = yy * W + xx; if (this.terrain[i] < T.SAND) continue; if (d2 < best[i]) { best[i] = d2; own[i] = nid; } } } };
      for (const n of live) stamp(Math.round(n.capital.x), Math.round(n.capital.y), 9, n.id);
      for (const b of this.buildings) { if (!b.type || b.type === 'fire') continue; const nat = this.nations[b.nation]; if (!nat || !nat.alive) continue; stamp(b.x, b.y, 4 + (b.type === 'house' ? (b.tier >> 1) : 2), b.nation); }
      for (const n of live) { n.tiles = 0; n.cities = 0; } for (let i = 0; i < own.length; i++) if (own[i]) this.nations[own[i]].tiles++; for (const b of this.buildings) if (b.type === 'house' && this.nations[b.nation]) this.nations[b.nation].cities++;
      this.ownerVer = (this.ownerVer || 0) + 1; this.nameLanguages();
    },
    nameLanguages() {
      for (const n of this.liveNations()) { const d = this.dictionary(n.id).find(x => x.concept === 'greet'); if (d && d.word) { const L = Civ.wordLetters(d.word); n.lang = { name: L[0].toUpperCase() + L.slice(1) + 'ish', greet: d.text }; } }
    },
    languageSimilarity(a, b) {            // share of meanings for which two nations use the same word
      const da = this.dictionary(a), db = this.dictionary(b); let same = 0, n = 0;
      for (let i = 0; i < da.length; i++) if (da[i].word && db[i].word) { n++; if (da[i].text === db[i].text) same++; } return n ? same / n : 0;
    },
    nationAt(x, y) { return this.owner[this.tileAt(x, y)]; },

    // ---- census: daily statistics for each nation (feeds government and war)
    census() {
      const live = this.liveNations(); for (const n of live) { n.pop = 0; n.adults = 0; n.joy = 0; n.stress = 0; n.hunger = 0; n.wealth = 0; }
      for (const p of this.people) { if (!p.alive) continue; const n = this.nations[p.nation]; if (!n) continue; n.pop++; if (p.ageT > 14 * YEAR) { n.adults++; n.wealth += p.coin; } n.joy += p.joy; n.stress += p.stress; n.hunger += p.hunger; }
      for (const n of live) { const c = n.pop || 1; n.joy /= c; n.stress /= c; n.hunger /= c; n.wealth /= n.adults || 1;
        if (n.pop === 0 && this.tick > 0) { n.alive = false; this.log(`${n.name} has vanished: its people are gone`, 'bad'); if (this.onNationFall) this.onNationFall(n); } }
      if (this.ensureRulers) this.ensureRulers();
    },
  });
  Civ.hslToRgb = hslToRgb;
})(typeof window !== "undefined" ? window : globalThis);
