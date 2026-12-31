// Korean Elementary Math Curriculum Problem Bank (Grades 3~6, Semesters 1~2, 40 Units x 15 Templates = 600 Generators)
// Supports unit-level filtering, textbook vertical fraction markup ([[n/d]], [[w;n/d]]), and mixed-number input.
import { UNIT_GENS_EXTRA } from './problems_extra.js';
import { UNIT_GENS_MORE, josa } from './problems_more.js';
import {
  CURRICULUM_EN,
  MATH_TOPICS_EN,
  ALL_TOPIC_IDS_EN,
  DEFAULT_TOPIC_IDS_EN,
  POOLS_EN,
} from './problems_en.js';

export { CURRICULUM_EN, MATH_TOPICS_EN, ALL_TOPIC_IDS_EN, DEFAULT_TOPIC_IDS_EN };

export const CURRICULUM = [
  {
    grade: 3,
    label: '3학년',
    semesters: [
      {
        semester: 1,
        label: '1학기',
        units: [
          { id: 'g3s1_u1', label: '1. 덧셈과 뺄셈' },
          { id: 'g3s1_u3', label: '3. 나눗셈' },
          { id: 'g3s1_u4', label: '4. 곱셈' },
          { id: 'g3s1_u5', label: '5. 길이와 시간' },
          { id: 'g3s1_u6', label: '6. 분수와 소수' },
        ],
      },
      {
        semester: 2,
        label: '2학기',
        units: [
          { id: 'g3s2_u1', label: '1. 곱셈' },
          { id: 'g3s2_u2', label: '2. 나눗셈' },
          { id: 'g3s2_u3', label: '3. 원' },
          { id: 'g3s2_u4', label: '4. 분수' },
          { id: 'g3s2_u5', label: '5. 들이와 무게' },
        ],
      },
    ],
  },
  {
    grade: 4,
    label: '4학년',
    semesters: [
      {
        semester: 1,
        label: '1학기',
        units: [
          { id: 'g4s1_u1', label: '1. 큰 수' },
          { id: 'g4s1_u2', label: '2. 각도' },
          { id: 'g4s1_u3', label: '3. 곱셈과 나눗셈' },
          { id: 'g4s1_u6', label: '6. 규칙 찾기' },
        ],
      },
      {
        semester: 2,
        label: '2학기',
        units: [
          { id: 'g4s2_u1', label: '1. 분수의 덧셈과 뺄셈' },
          { id: 'g4s2_u2', label: '2. 삼각형' },
          { id: 'g4s2_u3', label: '3. 소수의 덧셈과 뺄셈' },
          { id: 'g4s2_u4', label: '4. 사각형' },
          { id: 'g4s2_u6', label: '6. 다각형' },
        ],
      },
    ],
  },
  {
    grade: 5,
    label: '5학년',
    semesters: [
      {
        semester: 1,
        label: '1학기',
        units: [
          { id: 'g5s1_u1', label: '1. 자연수의 혼합 계산' },
          { id: 'g5s1_u2', label: '2. 약수와 배수' },
          { id: 'g5s1_u3', label: '3. 규칙과 대응' },
          { id: 'g5s1_u4', label: '4. 약분과 통분' },
          { id: 'g5s1_u5', label: '5. 분수의 덧셈과 뺄셈' },
          { id: 'g5s1_u6', label: '6. 다각형의 둘레와 넓이' },
        ],
      },
      {
        semester: 2,
        label: '2학기',
        units: [
          { id: 'g5s2_u1', label: '1. 수의 범위와 어림하기' },
          { id: 'g5s2_u2', label: '2. 분수의 곱셈' },
          { id: 'g5s2_u4', label: '4. 소수의 곱셈' },
          { id: 'g5s2_u5', label: '5. 직육면체' },
          { id: 'g5s2_u6', label: '6. 평균과 가능성' },
        ],
      },
    ],
  },
  {
    grade: 6,
    label: '6학년',
    semesters: [
      {
        semester: 1,
        label: '1학기',
        units: [
          { id: 'g6s1_u1', label: '1. 분수의 나눗셈' },
          { id: 'g6s1_u2', label: '2. 각기둥과 각뿔' },
          { id: 'g6s1_u3', label: '3. 소수의 나눗셈' },
          { id: 'g6s1_u4', label: '4. 비와 비율' },
          { id: 'g6s1_u6', label: '6. 직육면체의 부피와 겉넓이' },
        ],
      },
      {
        semester: 2,
        label: '2학기',
        units: [
          { id: 'g6s2_u1', label: '1. 분수의 나눗셈' },
          { id: 'g6s2_u2', label: '2. 소수의 나눗셈' },
          { id: 'g6s2_u4', label: '4. 비례식과 비례배분' },
          { id: 'g6s2_u5', label: '5. 원의 둘레와 넓이' },
          { id: 'g6s2_u6', label: '6. 원기둥, 원뿔, 구' },
        ],
      },
    ],
  },
];

// Flat list of all units (kept as MATH_TOPICS for compatibility)
export const MATH_TOPICS = CURRICULUM.flatMap((g) =>
  g.semesters.flatMap((s) =>
    s.units.map((u) => ({
      id: u.id,
      grade: g.grade,
      semester: s.semester,
      shortLabel: u.label,
      label: `${g.grade}-${s.semester} ${u.label}`,
    }))
  )
);

export const ALL_TOPIC_IDS = MATH_TOPICS.map((t) => t.id);
export const DEFAULT_TOPIC_IDS = MATH_TOPICS.filter((t) => t.grade === 6).map((t) => t.id);

function randInt(min, max, rng = Math.random) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function pick(arr, rng = Math.random) {
  return arr[Math.floor(rng() * arr.length)];
}

function gcd(a, b) {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a || 1;
}

function lcm(a, b) {
  return (a * b) / gcd(a, b);
}

