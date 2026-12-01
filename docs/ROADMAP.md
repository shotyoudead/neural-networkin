# Content roadmap

Status key: ✅ shipped · ⏭ next · ☐ planned

## Content pack 1 — "Things happen" ✅
Data-driven content that reuses existing rules, so it was the fastest way to add a lot.
- ✅ **Event deck** (`js/civ_events.js`): 60+ yearly events in 7 kinds (nature, people, politics, trade, culture, discovery, danger), gated by age and nation size, with a 6-year per-nation cool-down.
- ✅ **13 wonders** a wealthy nation builds (Great Library, Wall, Aqueduct, Cathedral, Canal, Spaceport…), each with a yearly benefit.
- ✅ **Great people** (sages, healers, inventors, prophets, explorers, bards, poets, heroes) recorded in the chronicle and Tools → Notable people.
- ✅ **70 inventions** (was 25) with prerequisites (`req`) in 7 branches' worth of small bonuses.
- ✅ **8 new scenarios**: Ice age, Peaceful valley, Plague world, Bronze Age start, Iron Age empires, Medieval kingdoms, Industrial rivals, Two superpowers (`startK` head-start option).

## Content pack 2 — "A richer economy" ⏭ (recommended next)
- ☐ Resources: copper, tin, iron, coal, salt, clay, fibre; tamed animals (dogs, cattle, horses) as real map entities.
- ☐ ~12 new buildings: temple, barracks, walls, port, library, mine, smithy, granary, workshop, tavern, aqueduct, bridge.
- ☐ ~10 new jobs: priest, smith, sailor, scholar, builder, soldier-by-trade, brewer, weaver, potter, fisher.
- ☐ Every invention that is only a number today gets a real rule (e.g. plough = bigger farms, sailing = coastal trade routes, gunpowder = army multiplier).
- ☐ Trade routes between nations with prices per nation, embargoes and tariffs.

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
