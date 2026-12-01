// Take a person's brain out of the world: as JSON (to reload into a new world) or as a standalone, dependency-free
// JavaScript class that any game can run. Inputs and outputs are documented in the generated file.
(function (G) {
  G.makeBrainJson = brain => JSON.stringify(brain.toJSON());
  G.makeGameCode = function (brain, names) {
    const j = brain.toJSON(), inn = (names && names.in) || [], outn = (names && names.out) || [];
    return `// Neural Networkin: a brain evolved in the Living World (${j.nIn} inputs -> [${j.hidden}] -> ${j.nOut} outputs${j.recurrent ? ', recurrent' : ''})
// INPUTS, in order (each roughly -1..1):
//   ${inn.join(', ')}
// OUTPUTS, in order (tanh, -1..1):
//   ${outn.join(', ')}
// outputs 0 and 1 are the walking direction; of the remaining outputs the highest one above 0 is the chosen action.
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
    return x;
  }
}
// Usage each step:  const out = new NPCBrain().think(senses);  // then walk by (out[0], out[1]) and perform the best action in out[2..]
`;
  };
})(typeof window !== "undefined" ? window : globalThis);
