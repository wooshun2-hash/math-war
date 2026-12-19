// English Elementary Math Curriculum Problem Bank (Grades 3~6, 18 Core Units x 3 Tiers = 54 Generators)
// Uses textbook vertical fraction markup ([[n/d]], [[w;n/d]]) compatible with play.html fraction input.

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

export const CURRICULUM_EN = [
  {
    grade: 3,
    label: 'Grade 3',
    semesters: [
      {
        semester: 1,
        label: 'Core Units',
        units: [
          { id: 'en_g3_addsub', label: 'Addition & Subtraction' },
          { id: 'en_g3_muldiv', label: 'Multiplication & Division' },
          { id: 'en_g3_frac', label: 'Intro to Fractions' },
          { id: 'en_g3_meas', label: 'Time & Measurement' },
        ],
      },
    ],
  },
  {
    grade: 4,
    label: 'Grade 4',
    semesters: [
      {
        semester: 1,
        label: 'Core Units',
        units: [
          { id: 'en_g4_ops', label: 'Multi-Digit Multiply & Divide' },
          { id: 'en_g4_frac', label: 'Fractions & Mixed Numbers' },
          { id: 'en_g4_dec', label: 'Decimals Basics' },
          { id: 'en_g4_geo', label: 'Angles & Perimeter' },
        ],
      },
    ],
  },
  {
    grade: 5,
    label: 'Grade 5',
    semesters: [
      {
        semester: 1,
        label: 'Core Units',
        units: [
          { id: 'en_g5_order', label: 'Order of Operations' },
          { id: 'en_g5_factors', label: 'Factors & Multiples' },
          { id: 'en_g5_frac', label: 'Fraction Operations' },
          { id: 'en_g5_dec', label: 'Decimal Operations' },
          { id: 'en_g5_area', label: 'Area & Volume' },
        ],
      },
    ],
  },
  {
    grade: 6,
    label: 'Grade 6',
    semesters: [
      {
        semester: 1,
        label: 'Core Units',
        units: [
          { id: 'en_g6_frac', label: 'Dividing Fractions' },
          { id: 'en_g6_dec', label: 'Dividing Decimals' },
          { id: 'en_g6_ratio', label: 'Ratios & Percentages' },
          { id: 'en_g6_vol', label: 'Volume & Surface Area' },
          // Circles are Grade 7 in US Common Core: offered as an optional preview, not selected by default
          { id: 'en_g6_circle', label: 'Circles (π = 3.14) · Grade 7 Preview', extension: true },
        ],
      },
    ],
  },
];

export const MATH_TOPICS_EN = CURRICULUM_EN.flatMap((g) =>
  g.semesters.flatMap((s) =>
    s.units.map((u) => ({
      id: u.id,
      grade: g.grade,
      semester: s.semester,
      shortLabel: u.label,
      label: `G${g.grade} · ${u.label}`,
      extension: !!u.extension,
    }))
  )
);

export const ALL_TOPIC_IDS_EN = MATH_TOPICS_EN.map((t) => t.id);
export const DEFAULT_TOPIC_IDS_EN = MATH_TOPICS_EN.filter((t) => t.grade === 6 && !t.extension).map((t) => t.id);

