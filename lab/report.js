// Turns stage results into js/labdata.js (findings panel + app defaults).
const fs = require('fs'), { mean, sd } = require('./stats');
const f = (n, d = 2) => n.toFixed(d), pm = a => `${f(mean(a))} ±${f(sd(a) / Math.sqrt(a.length))}`;
const s1 = require('./stage1.json'), s2 = require('./stage2.json');
const grp = (res, key) => { const o = {}; res.forEach(r => (o[r.group] ||= []).push(r.final[key])); return o; };
const G1 = grp(s1, 'score'), G2 = grp(s2, 'score'), C2 = grp(s2, 'corr');
const T1 = ['forage', 'coop', 'evade'], CASES = ['forage', 'coop', 'evade', 'flock', 'scout', 'survival'];
const sections = [];

// 1. stage 1 ranking
const names = [...new Set(s1.map(r => r.group.split('|')[0]))];
const rel = names.map(v => ({ v, rel: mean(T1.map(t => mean(G1[`${v}|${t}`]) / mean(G1[`baseline|${t}`]))) })).sort((a, b) => b.rel - a.rel);
sections.push({ title: '1 · Hyperparameter sweep (312 runs)', note: 'Score vs baseline averaged over Forage/Cooperate/Evade, 4 seeds × 60 gens. Noise ≈ ±5–10%, so only the extremes mean much.',
  head: ['setting', 'rel. score'], rows: [...rel.slice(0, 5), ...rel.slice(-5)].map(r => [r.v, f(r.rel, 3)]) });

// 2. stage 2 comparison
sections.push({ title: '2 · Baseline vs tuned, all cases (5 seeds)', note: 'tuned = mutation decay 0.99, rate 4%, 2 episodes per evaluation (2× compute).',
  head: ['case', 'baseline', 'tuned', 'tuned, mute'], rows: CASES.map(c => [c, pm(G2[`baseline|${c}`]), pm(G2[`tuned|${c}`]), pm(G2[`tuned-mute|${c}`])]) });

// 3. reward ablations
const rw = [];
for (const k of Object.keys(G2).filter(k => / (honest|cohere)=/.test(k))) { const [n, c] = k.split('|'); rw.push([n.replace('tuned ', ''), c, pm(G2[k]), f(mean(C2[k]))]); }
sections.push({ title: '3 · Reward-shaping ablations', note: 'Score is reward-independent (food − hits [+cohesion]); corr = signal↔sight correlation.', head: ['reward', 'case', 'score', 'corr'], rows: rw });

const s3 = require('./stage3.json'), G3 = grp(s3, 'score'), C3 = grp(s3, 'corr');
sections.push({ title: '4 · Can communication be made to pay? (60 runs)', note: 'Hearing mode × honest-signal reward, 6 seeds. Compare with muted: Cooperate 10.42, Scout 10.59.', head: ['setting', 'case', 'score', 'corr'],
  rows: Object.keys(G3).sort().map(k => { const [n, c] = k.split('|'); return [n, c, pm(G3[k]), f(mean(C3[k]))]; }) });
const L = { summary: fs.existsSync(__dirname + '/summary.txt') ? fs.readFileSync(__dirname + '/summary.txt', 'utf8') : '', defaults: JSON.parse(fs.readFileSync(__dirname + '/defaults.json', 'utf8')), sections };
fs.writeFileSync(__dirname + '/../js/labdata.js', 'window.LABDATA = ' + JSON.stringify(L) + ';\n');
console.log('wrote labdata'); sections.forEach(s => { console.log('\n' + s.title); s.rows.forEach(r => console.log('  ' + r.join('  |  '))); });
