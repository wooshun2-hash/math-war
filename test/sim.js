// Full-match balance simulation with 20 bots (10 vs 10)
import { Game } from '../shared/game.js';
import { LANE_IDS } from '../shared/map.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function runMatchSim({
  seed = 42,
  botsPerTeam = 10,
  skillA = 1.0,
  skillB = 1.0,
  cfg = {},
  verbose = false,
} = {}) {
  const rng = mulberry32(seed);
  const game = new Game(cfg, rng);
  game.start();

  // Create bots (10 per team = 20 total)
  const bots = [];
  for (const team of ['A', 'B']) {
    const teamSkill = team === 'A' ? skillA : skillB;
    for (let i = 0; i < botsPerTeam; i++) {
      const pid = `bot_${team}_${i}`;
      game.joinPlayer(pid, team, `${team}봇${i + 1}`);
      // Mix of tiers (40% easy, 40% mid, 20% hard)
      const r = i / botsPerTeam;
      const tier = r < 0.4 ? 'easy' : r < 0.8 ? 'mid' : 'hard';
      game.setPlayerTier(pid, tier);
      const baseSolveSec = tier === 'easy' ? 16 : tier === 'mid' ? 28 : 48;
      const accuracy = Math.min(0.96, (tier === 'easy' ? 0.88 : tier === 'mid' ? 0.78 : 0.68) * (0.7 + 0.3 * teamSkill));
      bots.push({
        pid,
        team,
        tier,
        baseSolveSec: baseSolveSec / teamSkill,
        accuracy,
        nextActAt: rng() * 12 + 3,
      });
    }
  }

  // Both classrooms keep mic on with realistic noise (~35..52)
  game.reportNoise('A', 40);
  game.reportNoise('B', 40);

  const dt = 0.2;
  let realElapsed = 0;
  let totalTowersBuilt = { A: 0, B: 0 };
  let totalTowersDestroyed = { A: 0, B: 0 };

  while (game.status !== 'ended' && realElapsed < 3600) {
    game.tick(dt);
    realElapsed += dt;

    // Drain events to count tower builds/destroys
    for (const ev of game.drainEvents()) {
      if (ev.type === 'tower_build') totalTowersBuilt[ev.team]++;
      if (ev.type === 'tower_destroy') totalTowersDestroyed[ev.team]++;
    }

    // Update classroom noise every ~5s
    if (Math.floor(realElapsed) % 5 === 0 && Math.abs(realElapsed - Math.round(realElapsed)) < dt) {
      game.reportNoise('A', 34 + rng() * 20);
      game.reportNoise('B', 34 + rng() * 20);
    }

    if (game.status !== 'playing') continue;

    for (const bot of bots) {
      if (game.elapsed >= bot.nextActAt) {
        const p = game.players.get(bot.pid);
        if (p && p.problem && game.elapsed >= p.cooldownUntil) {
          // Pick lane: 60% most threatened, 40% random
          let lane = LANE_IDS[Math.floor(rng() * 3)];
          if (rng() < 0.6) {
            lane = LANE_IDS.reduce((best, id) => {
              const l = game.lanes[id];
              const bL = game.lanes[best];
              const th = bot.team === 'A' ? 1 - l.front / l.total : l.front / l.total;
              const bTh = bot.team === 'A' ? 1 - bL.front / bL.total : bL.front / bL.total;
              return th > bTh ? id : best;
            }, 'mid');
          }
          const isRight = rng() < bot.accuracy;
          const ans = isRight ? String(p.problem.answer) : '999999';
          game.submitAnswer(bot.pid, ans, lane);
        }
        bot.nextActAt = game.elapsed + bot.baseSolveSec * (0.65 + rng() * 0.7);
      }
    }
  }

  const snap = game.getSnapshot();
  const out = {
    seed,
    skillA,
    skillB,
    wallTimeMin: Number((realElapsed / 60).toFixed(1)),
    gameTimeMin: Number((game.elapsed / 60).toFixed(1)),
    winner: game.result?.winner || 'none',
    winReason: game.result?.winReason || '',
    hpA: `${snap.teams.A.baseHp}/${snap.teams.A.baseMaxHp} (Lv${snap.teams.A.baseLevel})`,
    hpB: `${snap.teams.B.baseHp}/${snap.teams.B.baseMaxHp} (Lv${snap.teams.B.baseLevel})`,
    solvedA: snap.teams.A.totalSolved,
    solvedB: snap.teams.B.totalSolved,
    towersBuilt: totalTowersBuilt,
    towersDestroyed: totalTowersDestroyed,
  };

  if (verbose) {
    console.log('=== Single Match Simulation (20 bots, equal skill) ===');
    console.table([out]);
    console.log('Lanes at end:');
    for (const id of LANE_IDS) {
      const l = snap.lanes[id];
      console.log(
        `  ${id}: front=${(l.frontFrac * 100).toFixed(1)}% | pool A=(${l.pool.A.n}, e:${l.pool.A.e}) B=(${l.pool.B.n}, e:${l.pool.B.e}) | towers=${l.towers.map((t) => `${t.team}L${t.level}`).join(' ')}`
      );
    }
  }

  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMatchSim({ seed: 42, verbose: true });
}
