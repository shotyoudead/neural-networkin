// A hand-written "person" policy over the same 68 senses -> 19 outputs, driven by needs, personality and mood.
// Used (1) to prove the world is survivable and (2) as the teacher for behaviour-cloning the first neural-network brains.
const { Civ } = globalThis; const A = Civ.A;
function oracleOut(i, out, noise) {
  out.fill(-0.7); let dx = 0, dy = 0, act = A.move;
  const hunger = i[0], energy = i[1], f = i[6] * 8, w = i[7] * 8, s = i[8] * 8, hasHome = i[9] > 0.5, tier = Math.round(i[37] * 6), cost = Civ.COST[tier];
  const tileFood = i[33] * 6, tileWood = i[34] * 10, tileStone = i[35] * 10;
  const brave = i[39], social = i[40], greed = i[41], aggr = i[42], honest = i[43];
  const joy = i[45], anger = i[47], sick = i[48], injury = i[49], pregnant = i[50] > 0.5, isPolice = i[64] > 0.5, isDoctor = i[65] > 0.5;
  const light = i[67], fatigue = i[70], wealth = i[71], job = Math.round(i[72] * 9), isTeacher = job === 6, marketNear = i[75] > 0.5, hint = i[78] > 0.5, night = light < 0.3;
  const toward = (ax, ay) => { dx = ax; dy = ay; act = A.move; };
  const near = (ax, ay, r) => Math.hypot(ax, ay) < r;
  const wander = () => {
    if (i[26] > 0.05) { const k = i[26] > 0.75 ? -0.6 : 0.8; dx = i[24] * k + i[4] * 0.25; dy = i[25] * k + i[5] * 0.25; }
    else if (hasHome) { dx = i[10] + i[4] * 0.3; dy = i[11] + i[5] * 0.3; } else { dx = i[4]; dy = i[5]; }
    if (i[23] && Math.hypot(i[21], i[22]) < 0.25) { dx -= i[21] * 2; dy -= i[22] * 2; } act = A.move; };
  if (isPolice && i[57] > 0.5) { if (near(i[55], i[56], 0.27)) act = A.arrest; else toward(i[55], i[56]); }
  else if (hunger > 0.4 && f >= 1) act = A.eat;
  else if ((sick > 0.35 || injury > 0.4) && i[60] > 0.5) { if (near(i[58], i[59], 0.28)) act = A.heal; else toward(i[58], i[59]); }
  else if (sick > 0.5 || injury > 0.6) act = A.rest;
  else if (energy < 0.32 || fatigue > 0.7) act = A.rest;
  else if (night && (fatigue > 0.3 || energy < 0.75)) act = A.rest;                                   // sleep at night
  else if (isDoctor && i[63] > 0.5) { if (near(i[61], i[62], 0.3)) act = A.treat; else toward(i[61], i[62]); }
  else if (anger > 0.65 && aggr > 0.5 && i[57] > 0.5 && near(i[55], i[56], 0.3) && !isPolice) act = A.attack;
  else if (!isPolice && hunger > 0.65 && f < 0.5 && i[14] === 0 && i[26] > 0.6 && (greed > 0.55 || honest < 0.35) && noise > 0.5) act = A.steal;
  else if (marketNear && near(i[73], i[74], 0.45) && (f > 6 || w > 9 || s > 9 || (hunger > 0.35 && f < 2 && wealth > 0.03)) && noise > 0.2) act = A.trade;
  else if (marketNear && (f > 7 || w > 10 || s > 10) && noise > 0.5) toward(i[73], i[74]);
  else if (i[26] > 0.5 && (social > 0.35 || hunger > 0.3) && noise > 0.82 - 0.4 * social) act = A.talk;
  else if (isTeacher && i[26] > 0.4 && noise > 0.3) act = A.teach;
  else if (!marketNear && i[26] > 0.5 && (f > 5 || w > 8) && noise > 0.85) act = A.trade;
  else if (f < 3 && i[14] === 0 && hint && hunger > 0.3) toward(i[76], i[77]);
  else if (!isPolice && greed > 0.7 && honest < 0.35 && i[26] > 0.6 && f < 6 && noise > 0.93) act = A.steal;          // opportunistic theft
  else if (f < 3) {
    if (!pregnant && brave > 0.55 && tileFood > 1.2 && noise > 0.45) act = A.hunt;
    else if (tileFood > 0.7) act = A.forage; else if (i[14] > 0) toward(i[12], i[13]); else wander(); }
  else if (!hasHome && (w < cost[0] || s < cost[1])) {
    if (w < cost[0]) { if (tileWood > 0.5) act = A.chop; else if (i[17] > 0) toward(i[15], i[16]); else wander(); }
    else { if (tileStone > 0.5) act = A.mine; else if (i[20] > 0) toward(i[18], i[19]); else wander(); } }
  else if (!hasHome) act = A.build;
  else if (i[54] > 0.5 && near(i[52], i[53], 0.17) && hunger < 0.6 && energy > 0.3 && noise > 0.35 && !pregnant) act = A.mate;
  else if (i[29] > 0.5 && hunger < 0.6 && energy > 0.3 && near(i[27], i[28], 0.3) && !pregnant) act = A.mate;
  else if (i[54] > 0.5 && f >= 2 && !near(i[52], i[53], 0.17) && noise > 0.3) toward(i[52], i[53]);
  else if (i[29] > 0.5 && hunger < 0.5 && f >= 2 && !pregnant) toward(i[27], i[28]);
  else if (tier > 0 && w < 12 && tileWood > 0.5 && i[32] > 0) act = A.chop;
  else if (tier > 1 && s < 12 && tileStone > 0.5) act = A.mine;
  else if (hasHome && i[37] > 0.3 && w >= 6 && s >= 8 && noise > 0.5) act = A.build;
  else if (i[37] > 0.1 && w >= 2 && tileFood < 3 && noise > 0.7) act = A.farm;
  else if (f > 5 && i[26] > 0.6 && noise > 0.4) act = A.share;
  else if (i[26] > 0.6 && i[3] > 0.25 && noise > 0.8) act = A.teach;
  else if (hasHome && tier > 0 && w >= cost[0] && s >= cost[1] && noise > 0.3) act = A.build;
  else if (f < 7) { if (tileFood > 0.7) act = A.forage; else if (i[14] > 0) toward(i[12], i[13]); else wander(); }
  else if (social > 0.6 && joy < 0.5 && i[26] > 0.05 && i[26] < 0.7) toward(i[24], i[25]);
  else if (i[32] > 0 && noise > 0.9) act = A.rest; else wander();
  const m = Math.hypot(dx, dy) || 1; out[0] = dx / m * 0.9; out[1] = dy / m * 0.9; out[2 + act] = 0.8; return out;
}
class OracleBrain { constructor() { this.genome = new Float32Array(1); this.acts = []; this.n = 0; }
  forward(i) { this.n++; return oracleOut(i, this.o || (this.o = new Float32Array(Civ.N_OUT)), (hashN(this.n * 31 + i[0] * 977) % 1000) / 1000); }
  reset() {} clone() { return new OracleBrain(); } }
function hashN(x) { x = Math.imul((x * 1000) | 0 ^ 61, 2654435761); x ^= x >>> 15; return x >>> 0; }
module.exports = { oracleOut, OracleBrain, A };
