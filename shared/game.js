// Pure-JS Authoritative Game Engine (shared between Cloudflare DO & Node balance tests)
import { LANE_IDS, LANES, TOWER_FRACTIONS, getLaneLength } from './map.js';
import { ALL_TOPIC_IDS, normalizeTopics, generateProblem, checkAnswer } from './problems.js';

export const TIER_REWARDS = {
  easy: { soldiers: 1, elites: 0, exp: 10, gold: 10 },
  mid: { soldiers: 2, elites: 0, exp: 25, gold: 25 },
  hard: { soldiers: 3, elites: 0, exp: 60, gold: 60 },
};

export const POTION_COST = 150;
export const POTION_HEAL = 60;
export const MAX_STAT_LEVEL = 10;
export const STAT_UPGRADE_COSTS = [30, 50, 80, 120, 180, 260, 370, 510, 690, 920];
export function statUpgradeCost(level) {
  return STAT_UPGRADE_COSTS[level] ?? 9999;
}

export const TIMELINE = [
  { id: 'battle', type: 'phase', phase: 1, duration: 1800, spawnMult: 1.0, label: '전투 진행 중 (30분)' },
];

export const DEFAULT_CONFIG = {
  noiseThreshold: 45,
  timeScale: 1.0,
  baseMaxHp: 5000,
  mode: 'vs', // 'vs' (two classes) | 'intra' (single class)
  teamNames: { A: '5반', B: '6반' },
  topics: [...ALL_TOPIC_IDS],
  // Tunable combat constants (calibrated via test/sim.js & test/sweep.js)
  marchSpeed: 10,
  combatLossRate: 0.25,
  combatFrontCap: 20,
  frontMoveSpeed: 7,
  baseDamageRate: 0.5,
  baseDamageCap: 200,
  towerDamageRate: 0.75,
  towerDamageCap: 200,
  towerRange: 18,
  towerStopMargin: 6,
  baseStopMargin: 12,
  problemTimeoutSec: 90,
  wrongCooldownSec: 3,
  noiseBonusInterval: 10,
  noiseBonusSoldiers: 2,
};

export class Game {
  constructor(cfg = {}, rng = Math.random) {
    this.rng = rng;
    this.cfg = { ...DEFAULT_CONFIG, ...cfg };
    if (cfg.teamNames) {
      this.cfg.teamNames = { ...DEFAULT_CONFIG.teamNames, ...cfg.teamNames };
    }
    this.cfg.mode = cfg.mode === 'intra' ? 'intra' : 'vs';
    this.cfg.topics = normalizeTopics(cfg.topics);
    this.reset();
  }

  reset() {
    this.status = 'lobby'; // lobby | playing | plan | paused | ended
    this.prevStatusBeforePause = 'playing';
    this.stageIdx = 0;
    this.stageRemaining = TIMELINE[0].duration;
    this.elapsed = 0; // total active game seconds
    this.manualPlanRemaining = 0;
    this.planCallerTeam = null;
    this.autoStartRemaining = 0;

    this.teams = {
      A: this._createTeamState('A'),
      B: this._createTeamState('B'),
    };

    this.lanes = {};
    for (const id of LANE_IDS) {
      const total = getLaneLength(id);
      this.lanes[id] = {
        id,
        total,
        front: total * 0.5,
        pool: {
          A: { n: 0, e: 0, atkMult: 1, spdMult: 1, defMult: 1 },
          B: { n: 0, e: 0, atkMult: 1, spdMult: 1, defMult: 1 },
        },
        marching: [], // { id, team, n, e, pos, source }
        towers: TOWER_FRACTIONS.map((frac, slot) => {
          const team = slot < 2 ? 'A' : 'B';
          // Innermost tower (slot 0 for A, slot 3 for B) starts built at Lv1
          const built = slot === 0 || slot === 3;
          return {
            slot,
            team,
            frac,
            dist: frac * total,
            level: built ? 1 : 0,
            hp: built ? 1600 : 0,
            maxHp: built ? 1600 : 0,
            destroyed: false,
            shooting: false,
          };
        }),
        inCombat: false,
        clashing: false,
        blockedBy: null, // { team, slot } if front is blocked by a tower
      };
    }

    this.players = new Map(); // pid -> player state
    this.logs = []; // recent herald logs
    this.events = []; // transient 3D visual events drained each broadcast
    this.eventSeq = 0;
    this.marchSeq = 0;
    this.result = null;
    this._addLog('system', '전장이 준비되었습니다. 교사가 전투를 시작하면 행군이 시작됩니다.');
  }

  _createTeamState(team) {
    return {
      team,
      baseHp: this.cfg.baseMaxHp,
      baseMaxHp: this.cfg.baseMaxHp,
      baseLevel: 0, // 0..3
      exp: 0,
      totalExp: 0,
      totalSolved: 0,
      totalSoldiersSpawned: 0,
      noiseLevel: 0,
      noiseActive: false,
      noiseQuietTimer: 0,
      noiseBonuses: 0,
      lastNoiseAt: 0,
      ready: false,
      timeoutsLeft: 2,
      ultCharges: this.cfg.mode === 'intra' ? 0 : 1,
    };
  }

  _addLog(type, text, team = null) {
    const entry = {
      id: ++this.eventSeq,
      t: Math.round(this.elapsed),
      type,
      team,
      text,
    };
    this.logs.push(entry);
    if (this.logs.length > 40) this.logs.shift();
  }

