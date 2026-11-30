// Upper-bound reference: a hand-written policy using the same 17 inputs. Shows headroom for evolved brains.
const { Sim } = require('./lib'), { mean } = require('./stats');
function oracle(task, seed) {
  const brains = Array.from({ length: 24 }, () => ({ reset() {}, forward(i) {
    const seesFood = i[11] > 0; let turn;
    if (seesFood) turn = Math.max(-1, Math.min(1, i[10] * 6));
    else { const l = i[0] + i[1], r = i[3] + i[4]; turn = (r - l) * 2 + 0.25; }
    if (i[2] > 0.6) turn = i[1] > i[3] ? 1 : -1;
    return [turn, seesFood ? 1 : 0.6, 0, 0]; }, genome: [] }));
  return Sim.runEpisode(brains, task, { comms: false, ticks: 1000, seed }).summary.score;
}
for (const t of Object.keys(Sim.TASKS)) console.log(t.padEnd(9), 'oracle score', mean([1, 2, 3, 4, 5].map(s => oracle(t, s * 31))).toFixed(2));
