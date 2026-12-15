// Korean Elementary Math Curriculum Problem Bank (4th~6th Grade Core, 63+ parametric templates)
// Supports topic filtering, clean fraction markup ([[n/d]], [[w;n/d]]), and mixed-number/fraction answers.

export const MATH_TOPICS = [
  { id: 'natural', label: '자연수 사칙·혼합' },
  { id: 'factors', label: '약수와 배수' },
  { id: 'fraction', label: '분수의 연산' },
  { id: 'decimal', label: '소수의 연산' },
  { id: 'ratio', label: '비·비율·비례식·백분율' },
  { id: 'geometry', label: '도형과 측정' },
  { id: 'stats', label: '평균과 자료' },
];

export const ALL_TOPIC_IDS = MATH_TOPICS.map((t) => t.id);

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

// Fraction markup helpers rendered as stacked vertical fractions in student UI
function F(n, d) {
  return `[[${n}/${d}]]`;
}

function MF(w, n, d) {
  return `[[${w};${n}/${d}]]`;
}

// Pick coprime pair (m1, m2) with m1 >= 2, m2 >= 2, m1 !== m2
const COPRIME_PAIRS_SMALL = [
  [2, 3], [2, 5], [2, 7], [3, 4], [3, 5], [3, 7], [4, 5], [4, 7], [5, 6], [5, 7],
];

const COPRIME_PAIRS_MID = [
  [2, 3], [2, 5], [3, 4], [3, 5], [3, 7], [4, 5], [4, 9], [5, 6], [5, 8], [5, 9], [7, 8],
];

// Helper: pick reduced proper fraction (1 <= n < d, gcd(n,d) === 1)
function pickProperReduced(dens, rng) {
  for (let i = 0; i < 30; i++) {
    const d = pick(dens, rng);
    const n = randInt(1, d - 1, rng);
    if (gcd(n, d) === 1) return [n, d];
  }
  return [1, 2];
}

