// Pure-JS Authoritative Game Engine (shared between Cloudflare DO & Node balance tests)
import { LANE_IDS, LANES, TOWER_FRACTIONS, getLaneLength } from './map.js';
import { ALL_TOPIC_IDS, normalizeTopics, generateProblem, checkAnswer } from './problems.js';

export const TIER_REWARDS = {
  easy: { unitType: 'warrior', soldiers: 1, elites: 0, exp: 8, gold: 8, baseAtk: 0.90, baseDef: 1.15, baseSpd: 1.0 },
  mid: { unitType: 'archer', soldiers: 2, elites: 0, exp: 30, gold: 30, baseAtk: 1.45, baseDef: 0.90, baseSpd: 1.05 },
  hard: { unitType: 'cavalry', soldiers: 3, elites: 0, exp: 75, gold: 75, baseAtk: 1.85, baseDef: 1.55, baseSpd: 1.40 },
};

export const POTION_COST = 150;
export const POTION_HEAL = 60;
export const MAX_STAT_LEVEL = 10;
export const STAT_UPGRADE_COSTS = [30, 50, 80, 120, 180, 260, 370, 510, 690, 920];
export function statUpgradeCost(level) {
  return STAT_UPGRADE_COSTS[level] ?? 9999;
}

export const ARMY_UPGRADE_COSTS = [400, 700, 1100, 1600, 2200, 2900, 3700, 4600, 5600, 6800];
export function armyUpgradeCost(level) {
  if (level < ARMY_UPGRADE_COSTS.length) return ARMY_UPGRADE_COSTS[level];
  return 6800 + (level - ARMY_UPGRADE_COSTS.length + 1) * 1500;
}

export const TIMELINE = [
  { id: 'battle', type: 'phase', phase: 1, duration: 2400, spawnMult: 1.0, label: '전투 진행 중 (40분)' },
];

export const DEFAULT_CONFIG = {
  lang: 'ko', // 'ko' | 'en'
  noiseThreshold: 45,
  timeScale: 1.0,
  baseMaxHp: 5500,
  mode: 'vs', // 'vs' (two classes) | 'intra' (single class)
  teamNames: { A: '5반', B: '6반' },
  topics: [...ALL_TOPIC_IDS],
  // Tunable combat constants (calibrated via test/sim.js & test/sweep.js)
  marchSpeed: 10,
  combatLossRate: 0.25,
  combatFrontCap: 20,
  frontMoveSpeed: 7,
  baseDamageRate: 0.2,
  baseDamageCap: 40,
  towerDamageRate: 0.035,
  towerDpsMult: 2.4, // tower shooting strength multiplier
  towerDamageCap: 18,
  towerRange: 18,
  towerStopMargin: 6,
  citadelDps: 3.6, // citadel shooting strength per lane: 2x an inner tower (0.90 + 0.45 * Lv2 = 1.8); also scaled by towerDpsMult
  citadelRange: 24,
  baseStopMargin: 12,
  problemTimeoutSec: 90,
  wrongCooldownSec: 3,
  noiseBonusInterval: 10,
  noiseBonusSoldiers: 2,
  // Tower time decay (off: towers no longer crumble on their own; the late-game tower fade below breaks even games)
  outerDecayStartSec: 120,
  outerDecayPerSec: 0,
  innerDecayStartSec: 600,
  innerDecayPerSec: 0,
  // Final assault: citadel siege damage ramps up after this point (x2 at 33:00, x3 at 35:00)
  finalAssaultStartSec: 1860,
  finalAssaultRampSec: 120,
  // Late game (no time decay): from towerLateStartSec, tower shots fade toward towerFadeMin and soldier damage to towers ramps up
  towerLateStartSec: 1320,
  towerFadeSec: 600,
  towerFadeMin: 0.15,
  towerSiegeRampSec: 300,
  // Class-size compensation (see _calcSpawnMultiplier)
  popMax: 2.5,
};

// Balance used only by the home-page AI simulation (display.html?sim=1), tuned against its bots
// (which also buy stat upgrades). 10v10: even ~35 min, 1.25x ~29 min, 1.4x ~24.5 min, all by citadel kill.
export const SIM_BALANCE = {
  baseMaxHp: 5500,
  baseDamageRate: 0.2,
  towerDamageRate: 0.035,
  towerDpsMult: 2.4,
  outerDecayPerSec: 0,
  innerDecayPerSec: 0,
  towerLateStartSec: 1320,
  finalAssaultStartSec: 1860,
  finalAssaultRampSec: 120,
};
// 20v20 fields twice the troops, so siege damage is lowered and towers hit harder to keep the same pacing.
export const SIM_BALANCE_LARGE = {
  ...SIM_BALANCE,
  baseDamageRate: 0.15,
  towerDamageRate: 0.026,
  towerDpsMult: 4.8,
};

export class Game {
  constructor(cfg = {}, rng = Math.random) {
    this.rng = rng;
    this.cfg = { ...DEFAULT_CONFIG, ...cfg };
    this.cfg.lang = cfg.lang === 'en' ? 'en' : 'ko';
    this.cfg.mode = cfg.mode === 'intra' ? 'intra' : 'vs';
    const defaultNames =
      this.cfg.lang === 'en'
        ? this.cfg.mode === 'intra'
          ? { A: 'Blue Team', B: 'Red Team' }
          : { A: 'Class A', B: 'Class B' }
        : this.cfg.mode === 'intra'
          ? { A: '블루팀', B: '레드팀' }
          : { ...DEFAULT_CONFIG.teamNames };
    this.cfg.teamNames = cfg.teamNames ? { ...defaultNames, ...cfg.teamNames } : defaultNames;
    this.cfg.topics = normalizeTopics(cfg.topics, this.cfg.lang);
    this.reset();
  }

  _t(ko, en) {
    return this.cfg.lang === 'en' ? en : ko;
  }

