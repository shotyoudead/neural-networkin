const { Worker } = require('worker_threads'), os = require('os'), path = require('path');
// Runs jobs across all cores; resolves with results array.
module.exports = function runJobs(jobs, onProgress) {
  return new Promise(resolve => {
    const N = Math.min(os.cpus().length, jobs.length), results = []; let next = 0, done = 0;
    const feed = w => { if (next < jobs.length) w.postMessage(jobs[next++]); else w.terminate(); };
    for (let i = 0; i < N; i++) {
      const w = new Worker(path.join(__dirname, 'worker.js'));
      w.on('message', r => { results.push(r); done++; onProgress && onProgress(done, jobs.length); if (done === jobs.length) resolve(results); else feed(w); });
      feed(w);
    }
  });
};
