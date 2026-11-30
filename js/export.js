// Generates a standalone, dependency-free runtime so a trained brain can drop into any JS game.
(function (G) {
  G.makeGameCode = function (brain) {
    const j = brain.toJSON();
    return `// Neural Networkin NPC brain (${j.nIn} inputs -> [${j.hidden}] -> ${j.nOut} outputs${j.recurrent ? ', recurrent' : ''})
// inputs (all roughly -1..1): 5 obstacle rays, 5 food rays, food angle, food near, ally angle, ally near,
//         ally signal A, ally signal B, energy. outputs: turn, thrust, signal A, signal B (tanh, -1..1)
const BRAIN = ${JSON.stringify(j)};
class NPCBrain {
  constructor(d = BRAIN) {
    this.d = d; this.sizes = [d.nIn + (d.recurrent && d.hidden.length ? d.hidden[0] : 0), ...d.hidden, d.nOut];
    this.mem = new Float32Array(d.hidden.length ? d.hidden[0] : 0);
  }
  think(input) {
    let x = Array.from(input); if (this.d.recurrent && this.mem.length) x = x.concat(Array.from(this.mem));
    let o = 0, first = null;
    for (let l = 1; l < this.sizes.length; l++) {
      const y = [];
      for (let j = 0; j < this.sizes[l]; j++) {
        let s = 0; for (let i = 0; i < this.sizes[l - 1]; i++) s += this.d.weights[o++] * x[i];
        y.push(Math.tanh(s + this.d.weights[o++]));
      }
      if (l === 1) first = y; x = y;
    }
    if (this.d.recurrent && first) this.mem.set(first);
    return x; // [turn, thrust, signalA, signalB]
  }
}
// Usage each frame:  const [turn, thrust, sigA, sigB] = npc.think(senses);
//   npc.angle += turn * 0.18;  speed = (thrust + 1) / 2 * maxSpeed;  broadcast sigA/sigB to nearby allies.
`;
  };
})(typeof window !== "undefined" ? window : globalThis);