function round(v, d = 6) {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

function F(n, d) {
  return `[[${n}/${d}]]`;
}

function MF(w, n, d) {
  return `[[${w};${n}/${d}]]`;
}

const COPRIME_PAIRS = [
  [2, 3], [2, 5], [2, 7], [3, 4], [3, 5], [3, 7], [4, 5], [4, 7], [5, 6], [5, 7],
];

function pickProperReduced(dens, rng) {
  for (let i = 0; i < 30; i++) {
    const d = pick(dens, rng);
    const n = randInt(1, d - 1, rng);
    if (gcd(n, d) === 1) return [n, d];
  }
  return [1, 2];
}

// ============================================================================
// UNIT GENERATORS (37 units x { easy, mid, hard })
// ============================================================================
const UNIT_GENS = {
  // ---------------- 3학년 1학기 ----------------
  g3s1_u1: {
    easy(rng) {
      const a = randInt(120, 480, rng);
      const b = randInt(110, 490, rng);
      return { text: `${a} + ${b} = ?`, answer: a + b, answerType: 'number', hint: '3-1 덧셈과 뺄셈' };
    },
    mid(rng) {
      const b = randInt(135, 460, rng);
      const diff = randInt(115, 480, rng);
      return { text: `${b + diff} - ${b} = ?`, answer: diff, answerType: 'number', hint: '3-1 세 자리 수 뺄셈' };
    },
    hard(rng) {
      const a = randInt(320, 680, rng);
      const b = randInt(150, 390, rng);
      const c = randInt(120, 290, rng);
      return { text: `${a} + ${b} - ${c} = ?`, answer: a + b - c, answerType: 'number', hint: '3-1 덧셈과 뺄셈 혼합' };
    },
  },
  g3s1_u3: {
    easy(rng) {
      const b = randInt(2, 9, rng);
      const q = randInt(2, 9, rng);
      return { text: `${b * q} ÷ ${b} = ?`, answer: q, answerType: 'number', hint: '3-1 나눗셈' };
    },
    mid(rng) {
      const b = randInt(3, 9, rng);
      const q = randInt(4, 9, rng);
      return { text: `사탕 ${b * q}개를 ${b}명에게 똑같이 나누어 주면 한 명당 몇 개씩 받나요?`, answer: q, answerType: 'number', hint: '3-1 나눗셈 문장제' };
    },
    hard(rng) {
      const b = randInt(3, 9, rng);
      const q = randInt(4, 9, rng);
      return { text: `□ ÷ ${b} = ${q}일 때, □는?`, answer: b * q, answerType: 'number', hint: '3-1 곱셈과 나눗셈의 관계' };
    },
  },
  g3s1_u4: {
    easy(rng) {
      const a = randInt(12, 34, rng);
      const b = randInt(2, 4, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '3-1 (두 자리 수) × (한 자리 수)' };
    },
    mid(rng) {
      const a = randInt(26, 89, rng);
      const b = randInt(4, 9, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '3-1 올림이 있는 곱셈' };
    },
    hard(rng) {
      const a = randInt(18, 48, rng);
      const b = randInt(4, 8, rng);
      const extra = randInt(10, 45, rng);
      return { text: `한 상자에 귤이 ${a}개씩 ${b}상자와 낱개 ${extra}개가 있습니다. 귤은 모두 몇 개인가요?`, answer: a * b + extra, answerType: 'number', hint: '3-1 곱셈 활용' };
    },
  },
  g3s1_u5: {
    easy(rng) {
      const cm = randInt(3, 18, rng);
      const mm = randInt(2, 9, rng);
      return { text: `${cm}cm ${mm}mm는 몇 mm인가요?`, answer: cm * 10 + mm, answerType: 'number', hint: '1cm = 10mm' };
    },
    mid(rng) {
      const km = randInt(2, 9, rng);
      const m = randInt(150, 850, rng);
      return { text: `${km}km ${m}m는 몇 m인가요?`, answer: km * 1000 + m, answerType: 'number', hint: '1km = 1000m' };
    },
    hard(rng) {
      const m = randInt(2, 7, rng);
      const s = randInt(10, 50, rng);
      return { text: `${m}분 ${s}초는 모두 몇 초인가요?`, answer: m * 60 + s, answerType: 'number', hint: '1분 = 60초' };
    },
  },
  g3s1_u6: {
    easy(rng) {
      const d = pick([4, 5, 6, 7, 8, 9], rng);
      const n = randInt(2, d - 1, rng);
      return { text: `${F(1, d)}이 ${n}개이면 어떤 분수인가요?`, answer: n / d, answerType: 'fraction', hint: '3-1 단위분수의 개수' };
    },
    mid(rng) {
      const k = randInt(12, 89, rng);
      return { text: `0.1이 ${k}개이면 어떤 소수인가요?`, answer: round(k / 10), answerType: 'number', hint: '3-1 소수의 이해' };
    },
    hard(rng) {
      const cm = randInt(2, 9, rng);
      const mm = randInt(1, 9, rng);
      return { text: `${cm}cm ${mm}mm를 cm 단위의 소수로 나타내면?`, answer: round(cm + mm / 10), answerType: 'number', hint: '1mm = 0.1cm' };
    },
  },

  // ---------------- 3학년 2학기 ----------------
  g3s2_u1: {
    easy(rng) {
      const a = randInt(112, 345, rng);
      const b = randInt(3, 8, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '3-2 (세 자리 수) × (한 자리 수)' };
    },
    mid(rng) {
      const a = randInt(14, 48, rng);
      const b = randInt(12, 35, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '3-2 (두 자리 수) × (두 자리 수)' };
    },
    hard(rng) {
      const a = randInt(32, 78, rng);
      const b = randInt(24, 65, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '3-2 큰 두 자리 수 곱셈' };
    },
  },
  g3s2_u2: {
    easy(rng) {
      const b = randInt(3, 8, rng);
      const q = randInt(11, 24, rng);
      return { text: `${b * q} ÷ ${b} = ?`, answer: q, answerType: 'number', hint: '3-2 (두 자리 수) ÷ (한 자리 수)' };
    },
    mid(rng) {
      const b = randInt(3, 9, rng);
      const q = randInt(25, 85, rng);
      return { text: `${b * q} ÷ ${b} = ?`, answer: q, answerType: 'number', hint: '3-2 (세 자리 수) ÷ (한 자리 수)' };
    },
    hard(rng) {
      const b = randInt(4, 9, rng);
      const q = randInt(14, 36, rng);
      const r = randInt(1, b - 1, rng);
      return { text: `어떤 수를 ${b}${josa(b, '으로')} 나누었더니 몫이 ${q}, 나머지가 ${r}이었습니다. 어떤 수는?`, answer: b * q + r, answerType: 'number', hint: '나누는 수 × 몫 + 나머지' };
    },
  },
  g3s2_u3: {
    easy(rng) {
      const r = randInt(4, 24, rng);
      return { text: `반지름이 ${r}cm인 원의 지름은 몇 cm인가요?`, answer: r * 2, answerType: 'number', hint: '지름 = 반지름 × 2' };
    },
    mid(rng) {
      const r = randInt(6, 28, rng);
      return { text: `지름이 ${r * 2}cm인 원의 반지름은 몇 cm인가요?`, answer: r, answerType: 'number', hint: '반지름 = 지름 ÷ 2' };
    },
    hard(rng) {
      const r = randInt(4, 15, rng);
      const cnt = randInt(3, 6, rng);
      return { text: `반지름이 ${r}cm인 똑같은 원 ${cnt}개를 겹치지 않게 일렬로 붙여 놓았습니다. 전체 길이는 몇 cm인가요?`, answer: r * 2 * cnt, answerType: 'number', hint: '지름 × 원의 개수' };
    },
  },
  g3s2_u4: {
    easy(rng) {
      const d = pick([3, 4, 5, 6], rng);
      const unit = randInt(2, 7, rng);
      const total = d * unit;
      return { text: `${total}의 ${F(1, d)}은 얼마인가요?`, answer: unit, answerType: 'number', hint: '3-2 자연수의 분수만큼' };
    },
    mid(rng) {
      const d = pick([3, 4, 5, 6, 8], rng);
      const n = randInt(2, d - 1, rng);
      const unit = randInt(2, 6, rng);
      const total = d * unit;
      return { text: `구슬 ${total}개의 ${F(n, d)}${josa(n, '은는')} 몇 개인가요?`, answer: n * unit, answerType: 'number', hint: '전체 ÷ 분모 × 분자' };
    },
    hard(rng) {
      const d = pick([3, 4, 5, 6, 7, 8], rng);
      const w = randInt(2, 5, rng);
      const n = randInt(1, d - 1, rng);
      return { text: `대분수 ${MF(w, n, d)}${josa(n, '을를')} 가분수로 고쳤을 때, 분자는 얼마인가요?`, answer: w * d + n, answerType: 'number', hint: '자연수 × 분모 + 분자' };
    },
  },
  g3s2_u5: {
    easy(rng) {
      const l = randInt(2, 9, rng);
      const ml = randInt(100, 900, rng);
      return { text: `${l}L ${ml}mL는 몇 mL인가요?`, answer: l * 1000 + ml, answerType: 'number', hint: '1L = 1000mL' };
    },
    mid(rng) {
      const kg = randInt(2, 8, rng);
      const g = randInt(150, 850, rng);
      return { text: `${kg}kg ${g}g은 몇 g인가요?`, answer: kg * 1000 + g, answerType: 'number', hint: '1kg = 1000g' };
    },
    hard(rng) {
      const kg1 = randInt(1, 4, rng);
      const g1 = randInt(400, 850, rng);
      const kg2 = randInt(1, 3, rng);
      const g2 = randInt(300, 750, rng);
      return { text: `${kg1}kg ${g1}g + ${kg2}kg ${g2}g은 모두 몇 g인가요?`, answer: (kg1 + kg2) * 1000 + g1 + g2, answerType: 'number', hint: '모두 g으로 바꾸어 더하기' };
    },
  },

  // ---------------- 4학년 1학기 ----------------
  g4s1_u1: {
    easy(rng) {
      const a = randInt(2, 9, rng);
      const b = randInt(1, 9, rng);
      return { text: `10000이 ${a}개, 1000이 ${b}개인 수는?`, answer: a * 10000 + b * 1000, answerType: 'number', hint: '4-1 큰 수의 자릿값' };
    },
    mid(rng) {
      const start = randInt(2, 6, rng) * 10000;
      const step = pick([2000, 3000, 5000], rng);
      return { text: `${start}부터 ${step}씩 4번 뛰어 센 수는?`, answer: start + step * 4, answerType: 'number', hint: '4-1 뛰어 세기' };
    },
    hard(rng) {
      const m = randInt(12, 85, rng);
      const k = randInt(2, 9, rng);
      return { text: `${m}만보다 ${k}만 큰 수는 몇 만인가요? (숫자만)`, answer: m + k, answerType: 'number', hint: '4-1 만 단위 계산' };
    },
  },
  g4s1_u2: {
    easy(rng) {
      const a = randInt(35, 85, rng);
      const b = randInt(35, 80, rng);
      const c = 180 - a - b;
      return { text: `삼각형의 두 각이 ${a}°, ${b}°일 때, 나머지 한 각은 몇 도인가요?`, answer: c, answerType: 'number', hint: '삼각형 세 각의 합 = 180°' };
    },
    mid(rng) {
      const a = randInt(65, 115, rng);
      const b = randInt(70, 110, rng);
      const c = randInt(60, 100, rng);
      const d = 360 - a - b - c;
      return { text: `사각형의 세 각이 ${a}°, ${b}°, ${c}°일 때, 나머지 한 각은 몇 도인가요?`, answer: d, answerType: 'number', hint: '사각형 네 각의 합 = 360°' };
    },
    hard(rng) {
      const a = randInt(35, 140, rng);
      return { text: `일직선(180°)을 두 각으로 나누었을 때 한 각이 ${a}°라면, 다른 한 각은 몇 도인가요?`, answer: 180 - a, answerType: 'number', hint: '평각 = 180°' };
    },
  },
  g4s1_u3: {
    easy(rng) {
      const a = randInt(120, 340, rng);
      const b = pick([20, 30, 40, 50], rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '4-1 (세 자리 수) × (몇십)' };
    },
    mid(rng) {
      const b = randInt(12, 28, rng);
      const q = randInt(11, 32, rng);
      return { text: `${b * q} ÷ ${b} = ?`, answer: q, answerType: 'number', hint: '4-1 (세 자리 수) ÷ (두 자리 수)' };
    },
    hard(rng) {
      const a = randInt(124, 348, rng);
      const b = randInt(14, 36, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '4-1 (세 자리 수) × (두 자리 수)' };
    },
  },
  g4s1_u6: {
    easy(rng) {
      const start = randInt(5, 25, rng);
      const diff = randInt(4, 12, rng);
      return { text: `규칙: ${start}, ${start + diff}, ${start + diff * 2}, ${start + diff * 3}, □ — □에 알맞은 수는?`, answer: start + diff * 4, answerType: 'number', hint: '4-1 일정하게 커지는 규칙' };
    },
    mid(rng) {
      const start = randInt(2, 5, rng);
      const ratio = pick([2, 3], rng);
      const s = [start, start * ratio, start * ratio ** 2, start * ratio ** 3];
      return { text: `규칙: ${s.join(', ')}, □ — □에 알맞은 수는?`, answer: start * ratio ** 4, answerType: 'number', hint: '4-1 곱셈 규칙' };
    },
    hard(rng) {
      const a = randInt(2, 8, rng);
      const b = randInt(3, 9, rng);
      // Growing step: +b, +(b+2), +(b+4), +(b+6)
      const s1 = a;
      const s2 = s1 + b;
      const s3 = s2 + b + 2;
      const s4 = s3 + b + 4;
      const s5 = s4 + b + 6;
      return { text: `규칙: ${s1}, ${s2}, ${s3}, ${s4}, □ — □에 알맞은 수는?`, answer: s5, answerType: 'number', hint: '차이가 2씩 커지는 규칙' };
    },
  },

  // ---------------- 4학년 2학기 ----------------
  g4s2_u1: {
    easy(rng) {
      const d = pick([4, 5, 6, 7, 8, 9, 10], rng);
      const a = randInt(1, d - 1, rng);
      const b = randInt(1, d - 1, rng);
      return { text: `${F(a, d)} + ${F(b, d)} = ?`, answer: (a + b) / d, answerType: 'fraction', hint: '4-2 분모가 같은 분수의 덧셈' };
    },
    mid(rng) {
      const d = pick([4, 5, 6, 7, 8, 9], rng);
      const w1 = randInt(1, 3, rng);
      const w2 = randInt(1, 3, rng);
      const n1 = randInt(1, d - 1, rng);
      const n2 = randInt(1, d - 1, rng);
      return { text: `${MF(w1, n1, d)} + ${MF(w2, n2, d)} = ?`, answer: w1 + w2 + (n1 + n2) / d, answerType: 'fraction', hint: '4-2 대분수의 덧셈' };
    },
    hard(rng) {
      const d = pick([5, 6, 7, 8, 9], rng);
      const w1 = randInt(2, 4, rng);
      const w2 = randInt(1, w1 - 1, rng);
      const n1 = randInt(1, d - 2, rng);
      const n2 = randInt(n1 + 1, d - 1, rng);
      return { text: `${MF(w1, n1, d)} - ${MF(w2, n2, d)} = ?`, answer: w1 - w2 + (n1 - n2) / d, answerType: 'fraction', hint: '4-2 받아내림이 있는 대분수 뺄셈' };
    },
  },
  g4s2_u2: {
    easy(rng) {
      const side = randInt(5, 19, rng);
      return { text: `한 변의 길이가 ${side}cm인 정삼각형의 둘레는 몇 cm인가요?`, answer: side * 3, answerType: 'number', hint: '정삼각형 세 변의 길이는 같다' };
    },
    mid(rng) {
      const eq = randInt(6, 16, rng);
      const base = randInt(4, eq * 2 - 2, rng);
      return { text: `길이가 같은 두 변이 ${eq}cm이고 나머지 한 변이 ${base}cm인 이등변삼각형의 둘레는? (cm)`, answer: eq * 2 + base, answerType: 'number', hint: '이등변삼각형 둘레' };
    },
    hard(rng) {
      const top = randInt(20, 110, rng) * 1;
      const topEven = top % 2 === 0 ? top : top + 1;
      return { text: `이등변삼각형에서 크기가 다른 한 각이 ${topEven}°일 때, 크기가 같은 두 각 중 한 각은 몇 도인가요?`, answer: (180 - topEven) / 2, answerType: 'number', hint: '(180° - 꼭지각) ÷ 2' };
    },
  },
  g4s2_u3: {
    easy(rng) {
      const a = randInt(12, 88, rng) / 10;
      const b = randInt(11, 79, rng) / 10;
      return { text: `${a.toFixed(1)} + ${b.toFixed(1)} = ?`, answer: round(a + b), answerType: 'number', hint: '4-2 소수 한 자리 수 덧셈' };
    },
    mid(rng) {
      const b = randInt(115, 480, rng) / 100;
      const diff = randInt(105, 450, rng) / 100;
      const a = round(b + diff, 2);
      return { text: `${a.toFixed(2)} - ${b.toFixed(2)} = ?`, answer: round(diff), answerType: 'number', hint: '4-2 소수 두 자리 수 뺄셈' };
    },
    hard(rng) {
      const a = randInt(125, 585, rng) / 100;
      const b = randInt(115, 465, rng) / 100;
      return { text: `${a.toFixed(2)} + ${b.toFixed(2)} = ?`, answer: round(a + b), answerType: 'number', hint: '4-2 소수 두 자리 수 덧셈' };
    },
  },
  g4s2_u4: {
    easy(rng) {
      const s = randInt(6, 22, rng);
      return { text: `한 변이 ${s}cm인 마름모의 둘레는 몇 cm인가요?`, answer: s * 4, answerType: 'number', hint: '마름모 네 변의 길이는 같다' };
    },
    mid(rng) {
      const a = randInt(6, 18, rng);
      const b = randInt(5, 16, rng);
      return { text: `이웃하는 두 변이 ${a}cm, ${b}cm인 평행사변형의 둘레는 몇 cm인가요?`, answer: (a + b) * 2, answerType: 'number', hint: '마주 보는 변의 길이가 같다' };
    },
    hard(rng) {
      const ang = randInt(50, 125, rng);
      return { text: `평행사변형에서 한 각이 ${ang}°일 때, 이웃하는 다른 한 각은 몇 도인가요?`, answer: 180 - ang, answerType: 'number', hint: '평행사변형 이웃한 두 각의 합 = 180°' };
    },
  },

  // ---------------- 5학년 1학기 ----------------
  g5s1_u1: {
    easy(rng) {
      const a = randInt(20, 75, rng);
      const b = randInt(3, 9, rng);
      const c = randInt(4, 9, rng);
      return { text: `${a} + ${b} × ${c} = ?`, answer: a + b * c, answerType: 'number', hint: '5-1 곱셈 먼저 계산' };
    },
    mid(rng) {
      const a = randInt(30, 85, rng);
      const b = randInt(4, 11, rng);
      const c = randInt(3, 8, rng);
      const d = randInt(10, 28, rng);
      return { text: `${a} + ${b} × ${c} - ${d} = ?`, answer: a + b * c - d, answerType: 'number', hint: '5-1 혼합 계산' };
    },
    hard(rng) {
      const d = randInt(3, 8, rng);
      const q = randInt(4, 12, rng);
      const a = randInt(12, 42, rng);
      const m = randInt(3, 7, rng);
      const sub = randInt(5, 20, rng);
      return { text: `${a} + ${d * q} ÷ ${d} × ${m} - ${sub} = ?`, answer: a + q * m - sub, answerType: 'number', hint: '5-1 나눗셈·곱셈 앞에서부터' };
    },
  },
  g5s1_u2: {
    easy(rng) {
      const n = pick([12, 16, 18, 20, 24, 28, 30, 32, 36, 40, 42, 45, 48], rng);
      let cnt = 0;
      for (let i = 1; i <= n; i++) if (n % i === 0) cnt++;
      return { text: `${n}의 약수는 모두 몇 개인가요?`, answer: cnt, answerType: 'number', hint: '5-1 약수의 개수' };
    },
    mid(rng) {
      if (rng() < 0.5) {
        const g = pick([4, 5, 6, 7, 8, 9, 10, 12, 14, 15], rng);
        const [m1, m2] = pick(COPRIME_PAIRS, rng);
        return { text: `${g * m1}${josa(g * m1, '과와')} ${g * m2}의 최대공약수는?`, answer: g, answerType: 'number', hint: '5-1 최대공약수' };
      }
      const g = pick([3, 4, 5, 6, 7, 8], rng);
      const [m1, m2] = pick([[2, 3], [2, 5], [3, 4], [3, 5]], rng);
      const a = g * m1;
      const b = g * m2;
      return { text: `${a}${josa(a, '과와')} ${b}의 최소공배수는?`, answer: lcm(a, b), answerType: 'number', hint: '5-1 최소공배수' };
    },
    hard(rng) {
      if (rng() < 0.5) {
        const g = pick([6, 8, 9, 10, 12, 14, 15, 16, 18], rng);
        const [m1, m2] = pick([[2, 3], [2, 5], [3, 4], [3, 5], [4, 5]], rng);
        return {
          text: `사과 ${g * m1}개와 귤 ${g * m2}개를 남김없이 최대한 많은 학생에게 똑같이 나누어 줄 때, 최대 몇 명에게 줄 수 있나요?`,
          answer: g,
          answerType: 'number',
          hint: '5-1 최대공약수 활용',
        };
      }
      const g = pick([3, 4, 5, 6], rng);
      const [m1, m2] = pick([[2, 3], [2, 5], [3, 4], [3, 5]], rng);
      const a = g * m1;
      const b = g * m2;
      return {
        text: `버스 A는 ${a}분마다, 버스 B는 ${b}분마다 출발합니다. 함께 출발한 뒤 몇 분 만에 다시 함께 출발하나요?`,
        answer: lcm(a, b),
        answerType: 'number',
        hint: '5-1 최소공배수 활용',
      };
    },
  },
  g5s1_u3: {
    easy(rng) {
      const k = randInt(3, 9, rng);
      const x = randInt(4, 15, rng);
      return { text: `한 상자에 달걀을 ${k}개씩 담습니다(△ = ○ × ${k}). 상자(○)가 ${x}개이면 달걀(△)은 몇 개인가요?`, answer: x * k, answerType: 'number', hint: '5-1 곱셈 대응 관계' };
    },
    mid(rng) {
      const a = randInt(2, 6, rng);
      const b = randInt(3, 15, rng);
      const x = randInt(5, 16, rng);
      return { text: `대응 관계가 「△ = ○ × ${a} + ${b}」일 때, ○이 ${x}이면 △는 얼마인가요?`, answer: x * a + b, answerType: 'number', hint: '5-1 대응 관계식' };
    },
    hard(rng) {
      const a = randInt(3, 8, rng);
      const b = randInt(4, 18, rng);
      const x = randInt(5, 18, rng);
      return { text: `대응 관계가 「△ = ○ × ${a} + ${b}」일 때, △가 ${x * a + b}이면 ○은 얼마인가요?`, answer: x, answerType: 'number', hint: '5-1 대응 관계 역산' };
    },
  },
  g5s1_u5: {
    easy(rng) {
      const pairs = [[2, 4], [3, 6], [4, 8], [5, 10], [2, 6], [3, 9]];
      const [d1, d2] = pick(pairs, rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      return { text: `${F(n1, d1)} + ${F(n2, d2)} = ?`, answer: n1 / d1 + n2 / d2, answerType: 'fraction', hint: '5-1 통분하여 덧셈' };
    },
    mid(rng) {
      const pairs = [[2, 3], [2, 5], [3, 4], [3, 5], [4, 5], [4, 6], [6, 8]];
      const [d1, d2] = pick(pairs, rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      if (n1 / d1 > n2 / d2) {
        return { text: `${F(n1, d1)} - ${F(n2, d2)} = ?`, answer: n1 / d1 - n2 / d2, answerType: 'fraction', hint: '5-1 통분하여 뺄셈' };
      }
      return { text: `${F(n1, d1)} + ${F(n2, d2)} = ?`, answer: n1 / d1 + n2 / d2, answerType: 'fraction', hint: '5-1 통분하여 덧셈' };
    },
    hard(rng) {
      const pairs = [[2, 3], [3, 4], [3, 5], [4, 5], [4, 6]];
      const [d1, d2] = pick(pairs, rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      const w1 = randInt(2, 4, rng);
      const w2 = randInt(1, w1 - 1, rng);
      return { text: `${MF(w1, n1, d1)} - ${MF(w2, n2, d2)} = ?`, answer: w1 - w2 + n1 / d1 - n2 / d2, answerType: 'fraction', hint: '5-1 이분모 대분수의 뺄셈' };
    },
  },
  g5s1_u6: {
    easy(rng) {
      const w = randInt(6, 20, rng);
      const h = randInt(4, 16, rng);
      return { text: `가로 ${w}cm, 세로 ${h}cm인 직사각형의 넓이는? (cm²)`, answer: w * h, answerType: 'number', hint: '가로 × 세로' };
    },
    mid(rng) {
      if (rng() < 0.5) {
        const b = randInt(4, 14, rng) * 2;
        const h = randInt(5, 16, rng);
        return { text: `밑변 ${b}cm, 높이 ${h}cm인 삼각형의 넓이는? (cm²)`, answer: (b * h) / 2, answerType: 'number', hint: '밑변 × 높이 ÷ 2' };
      }
      const d1 = randInt(4, 12, rng) * 2;
      const d2 = randInt(5, 17, rng);
      return { text: `두 대각선이 ${d1}cm, ${d2}cm인 마름모의 넓이는? (cm²)`, answer: (d1 * d2) / 2, answerType: 'number', hint: '대각선 × 대각선 ÷ 2' };
    },
    hard(rng) {
      const top = randInt(4, 13, rng);
      const bot = randInt(top + 2, 22, rng);
      const h = randInt(2, 9, rng) * 2;
      return { text: `윗변 ${top}cm, 아랫변 ${bot}cm, 높이 ${h}cm인 사다리꼴의 넓이는? (cm²)`, answer: ((top + bot) * h) / 2, answerType: 'number', hint: '(윗변 + 아랫변) × 높이 ÷ 2' };
    },
  },

  // ---------------- 5학년 2학기 ----------------
  g5s2_u1: {
    easy(rng) {
      const n = randInt(112, 889, rng);
      const ans = Math.floor(n / 10) * 10;
      return { text: `${n}${josa(n, '을를')} 버림하여 십의 자리까지 나타내면?`, answer: ans, answerType: 'number', hint: '5-2 버림' };
    },
    mid(rng) {
      const base = randInt(11, 88, rng) * 10;
      const ones = randInt(1, 9, rng);
      const n = base + ones;
      return { text: `${n}${josa(n, '을를')} 올림하여 십의 자리까지 나타내면?`, answer: base + 10, answerType: 'number', hint: '5-2 올림' };
    },
    hard(rng) {
      const n = randInt(1215, 8885, rng);
      const ans = Math.round(n / 100) * 100;
      return { text: `${n}${josa(n, '을를')} 반올림하여 백의 자리까지 나타내면?`, answer: ans, answerType: 'number', hint: '5-2 반올림' };
    },
  },
  g5s2_u2: {
    easy(rng) {
      const [n, d] = pickProperReduced([3, 4, 5, 6, 7, 8, 9], rng);
      const k = randInt(2, 8, rng);
      return { text: `${F(n, d)} × ${k} = ?`, answer: (n * k) / d, answerType: 'fraction', hint: '5-2 분수 × 자연수 (자연수 정답은 왼쪽 칸에만!)' };
    },
    mid(rng) {
      const [n1, d1] = pickProperReduced([3, 4, 5, 6, 7, 8, 9], rng);
      const [n2, d2] = pickProperReduced([2, 3, 4, 5, 6, 7, 8], rng);
      return { text: `${F(n1, d1)} × ${F(n2, d2)} = ?`, answer: (n1 * n2) / (d1 * d2), answerType: 'fraction', hint: '5-2 분수 × 분수' };
    },
    hard(rng) {
      const w = randInt(1, 3, rng);
      const [n1, d1] = pickProperReduced([3, 4, 5, 6, 8], rng);
      const [n2, d2] = pickProperReduced([2, 3, 4, 5, 6], rng);
      return { text: `${MF(w, n1, d1)} × ${F(n2, d2)} = ?`, answer: ((w * d1 + n1) * n2) / (d1 * d2), answerType: 'fraction', hint: '5-2 대분수 × 분수' };
    },
  },
  g5s2_u4: {
    easy(rng) {
      const a = randInt(12, 68, rng) / 10;
      const k = randInt(2, 9, rng);
      return { text: `${a.toFixed(1)} × ${k} = ?`, answer: round(a * k), answerType: 'number', hint: '5-2 소수 × 자연수' };
    },
    mid(rng) {
      const a = randInt(12, 55, rng) / 10;
      const b = randInt(11, 38, rng) / 10;
      return { text: `${a.toFixed(1)} × ${b.toFixed(1)} = ?`, answer: round(a * b), answerType: 'number', hint: '5-2 소수 × 소수' };
    },
    hard(rng) {
      const perKg = randInt(12, 35, rng) * 100;
      const kg = pick([1.2, 1.5, 2.4, 2.5, 3.2, 3.5], rng);
      return { text: `1kg에 ${perKg.toLocaleString()}원인 사과를 ${kg}kg 사면 얼마인가요? (원)`, answer: round(perKg * kg), answerType: 'number', hint: '5-2 소수의 곱셈 활용' };
    },
  },
  g5s2_u6: {
    easy(rng) {
      const avg = randInt(68, 96, rng);
      const d1 = randInt(1, 9, rng);
      const d2 = randInt(1, 9, rng);
      return { text: `세 수 ${avg - d1}, ${avg + d2}, ${avg + d1 - d2}의 평균은?`, answer: avg, answerType: 'number', hint: '5-2 평균 = 합 ÷ 개수' };
    },
    mid(rng) {
      const target = randInt(78, 88, rng); // 받아야 할 점수가 100점을 넘지 않게
      const a = target - randInt(2, 8, rng);
      const b = target + randInt(1, 6, rng);
      const c = target - randInt(1, 5, rng);
      return {
        text: `4번의 시험 평균이 ${target}점이 되려면, ${a}점, ${b}점, ${c}점 다음 몇 점을 받아야 하나요?`,
        answer: target * 4 - (a + b + c),
        answerType: 'number',
        hint: '목표 총점 = 평균 × 4',
      };
    },
    hard(rng) {
      const drop = randInt(2, 5, rng);
      const avgAll = randInt(68, 100 - drop * 4, rng); // 빠진 학생의 점수(avgAll + drop × 4)가 100점을 넘지 않게
      const avgRest = avgAll - drop;
      return {
        text: `5명의 수학 평균이 ${avgAll}점이었습니다. 1명이 빠지니 나머지 4명의 평균이 ${avgRest}점이 되었다면, 빠진 학생의 점수는?`,
        answer: avgAll * 5 - avgRest * 4,
        answerType: 'number',
        hint: '5명 총점 - 4명 총점',
      };
    },
  },

  // ---------------- 6학년 1학기 ----------------
  g6s1_u1: {
    easy(rng) {
      const d = pick([3, 4, 5, 6, 7, 8, 9], rng);
      let n = randInt(1, d * 2 - 1, rng);
      if (n % d === 0) n += 1;
      return { text: `${n} ÷ ${d}의 몫을 분수로 나타내면?`, answer: n / d, answerType: 'fraction', hint: '6-1 자연수 ÷ 자연수' };
    },
    mid(rng) {
      const [n, d] = pickProperReduced([3, 4, 5, 6, 7, 8], rng);
      const k = randInt(2, 6, rng);
      return { text: `${F(n, d)} ÷ ${k} = ?`, answer: n / (d * k), answerType: 'fraction', hint: '6-1 진분수 ÷ 자연수' };
    },
    hard(rng) {
      const w = randInt(1, 3, rng);
      const [n, d] = pickProperReduced([2, 3, 4, 5, 6], rng);
      const k = randInt(2, 5, rng);
      return { text: `${MF(w, n, d)} ÷ ${k} = ?`, answer: (w * d + n) / (d * k), answerType: 'fraction', hint: '6-1 대분수 ÷ 자연수' };
    },
  },
  g6s1_u2: {
    easy(rng) {
      const n = pick([3, 4, 5, 6, 7, 8], rng);
      const names = { 3: '삼', 4: '사', 5: '오', 6: '육', 7: '칠', 8: '팔' };
      return { text: `${names[n]}각기둥의 면은 모두 몇 개인가요?`, answer: n + 2, answerType: 'number', hint: '각기둥의 면 = 밑면의 변의 수 + 2' };
    },
    mid(rng) {
      const n = pick([3, 4, 5, 6, 7, 8], rng);
      const names = { 3: '삼', 4: '사', 5: '오', 6: '육', 7: '칠', 8: '팔' };
      const isVert = rng() < 0.5;
      return {
        text: `${names[n]}각기둥의 ${isVert ? '꼭짓점은' : '모서리는'} 모두 몇 개인가요?`,
        answer: isVert ? n * 2 : n * 3,
        answerType: 'number',
        hint: '6-1 각기둥의 구성 요소',
      };
    },
    hard(rng) {
      const n = pick([3, 4, 5, 6, 7, 8], rng);
      const names = { 3: '삼', 4: '사', 5: '오', 6: '육', 7: '칠', 8: '팔' };
      const ask = pick(['vertices', 'edges', 'faces'], rng);
      const ans = ask === 'edges' ? n * 2 : n + 1;
      const ko = ask === 'vertices' ? '꼭짓점은' : ask === 'edges' ? '모서리는' : '면은';
      return { text: `${names[n]}각뿔의 ${ko} 모두 몇 개인가요?`, answer: ans, answerType: 'number', hint: '6-1 각뿔의 구성 요소' };
    },
  },
  g6s1_u3: {
    easy(rng) {
      const b = pick([2, 3, 4, 5, 6], rng);
      const q = randInt(11, 38, rng) / 10;
      return { text: `${round(b * q, 2)} ÷ ${b} = ?`, answer: round(q), answerType: 'number', hint: '6-1 소수 ÷ 자연수' };
    },
    mid(rng) {
      const b = pick([4, 5, 6, 8, 9], rng);
      const q = randInt(12, 48, rng) / 10;
      return { text: `${round(b * q, 2)} ÷ ${b} = ?`, answer: round(q), answerType: 'number', hint: '6-1 소수 ÷ 자연수' };
    },
    hard(rng) {
      const b = pick([4, 5, 8], rng);
      const q = randInt(105, 345, rng) / 100;
      return { text: `${round(b * q, 3)} ÷ ${b} = ?`, answer: round(q), answerType: 'number', hint: '6-1 소수 두 자리 몫 나눗셈' };
    },
  },
  g6s1_u4: {
    easy(rng) {
      const total = pick([20, 25, 50, 100], rng);
      const part = randInt(1, total - 1, rng);
      return { text: `${total}명 중 ${part}명은 전체의 몇 %인가요? (숫자만)`, answer: round((part / total) * 100), answerType: 'number', hint: '6-1 백분율' };
    },
    mid(rng) {
      const price = randInt(4, 20, rng) * 1000;
      const rate = pick([10, 15, 20, 25, 30, 40], rng);
      return { text: `정가 ${price.toLocaleString()}원인 물건을 ${rate}% 할인하면 얼마인가요? (원)`, answer: (price * (100 - rate)) / 100, answerType: 'number', hint: '6-1 할인율 계산' };
    },
    hard(rng) {
      const v = randInt(4, 14, rng) * 5;
      const t = pick([1.5, 2, 2.5, 3, 3.5, 4], rng);
      return { text: `시속 ${v}km로 ${t}시간 동안 이동한 거리는 몇 km인가요?`, answer: round(v * t), answerType: 'number', hint: '거리 = 속력 × 시간' };
    },
  },
  g6s1_u6: {
    easy(rng) {
      const s = randInt(3, 9, rng);
      return { text: `한 모서리가 ${s}cm인 정육면체의 부피는? (cm³)`, answer: s ** 3, answerType: 'number', hint: '한 모서리 × 한 모서리 × 한 모서리' };
    },
    mid(rng) {
      const a = randInt(4, 11, rng);
      const b = randInt(3, 9, rng);
      const c = randInt(3, 8, rng);
      return { text: `가로 ${a}cm, 세로 ${b}cm, 높이 ${c}cm인 직육면체의 부피는? (cm³)`, answer: a * b * c, answerType: 'number', hint: '가로 × 세로 × 높이' };
    },
    hard(rng) {
      const a = randInt(3, 9, rng);
      const b = randInt(3, 8, rng);
      const c = randInt(2, 7, rng);
      return { text: `가로 ${a}cm, 세로 ${b}cm, 높이 ${c}cm인 직육면체의 겉넓이는? (cm²)`, answer: 2 * (a * b + b * c + c * a), answerType: 'number', hint: '2 × (가로×세로 + 세로×높이 + 높이×가로)' };
    },
  },

  // ---------------- 6학년 2학기 ----------------
  g6s2_u1: {
    easy(rng) {
      const d = pick([5, 6, 7, 8, 9, 10], rng);
      const n2 = randInt(1, Math.floor(d / 2), rng);
      const n1 = randInt(n2 + 1, d - 1, rng);
      return { text: `${F(n1, d)} ÷ ${F(n2, d)} = ?`, answer: n1 / n2, answerType: 'fraction', hint: '6-2 분모가 같은 분수의 나눗셈' };
    },
    mid(rng) {
      const [n1, d1] = pickProperReduced([2, 3, 4, 5, 6, 8], rng);
      const [n2, d2] = pickProperReduced([2, 3, 4, 5, 6], rng);
      return { text: `${F(n1, d1)} ÷ ${F(n2, d2)} = ?`, answer: (n1 * d2) / (d1 * n2), answerType: 'fraction', hint: '6-2 분수 ÷ 분수 (역수 곱셈)' };
    },
    hard(rng) {
      const w = randInt(1, 3, rng);
      const [n1, d1] = pickProperReduced([2, 3, 4, 5, 6], rng);
      const [n2, d2] = pickProperReduced([2, 3, 4, 5], rng);
      return { text: `${MF(w, n1, d1)} ÷ ${F(n2, d2)} = ?`, answer: ((w * d1 + n1) * d2) / (d1 * n2), answerType: 'fraction', hint: '6-2 대분수 ÷ 분수' };
    },
  },
  g6s2_u2: {
    easy(rng) {
      const b = pick([0.2, 0.4, 0.5, 0.8], rng);
      const q = randInt(3, 18, rng);
      return { text: `${round(b * q, 2)} ÷ ${b} = ?`, answer: q, answerType: 'number', hint: '6-2 소수 ÷ 소수' };
    },
    mid(rng) {
      const b = pick([0.4, 0.5, 0.6, 0.8, 1.2, 1.5, 2.5], rng);
      const q = randInt(4, 24, rng) / 2;
      return { text: `${round(b * q, 3)} ÷ ${b} = ?`, answer: round(q), answerType: 'number', hint: '6-2 소수의 나눗셈' };
    },
    hard(rng) {
      const unit = pick([0.4, 0.5, 0.6, 0.8, 1.2, 1.5], rng);
      const cnt = randInt(5, 18, rng);
      return { text: `주스 ${round(unit * cnt, 2)}L를 한 컵에 ${unit}L씩 똑같이 나누어 담으면 몇 컵이 되나요?`, answer: cnt, answerType: 'number', hint: '6-2 소수의 나눗셈 문장제' };
    },
  },
  g6s2_u4: {
    easy(rng) {
      const [a, b] = pick(COPRIME_PAIRS, rng);
      const k = randInt(3, 9, rng);
      return { text: `비례식 ${a} : ${b} = ${a * k} : □ 에서 □는?`, answer: b * k, answerType: 'number', hint: '외항의 곱 = 내항의 곱' };
    },
    mid(rng) {
      const [a, b] = pick([[2, 3], [2, 5], [3, 4], [3, 5], [3, 7], [4, 5]], rng);
      const unit = randInt(4, 14, rng);
      const total = (a + b) * unit;
      const askFirst = rng() < 0.5;
      return {
        text: `민수와 서연이가 구슬 ${total}개를 ${a} : ${b}${josa(b, '으로')} 비례배분할 때, ${askFirst ? '민수' : '서연이'}가 받는 구슬은 몇 개인가요?`,
        answer: (askFirst ? a : b) * unit,
        answerType: 'number',
        hint: '6-2 비례배분',
      };
    },
    hard(rng) {
      const scale = pick([10000, 20000, 25000, 50000], rng);
      const cm = randInt(3, 14, rng);
      return { text: `축척이 1 : ${scale.toLocaleString()}인 지도에서 ${cm}cm는 실제 몇 m인가요?`, answer: (cm * scale) / 100, answerType: 'number', hint: '실제 거리(cm) ÷ 100 = m' };
    },
  },
  g6s2_u5: {
    easy(rng) {
      const d = randInt(4, 16, rng);
      return { text: `지름이 ${d}cm인 원의 원주(둘레)는? (원주율 3.14, cm)`, answer: round(d * 3.14), answerType: 'number', hint: '지름 × 3.14' };
    },
    mid(rng) {
      const r = randInt(3, 10, rng);
      return { text: `반지름이 ${r}cm인 원의 넓이는? (원주율 3.14, cm²)`, answer: round(r * r * 3.14), answerType: 'number', hint: '반지름 × 반지름 × 3.14' };
    },
    hard(rng) {
      const r = randInt(4, 12, rng);
      return { text: `지름이 ${r * 2}cm인 원의 넓이는? (원주율 3.14, cm²)`, answer: round(r * r * 3.14), answerType: 'number', hint: '반지름을 먼저 구한 뒤 반지름 × 반지름 × 3.14' };
    },
  },
  g6s2_u6: {
    easy(rng) {
      const r = randInt(3, 12, rng);
      return { text: `밑면의 반지름이 ${r}cm인 원기둥 전개도에서 옆면(직사각형)의 가로는 몇 cm인가요? (원주율 3.14)`, answer: round(r * 2 * 3.14), answerType: 'number', hint: '옆면의 가로 = 밑면의 원주(지름 × 3.14)' };
    },
    mid(rng) {
      const r = randInt(4, 15, rng);
      return { text: `반지름이 ${r}cm인 구의 지름은 몇 cm인가요?`, answer: r * 2, answerType: 'number', hint: '구의 지름 = 반지름 × 2' };
    },
    hard(rng) {
      const r = randInt(3, 8, rng);
      const h = randInt(5, 12, rng);
      return { text: `밑면의 반지름이 ${r}cm, 높이가 ${h}cm인 원기둥에서 옆면의 넓이는 몇 cm²인가요? (원주율 3.14)`, answer: round(r * 2 * 3.14 * h), answerType: 'number', hint: '옆면 넓이 = 밑면의 원주 × 높이' };
    },
  },
};

// Build tier pools: 5 distinct templates per unit per tier (40 units x 3 tiers x 5 = 600 total)
const tierPool = (tier) =>
  ALL_TOPIC_IDS.flatMap((id) =>
    [UNIT_GENS[id]?.[tier], UNIT_GENS_EXTRA[id]?.[tier], ...UNIT_GENS_MORE[id][tier]].filter(Boolean).map((gen, i) => ({
      id: `${tier[0]}_${id}_${i + 1}`,
      topic: id,
      gen,
    }))
  );
export const POOLS = { easy: tierPool('easy'), mid: tierPool('mid'), hard: tierPool('hard') };

export function normalizeTopics(topics, lang = 'ko') {
  const isEn = lang === 'en';
  const allIds = isEn ? ALL_TOPIC_IDS_EN : ALL_TOPIC_IDS;
  const defaults = isEn ? DEFAULT_TOPIC_IDS_EN : DEFAULT_TOPIC_IDS;
  if (!Array.isArray(topics) || topics.length === 0) return [...defaults];
  const valid = topics.filter((t) => allIds.includes(t));
  return valid.length > 0 ? [...new Set(valid)] : [...defaults];
}

export function generateProblem(tier = 'easy', lastTemplateId = null, rng = Math.random, allowedTopics = null, lang = 'ko') {
  const isEn = lang === 'en';
  const pools = isEn ? POOLS_EN : POOLS;
  const fullPool = pools[tier] || pools.easy;
  const activeTopics = normalizeTopics(allowedTopics, lang);
  const topicPool = fullPool.filter((t) => activeTopics.includes(t.topic));
  const pool = topicPool.length > 0 ? topicPool : fullPool;

  const candidates = pool.filter((t) => t.id !== lastTemplateId);
  const chosen = pick(candidates.length ? candidates : pool, rng);
  const generated = chosen.gen(rng);

  return {
    id: `${chosen.id}_${Math.floor(rng() * 1e9)}`,
    templateId: chosen.id,
    topic: chosen.topic,
    tier,
    text: generated.text,
    hint: generated.hint,
    answer: generated.answer,
    answerType: generated.answerType || 'number',
  };
}

// Parse user input: integer, decimal, fraction ("3/4"), mixed number ("1 2/3"), optional trailing "%"
export function parseAnswer(raw) {
  if (raw === null || raw === undefined) return NaN;
  let s = String(raw).trim().replace(/,/g, '');
  if (!s) return NaN;
  if (s.endsWith('%')) s = s.slice(0, -1).trim();

  // Mixed number: e.g. "1 2/3" or "-1 2/3"
  const mixed = s.match(/^([+-]?\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const whole = parseInt(mixed[1], 10);
    const num = parseInt(mixed[2], 10);
    const den = parseInt(mixed[3], 10);
    if (den === 0) return NaN;
    const sign = whole < 0 || mixed[1].startsWith('-') ? -1 : 1;
    return sign * (Math.abs(whole) + num / den);
  }

  // Simple fraction: e.g. "3/4" or "-5/8"
  const frac = s.match(/^([+-]?\d+(?:\.\d+)?)\s*\/\s*([+-]?\d+(?:\.\d+)?)$/);
  if (frac) {
    const num = parseFloat(frac[1]);
    const den = parseFloat(frac[2]);
    if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return NaN;
    return num / den;
  }

  // Plain number
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  const val = Number(s);
  return Number.isFinite(val) ? val : NaN;
}

export function checkAnswer(userRaw, expected, tol = 1e-6) {
  const parsed = parseAnswer(userRaw);
  if (!Number.isFinite(parsed)) return false;
  return Math.abs(parsed - expected) <= tol;
}
