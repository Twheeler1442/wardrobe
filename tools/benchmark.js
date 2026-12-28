/* Does asking smart questions teach the taste model faster than random ones?
   A simulated person with fixed hidden tastes and noisy answers, 8 runs each, scored on 800 unseen pairs.
   node tools/benchmark.js */
const { train } = require('../test/engine.test.js'), mean = (a, n) => { let s = 0; for (let k = 1; k <= 8; k++) s += train(a, n, k * 7).acc; return (s / 8 * 100).toFixed(0) + '%'; };
process.on('exit', () => { }); const rows = [5, 10, 20, 40].map(n => ({ picks: n, 'smart pairs': mean(true, n), 'random pairs': mean(false, n) })); console.table(rows);
