// 6th-grade elementary math problem generator & answer parser
// Easy / Mid / Hard: 12 templates each (36 total). No consecutive duplicate templates.

function randInt(min, max, rng = Math.random) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function pick(arr, rng = Math.random) {
  return arr[Math.floor(rng() * arr.length)];
}

function gcd(a, b) {
  a = Math.abs(a);
  b = Math.abs(b);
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

// ---- EASY TEMPLATES (12) ----
const EASY_TEMPLATES = [
  {
    id: 'e_add_sub',
    gen(rng) {
      const a = randInt(125, 480, rng);
      const b = randInt(115, 390, rng);
      return { text: `${a} + ${b} = ?`, answer: a + b, hint: '자연수 덧셈' };
    },
  },
  {
    id: 'e_mul_2x1',
    gen(rng) {
      const a = randInt(23, 89, rng);
      const b = randInt(4, 9, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, hint: '곱셈' };
    },
  },
  {
    id: 'e_div_exact',
    gen(rng) {
      const b = randInt(6, 15, rng);
      const q = randInt(12, 35, rng);
      return { text: `${b * q} ÷ ${b} = ?`, answer: q, hint: '나눗셈' };
    },
  },
  {
    id: 'e_dec_add',
    gen(rng) {
      const a = randInt(12, 85, rng) / 10;
      const b = randInt(11, 79, rng) / 10;
      return { text: `${a.toFixed(1)} + ${b.toFixed(1)} = ?`, answer: round(a + b), hint: '소수의 덧셈' };
    },
  },
  {
    id: 'e_dec_sub',
    gen(rng) {
      const b = randInt(12, 48, rng) / 10;
      const diff = randInt(11, 55, rng) / 10;
      const a = round(b + diff, 1);
      return { text: `${a.toFixed(1)} - ${b.toFixed(1)} = ?`, answer: round(diff), hint: '소수의 뺄셈' };
    },
  },
  {
    id: 'e_frac_same_den',
    gen(rng) {
      const d = pick([4, 5, 6, 8, 10], rng);
      const a = randInt(1, d - 1, rng);
      const b = randInt(1, d - 1, rng);
      return {
        text: `${a}/${d} + ${b}/${d} = ? (분수 또는 소수)`,
        answer: (a + b) / d,
        hint: '분모가 같은 분수의 덧셈',
      };
    },
  },
  {
    id: 'e_rect_area',
    gen(rng) {
      const w = randInt(6, 18, rng);
      const h = randInt(4, 15, rng);
      return { text: `가로 ${w}cm, 세로 ${h}cm인 직사각형의 넓이는? (cm²)`, answer: w * h, hint: '직사각형 넓이' };
    },
  },
  {
    id: 'e_tri_area',
    gen(rng) {
      const b = randInt(3, 12, rng) * 2;
      const h = randInt(5, 15, rng);
      return { text: `밑변 ${b}cm, 높이 ${h}cm인 삼각형의 넓이는? (cm²)`, answer: (b * h) / 2, hint: '삼각형 넓이' };
    },
  },
  {
    id: 'e_ratio_simple',
    gen(rng) {
      const a = randInt(2, 9, rng);
      const b = pick([2, 4, 5, 10], rng);
      return { text: `${a} : ${b}의 비율을 소수나 분수로 나타내면?`, answer: a / b, hint: '비율 = 비교하는 양 ÷ 기준량' };
    },
  },
  {
    id: 'e_percent_basic',
    gen(rng) {
      const total = pick([20, 25, 50, 100], rng);
      const part = randInt(1, total - 1, rng);
      return { text: `${total}명 중 ${part}명은 전체의 몇 %인가요? (숫자만)`, answer: (part / total) * 100, hint: '백분율' };
    },
  },
  {
    id: 'e_avg_3',
    gen(rng) {
      const avg = randInt(70, 95, rng);
      const d1 = randInt(1, 8, rng);
      const d2 = randInt(1, 8, rng);
      const a = avg - d1;
      const b = avg + d2;
      const c = avg + d1 - d2;
      return { text: `세 수 ${a}, ${b}, ${c}의 평균은?`, answer: avg, hint: '평균 = 합 ÷ 개수' };
    },
  },
  {
    id: 'e_eq_basic',
    gen(rng) {
      const x = randInt(5, 25, rng);
      const a = randInt(3, 9, rng);
      const b = randInt(4, 20, rng);
      return { text: `□ × ${a} + ${b} = ${x * a + b}일 때, □는?`, answer: x, hint: '역산으로 □ 구하기' };
    },
  },
];

// ---- MID TEMPLATES (12) ----
const MID_TEMPLATES = [
  {
    id: 'm_frac_div_int',
    gen(rng) {
      const d = pick([3, 4, 5, 6, 8], rng);
      const n = randInt(2, d * 2 - 1, rng);
      const k = randInt(2, 5, rng);
      return { text: `${n}/${d} ÷ ${k} = ? (분수 또는 소수)`, answer: n / (d * k), hint: '분수 ÷ 자연수' };
    },
  },
  {
    id: 'm_frac_div_frac',
    gen(rng) {
      const d1 = pick([2, 3, 4, 5, 6], rng);
      const d2 = pick([2, 3, 4, 5], rng);
      const n1 = randInt(1, d1 + 2, rng);
      const n2 = randInt(1, d2, rng);
      return { text: `${n1}/${d1} ÷ ${n2}/${d2} = ? (분수 또는 소수)`, answer: (n1 * d2) / (d1 * n2), hint: '분수의 나눗셈' };
    },
  },
  {
    id: 'm_dec_mul',
    gen(rng) {
      const a = randInt(12, 49, rng) / 10;
      const b = randInt(11, 35, rng) / 10;
      return { text: `${a.toFixed(1)} × ${b.toFixed(1)} = ?`, answer: round(a * b), hint: '소수의 곱셈' };
    },
  },
  {
    id: 'm_dec_div',
    gen(rng) {
      const b = pick([0.4, 0.5, 0.8, 1.2, 1.5, 2.5], rng);
      const q = randInt(4, 24, rng) / 2;
      const a = round(b * q, 3);
      return { text: `${a} ÷ ${b} = ?`, answer: round(q), hint: '소수의 나눗셈' };
    },
  },
  {
    id: 'm_proportion',
    gen(rng) {
      const a = randInt(2, 7, rng);
      const b = randInt(3, 9, rng);
      const k = randInt(3, 8, rng);
      return { text: `비례식 ${a} : ${b} = ${a * k} : □ 에서 □는?`, answer: b * k, hint: '외항의 곱 = 내항의 곱' };
    },
  },
  {
    id: 'm_discount',
    gen(rng) {
      const price = randInt(4, 15, rng) * 1000;
      const rate = pick([10, 20, 25, 30, 40], rng);
      return {
        text: `정가 ${price}원인 물건을 ${rate}% 할인하면 얼마인가요? (원)`,
        answer: (price * (100 - rate)) / 100,
        hint: '할인 가격 계산',
      };
    },
  },
  {
    id: 'm_trapezoid',
    gen(rng) {
      const top = randInt(4, 12, rng);
      const bot = randInt(top + 2, 20, rng);
      const h = randInt(2, 8, rng) * 2;
      return {
        text: `윗변 ${top}cm, 아랫변 ${bot}cm, 높이 ${h}cm인 사다리꼴 넓이는? (cm²)`,
        answer: ((top + bot) * h) / 2,
        hint: '(윗변+아랫변)×높이÷2',
      };
    },
  },
  {
    id: 'm_gcd',
    gen(rng) {
      const g = pick([4, 6, 8, 9, 12, 15], rng);
      const m1 = pick([2, 3, 5], rng);
      let m2 = pick([3, 4, 5, 7], rng);
      while (gcd(m1, m2) !== 1) m2++;
      return { text: `${g * m1}과 ${g * m2}의 최대공약수는?`, answer: g, hint: '최대공약수' };
    },
  },
  {
    id: 'm_lcm',
    gen(rng) {
      const pairs = [
        [6, 8], [6, 9], [8, 12], [9, 12], [10, 15], [12, 16], [12, 18], [14, 21], [15, 20],
      ];
      const [a, b] = pick(pairs, rng);
      return { text: `${a}과 ${b}의 최소공배수는?`, answer: lcm(a, b), hint: '최소공배수' };
    },
  },
  {
    id: 'm_cuboid_vol',
    gen(rng) {
      const a = randInt(4, 10, rng);
      const b = randInt(3, 9, rng);
      const c = randInt(3, 8, rng);
      return { text: `가로 ${a}cm, 세로 ${b}cm, 높이 ${c}cm인 직육면체의 부피는? (cm³)`, answer: a * b * c, hint: '직육면체 부피' };
    },
  },
  {
    id: 'm_speed_dist',
    gen(rng) {
      const v = randInt(4, 12, rng) * 5;
      const t = pick([1.5, 2, 2.5, 3, 3.5, 4], rng);
      return { text: `시속 ${v}km로 ${t}시간 동안 이동한 거리는 몇 km인가요?`, answer: round(v * t), hint: '거리 = 속력 × 시간' };
    },
  },
  {
    id: 'm_avg_find',
    gen(rng) {
      const target = randInt(80, 92, rng);
      const a = target - randInt(2, 8, rng);
      const b = target + randInt(1, 6, rng);
      const c = target - randInt(1, 5, rng);
      const d = target * 4 - (a + b + c);
      return {
        text: `4번의 시험 평균이 ${target}점이 되려면, ${a}점, ${b}점, ${c}점 다음 몇 점을 받아야 할까요?`,
        answer: d,
        hint: '전체 합 = 평균 × 개수',
      };
    },
  },
];

// ---- HARD TEMPLATES (12) ----
const HARD_TEMPLATES = [
  {
    id: 'h_mixed_frac_ops',
    gen(rng) {
      const d1 = pick([2, 3, 4, 5], rng);
      const d2 = pick([2, 3, 4, 6], rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      const k = randInt(2, 4, rng);
      return {
        text: `(${n1}/${d1} + ${n2}/${d2}) × ${k} = ? (분수 또는 소수)`,
        answer: (n1 / d1 + n2 / d2) * k,
        hint: '괄호 먼저 통분 후 곱셈',
      };
    },
  },
  {
    id: 'h_prop_distribution',
    gen(rng) {
      const a = randInt(2, 5, rng);
      const b = randInt(3, 7, rng);
      const unit = randInt(4, 12, rng);
      const total = (a + b) * unit;
      const askA = rng() < 0.5;
      return {
        text: `구슬 ${total}개를 ${a} : ${b}로 비례배분할 때, ${askA ? '앞쪽(더 적은/첫째)' : '뒤쪽(둘째)'} 몫은?`,
        answer: (askA ? a : b) * unit,
        hint: '비례배분: 전체 × 부분/(합)',
      };
    },
  },
  {
    id: 'h_circle_area',
    gen(rng) {
      const r = randInt(3, 12, rng);
      return {
        text: `반지름이 ${r}cm인 원의 넓이는? (원주율 3.14, cm²)`,
        answer: round(r * r * 3.14),
        hint: '반지름 × 반지름 × 3.14',
      };
    },
  },
  {
    id: 'h_circle_circum',
    gen(rng) {
      const d = randInt(5, 18, rng);
      return {
        text: `지름이 ${d}cm인 원의 둘레(원주)는? (원주율 3.14, cm)`,
        answer: round(d * 3.14),
        hint: '지름 × 3.14',
      };
    },
  },
  {
    id: 'h_eq_two_step',
    gen(rng) {
      const x = randInt(4, 18, rng);
      const a = randInt(3, 8, rng);
      const b = randInt(2, 7, rng);
      const c = randInt(5, 25, rng);
      // a*(x + b) - c = rhs
      const rhs = a * (x + b) - c;
      return { text: `${a} × (□ + ${b}) - ${c} = ${rhs}일 때, □는?`, answer: x, hint: '방정식 역산' };
    },
  },
  {
    id: 'h_salt_water',
    gen(rng) {
      const water = pick([100, 150, 200, 250, 300], rng);
      const pct = pick([10, 20, 25], rng);
      // salt / (water + salt) = pct/100 => easier: total = 200, 400, 500
      const total = pick([200, 300, 400, 500], rng);
      const salt = (total * pct) / 100;
      const addWater = pick([100, 200], rng);
      return {
        text: `농도 ${pct}% 소금물 ${total}g에 들어있는 소금은 몇 g인가요?`,
        answer: salt,
        hint: '소금 = 소금물 × 농도/100',
      };
    },
  },
  {
    id: 'h_cuboid_surface',
    gen(rng) {
      const a = randInt(3, 9, rng);
      const b = randInt(3, 8, rng);
      const c = randInt(2, 7, rng);
      return {
        text: `가로 ${a}cm, 세로 ${b}cm, 높이 ${c}cm인 직육면체의 겉넓이는? (cm²)`,
        answer: 2 * (a * b + b * c + c * a),
        hint: '2 × (가로×세로 + 세로×높이 + 높이×가로)',
      };
    },
  },
  {
    id: 'h_gcd_lcm_word',
    gen(rng) {
      const pairs = [
        [8, 12], [10, 15], [12, 18], [15, 20], [12, 16], [14, 21],
      ];
      const [a, b] = pick(pairs, rng);
      return {
        text: `버스 A는 ${a}분마다, 버스 B는 ${b}분마다 출발합니다. 오전 9시에 함께 출발했다면 몇 분 뒤에 다시 함께 출발하나요?`,
        answer: lcm(a, b),
        hint: '최소공배수 활용',
      };
    },
  },
  {
    id: 'h_frac_word',
    gen(rng) {
      const den = pick([4, 5, 6, 8], rng);
      const num = randInt(1, den - 1, rng);
      const mult = randInt(3, 9, rng);
      const total = den * mult;
      const left = total - num * mult;
      return {
        text: `끈 ${total}m 중 ${num}/${den}을 사용했습니다. 남은 끈은 몇 m인가요?`,
        answer: left,
        hint: '남은 비율 = 1 - 사용한 비율',
      };
    },
  },
  {
    id: 'h_speed_meet',
    gen(rng) {
      const v1 = randInt(4, 9, rng) * 5;
      const v2 = randInt(4, 9, rng) * 5;
      const t = randInt(2, 5, rng);
      const dist = (v1 + v2) * t;
      return {
        text: `${dist}km 떨어진 두 지점에서 시속 ${v1}km와 시속 ${v2}km로 마주 보고 출발하면 몇 시간 뒤에 만나나요?`,
        answer: t,
        hint: '시간 = 거리 ÷ (속력1 + 속력2)',
      };
    },
  },
  {
    id: 'h_dec_complex',
    gen(rng) {
      const a = randInt(12, 35, rng) / 10;
      const b = randInt(4, 15, rng) / 10;
      const c = randInt(2, 6, rng);
      return {
        text: `(${a.toFixed(1)} + ${b.toFixed(1)}) × ${c} = ?`,
        answer: round((a + b) * c),
        hint: '소수의 혼합 계산',
      };
    },
  },
  {
    id: 'h_scale_map',
    gen(rng) {
      const scale = pick([10000, 20000, 25000, 50000], rng); // 1 : scale
      const cm = randInt(3, 12, rng);
      const meters = (cm * scale) / 100;
      return {
        text: `축척이 1 : ${scale.toLocaleString()}인 지도에서 ${cm}cm는 실제 몇 m인가요?`,
        answer: meters,
        hint: '1m = 100cm',
      };
    },
  },
];

const POOLS = {
  easy: EASY_TEMPLATES,
  mid: MID_TEMPLATES,
  hard: HARD_TEMPLATES,
};

export function generateProblem(tier = 'easy', lastTemplateId = null, rng = Math.random) {
  const pool = POOLS[tier] || POOLS.easy;
  const candidates = pool.filter((t) => t.id !== lastTemplateId);
  const chosen = pick(candidates.length ? candidates : pool, rng);
  const generated = chosen.gen(rng);
  return {
    id: `${chosen.id}_${Math.floor(rng() * 1e9)}`,
    templateId: chosen.id,
    tier,
    text: generated.text,
    hint: generated.hint,
    answer: generated.answer,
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
