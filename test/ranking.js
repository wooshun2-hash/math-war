// Class ranking: score formula, eligibility and board grouping
import assert from 'node:assert/strict';
import { Game } from '../shared/game.js';
import { bestPerClass, shownClassName, boardKey, boardKeys, boardLabel, classScore, isRankable, sameClass, seasonLabel, seasonOf, seasonOfEntry, seasonPeriod, solvedPer10Min, tierOf, unitLabel } from '../ranking/rules.js';
import { keepFinishedMatch } from '../ranking/server.js';

// 25 students, 30 minutes, 400 points at 80% accuracy
const players = Array.from({ length: 25 }, () => ({ solvedByTier: { easy: 2, mid: 4, hard: 2 }, solved: 8, wrong: 2, giveups: 0 }));
const rank = classScore(players, 1800);
assert.equal(rank.score, 427);
assert.equal(rank.accuracy, 80);
assert.ok(isRankable(rank));

// Students who never tried don't pull the class down
assert.equal(classScore([...players, { solved: 0, wrong: 0, giveups: 0 }], 1800).score, 427);
assert.equal(classScore([], 1800).score, 0);
assert.ok(!isRankable(classScore(players, 599)));
assert.ok(!isRankable(classScore(players.slice(0, 4), 1800)));

// Real match: difficulty points, real time instead of the speed slider
const game = new Game();
for (let i = 0; i < 6; i++) game.joinPlayer(`p${i}`, i < 5 ? 'A' : 'B', `s${i}`);
game.setPlayerTier('p0', 'hard');
game.setPlayerTier('p1', 'mid');
game.start();
game.updateConfig({ timeScale: 2 });
for (let i = 0; i < 1200; i++) game.tick(0.1);
for (let i = 0; i < 5; i++) assert.ok(game.submitAnswer(`p${i}`, String(game.players.get(`p${i}`).problem.answer)).correct);
const copy = new Game();
copy.restoreState(JSON.parse(JSON.stringify(game.serializeState())));
copy.endMatchBySolved();
const A = classScore([...copy.players.values()].filter((p) => p.team === 'A'), copy.playedSec);
assert.equal(A.points, 3 + 2 + 1 + 1 + 1);
assert.equal(A.players, 5);
assert.equal(A.seconds, 120);
assert.equal(A.score, Math.round((8 / 5 / 2) * 1000));

// The whole match is kept, divided by all of its time: 40 minutes at the 10-minute pace scores the same,
// and going hard for only 10 of the 40 minutes scores a quarter.
const finished = (sec, times) => {
  let saved;
  const list = players.map((p) => ({ ...p, team: 'A', solved: p.solved * times, wrong: p.wrong * times, solvedByTier: { easy: 2 * times, mid: 4 * times, hard: 2 * times } }));
  keepFinishedMatch({ exec: (q, ...args) => { if (q.startsWith('INSERT')) saved = JSON.parse(args[1]); } },
    { status: 'ended', result: { endedAt: 1 }, playedSec: sec, players: new Map(list.map((p, i) => [i, p])) });
  return saved.A;
};
assert.equal(finished(600, 1).score, 1280);
assert.equal(finished(2400, 4).score, 1280);
assert.equal(finished(2400, 1).score, 320);
assert.equal(solvedPer10Min(finished(2400, 4)), 200);

