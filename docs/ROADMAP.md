# Content roadmap

Status key: ✅ shipped · ⏭ next · ☐ planned

## Content pack 1 — "Things happen" ✅
Data-driven content that reuses existing rules, so it was the fastest way to add a lot.
- ✅ **Event deck** (`js/civ_events.js`): 60+ yearly events in 7 kinds (nature, people, politics, trade, culture, discovery, danger), gated by age and nation size, with a 6-year per-nation cool-down.
- ✅ **13 wonders** a wealthy nation builds (Great Library, Wall, Aqueduct, Cathedral, Canal, Spaceport…), each with a yearly benefit.
- ✅ **Great people** (sages, healers, inventors, prophets, explorers, bards, poets, heroes) recorded in the chronicle and Tools → Notable people.
- ✅ **70 inventions** (was 25) with prerequisites (`req`) in 7 branches' worth of small bonuses.
- ✅ **8 new scenarios**: Ice age, Peaceful valley, Plague world, Bronze Age start, Iron Age empires, Medieval kingdoms, Industrial rivals, Two superpowers (`startK` head-start option).

## Content pack 2 — "A richer economy" ✅
- ✅ **5 mineral deposits** on the map (copper, iron, coal, salt, clay) revealed by inventions, with a Resources map layer (key 8) and tooltips.
- ✅ **10 new buildings**: mine, smithy, granary, temple, barracks, walls, port, library, tavern, workshop. Each is unlocked by an invention and built by nations from their treasury, with sprites and upkeep.
- ✅ **6 new professions** (priest, smith, sailor, scholar, artisan, brewer) plus miners, hired from the unemployed.
- ✅ **Production chain**: mines -> stockpiles -> smithy -> tools (a capped yield bonus that wears out). Workshops and ports earn coin, libraries add knowledge, temples and taverns calm people, granaries feed the hungry in famine.
- ✅ **Real rules for inventions**: bronze, iron, steel and gunpowder raise army strength, barracks and walls matter in battle, compass and fishing boost ports, steel boosts smithies, banking pays interest, railways double trade.
- ✅ **Trade routes** between nations that share a border or both have ports: surplus metals flow to nations that lack them, with prices, tariffs set by rulers, and embargoes by hostile rulers (Economy panel).
- ☐ Still open: tamed animals as map entities, bridges, per-nation prices for food, wood and stone.

## World generation overhaul ✅
- ✅ New generator with 7 map types, sea-share slider, numeric/random seed, climate, 9 biomes, rivers and lakes (`js/worldgen.js`).
- ✅ High-resolution terrain renderer: 8 px/tile baked (4/8/12 selectable), smooth coasts, hillshading, snow, canopy and rock texture; zoom-in patch up to 32 px/tile.
- ✅ Smoothed territory borders, overlays clipped to the land.
- ✅ Bigger simulation maps (small / medium / large), sea and lakes impassable on foot, canoes and ships with colonies, trade by sea, shipwreck risk, updated risk table.
- ☐ Next: naval war and piracy, island-hopping exploration and fog of war, faster large maps (more of the per-person work in Rust), erosion and volcanic islands, a map preview before starting a world.

## Content pack 3 — "Culture and belief"
- ☐ Per-nation beliefs, taboos, traditions, festivals, art and music styles.
- ☐ Religion that spreads, splits into sects, and causes unity, schisms or holy wars; priests as a social class.
- ☐ Names, naming customs and clothing colours that drift per culture; cultural influence across borders (like language).
- ☐ Writing systems: nations choose symbols, literacy rate, books and libraries as buildings.

## Content pack 4 — "History as story"
- ☐ Dynasties with family trees; ruler epithets ("the Wise", "the Cruel") from their acts.
- ☐ Chronicles that summarise each century; hall of fame and a "world timeline" window.
- ☐ Scenario goals and challenges ("survive 100 years in an ice age", "unite the continent").
- ☐ Famous battles and treaties with names, shown on the map.

## Content pack 5 — "A bigger world"
- ☐ Islands, ships, exploration and colonies; fog of war; more biomes and wildlife (wolves, bears, fire and lanterns from Colony Keeper).
- ☐ More disasters (volcano, tsunami, ice age, meteor shower) that reshape terrain.
- ☐ Larger maps and a map editor / seed gallery.

## Engineering backlog
- ☐ Move more hot loops to Rust (movement, pathing, plague spread); SIMD farming/resource regrowth.
- ☐ Save and load whole worlds (JSON/IndexedDB) and replay timelines.
- ☐ Mobile/touch controls; accessibility (colour-blind map layers, keyboard-only panels).
- ☐ Sound: ambient music per era, event stingers.

## Food and Rust ✅
- ✅ Spoilage, grain stores, harvest levy, rationing policies (player-settable), farms and a Food layer on the map.
- ✅ Rust: regrowth, territory and sea-route kernels (small worlds 2.3x faster than JS).
- ☐ Rust next: per-person needs and movement as arrays, then sense/act; target 5x on large maps.

## Ideas to make the game more interactive (proposed)
1. **Decrees**: spend "influence" to issue orders to a nation (build a granary here, found a colony, declare war, sue for peace, change taxes, move the capital), with consequences.
2. **Adopt a person**: follow one citizen's life, give them nudges (go east, learn a trade, marry), and watch how their own brain answers.
3. **Guide a nation**: pick one nation as yours, get goals and a score (population, happiness, knowledge, wonders) and events asking for decisions ("A prophet asks for a temple: yes / no").
4. **Painting tools**: draw farms, roads, borders and walls on the map; place granaries and ports yourself.
5. **Scenarios and goals**: win conditions (unite the continent, survive an ice age, reach the Industrial age before war) with stars.
6. **Sandbox gods**: weather, disasters and miracles on a mana budget; spawn animals, seeds, plagues, prophets.
7. **Notifications with choices**: alerts you can act on (famine in Elva: ration? send ships with grain?).
8. **Time tools**: rewind to a save, branch a "what if" timeline, compare two timelines side by side.
9. **Diplomacy table**: propose treaties, trade deals and marriages; AI answers by ruler personality.
10. **Share and save**: world seeds, saved worlds, replays and screenshots of the chronicle.

## Game modes and menu ✅
- ✅ Main menu (Game Modes, Settings, Quit) over a random world with seed card and tips; saved settings.
- ✅ Idle mode (the sandbox), Peasant's Destiny (31 situations, 8 destinies, journal, score) and God-King (10 powers, mana, laws, threats, win and lose).
- ☐ Next: more peasant situations by era and trade, family trees across lives (play your child), God-King events with choices, scores saved to a hall of fame, difficulty-specific achievements.