export const UNIT_GENS_EN = {
  // ---------------- Grade 3 ----------------
  en_g3_addsub: {
    easy(rng) {
      const a = randInt(120, 480, rng);
      const b = randInt(110, 490, rng);
      return { text: `${a} + ${b} = ?`, answer: a + b, answerType: 'number', hint: 'Grade 3 · 3-digit addition' };
    },
    mid(rng) {
      const b = randInt(135, 460, rng);
      const diff = randInt(115, 480, rng);
      return { text: `${b + diff} - ${b} = ?`, answer: diff, answerType: 'number', hint: 'Grade 3 · 3-digit subtraction' };
    },
    hard(rng) {
      const a = randInt(320, 680, rng);
      const b = randInt(150, 390, rng);
      const c = randInt(120, 290, rng);
      return { text: `${a} + ${b} - ${c} = ?`, answer: a + b - c, answerType: 'number', hint: 'Grade 3 · Mixed add & subtract' };
    },
  },
  en_g3_muldiv: {
    easy(rng) {
      const a = randInt(4, 12, rng);
      const b = randInt(3, 9, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: 'Grade 3 · Multiplication facts' };
    },
    mid(rng) {
      const b = randInt(3, 9, rng);
      const q = randInt(4, 12, rng);
      return {
        text: `Share ${b * q} stickers equally among ${b} friends. How many does each get?`,
        answer: q,
        answerType: 'number',
        hint: 'Grade 3 · Equal sharing (division)',
      };
    },
    hard(rng) {
      const a = randInt(14, 38, rng);
      const b = randInt(4, 8, rng);
      const extra = randInt(8, 35, rng);
      return {
        text: `There are ${b} boxes with ${a} apples each, plus ${extra} extra apples. How many apples in total?`,
        answer: a * b + extra,
        answerType: 'number',
        hint: 'Grade 3 · Two-step word problem',
      };
    },
  },
  en_g3_frac: {
    easy(rng) {
      const d = pick([4, 5, 6, 7, 8, 9], rng);
      const n = randInt(2, d - 1, rng);
      return { text: `What fraction is ${n} copies of ${F(1, d)}?`, answer: n / d, answerType: 'fraction', hint: 'Grade 3 · Unit fractions' };
    },
    mid(rng) {
      const d = pick([5, 6, 7, 8, 9, 10], rng);
      const a = randInt(1, d - 2, rng);
      const b = randInt(1, d - a, rng);
      return { text: `${F(a, d)} + ${F(b, d)} = ?`, answer: (a + b) / d, answerType: 'fraction', hint: 'Add numerators with same denominator' };
    },
    hard(rng) {
      const d = pick([6, 8, 9, 10, 12], rng);
      const a = randInt(4, d - 1, rng);
      const b = randInt(1, a - 1, rng);
      return { text: `${F(a, d)} - ${F(b, d)} = ?`, answer: (a - b) / d, answerType: 'fraction', hint: 'Subtract numerators with same denominator' };
    },
  },
  en_g3_meas: {
    easy(rng) {
      const cm = randInt(3, 18, rng);
      const mm = randInt(2, 9, rng);
      return { text: `${cm} cm ${mm} mm = ? mm`, answer: cm * 10 + mm, answerType: 'number', hint: '1 cm = 10 mm' };
    },
    mid(rng) {
      const m = randInt(2, 7, rng);
      const s = randInt(10, 50, rng);
      return { text: `${m} min ${s} sec = ? sec`, answer: m * 60 + s, answerType: 'number', hint: '1 min = 60 sec' };
    },
    hard(rng) {
      const km = randInt(2, 9, rng);
      const m = randInt(150, 850, rng);
      return { text: `${km} km ${m} m = ? m`, answer: km * 1000 + m, answerType: 'number', hint: '1 km = 1000 m' };
    },
  },

  // ---------------- Grade 4 ----------------
  en_g4_ops: {
    easy(rng) {
      const a = randInt(112, 345, rng);
      const b = randInt(3, 8, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: 'Grade 4 · 3-digit × 1-digit' };
    },
    mid(rng) {
      const a = randInt(16, 48, rng);
      const b = randInt(12, 35, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: 'Grade 4 · 2-digit × 2-digit' };
    },
    hard(rng) {
      const b = randInt(12, 28, rng);
      const q = randInt(14, 36, rng);
      return { text: `${b * q} ÷ ${b} = ?`, answer: q, answerType: 'number', hint: 'Grade 4 · Multi-digit division' };
    },
  },
  en_g4_frac: {
    easy(rng) {
      const d = pick([4, 5, 6, 8], rng);
      const w = randInt(1, 3, rng);
      const n = randInt(1, d - 1, rng);
      return { text: `Write ${MF(w, n, d)} as a fraction (or mixed number): ${MF(w, n, d)} + ${F(1, d)} = ?`, answer: w + (n + 1) / d, answerType: 'fraction', hint: 'Add fraction parts together' };
    },
    mid(rng) {
      const d = pick([5, 6, 7, 8], rng);
      const w1 = randInt(1, 3, rng);
      const w2 = randInt(1, 3, rng);
      const n1 = randInt(2, d - 1, rng);
      const n2 = randInt(2, d - 1, rng);
      return { text: `${MF(w1, n1, d)} + ${MF(w2, n2, d)} = ?`, answer: w1 + w2 + (n1 + n2) / d, answerType: 'fraction', hint: 'Add whole numbers & fractions' };
    },
    hard(rng) {
      const d = pick([5, 6, 8, 9], rng);
      const w1 = randInt(3, 5, rng);
      const w2 = randInt(1, 2, rng);
      const n1 = randInt(1, d - 2, rng);
      const n2 = randInt(n1 + 1, d - 1, rng);
      return { text: `${MF(w1, n1, d)} - ${MF(w2, n2, d)} = ?`, answer: w1 - w2 + (n1 - n2) / d, answerType: 'fraction', hint: 'Regroup 1 whole as a fraction' };
    },
  },
  en_g4_dec: {
    easy(rng) {
      const a = randInt(12, 85, rng);
      const b = randInt(11, 75, rng);
      return { text: `${(a / 10).toFixed(1)} + ${(b / 10).toFixed(1)} = ?`, answer: round((a + b) / 10), answerType: 'number', hint: 'Line up the decimal points' };
    },
    mid(rng) {
      const b = randInt(125, 450, rng);
      const diff = randInt(110, 480, rng);
      return { text: `${((b + diff) / 100).toFixed(2)} - ${(b / 100).toFixed(2)} = ?`, answer: round(diff / 100), answerType: 'number', hint: 'Subtract hundredths carefully' };
    },
    hard(rng) {
      const a = randInt(215, 695, rng);
      const b = randInt(125, 485, rng);
      const c = randInt(105, 295, rng);
      return { text: `${(a / 100).toFixed(2)} + ${(b / 100).toFixed(2)} - ${(c / 100).toFixed(2)} = ?`, answer: round((a + b - c) / 100), answerType: 'number', hint: 'Add then subtract decimals' };
    },
  },
  en_g4_geo: {
    easy(rng) {
      const a = randInt(35, 80, rng);
      const b = randInt(30, 75, rng);
      return { text: `Two angles of a triangle are ${a}° and ${b}°. What is the third angle (in degrees)?`, answer: 180 - a - b, answerType: 'number', hint: 'Triangle angles sum to 180°' };
    },
    mid(rng) {
      const w = randInt(6, 22, rng);
      const h = randInt(4, 18, rng);
      return { text: `A rectangle is ${w} cm long and ${h} cm wide. What is its perimeter (cm)?`, answer: 2 * (w + h), answerType: 'number', hint: 'Perimeter = 2 × (length + width)' };
    },
    hard(rng) {
      const a = randInt(65, 115, rng);
      const b = randInt(70, 110, rng);
      const c = randInt(65, 105, rng);
      return { text: `Three angles of a quadrilateral are ${a}°, ${b}°, and ${c}°. What is the fourth angle?`, answer: 360 - a - b - c, answerType: 'number', hint: 'Quadrilateral angles sum to 360°' };
    },
  },

  // ---------------- Grade 5 ----------------
  en_g5_order: {
    easy(rng) {
      const a = randInt(12, 40, rng);
      const b = randInt(3, 9, rng);
      const c = randInt(3, 9, rng);
      return { text: `${a} + ${b} × ${c} = ?`, answer: a + b * c, answerType: 'number', hint: 'Multiply before adding (PEMDAS)' };
    },
    mid(rng) {
      const a = randInt(6, 15, rng);
      const b = randInt(4, 12, rng);
      const c = randInt(3, 8, rng);
      return { text: `(${a} + ${b}) × ${c} = ?`, answer: (a + b) * c, answerType: 'number', hint: 'Compute inside parentheses first' };
    },
    hard(rng) {
      const d = randInt(3, 8, rng);
      const q = randInt(4, 12, rng);
      const a = randInt(15, 40, rng);
      const c = randInt(3, 7, rng);
      return { text: `${a} + ${d * q} ÷ ${d} × ${c} = ?`, answer: a + q * c, answerType: 'number', hint: 'Divide & multiply left-to-right first' };
    },
  },
  en_g5_factors: {
    easy(rng) {
      const g = pick([4, 6, 8, 9, 12], rng);
      const [m, n] = pick([[2, 3], [3, 4], [2, 5], [3, 5]], rng);
      return { text: `What is the GCF (Greatest Common Factor) of ${g * m} and ${g * n}?`, answer: g, answerType: 'number', hint: 'Find the largest shared divisor' };
    },
    mid(rng) {
      const [a, b] = pick([[6, 8], [8, 12], [9, 12], [10, 15], [12, 18], [14, 21]], rng);
      return { text: `What is the LCM (Least Common Multiple) of ${a} and ${b}?`, answer: lcm(a, b), answerType: 'number', hint: 'Find the smallest shared multiple' };
    },
    hard(rng) {
      const [a, b] = pick([[12, 16], [15, 20], [18, 24], [14, 21], [16, 24]], rng);
      return { text: `Find (GCF + LCM) of ${a} and ${b}.`, answer: gcd(a, b) + lcm(a, b), answerType: 'number', hint: 'Add the GCF and the LCM' };
    },
  },
  en_g5_frac: {
    easy(rng) {
      const [d1, d2] = pick([[2, 4], [3, 6], [2, 6], [4, 8], [3, 9]], rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      return { text: `${F(n1, d1)} + ${F(n2, d2)} = ?`, answer: n1 / d1 + n2 / d2, answerType: 'fraction', hint: 'Find a common denominator first' };
    },
    mid(rng) {
      const [d1, d2] = pick([[3, 4], [2, 5], [3, 5], [4, 5], [4, 6]], rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      return { text: `${F(n1, d1)} × ${F(n2, d2)} = ?`, answer: (n1 * n2) / (d1 * d2), answerType: 'fraction', hint: 'Multiply numerators & denominators' };
    },
    hard(rng) {
      const [d1, d2] = pick([[3, 4], [2, 5], [3, 5], [4, 5]], rng);
      const w1 = randInt(1, 3, rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      return { text: `${MF(w1, n1, d1)} × ${F(n2, d2)} = ?`, answer: ((w1 * d1 + n1) * n2) / (d1 * d2), answerType: 'fraction', hint: 'Convert mixed number to improper fraction' };
    },
  },
  en_g5_dec: {
    easy(rng) {
      const a = randInt(12, 45, rng);
      const b = randInt(2, 8, rng);
      return { text: `${(a / 10).toFixed(1)} × ${b} = ?`, answer: round((a * b) / 10), answerType: 'number', hint: 'Multiply then place 1 decimal digit' };
    },
    mid(rng) {
      const a = randInt(12, 48, rng);
      const b = randInt(12, 35, rng);
      return { text: `${(a / 10).toFixed(1)} × ${(b / 10).toFixed(1)} = ?`, answer: round((a * b) / 100), answerType: 'number', hint: 'Count total decimal places (2)' };
    },
    hard(rng) {
      const a = randInt(125, 345, rng);
      const b = randInt(12, 36, rng);
      return { text: `${(a / 100).toFixed(2)} × ${(b / 10).toFixed(1)} = ?`, answer: round((a * b) / 1000), answerType: 'number', hint: 'Count total decimal places (3)' };
    },
  },
  en_g5_area: {
    easy(rng) {
      const b = randInt(6, 18, rng);
      const h = randInt(4, 14, rng);
      return { text: `A parallelogram has base ${b} cm and height ${h} cm. What is its area (cm²)?`, answer: b * h, answerType: 'number', hint: 'Area = base × height' };
    },
    mid(rng) {
      const b = randInt(4, 16, rng) * 2;
      const h = randInt(5, 15, rng);
      return { text: `A triangle has base ${b} cm and height ${h} cm. What is its area (cm²)?`, answer: (b * h) / 2, answerType: 'number', hint: 'Area = base × height ÷ 2' };
    },
    hard(rng) {
      const top = randInt(4, 12, rng);
      const bot = randInt(8, 18, rng);
      const h = randInt(3, 9, rng) * 2;
      return { text: `A trapezoid has bases ${top} cm and ${bot} cm, and height ${h} cm. Area (cm²)?`, answer: ((top + bot) * h) / 2, answerType: 'number', hint: 'Area = (top + bottom) × height ÷ 2' };
    },
  },

  // ---------------- Grade 6 ----------------
  en_g6_frac: {
    easy(rng) {
      const d = pick([3, 4, 5, 6, 8], rng);
      const n = randInt(2, d - 1, rng);
      const k = randInt(2, 5, rng);
      return { text: `${F(n, d)} ÷ ${k} = ?`, answer: n / (d * k), answerType: 'fraction', hint: 'Multiply by the reciprocal 1/k' };
    },
    mid(rng) {
      const d1 = pick([3, 4, 5, 6], rng);
      const d2 = pick([3, 4, 5, 6], rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      return { text: `${F(n1, d1)} ÷ ${F(n2, d2)} = ?`, answer: (n1 * d2) / (d1 * n2), answerType: 'fraction', hint: 'Keep, Change, Flip!' };
    },
    hard(rng) {
      const d1 = pick([3, 4, 5], rng);
      const d2 = pick([3, 4, 5, 6], rng);
      const w1 = randInt(1, 3, rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      return { text: `${MF(w1, n1, d1)} ÷ ${F(n2, d2)} = ?`, answer: ((w1 * d1 + n1) * d2) / (d1 * n2), answerType: 'fraction', hint: 'Convert to improper fraction, then flip & multiply' };
    },
  },
  en_g6_dec: {
    easy(rng) {
      const d = randInt(2, 8, rng);
      const q = randInt(12, 48, rng);
      return { text: `${((d * q) / 10).toFixed(1)} ÷ ${d} = ?`, answer: round(q / 10), answerType: 'number', hint: 'Divide and keep the decimal point aligned' };
    },
    mid(rng) {
      const d = randInt(3, 9, rng);
      const q = randInt(4, 25, rng);
      return { text: `${((d * q) / 10).toFixed(1)} ÷ ${(d / 10).toFixed(1)} = ?`, answer: q, answerType: 'number', hint: 'Multiply both numbers by 10 first' };
    },
    hard(rng) {
      const d = randInt(4, 15, rng);
      const q = randInt(12, 45, rng);
      return { text: `${((d * q) / 100).toFixed(2)} ÷ ${(d / 10).toFixed(1)} = ?`, answer: round(q / 10), answerType: 'number', hint: 'Shift decimal 1 place right on both' };
    },
  },
  en_g6_ratio: {
    easy(rng) {
      const pct = pick([10, 20, 25, 50, 75], rng);
      const base = pick([20, 40, 60, 80, 120, 200], rng);
      return { text: `What is ${pct}% of ${base}?`, answer: (base * pct) / 100, answerType: 'number', hint: 'Percent = part per 100' };
    },
    mid(rng) {
      const [a, b] = pick([[2, 3], [3, 4], [3, 5], [4, 5], [2, 7]], rng);
      const k = randInt(3, 9, rng);
      return { text: `Solve the proportion: ${a} : ${b} = ${a * k} : □`, answer: b * k, answerType: 'number', hint: 'Product of means = product of extremes' };
    },
    hard(rng) {
      const [a, b] = pick([[2, 3], [3, 5], [4, 5], [3, 7]], rng);
      const unit = randInt(4, 12, rng);
      const total = (a + b) * unit;
      return { text: `Split ${total} coins in a ${a} : ${b} ratio. How many coins is the larger share?`, answer: Math.max(a, b) * unit, answerType: 'number', hint: 'Divide total by sum of ratio parts' };
    },
  },
  en_g6_vol: {
    easy(rng) {
      const l = randInt(3, 10, rng);
      const w = randInt(3, 9, rng);
      const h = randInt(2, 8, rng);
      return { text: `A rectangular prism is ${l} cm × ${w} cm × ${h} cm. Volume (cm³)?`, answer: l * w * h, answerType: 'number', hint: 'Volume = length × width × height' };
    },
    mid(rng) {
      const s = randInt(3, 9, rng);
      return { text: `A cube has edge length ${s} cm. What is its surface area (cm²)?`, answer: 6 * s * s, answerType: 'number', hint: 'Surface Area = 6 × side²' };
    },
    hard(rng) {
      const l = randInt(4, 9, rng);
      const w = randInt(3, 8, rng);
      const h = randInt(2, 7, rng);
      return { text: `Surface area (cm²) of a ${l} cm × ${w} cm × ${h} cm box?`, answer: 2 * (l * w + w * h + h * l), answerType: 'number', hint: 'SA = 2(lw + wh + hl)' };
    },
  },
  en_g6_circle: {
    easy(rng) {
      const r = randInt(3, 15, rng);
      return { text: `A circle has radius ${r} cm. What is its circumference (cm)? (π = 3.14)`, answer: round(2 * r * 3.14), answerType: 'number', hint: 'Circumference = 2 × r × 3.14' };
    },
    mid(rng) {
      const r = randInt(2, 10, rng);
      return { text: `A circle has radius ${r} cm. What is its area (cm²)? (π = 3.14)`, answer: round(r * r * 3.14), answerType: 'number', hint: 'Area = r × r × 3.14' };
    },
    hard(rng) {
      const r = randInt(3, 8, rng);
      const h = randInt(5, 12, rng);
      return { text: `A cylinder has radius ${r} cm and height ${h} cm. Lateral surface area (cm²)? (π = 3.14)`, answer: round(2 * r * 3.14 * h), answerType: 'number', hint: 'Lateral Area = circumference × height' };
    },
  },
};

export const POOLS_EN = {
  easy: ALL_TOPIC_IDS_EN.map((id) => ({ id: `en_e_${id}`, topic: id, gen: UNIT_GENS_EN[id].easy })),
  mid: ALL_TOPIC_IDS_EN.map((id) => ({ id: `en_m_${id}`, topic: id, gen: UNIT_GENS_EN[id].mid })),
  hard: ALL_TOPIC_IDS_EN.map((id) => ({ id: `en_h_${id}`, topic: id, gen: UNIT_GENS_EN[id].hard })),
};
