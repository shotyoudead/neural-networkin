# Graph Report - neural-networkin  (2026-12-01)

## Corpus Check
- 36 files · ~54,903 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 3, .toml 1)

## Summary
- 424 nodes · 732 edges · 22 communities (15 shown, 7 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 14 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- World core (people, needs, actions)
- Balance & report tools
- Browser e2e tests
- App shell & panels
- Behaviour-cloning tools
- Government & rulers
- Rust kernels (wasm)
- Economy & inventions
- War & military
- Map renderer & camera
- Languages & dictionaries
- Neural network (Brain)
- Unit tests
- Nations & territory
- Package scripts
- Terrain & noise
- Floating windows
- Voice synth
- Kernel loader
- Charts & network drawing
- Rust crate

## God Nodes (most connected - your core abstractions)
1. `World` - 76 edges
2. `renderPanels()` - 17 edges
3. `Brain` - 11 edges
4. `M` - 11 edges
5. `setRuler()` - 9 edges
6. `diplomacyYear()` - 9 edges
7. `dailyTick()` - 8 edges
8. `governYear()` - 8 edges
9. `battle()` - 8 edges
10. `Win` - 8 edges

## Surprising Connections (you probably didn't know these)
- `safeTrain()` --calls--> `trainBrain()`  [EXTRACTED]
  tools/clone_founders.js → tools/bc.js
- `label()` --calls--> `oracleOut()`  [EXTRACTED]
  tools/clone_founders.js → tools/oracle_civ.js

## Import Cycles
- None detected.

## Communities (22 total, 7 thin omitted)

### Community 1 - "Balance & report tools"
Cohesion: 0.05
Nodes (32): fs, os, path, { Worker, isMainThread, parentPort, workerData }, f, fs, path, t0 (+24 more)

### Community 2 - "Browser e2e tests"
Cohesion: 0.05
Nodes (27): assert, { chromium }, path, root, assert, idle(), mk(), neighbours() (+19 more)

### Community 3 - "App shell & panels"
Cohesion: 0.11
Nodes (31): drawClock(), ensureSynth(), flushToasts(), frame(), hourNow(), listenTick(), makeBrains(), mergeReports() (+23 more)

### Community 4 - "Behaviour-cloning tools"
Cohesion: 0.10
Nodes (16): trainBrain(), fs, HID, label(), loss, M, mask, Rec (+8 more)

### Community 5 - "Government & rulers"
Cohesion: 0.26
Nodes (18): best(), candidates(), civilWar(), election(), ensureRulers(), governYear(), govSnapshot(), heirOf() (+10 more)

### Community 6 - "Rust kernels (wasm)"
Cohesion: 0.11
Nodes (14): BUMP, CELL_ITEMS, CELL_START, exp(), FL, __heap_base, k_tanh(), N_PEOPLE (+6 more)

### Community 7 - "Economy & inventions"
Cohesion: 0.17
Nodes (16): buildReport(), checkInventions(), civicSite(), dailyEcon(), dailyTick(), evaluateInfra(), farming(), formRoads() (+8 more)

### Community 8 - "War & military"
Cohesion: 0.25
Nodes (17): annex(), armyPower(), assignSoldiers(), atWar(), battle(), casualties(), computeBorders(), conquer() (+9 more)

### Community 9 - "Map renderer & camera"
Cohesion: 0.23
Nodes (5): bind(), drawBuilding(), M, paint(), rebuild()

### Community 10 - "Languages & dictionaries"
Cohesion: 0.21
Nodes (10): countNation(), dist(), langSample(), languageAgreement(), learn(), match(), newWord(), pickTopic() (+2 more)

### Community 12 - "Unit tests"
Cohesion: 0.18
Nodes (6): assert, idle(), mk(), { OracleBrain }, path, { test }

### Community 13 - "Nations & territory"
Cohesion: 0.29
Nodes (8): census(), findSites(), foundNations(), genNationName(), hslToRgb(), nameLanguages(), newNation(), updateTerritory()

### Community 14 - "Package scripts"
Cohesion: 0.20
Nodes (9): description, license, name, scripts, e2e, founders, report, test (+1 more)

### Community 15 - "Terrain & noise"
Cohesion: 0.28
Nodes (3): fbm(), rng(), vnoise()

### Community 19 - "Charts & network drawing"
Cohesion: 0.70
Nodes (4): drawChart(), drawNetwork(), drawVowelChart(), fit()

## Knowledge Gaps
- **1 isolated node(s):** `civ-kernels`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 165 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `World` connect `World core (people, needs, actions)` to `Terrain & noise`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **What connects `civ-kernels` to the rest of the system?**
  _1 weakly-connected nodes found - possible missing edges._
- **Should `World core (people, needs, actions)` be split into smaller, more focused modules?**
  _Cohesion score 0.07960014809329878 - nodes in this community are weakly interconnected._
- **Why does `OracleBrain` connect `Behaviour-cloning tools` to `Balance & report tools`?**
  _High betweenness centrality (0.006) - this node is a cross-community bridge._
- **Should `Balance & report tools` be split into smaller, more focused modules?**
  _Cohesion score 0.04625346901017576 - nodes in this community are weakly interconnected._
- **Should `Browser e2e tests` be split into smaller, more focused modules?**
  _Cohesion score 0.050505050505050504 - nodes in this community are weakly interconnected._
- **Should `App shell & panels` be split into smaller, more focused modules?**
  _Cohesion score 0.10588235294117647 - nodes in this community are weakly interconnected._