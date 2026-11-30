# Neural Networkin

A visual, stats-heavy lab for evolving neural-network brains for game NPCs and AI. Open `index.html` — no build step, no dependencies.

## What it does
- **Tasks / movement:** NPCs sense (5 obstacle rays, 5 food rays, nearest food, energy) and act (turn, thrust) using a neural net you configure (hidden layers, optional recurrent memory).
- **Understanding each other:** each NPC senses its nearest ally (bearing, distance) and hears two broadcast signal channels. The communication switch is an ablation: run with and without and compare in the **Experiments** table.
- **Scenarios:** Forage, Cooperate (heavy food needs two NPCs), Forage + Evade (roaming hazards).
- **Neuroevolution:** elitism, tournament selection, uniform crossover, Gaussian mutation, all tunable live.
- **Stats:** fitness (best/avg/worst), food per agent, signal↔sight correlation, cohesion, hazard hits, population diversity, live network activations for any agent.
- **Ship to your game:** export the best brain as JSON or a standalone JS `NPCBrain` class; load JSON back as a training seed.

Files: `js/nn.js` (network), `js/sim.js` (world), `js/evo.js` (evolution), `js/viz.js` (rendering), `js/export.js` (game runtime), `js/app.js` (UI).
