// 채점 검사: 연타하거나 늦게 도착한 답이 다음 문제의 답으로 채점되지 않는지
import assert from 'node:assert/strict';
import { Game } from '../shared/game.js';

function setup() {
  const game = new Game({}, Math.random);
  game.start();
  game.joinPlayer('p', 'A', '학생');
  return { game, p: game.players.get('p') };
}

for (let i = 0; i < 2000; i++) {
  const { game, p } = setup();
  const { id, answer } = p.problem;
  const hp = game.teams.A.baseHp;
  assert.equal(game.submitAnswer('p', String(answer), 'mid', id).correct, true);
  const again = game.submitAnswer('p', String(answer), 'mid', id);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'stale');
  assert.equal(again.state?.problem?.id, p.problem.id, '학생 화면에 새 문제가 가야 함');
  assert.deepEqual([p.solved, p.wrong, p.streak, game.teams.A.baseHp], [1, 0, 1, hp], '연타가 오답으로 처리됨');
  assert(p.cooldownUntil <= game.elapsed, '연타로 쿨다운이 걸림');
}
console.log('1) 정답을 연타해도 오답이 되지 않음');

{
  const { game, p } = setup();
  const { id, answer } = p.problem;
  for (let i = 0; i < 2000 && p.problem.id === id; i++) game.tick(0.1);
  assert.notEqual(p.problem.id, id, '90초 뒤 새 문제가 나와야 함');
  assert.equal(game.submitAnswer('p', String(answer), 'mid', id).reason, 'timeout');
  assert.equal(p.wrong, 0);
  assert.equal(game.submitAnswer('p', String(p.problem.answer), 'mid', p.problem.id).correct, true);
  console.log('2) 시간이 지난 답은 오답으로 치지 않고, 새 문제는 바로 풀 수 있음');
}

{
  const { game, p } = setup();
  const { id } = p.problem;
  const hp = game.teams.A.baseHp;
  assert.equal(game.giveUpProblem('p', id).ok, true);
  const next = p.problem.id;
  assert.equal(game.giveUpProblem('p', id).reason, 'stale');
  assert.deepEqual([p.giveups, p.problem.id, hp - game.teams.A.baseHp], [1, next, 20]);
  console.log('3) 포기를 연타해도 한 번만 처리됨');
}

{
  const { game, p } = setup();
  assert.equal(game.submitAnswer('p', '99999999', 'mid', p.problem.id).correct, false);
  assert.equal(p.wrong, 1);
  const old = setup();
  assert.equal(old.game.submitAnswer('p', String(old.p.problem.answer), 'mid').correct, true);
  console.log('4) 진짜 오답은 그대로 오답이고, 배포 전에 열어 둔 화면(문제 번호 없음)도 채점됨');
}