// ============================================================================
// EASY TEMPLATES (21 templates — 3 per topic)
// ============================================================================
const EASY_TEMPLATES = [
  // ---- natural (3) ----
  {
    id: 'e_nat_add',
    topic: 'natural',
    gen(rng) {
      const a = randInt(125, 680, rng);
      const b = randInt(115, 590, rng);
      return { text: `${a} + ${b} = ?`, answer: a + b, answerType: 'number', hint: '자연수의 덧셈' };
    },
  },
  {
    id: 'e_nat_sub',
    topic: 'natural',
    gen(rng) {
      const b = randInt(124, 480, rng);
      const diff = randInt(115, 495, rng);
      const a = b + diff;
      return { text: `${a} - ${b} = ?`, answer: diff, answerType: 'number', hint: '자연수의 뺄셈' };
    },
  },
  {
    id: 'e_nat_mul_div',
    topic: 'natural',
    gen(rng) {
      if (rng() < 0.5) {
        const a = randInt(23, 94, rng);
        const b = randInt(3, 9, rng);
        return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '두 자리 수 × 한 자리 수' };
      }
      const b = randInt(4, 15, rng);
      const q = randInt(12, 38, rng);
      return { text: `${b * q} ÷ ${b} = ?`, answer: q, answerType: 'number', hint: '자연수의 나눗셈' };
    },
  },

  // ---- factors (3) ----
  {
    id: 'e_fac_gcd_basic',
    topic: 'factors',
    gen(rng) {
      const g = pick([3, 4, 5, 6, 7, 8, 9, 10, 12], rng);
      const [m1, m2] = pick(COPRIME_PAIRS_SMALL.slice(0, 6), rng);
      const a = g * m1;
      const b = g * m2;
      return { text: `${a}과 ${b}의 최대공약수는?`, answer: g, answerType: 'number', hint: '최대공약수' };
    },
  },
  {
    id: 'e_fac_lcm_basic',
    topic: 'factors',
    gen(rng) {
      const g = pick([2, 3, 4, 5, 6], rng);
      const [m1, m2] = pick([[2, 3], [2, 5], [3, 4], [3, 5]], rng);
      const a = g * m1;
      const b = g * m2;
      return { text: `${a}과 ${b}의 최소공배수는?`, answer: lcm(a, b), answerType: 'number', hint: '최소공배수' };
    },
  },
  {
    id: 'e_fac_count',
    topic: 'factors',
    gen(rng) {
      const n = pick([12, 16, 18, 20, 24, 28, 30, 32, 36, 40, 42, 45, 48], rng);
      let cnt = 0;
      for (let i = 1; i <= n; i++) if (n % i === 0) cnt++;
      return { text: `${n}의 약수는 모두 몇 개인가요?`, answer: cnt, answerType: 'number', hint: '약수의 개수 구하기' };
    },
  },

  // ---- fraction (3) ----
  {
    id: 'e_frac_same_add',
    topic: 'fraction',
    gen(rng) {
      const d = pick([4, 5, 6, 7, 8, 9, 10, 12], rng);
      const a = randInt(1, d - 1, rng);
      const b = randInt(1, d - 1, rng);
      return {
        text: `${F(a, d)} + ${F(b, d)} = ?`,
        answer: (a + b) / d,
        answerType: 'fraction',
        hint: '분모가 같은 분수의 덧셈',
      };
    },
  },
  {
    id: 'e_frac_same_sub',
    topic: 'fraction',
    gen(rng) {
      const d = pick([4, 5, 6, 7, 8, 9, 10, 12], rng);
      const b = randInt(1, d - 2, rng);
      const a = randInt(b + 1, d + b - 1, rng);
      const left = a > d ? MF(Math.floor(a / d), a % d, d) : F(a, d);
      if (a % d === 0) {
        return {
          text: `${a / d} - ${F(b, d)} = ?`,
          answer: (a - b) / d,
          answerType: 'fraction',
          hint: '자연수 - 분수',
        };
      }
      return {
        text: `${left} - ${F(b, d)} = ?`,
        answer: (a - b) / d,
        answerType: 'fraction',
        hint: '분모가 같은 분수의 뺄셈',
      };
    },
  },
  {
    id: 'e_frac_mul_nat',
    topic: 'fraction',
    gen(rng) {
      const [n, d] = pickProperReduced([3, 4, 5, 6, 7, 8, 9], rng);
      const k = randInt(2, 8, rng);
      return {
        text: `${F(n, d)} × ${k} = ?`,
        answer: (n * k) / d,
        answerType: 'fraction',
        hint: '진분수 × 자연수 (자연수 정답은 왼쪽 칸에만!)',
      };
    },
  },

  // ---- decimal (3) ----
  {
    id: 'e_dec_add',
    topic: 'decimal',
    gen(rng) {
      const a = randInt(12, 95, rng) / 10;
      const b = randInt(11, 89, rng) / 10;
      return { text: `${a.toFixed(1)} + ${b.toFixed(1)} = ?`, answer: round(a + b), answerType: 'number', hint: '소수의 덧셈' };
    },
  },
  {
    id: 'e_dec_sub',
    topic: 'decimal',
    gen(rng) {
      const b = randInt(12, 58, rng) / 10;
      const diff = randInt(11, 65, rng) / 10;
      const a = round(b + diff, 1);
      return { text: `${a.toFixed(1)} - ${b.toFixed(1)} = ?`, answer: round(diff), answerType: 'number', hint: '소수의 뺄셈' };
    },
  },
  {
    id: 'e_dec_mul_nat',
    topic: 'decimal',
    gen(rng) {
      const a = randInt(12, 68, rng) / 10;
      const k = randInt(2, 9, rng);
      return { text: `${a.toFixed(1)} × ${k} = ?`, answer: round(a * k), answerType: 'number', hint: '소수 × 자연수' };
    },
  },

  // ---- ratio (3) ----
  {
    id: 'e_ratio_to_dec',
    topic: 'ratio',
    gen(rng) {
      const b = pick([2, 4, 5, 10, 20], rng);
      let a = randInt(1, b * 2 - 1, rng);
      if (a === b) a = Math.max(1, a - 1);
      return {
        text: `${a} : ${b}의 비율을 소수로 나타내면?`,
        answer: round(a / b),
        answerType: 'number',
        hint: '비율 = 비교하는 양 ÷ 기준량',
      };
    },
  },
  {
    id: 'e_ratio_percent',
    topic: 'ratio',
    gen(rng) {
      const total = pick([20, 25, 50, 100], rng);
      const part = randInt(1, total - 1, rng);
      return {
        text: `${total}명 중 ${part}명은 전체의 몇 %인가요? (숫자만)`,
        answer: round((part / total) * 100),
        answerType: 'number',
        hint: '백분율 = 비율 × 100',
      };
    },
  },
  {
    id: 'e_ratio_of_total',
    topic: 'ratio',
    gen(rng) {
      const total = pick([40, 50, 60, 80, 100, 120, 200], rng);
      const pct = pick([10, 20, 25, 30, 40, 50, 60, 75], rng);
      const ans = (total * pct) / 100;
      if (!Number.isInteger(ans)) {
        return { text: `200의 ${pct}%는 얼마인가요?`, answer: (200 * pct) / 100, answerType: 'number', hint: '전체의 백분율 구하기' };
      }
      return { text: `${total}의 ${pct}%는 얼마인가요?`, answer: ans, answerType: 'number', hint: '전체의 백분율 구하기' };
    },
  },

  // ---- geometry (3) ----
  {
    id: 'e_geo_rect_area',
    topic: 'geometry',
    gen(rng) {
      const w = randInt(6, 22, rng);
      const h = randInt(4, 18, rng);
      return { text: `가로 ${w}cm, 세로 ${h}cm인 직사각형의 넓이는? (cm²)`, answer: w * h, answerType: 'number', hint: '가로 × 세로' };
    },
  },
  {
    id: 'e_geo_tri_area',
    topic: 'geometry',
    gen(rng) {
      const b = randInt(3, 14, rng) * 2;
      const h = randInt(5, 17, rng);
      return { text: `밑변 ${b}cm, 높이 ${h}cm인 삼각형의 넓이는? (cm²)`, answer: (b * h) / 2, answerType: 'number', hint: '밑변 × 높이 ÷ 2' };
    },
  },
  {
    id: 'e_geo_parallelogram',
    topic: 'geometry',
    gen(rng) {
      const b = randInt(6, 19, rng);
      const h = randInt(4, 15, rng);
      return { text: `밑변 ${b}cm, 높이 ${h}cm인 평행사변형의 넓이는? (cm²)`, answer: b * h, answerType: 'number', hint: '밑변 × 높이' };
    },
  },

  // ---- stats (3) ----
  {
    id: 'e_stat_avg3',
    topic: 'stats',
    gen(rng) {
      const avg = randInt(68, 96, rng);
      const d1 = randInt(1, 9, rng);
      const d2 = randInt(1, 9, rng);
      const a = avg - d1;
      const b = avg + d2;
      const c = avg + d1 - d2;
      return { text: `세 수 ${a}, ${b}, ${c}의 평균은?`, answer: avg, answerType: 'number', hint: '평균 = 합 ÷ 개수' };
    },
  },
  {
    id: 'e_stat_avg4',
    topic: 'stats',
    gen(rng) {
      const avg = randInt(20, 80, rng);
      const d1 = randInt(2, 10, rng);
      const d2 = randInt(1, 8, rng);
      const a = avg - d1;
      const b = avg + d1;
      const c = avg - d2;
      const d = avg + d2;
      return { text: `네 수 ${a}, ${b}, ${c}, ${d}의 평균은?`, answer: avg, answerType: 'number', hint: '네 수의 합 ÷ 4' };
    },
  },
  {
    id: 'e_stat_sum_from_avg',
    topic: 'stats',
    gen(rng) {
      const n = randInt(4, 8, rng);
      const avg = randInt(72, 95, rng);
      return {
        text: `${n}명의 수학 점수 평균이 ${avg}점일 때, ${n}명의 점수 합계는 몇 점인가요?`,
        answer: n * avg,
        answerType: 'number',
        hint: '합계 = 평균 × 개수',
      };
    },
  },
];