  _pushEvent(type, payload = {}) {
    this.events.push({ id: ++this.eventSeq, type, t: this.elapsed, ...payload });
    if (this.events.length > 80) this.events.shift();
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  // ---- Controls ----
  start() {
    if (this.status !== 'lobby') return;
    this.autoStartRemaining = 0;
    this.status = 'playing';
    this.stageIdx = 0;
    this.stageRemaining = TIMELINE[0].duration;
    this._addLog('phase', '⚔️ 전투가 시작되었습니다! 성채를 함락시켜 승리하세요!');
    this._pushEvent('phase_change', { stage: TIMELINE[0].id });
  }

  pause() {
    if (this.status === 'playing' || this.status === 'plan') {
      this.prevStatusBeforePause = this.status;
      this.status = 'paused';
      this._addLog('system', '⏸️ 경기가 일시정지되었습니다.');
    }
  }

  resume() {
    if (this.status === 'paused') {
      this.status = this.prevStatusBeforePause || 'playing';
      this._addLog('system', '▶️ 경기가 재개되었습니다.');
    }
  }

  requestTimeout(team) {
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
    const cleanTeam = team === 'B' ? 'B' : 'A';
    const tm = this.teams[cleanTeam];
    if (tm.timeoutsLeft <= 0) return { ok: false, reason: 'no_timeouts' };
    tm.timeoutsLeft -= 1;
    this.manualPlanRemaining = 60;
    this.planCallerTeam = cleanTeam;
    this.status = 'plan';
    const tName = this.cfg.teamNames[cleanTeam];
    this._addLog('plan', `⏱️ ${tName} 담임 선생님이 1분 작전타임을 요청했습니다! (남은 횟수 ${tm.timeoutsLeft}회)`, cleanTeam);
    this._pushEvent('plan_start', { manual: true, team: cleanTeam });
    return { ok: true, timeoutsLeft: tm.timeoutsLeft };
  }

  endTimeout() {
    if (this.status !== 'plan') return;
    this.manualPlanRemaining = 0;
    this.planCallerTeam = null;
    this.status = 'playing';
    this._addLog('phase', '⚔️ 작전타임 종료! 전투를 재개합니다.');
    this._pushEvent('plan_end', {});
  }

  countEnemiesInTerritory(team) {
    const cleanTeam = team === 'B' ? 'B' : 'A';
    const enemy = cleanTeam === 'A' ? 'B' : 'A';
    let total = 0;
    for (const id of LANE_IDS) {
      const l = this.lanes[id];
      const frontFrac = l.front / l.total;
      const inMyHalf = cleanTeam === 'A' ? frontFrac <= 0.52 : frontFrac >= 0.48;
      if (inMyHalf) {
        total += l.pool[enemy].n + 8 * l.pool[enemy].e;
      }
      for (const m of l.marching) {
        if (m.team !== enemy) continue;
        const mFrac = m.pos / l.total;
        if (cleanTeam === 'A' ? mFrac <= 0.52 : mFrac >= 0.48) {
          total += m.n + 8 * m.e;
        }
      }
    }
    return Math.round(total);
  }

  useUltimate(team) {
    if (this.cfg.mode === 'intra') return { ok: false, reason: 'disabled_in_intra' };
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
    const cleanTeam = team === 'B' ? 'B' : 'A';
    const tm = this.teams[cleanTeam];
    if (tm.ultCharges <= 0) return { ok: false, reason: 'no_ult' };

    const enemy = cleanTeam === 'A' ? 'B' : 'A';
    let wipedPower = 0;

    for (const id of LANE_IDS) {
      const l = this.lanes[id];
      const frontFrac = l.front / l.total;
      const inMyHalf = cleanTeam === 'A' ? frontFrac <= 0.52 : frontFrac >= 0.48;
      if (inMyHalf) {
        wipedPower += l.pool[enemy].n + 8 * l.pool[enemy].e;
        l.pool[enemy].n = 0;
        l.pool[enemy].e = 0;
      }
      const kept = [];
      for (const m of l.marching) {
        if (m.team === enemy) {
          const mFrac = m.pos / l.total;
          if (cleanTeam === 'A' ? mFrac <= 0.52 : mFrac >= 0.48) {
            wipedPower += m.n + 8 * m.e;
            continue;
          }
        }
        kept.push(m);
      }
      l.marching = kept;
    }

    const wiped = Math.round(wipedPower);
    if (wiped <= 0) {
      return { ok: false, reason: 'no_enemy_in_territory' };
    }

    tm.ultCharges -= 1;
    const tName = this.cfg.teamNames[cleanTeam];
    this._addLog('ult', `⚡ ${tName} 담임 궁극기 [진영 수호] 발동! 우리 진영 침입 적군 ${wiped}명 전멸!`, cleanTeam);
    this._pushEvent('ult_purge', { team: cleanTeam, wiped });
    return { ok: true, wiped, ultCharges: tm.ultCharges };
  }

  callPlan() {
    if (this.status !== 'playing') return;
    this.manualPlanRemaining = 60;
    this.planCallerTeam = null;
    this.status = 'plan';
    this._addLog('plan', '📣 작전타임이 시작되었습니다! (60초)');
    this._pushEvent('plan_start', { manual: true });
  }

  skipPhase() {
    if (this.status === 'lobby') {
      this.start();
      return;
    }
    if (this.status === 'plan') {
      this.endTimeout();
    }
  }

  endMatch(reason = 'manual') {
    if (this.status === 'ended') return;
    this._finish(reason);
  }

  restartMatch() {
    // Keep currently connected players in the room, reset battlefield & stats back to lobby
    const kept = [];
    for (const p of this.players.values()) {
      if (p.connected) kept.push({ pid: p.pid, team: p.team, name: p.name, tier: p.tier });
    }
    this.reset();
    for (const kp of kept) {
      const np = this.joinPlayer(kp.pid, kp.team, kp.name);
      if (np && kp.tier && TIER_REWARDS[kp.tier]) {
        np.tier = kp.tier;
        this._issueProblem(np, kp.tier);
      }
    }
    this._addLog('system', '🔄 새 경기가 준비되었습니다! 대기실에서 준비완료 후 시작하세요.');
  }

  updateConfig(partial = {}) {
    if (typeof partial.noiseThreshold === 'number') {
      this.cfg.noiseThreshold = Math.max(5, Math.min(100, partial.noiseThreshold));
    }
    if (typeof partial.timeScale === 'number') {
      this.cfg.timeScale = Math.max(0.25, Math.min(20, partial.timeScale));
    }
    if (typeof partial.baseMaxHp === 'number' && partial.baseMaxHp >= 500) {
      const oldMax = this.cfg.baseMaxHp;
      const newMax = Math.round(partial.baseMaxHp);
      this.cfg.baseMaxHp = newMax;
      for (const t of ['A', 'B']) {
        const tm = this.teams[t];
        const ratio = tm.baseMaxHp > 0 ? tm.baseHp / tm.baseMaxHp : 1;
        tm.baseMaxHp = newMax + tm.baseLevel * 1000;
        tm.baseHp = Math.min(tm.baseMaxHp, Math.round(tm.baseMaxHp * ratio));
      }
      if (oldMax !== newMax) {
        this._addLog('system', `⚙️ 성채 기본 체력이 ${newMax}로 조정되었습니다.`);
      }
    }
  }

  // ---- Players & Math ----
  joinPlayer(pid, team, name) {
    const cleanTeam = team === 'B' ? 'B' : 'A';
    const cleanName = String(name || '학생').trim().slice(0, 16) || '학생';
    let p = this.players.get(pid);
    if (!p) {
      p = {
        pid,
        team: cleanTeam,
        name: cleanName,
        connected: true,
        tier: 'easy',
        streak: 0,
        maxStreak: 0,
        solved: 0,
        wrong: 0,
        gold: 0,
        goldEarned: 0,
        atkLevel: 0,
        spdLevel: 0,
        defLevel: 0,
        soldiersSpawned: 0,
        lastTemplateId: null,
        problem: null,
        problemIssuedAt: 0,
        cooldownUntil: 0,
      };
      this.players.set(pid, p);
      this._issueProblem(p, 'easy');
    } else {
      p.connected = true;
      p.team = cleanTeam;
      p.name = cleanName;
      if (!p.problem) this._issueProblem(p, p.tier);
    }
    return p;
  }

  leavePlayer(pid) {
    const p = this.players.get(pid);
    if (p) p.connected = false;
  }

  kickPlayer(pid) {
    const p = this.players.get(pid);
    if (!p) return null;
    this.players.delete(pid);
    return p;
  }

  setPlayerTier(pid, tier) {
    const p = this.players.get(pid);
    if (!p) return null;
    if (!TIER_REWARDS[tier]) return null;
    if (p.tier !== tier) {
      p.tier = tier;
      this._issueProblem(p, tier);
    }
    return this.getPlayerState(pid);
  }

  _issueProblem(p, tier) {
    const prob = generateProblem(tier, p.lastTemplateId, this.rng, this.cfg.topics);
    p.problem = prob;
    p.lastTemplateId = prob.templateId;
    p.problemIssuedAt = this.elapsed;
  }

  submitAnswer(pid, rawAnswer, laneId = 'mid') {
    const p = this.players.get(pid);
    if (!p || !p.problem) return { ok: false, reason: 'no_player' };
    if (this.status !== 'playing') {
      return { ok: false, reason: 'not_playing', state: this.getPlayerState(pid) };
    }
    if (this.elapsed < p.cooldownUntil) {
      return {
        ok: false,
        reason: 'cooldown',
        remaining: Math.ceil(p.cooldownUntil - this.elapsed),
        state: this.getPlayerState(pid),
      };
    }

    const chosenLane = LANE_IDS.includes(laneId) ? laneId : 'mid';
    const isCorrect = checkAnswer(rawAnswer, p.problem.answer);

    if (!isCorrect) {
      p.wrong += 1;
      p.streak = 0;
      const cd = Math.max(1.0, this.cfg.wrongCooldownSec - p.spdLevel * 0.2);
      p.cooldownUntil = this.elapsed + cd;
      const tm = this.teams[p.team];
      tm.baseHp = Math.max(0, tm.baseHp - 5);
      if (tm.baseHp <= 0) {
        this._finish('base_destroyed');
      }
      return {
        ok: true,
        correct: false,
        hpPenalty: 5,
        cooldown: Number(cd.toFixed(1)),
        state: this.getPlayerState(pid),
      };
    }

    // Correct!
    p.solved += 1;
    p.streak += 1;
    if (p.streak > p.maxStreak) p.maxStreak = p.streak;

    const reward = TIER_REWARDS[p.tier] || TIER_REWARDS.easy;
    const mult = this._calcSpawnMultiplier(p.team, p.streak);
    const stage = TIMELINE[this.stageIdx] || TIMELINE[0];
    const soldiers = Math.max(1, Math.round(reward.soldiers * mult));
    const elites = reward.elites;
    const expGain = Math.round(reward.exp * (stage.spawnMult || 1.0));
    const goldGain = reward.gold + Math.min(10, Math.max(0, p.streak - 1) * 2);

    const tm = this.teams[p.team];
    tm.exp += expGain;
    tm.totalExp += expGain;
    tm.totalSolved += 1;
    tm.totalSoldiersSpawned += soldiers + elites * 8;

    p.gold += goldGain;
    p.goldEarned += goldGain;
    p.soldiersSpawned += soldiers + elites * 8;

    // Dispatch marching squad with ONLY this student's ATK / SPD / DEF stats (strong RPG scaling!)
    const squadStats = {
      atkMult: 1 + p.atkLevel * 0.30,
      spdMult: 1 + p.spdLevel * 0.20,
      defMult: 1 + p.defLevel * 0.35,
      upgradeLv: p.atkLevel + p.spdLevel + p.defLevel,
    };
    this._spawnMarching(p.team, chosenLane, soldiers, elites, 'solve', squadStats);

    // Check auto-upgrade immediately using team EXP
    this._tryAutoUpgrades(p.team);

    // Issue next problem
    this._issueProblem(p, p.tier);

    return {
      ok: true,
      correct: true,
      soldiers,
      elites,
      exp: expGain,
      gold: goldGain,
      lane: chosenLane,
      mult: Number(mult.toFixed(2)),
      state: this.getPlayerState(pid),
    };
  }

  giveUpProblem(pid) {
    const p = this.players.get(pid);
    if (!p) return { ok: false, reason: 'no_player' };
    if (this.status !== 'playing') {
      return { ok: false, reason: 'not_playing', state: this.getPlayerState(pid) };
    }
    p.streak = 0;
    p.cooldownUntil = Math.max(p.cooldownUntil, this.elapsed + 1.5);
    const tm = this.teams[p.team];
    tm.baseHp = Math.max(0, tm.baseHp - 5);
    if (tm.baseHp <= 0) {
      this._finish('base_destroyed');
    }
    this._issueProblem(p, p.tier);
    return { ok: true, hpPenalty: 5, state: this.getPlayerState(pid) };
  }

  buyPotion(pid) {
    const p = this.players.get(pid);
    if (!p) return { ok: false, reason: 'no_player' };
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing', state: this.getPlayerState(pid) };
    const tm = this.teams[p.team];
    if (tm.baseHp >= tm.baseMaxHp) {
      return { ok: false, reason: 'full_hp', state: this.getPlayerState(pid) };
    }
    if (p.gold < POTION_COST) {
      return { ok: false, reason: 'no_gold', cost: POTION_COST, state: this.getPlayerState(pid) };
    }
    p.gold -= POTION_COST;
    const before = tm.baseHp;
    tm.baseHp = Math.min(tm.baseMaxHp, tm.baseHp + POTION_HEAL);
    const healed = Math.round(tm.baseHp - before);
    const tName = this.cfg.teamNames[p.team];
    this._addLog('upgrade', `🧪 ${tName} ${p.name} 학생이 성채 회복 포션 사용! (+${healed} HP)`, p.team);
    this._pushEvent('potion_heal', { team: p.team, healed, name: p.name });
    return { ok: true, healed, state: this.getPlayerState(pid) };
  }

  upgradePlayerStat(pid, stat) {
    const p = this.players.get(pid);
    if (!p) return { ok: false, reason: 'no_player' };
    if (this.status !== 'playing' && this.status !== 'plan') {
      return { ok: false, reason: 'not_playing', state: this.getPlayerState(pid) };
    }
    const keyMap = { atk: 'atkLevel', spd: 'spdLevel', def: 'defLevel' };
    const field = keyMap[stat];
    if (!field) return { ok: false, reason: 'invalid_stat', state: this.getPlayerState(pid) };
    const curLv = p[field];
    if (curLv >= MAX_STAT_LEVEL) {
      return { ok: false, reason: 'max_level', state: this.getPlayerState(pid) };
    }
    const cost = statUpgradeCost(curLv);
    if (p.gold < cost) {
      return { ok: false, reason: 'no_gold', cost, state: this.getPlayerState(pid) };
    }
    p.gold -= cost;
    p[field] = curLv + 1;
    return { ok: true, stat, level: p[field], cost, state: this.getPlayerState(pid) };
  }

  _calcSpawnMultiplier(team, streak) {
    const stage = TIMELINE[this.stageIdx] || TIMELINE[0];
    const phaseMult = stage.spawnMult || 1.0;

    // Population balance factor (0.7 ~ 1.4)
    const countA = Math.max(1, this._countConnected('A'));
    const countB = Math.max(1, this._countConnected('B'));
    const myCount = team === 'A' ? countA : countB;
    const oppCount = team === 'A' ? countB : countA;
    const popFactor = Math.max(0.7, Math.min(1.4, oppCount / myCount));

    // Comeback factor: if my base HP ratio < 80% of opponent's base HP ratio -> x1.15
    const myTm = this.teams[team];
    const oppTm = this.teams[team === 'A' ? 'B' : 'A'];
    const myHpRatio = myTm.baseHp / myTm.baseMaxHp;
    const oppHpRatio = oppTm.baseHp / oppTm.baseMaxHp;
    const comebackFactor = myHpRatio < oppHpRatio * 0.8 ? 1.15 : 1.0;

    // Streak bonus: +5% per streak above 1, max x1.25
    const streakFactor = Math.min(1.25, 1 + Math.max(0, streak - 1) * 0.05);

    // Base level bonus: +4% per level
    const baseLevelFactor = 1 + myTm.baseLevel * 0.04;

    return phaseMult * popFactor * comebackFactor * streakFactor * baseLevelFactor;
  }

  _countConnected(team) {
    let c = 0;
    for (const p of this.players.values()) {
      if (p.team === team && p.connected) c++;
    }
    return c;
  }

  _spawnMarching(team, laneId, soldiers, elites, source = 'solve', stats = {}) {
    const lane = this.lanes[laneId];
    const startPos = team === 'A' ? 0 : lane.total;
    lane.marching.push({
      id: ++this.marchSeq,
      team,
      n: soldiers,
      e: elites,
      pos: startPos,
      atkMult: stats.atkMult || 1.0,
      spdMult: stats.spdMult || 1.0,
      defMult: stats.defMult || 1.0,
      upgradeLv: stats.upgradeLv || 0,
      source,
    });
    this._pushEvent('spawn', { team, lane: laneId, n: soldiers, e: elites, source });
  }

  _mergeSquadIntoPool(pool, m) {
    const oldPow = pool.n + 8 * pool.e;
    const addPow = m.n + 8 * m.e;
    const totalPow = oldPow + addPow;
    if (totalPow > 0) {
      pool.atkMult = (pool.atkMult * oldPow + (m.atkMult || 1) * addPow) / totalPow;
      pool.spdMult = (pool.spdMult * oldPow + (m.spdMult || 1) * addPow) / totalPow;
      pool.defMult = (pool.defMult * oldPow + (m.defMult || 1) * addPow) / totalPow;
    }
    pool.n += m.n;
    pool.e += m.e;
  }

  // ---- Noise & Lobby Ready Input ----
  reportNoise(team, level) {
    const tm = this.teams[team === 'B' ? 'B' : 'A'];
    tm.noiseActive = true;
    tm.noiseLevel = Math.max(0, Math.min(100, Number(level) || 0));
    tm.lastNoiseAt = this.elapsed;
  }

  setTeamReady(team, ready) {
    if (this.status !== 'lobby') return;
    const cleanTeam = team === 'B' ? 'B' : 'A';
    const tm = this.teams[cleanTeam];
    const next = Boolean(ready);
    if (tm.ready === next) return;
    tm.ready = next;
    const tName = this.cfg.teamNames[cleanTeam];
    this._addLog(
      'system',
      next ? `✅ ${tName} 담임 선생님이 준비 완료했습니다!` : `⏳ ${tName} 준비 완료가 취소되었습니다.`,
      cleanTeam
    );

    if (this.teams.A.ready && this.teams.B.ready) {
      this.autoStartRemaining = 5;
      this._addLog('system', '⚔️ 양 반 모두 준비완료! 5초 뒤 전투가 자동 시작됩니다!');
    } else if (this.autoStartRemaining > 0) {
      this.autoStartRemaining = 0;
      this._addLog('system', '⏸️ 준비 취소로 자동 시작 카운트다운이 중단되었습니다.');
    }
  }

  // ---- Auto Upgrade System (No Voting) ----
  getNextUpgradeTarget(team) {
    const tm = this.teams[team];
    const threatOf = (laneId) => {
      const l = this.lanes[laneId];
      return team === 'A' ? 1 - l.front / l.total : l.front / l.total;
    };
    const sortedLanes = [...LANE_IDS].sort((a, b) => threatOf(b) - threatOf(a));
    const teamSlots = team === 'A' ? [0, 1] : [3, 2]; // inner first

    // (a) Build empty or destroyed tower slot (new: 1200 EXP, rebuild: 1000 EXP)
    for (const laneId of sortedLanes) {
      const lane = this.lanes[laneId];
      for (const slot of teamSlots) {
        const tw = lane.towers[slot];
        if (tw.level === 0) {
          const cost = tw.destroyed ? 1000 : 1200;
          return {
            kind: 'build_tower',
            lane: laneId,
            slot,
            cost,
            label: `${this._laneKo(laneId)} 거점 ${tw.destroyed ? '재건' : '건설'}`,
          };
        }
      }
    }

    // (b) Repair tower with HP < 50% (cost 800 EXP)
    for (const laneId of sortedLanes) {
      const lane = this.lanes[laneId];
      for (const slot of teamSlots) {
        const tw = lane.towers[slot];
        if (tw.level > 0 && tw.hp < tw.maxHp * 0.5) {
          return {
            kind: 'repair_tower',
            lane: laneId,
            slot,
            cost: 800,
            label: `${this._laneKo(laneId)} 거점 긴급 수리`,
          };
        }
      }
    }

    // (c) All towers Lv2 -> Base Lv1 -> All towers Lv3 -> Base Lv2 -> Base Lv3
    // c1: any tower Lv1 -> Lv2 (cost 1600 EXP)
    for (const laneId of sortedLanes) {
      const lane = this.lanes[laneId];
      for (const slot of teamSlots) {
        const tw = lane.towers[slot];
        if (tw.level === 1) {
          return {
            kind: 'upgrade_tower',
            lane: laneId,
            slot,
            targetLevel: 2,
            cost: 1600,
            label: `${this._laneKo(laneId)} 거점 Lv2 강화`,
          };
        }
      }
    }
    // c2: Base Lv0 -> Lv1 (cost 2400 EXP)
    if (tm.baseLevel < 1) {
      return { kind: 'upgrade_base', targetLevel: 1, cost: 2400, label: '성채 Lv1 강화' };
    }
    // c3: any tower Lv2 -> Lv3 (cost 3200 EXP)
    for (const laneId of sortedLanes) {
      const lane = this.lanes[laneId];
      for (const slot of teamSlots) {
        const tw = lane.towers[slot];
        if (tw.level === 2) {
          return {
            kind: 'upgrade_tower',
            lane: laneId,
            slot,
            targetLevel: 3,
            cost: 3200,
            label: `${this._laneKo(laneId)} 거점 Lv3 강화`,
          };
        }
      }
    }
    // c4: Base Lv1 -> Lv2 (cost 4800 EXP)
    if (tm.baseLevel < 2) {
      return { kind: 'upgrade_base', targetLevel: 2, cost: 4800, label: '성채 Lv2 강화' };
    }
    // c5: Base Lv2 -> Lv3 (cost 7200 EXP)
    if (tm.baseLevel < 3) {
      return { kind: 'upgrade_base', targetLevel: 3, cost: 7200, label: '성채 Lv3 강화' };
    }

    // (d) Repair any damaged tower (cost 800 EXP)
    for (const laneId of sortedLanes) {
      const lane = this.lanes[laneId];
      for (const slot of teamSlots) {
        const tw = lane.towers[slot];
        if (tw.level > 0 && tw.hp < tw.maxHp) {
          return {
            kind: 'repair_tower',
            lane: laneId,
            slot,
            cost: 800,
            label: `${this._laneKo(laneId)} 거점 수리`,
          };
        }
      }
    }

    return null;
  }

  _tryAutoUpgrades(team) {
    const tm = this.teams[team];
    let guard = 0;
    while (guard++ < 6) {
      const target = this.getNextUpgradeTarget(team);
      if (!target || tm.exp < target.cost) break;

      tm.exp = Math.round(tm.exp - target.cost);
      const tName = this.cfg.teamNames[team];

      if (target.kind === 'build_tower') {
        const tw = this.lanes[target.lane].towers[target.slot];
        tw.level = 1;
        tw.maxHp = 1600;
        tw.hp = 1600;
        tw.destroyed = false;
        this._addLog('upgrade', `🏰 ${tName} ${target.label} 완료!`, team);
        this._pushEvent('tower_build', { team, lane: target.lane, slot: target.slot, level: 1, label: target.label });
      } else if (target.kind === 'repair_tower') {
        const tw = this.lanes[target.lane].towers[target.slot];
        tw.hp = tw.maxHp;
        this._addLog('upgrade', `🔧 ${tName} ${target.label} 완료!`, team);
        this._pushEvent('tower_repair', { team, lane: target.lane, slot: target.slot, label: target.label });
      } else if (target.kind === 'upgrade_tower') {
        const tw = this.lanes[target.lane].towers[target.slot];
        tw.level = target.targetLevel;
        tw.maxHp = 1600 * tw.level;
        tw.hp = Math.min(tw.maxHp, tw.hp + 1600);
        this._addLog('upgrade', `⬆️ ${tName} ${target.label} 완료!`, team);
        this._pushEvent('tower_upgrade', {
          team,
          lane: target.lane,
          slot: target.slot,
          level: tw.level,
          label: target.label,
        });
      } else if (target.kind === 'upgrade_base') {
        tm.baseLevel = target.targetLevel;
        tm.baseMaxHp += 1000;
        tm.baseHp = Math.min(tm.baseMaxHp, tm.baseHp + 1500);
        this._addLog('upgrade', `👑 ${tName} ${target.label}! (성채 체력 회복 + 병력 보너스)`, team);
        this._pushEvent('base_upgrade', { team, level: tm.baseLevel, label: target.label });
      }
    }
  }

  _laneKo(laneId) {
    return laneId === 'top' ? '상단' : laneId === 'mid' ? '중앙' : '하단';
  }

  // ---- Main Simulation Tick (dt in real seconds, scaled by cfg.timeScale) ----
  tick(realDt) {
    if (this.status === 'lobby') {
      if (this.autoStartRemaining > 0 && this.teams.A.ready && this.teams.B.ready) {
        this.autoStartRemaining = Math.max(0, this.autoStartRemaining - Math.min(0.5, realDt));
        if (this.autoStartRemaining <= 0) {
          this.start();
        }
      }
      return;
    }
    if (this.status === 'paused' || this.status === 'ended') {
      return;
    }

    const dt = Math.min(0.5, realDt) * this.cfg.timeScale;

    // Plan timeout (simulation paused during plan, real-time 60s countdown)
    if (this.status === 'plan') {
      if (this.manualPlanRemaining > 0) {
        this.manualPlanRemaining -= Math.min(0.5, realDt);
        if (this.manualPlanRemaining <= 0) {
          this.endTimeout();
        }
      }
      return;
    }

    // Playing state
    this.elapsed += dt;
    this.stageRemaining -= dt;
    if (this.stageRemaining <= 0) {
      this._advanceStage();
      if (this.status !== 'playing') return;
    }

    // Refresh timed-out player problems (90s)
    for (const p of this.players.values()) {
      if (p.connected && p.problem && this.elapsed - p.problemIssuedAt >= this.cfg.problemTimeoutSec) {
        this._issueProblem(p, p.tier);
      }
    }

    // Noise bonus check
    for (const team of ['A', 'B']) {
      const tm = this.teams[team];
      if (tm.noiseActive && tm.noiseLevel <= this.cfg.noiseThreshold) {
        tm.noiseQuietTimer += dt;
        if (tm.noiseQuietTimer >= this.cfg.noiseBonusInterval) {
          tm.noiseQuietTimer -= this.cfg.noiseBonusInterval;
          tm.noiseBonuses += 1;
          const laneId = this._mostThreatenedLane(team);
          this._spawnMarching(team, laneId, this.cfg.noiseBonusSoldiers, 0, 'noise');
          this._addLog('noise', `🤫 ${this.cfg.teamNames[team]} 정숙 보너스! ${this._laneKo(laneId)}으로 지원군 +${this.cfg.noiseBonusSoldiers}`, team);
          this._pushEvent('noise_bonus', { team, lane: laneId, n: this.cfg.noiseBonusSoldiers });
        }
      } else {
        tm.noiseQuietTimer = Math.max(0, tm.noiseQuietTimer - dt * 0.5);
      }
    }

    // Lane simulation
    for (const laneId of LANE_IDS) {
      this._tickLane(this.lanes[laneId], dt);
    }

    // Check base destruction
    if (this.teams.A.baseHp <= 0 || this.teams.B.baseHp <= 0) {
      this._finish('base_destroyed');
    }
  }

  _mostThreatenedLane(team) {
    let best = 'mid';
    let bestThreat = -1;
    for (const id of LANE_IDS) {
      const l = this.lanes[id];
      const threat = team === 'A' ? 1 - l.front / l.total : l.front / l.total;
      if (threat > bestThreat) {
        bestThreat = threat;
        best = id;
      }
    }
    return best;
  }

  _tickLane(lane, dt) {
    // 1. Advance marching squads toward front
    const remainingMarch = [];
    for (const m of lane.marching) {
      const spd = this.cfg.marchSpeed * (m.spdMult || 1.0);
      if (m.team === 'A') {
        m.pos += spd * dt;
        if (m.pos >= lane.front) {
          this._mergeSquadIntoPool(lane.pool.A, m);
          continue;
        }
      } else {
        m.pos -= spd * dt;
        if (m.pos <= lane.front) {
          this._mergeSquadIntoPool(lane.pool.B, m);
          continue;
        }
      }
      remainingMarch.push(m);
    }
    lane.marching = remainingMarch;

    const pA = lane.pool.A.n + 8 * lane.pool.A.e;
    const pB = lane.pool.B.n + 8 * lane.pool.B.e;
    const offA = (lane.pool.A.atkMult || 1) * (1 + ((lane.pool.A.spdMult || 1) - 1) * 0.5);
    const offB = (lane.pool.B.atkMult || 1) * (1 + ((lane.pool.B.spdMult || 1) - 1) * 0.5);
    const defA = lane.pool.A.defMult || 1;
    const defB = lane.pool.B.defMult || 1;

    // 2. Frontline combat between A and B (scaled by each squad's ATK/SPD/DEF)
    lane.clashing = pA > 0.1 && pB > 0.1;
    if (lane.clashing) {
      const lossA = (this.cfg.combatLossRate * Math.min(pB, this.cfg.combatFrontCap) * offB * dt) / defA;
      const lossB = (this.cfg.combatLossRate * Math.min(pA, this.cfg.combatFrontCap) * offA * dt) / defB;
      this._applyPoolLoss(lane.pool.A, lossA);
      this._applyPoolLoss(lane.pool.B, lossB);
    }

    // 3. Towers shoot enemies in range (mitigated by squad's own DEF)
    for (const tw of lane.towers) {
      tw.shooting = false;
      if (tw.level <= 0 || tw.hp <= 0) continue;
      const enemyTeam = tw.team === 'A' ? 'B' : 'A';
      const enemyPool = lane.pool[enemyTeam];
      const enemyPower = enemyPool.n + 8 * enemyPool.e;
      if (enemyPower > 0.1 && Math.abs(lane.front - tw.dist) <= this.cfg.towerRange) {
        tw.shooting = true;
        const hpRatio = tw.hp / tw.maxHp;
        const kills = (0.40 * tw.level * (0.5 + 0.5 * hpRatio) * dt) / (enemyPool.defMult || 1);
        this._applyPoolLoss(enemyPool, kills);
      }
    }

    // Recompute power after casualties
    const powA = lane.pool.A.n + 8 * lane.pool.A.e;
    const powB = lane.pool.B.n + 8 * lane.pool.B.e;

    // 4. Front movement
    let vel = 0;
    if (powA > 0.05 && powB > 0.05) {
      vel = this.cfg.frontMoveSpeed * ((powA - powB) / (powA + powB));
    } else if (powA > 0.05) {
      vel = this.cfg.frontMoveSpeed;
    } else if (powB > 0.05) {
      vel = -this.cfg.frontMoveSpeed;
    }

    let nextFront = lane.front + vel * dt;
    lane.blockedBy = null;

    // Check if front is blocked by an enemy tower
    // Team A pushing right (+): check B towers (slots 2, 3)
    if (powA > 0.05) {
      for (const slot of [2, 3]) {
        const tw = lane.towers[slot];
        if (tw.level > 0 && tw.hp > 0) {
          const stopPos = tw.dist - this.cfg.towerStopMargin;
          if (lane.front <= stopPos + 1.5 && nextFront >= stopPos) {
            nextFront = Math.min(nextFront, stopPos);
            lane.blockedBy = { team: 'B', slot };
            const dmg = this.cfg.towerDamageRate * Math.min(powA, this.cfg.towerDamageCap) * offA * dt;
            tw.hp = Math.max(0, tw.hp - dmg);
            if (tw.hp <= 0) {
              this._destroyTower(lane, tw);
            }
            break;
          }
        }
      }
    }

    // Team B pushing left (-): check A towers (slots 1, 0)
    if (powB > 0.05) {
      for (const slot of [1, 0]) {
        const tw = lane.towers[slot];
        if (tw.level > 0 && tw.hp > 0) {
          const stopPos = tw.dist + this.cfg.towerStopMargin;
          if (lane.front >= stopPos - 1.5 && nextFront <= stopPos) {
            nextFront = Math.max(nextFront, stopPos);
            lane.blockedBy = { team: 'A', slot };
            const dmg = this.cfg.towerDamageRate * Math.min(powB, this.cfg.towerDamageCap) * offB * dt;
            tw.hp = Math.max(0, tw.hp - dmg);
            if (tw.hp <= 0) {
              this._destroyTower(lane, tw);
            }
            break;
          }
        }
      }
    }

    // Clamp to base perimeters
    const minFront = this.cfg.baseStopMargin;
    const maxFront = lane.total - this.cfg.baseStopMargin;
    lane.front = Math.max(minFront, Math.min(maxFront, nextFront));

    // 5. Base siege damage when front reaches enemy base (scaled by attacking squad's ATK/SPD)
    if (lane.front >= maxFront - 0.5 && powA > 0.05) {
      const dmg = this.cfg.baseDamageRate * Math.min(powA, this.cfg.baseDamageCap) * offA * dt;
      this.teams.B.baseHp = Math.max(0, this.teams.B.baseHp - dmg);
    }
    if (lane.front <= minFront + 0.5 && powB > 0.05) {
      const dmg = this.cfg.baseDamageRate * Math.min(powB, this.cfg.baseDamageCap) * offB * dt;
      this.teams.A.baseHp = Math.max(0, this.teams.A.baseHp - dmg);
    }

    lane.inCombat = lane.clashing || lane.blockedBy !== null ||
      (lane.front >= maxFront - 0.5 && powA > 0.05) ||
      (lane.front <= minFront + 0.5 && powB > 0.05);
  }

  _applyPoolLoss(pool, powerLoss) {
    if (powerLoss <= 0) return;
    if (pool.n >= powerLoss) {
      pool.n -= powerLoss;
      return;
    }
    const rem = powerLoss - pool.n;
    pool.n = 0;
    pool.e = Math.max(0, pool.e - rem / 8);
    if (pool.n <= 0 && pool.e <= 0) {
      pool.atkMult = 1;
      pool.spdMult = 1;
      pool.defMult = 1;
    }
  }

  _destroyTower(lane, tw) {
    tw.hp = 0;
    tw.level = 0;
    tw.destroyed = true;
    tw.shooting = false;
    const ownerName = this.cfg.teamNames[tw.team];
    this._addLog('destroy', `💥 ${ownerName} ${this._laneKo(lane.id)} 방어 거점이 파괴되었습니다!`, tw.team);
    this._pushEvent('tower_destroy', { team: tw.team, lane: lane.id, slot: tw.slot });
  }

  _advanceStage() {
    this.stageIdx += 1;
    if (this.stageIdx >= TIMELINE.length) {
      this._finish('timeout');
      return;
    }
    const next = TIMELINE[this.stageIdx];
    this.stageRemaining = next.duration;
    this.status = next.type === 'plan' ? 'plan' : 'playing';
    this._addLog(next.type === 'plan' ? 'plan' : 'phase', `🎺 ${next.label} 시작!`);
    this._pushEvent(next.type === 'plan' ? 'plan_start' : 'phase_change', {
      stage: next.id,
      label: next.label,
    });
  }

  _finish(reason) {
    this.status = 'ended';
    const ratioA = this.teams.A.baseHp / this.teams.A.baseMaxHp;
    const ratioB = this.teams.B.baseHp / this.teams.B.baseMaxHp;

    // Average territory control (0..1, >0.5 favors A)
    let territoryA = 0;
    for (const id of LANE_IDS) {
      territoryA += this.lanes[id].front / this.lanes[id].total;
    }
    territoryA /= LANE_IDS.length;
    const territoryB = 1 - territoryA;

    let winner = 'draw';
    let winReason = '무승부';

    if (this.teams.A.baseHp <= 0 && this.teams.B.baseHp > 0) {
      winner = 'B';
      winReason = '성채 함락';
    } else if (this.teams.B.baseHp <= 0 && this.teams.A.baseHp > 0) {
      winner = 'A';
      winReason = '성채 함락';
    } else if (Math.abs(ratioA - ratioB) >= 0.03) {
      winner = ratioA > ratioB ? 'A' : 'B';
      winReason = '성채 체력 우세';
    } else if (Math.abs(territoryA - territoryB) >= 0.005) {
      winner = territoryA > territoryB ? 'A' : 'B';
      winReason = '점령 영역 우세';
    } else if (this.teams.A.totalSolved !== this.teams.B.totalSolved) {
      winner = this.teams.A.totalSolved > this.teams.B.totalSolved ? 'A' : 'B';
      winReason = '정답 수 우세';
    }

    const rankTeam = (team) =>
      [...this.players.values()]
        .filter((p) => p.team === team)
        .sort((a, b) => b.soldiersSpawned - a.soldiersSpawned || b.solved - a.solved)
        .slice(0, 5)
        .map((p) => ({
          name: p.name,
          solved: p.solved,
          maxStreak: p.maxStreak,
          soldiers: Math.round(p.soldiersSpawned),
          gold: Number(p.goldEarned.toFixed(2)),
        }));

    this.result = {
      winner,
      winReason,
      reason,
      durationSec: Math.round(this.elapsed),
      ratioA: Number((ratioA * 100).toFixed(1)),
      ratioB: Number((ratioB * 100).toFixed(1)),
      territoryA: Number((territoryA * 100).toFixed(1)),
      territoryB: Number((territoryB * 100).toFixed(1)),
      solvedA: this.teams.A.totalSolved,
      solvedB: this.teams.B.totalSolved,
      mvp: {
        A: rankTeam('A'),
        B: rankTeam('B'),
      },
    };

    const msg =
      winner === 'draw'
        ? '🏁 경기 종료! 무승부입니다!'
        : `🏆 경기 종료! ${this.cfg.teamNames[winner]} 승리! (${winReason})`;
    this._addLog('end', msg, winner === 'draw' ? null : winner);
    this._pushEvent('match_end', { winner, winReason });
  }

  // ---- Snapshots ----
  getPlayerState(pid) {
    const p = this.players.get(pid);
    if (!p) return null;
    const problemElapsed = this.elapsed - p.problemIssuedAt;
    const problemRemaining = Math.max(0, this.cfg.problemTimeoutSec - problemElapsed);
    const cooldownRemaining = Math.max(0, p.cooldownUntil - this.elapsed);
    return {
      pid: p.pid,
      team: p.team,
      name: p.name,
      tier: p.tier,
      streak: p.streak,
      solved: p.solved,
      gold: Math.round(p.gold),
      goldEarned: Math.round(p.goldEarned),
      atkLevel: p.atkLevel,
      spdLevel: p.spdLevel,
      defLevel: p.defLevel,
      maxStatLevel: MAX_STAT_LEVEL,
      atkCost: statUpgradeCost(p.atkLevel),
      spdCost: statUpgradeCost(p.spdLevel),
      defCost: statUpgradeCost(p.defLevel),
      potionCost: POTION_COST,
      potionHeal: POTION_HEAL,
      cooldownRemaining: Number(cooldownRemaining.toFixed(1)),
      problemRemaining: Number(problemRemaining.toFixed(1)),
      problemTimeout: this.cfg.problemTimeoutSec,
      problem:
        this.status !== 'lobby' && p.problem
          ? {
              id: p.problem.id,
              tier: p.problem.tier,
              topic: p.problem.topic,
              text: p.problem.text,
              hint: p.problem.hint,
              answerType: p.problem.answerType || 'number',
            }
          : null,
    };
  }

  getSnapshot(events = []) {
    const stage = TIMELINE[Math.min(this.stageIdx, TIMELINE.length - 1)];
    const buildTeamSnap = (t) => {
      const tm = this.teams[t];
      const nextUpgrade = this.getNextUpgradeTarget(t);
      return {
        team: t,
        name: this.cfg.teamNames[t],
        baseHp: Math.round(tm.baseHp),
        baseMaxHp: tm.baseMaxHp,
        baseLevel: tm.baseLevel,
        exp: Math.round(tm.exp),
        totalExp: Math.round(tm.totalExp),
        gold: Math.round(tm.exp), // legacy alias for backwards compatibility
        totalSolved: tm.totalSolved,
        players: this._countConnected(t),
        roster: [...this.players.values()]
          .filter((p) => p.team === t && p.connected)
          .map((p) => ({ pid: p.pid, name: p.name })),
        ready: Boolean(tm.ready),
        timeoutsLeft: tm.timeoutsLeft,
        ultCharges: tm.ultCharges,
        enemiesInTerritory: this.countEnemiesInTerritory(t),
        noiseLevel: Math.round(tm.noiseLevel),
        noiseActive: tm.noiseActive,
        noiseQuietProgress: Number((tm.noiseQuietTimer / this.cfg.noiseBonusInterval).toFixed(2)),
        noiseBonuses: tm.noiseBonuses,
        nextUpgrade,
      };
    };

    const lanesSnap = {};
    for (const id of LANE_IDS) {
      const l = this.lanes[id];
      lanesSnap[id] = {
        id,
        total: l.total,
        front: Number(l.front.toFixed(2)),
        frontFrac: Number((l.front / l.total).toFixed(4)),
        pool: {
          A: {
            n: Number(l.pool.A.n.toFixed(1)),
            e: Number(l.pool.A.e.toFixed(2)),
            pwr: Number((((l.pool.A.atkMult || 1) + (l.pool.A.defMult || 1)) * 0.5).toFixed(2)),
          },
          B: {
            n: Number(l.pool.B.n.toFixed(1)),
            e: Number(l.pool.B.e.toFixed(2)),
            pwr: Number((((l.pool.B.atkMult || 1) + (l.pool.B.defMult || 1)) * 0.5).toFixed(2)),
          },
        },
        marching: l.marching.map((m) => ({
          id: m.id,
          team: m.team,
          n: m.n,
          e: m.e,
          pos: Number(m.pos.toFixed(1)),
          frac: Number((m.pos / l.total).toFixed(4)),
          spdMult: Number((m.spdMult || 1).toFixed(2)),
          pwr: Number((((m.atkMult || 1) + (m.defMult || 1)) * 0.5).toFixed(2)),
          source: m.source,
        })),
        towers: l.towers.map((tw) => ({
          slot: tw.slot,
          team: tw.team,
          frac: tw.frac,
          level: tw.level,
          hp: Math.round(tw.hp),
          maxHp: tw.maxHp,
          destroyed: tw.destroyed,
          shooting: tw.shooting,
        })),
        clashing: l.clashing,
        inCombat: l.inCombat,
      };
    }

    return {
      status: this.status,
      mode: this.cfg.mode,
      autoStartRemaining: this.status === 'lobby' && this.autoStartRemaining > 0 ? Math.ceil(this.autoStartRemaining) : 0,
      planCallerTeam: this.planCallerTeam || null,
      stageIdx: this.stageIdx,
      stageId: stage.id,
      stageLabel:
        this.status === 'plan'
          ? this.planCallerTeam
            ? `${this.cfg.teamNames[this.planCallerTeam]} 작전타임`
            : '작전타임'
          : stage.label,
      stageRemaining:
        this.status === 'plan'
          ? Math.max(0, Math.ceil(this.manualPlanRemaining))
          : Math.max(0, Math.ceil(this.stageRemaining)),
      elapsed: Math.round(this.elapsed),
      cfg: {
        noiseThreshold: this.cfg.noiseThreshold,
        timeScale: this.cfg.timeScale,
        baseMaxHp: this.cfg.baseMaxHp,
        topics: this.cfg.topics,
      },
      teams: {
        A: buildTeamSnap('A'),
        B: buildTeamSnap('B'),
      },
      lanes: lanesSnap,
      logs: this.logs.slice(-14),
      events,
      result: this.result,
    };
  }
}
