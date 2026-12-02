// A Peasant's Destiny: you are one person in a living world. Every day or two a situation arises and you choose; choices change food, feelings,
// health, work, money, family and reputation, and sometimes the village itself. Fulfil your destiny before you die.
(function (G) {
  const $ = id => document.getElementById(id), Peasant = { active: false, phase: 'off', p: null, day: 0, log: [], cool: {}, destiny: null, stats: {} };
  const A = () => G.__world, W = () => A().S.world, Civ = () => G.Civ, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), pick = a => a[Math.floor(W().R() * a.length)], rnd = () => W().R();
  const DIFF = { easy: { disasterMult: 0.5, foodMult: 1.15 }, normal: { disasterMult: 1, foodMult: 1 }, hard: { disasterMult: 2, foodMult: 0.85, hawk: 0.25 } };
  const pc = v => Math.round(v * 100) + '%';

  // ---------------------------------------------------------------- small helpers used by the prompts
  const H = {
    era: () => Civ().ERAS[W().era].tier, nat: () => W().nat(Peasant.p), tick: () => W().tick,
    near: (r = 6) => { const p = Peasant.p; return W().people.filter(o => o !== p && o.alive && Math.abs(o.x - p.x) < r && Math.abs(o.y - p.y) < r); },
    friend: () => { const p = Peasant.p; let b = null, bv = -9; for (const o of H.near(9)) { const v = p.bonds.get(o.id) || 0; if (v > bv && o.ageT > 14 * Civ().YEAR) { bv = v; b = o; } } return b; },
    friends: () => { const p = Peasant.p; let n = 0; for (const [id, v] of p.bonds) if (v > 0.3) { const o = W().byId.get(id); if (o && o.alive) n++; } return n; },
    kids: () => W().people.filter(o => o.alive && (o.mother === Peasant.p || o.father === Peasant.p)),
    mood: (dj, ds = 0) => { const p = Peasant.p; p.joy = clamp(p.joy + dj, 0, 1); p.stress = clamp(p.stress + ds, 0, 1); },
    hurt: (d) => { const p = Peasant.p; p.health = clamp(p.health - d, 0, 1); if (d > 0.05) W().hit(p, 'accident', 'an accident'); },
    tire: d => { const p = Peasant.p; p.fatigue = clamp(p.fatigue + d, 0, 1); p.energy = clamp(p.energy - d * 0.4, 0, 1); },
    rest: d => { const p = Peasant.p; p.fatigue = clamp(p.fatigue - d, 0, 1); p.energy = clamp(p.energy + d * 0.8, 0, 1); },
    coin: d => { Peasant.p.coin = Math.max(0, Peasant.p.coin + d); }, rep: d => { const p = Peasant.p; p.rep = clamp(p.rep + d, 0, 1); },
    feed: a => { Peasant.p.f = Math.min(14, Peasant.p.f + a); }, hunger: d => { const p = Peasant.p; p.hunger = clamp(p.hunger + d, 0, 1); },
    eat: () => { const p = Peasant.p; if (p.f < 1) return false; const n = Math.min(p.f, Math.ceil(p.hunger / 0.35)); p.f -= n; p.hunger = clamp(p.hunger - 0.35 * n, 0, 1); W().eaten += n; return n; },
    bond: (o, d) => { if (o) { W().bond(Peasant.p, o, d); W().bond(o, Peasant.p, d * 0.8); } },
    roll: (base, skill) => { const p = Peasant.p; const mod = skill === 'str' ? 0.2 * (p.tr.str - 1) : skill === 'int' ? 0.2 * (p.tr.int - 1) : skill === 'social' ? 0.3 * (p.pers.social - 0.5) : skill === 'brave' ? 0.3 * (p.pers.brave - 0.5) : skill === 'honest' ? 0.2 * (p.pers.honest - 0.5) : 0; return rnd() < clamp(base + mod - 0.25 * p.fatigue, 0.04, 0.96); },
    sick: (lv = 0.5) => { const p = Peasant.p; if (p.sick < 0.2) W().infect(p, 0); p.sick = Math.max(p.sick, lv); },
    story: t => W().story(Peasant.p, t),
    // gather food from the best tile nearby (takes it from the land, like a villager would)
    forage: (mult = 1) => { const w = W(), p = Peasant.p, W0 = w.W, px = Math.round(p.x), py = Math.round(p.y); let best = -1, bf = 0.6; for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) { const x = px + dx, y = py + dy; if (x < 0 || y < 0 || x >= W0 || y >= w.H) continue; const i = y * W0 + x; if (w.terrain[i] >= Civ().T.SAND && w.food[i] > bf) { bf = w.food[i]; best = i; } }
      if (best < 0) return 0; const a = Math.min(w.food[best], (1.2 + 2.2 * rnd()) * Civ().ERAS[w.era].yield * mult * (1 + (w.nat(p).toolBonus || 0))); w.food[best] -= a; p.f = Math.min(14, p.f + a); p.cnt.forage += 2; return a; },
    goTo: (x, y, label) => { Peasant.p.goal = { x, y, label, t0: W().tick }; },
    nearestBuilding: type => { const p = Peasant.p; let b = null, bd = 1e9; for (const x of W().buildings) if (x.type === type && x.nation === p.nation) { const d = Math.hypot(x.x - p.x, x.y - p.y); if (d < bd) { bd = d; b = x; } } return b; },
    can: k => !!(W().can && W().can[k]), price: () => (W().market ? W().market.price.food : 1),
    job: () => Peasant.p.job, atWar: () => { const n = H.nat(); return n && n.wars && n.wars.length > 0; },
  };
  Peasant.H = H;

  // ---------------------------------------------------------------- the deck of situations
  const J = { farmer: ['You work the fields', 'plough, sow and weed'], hunter: ['You hunt', 'track game'], woodcutter: ['You fell trees', 'swing the axe'], miner: ['You dig in the mine', 'haul ore'], builder: ['You build', 'raise walls'], teacher: ['You teach', 'tell the young what you know'], merchant: ['You trade', 'haggle in the market'], doctor: ['You tend the sick', 'grind herbs'], police: ['You keep the peace', 'walk the watch'], smith: ['You hammer at the forge', 'shape metal'], priest: ['You tend the temple', 'pray with the villagers'], sailor: ['You work the boats', 'haul nets and ropes'], scholar: ['You study and copy texts', 'read by the lamp'], artisan: ['You craft goods', 'shape clay and wood'], brewer: ['You brew', 'tend the vats'] };
  const DECK = [];
  const D = (id, weight, build) => DECK.push({ id, weight, build });
  const O = (k, hint, run) => ({ k, hint, run });
  const t = (text, good) => ({ text, good: good || 0 });

  // --- hunger and food
  D('starving', c => c.p.hunger > 0.8 && c.p.f < 1 ? 9 : 0, c => ({ icon: '😫', title: 'Starving', text: 'Your belly cramps and your head swims. There is no food in your pack. Something must be done today.', days: 1, options: [
    O('Search for anything edible', 'forage, 70% to find something', () => { if (H.roll(0.7, 'int')) { const a = H.forage(1.2); H.eat(); return t(`You scrape together ${a.toFixed(1)} food and eat it gratefully.`, 1); } H.mood(-0.05, 0.1); return t('You search until dark and find nothing but bitter roots.', -1); }),
    O('Beg a neighbour', 'depends on whether people like you', () => { const f = H.friend(); if (f && f.f >= 1 && H.roll(0.35 + 0.5 * (Peasant.p.bonds.get(f.id) || 0) + 0.3 * Peasant.p.rep, 'social')) { f.f -= 1; H.feed(1); H.eat(); H.bond(f, 0.05); return t(`${f.name} shares a meal with you.`, 1); } H.rep(-0.03); H.mood(-0.06, 0.05); return t('Doors stay shut. Pride is a poor meal.', -1); }),
    H.can('market') && Peasant.p.coin >= 1 ? O('Spend coin on food', `${Math.floor(Peasant.p.coin / H.price())} food for your coin`, () => { const n = Math.min(4, Math.floor(Peasant.p.coin / Math.max(0.2, H.price()))); if (n < 1) return t('Your coin buys nothing at these prices.', -1); H.coin(-n * H.price()); H.feed(n); H.eat(); return t(`You buy ${n} food at the market and eat.`, 1); }) : null,
    O('Steal from a neighbour', 'risky: being caught makes you wanted', () => { const v = H.near(6).find(o => o.f >= 1); if (!v) return t('There is nothing here worth stealing.', -1); if (H.roll(0.5, 'int')) { v.f -= 1; H.feed(1); H.eat(); H.rep(-0.06); H.story('stole food to survive'); return t(`You slip ${v.name}'s food into your sleeve and eat in a ditch.`, 0); } Peasant.p.wanted = 400; H.rep(-0.15); H.hurt(0.1); return t(`${v.name} catches you! You are beaten and branded a thief.`, -1); }),
    H.nat().grain > 3 ? O('Ask for a share of the granary', 'works when the ruler rations', () => { const pol = H.nat().ration; if (pol !== 'free' && H.nat().grain >= 2) { H.nat().grain -= 2; H.feed(2); H.eat(); return t('The granary-keeper hands you a ration.', 1); } return t('"Granary food is for the dying," says the keeper. "Not yet."', -1); }) : null].filter(Boolean) }));
  D('meal', c => c.p.hunger > 0.4 && c.p.f >= 1 ? 6 : 0, c => ({ icon: '🍲', title: 'Mealtime', text: `You are hungry and have ${c.p.f.toFixed(1)} food. Spoilage claims a little every day.`, days: 1, options: [
    O('Eat well', 'fills you up', () => { H.eat(); H.mood(0.04); return t('A full stomach makes the world kinder.', 1); }),
    c.p.f >= 2 && H.near(6).some(o => o.hunger > 0.5) ? O('Share with someone hungry', 'costs food, earns goodwill', () => { const o = H.near(6).sort((a, b) => b.hunger - a.hunger)[0]; H.feed(-1); o.hunger = clamp(o.hunger - 0.35, 0, 1); H.bond(o, 0.15); H.rep(0.05); H.mood(0.06); return t(`${o.name} will not forget this kindness.`, 1); }) : null,
    O('Save it and eat lightly', 'saves food, you stay a bit hungry', () => { H.hunger(-0.1); H.mood(-0.02); return t('You eat half and keep the rest for leaner days.', 0); })].filter(Boolean) }));
  D('hunger_work', c => c.p.hunger > 0.5 && c.p.f < 1 && c.p.hunger <= 0.8 ? 5 : 0, c => ({ icon: '🍞', title: 'An empty pack', text: 'Your pack is empty and you are getting hungry. How will you fill it?', days: 1, options: [
    O('Forage in the wild', 'steady, a little each day', () => { const a = H.forage(1); H.tire(0.08); return a > 0.3 ? t(`You gather ${a.toFixed(1)} food.`, 1) : t('The land nearby is picked clean.', -1); }),
    O('Hunt', 'big reward, real danger', () => { const r = Civ().riskOf(W(), Peasant.p, 'hunt'); if (H.roll(r.success, 'str')) { H.feed(4); H.tire(0.15); return t('You bring down a deer: four meals!', 1); } if (rnd() < r.injury) { H.hurt(0.18); Peasant.p.injury = Math.min(1, Peasant.p.injury + 0.3); return t('The beast gores your leg before it escapes.', -1); } return t('You return with nothing.', -1); }),
    H.job() ? O('Work your trade for pay', 'coin now, food later', () => { H.coin(0.8); H.tire(0.12); return t('A day of honest work earns a little coin.', 0); }) : null,
    O('Do without and conserve energy', 'stay still, lose less', () => { H.rest(0.1); H.mood(-0.04); return t('You doze, and the hunger gnaws.', -1); })].filter(Boolean) }));
  D('surplus', c => c.p.f > 6 ? 3 : 0, c => ({ icon: '🧺', title: 'More than enough', text: `You carry ${c.p.f.toFixed(1)} food and it will spoil if you hold it. What do you do with the surplus?`, days: 1, options: [
    H.can('market') ? O('Sell it at the market', 'turn it into coin', () => { const n = Math.floor(Peasant.p.f - 3); H.feed(-n); const g = n * H.price() * 0.8; H.coin(g); return t(`You sell ${n} food for ${g.toFixed(1)} coin.`, 1); }) : O('Trade it for goods', 'wood and stone', () => { H.feed(-2); Peasant.p.w += 2; return t('You swap food for firewood.', 0); }),
    O('Share a feast', 'friends and goodwill', () => { H.feed(-3); H.mood(0.12, -0.08); H.rep(0.06); for (const o of H.near(7).slice(0, 4)) H.bond(o, 0.1); return t('The whole street eats well tonight.', 1); }),
    O('Dry and keep it', 'spoils slower, but still spoils', () => { Peasant.p.f *= 0.95; return t('You hang strips to dry. Some will keep.', 0); })] }));
  // --- shelter, cold, home
  D('cold', c => W().winter && !c.p.shel ? 6 : 0, c => ({ icon: '🥶', title: 'Bitter cold', text: 'Winter bites and you have no proper shelter. Frost is creeping into your bones.', days: 2, options: [
    O('Build a fire and huddle', 'costs wood', () => { if (Peasant.p.w >= 2) { Peasant.p.w -= 2; H.hurt(-0.02); H.mood(0.02); return t('The fire keeps the worst away.', 1); } H.hurt(0.05); return t('You have no wood: you shiver through the night.', -1); }),
    O('Seek shelter with a neighbour', 'depends on kindness', () => { const f = H.friend(); if (f && H.roll(0.3 + 0.6 * (Peasant.p.bonds.get(f.id) || 0), 'social')) { H.bond(f, 0.1); return t(`${f.name} lets you sleep by the hearth.`, 1); } H.hurt(0.06); return t('Nobody opens their door tonight.', -1); }),
    O('Walk until you are warm', 'tiring', () => { H.tire(0.25); H.hurt(0.03); return t('Moving keeps you alive, barely.', 0); })] }));
  D('home', c => c.p.home < 0 ? 4 : 0, c => ({ icon: '🏚️', title: 'No home of your own', text: 'You have no roof. A home would mean safety, sleep and a place for a family.', days: 2, options: [
    O('Gather materials and build', `needs wood ${Civ().COST[H.era()][0]}, stone ${Civ().COST[H.era()][1]}`, () => { const w = W(), p = Peasant.p, cost = Civ().COST[Math.min(H.era(), Civ().COST.length - 1)]; if (p.w >= cost[0] && p.s >= cost[1]) { w.tryBuild(p, Civ().ERAS[w.era]); if (p.home >= 0) { H.story('built a home'); return t('You raise the walls with your own hands. Home at last!', 1); } return t('The ground here is unsuitable; you must move.', -1); } H.hunger(0.05); H.tire(0.15); const a = rnd() < 0.5 ? (p.w += 2, 'wood') : (p.s += 2, 'stone'); return t(`You spend the day collecting ${a}. Not enough yet.`, 0); }),
    O('Ask for a spare bed', 'a kind house might share', () => { const w = W(), p = Peasant.p; const hs = w.buildings.filter(b => b.type === 'house' && b.nation === p.nation && b.occ < Civ().CAP[b.tier]); if (hs.length && H.roll(0.4 + 0.4 * p.rep)) { const b = hs[0]; p.home = b.id; b.occ++; H.goTo(b.x, b.y, 'your new home'); return t('A family takes you in.', 1); } return t('Every house is full or wary of strangers.', -1); }),
    O('Keep sleeping rough', 'hardens you, wears you down', () => { H.tire(0.1); H.mood(-0.05, 0.05); return t('Another night under the stars.', -1); })] }));
  // --- work
  D('jobless', c => !c.p.job && c.p.ageT > 16 * Civ().YEAR ? 5 : 0, c => { const era = H.era(), w = W(), n = [['farmer', 'Farmer', 'steady food and a little coin', true], ['hunter', 'Hunter', 'dangerous, rewarding', era >= 0], ['woodcutter', 'Woodcutter', 'timber for homes and fires', true], ['builder', 'Builder', 'raises houses', era >= 1], ['miner', 'Miner', 'stone and ore, deadly work', w.count('mine') > 0 || era >= 2], ['merchant', 'Merchant', 'coin from trade', H.can('market')], ['teacher', 'Teacher', 'needs a school', w.count('school') > 0], ['smith', 'Smith', 'needs a smithy', w.count('smithy') > 0], ['sailor', 'Sailor', 'needs a port', w.count('port') > 0]].filter(x => x[3]); const offers = n.sort(() => rnd() - 0.5).slice(0, 3);
    return { icon: '🛠️', title: 'Work', text: 'You have no trade. A few people are looking for hands. What will you be?', days: 2, options: offers.map(([id, name, hint]) => O(name, hint, () => { Peasant.p.job = id; H.story(`became a ${id}`); return t(`You are now a ${id}. Wages are paid from the treasury every day.`, 1); })).concat([O('Stay free', 'no wages, no boss', () => t('You take your chances without a master.', 0))]) }; });
  D('workday', c => c.p.job ? 6 : 0, c => { const j = c.p.job, [title, verb] = J[j] || ['You work', 'toil']; return { icon: '⚒️', title, text: `${title}: you ${verb} again today. Fatigue ${pc(c.p.fatigue)}, stress ${pc(c.p.stress)}.`, days: 2, options: [
    O('Work hard', 'more pay and output, tires you', () => { const p = Peasant.p; let msg = ''; H.tire(0.18); H.coin(1.2); if (j === 'farmer') { const a = H.forage(1.4); msg = `the harvest yields ${a.toFixed(1)} food`; } else if (j === 'woodcutter') { p.w = Math.min(14, p.w + 2.5); msg = 'you stack 2.5 timber'; if (rnd() < Civ().riskOf(W(), p, 'chop').rate * 14) { H.hurt(0.12); msg += ' (a falling branch hurts you)'; } } else if (j === 'miner') { p.s = Math.min(14, p.s + 2.5); msg = 'you haul out 2.5 stone'; if (rnd() < Civ().riskOf(W(), p, 'mine').rate * 14) { H.hurt(0.2); msg += ' (a rockfall catches your arm)'; } } else if (j === 'hunter') { H.feed(H.roll(0.6, 'str') ? 3 : 0.5); msg = 'you track game'; } else msg = 'the day passes in honest labour'; H.rep(0.01); return t(`${msg}. A hard day, a fair wage.`, 1); }),
    O('Take it easy', 'steady, fewer rewards', () => { H.tire(0.07); H.coin(0.6); H.mood(0.02); return t('You pace yourself. The boss grumbles but pays.', 0); }),
    O('Slip away early', 'rest, but pay is docked', () => { H.rest(0.15); H.mood(0.04); H.rep(-0.02); H.coin(0.2); return t('You nap in the shade while others work.', -1); }),
    O('Ask for a raise', 'might offend the boss', () => { if (H.roll(0.3 + 0.2 * Peasant.p.rep, 'social')) { H.coin(2); H.mood(0.05); return t('The boss grudgingly agrees to a bonus.', 1); } H.rep(-0.03); H.mood(-0.05, 0.05); return t('"Know your place," comes the answer.', -1); })] }; });
  D('quit_job', c => c.p.job && c.p.stress > 0.6 ? 3 : 0, c => ({ icon: '😤', title: 'Enough of this', text: `The work wears on you (stress ${pc(c.p.stress)}). A friend says there might be something better.`, days: 2, options: [
    O('Quit and look around', 'lose pay for now', () => { Peasant.p.job = null; H.mood(0.1, -0.15); H.story('quit their job'); return t('You walk out into the morning air, free and uncertain.', 0); }),
    O('Stay and endure', 'stress stays high', () => { H.mood(-0.04, 0.04); return t('You grit your teeth.', -1); }),
    O('Talk to the boss', 'a chance things improve', () => { if (H.roll(0.5, 'social')) { H.mood(0.06, -0.12); return t('The boss eases your load.', 1); } return t('The boss shrugs.', -1); })] }));
  D('apprentice', c => c.p.job && c.p.tr.int > 0.95 ? 2 : 0, c => ({ icon: '📚', title: 'A chance to learn', text: 'An old craftsman offers to teach you a better way of doing your work, if you give up some evenings.', days: 3, options: [
    O('Take lessons', 'smarter, slower days', () => { Peasant.p.tr.int = Math.min(1.4, Peasant.p.tr.int + 0.03); H.tire(0.12); W().K += 1.5; return t('Your hands learn what your head already guessed.', 1); }),
    O('Decline politely', 'no change', () => t('There is too much to do already.', 0))] }));
  // --- emotions
  D('lonely', c => c.p.joy < 0.4 && H.friends() < 3 ? 5 : 0, c => ({ icon: '🫂', title: 'Lonely', text: 'The days feel grey. You have few people to talk to.', days: 2, options: [
    O('Seek out company', 'meet someone new', () => { const o = pick(H.near(10).concat([null])); if (!o) return t('The paths are empty today.', -1); H.bond(o, 0.18); H.mood(0.1, -0.05); return t(`You spend the evening with ${o.name}.`, 1); }),
    H.nearestBuilding('tavern') ? O('Go to the tavern', 'warm, crowded, costs a coin', () => { H.coin(-0.5); H.mood(0.14, -0.1); for (const o of H.near(8).slice(0, 3)) H.bond(o, 0.08); return t('Songs and stories carry you through the night.', 1); }) : null,
    H.nearestBuilding('temple') ? O('Pray at the temple', 'peace of mind', () => { H.mood(0.1, -0.15); return t('A hush settles over you.', 1); }) : null,
    O('Keep to yourself', 'nothing changes', () => { H.mood(-0.04); return t('You turn inward.', -1); })].filter(Boolean) }));
  D('stress', c => c.p.stress > 0.65 ? 5 : 0, c => ({ icon: '😰', title: 'Overwhelmed', text: `Worry knots your chest (stress ${pc(c.p.stress)}).`, days: 2, options: [
    O('Rest properly', 'recover', () => { H.rest(0.3); H.mood(0.06, -0.2); return t('You sleep without dreams.', 1); }),
    O('Confide in a friend', 'a burden shared', () => { const f = H.friend(); if (f) { H.bond(f, 0.1); H.mood(0.08, -0.25); return t(`${f.name} listens and says little, which is what you needed.`, 1); } H.mood(-0.02); return t('There is nobody to tell.', -1); }),
    O('Drown it in drink', 'quick relief, a worse tomorrow', () => { H.mood(0.12, -0.3); H.tire(0.1); H.coin(-0.3); if (rnd() < 0.25) { H.hurt(0.05); return t('You wake in a ditch with a thick head.', -1); } return t('The world goes soft and far away.', 0); })] }));
  D('anger', c => c.p.anger > 0.5 ? 4 : 0, c => ({ icon: '😠', title: 'Anger', text: 'Someone wronged you and your blood is up.', days: 1, options: [
    O('Let it go', 'calm, slowly', () => { Peasant.p.anger = clamp(Peasant.p.anger - 0.3, 0, 1); H.mood(0.03); H.rep(0.02); return t('You breathe, and the anger drains away.', 1); }),
    O('Confront them', 'might end in a fight', () => { const o = pick(H.near(8).concat([null])); if (!o) return t('They are nowhere to be found.', 0); if (H.roll(0.5, 'brave')) { H.bond(o, -0.1); Peasant.p.anger = 0; H.rep(0.03); return t(`${o.name} backs down, shaken.`, 1); } H.hurt(0.12); H.bond(o, -0.25); Peasant.p.anger = clamp(Peasant.p.anger - 0.2, 0, 1); return t(`${o.name} hits back. You both walk away bleeding.`, -1); }),
    O('Take it out on your work', 'productive rage', () => { H.tire(0.15); Peasant.p.anger = clamp(Peasant.p.anger - 0.35, 0, 1); H.coin(0.5); return t('You pour the fury into labour.', 1); })] }));
  D('grief', c => c.p.grief > 0 ? 5 : 0, c => ({ icon: '🕯️', title: 'Mourning', text: 'You carry the weight of someone you lost.', days: 3, options: [
    O('Hold a remembrance', 'bring people together', () => { H.mood(0.05, -0.12); for (const o of H.near(8).slice(0, 4)) H.bond(o, 0.08); Peasant.p.grief = Math.max(0, Peasant.p.grief - 120); return t('Stories of the lost are told by the fire.', 1); }),
    O('Throw yourself into work', 'distraction', () => { H.tire(0.15); Peasant.p.grief = Math.max(0, Peasant.p.grief - 60); H.coin(0.4); return t('Work blunts the edge.', 0); }),
    O('Withdraw', 'grief lingers', () => { H.mood(-0.06, 0.06); return t('The days blur.', -1); })] }));
  // --- family
  D('courtship', c => c.p.ageT > 16 * Civ().YEAR && c.p.ageT < 40 * Civ().YEAR && !(c.p.partner && c.p.partner.alive) ? 3 : 0, c => { const cands = H.near(12).filter(o => o.female !== c.p.female && o.ageT > 15 * Civ().YEAR && o.ageT < 45 * Civ().YEAR && !(o.partner && o.partner.alive)); const o = cands[0]; return o ? { icon: '💞', title: 'Someone catches your eye', text: `${o.name} (${Math.round(o.ageT / Civ().YEAR)}) is nearby. ${(c.p.bonds.get(o.id) || 0) > 0.2 ? 'You already get along.' : 'You barely know each other.'}`, days: 2, options: [
    O('Court them', 'depends on charm and standing', () => { const lik = (c.p.bonds.get(o.id) || 0) + 0.3 * c.p.rep + 0.15 * (c.p.coin > 10 ? 1 : 0); if (H.roll(0.3 + lik, 'social')) { H.bond(o, 0.35); c.w.bond(c.p, o, 0.3); c.p.partner = o; o.partner = c.p; c.w.couples++; H.mood(0.2); H.story(`partnered with ${o.name}`); return t(`${o.name} says yes. You are a pair.`, 1); } H.bond(o, 0.05); H.mood(-0.08); return t('A polite no. Perhaps another day.', -1); }),
    O('Just be friendly', 'low risk', () => { H.bond(o, 0.12); H.mood(0.04); return t('A pleasant chat.', 1); }),
    O('Walk on', 'nothing happens', () => t('You nod and continue.', 0))] } : null; });
  D('family_time', c => c.p.partner && c.p.partner.alive && c.p.ageT < 48 * Civ().YEAR ? 3 : 0, c => { const par = c.p.partner, mom = c.p.female ? c.p : par, dad = c.p.female ? par : c.p, can = !mom.preg && mom.ageT < 45 * Civ().YEAR && mom.energy > 0.3 && c.w.people.length < c.w.popCap; return { icon: '🏡', title: `A quiet evening with ${par.name}`, text: `Your bond is ${pc(clamp(c.p.bonds.get(par.id) || 0, 0, 1))}. ${mom.preg ? `${mom.name} is with child.` : ''}`, days: 2, options: [
    O('Spend time together', 'strengthens the bond', () => { H.bond(par, 0.12); H.mood(0.1, -0.1); return t(`${par.name} smiles. It is enough.`, 1); }),
    can ? O('Try for a child', 'a new life, new needs', () => { if (H.roll(0.55)) { mom.preg = 70; mom.dadRef = dad; mom.cd = 260; H.bond(par, 0.1); H.mood(0.12); H.story('is expecting a child'); return t('A child is on the way! Hold on to your food stores.', 1); } H.bond(par, 0.05); return t('Not this time.', 0); }) : null,
    O('Argue about money', 'let it out', () => { H.bond(par, -0.08); H.mood(-0.04, 0.06); return t('Harsh words are said and half-meant.', -1); }),
    c.p.f >= 1.5 ? O(`Give ${par.name} your food`, 'costs food, earns love', () => { H.feed(-1); par.hunger = clamp(par.hunger - 0.3, 0, 1); H.bond(par, 0.15); return t(`${par.name} eats and holds your hand.`, 1); }) : null].filter(Boolean) }; });
  D('child_needs', c => H.kids().some(k => k.ageT < 10 * Civ().YEAR && k.hunger > 0.4) ? 6 : 0, c => { const k = H.kids().filter(x => x.ageT < 10 * Civ().YEAR).sort((a, b) => b.hunger - a.hunger)[0]; return { icon: '👶', title: `${k.name} is hungry`, text: `Your child is ${pc(k.hunger)} hungry. You have ${c.p.f.toFixed(1)} food.`, days: 1, options: [
    c.p.f >= 1 ? O('Feed your child', 'costs food', () => { H.feed(-1); k.hunger = clamp(k.hunger - 0.4, 0, 1); H.bond(k, 0.1); H.mood(0.05); return t(`${k.name} eats, and you feel the world steady.`, 1); }) : null,
    O('Go out to find food', 'forage or work for it', () => { const a = H.forage(1.2); H.tire(0.1); if (a > 0.5) { H.feed(-0); return t(`You gather ${a.toFixed(1)} food for tonight.`, 1); } return t('You find little.', -1); }),
    O('Ask the village', 'neighbours may help', () => { const f = H.friend(); if (f && f.f >= 1 && H.roll(0.4 + 0.4 * c.p.rep, 'social')) { f.f -= 1; k.hunger = clamp(k.hunger - 0.4, 0, 1); H.bond(f, 0.08); return t(`${f.name} spares some food for the child.`, 1); } H.rep(-0.02); return t('Few have anything to spare.', -1); })].filter(Boolean) }; });
  // --- health
  D('sick', c => c.p.sick > 0.25 ? 6 : 0, c => ({ icon: '🤒', title: 'Fever', text: `You are ill (${pc(c.p.sick)}). ${W().medicine > 0.1 ? 'Medicine exists in this age.' : 'Healers know only herbs.'}`, days: 2, options: [
    O('Rest at home', 'slow, safe', () => { H.rest(0.25); Peasant.p.sick = Math.max(0, Peasant.p.sick - 0.12 * (1 + W().medicine)); return t('You sweat it out under blankets.', 1); }),
    H.nearestBuilding('hospital') ? O('Go to the hospital', 'costs a coin, best chance', () => { H.coin(-1); Peasant.p.sick = Math.max(0, Peasant.p.sick - 0.4); Peasant.p.injury = Math.max(0, Peasant.p.injury - 0.2); return t('The healers tend you with skill.', 1); }) : O('Find a healer with herbs', '50% to help', () => { if (H.roll(0.5, 'int')) { Peasant.p.sick = Math.max(0, Peasant.p.sick - 0.25); return t('The bitter tea does its work.', 1); } return t('The herbs do little.', -1); }),
    O('Push on regardless', 'you may spread it', () => { Peasant.p.sick = Math.min(1, Peasant.p.sick + 0.04); H.tire(0.1); H.coin(0.6); return t('Work does not wait for the sick.', -1); })] }));
  D('injured', c => c.p.injury > 0.3 ? 4 : 0, c => ({ icon: '🩹', title: 'Wounded', text: `Your injury hurts (${pc(c.p.injury)}).`, days: 2, options: [
    O('Rest the limb', 'heals over time', () => { H.rest(0.2); Peasant.p.injury = Math.max(0, Peasant.p.injury - 0.15); return t('The pain eases a little.', 1); }),
    H.nearestBuilding('hospital') ? O('See the healers', 'costs a coin', () => { H.coin(-1); Peasant.p.injury = Math.max(0, Peasant.p.injury - 0.4); return t('Clean bandages and honest care.', 1); }) : null,
    O('Ignore it', 'might worsen', () => { Peasant.p.injury = Math.min(1, Peasant.p.injury + 0.05); H.coin(0.5); return t('You limp through the day.', -1); })].filter(Boolean) }));
  D('plague', c => W().outbreaks.some(o => o.id > 0 && o.infected - o.recovered - o.dead > 3) && c.p.sick < 0.2 ? 4 : 0, c => ({ icon: '☣️', title: 'The sickness spreads', text: 'People are falling ill around you. Fear travels faster than the fever.', days: 2, options: [
    O('Flee to the hills', 'lose work, escape contagion', () => { H.tire(0.15); H.hunger(0.1); if (H.roll(0.8)) return t('You wait it out in a shepherd’s hut and stay well.', 1); H.sick(0.4); return t('You carried it with you.', -1); }),
    O('Tend the sick', 'risky, honourable', () => { H.rep(0.12); H.mood(0.05, 0.1); if (H.roll(0.45, 'brave')) { H.story('nursed the sick'); Peasant.stats.healed = (Peasant.stats.healed || 0) + 3; return t('You nurse neighbours through the worst of it.', 1); } H.sick(0.6); Peasant.stats.healed = (Peasant.stats.healed || 0) + 1; return t('You help, and the fever finds you too.', -1); }),
    O('Shut your door', 'safer, selfish', () => { H.rep(-0.03); H.mood(-0.04, 0.05); if (H.roll(0.7)) return t('You stay well behind a barred door.', 0); H.sick(0.4); return t('The sickness comes under the door.', -1); })] }));
  // --- society
  D('tax', c => c.w.can.market && c.p.coin > 2 && rnd() < 0.5 ? 2 : 0, c => { const n = c.nat; return { icon: '🧾', title: 'The tax collector', text: `Taxes are ${pc(n.tax)} of what you hold. The collector stands at your door with a ledger.`, days: 1, options: [
    O('Pay in full', `lose ${(c.p.coin * n.tax * 2).toFixed(1)} coin`, () => { const d = c.p.coin * n.tax * 2; H.coin(-d); n.treasury += d; H.rep(0.02); return t('The collector nods and moves on.', 0); }),
    O('Hide some coin', 'risk a fine', () => { if (H.roll(0.5, 'int')) { return t('He never finds your hiding place.', 1); } const d = c.p.coin * n.tax * 4; H.coin(-d); n.treasury += d; H.rep(-0.1); return t('He finds it, and fines you double.', -1); }),
    O('Argue the rate is unfair', 'others may join in', () => { H.mood(0.02); H.rep(c.nat.opinion < 0.45 ? 0.08 : -0.05); n.unrest = clamp(n.unrest + 0.03, 0, 1.5); return t(c.nat.opinion < 0.45 ? 'Neighbours cheer you on.' : 'Nobody backs you; you pay with a scowl.', c.nat.opinion < 0.45 ? 1 : -1); })] }; });
  D('draft', c => H.atWar() && c.p.ageT > 17 * Civ().YEAR && c.p.ageT < 45 * Civ().YEAR && !c.p.soldier ? 4 : 0, c => ({ icon: '⚔️', title: 'The call to arms', text: `${c.nat.name} is at war. Recruiters are taking young adults for the army.`, days: 2, options: [
    O('Enlist', 'serve and risk your life', () => { Peasant.p.soldier = true; H.rep(0.1); H.coin(2); H.story('enlisted in the army'); if (H.roll(0.15)) { H.hurt(0.25); Peasant.p.injury = 0.5; return t('You fight in a skirmish and come out wounded but proud.', 0); } return t('You drill and stand watch. Pay is decent.', 1); }),
    O('Hide until it passes', 'might be named a deserter', () => { H.mood(-0.05, 0.1); if (H.roll(0.6, 'int')) return t('The recruiters give up on your village.', 0); Peasant.p.wanted = 200; H.rep(-0.12); return t('They find you and mark you a coward.', -1); }),
    Peasant.p.coin >= 3 ? O('Bribe the recruiter', 'costs 3 coin', () => { H.coin(-3); return t('He writes down someone else’s name.', 0); }) : null].filter(Boolean) }));
  D('theft_witness', c => c.w.crimes > 2 && rnd() < 0.6 ? 2 : 0, c => ({ icon: '🕵️', title: 'You saw a theft', text: 'In the market, a man’s purse vanishes into a stranger’s coat. Nobody else noticed.', days: 1, options: [
    O('Shout and give chase', 'brave, a little risky', () => { if (H.roll(0.55, 'brave')) { H.rep(0.1); H.coin(0.5); return t('The thief is caught. The victim thanks you with a coin.', 1); } H.hurt(0.08); return t('The thief shoves you into a cart and is gone.', -1); }),
    O('Quietly tell the watch', 'safe, small credit', () => { H.rep(0.04); return t('The watch will look into it.', 1); }),
    O('Look away', 'none of your business', () => { H.rep(-0.01); return t('You mind your own affairs.', 0); }),
    O('Ask for a cut', 'dishonest', () => { if (H.roll(0.5, 'int')) { H.coin(1.5); H.rep(-0.08); return t('The thief slips you a coin for your silence.', 0); } H.rep(-0.15); return t('The thief laughs at you; word gets around.', -1); })] }));
  D('festival', c => rnd() < 0.5 && H.era() >= 0 ? 2 : 0, c => ({ icon: '🎉', title: 'A festival', text: 'Drums and laughter drift over the village. Everyone is invited.', days: 1, options: [
    O('Join in', 'costs some food', () => { H.feed(-0.5); H.mood(0.18, -0.12); for (const o of H.near(8).slice(0, 4)) H.bond(o, 0.07); return t('You dance until your legs give out.', 1); }),
    O('Work through it', 'gain coin, lose joy', () => { H.coin(1); H.mood(-0.03); return t('Others’ fun is your opportunity.', 0); }),
    O('Watch from the side', 'a little rest', () => { H.rest(0.1); H.mood(0.05); return t('You enjoy it from a distance.', 1); })] }));
  D('wolf', c => c.p.shel ? 0 : 2, c => ({ icon: '🐺', title: 'Eyes in the dark', text: 'Something circles at the edge of the firelight. Wolves.', days: 1, options: [
    O('Stand and fight', 'brave and strong', () => { if (H.roll(0.5, 'str')) { H.rep(0.06); H.mood(0.05); return t('You drive them off with a burning brand.', 1); } H.hurt(0.2); Peasant.p.injury = Math.min(1, Peasant.p.injury + 0.35); return t('They tear at you before slinking away.', -1); }),
    O('Climb a tree', 'safe but cold', () => { H.tire(0.1); H.mood(-0.04, 0.08); return t('You spend the night in the branches.', 0); }),
    O('Run for the village', 'a gamble', () => { if (H.roll(0.6)) return t('You reach the houses with your heart hammering.', 0); H.hurt(0.15); return t('A wolf catches your leg.', -1); })] }));
  D('stranger', c => rnd() < 0.5 ? 2 : 0, c => ({ icon: '🧳', title: 'A stranger on the road', text: 'A traveller with a heavy pack stops to rest by your fire and offers to trade stories or goods.', days: 1, options: [
    O('Trade stories', 'knowledge for everyone', () => { W().K += 4; H.mood(0.06); H.rep(0.02); return t('The stranger knows of faraway places and strange tools.', 1); }),
    O('Trade goods', 'wood for coin', () => { if (Peasant.p.w >= 2) { Peasant.p.w -= 2; H.coin(2); return t('A fair swap.', 1); } return t('You have little to trade.', 0); }),
    O('Rob them', 'dishonest and dangerous', () => { if (H.roll(0.45, 'str')) { H.coin(4); H.feed(2); H.rep(-0.2); Peasant.p.wanted = 300; return t('You take what they carry. Word will spread.', -1); } H.hurt(0.2); H.rep(-0.1); return t('The stranger fights back hard.', -1); }),
    O('Send them away', 'nothing gained', () => t('You wave them on.', 0))] }));
  D('disaster', c => c.w.drought > 0 ? 3 : 0, c => ({ icon: '🌵', title: 'Drought', text: 'The rains have failed. Fields crack and tempers fray.', days: 2, options: [
    O('Ration what you have', 'eat less, last longer', () => { H.hunger(0.08); H.mood(-0.03); Peasant.p.f *= 1.05; return t('You tighten your belt.', 0); }),
    O('Dig for water, tend the roots', 'work to save the crop', () => { H.tire(0.2); const a = H.forage(0.8); return t(`You coax ${a.toFixed(1)} food from stubborn soil.`, 0); }),
    O('Pray for rain', 'calms you, nothing else', () => { H.mood(0.05, -0.1); return t('The sky stays blue and hard.', 0); })] }));
  D('settlers', c => (c.w.ships || []).some(s => s.nation === c.p.nation && s.state === 'idle') && c.p.ageT > 17 * Civ().YEAR && c.p.ageT < 40 * Civ().YEAR && !c.p.overseas && c.w.people.filter(p => p.aboard).length === 0 ? 2 : 0, c => ({ icon: '⛵', title: 'Settlers wanted', text: `${c.nat.name} is sending a ship to found a colony across the sea. They need brave volunteers. The voyage is dangerous, the land is free.`, days: 3, options: [
    O('Volunteer', 'storms may sink the ship', () => { const w = c.w, nat = c.nat, ship = (w.ships || []).find(s => s.nation === nat.id && s.state === 'idle'); const port = w.dockOf(nat); const trip = port && w.colonySite(nat, port); if (!ship || !trip) return t('The expedition is cancelled: no safe landing was found.', 0); Peasant.p.aboard = ship.id; Peasant.p.home = -1; ship.aboard = [Peasant.p.id]; Object.assign(ship, { state: 'colony', path: trip.path, i: 0, site: trip.site, kind: 'colony' }); Peasant.p.overseas = true; Peasant.p.f = Math.min(14, Peasant.p.f + 6); H.story('sailed to found a colony'); return t('You board the ship and watch the shore shrink. A new life awaits, or the sea.', 1); }),
    O('Stay home', 'safe and known', () => t('You wave them off from the quay.', 0))] }));
  D('council', c => c.p.rep > 0.65 && H.friends() >= 2 && !c.p.office ? 2 : 0, c => ({ icon: '🏛️', title: 'The council asks', text: 'People respect you. The elders ask whether you would stand for a place of leadership.', days: 2, options: [
    O('Stand for election', 'depends on your standing', () => { const n = c.nat; if (H.roll(0.12 + 0.35 * Peasant.p.rep + 0.15 * (H.friends() > 4 ? 1 : 0))) { c.w.setRuler(n, Peasant.p, 'election'); H.story('was chosen to lead'); return t(`You are now ${c.w.rulerLabel(n)}!`, 1); } H.mood(-0.06); return t('Another is chosen. You are thanked for standing.', 0); }),
    O('Decline', 'stay out of politics', () => { H.mood(0.02); return t('Leadership is a burden you do not want.', 0); })] }));
  D('treasure', c => rnd() < 0.5 ? 1 : 0, c => ({ icon: '💰', title: 'Something glints in the dirt', text: 'Turning the soil you find a small pouch of old coins.', days: 1, options: [
    O('Keep it', 'finders keepers', () => { H.coin(5); H.rep(-0.01); return t('You pocket five coins.', 1); }),
    O('Hand it to the elders', 'honour above gold', () => { H.rep(0.12); H.mood(0.06); return t('The elders praise your honesty.', 1); })] }));
  D('quiet', c => 4, c => ({ icon: '🌤️', title: 'A quiet stretch', text: 'Nothing presses on you. A few days stretch ahead. How will you spend them?', days: 6, options: [
    O('Work and save', 'coin and food', () => { H.tire(0.2); H.coin(c.p.job ? 3 : 1); if (c.p.job === 'farmer' || !c.p.job) H.forage(2); H.feed(c.p.job ? 0.5 : 0); H.rep(0.02); return t('The days pass in steady effort.', 1); }),
    O('Rest and mend', 'health and calm', () => { H.rest(0.35); Peasant.p.health = clamp(Peasant.p.health + 0.1, 0, 1); H.mood(0.08, -0.15); return t('You recover your strength.', 1); }),
    O('Socialise', 'friends and joy', () => { for (const o of H.near(10).slice(0, 5)) H.bond(o, 0.07); H.mood(0.1, -0.06); H.hunger(0.05); return t('You visit, share news and make plans.', 1); }),
    O('Explore the countryside', 'who knows what you will find', () => { H.tire(0.12); const r = rnd(); if (r < 0.25) { H.feed(2); return t('You find a grove heavy with fruit.', 1); } if (r < 0.4) { W().K += 3; return t('You discover a rock shelter with old paintings.', 1); } if (r < 0.5) { H.hurt(0.1); return t('You slip on a ridge and bruise yourself.', -1); } H.mood(0.05); return t('A pleasant walk.', 0); })] }));

  // ---------------------------------------------------------------- destiny
  const DESTINIES = [
    { id: 'elder', name: 'Village Elder', text: 'Live to 50, respected (reputation 75%) with at least 3 friends.', prog: c => Math.min(1, (c.age / 50 + Math.min(1, c.p.rep / 0.75) + Math.min(1, c.friends / 3)) / 3), done: c => c.age >= 50 && c.p.rep >= 0.75 && c.friends >= 3 },
    { id: 'family', name: 'A Full House', text: 'Raise three children to adulthood.', prog: c => Math.min(1, c.grown / 3), done: c => c.grown >= 3 },
    { id: 'rich', name: 'Fortune', text: 'Save 100 coins.', prog: c => Math.min(1, c.p.coin / 100), done: c => c.p.coin >= 100 },
    { id: 'survivor', name: 'Survivor', text: 'Live to the age of 55.', prog: c => Math.min(1, c.age / 55), done: c => c.age >= 55 },
    { id: 'builder', name: 'Builder', text: 'Build your own home and three more buildings.', prog: c => Math.min(1, (c.p.builtN) / 4), done: c => c.p.builtN >= 4 },
    { id: 'healer', name: 'The Healer', text: 'Nurse the sick: tend 8 patients through plague, work and service.', prog: c => Math.min(1, (Peasant.stats.healed || 0) / 8 + (c.p.job === 'doctor' ? 0.25 : 0)), done: c => (Peasant.stats.healed || 0) >= 8 },
    { id: 'leader', name: 'Chosen to Lead', text: 'Win the trust of your people and become their ruler.', prog: c => c.p.office ? 1 : Math.min(0.9, c.p.rep), done: c => !!c.p.office },
    { id: 'settler', name: 'First Across the Sea', text: 'Sail with settlers and live five years in the new colony.', prog: c => c.p.overseas ? Math.min(1, (c.w.year - (Peasant.sailYear || c.w.year)) / 5 + 0.2) : 0, done: c => c.p.overseas && Peasant.sailYear && c.w.year - Peasant.sailYear >= 5 },
  ];
  function dctx() { const w = W(), p = Peasant.p, yr = Civ().YEAR; return { w, p, nat: w.nat(p), age: Math.floor(p.ageT / yr), friends: H.friends(), grown: H.kids().filter(k => k.ageT >= 14 * yr).length, year: w.year }; }

  // ---------------------------------------------------------------- flow
  Peasant.start = (opts = {}) => {
    const a = A(), d = DIFF[opts.difficulty] || DIFF.normal, seed = 1 + Math.floor(Math.random() * 99999), types = ['continents', 'pangaea', 'twin', 'lakes', 'islands'];
    Peasant.opts = opts; a.newWorld({ seed, mapType: types[Math.floor(Math.random() * types.length)], nations: 3, size: 'small', extra: Object.assign({ startK: opts.startK || 0 }, d), scenario: 'balanced' });
    const w = W(); w.opts.noEvents = false; for (let i = 0; i < 120 * 7; i++) w.step();
    const cands = w.people.filter(p => p.alive && p.ageT > 17 * Civ().YEAR && p.ageT < 27 * Civ().YEAR), p = (cands.length ? cands : w.people.filter(q => q.ageT > 14 * Civ().YEAR))[Math.floor(w.R() * Math.max(1, cands.length || 1)) % Math.max(1, (cands.length || w.people.length))] || w.people[0];
    Object.assign(Peasant, { active: true, phase: 'prompt', p, day: 1, log: [], cool: {}, stats: { healed: 0 }, card: null, adv: null, over: null, sailYear: null, goalLog: null });
    p.player = true; p.job = p.job || null; p.act = 0; p.hunger = Math.min(p.hunger, 0.35); p.wanted = 0; p.destinyAt = w.tick; Peasant.destiny = DESTINIES[Math.floor(w.R() * DESTINIES.length)];
    if (Peasant.destiny.id === 'settler' && !w.can.port && !w.invSet.has('canoe')) Peasant.destiny = DESTINIES[3];
    w.playerTick = Peasant.bodyTick; document.body.classList.add('mode-peasant'); A().S.speedIdx = 8; A().UIMap.focus(p.x, p.y, 17); A().UIMap.layer = 'terrain'; w.liveNations().forEach(n => { n.player = false; });
    Peasant.note(`You are ${p.name}, a ${Math.round(p.ageT / Civ().YEAR)}-year-old in ${w.nat(p).name}. Your destiny: ${Peasant.destiny.name}.`); Peasant.next(); Peasant.render();
  };
  Peasant.stop = () => { if (Peasant.p) Peasant.p.player = false; Peasant.active = false; Peasant.phase = 'off'; document.body.classList.remove('mode-peasant'); const ui = $('peasantUI'); if (ui) ui.innerHTML = ''; };
  Peasant.note = text => { Peasant.log.unshift({ day: Peasant.day, text }); if (Peasant.log.length > 60) Peasant.log.pop(); };
  // what the body does between decisions: sleep at night, walk to wherever you decided to go, eat if starving
  Peasant.bodyTick = p => {
    const w = W(); p.act = w.night ? Civ().A.rest : 0; if (p.hunger > 0.9 && p.f >= 1) { p.f -= 1; p.hunger = Math.max(0, p.hunger - 0.35); w.eaten++; }
    if (p.goal) { const dx = p.goal.x - p.x, dy = p.goal.y - p.y, d = Math.hypot(dx, dy); if (d < 1.2 || w.tick - p.goal.t0 > 80) { Peasant.goalLog = p.goal.label ? (d < 1.2 ? `You arrive at ${p.goal.label}.` : `You are still on the road to ${p.goal.label}.`) : null; p.goal = null; } else w.moveTo(p, dx / d * 0.8, dy / d * 0.8); }
  };
  Peasant.pickPrompt = () => {
    const w = W(), c = dctx(), choices = []; let total = 0;
    for (const d of DECK) { const wt = d.weight(c); if (wt <= 0) continue; if ((Peasant.cool[d.id] || -99) > Peasant.day - 3 && wt < 8) continue; choices.push([d, wt]); total += wt; }
    let r = rnd() * total, pickd = choices[0] && choices[0][0]; for (const [d, wt] of choices) { r -= wt; if (r <= 0) { pickd = d; break; } }
    if (!pickd) pickd = DECK.find(d => d.id === 'quiet'); let card = null; for (let tries = 0; tries < 5 && !card; tries++) { card = pickd.build(c); if (!card) pickd = DECK.find(d => d.id === 'quiet'); } Peasant.cool[pickd.id] = Peasant.day; card.id = pickd.id; void w; return card;
  };
  Peasant.next = () => { if (!Peasant.p.alive) return Peasant.die(); Peasant.card = Peasant.pickPrompt(); Peasant.phase = 'prompt'; Peasant.render(); };
  Peasant.choose = i => {
    if (Peasant.phase !== 'prompt' || !Peasant.card) return; const opt = Peasant.card.options[i]; if (!opt) return; const c = dctx(), p = Peasant.p, before = { h: p.hunger, hp: p.health, j: p.joy, st: p.stress, co: p.coin, f: p.f };
    let res; try { res = opt.run(c); } catch (e) { res = t('Nothing comes of it.', 0); } res = res || t('', 0);
    const d = { hunger: p.hunger - before.h, health: p.health - before.hp, joy: p.joy - before.j, stress: p.stress - before.st, coin: p.coin - before.co, food: p.f - before.f };
    Peasant.result = { title: Peasant.card.title, icon: Peasant.card.icon, choice: opt.k, text: res.text, good: res.good, d }; Peasant.note(`${Peasant.card.title}: ${opt.k}. ${res.text}`);
    if (Peasant.p.overseas && Peasant.p.aboard && !Peasant.sailYear) Peasant.sailYear = W().year; Peasant.pendingDays = Peasant.card.days || 1; Peasant.phase = 'outcome'; Peasant.render();
  };
  Peasant.continue = () => { if (Peasant.phase !== 'outcome') return; Peasant.adv = { ticks: Math.round((Peasant.pendingDays || 1) * Civ().TPD), done: 0 }; Peasant.phase = 'advance'; Peasant.render(); };
  Peasant.frame = (dt, t) => {
    const M = A().UIMap, p = Peasant.p, w = W(); if (!p) return;
    if (p.alive) { const k = 1 - Math.exp(-dt / 1000 * 3); M.cam.x += (p.x - M.cam.x) * k; M.cam.y += (p.y - M.cam.y) * k; M.cam.s += (Math.max(M.cam.s, 14) - M.cam.s) * 0.1; }
    if (Peasant.phase === 'advance' && Peasant.adv) { const n = Math.min(3, Peasant.adv.ticks - Peasant.adv.done); for (let i = 0; i < n; i++) { w.step(); if (!p.alive) break; } Peasant.adv.done += n; if (Peasant.adv.done >= Peasant.adv.ticks || !p.alive) Peasant.endDay(); }
    if (t - (Peasant.hudT || 0) > 160) { Peasant.hudT = t; Peasant.render(); }
  };
  Peasant.endDay = () => {
    const p = Peasant.p, w = W(); Peasant.day += Peasant.pendingDays || 1; if (Peasant.goalLog) { Peasant.note(Peasant.goalLog); Peasant.goalLog = null; }
    if (!p.alive) return Peasant.die(); const c = dctx(); if (!Peasant.destinyDone && Peasant.destiny.done(c)) { Peasant.destinyDone = true; Peasant.doneDay = Peasant.day; Peasant.note(`DESTINY FULFILLED: ${Peasant.destiny.name}!`); Peasant.banner = `Destiny fulfilled: ${Peasant.destiny.name}`; setTimeout(() => { Peasant.banner = null; Peasant.render(); }, 6000); }
    if (p.jail > 0) Peasant.note('You are in jail.'); void w; Peasant.next();
  };
  Peasant.score = () => { const c = dctx(), p = Peasant.p; return Math.round(Peasant.day * 1 + (Peasant.destinyDone ? 600 : 0) + p.coin * 0.5 + c.grown * 40 + p.rep * 120 + c.friends * 10); };
  Peasant.die = () => {
    const w = W(), p = Peasant.p, why = p.cause || (p.lastHit && p.lastHit.cause) || (p.hunger >= 1 ? 'starve' : p.sick > 0.2 ? 'disease' : p.ageT / Civ().YEAR > 50 ? 'age' : 'other'), det = (p.lastHit && p.lastHit.detail) || '';
    const words = { starve: 'starved', disease: 'died of sickness', cold: 'froze to death', age: 'died of old age', accident: 'died in an accident' + (det ? ` (${det})` : ''), violence: 'was killed', war: 'fell in battle', childbirth: 'died in childbirth', other: 'died' };
    Peasant.over = { age: Math.floor(p.ageT / Civ().YEAR), why: words[why] || 'died', days: Peasant.day, score: Peasant.score(), kids: H.kids().length, destiny: Peasant.destiny, done: !!Peasant.destinyDone, year: Math.floor(w.year) }; Peasant.phase = 'dead'; Peasant.render();
  };

  // ---------------------------------------------------------------- the screen
  const bar = (v, col, lbl) => `<div class="pz-m"><span>${lbl}</span><div class="pz-b"><i style="width:${Math.round(clamp(v, 0, 1) * 100)}%;background:${col}"></i></div></div>`;
  Peasant.render = () => {
    const ui = $('peasantUI'); if (!ui || !Peasant.active) return; const p = Peasant.p, w = W(); if (!p) return; const c = p.alive ? dctx() : null, face = !p.alive ? '💀' : p.hunger > 0.8 ? '😫' : p.sick > 0.3 ? '🤒' : p.stress > 0.7 ? '😰' : p.joy > 0.7 ? '😄' : p.joy < 0.3 ? '😞' : '🙂';
    const dest = Peasant.destiny, prog = c ? dest.prog(c) : 0, kids = H.kids(), era = Civ().ERAS[w.era].name;
    const left = `<div class="pz-left"><div class="pz-face">${face}</div><div class="pz-name">${p.name}</div><div class="pz-sub">${Math.floor(p.ageT / Civ().YEAR)} years · ${p.female ? 'woman' : 'man'} · ${p.job || 'no trade'}</div><div class="pz-sub">${w.nat(p).name} · ${era} · day ${Peasant.day}</div>
      ${bar(1 - p.hunger, '#ffb347', 'Fed')}${bar(p.energy * (1 - p.fatigue * 0.6), '#6ea0ff', 'Rest')}${bar(p.health, '#5dffa0', 'Health')}${bar(p.joy, '#ffd24a', 'Joy')}${bar(1 - p.stress, '#b98cff', 'Calm')}
      <div class="pz-inv"><span title="food">🍖 ${p.f.toFixed(1)}</span><span title="coin">🪙 ${p.coin.toFixed(1)}</span><span title="wood">🪵 ${p.w.toFixed(0)}</span><span title="stone">🪨 ${p.s.toFixed(0)}</span></div>
      <div class="pz-sub">${p.home >= 0 ? '🏠 has a home' : '⛺ no home'} · ${p.partner && p.partner.alive ? '💞 ' + p.partner.name : 'alone'} · ${kids.length} child${kids.length === 1 ? '' : 'ren'}${p.sick > 0.2 ? ' · 🤒 ill' : ''}${p.injury > 0.3 ? ' · 🩹 hurt' : ''}${p.wanted > 0 ? ' · 🚨 wanted' : ''}</div>
      <div class="pz-sub">Standing ${Math.round(p.rep * 100)}% · ${H.friends()} friends</div>
      <div class="pz-dest"><b>Destiny: ${dest.name}</b><div>${dest.text}</div><div class="pz-b"><i style="width:${Math.round(prog * 100)}%;background:#f0d78a"></i></div>${Peasant.destinyDone ? '<div class="pz-done">Fulfilled! Live on, or rest.</div>' : ''}</div></div>`;
    let card = '';
    if (Peasant.phase === 'prompt' && Peasant.card) { const k = Peasant.card; card = `<div class="pz-card"><div class="pz-h">${k.icon} ${k.title}<span>Day ${Peasant.day}</span></div><div class="pz-t">${k.text}</div><div class="pz-o">${k.options.map((o, i) => `<button class="pz-opt" data-i="${i}"><b>${i + 1}</b> ${o.k}<small>${o.hint}</small></button>`).join('')}</div></div>`; }
    else if (Peasant.phase === 'outcome' && Peasant.result) { const r = Peasant.result, ch = (v, lbl, inv) => Math.abs(v) < 0.005 ? '' : `<span class="${(v > 0) !== !!inv ? 'up' : 'dn'}">${lbl} ${v > 0 ? '+' : ''}${Math.abs(v) < 1 ? Math.round(v * 100) + '%' : v.toFixed(1)}</span>`; card = `<div class="pz-card ${r.good > 0 ? 'good' : r.good < 0 ? 'bad' : ''}"><div class="pz-h">${r.icon} ${r.title}<span>You chose: ${r.choice}</span></div><div class="pz-t">${r.text}</div><div class="pz-d">${ch(r.d.hunger, 'hunger', true)}${ch(r.d.health, 'health')}${ch(r.d.joy, 'joy')}${ch(r.d.stress, 'stress', true)}${ch(r.d.coin, 'coin')}${ch(r.d.food, 'food')}</div><div class="pz-o"><button class="pz-opt" data-go="1"><b>␣</b> Continue</button></div></div>`; }
    else if (Peasant.phase === 'advance') card = `<div class="pz-card thin"><div class="pz-h">⏳ Time passes…<span>Day ${Peasant.day}</span></div></div>`;
    else if (Peasant.phase === 'dead' && Peasant.over) { const o = Peasant.over; card = `<div class="pz-card over"><div class="pz-h">💀 ${p.name} ${o.why}</div><div class="pz-t">Aged ${o.age}, in year ${o.year}, after ${o.days} days of choices. ${o.done ? `You fulfilled your destiny: <b>${o.destiny.name}</b>.` : `You did not fulfil your destiny: <b>${o.destiny.name}</b>.`} ${o.kids ? `You leave ${o.kids} children.` : ''}</div><div class="pz-score">Score <b>${o.score}</b></div><div class="pz-o"><button class="pz-opt" data-again="1">Be born again</button><button class="pz-opt" data-menu="1">Main menu</button></div></div>`; }
    const journal = `<div class="pz-log"><div class="pz-lh">Journal</div>${Peasant.log.slice(0, 7).map(e => `<div><i>d${e.day}</i> ${e.text}</div>`).join('')}</div>`;
    const html = left + card + journal + (Peasant.banner ? `<div class="pz-banner">${Peasant.banner}</div>` : ''); if (ui.__h !== html) { ui.__h = html; ui.innerHTML = html; }
  };
  Peasant.init = () => {
    const ui = $('peasantUI'); ui.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.i !== undefined) Peasant.choose(+b.dataset.i); else if (b.dataset.go) Peasant.continue(); else if (b.dataset.again) Peasant.start(Peasant.opts); else if (b.dataset.menu) G.Menu.enter(true); });
    window.addEventListener('keydown', e => { if (!Peasant.active) return; if (Peasant.phase === 'prompt' && e.key >= '1' && e.key <= '9') Peasant.choose(+e.key - 1); else if (Peasant.phase === 'outcome' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); Peasant.continue(); } });
  };
  Peasant.deck = DECK; Peasant.destinies = DESTINIES;
  G.Peasant = Peasant; document.addEventListener('DOMContentLoaded', Peasant.init);
})(window);
