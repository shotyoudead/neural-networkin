// Behaviour-clone (DAgger) the hand-written caveman policy into neural networks, then save founder brains.
// usage: node lab/clone_founders.js <out.json> [seed] [rounds]
const fs = require('fs'); ['nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js'].forEach(f => require('../js/' + f));
const { Civ, Brain } = globalThis, { oracleOut, OracleBrain } = require('./oracle_civ'), { trainBrain } = require('./bc');
const OUT = process.argv[2], SEED = +process.argv[3] || 1, ROUNDS = +process.argv[4] || 4, HID = [24, 16], CAP = 90000;
let X = [], Y = [], M = [];
const mask = new Float32Array(Civ.N_OUT);
function label(inp, noise) {
  const o = oracleOut(inp, new Float32Array(Civ.N_OUT), noise), y = Array.from(o), m = new Array(Civ.N_OUT).fill(1);
  let act = 0, bv = -9; for (let k = 2; k < Civ.N_OUT; k++) if (o[k] > bv) { bv = o[k]; act = k - 2; }
  if (act !== 0) { m[0] = m[1] = 0; }                            // direction only matters while walking
  for (let k = 2; k < Civ.N_OUT; k++) m[k] = (k - 2 === act) ? 2.5 : 1; return [y, m];
}
class Rec { constructor(real, teacher) { this.real = real; this.teacher = teacher; this.genome = real ? real.genome : new Float32Array(1); this.acts = []; }
  forward(inp) { const [y, m] = label(inp, Math.random()); if (Math.random() < 0.25 && X.length < 400000) { X.push(Float32Array.from(inp)); Y.push(y); M.push(m); }
    if (this.teacher) return oracleOut(inp, this.o || (this.o = new Float32Array(Civ.N_OUT)), Math.random()); this.acts = this.real.acts; return this.real.forward(inp); }
  reset() { this.real && this.real.reset(); } clone() { return new Rec(this.real ? this.real.clone() : null, this.teacher); } }
function rollout(seed, years, teacher, student) {
  const brains = Array.from({ length: 32 }, () => new Rec(teacher ? null : student.clone(), teacher)); const w = new Civ.World({ seed, brains, noDisasters: true });
  for (let t = 0; t < years * 100; t++) { w.step(); if (!w.people.length) break; } return w;
}
function shrink() { if (X.length <= CAP) return; const keep = Array.from({ length: X.length }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, CAP); X = keep.map(i => X[i]); Y = keep.map(i => Y[i]); M = keep.map(i => M[i]); }
const student = new Brain(Civ.N_IN, HID, Civ.N_OUT, false);
function safeTrain(ep, lr) { const bak = new Float32Array(student.genome); const l = trainBrain(student, X, Y, M, ep, lr); if (!isFinite(l)) { student.genome.set(bak); console.log('  (diverged, rolled back)'); return safeTrain(Math.max(5, ep >> 1), lr / 2); } return l; }
for (let s = 0; s < 3; s++) rollout(SEED * 100 + s, 30, true);
console.log('round 0 (teacher rollouts):', X.length, 'samples'); shrink();
let loss = safeTrain(90, 0.003); console.log('  trained, loss', loss.toFixed(4));
for (let r = 1; r <= ROUNDS; r++) {
  const n0 = X.length, w = rollout(SEED * 100 + 10 + r, 50, false, student); shrink();
  console.log(`round ${r}: student world -> pop ${w.people.length} year ${w.year.toFixed(0)} houses ${w.buildings.filter(b => b.type === 'house').length}; +${X.length - n0} samples (${X.length})`);
  loss = safeTrain(35, Math.max(0.0006, 0.002 - r * 0.0002)); console.log('  trained, loss', loss.toFixed(4));
}
if (OUT) { // a few variants for genetic diversity
  const outs = [student.toJSON()]; for (let i = 1; i < 8; i++) { const c = student.clone(); for (let k = 0; k < c.genome.length; k++) if (Math.random() < 0.08) c.genome[k] += (Math.random() - 0.5) * 0.12; outs.push(c.toJSON()); }
  fs.writeFileSync(OUT, JSON.stringify(outs)); console.log('wrote', OUT);
}
