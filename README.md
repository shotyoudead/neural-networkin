# Neural Networkin — the Living World

A browser simulation (no build step, plain scripts) where people with **neural-network brains** evolve from the Stone Age to the modern age: they find food, build houses, invent language, trade, commit crimes, get sick, form nations, elect or overthrow rulers and go to war.

Open `index.html` — that's it. (`docs/world.png` is a screenshot.)

## What's in the world
- **Brains**: 81 inputs → 24 → 16 → 21 outputs per person, behaviour-cloned founders (`js/founders.js`), inheritance and mutation.
- **Life**: needs, sleep, disease/outbreaks, injury, birth/death, relationships, personality, moods, risk-percentage decisions.
- **Language**: each nation invents its own vowel/consonant language through a naming game; dictionaries and vowel charts per nation.
- **Economy & progress**: jobs, coin, markets, roads, farming, housing, 25 inventions across eras.
- **Nations**: 1–6 countries with territory, language, treasury, tax and army (`docs/SPEC-countries.md`).
- **Government**: every nation has a king/queen or president; popularity comes from citizens' feelings and the ruler's acts; elections, coups, revolutions, dictators and terror, civil wars.
- **War**: armies, tech multipliers, tension, declarations, battles with real casualties, conquest, truces, tribute.

## Using it
The map is the whole screen. The interface is a slim top bar (year, era, people, nations, wars, speed, map layer), a left icon rail and **one** side panel that opens from the rail (only one at a time, always scrollable, drag its edge to resize, Esc closes it). Hovering the map shows a small tooltip; clicking a person, place or nation opens its panel; the latest event runs along the bottom.

**Drag** pan · **wheel** zoom · **WASD** pan · **F** fit · **1–7** map layers · **Space** pause · **< >** speed · **H** hide the interface · **?** help.
Panels by key: **G** world (time, new world, god powers) · **N** nations · **P** person (brain, decisions, risks) · **L** languages · **E** economy · **R** progress · **O** society · **J** news · **C** charts · **T** tools (export/import brains, library, CSV).

## Auto-update (Chrome)
The game checks GitHub for a newer `js/version.js` on load and every 30 minutes. When one exists a toast says **Update available**; **Update now** downloads every repository file from that commit into your game folder (Chrome asks once which folder — pick the one that holds `index.html`; it is remembered), then offers **Reload now**. Browsers can't write files silently, so other browsers get a ZIP download instead. Tools → Updates shows the version and a manual check.
Publishing an update = commit and push with a higher `version` in `js/version.js`.

## Speed: Rust / WebAssembly kernels
Hot loops live in `rust/src/lib.rs` (no_std, no dependencies): SIMD neural-net forward pass, the tile scan, and the neighbour grid. The compiled module is embedded as base64 (`js/kernels_wasm.js`) so it works from `file://`. If WebAssembly is unavailable everything falls back to the pure-JS reference code; unit tests check the two paths agree. Roughly **1.7x** faster overall (`node tools/bench.js`, `NOWASM=1` for the JS path).
Rebuild after editing Rust: `node tools/build_wasm.js` (needs `rustup target add wasm32-unknown-unknown`).

## Development
```
npm test            # unit tests (node:test)
npm run e2e         # browser tests (Playwright + Chromium)
node tools/balance.js | politics.js | civ_report.js | bench.js
```
`graphify-out/` holds a knowledge graph of the code (`GRAPH_REPORT.md`, interactive `graph.html`) made with [graphify](https://github.com/Graphify-Labs/graphify); query it with `graphify query "…"`. Regenerate with `/graphify . --update`.
