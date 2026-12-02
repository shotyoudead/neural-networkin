// Food economy: carried food spoils, nations keep grain in granaries (also spoiling, capped by capacity), farm harvests can be taxed in kind,
// and rulers (or the player) set a rationing policy that decides who gets fed from the stores in a shortage.
(function (G) {
  const Civ = G.Civ, World = Civ.World, YEAR = Civ.YEAR, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // policy: tithe = share of every farm harvest stored as grain; start = hunger level at which stores are opened; share = most people fed per day (fraction of the nation);
  // cap = most food a person may hold before the excess is requisitioned; unrest = daily grievance cost of the policy
  const POLICIES = {
    free: { name: 'Free market', tithe: 0, start: 0.6, share: 0.06, bonus: 2, cap: 14, unrest: 0, desc: 'No levy. Stores are opened only in a real famine.' },
    fair: { name: 'Fair rationing', tithe: 0.08, start: 0.5, share: 0.14, bonus: 2.4, cap: 14, unrest: 0, desc: 'A small harvest levy fills the granaries; the hungry are fed first.' },
    strict: { name: 'Strict rationing', tithe: 0.18, start: 0.38, share: 0.3, bonus: 2, cap: 7, unrest: 0.0007, desc: 'Heavy levy, hoarding forbidden, everyone hungry is fed. Safe from famine, resented.' },
  };
  const BASE = { carry: 0.018, grain: 0.003 };

  Object.assign(World.prototype, {
    foodState(nat) { if (nat.grain === undefined) { nat.grain = 0; nat.ration = nat.ration || 'free'; nat.rationLock = false; nat.fs = { spoil: 0, ration: 0, tithe: 0, requisition: 0 }; nat.fsYear = { spoil: 0, ration: 0, tithe: 0, requisition: 0 }; } return nat; },
    grainCapacity(nat) { return 40 + 60 * this.countN('granary', nat.id); },
    // share of food that survives storage this day: pottery, granaries, salt and refrigeration all help; winter keeps food, summer rots it
    preservation(nat) {
      let p = 0; if (this.invSet.has('pottery')) p += 0.2; if (this.invSet.has('granary')) p += 0.12; if (this.invSet.has('refrigeration')) p += 0.5;
      const salt = nat.stock ? nat.stock.salt : 0; if (salt > 1 && (nat.pop || 0) > 0) p += Math.min(0.3, salt / (nat.pop * 0.25) * 0.3); return Math.min(0.9, p);
    },
    seasonRot() { return this.winter ? 0.55 : this.season > 0.4 && this.season < 0.6 ? 1.35 : 1; },
    tithe(p, amount) {                                                                       // called for every farm harvest
      const nat = this.nat(p), pol = POLICIES[nat.ration || 'free']; if (!pol.tithe || amount <= 0) return; this.foodState(nat); const cut = Math.min(p.f, amount * pol.tithe); p.f -= cut; nat.grain += cut; nat.fs.tithe += cut; nat.fsYear.tithe += cut; this.produce('f', 0, p.nation);
    },
    foodTick() {
      for (const nat of this.liveNations()) {
        this.foodState(nat); const pol = POLICIES[nat.ration] || POLICIES.free, mine = this.people.filter(p => p.alive && p.nation === nat.id), pop = mine.length; if (!pop) continue;
        const pres = this.preservation(nat), rot = this.seasonRot();
        if (nat.stock && nat.stock.salt > 1) nat.stock.salt = Math.max(0, nat.stock.salt - 0.0006 * pop);              // salting uses salt up
        let spoiled = 0, taken = 0; const keep = pol.cap;
        for (const p of mine) { if (p.f > 1) { const loss = (p.f - 1) * BASE.carry * (1 - pres) * rot; p.f -= loss; spoiled += loss; }
          if (p.f > keep) { const ex = p.f - keep; p.f = keep; nat.grain += ex; taken += ex; } }
        const cap = this.grainCapacity(nat), gl = nat.grain * BASE.grain * (1 - pres) * rot; nat.grain -= gl; spoiled += gl; if (nat.grain > cap) { spoiled += nat.grain - cap; nat.grain = cap; }
        // open the stores for the hungry
        let fed = 0; if (nat.grain > 0.5 && (nat.hunger > pol.start - 0.1 || pol.start < 0.45)) {
          const quota = Math.ceil(pop * pol.share), hungry = mine.filter(p => p.hunger > pol.start && p.f < 1.5).sort((a, b) => b.hunger - a.hunger);
          for (const p of hungry) { if (fed >= quota || nat.grain < pol.bonus) break; p.f = Math.min(14, p.f + pol.bonus); nat.grain -= pol.bonus; fed++; fedFood(nat, pol.bonus); } }
        if (pol.unrest) nat.grievance = clamp((nat.grievance || 0) + pol.unrest, 0, 1.5);
        nat.fs.spoil += spoiled; nat.fsYear.spoil += spoiled; nat.fsYear.requisition += taken; nat.fs.requisition += taken; nat.fsDay = { spoiled, fed, grain: nat.grain };
        if (fed) { nat.y.relief += fed * 0.04; if (!nat._famineLog || this.year - nat._famineLog > 1.5) { nat._famineLog = this.year; this.log(`${nat.name} opens its granaries: ${fed} people fed (${pol.name.toLowerCase()})`, ''); } }
      }
      function fedFood(nat, a) { nat.fs.ration += a; nat.fsYear.ration += a; }
    },
    // rulers pick a policy from the situation and their character unless the player has fixed one
    foodYear() {
      for (const nat of this.liveNations()) { this.foodState(nat); nat.fsYear = { spoil: 0, ration: 0, tithe: 0, requisition: 0 }; if (nat.rationLock || !nat.ruler) continue; const r = nat.ruler.pers, harsh = nat.gov === 'dictatorship' || r.aggr > 0.65 || (r.greed > 0.65 && r.honest < 0.4), kind = r.honest > 0.5 || r.social > 0.55;
        const want = nat.hunger > 0.5 ? (harsh ? 'strict' : 'fair') : nat.hunger > 0.3 ? (kind ? 'fair' : nat.ration) : (nat.ration === 'strict' && nat.hunger < 0.22 ? 'fair' : nat.hunger < 0.2 ? 'free' : nat.ration); if (want && want !== nat.ration) { nat.ration = want; this.log(`${nat.name} adopts ${POLICIES[want].name.toLowerCase()}`, ''); } }
    },
    setRation(nat, policy, lock) { if (!POLICIES[policy]) return false; this.foodState(nat); nat.ration = policy; nat.rationLock = !!lock; return true; },
  });
  Civ.FOOD_POLICIES = POLICIES;
})(typeof window !== 'undefined' ? window : globalThis);
