// Balance sweep across skill ratios (0.7 ~ 1.0) and multiple seeds
import { runMatchSim } from './sim.js';

const ratios = [1.0, 0.95, 0.9, 0.85, 0.8, 0.7];
const seeds = [11, 22, 33, 44, 55, 66];

console.log('=== Math War Balance Sweep (20 bots, 6 seeds per skill ratio) ===\n');
const summary = [];

for (const skillB of ratios) {
  let winsA = 0;
  let winsB = 0;
  let draws = 0;
  let totalWallMin = 0;
  let minWallMin = Infinity;
  let maxWallMin = 0;
  let noBuildCount = 0;
  let fastEndCount = 0;

  for (const seed of seeds) {
    const r = runMatchSim({ seed, skillA: 1.0, skillB });
    if (r.winner === 'A') winsA++;
    else if (r.winner === 'B') winsB++;
    else draws++;
    totalWallMin += r.wallTimeMin;
    if (r.wallTimeMin < minWallMin) minWallMin = r.wallTimeMin;
    if (r.wallTimeMin > maxWallMin) maxWallMin = r.wallTimeMin;
    if (r.towersBuilt.A === 0 || r.towersBuilt.B === 0) noBuildCount++;
    if (r.wallTimeMin < 5) fastEndCount++;
  }

  summary.push({
    'Skill A:B': `1.00 : ${skillB.toFixed(2)}`,
    'A Win': winsA,
    'B Win': winsB,
    Draw: draws,
    'Avg Min': (totalWallMin / seeds.length).toFixed(1),
    'Min~Max Min': `${minWallMin.toFixed(1)}~${maxWallMin.toFixed(1)}`,
    'NoTowerBuild': noBuildCount,
    '<5min End': fastEndCount,
  });
}

console.table(summary);