  reset() {
    this.status = 'lobby'; // lobby | playing | plan | paused | ended
    this.prevStatusBeforePause = 'playing';
    this.stageIdx = 0;
    this.stageRemaining = TIMELINE[0].duration;
    this.elapsed = 0; // total active game seconds
    this.playedSec = 0; // same in real seconds, whatever the speed slider says
    this.manualPlanRemaining = 0;
    this.planCallerTeam = null;
    this.autoStartRemaining = 0;

    // Central Objective Contest (Dragon / Baron every 5 min, first at 4 min)
    this.objective = {
      active: false,
      round: 0,
      type: 'dragon', // 'dragon' | 'baron'
      label: this._t('화염 드래곤', 'Infernal Dragon'),
      remaining: 0,
      duration: 60,
      scoreA: 0,
      scoreB: 0,
      nextSpawnAt: 240, // 4:00 first spawn, then every 300s
    };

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
          A: { n: 0, w: 0, a: 0, c: 0, e: 0, atkMult: 1, spdMult: 1, defMult: 1 },
          B: { n: 0, w: 0, a: 0, c: 0, e: 0, atkMult: 1, spdMult: 1, defMult: 1 },
        },
        marching: [], // { id, team, n, e, pos, source }
        towers: TOWER_FRACTIONS.map((frac, slot) => {
          const team = slot < 2 ? 'A' : 'B';
          // LoL-style default towers: all 4 towers per lane start built (outer=Lv1, inner=Lv2)
          const isInner = slot === 0 || slot === 3;
          const level = isInner ? 2 : 1;
          const maxHp = isInner ? 3200 : 2000;
          return {
            slot,
            team,
            tier: isInner ? 2 : 1,
            frac,
            dist: frac * total,
            level,
            hp: maxHp,
            maxHp,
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
    this.topicStats = {}; // topicId -> { correct, wrong, giveup }
    this.logs = []; // recent herald logs
    this.events = []; // transient 3D visual events drained each broadcast
    this.eventSeq = (this.eventSeq || 0) + 100; // monotonic across restarts so clients never ignore new events
    this.marchSeq = (this.marchSeq || 0) + 100;
    this.result = null;
    this._addLog(
      'system',
      this._t(
        '전장이 준비되었습니다. 교사가 전투를 시작하면 행군이 시작됩니다.',
        'Battlefield ready. Knights will march once the teacher starts the match.'
      )
    );
  }

  _createTeamState(team) {
    return {
      team,
      baseHp: this.cfg.baseMaxHp,
      baseMaxHp: this.cfg.baseMaxHp,
      baseLevel: 0, // 0..3 visual keep tier synced with armyLevel
      armyLevel: 0, // team-wide army enhancement level from EXP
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
      ultCharges: this.cfg.mode === 'intra' ? 0 : 3,
      buffType: null, // 'dragon' | 'baron' | null
      buffRemaining: 0,
      buffAtkMult: 1.0,
      buffSpdMult: 1.0,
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
    this._addLog('phase', this._t('⚔️ 전투가 시작되었습니다! 성채를 함락시켜 승리하세요!', '⚔️ Battle started! Destroy the enemy citadel to win!'));
    this._pushEvent('phase_change', { stage: TIMELINE[0].id });
  }

  pause() {
    if (this.status === 'playing' || this.status === 'plan') {
      this.prevStatusBeforePause = this.status;
      this.status = 'paused';
      this._addLog('system', this._t('⏸️ 경기가 일시정지되었습니다.', '⏸️ Match paused.'));
    }
  }

  resume() {
    if (this.status === 'paused') {
      this.status = this.prevStatusBeforePause || 'playing';
      this._addLog('system', this._t('▶️ 경기가 재개되었습니다.', '▶️ Match resumed.'));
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
    this._addLog(
      'plan',
      this._t(
        `⏱️ ${tName} 담임 선생님이 1분 작전타임을 요청했습니다! (남은 횟수 ${tm.timeoutsLeft}회)`,
        `⏱️ ${tName} called a 1-min tactical timeout! (${tm.timeoutsLeft} left)`
      ),
      cleanTeam
    );
    this._pushEvent('plan_start', { manual: true, team: cleanTeam });
    return { ok: true, timeoutsLeft: tm.timeoutsLeft };
  }

  endTimeout() {
    if (this.status !== 'plan') return;
    this.manualPlanRemaining = 0;
    this.planCallerTeam = null;
    this.status = 'playing';
    this._addLog('phase', this._t('⚔️ 작전타임 종료! 전투를 재개합니다.', '⚔️ Timeout ended! Back to battle!'));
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
        l.pool[enemy].w = 0;
        l.pool[enemy].a = 0;
        l.pool[enemy].c = 0;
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
    this._addLog(
      'ult',
      this._t(
        `⚡ ${tName} 담임 궁극기 [진영 수호] 발동! 우리 진영 침입 적군 ${wiped}명 전멸!`,
        `⚡ ${tName} activated [Territory Purge]! Wiped ${wiped} invading enemies!`
      ),
      cleanTeam
    );
    this._pushEvent('ult_purge', { team: cleanTeam, wiped });
    return { ok: true, wiped, ultCharges: tm.ultCharges };
  }

  callPlan() {
    if (this.status !== 'playing') return;
    this.manualPlanRemaining = 60;
    this.planCallerTeam = null;
    this.status = 'plan';
    this._addLog('plan', this._t('📣 작전타임이 시작되었습니다! (60초)', '📣 Tactical timeout started! (60s)'));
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

  endMatchBySolved() {
    if (this.status === 'ended') return { ok: false, reason: 'already_ended' };
    const sA = this.teams.A.totalSolved;
    const sB = this.teams.B.totalSolved;
    if (sA !== sB) {
      const winner = sA > sB ? 'A' : 'B';
      const winReason = this._t(`정답 수 우세 (${sA} vs ${sB})`, `Problems Solved Lead (${sA} vs ${sB})`);
      this._finish('manual_solved', winner, winReason);
    } else {
      this._finish('manual_solved');
    }
    return { ok: true, result: this.result };
  }

  surrender(team) {
    if (this.status === 'ended' || this.status === 'lobby') return { ok: false, reason: 'not_active' };
    const cleanTeam = team === 'B' ? 'B' : 'A';
    const winner = cleanTeam === 'A' ? 'B' : 'A';
    const loserName = this.cfg.teamNames[cleanTeam];
    const winnerName = this.cfg.teamNames[winner];
    this._addLog(
      'end',
      this._t(
        `🏳️ ${loserName}이(가) 항복했습니다! ${winnerName}의 승리!`,
        `🏳️ ${loserName} surrendered! ${winnerName} wins!`
      ),
      winner
    );
    this._finish('surrender', winner, this._t(`${loserName} 항복`, `${loserName} Surrendered`));
    return { ok: true, winner };
  }

  restartMatch() {
    // Keep currently connected players in the room, reset battlefield & stats back to lobby
    const kept = [];
    for (const p of this.players.values()) {
      if (p.connected) kept.push({ pid: p.pid, team: p.team, name: p.name, tier: p.tier, teamFixed: p.teamFixed });
    }
    this.reset();
    for (const kp of kept) {
      const np = this.joinPlayer(kp.pid, kp.team, kp.name);
      if (kp.teamFixed) np.teamFixed = true;
      if (np && kp.tier && TIER_REWARDS[kp.tier]) {
        np.tier = kp.tier;
        this._issueProblem(np, kp.tier);
      }
    }
    this._addLog(
      'system',
      this._t(
        '🔄 새 경기가 준비되었습니다! 대기실에서 준비완료 후 시작하세요.',
        '🔄 New match ready! Click Ready in the lobby to begin.'
      )
    );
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
        tm.baseMaxHp = newMax;
        tm.baseHp = Math.min(tm.baseMaxHp, Math.round(tm.baseMaxHp * ratio));
      }
      if (oldMax !== newMax) {
        this._addLog(
          'system',
          this._t(`⚙️ 성채 기본 체력이 ${newMax}로 조정되었습니다.`, `⚙️ Citadel base HP set to ${newMax}.`)
        );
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
        solvedByTier: { easy: 0, mid: 0, hard: 0 },
        wrong: 0,
        giveups: 0,
        gold: 0,
        goldEarned: 0,
        atkLevel: 0,
        spdLevel: 0,
        defLevel: 0,
        soldiersSpawned: 0,
        lastTemplateId: null,
        problem: null,
        problemIssuedAt: 0,
        problemsByTier: { easy: null, mid: null, hard: null },
        problemIssuedByTier: { easy: 0, mid: 0, hard: 0 },
        topicStats: {},
        cooldownUntil: 0,
      };
      this.players.set(pid, p);
      this._issueProblem(p, 'easy');
    } else {
      p.connected = true;
      // After a shuffle the page may still ask for the team the student first picked
      if (!p.teamFixed) p.team = cleanTeam;
      p.name = cleanName;
      if (!p.problem) this._issueProblem(p, p.tier);
    }
    return p;
  }

  /** Single-class lobby: deal everyone into two random teams whose sizes differ by one at most. */
  shuffleTeams() {
    if (this.cfg.mode !== 'intra' || this.status !== 'lobby') return false;
    const shuffled = (list) => {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    };
    // Students who dropped out are dealt last, so the ones on screen are always split evenly.
    const all = [...this.players.values()];
    const order = [...shuffled(all.filter((p) => p.connected)), ...shuffled(all.filter((p) => !p.connected))];
    const first = this.rng() < 0.5 ? 0 : 1;
    order.forEach((p, i) => {
      p.team = (i + first) % 2 === 0 ? 'A' : 'B';
      p.teamFixed = true;
    });
    return true;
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
      const cached = p.problemsByTier?.[tier];
      const issuedAt = p.problemIssuedByTier?.[tier] ?? 0;
      const isFresh = cached && (this.elapsed - issuedAt < this.cfg.problemTimeoutSec);
      if (isFresh) {
        p.problem = cached;
        p.problemIssuedAt = issuedAt;
      } else {
        this._issueProblem(p, tier);
      }
    }
    return this.getPlayerState(pid);
  }

  _issueProblem(p, tier) {
    const prob = generateProblem(tier, p.lastTemplateId, this.rng, this.cfg.topics, this.cfg.lang);
    if (!p.problemsByTier) p.problemsByTier = { easy: null, mid: null, hard: null };
    if (!p.problemIssuedByTier) p.problemIssuedByTier = { easy: 0, mid: 0, hard: 0 };
    p.problemsByTier[tier] = prob;
    p.problemIssuedByTier[tier] = this.elapsed;
    if (p.tier === tier || !p.problem) {
      p.problem = prob;
      p.problemIssuedAt = this.elapsed;
    }
    p.lastTemplateId = prob.templateId;
  }

  _recordTopicStat(p, topicId, field) {
    if (!topicId) return;
    if (!this.topicStats[topicId]) {
      this.topicStats[topicId] = { correct: 0, wrong: 0, giveup: 0 };
    }
    this.topicStats[topicId][field] += 1;
    if (p) {
      if (!p.topicStats) p.topicStats = {};
      if (!p.topicStats[topicId]) {
        p.topicStats[topicId] = { correct: 0, wrong: 0, giveup: 0 };
      }
      p.topicStats[topicId][field] += 1;
    }
  }

  // A double tap or a slow network can deliver an answer after its problem is gone. It must not be graded
  // against the next problem. Pages opened before this check existed send no problemId and are graded as before.
  _staleProblem(p, problemId) {
    if (typeof problemId !== 'string' || problemId === p.problem?.id) return null;
    return { ok: false, reason: problemId === p.timedOutProblemId ? 'timeout' : 'stale', state: this.getPlayerState(p.pid) };
  }

  submitAnswer(pid, rawAnswer, laneId = 'mid', problemId = null) {
    const p = this.players.get(pid);
    if (!p || !p.problem) return { ok: false, reason: 'no_player' };
    if (this.status !== 'playing') {
      return { ok: false, reason: 'not_playing', state: this.getPlayerState(pid) };
    }
    const stale = this._staleProblem(p, problemId);
    if (stale) return stale;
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
    const topicId = p.problem.topic;

    if (!isCorrect) {
      p.wrong += 1;
      p.streak = 0;
      this._recordTopicStat(p, topicId, 'wrong');
      const cd = Math.max(1.0, this.cfg.wrongCooldownSec - p.spdLevel * 0.2);
      p.cooldownUntil = this.elapsed + cd;
      const tm = this.teams[p.team];
      tm.baseHp = Math.max(0, tm.baseHp - 2);
      if (tm.baseHp <= 0) {
        this._finish('base_destroyed');
      }
      return {
        ok: true,
        correct: false,
        hpPenalty: 2,
        cooldown: Number(cd.toFixed(1)),
        state: this.getPlayerState(pid),
      };
    }

    // Correct!
    p.solved += 1;
    if (p.solvedByTier) p.solvedByTier[p.tier] += 1;
    p.streak += 1;
    this._recordTopicStat(p, topicId, 'correct');
    if (p.streak > p.maxStreak) p.maxStreak = p.streak;

    const reward = TIER_REWARDS[p.tier] || TIER_REWARDS.easy;
    const mult = this._calcSpawnMultiplier(p.team, p.streak);
    const stage = TIMELINE[this.stageIdx] || TIMELINE[0];
    const soldiers = Math.max(1, Math.round(reward.soldiers * mult));

    // 5-streak Golden Elite Knight summon!
    const heroTriggered = p.streak > 0 && p.streak % 5 === 0;
    const elites = reward.elites + (heroTriggered ? 1 : 0);

    // Underdog Bounty (+35% EXP & Gold when behind)
    const underdog = this._isUnderdog(p.team);
    const bountyMult = underdog ? 1.35 : 1.0;

    const expGain = Math.round(reward.exp * (stage.spawnMult || 1.0) * bountyMult);
    const goldGain = Math.round((reward.gold + Math.min(10, Math.max(0, p.streak - 1) * 2)) * bountyMult);

    const tm = this.teams[p.team];
    tm.exp += expGain;
    tm.totalExp += expGain;
    tm.totalSolved += 1;
    tm.totalSoldiersSpawned += soldiers + elites * 8;

    p.gold += goldGain;
    p.goldEarned += goldGain;
    p.soldiersSpawned += soldiers + elites * 8;

    // Objective Contest scoring (easy: 1, mid: 2, hard: 3)
    let objPts = 0;
    if (this.objective.active) {
      objPts = p.tier === 'hard' ? 3 : p.tier === 'mid' ? 2 : 1;
      if (p.team === 'A') this.objective.scoreA += objPts;
      else this.objective.scoreB += objPts;
    }

    // Dispatch marching squad with unit-class base stats × student's personal RPG stats
    const squadStats = {
      unitType: reward.unitType || 'warrior',
      atkMult: (reward.baseAtk || 1.0) * (1 + p.atkLevel * 0.30),
      spdMult: (reward.baseSpd || 1.0) * (1 + p.spdLevel * 0.20),
      defMult: (reward.baseDef || 1.0) * (1 + p.defLevel * 0.35),
      upgradeLv: p.atkLevel + p.spdLevel + p.defLevel,
    };
    this._spawnMarching(p.team, chosenLane, soldiers, elites, heroTriggered ? 'hero' : 'solve', squadStats);

    if (heroTriggered) {
      const tName = this.cfg.teamNames[p.team];
      this._addLog(
        'hero',
        this._t(
          `✨ ${tName} [${p.name}] ${p.streak}연속 정답! 황금 정예 기사 출격!`,
          `✨ ${tName} [${p.name}] ${p.streak}-streak! Golden Elite Knight deployed!`
        ),
        p.team
      );
      this._pushEvent('hero_summon', {
        team: p.team,
        name: p.name,
        streak: p.streak,
        lane: chosenLane,
      });
    }

    // Check auto-upgrade immediately using team EXP
    this._tryAutoUpgrades(p.team);

    // Issue next problem
    this._issueProblem(p, p.tier);

    return {
      ok: true,
      correct: true,
      unitType: reward.unitType || 'warrior',
      soldiers,
      elites,
      heroTriggered,
      underdog,
      objPts,
      exp: expGain,
      gold: goldGain,
      lane: chosenLane,
      mult: Number(mult.toFixed(2)),
      state: this.getPlayerState(pid),
    };
  }

  giveUpProblem(pid, problemId = null) {
    const p = this.players.get(pid);
    if (!p) return { ok: false, reason: 'no_player' };
    if (this.status !== 'playing') {
      return { ok: false, reason: 'not_playing', state: this.getPlayerState(pid) };
    }
    const stale = this._staleProblem(p, problemId);
    if (stale) return stale;
    p.streak = 0;
    p.giveups = (p.giveups || 0) + 1;
    if (p.problem?.topic) {
      this._recordTopicStat(p, p.problem.topic, 'giveup');
    }
    p.cooldownUntil = Math.max(p.cooldownUntil, this.elapsed + 1.5);
    const tm = this.teams[p.team];
    tm.baseHp = Math.max(0, tm.baseHp - 20);
    if (tm.baseHp <= 0) {
      this._finish('base_destroyed');
    }
    this._issueProblem(p, p.tier);
    return { ok: true, hpPenalty: 20, state: this.getPlayerState(pid) };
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
    this._addLog(
      'upgrade',
      this._t(
        `🧪 ${tName} ${p.name} 학생이 성채 회복 포션 사용! (+${healed} HP)`,
        `🧪 ${tName} ${p.name} used Citadel Heal Potion! (+${healed} HP)`
      ),
      p.team
    );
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

    const popFactor = this._popFactor(team);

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

  // Class-size compensation: the smaller class spawns proportionally more soldiers per answer
  // (only soldiers: also scaling EXP/elites/objective points over-favors the smaller class in sims).
  _popFactor(team) {
    const countA = Math.max(1, this._countConnected('A'));
    const countB = Math.max(1, this._countConnected('B'));
    const myCount = team === 'A' ? countA : countB;
    const oppCount = team === 'A' ? countB : countA;
    const popMax = this.cfg.popMax; // covers class-size gaps up to 2.5x (e.g. 20 vs 8)
    return Math.max(1 / popMax, Math.min(popMax, oppCount / myCount));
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
    const unitType = stats.unitType || 'warrior';
    lane.marching.push({
      id: ++this.marchSeq,
      team,
      unitType,
      n: soldiers,
      e: elites,
      pos: startPos,
      atkMult: stats.atkMult || 1.0,
      spdMult: stats.spdMult || 1.0,
      defMult: stats.defMult || 1.0,
      upgradeLv: stats.upgradeLv || 0,
      source,
    });
    this._pushEvent('spawn', { team, lane: laneId, unitType, n: soldiers, e: elites, source });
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
    const ut = m.unitType || 'warrior';
    if (ut === 'archer') pool.a = (pool.a || 0) + m.n;
    else if (ut === 'cavalry') pool.c = (pool.c || 0) + m.n;
    else pool.w = (pool.w || 0) + m.n;
    pool.n = (pool.w || 0) + (pool.a || 0) + (pool.c || 0);
    pool.e += m.e;
  }

  // ---- Noise & Lobby Ready Input ----
  reportNoise(team, level) {
    if (this.cfg.mode === 'intra') return;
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
      next
        ? this._t(`✅ ${tName} 담임 선생님이 준비 완료했습니다!`, `✅ ${tName} is ready!`)
        : this._t(`⏳ ${tName} 준비 완료가 취소되었습니다.`, `⏳ ${tName} canceled ready.`),
      cleanTeam
    );

    if (this.teams.A.ready && this.teams.B.ready) {
      this.autoStartRemaining = 5;
      this._addLog(
        'system',
        this._t('⚔️ 양 반 모두 준비완료! 5초 뒤 전투가 자동 시작됩니다!', '⚔️ Both classes ready! Battle starts in 5s!')
      );
    } else if (this.autoStartRemaining > 0) {
      this.autoStartRemaining = 0;
      this._addLog(
        'system',
        this._t('⏸️ 준비 취소로 자동 시작 카운트다운이 중단되었습니다.', '⏸️ Auto-start countdown canceled.')
      );
    }
  }

  // ---- Team EXP -> Whole-Army Enhancement + Objective Buffs + Underdog Bounty ----
  _countAliveTowers(team) {
    let c = 0;
    for (const id of LANE_IDS) {
      for (const tw of this.lanes[id].towers) {
        if (tw.team === team && tw.level > 0 && tw.hp > 0) c++;
      }
    }
    return c;
  }

  _isUnderdog(team) {
    const opp = team === 'A' ? 'B' : 'A';
    const myTm = this.teams[team];
    const oppTm = this.teams[opp];
    const myTw = this._countAliveTowers(team);
    const oppTw = this._countAliveTowers(opp);
    if (oppTw - myTw >= 2) return true;
    const myRatio = myTm.baseHp / Math.max(1, myTm.baseMaxHp);
    const oppRatio = oppTm.baseHp / Math.max(1, oppTm.baseMaxHp);
    if (oppRatio - myRatio >= 0.15) return true;
    if (oppTm.totalSolved - myTm.totalSolved >= 30) return true;
    return false;
  }

  _getArmyBuffs(team) {
    const tm = this.teams[team];
    const lv = tm?.armyLevel || 0;
    const hasBuff = (tm?.buffRemaining || 0) > 0;
    return {
      atk: (1 + lv * 0.12) * (hasBuff ? tm.buffAtkMult : 1.0),
      def: 1 + lv * 0.12,
      spd: (1 + lv * 0.04) * (hasBuff ? tm.buffSpdMult : 1.0),
    };
  }

  _tickObjective(dt) {
    // Decrement active team Dragon/Baron buffs
    for (const t of ['A', 'B']) {
      const tm = this.teams[t];
      if (tm.buffRemaining > 0) {
        tm.buffRemaining = Math.max(0, tm.buffRemaining - dt);
        if (tm.buffRemaining <= 0) {
          tm.buffType = null;
          tm.buffAtkMult = 1.0;
          tm.buffSpdMult = 1.0;
        }
      }
    }

    const obj = this.objective;
    if (!obj.active) {
      if (this.elapsed >= obj.nextSpawnAt && this.stageRemaining > 90) {
        obj.round += 1;
        const isBaron = obj.round % 2 === 0;
        obj.active = true;
        obj.type = isBaron ? 'baron' : 'dragon';
        obj.label = isBaron ? this._t('바론 내셔', 'Baron Nashor') : this._t('화염 드래곤', 'Infernal Dragon');
        obj.duration = 60;
        obj.remaining = 60;
        obj.scoreA = 0;
        obj.scoreB = 0;
        obj.nextSpawnAt = this.elapsed + 300; // every 5 min
        this._addLog(
          'objective',
          isBaron
            ? this._t(
                '👑 [바론 내셔 출현!] 60초 동안 더 많은 점수를 얻은 반에게 상대 전 병력 소멸 + 바론 버프 + 정예 기사 2기!',
                '👑 [Baron Nashor!] Score higher in 60s to WIPE all enemy troops + Baron Buff + 2 Elite Knights!'
              )
            : this._t(
                '🐉 [화염 드래곤 출현!] 60초 동안 더 많은 점수를 얻은 반에게 상대 병력 절반 소멸 + 광폭화 + 정예 기사!',
                '🐉 [Infernal Dragon!] Score higher in 60s to HALVE all enemy troops + Fury Buff + Elite Knight!'
              )
        );
        this._pushEvent('obj_start', {
          round: obj.round,
          objType: obj.type,
          label: obj.label,
        });
      }
      return;
    }

    obj.remaining -= dt;
    if (obj.remaining <= 0) {
      obj.active = false;
      obj.remaining = 0;
      const isBaron = obj.type === 'baron';
      let winner = null;
      if (obj.scoreA > obj.scoreB) winner = 'A';
      else if (obj.scoreB > obj.scoreA) winner = 'B';

      if (winner) {
        const tm = this.teams[winner];
        const wName = this.cfg.teamNames[winner];
        tm.buffType = obj.type;
        tm.buffRemaining = isBaron ? 45 : 40;
        tm.buffAtkMult = isBaron ? 1.60 : 1.45;
        tm.buffSpdMult = isBaron ? 1.25 : 1.0;

        // Baron Slain: wipes 100% of enemy troops across all 3 lanes; Dragon Slain: wipes 50% of enemy troops!
        let wipedCount = 0;
        const loser = winner === 'A' ? 'B' : 'A';
        for (const id of LANE_IDS) {
          const ln = this.lanes[id];
          const lp = ln.pool[loser];
          if (isBaron) {
            wipedCount += Math.round((lp.n || 0) + (lp.e || 0));
            ln.pool[loser] = { n: 0, w: 0, a: 0, c: 0, e: 0, atkMult: 1, spdMult: 1, defMult: 1 };
            const kept = [];
            for (const m of ln.marching) {
              if (m.team === loser) {
                wipedCount += Math.round((m.n || 0) + (m.e || 0));
              } else {
                kept.push(m);
              }
            }
            ln.marching = kept;
          } else {
            const beforePool = (lp.n || 0) + (lp.e || 0);
            lp.w = (lp.w || 0) * 0.5;
            lp.a = (lp.a || 0) * 0.5;
            lp.c = (lp.c || 0) * 0.5;
            lp.n = lp.w + lp.a + lp.c;
            lp.e = (lp.e || 0) * 0.5;
            wipedCount += Math.round(beforePool - (lp.n + lp.e));
            const kept = [];
            let loserIdx = 0;
            for (const m of ln.marching) {
              if (m.team === loser) {
                if (loserIdx % 2 === 0) {
                  wipedCount += Math.round((m.n || 0) + (m.e || 0));
                } else {
                  kept.push(m);
                }
                loserIdx++;
              } else {
                kept.push(m);
              }
            }
            ln.marching = kept;
          }
        }

        const eliteCount = isBaron ? 2 : 1;
        const targetLane = this._mostThreatenedLane(winner);
        this._spawnMarching(winner, targetLane, 0, eliteCount, 'objective', {
          atkMult: 1.5,
          spdMult: 1.15,
          defMult: 1.6,
          upgradeLv: 15,
        });

        this._addLog(
          'objective',
          isBaron
            ? this._t(
                `👑 ${wName} 바론 내셔 처치! (${obj.scoreA}:${obj.scoreB}) 상대 전 병력 ${wipedCount}명 전멸 + 공 1.6배 · 이속 1.25배 + 정예 기사 2기!`,
                `👑 ${wName} slayed Baron Nashor! (${obj.scoreA}:${obj.scoreB}) WIPED ${wipedCount} enemy troops + 1.6x ATK · 1.25x SPD + 2 Elites!`
              )
            : this._t(
                `🔥 ${wName} 화염 드래곤 처치! (${obj.scoreA}:${obj.scoreB}) 상대 병력 절반(${wipedCount}명) 화염 소멸 + 40초 광폭화 + 정예 기사!`,
                `🔥 ${wName} slayed Infernal Dragon! (${obj.scoreA}:${obj.scoreB}) Halved enemy army (-${wipedCount}) + 40s Fury + Elite Knight!`
              ),
          winner
        );
        this._pushEvent('obj_win', {
          team: winner,
          objType: obj.type,
          label: obj.label,
          scoreA: obj.scoreA,
          scoreB: obj.scoreB,
          lane: targetLane,
          elites: eliteCount,
          wiped: wipedCount,
        });
      } else {
        this._addLog(
          'objective',
          this._t(
            `⚖️ ${obj.label} 쟁탈전 무승부! (${obj.scoreA}:${obj.scoreB}) 오브젝트가 사라졌습니다.`,
            `⚖️ ${obj.label} contest tied! (${obj.scoreA}:${obj.scoreB}) Objective vanished.`
          )
        );
        this._pushEvent('obj_draw', { objType: obj.type, label: obj.label });
      }
    }
  }

  getNextUpgradeTarget(team) {
    const tm = this.teams[team];
    const nextLv = (tm.armyLevel || 0) + 1;
    const cost = armyUpgradeCost(tm.armyLevel || 0);
    return {
      kind: 'army_upgrade',
      targetLevel: nextLv,
      cost,
      label: this._t(`병력 전체 강화 Lv${nextLv}`, `Army Upgrade Lv${nextLv}`),
    };
  }

  _tryAutoUpgrades(team) {
    const tm = this.teams[team];
    let guard = 0;
    while (guard++ < 8) {
      const target = this.getNextUpgradeTarget(team);
      if (!target || tm.exp < target.cost) break;

      tm.exp = Math.round(tm.exp - target.cost);
      tm.armyLevel = target.targetLevel;
      tm.baseLevel = Math.min(3, Math.floor(tm.armyLevel / 3));
      const tName = this.cfg.teamNames[team];
      const pct = tm.armyLevel * 12;
      this._addLog(
        'upgrade',
        this._t(
          `⚔️ ${tName} 병력 전체 강화 Lv${tm.armyLevel} 달성! (전 병력 공·방 +${pct}%)`,
          `⚔️ ${tName} reached Army Lv${tm.armyLevel}! (All units ATK/DEF +${pct}%)`
        ),
        team
      );
      this._pushEvent('army_upgrade', {
        team,
        level: tm.armyLevel,
        label: target.label,
        pct,
      });
    }
  }

  _laneKo(laneId) {
    if (this.cfg.lang === 'en') {
      return laneId === 'top' ? 'Top' : laneId === 'mid' ? 'Mid' : 'Bot';
    }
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
    this.playedSec += Math.min(0.5, realDt);
    this.stageRemaining -= dt;
    if (this.stageRemaining <= 0) {
      this._advanceStage();
      if (this.status !== 'playing') return;
    }

    // Refresh timed-out player problems (90s)
    for (const p of this.players.values()) {
      if (p.connected && p.problem && this.elapsed - p.problemIssuedAt >= this.cfg.problemTimeoutSec) {
        p.timedOutProblemId = p.problem.id;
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
          this._addLog(
            'noise',
            this._t(
              `🤫 ${this.cfg.teamNames[team]} 정숙 보너스! ${this._laneKo(laneId)}으로 지원군 +${this.cfg.noiseBonusSoldiers}`,
              `🤫 ${this.cfg.teamNames[team]} Quiet Bonus! +${this.cfg.noiseBonusSoldiers} knights to ${this._laneKo(laneId)}`
            ),
            team
          );
          this._pushEvent('noise_bonus', { team, lane: laneId, n: this.cfg.noiseBonusSoldiers });
        }
      } else {
        tm.noiseQuietTimer = Math.max(0, tm.noiseQuietTimer - dt * 0.5);
      }
    }

    // Central Objective Contest & Buff timers
    this._tickObjective(dt);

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
    const buffA = this._getArmyBuffs('A');
    const buffB = this._getArmyBuffs('B');

    // 0. LoL-style time decay on towers
    for (const tw of lane.towers) {
      if (tw.level <= 0 || tw.hp <= 0) continue;
      const isInner = tw.slot === 0 || tw.slot === 3;
      const outerSlot = tw.team === 'A' ? 1 : 2;
      const outerDown = lane.towers[outerSlot].level <= 0;
      let decayPerSec = 0;
      if (!isInner && this.elapsed >= this.cfg.outerDecayStartSec) {
        decayPerSec = this.cfg.outerDecayPerSec; // 1st outer tower decays starting at 2 min
      } else if (isInner && (outerDown || this.elapsed >= this.cfg.innerDecayStartSec)) {
        decayPerSec = this.cfg.innerDecayPerSec; // 2nd inner tower decays once outer falls or after 10 min
      }
      if (decayPerSec > 0) {
        tw.hp = Math.max(0, tw.hp - decayPerSec * dt);
        if (tw.hp <= 0) {
          this._destroyTower(lane, tw, true);
        }
      }
    }

    // 1. Advance marching squads toward front
    const remainingMarch = [];
    for (const m of lane.marching) {
      const armySpd = m.team === 'A' ? buffA.spd : buffB.spd;
      const spd = this.cfg.marchSpeed * (m.spdMult || 1.0) * armySpd;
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
    const offA = (lane.pool.A.atkMult || 1) * (1 + ((lane.pool.A.spdMult || 1) - 1) * 0.5) * buffA.atk * (1 + (buffA.spd - 1) * 0.5);
    const offB = (lane.pool.B.atkMult || 1) * (1 + ((lane.pool.B.spdMult || 1) - 1) * 0.5) * buffB.atk * (1 + (buffB.spd - 1) * 0.5);
    const defA = (lane.pool.A.defMult || 1) * buffA.def;
    const defB = (lane.pool.B.defMult || 1) * buffB.def;

    // 2. Frontline combat between A and B (scaled by student RPG stats + team EXP army buffs + 3-class RPS matchup)
    lane.clashing = pA > 0.1 && pB > 0.1;
    if (lane.clashing) {
      const rpsA = this._calcClassMatchupMult(lane.pool.A, lane.pool.B);
      const rpsB = this._calcClassMatchupMult(lane.pool.B, lane.pool.A);
      const lossA = (this.cfg.combatLossRate * Math.min(pB, this.cfg.combatFrontCap) * offB * rpsB * dt) / defA;
      const lossB = (this.cfg.combatLossRate * Math.min(pA, this.cfg.combatFrontCap) * offA * rpsA * dt) / defB;
      this._applyPoolLoss(lane.pool.A, lossA);
      this._applyPoolLoss(lane.pool.B, lossB);
    }

    // 3. Towers shoot enemies in range (mitigated by squad DEF + team army DEF)
    // Late game: towers' shots weaken and soldiers hit towers harder, so even games still break open
    const lateSec = Math.max(0, this.elapsed - this.cfg.towerLateStartSec);
    const towerFade = Math.max(this.cfg.towerFadeMin, 1 - lateSec / this.cfg.towerFadeSec);
    const towerSiege = 1 + lateSec / this.cfg.towerSiegeRampSec;
    for (const tw of lane.towers) {
      tw.shooting = false;
      if (tw.level <= 0 || tw.hp <= 0) continue;
      const enemyTeam = tw.team === 'A' ? 'B' : 'A';
      const enemyPool = lane.pool[enemyTeam];
      const enemyPower = enemyPool.n + 8 * enemyPool.e;
      if (enemyPower > 0.1 && Math.abs(lane.front - tw.dist) <= this.cfg.towerRange) {
        tw.shooting = true;
        const hpRatio = tw.hp / tw.maxHp;
        const enemyDef = enemyTeam === 'A' ? defA : defB;
        const baseDps = (0.90 + 0.45 * tw.level) * this.cfg.towerDpsMult * towerFade;
        const kills = (baseDps * (0.45 + 0.55 * hpRatio) * dt) / enemyDef;
        this._applyPoolLoss(enemyPool, kills);
      }
    }

    // 3b. Citadels shoot besiegers on each lane (same late-game fade as towers, but never weakened by lost HP)
    lane.baseShooting = { A: false, B: false };
    for (const team of ['A', 'B']) {
      const enemyTeam = team === 'A' ? 'B' : 'A';
      const enemyPool = lane.pool[enemyTeam];
      const distToBase = team === 'A' ? lane.front : lane.total - lane.front;
      if (this.cfg.citadelDps <= 0 || distToBase > this.cfg.citadelRange) continue;
      if (this.teams[team].baseHp <= 0 || enemyPool.n + 8 * enemyPool.e <= 0.1) continue;
      lane.baseShooting[team] = true;
      const enemyDef = enemyTeam === 'A' ? defA : defB;
      this._applyPoolLoss(enemyPool, (this.cfg.citadelDps * this.cfg.towerDpsMult * towerFade * dt) / enemyDef);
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
            const dmg = this.cfg.towerDamageRate * towerSiege * Math.min(powA, this.cfg.towerDamageCap) * offA * dt;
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
            const dmg = this.cfg.towerDamageRate * towerSiege * Math.min(powB, this.cfg.towerDamageCap) * offB * dt;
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
    const siegeMult = 1 + Math.max(0, this.elapsed - this.cfg.finalAssaultStartSec) / this.cfg.finalAssaultRampSec;
    if (lane.front >= maxFront - 0.5 && powA > 0.05) {
      const dmg = this.cfg.baseDamageRate * siegeMult * Math.min(powA, this.cfg.baseDamageCap) * offA * dt;
      this.teams.B.baseHp = Math.max(0, this.teams.B.baseHp - dmg);
    }
    if (lane.front <= minFront + 0.5 && powB > 0.05) {
      const dmg = this.cfg.baseDamageRate * siegeMult * Math.min(powB, this.cfg.baseDamageCap) * offB * dt;
      this.teams.A.baseHp = Math.max(0, this.teams.A.baseHp - dmg);
    }

    lane.inCombat = lane.clashing || lane.blockedBy !== null ||
      (lane.front >= maxFront - 0.5 && powA > 0.05) ||
      (lane.front <= minFront + 0.5 && powB > 0.05);
  }

  _calcClassMatchupMult(myPool, oppPool) {
    const myW = myPool.w || 0;
    const myA = myPool.a || 0;
    const myC = myPool.c || 0;
    const myTot = myW + myA + myC;
    const opW = oppPool.w || 0;
    const opA = oppPool.a || 0;
    const opC = oppPool.c || 0;
    const opTot = opW + opA + opC;
    if (myTot <= 0.05 || opTot <= 0.05) return 1.0;

    const rw = myW / myTot;
    const ra = myA / myTot;
    const rc = myC / myTot;
    const ow = opW / opTot;
    const oa = opA / opTot;
    const oc = opC / opTot;

    // Archer(mid) > Warrior(easy) +45%, Cavalry(hard) > Archer(mid) +45%, Warrior(easy) > Cavalry(hard) +35%
    const bonus =
      ra * ow * 0.45 +
      rc * oa * 0.45 +
      rw * oc * 0.35 -
      rw * oa * 0.15 -
      ra * oc * 0.15 -
      rc * ow * 0.10;
    return Math.max(0.85, Math.min(1.45, 1.0 + bonus));
  }

  _applyPoolLoss(pool, powerLoss) {
    if (powerLoss <= 0) return;
    let rem = powerLoss;
    // Frontline Warriors absorb damage first, then Cavalry, then backline Archers, then Elites
    for (const k of ['w', 'c', 'a']) {
      const cur = pool[k] || 0;
      if (cur >= rem) {
        pool[k] = cur - rem;
        rem = 0;
        break;
      }
      rem -= cur;
      pool[k] = 0;
    }
    pool.n = (pool.w || 0) + (pool.a || 0) + (pool.c || 0);
    if (rem > 0) {
      pool.e = Math.max(0, pool.e - rem / 8);
    }
    if (pool.n <= 0 && pool.e <= 0) {
      pool.atkMult = 1;
      pool.spdMult = 1;
      pool.defMult = 1;
    }
  }

  _destroyTower(lane, tw, decayed = false) {
    const isInner = tw.slot === 0 || tw.slot === 3;
    const tierLabel = isInner ? this._t('2차 포탑', 'Inner Tower') : this._t('1차 포탑', 'Outer Tower');
    tw.hp = 0;
    tw.level = 0;
    tw.destroyed = true;
    tw.shooting = false;
    const ownerName = this.cfg.teamNames[tw.team];
    const msg = decayed
      ? this._t(
          `🏚️ ${ownerName} ${this._laneKo(lane.id)} ${tierLabel}이 노후화되어 붕괴했습니다!`,
          `🏚️ ${ownerName}'s ${this._laneKo(lane.id)} ${tierLabel} crumbled from decay!`
        )
      : this._t(
          `💥 ${ownerName} ${this._laneKo(lane.id)} ${tierLabel}이 파괴되었습니다!`,
          `💥 ${ownerName}'s ${this._laneKo(lane.id)} ${tierLabel} was destroyed!`
        );
    this._addLog('destroy', msg, tw.team);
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
    this._addLog(next.type === 'plan' ? 'plan' : 'phase', `🎺 ${next.label}`);
    this._pushEvent(next.type === 'plan' ? 'plan_start' : 'phase_change', {
      stage: next.id,
      label: next.label,
    });
  }

  _finish(reason, forcedWinner = null, forcedWinReason = null) {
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
    let winReason = this._t('무승부', 'Draw');

    if (forcedWinner === 'A' || forcedWinner === 'B') {
      winner = forcedWinner;
      winReason = forcedWinReason || this._t('상대 항복', 'Opponent Surrendered');
    } else if (this.teams.A.baseHp <= 0 && this.teams.B.baseHp > 0) {
      winner = 'B';
      winReason = this._t('성채 함락', 'Citadel Destroyed');
    } else if (this.teams.B.baseHp <= 0 && this.teams.A.baseHp > 0) {
      winner = 'A';
      winReason = this._t('성채 함락', 'Citadel Destroyed');
    } else if (Math.abs(ratioA - ratioB) >= 0.03) {
      winner = ratioA > ratioB ? 'A' : 'B';
      winReason = this._t('성채 체력 우세', 'Citadel HP Lead');
    } else if (Math.abs(territoryA - territoryB) >= 0.005) {
      winner = territoryA > territoryB ? 'A' : 'B';
      winReason = this._t('점령 영역 우세', 'Territory Lead');
    } else if (this.teams.A.totalSolved !== this.teams.B.totalSolved) {
      winner = this.teams.A.totalSolved > this.teams.B.totalSolved ? 'A' : 'B';
      winReason = this._t('정답 수 우세', 'Problems Solved Lead');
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
      endedAt: Date.now(),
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
        ? this._t('🏁 경기 종료! 무승부입니다!', '🏁 Match Over! It is a Draw!')
        : this._t(
            `🏆 경기 종료! ${this.cfg.teamNames[winner]} 승리! (${winReason})`,
            `🏆 Match Over! ${this.cfg.teamNames[winner]} Wins! (${winReason})`
          );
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

    let rankInTeam = null;
    let teamTotalPlayers = null;
    if (this.status === 'ended') {
      const teammates = [...this.players.values()]
        .filter((m) => m.team === p.team)
        .sort((a, b) => b.soldiersSpawned - a.soldiersSpawned || b.solved - a.solved);
      teamTotalPlayers = teammates.length;
      const idx = teammates.findIndex((m) => m.pid === p.pid);
      rankInTeam = idx >= 0 ? idx + 1 : null;
    }

    return {
      pid: p.pid,
      team: p.team,
      name: p.name,
      tier: p.tier,
      streak: p.streak,
      maxStreak: p.maxStreak || 0,
      solved: p.solved,
      wrong: p.wrong || 0,
      giveups: p.giveups || 0,
      soldiersSpawned: Math.round(p.soldiersSpawned || 0),
      rankInTeam,
      teamTotalPlayers,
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

  getTeacherReport() {
    const players = [...this.players.values()]
      .sort((a, b) => {
        if (a.team !== b.team) return a.team === 'A' ? -1 : 1;
        return b.soldiersSpawned - a.soldiersSpawned || b.solved - a.solved || a.name.localeCompare(b.name, 'ko');
      })
      .map((p) => {
        const attempts = (p.solved || 0) + (p.wrong || 0);
        const accuracy = attempts > 0 ? Math.round((p.solved / attempts) * 100) : null;
        const weakTopics = Object.entries(p.topicStats || {})
          .map(([tid, st]) => {
            const c = st.correct || 0;
            const w = st.wrong || 0;
            const g = st.giveup || 0;
            const tot = c + w + g;
            const acc = tot > 0 ? Math.round((c / tot) * 100) : 100;
            return { tid, correct: c, wrong: w, giveup: g, acc };
          })
          .filter((x) => (x.wrong + x.giveup) > 0 && x.acc < 80)
          .sort((a, b) => a.acc - b.acc || (b.wrong + b.giveup) - (a.wrong + a.giveup))
          .slice(0, 2);
        return {
          pid: p.pid,
          team: p.team,
          name: p.name,
          connected: Boolean(p.connected),
          tier: p.tier,
          solved: p.solved || 0,
          wrong: p.wrong || 0,
          giveups: p.giveups || 0,
          accuracy,
          streak: p.streak || 0,
          maxStreak: p.maxStreak || 0,
          soldiersSpawned: Math.round(p.soldiersSpawned || 0),
          gold: Math.round(p.gold || 0),
          goldEarned: Math.round(p.goldEarned || 0),
          atkLevel: p.atkLevel || 0,
          spdLevel: p.spdLevel || 0,
          defLevel: p.defLevel || 0,
          weakTopics,
        };
      });

    const topicStats = {};
    for (const [tid, st] of Object.entries(this.topicStats || {})) {
      topicStats[tid] = {
        correct: st.correct || 0,
        wrong: st.wrong || 0,
        giveup: st.giveup || 0,
      };
    }

    return {
      status: this.status,
      elapsed: Math.round(this.elapsed),
      teamNames: { ...this.cfg.teamNames },
      players,
      topicStats,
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
        armyLevel: tm.armyLevel || 0,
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
        underdog: this._isUnderdog(t),
        buffType: tm.buffRemaining > 0 ? tm.buffType : null,
        buffRemaining: Math.ceil(tm.buffRemaining || 0),
        buffAtkMult: tm.buffRemaining > 0 ? tm.buffAtkMult : 1.0,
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
            w: Number((l.pool.A.w || 0).toFixed(1)),
            a: Number((l.pool.A.a || 0).toFixed(1)),
            c: Number((l.pool.A.c || 0).toFixed(1)),
            e: Number(l.pool.A.e.toFixed(2)),
            pwr: Number((((l.pool.A.atkMult || 1) + (l.pool.A.defMult || 1)) * 0.5 * this._getArmyBuffs('A').atk).toFixed(2)),
          },
          B: {
            n: Number(l.pool.B.n.toFixed(1)),
            w: Number((l.pool.B.w || 0).toFixed(1)),
            a: Number((l.pool.B.a || 0).toFixed(1)),
            c: Number((l.pool.B.c || 0).toFixed(1)),
            e: Number(l.pool.B.e.toFixed(2)),
            pwr: Number((((l.pool.B.atkMult || 1) + (l.pool.B.defMult || 1)) * 0.5 * this._getArmyBuffs('B').atk).toFixed(2)),
          },
        },
        marching: l.marching.map((m) => ({
          id: m.id,
          team: m.team,
          unitType: m.unitType || 'warrior',
          n: m.n,
          e: m.e,
          pos: Number(m.pos.toFixed(1)),
          frac: Number((m.pos / l.total).toFixed(4)),
          spdMult: Number(((m.spdMult || 1) * this._getArmyBuffs(m.team).spd).toFixed(2)),
          pwr: Number((((m.atkMult || 1) + (m.defMult || 1)) * 0.5 * this._getArmyBuffs(m.team).atk).toFixed(2)),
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
        baseShooting: { A: Boolean(l.baseShooting?.A), B: Boolean(l.baseShooting?.B) },
        clashing: l.clashing,
        inCombat: l.inCombat,
      };
    }

    return {
      status: this.status,
      lang: this.cfg.lang,
      mode: this.cfg.mode,
      autoStartRemaining: this.status === 'lobby' && this.autoStartRemaining > 0 ? Math.ceil(this.autoStartRemaining) : 0,
      planCallerTeam: this.planCallerTeam || null,
      stageIdx: this.stageIdx,
      stageId: stage.id,
      stageLabel:
        this.status === 'plan'
          ? this.planCallerTeam
            ? this._t(`${this.cfg.teamNames[this.planCallerTeam]} 작전타임`, `${this.cfg.teamNames[this.planCallerTeam]} Timeout`)
            : this._t('작전타임', 'Tactical Timeout')
          : this._t(stage.label, 'Battle in Progress (40m)'),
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
      objective: {
        active: this.objective.active,
        round: this.objective.round,
        type: this.objective.type,
        label: this.objective.label,
        remaining: Math.ceil(this.objective.remaining),
        duration: this.objective.duration,
        scoreA: this.objective.scoreA,
        scoreB: this.objective.scoreB,
        nextSpawnIn: this.objective.active ? 0 : Math.max(0, Math.ceil(this.objective.nextSpawnAt - this.elapsed)),
      },
      logs: this.logs.slice(-14),
      events,
      result: this.result,
    };
  }

  // Lightweight snapshot for student mobile/tablet clients (omits heavy 3D marching arrays & logs)
  getPlayerSnapshot(events = []) {
    const full = this.getSnapshot(events);
    const liteLanes = {};
    for (const id of LANE_IDS) {
      const l = full.lanes[id];
      liteLanes[id] = {
        id,
        frontFrac: l.frontFrac,
        towers: l.towers.map((tw) => ({ slot: tw.slot, team: tw.team, level: tw.level })),
      };
    }
    return {
      status: full.status,
      lang: full.lang,
      mode: full.mode,
      autoStartRemaining: full.autoStartRemaining,
      stageRemaining: full.stageRemaining,
      teams: {
        A: {
          name: full.teams.A.name,
          baseHp: full.teams.A.baseHp,
          baseMaxHp: full.teams.A.baseMaxHp,
          armyLevel: full.teams.A.armyLevel,
          exp: full.teams.A.exp,
          players: full.teams.A.players,
          nextUpgrade: full.teams.A.nextUpgrade,
          underdog: full.teams.A.underdog,
          buffType: full.teams.A.buffType,
          buffRemaining: full.teams.A.buffRemaining,
        },
        B: {
          name: full.teams.B.name,
          baseHp: full.teams.B.baseHp,
          baseMaxHp: full.teams.B.baseMaxHp,
          armyLevel: full.teams.B.armyLevel,
          exp: full.teams.B.exp,
          players: full.teams.B.players,
          nextUpgrade: full.teams.B.nextUpgrade,
          underdog: full.teams.B.underdog,
          buffType: full.teams.B.buffType,
          buffRemaining: full.teams.B.buffRemaining,
        },
      },
      lanes: liteLanes,
      objective: full.objective,
      events,
      result: full.result,
    };
  }

  // ---- Durable Object Crash/Restart Persistence ----
  serializeState() {
    return {
      v: 1,
      status: this.status,
      prevStatusBeforePause: this.prevStatusBeforePause,
      stageIdx: this.stageIdx,
      stageRemaining: this.stageRemaining,
      elapsed: this.elapsed,
      playedSec: this.playedSec,
      manualPlanRemaining: this.manualPlanRemaining,
      planCallerTeam: this.planCallerTeam,
      autoStartRemaining: this.autoStartRemaining,
      objective: this.objective,
      teams: this.teams,
      lanes: this.lanes,
      topicStats: this.topicStats,
      logs: this.logs.slice(-20),
      eventSeq: this.eventSeq,
      marchSeq: this.marchSeq,
      result: this.result,
      cfg: {
        noiseThreshold: this.cfg.noiseThreshold,
        timeScale: this.cfg.timeScale,
        baseMaxHp: this.cfg.baseMaxHp,
      },
      players: [...this.players.values()].map((p) => ({
        ...p,
        connected: false,
      })),
    };
  }

  restoreState(saved) {
    if (!saved || saved.v !== 1) return false;
    this.status = saved.status || 'lobby';
    this.prevStatusBeforePause = saved.prevStatusBeforePause || 'playing';
    this.stageIdx = saved.stageIdx || 0;
    this.stageRemaining = typeof saved.stageRemaining === 'number' ? saved.stageRemaining : TIMELINE[0].duration;
    this.elapsed = saved.elapsed || 0;
    this.playedSec = saved.playedSec ?? this.elapsed;
    this.manualPlanRemaining = saved.manualPlanRemaining || 0;
    this.planCallerTeam = saved.planCallerTeam || null;
    this.autoStartRemaining = saved.autoStartRemaining || 0;
    if (saved.objective) this.objective = { ...this.objective, ...saved.objective };
    if (saved.teams?.A && saved.teams?.B) this.teams = saved.teams;
    if (saved.lanes) this.lanes = saved.lanes;
    if (saved.topicStats) this.topicStats = saved.topicStats;
    if (Array.isArray(saved.logs)) this.logs = saved.logs;
    this.eventSeq = (saved.eventSeq || 0) + 100;
    this.marchSeq = (saved.marchSeq || 0) + 100;
    this.result = saved.result || null;
    if (saved.cfg) {
      if (typeof saved.cfg.noiseThreshold === 'number') this.cfg.noiseThreshold = saved.cfg.noiseThreshold;
      if (typeof saved.cfg.timeScale === 'number') this.cfg.timeScale = saved.cfg.timeScale;
      if (typeof saved.cfg.baseMaxHp === 'number') this.cfg.baseMaxHp = saved.cfg.baseMaxHp;
    }
    this.players = new Map();
    for (const p of saved.players || []) {
      if (p && p.pid) {
        this.players.set(p.pid, { ...p, connected: false });
      }
    }
    return true;
  }
}
