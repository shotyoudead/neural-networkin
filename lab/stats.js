exports.mean = a => a.reduce((x, y) => x + y, 0) / a.length;
exports.sd = a => { const m = exports.mean(a); return Math.sqrt(exports.mean(a.map(v => (v - m) ** 2))); };