assert.equal(boardKey(['g6s1_u1'], 'ko'), 'ko:g6');
assert.equal(boardKey(['g3s1_u1', 'g3s1_u3'], 'ko'), 'ko:g3');
assert.equal(boardKey(['g3s1_u1', 'g6s1_u1'], 'ko'), 'ko:mix');
assert.deepEqual(boardKeys('ko'), ['ko:g3', 'ko:g4', 'ko:g5', 'ko:g6', 'ko:mix']);
assert.ok(boardKeys('en').length > 1 && boardKeys('en').every((k) => k.startsWith('en:')));
assert.equal(boardLabel('ko:g3'), '3학년');
assert.equal(unitLabel(['g3s1_u1'], 'ko'), '3-1 1. 덧셈과 뺄셈');
assert.equal(unitLabel(['g3s1_u1', 'g3s1_u3'], 'ko'), '단원 2개');
assert.equal(unitLabel(['g3s1_u1', 'g6s1_u1'], 'ko'), '3~6학년 단원 2개');
assert.equal(unitLabel([''], 'ko'), '');
assert.equal(tierOf(1, 1).id, 'challenger');
assert.deepEqual(
  Array.from({ length: 10 }, (_, i) => tierOf(i + 1, 10).ko),
  ['챌린저', '다이아', '다이아', '플래티넘', '플래티넘', '골드', '골드', '실버', '실버', '브론즈']
);
assert.deepEqual([3, 4, 10, 11, 100].map((p) => tierOf(p, 100).id), ['challenger', 'master', 'master', 'diamond', 'bronze']);

// One teacher's class counts once however its name was typed
const cls = (school, className, board = 'ko:g6') => ({ school, className, board });
const same = (a, b) => assert.ok(sameClass(a, b) && sameClass(b, a), `${a.school} ${a.className} = ${b.school} ${b.className}`);
const differ = (a, b) => assert.ok(!sameClass(a, b) && !sameClass(b, a), `${a.school} ${a.className} != ${b.school} ${b.className}`);
same(cls('광주 월계초', '3'), cls('광주 월계초', '3반'));
same(cls('월계초등학교', '6학년 3반'), cls('광주 월계초', '3반'));
same(cls('군산부설초', '군산부설초 6학년 2반'), cls('군산부설초', '6-2'));
same(cls('대운초 6학년', '6반', 'ko:mix'), cls('대운초', '6학년 6반', 'ko:mix'));
same(cls('부안초', '6학년 연꽃반'), cls('부안초', '연꽃반'));
same(cls('Oak School', 'Class 3', 'en:g6'), cls('oak school', '3', 'en:g6'));
differ(cls('월계초등학교', '4반'), cls('광주 월계초', '3반'));
differ(cls('부안초', '3반'), cls('부안초', '13반'));
differ(cls('부안초', '5학년 3반'), cls('부안초', '6학년 3반'));
differ(cls('부안초', '5학년 3반'), cls('부안초', '3반'));
differ(cls('부안초', '3반'), cls('월계초', '3반'));
assert.deepEqual(
  bestPerClass([
    { id: 1, owner: 'a', ...cls('월계초', '3반') },
    { id: 2, owner: 'b', ...cls('월계초', '3반') }, // another account
    { id: 3, owner: 'a', ...cls('월계초', '3') },
    { id: 4, owner: 'a', ...cls('월계초', '4반') },
  ]).map((e) => e.id),
  [1, 2, 4]
);
assert.equal(shownClassName(cls('군산부설초', '군산부설초 6학년 2반')), '6학년 2반');
assert.equal(shownClassName(cls('월계초', '3')), '3반');
assert.equal(shownClassName(cls('부안초', '6학년 연꽃반')), '6학년 연꽃반');

// Seasons change at midnight in Korea on March 1 and September 1
const kst = (text) => Date.parse(`${text}+09:00`);
assert.equal(seasonOf(kst('2026-12-30T10:00:00')), '2026-2');
assert.equal(seasonOf(kst('2027-01-15T10:00:00')), '2026-2');
assert.equal(seasonOf(kst('2027-02-28T23:59:59')), '2026-2');
assert.equal(seasonOf(kst('2027-03-01T00:00:00')), '2027-1');
assert.equal(seasonOf(kst('2027-08-31T23:59:59')), '2027-1');
assert.equal(seasonOf(kst('2027-09-01T00:00:00')), '2027-2');
assert.equal(seasonOfEntry('812951:1798516671660:B'), '2026-2');
assert.equal(seasonLabel('2027-1', 'ko'), '2027 시즌 1');
assert.equal(seasonPeriod('2027-1', 'ko'), '2027.3.1. ~ 2027.8.31.');
assert.equal(seasonPeriod('2027-2', 'ko'), '2027.9.1. ~ 2028.2.29.');
console.log('✅ ranking tests passed');
