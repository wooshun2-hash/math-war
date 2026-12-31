// 한국어 문제 템플릿 검사: 단원·난이도마다 5개인지, 답을 학생 화면에서 입력할 수 있는지, 식과 조사가 맞는지
import assert from 'node:assert/strict';
import { POOLS, ALL_TOPIC_IDS, checkAnswer, generateProblem } from '../shared/problems.js';
import { SOLVERS, numbersIn } from './problem_solvers.js';

const RUNS = 1500;
const BATCHIM = new Set('013678');

/** "a + b × c = ?" 꼴 문제를 따로 계산한다. 식이 아니면 null. */
function evaluate(text) {
  const m = text.match(/^(.+?) = \?(?: \(소수로\))?$/);
  if (!m) return null;
  const js = m[1]
    .replace(/\[\[(\d+);(\d+)\/(\d+)\]\]/g, '($1+$2/$3)')
    .replace(/\[\[(\d+)\/(\d+)\]\]/g, '($1/$2)')
    .replace(/×/g, '*')
    .replace(/÷/g, '/');
  return /^[\d\s.+\-*/()]+$/.test(js) ? Function(`return (${js})`)() : null;
}

/** 답을 학생이 누를 글자로 바꾼다. 분수는 분모가 작은 것부터 찾는다. */
function typed(answer, type) {
  if (type === 'number') return String(answer);
  for (let d = 1; d <= 2000; d++) {
    const n = Math.round(answer * d);
    if (Math.abs(n / d - answer) < 1e-9) return d === 1 ? String(n) : `${n}/${d}`;
  }
  return null;
}

/** 숫자나 분수 바로 뒤의 조사가 받침과 맞는지 본다. */
function badJosa(text) {
  const plain = text.replace(/\[\[(?:\d+;)?(\d+)\/\d+\]\]/g, '$1');
  for (const [, digit, particle] of plain.matchAll(/(\d)(으로|로|은|는|이|가|을|를|과|와)(?=도? )/g)) {
    const ok = particle === '으로' ? '036'.includes(digit)
      : particle === '로' ? !'036'.includes(digit)
      : '은이을과'.includes(particle) === BATCHIM.has(digit);
    if (!ok) return `${digit}${particle}`;
  }
  return null;
}

// 처음 두 개(problems.js, problems_extra.js)가 아니라 problems_more.js에 있는 템플릿인지
const added = (id) => Number(id.split('_').pop()) > 2 || /g4s2_u6|g5s1_u4|g5s2_u5/.test(id);

let evaluated = 0;
let solved = 0;
const forms = new Map();
for (const [tier, pool] of Object.entries(POOLS)) {
  assert.equal(new Set(pool.map((t) => t.id)).size, pool.length, `${tier}: 템플릿 ID가 겹침`);
  for (const id of ALL_TOPIC_IDS) assert.equal(pool.filter((t) => t.topic === id).length, 5, `${tier} ${id}: 템플릿 5개`);
  for (const { id, topic, gen } of pool) {
    const texts = new Set();
    for (let i = 0; i < RUNS; i++) {
      const p = gen(Math.random);
      const where = `${id}: ${p.text} → ${p.answer}`;
      texts.add(p.text);
      assert(!/undefined|NaN|null|Infinity|\d\.\d{4,}/.test(p.text + p.hint), where);
      assert(Number.isFinite(p.answer) && p.answer >= 0, where);
      assert(!/(^|[^\d\w)\]□ ] ?|= |가 )-\d/.test(p.text), `음수가 나옴 ${where}`);
      const scores = [...p.text.matchAll(/(\d+)점/g)].map((m) => Number(m[1]));
      if (/점수는|몇 점/.test(p.text) && !p.text.includes('합계')) scores.push(p.answer);
      assert(scores.every((s) => s <= 100), `100점을 넘는 점수 ${where}`);
      assert(p.answerType === 'number' || p.answerType === 'fraction', where);
      if (p.answerType === 'number') assert(/^\d+(\.\d{1,4})?$/.test(String(p.answer)), `입력하기 어려운 답 ${where}`);
      const input = typed(p.answer, p.answerType);
      assert(input && checkAnswer(input, p.answer), `입력할 수 없는 답 ${where}`);
      for (const [, , n, d] of p.text.matchAll(/\[\[(?:(\d+);)?(\d+)\/(\d+)\]\]/g)) assert(Number(n) > 0 && Number(d) > 1, where);
      for (const [, , n, d] of p.text.matchAll(/\[\[(\d+);(\d+)\/(\d+)\]\]/g)) assert(Number(n) < Number(d), where);
      assert.equal(badJosa(p.text), null, `조사 ${where}`);
      const value = evaluate(p.text);
      if (value !== null) {
        evaluated++;
        assert(Math.abs(value - p.answer) < 1e-6, `식의 값 ${value} ≠ ${where}`);
      } else {
        assert(SOLVERS[id], `${id}: test/problem_solvers.js에 풀이가 없음`);
        const again = SOLVERS[id](numbersIn(p.text), p.text);
        solved++;
        assert(Math.abs(again - p.answer) < 1e-6, `다시 푼 답 ${again} ≠ ${where}`);
      }
      const form = `${topic} ${p.text.replace(/\[\[.*?\]\]/g, 'F').replace(/\d[\d,.]*/g, 'N')}`;
      if (/[가-힣]/.test(p.text) && !p.text.startsWith('규칙:')) forms.set(form, (forms.get(form) ?? new Set()).add(id));
    }
    assert(texts.size >= 4, `${id}: 나올 수 있는 문제가 ${texts.size}개뿐`);
  }
}
// 처음 두 개끼리 겹치는 것은 예전부터 있던 것이라 두고, 나중에 더한 템플릿만 본다.
const repeated = [...forms].filter(([, ids]) => ids.size > 1 && [...ids].some(added)).map(([form, ids]) => `${form} (${[...ids].join(', ')})`);
assert.deepEqual(repeated, [], '같은 단원에 숫자만 다른 문장제가 있음');

const one = generateProblem('hard', null, Math.random, ['g6s2_u6']);
assert.equal(one.topic, 'g6s2_u6');
const total = Object.values(POOLS).flat().length;
assert.equal(total, ALL_TOPIC_IDS.length * 15);
console.log(`문제 템플릿 ${total}개 × ${RUNS}번 확인 (식 ${evaluated.toLocaleString()}개와 문장제 ${solved.toLocaleString()}개는 따로 풀어 맞춰 봄)`);