// ============================================================================
// MID TEMPLATES (21 templates — 3 per topic)
// ============================================================================
const MID_TEMPLATES = [
  // ---- natural (3) ----
  {
    id: 'm_nat_mixed_1',
    topic: 'natural',
    gen(rng) {
      const a = randInt(25, 95, rng);
      const b = randInt(4, 12, rng);
      const c = randInt(3, 9, rng);
      const d = randInt(10, 40, rng);
      return {
        text: `${a} + ${b} × ${c} - ${d} = ?`,
        answer: a + b * c - d,
        answerType: 'number',
        hint: '곱셈 먼저 계산하기',
      };
    },
  },
  {
    id: 'm_nat_mixed_paren',
    topic: 'natural',
    gen(rng) {
      const b = randInt(3, 9, rng);
      const q = randInt(5, 16, rng);
      const x = randInt(12, 40, rng);
      const y = b * q - x;
      if (y <= 0) {
        const p = randInt(10, 28, rng);
        const r = randInt(6, 20, rng);
        const m = randInt(3, 8, rng);
        return { text: `(${p} + ${r}) × ${m} = ?`, answer: (p + r) * m, answerType: 'number', hint: '괄호 먼저 계산하기' };
      }
      const add = randInt(11, 45, rng);
      return {
        text: `(${x} + ${y}) ÷ ${b} + ${add} = ?`,
        answer: q + add,
        answerType: 'number',
        hint: '괄호 → 나눗셈 → 덧셈 순서',
      };
    },
  },
  {
    id: 'm_nat_eq_box',
    topic: 'natural',
    gen(rng) {
      const x = randInt(6, 28, rng);
      const a = randInt(3, 9, rng);
      const b = randInt(7, 35, rng);
      return {
        text: `□ × ${a} + ${b} = ${x * a + b}일 때, □는?`,
        answer: x,
        answerType: 'number',
        hint: '역산으로 □ 구하기',
      };
    },
  },

  // ---- factors (3) ----
  {
    id: 'm_fac_gcd_two',
    topic: 'factors',
    gen(rng) {
      const g = pick([6, 8, 9, 10, 12, 14, 15, 16, 18], rng);
      const [m1, m2] = pick(COPRIME_PAIRS_MID, rng);
      return {
        text: `${g * m1}과 ${g * m2}의 최대공약수는?`,
        answer: g,
        answerType: 'number',
        hint: '최대공약수 구하기',
      };
    },
  },
  {
    id: 'm_fac_lcm_two',
    topic: 'factors',
    gen(rng) {
      const g = pick([3, 4, 5, 6, 7, 8, 9], rng);
      const [m1, m2] = pick([[2, 3], [2, 5], [3, 4], [3, 5], [4, 5]], rng);
      const a = g * m1;
      const b = g * m2;
      return {
        text: `${a}과 ${b}의 최소공배수는?`,
        answer: lcm(a, b),
        answerType: 'number',
        hint: '최소공배수 구하기',
      };
    },
  },
  {
    id: 'm_fac_common_div_count',
    topic: 'factors',
    gen(rng) {
      const g = pick([6, 8, 10, 12, 15, 16, 18, 20, 24], rng);
      const [m1, m2] = pick([[2, 3], [3, 4], [2, 5], [3, 5]], rng);
      let cnt = 0;
      for (let i = 1; i <= g; i++) if (g % i === 0) cnt++;
      return {
        text: `${g * m1}과 ${g * m2}의 공약수는 모두 몇 개인가요?`,
        answer: cnt,
        answerType: 'number',
        hint: '공약수의 개수 = 최대공약수의 약수의 개수',
      };
    },
  },

  // ---- fraction (3) ----
  {
    id: 'm_frac_diff_add_sub',
    topic: 'fraction',
    gen(rng) {
      const pairs = [[2, 3], [2, 5], [3, 4], [3, 5], [4, 5], [4, 6], [3, 6], [4, 8], [5, 10], [6, 8]];
      const [d1, d2] = pick(pairs, rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      if (rng() < 0.6) {
        return {
          text: `${F(n1, d1)} + ${F(n2, d2)} = ?`,
          answer: n1 / d1 + n2 / d2,
          answerType: 'fraction',
          hint: '통분하여 분수의 덧셈',
        };
      }
      // Ensure positive subtraction
      if (n1 / d1 > n2 / d2) {
        return {
          text: `${F(n1, d1)} - ${F(n2, d2)} = ?`,
          answer: n1 / d1 - n2 / d2,
          answerType: 'fraction',
          hint: '통분하여 분수의 뺄셈',
        };
      }
      return {
        text: `${MF(1, n1, d1)} - ${F(n2, d2)} = ?`,
        answer: 1 + n1 / d1 - n2 / d2,
        answerType: 'fraction',
        hint: '대분수의 뺄셈',
      };
    },
  },
  {
    id: 'm_frac_mul_frac',
    topic: 'fraction',
    gen(rng) {
      const [n1, d1] = pickProperReduced([3, 4, 5, 6, 7, 8, 9], rng);
      const [n2, d2] = pickProperReduced([2, 3, 4, 5, 6, 7, 8], rng);
      return {
        text: `${F(n1, d1)} × ${F(n2, d2)} = ?`,
        answer: (n1 * n2) / (d1 * d2),
        answerType: 'fraction',
        hint: '분수의 곱셈 (약분 먼저 하면 쉬워요!)',
      };
    },
  },
  {
    id: 'm_frac_div_int_or_frac',
    topic: 'fraction',
    gen(rng) {
      if (rng() < 0.45) {
        const [n, d] = pickProperReduced([3, 4, 5, 6, 7, 8], rng);
        const k = randInt(2, 6, rng);
        return {
          text: `${F(n, d)} ÷ ${k} = ?`,
          answer: n / (d * k),
          answerType: 'fraction',
          hint: '분수 ÷ 자연수',
        };
      }
      const [n1, d1] = pickProperReduced([2, 3, 4, 5, 6, 8], rng);
      const [n2, d2] = pickProperReduced([2, 3, 4, 5, 6], rng);
      return {
        text: `${F(n1, d1)} ÷ ${F(n2, d2)} = ?`,
        answer: (n1 * d2) / (d1 * n2),
        answerType: 'fraction',
        hint: '분수의 나눗셈 (역수 곱셈)',
      };
    },
  },

  // ---- decimal (3) ----
  {
    id: 'm_dec_mul',
    topic: 'decimal',
    gen(rng) {
      const a = randInt(12, 58, rng) / 10;
      const b = randInt(11, 39, rng) / 10;
      return { text: `${a.toFixed(1)} × ${b.toFixed(1)} = ?`, answer: round(a * b), answerType: 'number', hint: '소수의 곱셈' };
    },
  },
  {
    id: 'm_dec_div_nat',
    topic: 'decimal',
    gen(rng) {
      const b = pick([2, 4, 5, 6, 8, 9], rng);
      const q = randInt(11, 48, rng) / 10;
      const a = round(b * q, 2);
      return { text: `${a} ÷ ${b} = ?`, answer: round(q), answerType: 'number', hint: '소수 ÷ 자연수' };
    },
  },
  {
    id: 'm_dec_div_dec',
    topic: 'decimal',
    gen(rng) {
      const b = pick([0.4, 0.5, 0.6, 0.8, 1.2, 1.5, 2.5], rng);
      const q = randInt(4, 24, rng) / 2;
      const a = round(b * q, 3);
      return { text: `${a} ÷ ${b} = ?`, answer: round(q), answerType: 'number', hint: '소수의 나눗셈' };
    },
  },

  // ---- ratio (3) ----
  {
    id: 'm_ratio_proportion',
    topic: 'ratio',
    gen(rng) {
      const [a, b] = pick(COPRIME_PAIRS_SMALL, rng);
      const k = randInt(3, 9, rng);
      if (rng() < 0.5) {
        return {
          text: `비례식 ${a} : ${b} = ${a * k} : □ 에서 □는?`,
          answer: b * k,
          answerType: 'number',
          hint: '외항의 곱 = 내항의 곱',
        };
      }
      return {
        text: `비례식 ${a} : ${b} = □ : ${b * k} 에서 □는?`,
        answer: a * k,
        answerType: 'number',
        hint: '외항의 곱 = 내항의 곱',
      };
    },
  },
  {
    id: 'm_ratio_discount',
    topic: 'ratio',
    gen(rng) {
      const price = randInt(4, 20, rng) * 1000;
      const rate = pick([10, 15, 20, 25, 30, 40], rng);
      return {
        text: `정가 ${price.toLocaleString()}원인 학용품을 ${rate}% 할인하면 얼마인가요? (원)`,
        answer: (price * (100 - rate)) / 100,
        answerType: 'number',
        hint: '할인된 가격 = 정가 × (100 - 할인율) ÷ 100',
      };
    },
  },
  {
    id: 'm_ratio_speed',
    topic: 'ratio',
    gen(rng) {
      const v = randInt(4, 14, rng) * 5;
      const t = pick([1.5, 2, 2.5, 3, 3.5, 4], rng);
      return {
        text: `시속 ${v}km로 ${t}시간 동안 이동한 거리는 몇 km인가요?`,
        answer: round(v * t),
        answerType: 'number',
        hint: '거리 = 속력 × 시간',
      };
    },
  },

  // ---- geometry (3) ----
  {
    id: 'm_geo_trapezoid',
    topic: 'geometry',
    gen(rng) {
      const top = randInt(4, 13, rng);
      const bot = randInt(top + 2, 22, rng);
      const h = randInt(2, 9, rng) * 2;
      return {
        text: `윗변 ${top}cm, 아랫변 ${bot}cm, 높이 ${h}cm인 사다리꼴의 넓이는? (cm²)`,
        answer: ((top + bot) * h) / 2,
        answerType: 'number',
        hint: '(윗변 + 아랫변) × 높이 ÷ 2',
      };
    },
  },
  {
    id: 'm_geo_rhombus',
    topic: 'geometry',
    gen(rng) {
      const d1 = randInt(4, 12, rng) * 2;
      const d2 = randInt(5, 19, rng);
      return {
        text: `두 대각선이 ${d1}cm, ${d2}cm인 마름모의 넓이는? (cm²)`,
        answer: (d1 * d2) / 2,
        answerType: 'number',
        hint: '한 대각선 × 다른 대각선 ÷ 2',
      };
    },
  },
  {
    id: 'm_geo_cuboid_vol',
    topic: 'geometry',
    gen(rng) {
      const a = randInt(4, 11, rng);
      const b = randInt(3, 9, rng);
      const c = randInt(3, 8, rng);
      return {
        text: `가로 ${a}cm, 세로 ${b}cm, 높이 ${c}cm인 직육면체의 부피는? (cm³)`,
        answer: a * b * c,
        answerType: 'number',
        hint: '가로 × 세로 × 높이',
      };
    },
  },

  // ---- stats (3) ----
  {
    id: 'm_stat_find_next',
    topic: 'stats',
    gen(rng) {
      const target = randInt(78, 92, rng);
      const a = target - randInt(2, 8, rng);
      const b = target + randInt(1, 6, rng);
      const c = target - randInt(1, 5, rng);
      const d = target * 4 - (a + b + c);
      return {
        text: `4번의 시험 평균이 ${target}점이 되려면, ${a}점, ${b}점, ${c}점 다음 몇 점을 받아야 하나요?`,
        answer: d,
        answerType: 'number',
        hint: '필요한 총점 = 목표 평균 × 4',
      };
    },
  },
  {
    id: 'm_stat_avg5',
    topic: 'stats',
    gen(rng) {
      const avg = randInt(60, 92, rng);
      const d1 = randInt(2, 10, rng);
      const d2 = randInt(1, 8, rng);
      const arr = [avg - d1, avg + d1, avg - d2, avg + d2, avg];
      return {
        text: `5일 동안 읽은 책 쪽수가 ${arr.join(', ')}쪽일 때, 하루 평균 몇 쪽을 읽었나요?`,
        answer: avg,
        answerType: 'number',
        hint: '전체 합 ÷ 5',
      };
    },
  },
  {
    id: 'm_stat_combined_avg',
    topic: 'stats',
    gen(rng) {
      const n1 = pick([2, 3, 4], rng);
      const n2 = n1; // equal groups -> clean integer average
      const a1 = randInt(70, 86, rng);
      const diff = randInt(2, 8, rng) * 2;
      const a2 = a1 + diff;
      return {
        text: `모둠 A(${n1}명) 평균이 ${a1}점, 모둠 B(${n2}명) 평균이 ${a2}점일 때, 전체 평균은 몇 점인가요?`,
        answer: (a1 + a2) / 2,
        answerType: 'number',
        hint: '전체 총점 ÷ 전체 인원',
      };
    },
  },
];

// ============================================================================
// HARD TEMPLATES (21 templates — 3 per topic)
// ============================================================================
const HARD_TEMPLATES = [
  // ---- natural (3) ----
  {
    id: 'h_nat_eq_two_step',
    topic: 'natural',
    gen(rng) {
      const x = randInt(4, 19, rng);
      const a = randInt(3, 9, rng);
      const b = randInt(2, 8, rng);
      const c = randInt(5, 25, rng);
      const rhs = a * (x + b) - c;
      return {
        text: `${a} × (□ + ${b}) - ${c} = ${rhs}일 때, □는?`,
        answer: x,
        answerType: 'number',
        hint: '계산 순서를 거꾸로 풀어 □ 구하기',
      };
    },
  },
  {
    id: 'h_nat_mixed_full',
    topic: 'natural',
    gen(rng) {
      const d = randInt(3, 8, rng);
      const q = randInt(4, 12, rng);
      const a = randInt(15, 45, rng);
      const m = randInt(3, 7, rng);
      const sub = randInt(5, 20, rng);
      const ans = a + q * m - sub;
      return {
        text: `${a} + ${d * q} ÷ ${d} × ${m} - ${sub} = ?`,
        answer: ans,
        answerType: 'number',
        hint: '나눗셈·곱셈을 앞에서부터 먼저 계산',
      };
    },
  },
  {
    id: 'h_nat_word_age_or_books',
    topic: 'natural',
    gen(rng) {
      const pack = randInt(6, 12, rng);
      const boxes = randInt(5, 11, rng);
      const extra = randInt(4, 18, rng);
      const people = pick([4, 5, 6, 8], rng);
      const total = pack * boxes + extra;
      const rem = total % people;
      const adjustedExtra = extra + (people - rem) % people;
      const finalTotal = pack * boxes + adjustedExtra;
      return {
        text: `연필이 ${pack}자루씩 ${boxes}상자와 낱개 ${adjustedExtra}자루 있습니다. ${people}명에게 똑같이 나누어 주면 한 사람당 몇 자루씩 받나요?`,
        answer: finalTotal / people,
        answerType: 'number',
        hint: '전체 개수 구한 뒤 인원수로 나누기',
      };
    },
  },

  // ---- factors (3) ----
  {
    id: 'h_fac_bus_lcm',
    topic: 'factors',
    gen(rng) {
      const g = pick([3, 4, 5, 6], rng);
      const [m1, m2] = pick([[2, 3], [2, 5], [3, 4], [3, 5]], rng);
      const a = g * m1;
      const b = g * m2;
      return {
        text: `버스 A는 ${a}분마다, 버스 B는 ${b}분마다 출발합니다. 오전 9시에 함께 출발했다면 몇 분 뒤에 다시 함께 출발하나요?`,
        answer: lcm(a, b),
        answerType: 'number',
        hint: '최소공배수 활용',
      };
    },
  },
  {
    id: 'h_fac_share_gcd',
    topic: 'factors',
    gen(rng) {
      const g = pick([6, 8, 9, 10, 12, 14, 15, 16, 18], rng);
      const [m1, m2] = pick([[2, 3], [2, 5], [3, 4], [3, 5], [4, 5]], rng);
      const a = g * m1;
      const b = g * m2;
      return {
        text: `사과 ${a}개와 귤 ${b}개를 남김없이 최대한 많은 학생에게 똑같이 나누어 주려 합니다. 최대 몇 명에게 나누어 줄 수 있나요?`,
        answer: g,
        answerType: 'number',
        hint: '최대공약수 활용',
      };
    },
  },
  {
    id: 'h_fac_tile_lcm',
    topic: 'factors',
    gen(rng) {
      const g = pick([2, 3, 4, 5], rng);
      const [m1, m2] = pick([[2, 3], [3, 4], [2, 5], [3, 5]], rng);
      const w = g * m1;
      const h = g * m2;
      return {
        text: `가로 ${w}cm, 세로 ${h}cm인 직사각형 타일을 빈틈없이 붙여 가장 작은 정사각형을 만들 때, 한 변의 길이는 몇 cm인가요?`,
        answer: lcm(w, h),
        answerType: 'number',
        hint: '가장 작은 정사각형의 한 변 = 최소공배수',
      };
    },
  },

  // ---- fraction (3) ----
  {
    id: 'h_frac_mixed_mul',
    topic: 'fraction',
    gen(rng) {
      const w = randInt(1, 3, rng);
      const [n1, d1] = pickProperReduced([3, 4, 5, 6, 8], rng);
      const [n2, d2] = pickProperReduced([2, 3, 4, 5, 6], rng);
      return {
        text: `${MF(w, n1, d1)} × ${F(n2, d2)} = ?`,
        answer: ((w * d1 + n1) * n2) / (d1 * d2),
        answerType: 'fraction',
        hint: '대분수를 가분수로 고친 뒤 곱셈',
      };
    },
  },
  {
    id: 'h_frac_mixed_div',
    topic: 'fraction',
    gen(rng) {
      const w = randInt(1, 3, rng);
      const [n1, d1] = pickProperReduced([2, 3, 4, 5, 6], rng);
      const [n2, d2] = pickProperReduced([2, 3, 4, 5], rng);
      return {
        text: `${MF(w, n1, d1)} ÷ ${F(n2, d2)} = ?`,
        answer: ((w * d1 + n1) * d2) / (d1 * n2),
        answerType: 'fraction',
        hint: '대분수를 가분수로 고친 뒤 나눗셈',
      };
    },
  },
  {
    id: 'h_frac_paren_ops',
    topic: 'fraction',
    gen(rng) {
      const [n1, d1] = pickProperReduced([2, 3, 4, 5], rng);
      const [n2, d2] = pickProperReduced([2, 3, 4, 6], rng);
      const k = randInt(2, 5, rng);
      return {
        text: `(${F(n1, d1)} + ${F(n2, d2)}) × ${k} = ?`,
        answer: (n1 / d1 + n2 / d2) * k,
        answerType: 'fraction',
        hint: '괄호 안 통분 후 곱셈 (자연수 결과는 왼쪽 칸에만!)',
      };
    },
  },

  // ---- decimal (3) ----
  {
    id: 'h_dec_mixed_ops',
    topic: 'decimal',
    gen(rng) {
      const a = randInt(12, 38, rng) / 10;
      const b = randInt(4, 19, rng) / 10;
      const c = randInt(2, 6, rng);
      return {
        text: `(${a.toFixed(1)} + ${b.toFixed(1)}) × ${c} = ?`,
        answer: round((a + b) * c),
        answerType: 'number',
        hint: '소수의 혼합 계산',
      };
    },
  },
  {
    id: 'h_dec_div_word',
    topic: 'decimal',
    gen(rng) {
      const unit = pick([0.4, 0.5, 0.6, 0.8, 1.2, 1.5], rng);
      const cnt = randInt(5, 16, rng);
      const total = round(unit * cnt, 2);
      return {
        text: `주스 ${total}L를 한 컵에 ${unit}L씩 똑같이 나누어 담으면 모두 몇 컵이 되나요?`,
        answer: cnt,
        answerType: 'number',
        hint: '소수의 나눗셈 활용',
      };
    },
  },
  {
    id: 'h_dec_price_word',
    topic: 'decimal',
    gen(rng) {
      const perKg = randInt(12, 35, rng) * 100;
      const kg = pick([1.2, 1.5, 2.4, 2.5, 3.2, 3.5], rng);
      return {
        text: `1kg에 ${perKg.toLocaleString()}원인 사과를 ${kg}kg 사면 얼마인가요? (원)`,
        answer: round(perKg * kg),
        answerType: 'number',
        hint: '소수의 곱셈 활용',
      };
    },
  },

  // ---- ratio (3) ----
  {
    id: 'h_ratio_prop_share',
    topic: 'ratio',
    gen(rng) {
      const [a, b] = pick([[2, 3], [2, 5], [3, 4], [3, 5], [3, 7], [4, 5]], rng);
      const unit = randInt(4, 14, rng);
      const total = (a + b) * unit;
      const askFirst = rng() < 0.5;
      return {
        text: `민수와 서연이가 구슬 ${total}개를 ${a} : ${b}로 나누어 가질 때, ${askFirst ? '민수' : '서연이'}가 받는 구슬은 몇 개인가요?`,
        answer: (askFirst ? a : b) * unit,
        answerType: 'number',
        hint: '비례배분: 전체 × 내 몫 / (비의 합)',
      };
    },
  },
  {
    id: 'h_ratio_speed_meet',
    topic: 'ratio',
    gen(rng) {
      const v1 = randInt(4, 10, rng) * 5;
      const v2 = randInt(4, 10, rng) * 5;
      const t = randInt(2, 6, rng);
      const dist = (v1 + v2) * t;
      return {
        text: `${dist}km 떨어진 두 지점에서 시속 ${v1}km와 시속 ${v2}km로 마주 보고 동시에 출발하면 몇 시간 뒤에 만나나요?`,
        answer: t,
        answerType: 'number',
        hint: '시간 = 거리 ÷ (두 속력의 합)',
      };
    },
  },
  {
    id: 'h_ratio_scale_map',
    topic: 'ratio',
    gen(rng) {
      const scale = pick([10000, 20000, 25000, 50000], rng);
      const cm = randInt(3, 14, rng);
      const meters = (cm * scale) / 100;
      return {
        text: `축척이 1 : ${scale.toLocaleString()}인 지도에서 ${cm}cm는 실제 몇 m인가요?`,
        answer: meters,
        answerType: 'number',
        hint: '실제 거리(cm) ÷ 100 = m',
      };
    },
  },

  // ---- geometry (3) ----
  {
    id: 'h_geo_circle_area',
    topic: 'geometry',
    gen(rng) {
      const r = randInt(3, 12, rng);
      return {
        text: `반지름이 ${r}cm인 원의 넓이는? (원주율 3.14, cm²)`,
        answer: round(r * r * 3.14),
        answerType: 'number',
        hint: '반지름 × 반지름 × 3.14',
      };
    },
  },
  {
    id: 'h_geo_circle_circum',
    topic: 'geometry',
    gen(rng) {
      const d = randInt(5, 19, rng);
      return {
        text: `지름이 ${d}cm인 원의 원주(둘레)는? (원주율 3.14, cm)`,
        answer: round(d * 3.14),
        answerType: 'number',
        hint: '지름 × 3.14',
      };
    },
  },
  {
    id: 'h_geo_cuboid_surface',
    topic: 'geometry',
    gen(rng) {
      if (rng() < 0.65) {
        const a = randInt(3, 9, rng);
        const b = randInt(3, 8, rng);
        const c = randInt(2, 7, rng);
        return {
          text: `가로 ${a}cm, 세로 ${b}cm, 높이 ${c}cm인 직육면체의 겉넓이는? (cm²)`,
          answer: 2 * (a * b + b * c + c * a),
          answerType: 'number',
          hint: '2 × (가로×세로 + 세로×높이 + 높이×가로)',
        };
      }
      const n = pick([3, 4, 5, 6, 7, 8], rng);
      const shapes = { 3: '삼', 4: '사', 5: '오', 6: '육', 7: '칠', 8: '팔' };
      const isPrism = rng() < 0.5;
      const ask = pick(['vertices', 'edges', 'faces'], rng);
      if (isPrism) {
        const ans = ask === 'vertices' ? n * 2 : ask === 'edges' ? n * 3 : n + 2;
        const ko = ask === 'vertices' ? '꼭짓점' : ask === 'edges' ? '모서리' : '면';
        return {
          text: `${shapes[n]}각기둥의 ${ko}은 모두 몇 개인가요?`,
          answer: ans,
          answerType: 'number',
          hint: '각기둥의 구성 요소',
        };
      }
      const ans = ask === 'vertices' ? n + 1 : ask === 'edges' ? n * 2 : n + 1;
      const ko = ask === 'vertices' ? '꼭짓점' : ask === 'edges' ? '모서리' : '면';
      return {
        text: `${shapes[n]}각뿔의 ${ko}은 모두 몇 개인가요?`,
        answer: ans,
        answerType: 'number',
        hint: '각뿔의 구성 요소',
      };
    },
  },

  // ---- stats (3) ----
  {
    id: 'h_stat_weighted_avg',
    topic: 'stats',
    gen(rng) {
      const n1 = pick([2, 3, 4], rng);
      const n2 = pick([2, 3, 4, 6], rng);
      const totalN = n1 + n2;
      const overall = randInt(74, 88, rng);
      const delta = randInt(1, 5, rng);
      // Choose a1, a2 such that (n1*a1 + n2*a2) / totalN === overall
      const a1 = overall - delta * n2;
      const a2 = overall + delta * n1;
      return {
        text: `1모둠 ${n1}명의 평균이 ${a1}점, 2모둠 ${n2}명의 평균이 ${a2}점일 때, 두 모둠 전체의 평균은 몇 점인가요?`,
        answer: overall,
        answerType: 'number',
        hint: '(1모둠 총점 + 2모둠 총점) ÷ 전체 인원',
      };
    },
  },
  {
    id: 'h_stat_remove_one',
    topic: 'stats',
    gen(rng) {
      const avgAll = randInt(76, 90, rng);
      const avgRest = avgAll - randInt(2, 6, rng);
      const removed = avgAll * 5 - avgRest * 4;
      return {
        text: `5명의 수학 평균이 ${avgAll}점이었습니다. 1명이 빠지니 나머지 4명의 평균이 ${avgRest}점이 되었다면, 빠진 학생의 점수는 몇 점인가요?`,
        answer: removed,
        answerType: 'number',
        hint: '5명의 총점 - 4명의 총점',
      };
    },
  },
  {
    id: 'h_stat_target_two_tests',
    topic: 'stats',
    gen(rng) {
      const target = randInt(82, 92, rng);
      const s1 = target - randInt(4, 10, rng);
      const s2 = target - randInt(2, 8, rng);
      const s3 = target + randInt(0, 4, rng);
      const needSum = target * 5 - (s1 + s2 + s3);
      if (needSum % 2 !== 0) {
        return {
          text: `3번의 시험 점수가 ${s1}점, ${s2}점, ${s3 + 1}점입니다. 남은 2번의 시험에서 같은 점수를 받아 5번 평균 ${target}점을 만들려면 각각 몇 점을 받아야 하나요?`,
          answer: (needSum - 1) / 2,
          answerType: 'number',
          hint: '목표 총점에서 이미 받은 점수를 뺀 뒤 2로 나누기',
        };
      }
      return {
        text: `3번의 시험 점수가 ${s1}점, ${s2}점, ${s3}점입니다. 남은 2번의 시험에서 같은 점수를 받아 5번 평균 ${target}점을 만들려면 각각 몇 점을 받아야 하나요?`,
        answer: needSum / 2,
        answerType: 'number',
        hint: '목표 총점에서 이미 받은 점수를 뺀 뒤 2로 나누기',
      };
    },
  },
];

export const POOLS = {
  easy: EASY_TEMPLATES,
  mid: MID_TEMPLATES,
  hard: HARD_TEMPLATES,
};

export function normalizeTopics(topics) {
  if (!Array.isArray(topics) || topics.length === 0) return [...ALL_TOPIC_IDS];
  const valid = topics.filter((t) => ALL_TOPIC_IDS.includes(t));
  return valid.length > 0 ? [...new Set(valid)] : [...ALL_TOPIC_IDS];
}

export function generateProblem(tier = 'easy', lastTemplateId = null, rng = Math.random, allowedTopics = null) {
  const fullPool = POOLS[tier] || POOLS.easy;
  const activeTopics = normalizeTopics(allowedTopics);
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
