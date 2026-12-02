# Neural Networkin — the Living World

A browser simulation (no build step, plain scripts) where people with **neural-network brains** evolve from the Stone Age to the modern age: they find food, build houses, invent language, trade, commit crimes, get sick, form nations, elect or overthrow rulers and go to war.

Open `index.html` — that's it. You land on a main menu (Game Modes, Settings, Quit) over a randomly generated world with a tooltip card; add `?mode=idle` to the address to skip it.

## Game modes
- **Idle**: watch the world live. Full tools, charts, god powers and every panel (below).
- **A Peasant's Destiny**: you are one person. Every day or two a situation arises (hunger, work, cold, love, sickness, taxes, war, strangers, festivals…) and you choose; choices change food, feelings, health, money, family and reputation. A random destiny (village elder, a full house, fortune, healer, builder, ruler, first across the sea…) is yours to fulfil before you die; death ends with a summary and score.
- **The God-King**: choose one of four young colonies and keep it alive for 80–180 years. Ten divine powers cost mana (which grows with a fed, happy people): bless the land, rain, healing light, manna, divine shield, smite, inspire, enlighten, call settlers, divine peace. You also set the colony's tax, army and rations. Lose if it dies, is conquered or revolts. (`docs/world.png` is a screenshot.)

## What's in the world
- **Brains**: 81 inputs → 24 → 16 → 21 outputs per person, behaviour-cloned founders (`js/founders.js`), inheritance and mutation.
- **Life**: needs, sleep, disease/outbreaks, injury, birth/death, relationships, personality, moods, risk-percentage decisions.
- **Language**: each nation invents its own vowel/consonant language through a naming game; dictionaries and vowel charts per nation.
- **Economy & progress**: jobs, coin, markets, roads, farming, housing, 25 inventions across eras.
- **Nations**: 1–6 countries with territory, language, treasury, tax and army (`docs/SPEC-countries.md`).
- **Government**: every nation has a king/queen or president; popularity comes from citizens' feelings and the ruler's acts; elections, coups, revolutions, dictators and terror, civil wars.
- **Events & history**: a deck of 60+ yearly events, 13 wonders and great people (`js/civ_events.js`); 70 inventions with prerequisites; 14 scenarios including later-age starts. See `docs/ROADMAP.md` for what comes next.
- **World generation** (`js/worldgen.js`): 7 map types (continents, pangaea, twin continents, large islands, archipelago, inland sea, lake lands), adjustable sea share and seed, climate-driven biomes (desert, savanna, grassland, forest, jungle, taiga, tundra, hills, mountains), drainage-correct rivers and natural lakes. The terrain is drawn at 8–12 pixels per tile with smooth coastlines, shading and texture, and re-baked up to 32 px per tile around wherever you zoom in.
- **Food** (`js/civ_food.js`): carried food and granary grain spoil (less with pottery, granaries, salt, refrigeration; less in winter), farms are drawn as fields that ripen from green to gold, a Food map layer (key 9), a harvest levy and three rationing policies (free, fair, strict) that rulers choose by character or **you set per nation** in the Nations panel.
- **Seafaring**: seas and lakes can't be walked (rivers can be forded, at a risk); tribes build canoes, later ships, which carry settlers to unclaimed coasts (colonies) and link ports for trade. Storms sink boats; the risk falls with sailing, the compass and steam (see the risk table in Society). Map sizes: small 128x84, medium 192x126, large 256x168 (up to 12 nations; large is slow).
- **Resources & industry** (`js/civ_resources.js`): copper, iron, coal, salt and clay deposits; mines, smithies (tools raise yields), granaries, temples, taverns, workshops, libraries, ports, barracks and walls; 6 new professions; trade routes between nations with tariffs and embargoes.
- **War**: armies, tech multipliers, tension, declarations, battles with real casualties, conquest, truces, tribute.

## Using it
The map is the whole screen. The interface is a slim top bar (year, era, people, nations, wars, speed, map layer), a left icon rail and **one** side panel that opens from the rail (only one at a time, always scrollable, drag its edge to resize, Esc closes it). Hovering the map shows a small tooltip; clicking a person, place or nation opens its panel; the latest event runs along the bottom.

**Drag** pan · **wheel** zoom · **WASD** pan · **F** fit · **1–7** map layers · **Space** pause · **< >** speed (17 steps; the slowest makes one day last 13 seconds) · **H** hide the interface · **?** help.
Panels by key: **G** world (time, new world, god powers) · **N** nations · **P** person (brain, decisions, risks) · **L** languages · **E** economy · **R** progress · **O** society · **J** news · **C** charts · **T** tools (export/import brains, library, CSV).

## Speed: Rust / WebAssembly kernels
Hot loops live in `rust/src/lib.rs` (no_std, no dependencies): the SIMD neural-net forward pass, the tile scan, the neighbour grid and neighbour lists, tile **regrowth**, **territory** stamping and **sea-route** search. The compiled module is embedded as base64 (`js/kernels_wasm.js`) so it works from `file://`. If WebAssembly is unavailable everything falls back to the pure-JS reference code; unit tests check that the two agree (regrowth and territory bit-for-bit). A small world runs about **2.3x** faster than plain JS (`node tools/bench.js`, `NOWASM=1` for the JS path). Next candidates: per-person needs and movement as arrays in Rust, then the decision loop.
Rebuild after editing Rust: `node tools/build_wasm.js` (needs `rustup target add wasm32-unknown-unknown`).

## Development
```
npm test            # unit tests (node:test)
npm run e2e         # browser tests (Playwright + Chromium)
node tools/balance.js | politics.js | civ_report.js | bench.js
```
`graphify-out/` holds a knowledge graph of the code (`GRAPH_REPORT.md`, interactive `graph.html`) made with [graphify](https://github.com/Graphify-Labs/graphify); query it with `graphify query "…"`. Regenerate with `/graphify . --update`.
