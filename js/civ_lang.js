// Living world, part 3: emergent language. Nobody starts with words. People invent short vowel words (vowel x pitch
// syllables, e.g. "a↑·o·i↓") and spread them through conversation (a "naming game"): a conversation about something
// real (food over there! danger! a free home?) only works if both sides share the word, so shared vocabulary pays off.
(function (G) {
  const { Civ } = G, { World, YEAR } = Civ;
  const CONCEPTS = ['greet', 'food', 'danger', 'shelter', 'sick', 'love', 'wood', 'stone'];
  const VOW = ['i', 'e', 'a', 'o', 'u'], PITCH = ['↓', '', '↑'], FORM = [[0.083, 0.8], [0.33, 0.65], [0.83, 0.3], [0.38, 0.075], [0.117, 0.05]]; // (F1, F2) per vowel, the same vowel space as the lab's voices
  const NPH = 16, SH = 15;
  const phStr = ph => ph === SH ? 'sh' : VOW[(ph / 3) | 0] + PITCH[ph % 3];
  const wordStr = w => w.map(phStr).join('·');
  const wkey = w => w.join('-');
  function phoneme(ph) { if (ph === SH) return { p: 0.55, f1: 0.5, f2: 0.7, b: 1 }; const f = FORM[(ph / 3) | 0]; return { p: [0.22, 0.5, 0.78][ph % 3], f1: f[0], f2: f[1], b: 0 }; }
  function dist(a, b) { // 0 = same, 1 = one edit apart, 2 = further (allocation-free; words have <= 3 phonemes)
    const la = a.length, lb = b.length; if (la === lb) { let m = 0; for (let i = 0; i < la; i++) if (a[i] !== b[i]) m++; return m > 1 ? 2 : m; }
    if (Math.abs(la - lb) > 1) return 2; const L = la > lb ? a : b, S = la > lb ? b : a; let i = 0; while (i < S.length && L[i] === S[i]) i++; for (let j = i; j < S.length; j++) if (S[j] !== L[j + 1]) return 2; return 1; }

  Object.assign(World.prototype, {
    initLang() { this.talks = []; this.langStats = { ok: 0, fail: 0, ema: 0.5, invented: 0, convs: 0 }; },
    newWord() { const len = 1 + ((this.R() * 3) | 0), w = []; for (let i = 0; i < len; i++) w.push(this.R() < 0.08 ? SH : (this.R() * 15) | 0); return w; },
    pickTopic(p, L, grid) {
      if (p.sick > 0.4 || p.injury > 0.5) return { c: 'sick' };
      const th = this.nearest(p, grid, q => q.alive && q.wanted > 0 && q !== L, 6); if (th) return { c: 'danger', hint: { x: th.x, y: th.y } };
      const opts = [{ c: 'greet', w: 1 }];                                   // everything the speaker could usefully talk about, weighted by relevance to the listener
      if (p.partner === L) opts.push({ c: 'love', w: 3 });
      if (p.foodPos) opts.push({ c: 'food', w: L.hunger > 0.3 ? 4 : 1, hint: p.foodPos });
      if (p.home >= 0 && L.home < 0) { const h = this.buildings[p.home]; if (h && h.type === 'house' && h.occ < Civ.CAP[h.tier]) opts.push({ c: 'shelter', w: 4, hint: { x: h.x, y: h.y } }); }
      if (p.woodPos) opts.push({ c: 'wood', w: L.home < 0 && L.w < 4 ? 4 : 1, hint: p.woodPos });
      if (p.stonePos && Civ.COST[this.era][1] > 0) opts.push({ c: 'stone', w: L.home < 0 && L.s < 4 ? 4 : 1, hint: p.stonePos });
      let tot = 0; for (const o of opts) tot += o.w; let r = this.R() * tot; for (const o of opts) { r -= o.w; if (r <= 0) return o; } return opts[0];
    },
    match(L, heard) {
      let exact = null, es = -1, fuzzy = null, fs = -1;
      for (const [c, ents] of L.lex) for (const e of ents) { const d = dist(e.w, heard); if (d === 0 && e.s > es) { exact = c; es = e.s; } else if (d === 1 && e.s > fs) { fuzzy = c; fs = e.s; } }
      if (exact) return exact; if (fuzzy && this.R() < 0.5) return fuzzy; return null;
    },
    strengthen(p, c, w) { const ents = p.lex.get(c); if (!ents) return; const k = wkey(w); for (const e of ents) if (wkey(e.w) === k) e.s = Math.min(20, e.s + 1); p.lex.set(c, ents.filter(e => wkey(e.w) === k)); },       // lateral inhibition: keep only the winner
    learn(p, c, w) { let ents = p.lex.get(c); if (!ents) p.lex.set(c, ents = []); const k = wkey(w), ex = ents.find(e => wkey(e.w) === k); if (ex) ex.s = Math.min(20, ex.s + 1); else { ents.push({ w: w.slice(), s: 1 }); if (ents.length > 3) { ents.sort((a, b) => b.s - a.s); ents.length = 3; } } },
    talk(p, grid) {
      if ((this.tick + p.id) % 3 !== 0) return 0;
      const L = this.nearest(p, grid, q => q.alive && !q.jail && q.ageT > 2 * YEAR, 3.2); if (!L) return 0;
      const top = this.pickTopic(p, L, grid), c = top.c; let ents = p.lex.get(c);
      if ((!ents || !ents.length) && L.lex.get(c) && L.lex.get(c).length && (L.nation === p.nation || this.R() < 0.15)) { const src = L.lex.get(c).reduce((a, b) => (b.s > a.s ? b : a)); p.lex.set(c, [{ w: src.w.slice(), s: 1 }]); this.bond(p, L, 0.01); return 0.001; }   // no word yet: learn it from the listener instead of inventing a rival
      if (!ents || !ents.length) { ents = [{ w: this.newWord(), s: 1 }]; p.lex.set(c, ents); this.langStats.invented++; this.tally('words'); this.first('speech', `${p.name} makes the first word: "${wordStr(ents[0].w)}"`, 'first'); }
      let e = ents.reduce((a, b) => (b.s > a.s ? b : a), ents[0]); if (ents.length > 1 && this.R() < 0.1) e = ents[(this.R() * ents.length) | 0];
      const heard = e.w.map(ph => (this.R() < 0.03 ? (this.R() * 15) | 0 : ph)), c2 = this.match(L, heard), ok = c2 === c;           // noisy channel
      this.langStats.convs++; this.tally('convs'); p.cnt.talk++; L.heardT = this.tick; this.bond(p, L, 0.02); this.bond(L, p, 0.02); p.joy = Math.min(1, p.joy + 0.01 * p.pers.social);
      if (ok) { this.strengthen(p, c, e.w); this.strengthen(L, c, heard); this.langStats.ok++; this.tally('convOk'); if (top.hint) { L.hint = { x: top.hint.x, y: top.hint.y, c, t: this.tick }; L.joy = Math.min(1, L.joy + 0.02); } }
      else { this.langStats.fail++; if (c2) { const ent = L.lex.get(c2).find(x => dist(x.w, heard) <= 1); if (ent) { ent.s -= 1; if (ent.s <= 0) L.lex.set(c2, L.lex.get(c2).filter(x => x !== ent)); } } if (this.R() < (L.nation === p.nation ? 0.7 : 0.12)) this.learn(L, c, heard); }          // listener infers the meaning from context and adopts the word
      this.langStats.ema = this.langStats.ema * 0.98 + (ok ? 0.02 : 0);
      this.talks.push({ t: this.tick, a: p.id, an: p.name, b: L.id, bn: L.name, c, word: wordStr(heard), w: heard.slice(), ok, x: p.x, y: p.y, hint: !!(ok && top.hint) }); if (this.talks.length > 80) this.talks.shift();
      return 0.002;
    },
    overhear(child, par) { if (child.lex.size >= CONCEPTS.length || this.R() > 0.05) return; const ks = [...par.lex.keys()].filter(k => !child.lex.has(k) && par.lex.get(k).length); if (!ks.length) return; const k = ks[(this.R() * ks.length) | 0], e = par.lex.get(k).reduce((a, b) => (b.s > a.s ? b : a)); child.lex.set(k, [{ w: e.w.slice(), s: 1 }]); },
    countNation(nid) { let n = 0; for (const p of this.people) if (p.alive && p.nation === nid && p.ageT > 10 * YEAR) n++; return n; },
    // how much a nation's adults agree on one word per meaning (nation id), or the population-weighted mean over all nations (no argument)
    languageAgreement(nid) {
      if (nid === undefined) {
        if (this._agT !== undefined && this.tick - this._agT < 25) return this._ag; this._agT = this.tick; let sum = 0, tot = 0;
        for (const n of this.liveNations()) { const c = this.countNation(n.id); if (c < 3) continue; sum += this.languageAgreement(n.id) * c; tot += c; } return (this._ag = tot ? sum / tot : 0);
      }
      let sum = 0, nC = 0; const ad = this.people.filter(p => p.alive && p.nation === nid && p.ageT > 10 * YEAR), N = ad.length || 1;
      for (const c of CONCEPTS) { const cnt = new Map(); let tot = 0; for (const p of ad) { const e = p.lex.get(c); if (!e || !e.length) continue; const k = wkey(e.reduce((a, b) => (b.s > a.s ? b : a)).w); cnt.set(k, (cnt.get(k) || 0) + 1); tot++; } if (tot < 3) continue; sum += (Math.max(...cnt.values()) / tot) * (tot / N); nC++; }
      return nC ? sum / CONCEPTS.length : 0;
    },
    dictionary(nid) {
      const ad = this.people.filter(p => p.alive && p.ageT > 10 * YEAR && (nid === undefined || p.nation === nid)), N = ad.length || 1, out = [];
      for (const c of CONCEPTS) { const cnt = new Map(); let tot = 0; for (const p of ad) { const e = p.lex.get(c); if (!e || !e.length) continue; const w = e.reduce((a, b) => (b.s > a.s ? b : a)).w, k = wkey(w), o = cnt.get(k) || { w, n: 0 }; o.n++; cnt.set(k, o); tot++; }
        const sorted = [...cnt.values()].sort((a, b) => b.n - a.n); out.push({ concept: c, word: sorted[0] ? sorted[0].w : null, text: sorted[0] ? wordStr(sorted[0].w) : '—', share: tot ? sorted[0].n / tot : 0, coverage: tot / N, variants: sorted.length, top: sorted.slice(0, 3).map(x => ({ text: wordStr(x.w), n: x.n })) }); }
      return out;
    },
    langSample(last) {
      const ad = this.people.filter(p => p.alive && p.ageT > 10 * YEAR), words = new Set(); for (const p of ad) for (const [c, es] of p.lex) for (const e of es) words.add(c + ':' + wkey(e.w));
      last.agree = this.languageAgreement(); last.vocab = words.size; last.understood = this.langStats.ema; last.convs = this.langStats.convs; last.invented = this.langStats.invented;
    },
  });
  Civ.wordLetters = w => w.map(ph => (ph === 15 ? 'sh' : 'ieaou'[(ph / 3) | 0])).join('');
  Civ.CONCEPTS = CONCEPTS; Civ.wordStr = wordStr; Civ.phoneme = phoneme; Civ.phStr = phStr; Civ.NPH = NPH;
})(typeof window !== "undefined" ? window : globalThis);
