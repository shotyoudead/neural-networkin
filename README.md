# Neural Networkin

Evolve neural-network brains for game NPCs and AI, watch them live, and ship them. Three apps share one engine, with no build step and no dependencies. **Download or clone the whole folder** (the pages load `style.css` and `js/` from beside them), then open:

| App | File | What it is |
|---|---|---|
| **Lab** | `index.html` | Train NPC brains by neuroevolution: cases, goals and rewards, curriculum loops, voice, benchmarks, brain library, export |
| **Colony Keeper** | `game/index.html` | An example game: tend a colony of evolved NPCs and defend it from wolves |
| **Living World** | `world/index.html` | An Earth-like world where people with neural-network brains evolve from the Stone Age to the modern age |

## Lab (`index.html`)
- Cases: Forage, Cooperate, Evade, Flock, Scout, Lookout (voice), Survival, Hunted. Editable reward weights, curriculum loops / sequences / random mixes, presets.
- Neuroevolution: elitism, tournament selection, crossover, mutation (decay / adaptive / immigrants), multi-episode evaluation.
- Voice system: pitch, volume, two formants (the vowel space) and breath, heard through a 6-band cochlea plus a sense of direction. Vowel-space plot, spectrogram, and audio (formant synth).
- Sandbox tools (place food, hazards, wolves), leaderboard, benchmark across all cases, brain library, CSV export, JSON / game-code export.

## Colony Keeper (`game/index.html`)
Colonists are evolved brains (three species trained with different reward recipes). Click to drop food, hold right-click / Space for a lantern that repels wolves. Every 10 food eaten a colonist is born with a mutated copy of a parent's brain, so the colony keeps evolving while you play.

## Living World (`world/index.html`)
A tile map with water, sand, grass, forest, hills and mountains, seasons, and a day / night cycle (a day is 8 ticks, a year is 15 days).

- **People** have a neural network (80 senses → 21 outputs) that picks every action: walk, forage, chop, mine, eat, rest, build, farm, mate, share, teach, steal, hunt, heal, arrest, treat, attack, **talk**, **trade**.
- **Bodies and risk:** hunger, tiredness, exhaustion (work and sleep debt), illness, injury, pregnancy, ageing. Risky choices roll an explicit table of odds (`RISK` in `js/civ.js`); the inspector shows the odds for the choices a person is weighing, and the Society tab shows them for an average person in the current era.
- **Minds:** inherited personality (bravery, sociability, greed, aggression, honesty, curiosity), moods (joy, stress, anger, grief, exhaustion), relationships (family, partners, friends, enemies), reputation, life story.
- **Birth and death:** pregnancy, childbirth risk (lower with a staffed hospital), infant mortality, obituaries with causes, graves, grief that ripples through family and friends.
- **Crime and law:** theft, assault, murder; witnesses; wanted status; police stations and officers; arrest and jail. Hospitals and doctors heal.
- **Inventions and eras:** 25 named inventions unlocked by accumulated knowledge (fire, agriculture, the wheel, writing, currency, medicine, law, printing, steam, electricity, antibiotics, computers…) unlock buildings and bonuses. Eras: Stone Age → Modern.
- **Economy and jobs:** coins, markets with supply-driven prices, barter before currency, taxes, public wages, a treasury, emergent professions (farmer, hunter, miner, builder, merchant…), inequality (Gini), GDP, roads that form where people walk.
- **Infrastructure evaluation:** eight scores (shelter, food, health, safety, commerce, education, transport, culture) give an overall index and say *which age the infrastructure is in*, which can lag the age of knowledge.
- **Language from nothing:** nobody starts with words. People invent short vowel words (a vowel plus a pitch, such as `a↑·o·i↓`, in the same vowel space as the lab's voices) and spread them through conversation with a naming game. A conversation passes real information (where food is, danger, a free home), so a shared word pays off. Mishearing, dialects, children learning from parents, a live dictionary, and audio playback.
- **Daily news:** a toast every day (digest when fast-forwarding) with inventions, new ages, births and deaths, outbreaks (infected / dead / cured, plague-tracker style), crime, language and economy. Plus a clock, day counter, season, temperature, population and treasury ribbon, and an outbreak tracker.
- **God powers:** bless the land, plague, meteor, drought, migrants.

How the first people got their brains: `lab/clone_founders.js` behaviour-clones a hand-written "person" policy (`lab/oracle_civ.js`) into the network with DAgger, and `lab/pick_founders.js` keeps the candidate whose civilisation does best. After that there is no fitness function: only natural selection (Mendelian-style inheritance of traits and personality, crossover and mutation of brain weights) and culture (teaching spreads weights).

## Engine files
`js/nn.js` network · `js/sim.js` lab world · `js/evo.js` evolution · `js/viz.js` drawing · `js/audio.js` formant synth · `js/export.js` game-code export · `js/civ.js` living-world core · `js/civ_econ.js` inventions, economy, daily reports, infrastructure · `js/civ_lang.js` emergent language.

## Tests
```
npm test        # 77 unit + integration tests (engine, risk table, births/deaths, crime, hospitals, economy, language, ...)
npm run e2e     # browser tests of the lab, the game and the living world (Playwright)
```

## Research (`lab/`)
`stage1.js` … `stage5.js` run parallel sweeps over many full training runs; `oracle.js` is a hand-coded reference; `report.js` writes `js/labdata.js` (the Research findings panel).

- Evolved brains ≈ oracle on Forage (16.7 vs 17.7) and beat it on Cooperate and Evade (they learn to coordinate).
- Small wins: mutation decay 0.99, 4% rate, 2 episodes per evaluation. Recurrent memory, adaptive mutation and random immigrants hurt.
- Negative result: scalar signals and the evolved voice channel never beat a muted channel in the lab. That is why the Living World gives language a mechanism that rewards agreement (a naming game with real information) instead of hoping evolution finds it from scratch.
