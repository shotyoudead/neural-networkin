# Spec: countries, government, languages and war

Status: being built. Each slice below ships only when its acceptance tests pass.

## Capability map

| id | responsibility | depends on |
|---|---|---|
| `nations` | several founding tribes, territory, capitals, per-nation treasury | engine core |
| `language` | each nation develops its own language; contact, merging and names | `nations` |
| `government` | king / president, popularity, good and bad acts, overthrow, dictators, terror | `nations` |
| `war` | armies, border tension, declarations, battles, conquest, peace | `nations`, `government` |
| `map-ui` | full-screen map, camera, floating panels, political layers | all of the above (layers), independent otherwise |
| `speed` | JS fixes (done: 2.4x), then Rust/WASM kernels with JS fallback | none |

Build order: `nations` → `language` → `government` → `war` → `map-ui` → `speed` (Rust).

## Decisions

- **Many tribes, one world.** The map is larger (128 x 84). N founding groups (default 4, 1 to 6) start at fertile sites at least 20 tiles apart. A person belongs to the nation of their mother; conquest and secession move whole settlements.
- **Languages differ for free.** Each tribe invents its own words independently, so tribes cannot understand each other. Cross-nation word adoption is slow (contact changes a language slowly); a nation that splits keeps its parent's words and then drifts.
- **Knowledge, ages and inventions stay global** (ideas spread), but each nation has its own treasury, laws, ruler, army and territory, and a research *edge* from its own schools and spending that decides its military technology.
- **Every country has a head of state** with a title that follows the government: `King/Queen` (monarchy), `President` (republic), `Strongman` styled as king or president (dictatorship).
- **Popularity** is computed yearly from what citizens actually feel (joy, hunger, stress, safety, taxes) plus the ruler's recent good and bad acts (relief, building, victories, defeats, purges, executions), decaying over time.
- **Overthrow.** Republics hold an election every 4 years (low popularity = voted out). Monarchies fall to a coup or revolution when popularity is low and repression cannot hold it. Dictatorships are hard to topple (repression) but can fall to revolution or split into civil war.
- **Bad rulers exist.** Greedy, aggressive, dishonest rulers loot the treasury, raise taxes, wage vanity wars and, when unpopular, may seize absolute power (dictatorship) and terrorise their own land: purges, executions, informers. Terror kills real people, costs popularity but raises repression.
- **War is real for people.** Armies are a fraction of adults; soldiers killed in battle are real deaths (cause `war`, obituaries, grief). Conquered settlements change nation. War weariness hurts the ruler.

## Acceptance criteria (each becomes a test)

1. A world with N nations has N capitals, each at least 20 tiles apart, each with founders; people carry a nation id; children inherit it; territory covers each nation's houses and is exclusive.
2. Two nations never share a language at the start: a conversation across nations is mostly not understood, within a nation it mostly is after some years.
3. Every nation always has a ruler (except for the instant of a succession): a living adult with the correct title for the government.
4. Popularity falls when citizens starve and is raised by relief and victories; republics replace the president at election when popularity is low; monarchies fall to coups when unpopular.
5. A greedy, aggressive, unpopular ruler can become a dictator; a dictator's terror kills citizens and shows in the news and obituaries.
6. War: border tension plus a hawkish ruler can start a war; battles kill soldiers; the loser loses settlements; peace follows; the ruler's popularity moves with the outcome.
7. The whole thing keeps every world alive over 400 years in the balance tool (no extinction), and the per-tick cost stays within budget.
