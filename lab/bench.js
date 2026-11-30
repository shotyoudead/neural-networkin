const { train } = require('./lib');
const t = Date.now();
const evo = train({ pop: 24 }, { mode: 'single', cases: ['forage'] }, 10);
console.log('10 gens', (Date.now() - t) + 'ms', evo.history.map(h => h.score.toFixed(1)).join(' '));
