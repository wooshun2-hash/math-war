// Second set of parametric problem generators (37 units x 3 tiers = 111 additional templates)
// Combined with problems.js and problems_more.js -> 600 Korean elementary math problem types.
import { josa } from './problems_more.js';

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

export const UNIT_GENS_EXTRA = {
  // ---------------- 3학년 1학기 ----------------
  g3s1_u1: {
    easy(rng) {
      const a = randInt(140, 420, rng);
      const b = randInt(120, 380, rng);
      return { text: `도서관에 동화책 ${a}권과 위인전 ${b}권이 있습니다. 책은 모두 몇 권인가요?`, answer: a + b, answerType: 'number', hint: '3-1 덧셈 문장제' };
    },
    mid(rng) {
      const total = randInt(450, 890, rng);
      const used = randInt(135, total - 110, rng);
      return { text: `색종이 ${total}장 중 ${used}장을 사용했습니다. 남은 색종이는 몇 장인가요?`, answer: total - used, answerType: 'number', hint: '3-1 뺄셈 문장제' };
    },
    hard(rng) {
      const x = randInt(150, 420, rng);
      const a = randInt(125, 360, rng);
      return { text: `□ + ${a} = ${x + a}일 때, □에 알맞은 수는?`, answer: x, answerType: 'number', hint: '3-1 덧셈과 뺄셈 역산' };
    },
  },
  g3s1_u3: {
    easy(rng) {
      const b = randInt(2, 9, rng);
      const q = randInt(2, 9, rng);
      return { text: `연필 ${b * q}자루를 한 묶음에 ${b}자루씩 묶으면 몇 묶음이 되나요?`, answer: q, answerType: 'number', hint: '3-1 포함제 나눗셈' };
    },
    mid(rng) {
      const b = randInt(3, 9, rng);
      const q = randInt(3, 9, rng);
      return { text: `${b} × □ = ${b * q}일 때, □는?`, answer: q, answerType: 'number', hint: '3-1 곱셈구구로 나눗셈 풀기' };
    },
    hard(rng) {
      const b = randInt(3, 8, rng);
      const q = randInt(4, 9, rng);
      const add = randInt(2, 9, rng);
      return { text: `사과 ${b * q}개를 ${b}상자에 똑같이 담은 뒤, 한 상자에 ${add}개를 더 넣으면 한 상자에 몇 개가 되나요?`, answer: q + add, answerType: 'number', hint: '나눗셈 후 덧셈' };
    },
  },
  g3s1_u4: {
    easy(rng) {
      const a = randInt(2, 9, rng) * 10;
      const b = randInt(3, 9, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '3-1 (몇십) × (몇)' };
    },
    mid(rng) {
      const a = randInt(16, 48, rng);
      const b = randInt(3, 8, rng);
      return { text: `한 반에 학생이 ${a}명씩 ${b}개 반이 있습니다. 전체 학생은 몇 명인가요?`, answer: a * b, answerType: 'number', hint: '3-1 곱셈 문장제' };
    },
    hard(rng) {
      const a = randInt(24, 58, rng);
      const b = randInt(3, 7, rng);
      const c = randInt(15, 45, rng);
      return { text: `${a} × ${b} - ${c} = ?`, answer: a * b - c, answerType: 'number', hint: '곱셈 먼저 계산 후 뺄셈' };
    },
  },
  g3s1_u5: {
    easy(rng) {
      const mm = randInt(3, 14, rng) * 10;
      return { text: `${mm}mm는 몇 cm인가요?`, answer: mm / 10, answerType: 'number', hint: '10mm = 1cm' };
    },
    mid(rng) {
      const m1 = randInt(10, 28, rng);
      const m2 = randInt(12, 29, rng);
      return { text: `${m1}분과 ${m2}분을 합하면 모두 몇 분인가요?`, answer: m1 + m2, answerType: 'number', hint: '3-1 시간의 덧셈' };
    },
    hard(rng) {
      const h = randInt(1, 3, rng);
      const m = randInt(10, 50, rng);
      return { text: `${h}시간 ${m}분은 모두 몇 분인가요?`, answer: h * 60 + m, answerType: 'number', hint: '1시간 = 60분' };
    },
  },
  g3s1_u6: {
    easy(rng) {
      const d = pick([4, 5, 6, 8, 9], rng);
      const n = randInt(2, d - 1, rng);
      return { text: `${F(n, d)}${josa(n, '은는')} ${F(1, d)}이 몇 개인 수인가요?`, answer: n, answerType: 'number', hint: '3-1 분자와 단위분수의 개수' };
    },
    mid(rng) {
      const a = randInt(1, 7, rng);
      const b = randInt(1, 9, rng);
      return { text: `1이 ${a}개, 0.1이 ${b}개인 소수는?`, answer: round(a + b / 10), answerType: 'number', hint: '3-1 소수의 자릿값' };
    },
    hard(rng) {
      const a = randInt(12, 65, rng) / 10;
      const b = randInt(11, 34, rng) / 10;
      return { text: `0.1이 ${Math.round(a * 10)}개인 수와 0.1이 ${Math.round(b * 10)}개인 수의 합은?`, answer: round(a + b), answerType: 'number', hint: '소수로 바꾸어 더하기' };
    },
  },

  // ---------------- 3학년 2학기 ----------------
  g3s2_u1: {
    easy(rng) {
      const a = randInt(2, 8, rng) * 100;
      const b = randInt(3, 9, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '3-2 (몇백) × (몇)' };
    },
    mid(rng) {
      const a = randInt(15, 45, rng);
      const b = pick([20, 30, 40, 50], rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '3-2 (두 자리 수) × (몇십)' };
    },
    hard(rng) {
      const price = randInt(12, 36, rng) * 10;
      const cnt = randInt(12, 25, rng);
      return { text: `한 개에 ${price}원인 지우개를 ${cnt}개 사면 모두 얼마인가요? (원)`, answer: price * cnt, answerType: 'number', hint: '3-2 곱셈 문장제' };
    },
  },
  g3s2_u2: {
    easy(rng) {
      const b = randInt(2, 9, rng);
      const q = randInt(2, 9, rng) * 10;
      return { text: `${b * q} ÷ ${b} = ?`, answer: q, answerType: 'number', hint: '3-2 내림이 없는 나눗셈' };
    },
    mid(rng) {
      const b = randInt(4, 9, rng);
      const q = randInt(12, 29, rng);
      return { text: `도화지 ${b * q}장을 ${b}모둠에 똑같이 나누어 주면 한 모둠당 몇 장씩 받나요?`, answer: q, answerType: 'number', hint: '3-2 나눗셈 문장제' };
    },
    hard(rng) {
      const b = randInt(4, 9, rng);
      const q = randInt(11, 28, rng);
      const r = randInt(1, b - 1, rng);
      return { text: `${b * q + r} ÷ ${b}의 나머지는 얼마인가요?`, answer: r, answerType: 'number', hint: '3-2 나눗셈의 나머지 구하기' };
    },
  },
  g3s2_u3: {
    easy(rng) {
      const r = randInt(5, 18, rng);
      return { text: `컴퍼스를 ${r}cm만큼 벌려 그린 원의 지름은 몇 cm인가요?`, answer: r * 2, answerType: 'number', hint: '벌린 길이 = 반지름' };
    },
    mid(rng) {
      const d = randInt(8, 24, rng) * 2;
      return { text: `한 변이 ${d}cm인 정사각형 안에 꼭 맞게 그린 원의 반지름은 몇 cm인가요?`, answer: d / 2, answerType: 'number', hint: '원의 지름 = 정사각형의 한 변' };
    },
    hard(rng) {
      const r1 = randInt(4, 12, rng);
      const r2 = randInt(5, 14, rng);
      return { text: `반지름이 ${r1}cm인 원과 반지름이 ${r2}cm인 원의 지름의 합은 몇 cm인가요?`, answer: (r1 + r2) * 2, answerType: 'number', hint: '두 원의 지름 각각 구해 더하기' };
    },
  },
  g3s2_u4: {
    easy(rng) {
      const d = pick([3, 4, 5, 6, 8], rng);
      const unit = randInt(3, 8, rng);
      return { text: `초콜릿 ${d * unit}개를 똑같이 ${d}묶음으로 나누면 1묶음은 몇 개인가요?`, answer: unit, answerType: 'number', hint: '전체 ÷ 분모' };
    },
    mid(rng) {
      const d = pick([3, 4, 5, 6, 7], rng);
      const w = randInt(1, 4, rng);
      const n = randInt(1, d - 1, rng);
      const imp = w * d + n;
      return { text: `가분수 ${F(imp, d)}${josa(imp, '을를')} 대분수로 고쳤을 때, 자연수 부분은 얼마인가요?`, answer: w, answerType: 'number', hint: '분자 ÷ 분모의 몫' };
    },
    hard(rng) {
      const d = pick([4, 5, 6, 8], rng);
      const used = randInt(1, d - 2, rng);
      const unit = randInt(3, 7, rng);
      const total = d * unit;
      return { text: `리본 ${total}cm 중 ${F(used, d)}${josa(used, '을를')} 사용했습니다. 남은 리본은 몇 cm인가요?`, answer: (d - used) * unit, answerType: 'number', hint: '남은 분수만큼 구하기' };
    },
  },
  g3s2_u5: {
    easy(rng) {
      const l = randInt(3, 9, rng);
      return { text: `${l * 1000}mL는 몇 L인가요?`, answer: l, answerType: 'number', hint: '1000mL = 1L' };
    },
    mid(rng) {
      const l1 = randInt(1, 4, rng);
      const ml1 = randInt(200, 600, rng);
      const l2 = randInt(1, 3, rng);
      const ml2 = randInt(200, 600, rng);
      return { text: `${l1}L ${ml1}mL + ${l2}L ${ml2}mL는 모두 몇 mL인가요?`, answer: (l1 + l2) * 1000 + ml1 + ml2, answerType: 'number', hint: 'mL로 바꾸어 더하기' };
    },
    hard(rng) {
      const totalKg = randInt(3, 6, rng);
      const subG = randInt(400, 950, rng);
      return { text: `${totalKg}kg에서 ${subG}g을 덜어내면 몇 g이 남나요?`, answer: totalKg * 1000 - subG, answerType: 'number', hint: '1kg = 1000g으로 바꾸어 빼기' };
    },
  },

  // ---------------- 4학년 1학기 ----------------
  g4s1_u1: {
    easy(rng) {
      const a = randInt(2, 9, rng);
      const b = randInt(1, 9, rng);
      return { text: `10000이 ${a}개, 100이 ${b}개인 수는?`, answer: a * 10000 + b * 100, answerType: 'number', hint: '4-1 자릿값' };
    },
    mid(rng) {
      const a = randInt(15, 75, rng);
      const b = randInt(12, 45, rng);
      return { text: `${a}만 + ${b}만은 몇 만인가요? (숫자만)`, answer: a + b, answerType: 'number', hint: '4-1 만 단위 덧셈' };
    },
    hard(rng) {
      const a = randInt(2, 9, rng);
      return { text: `${a}억은 1000만이 몇 개인 수인가요?`, answer: a * 10, answerType: 'number', hint: '1억 = 1000만 × 10' };
    },
  },
  g4s1_u2: {
    easy(rng) {
      const a = randInt(25, 65, rng);
      return { text: `직각삼각형에서 직각(90°)이 아닌 한 각이 ${a}°일 때, 나머지 한 각은 몇 도인가요?`, answer: 90 - a, answerType: 'number', hint: '90° - 한 예각' };
    },
    mid(rng) {
      const a = randInt(35, 115, rng);
      const b = randInt(20, 55, rng);
      return { text: `두 각 ${a}°와 ${b}°의 합은 몇 도인가요?`, answer: a + b, answerType: 'number', hint: '각도의 합' };
    },
    hard(rng) {
      const a = randInt(40, 75, rng);
      const b = randInt(45, 75, rng);
      return { text: `삼각형의 두 각이 ${a}°, ${b}°일 때, 나머지 한 각의 외각(180° - 내각)은 몇 도인가요?`, answer: a + b, answerType: 'number', hint: '삼각형의 한 외각 = 이웃하지 않은 두 내각의 합' };
    },
  },
  g4s1_u3: {
    easy(rng) {
      const b = pick([20, 30, 40, 50], rng);
      const q = randInt(4, 15, rng);
      return { text: `${b * q} ÷ ${b} = ?`, answer: q, answerType: 'number', hint: '4-1 몇십으로 나누기' };
    },
    mid(rng) {
      const a = randInt(115, 295, rng);
      const b = randInt(12, 24, rng);
      return { text: `${a} × ${b} = ?`, answer: a * b, answerType: 'number', hint: '4-1 (세 자리 수) × (두 자리 수)' };
    },
    hard(rng) {
      const perBox = randInt(14, 28, rng);
      const boxes = randInt(12, 26, rng);
      return { text: `공책 ${perBox * boxes}권을 한 상자에 ${perBox}권씩 포장하면 몇 상자가 되나요?`, answer: boxes, answerType: 'number', hint: '4-1 두 자리 수 나눗셈 활용' };
    },
  },
  g4s1_u6: {
    easy(rng) {
      const start = randInt(60, 120, rng);
      const diff = randInt(5, 13, rng);
      return { text: `규칙: ${start}, ${start - diff}, ${start - diff * 2}, ${start - diff * 3}, □ — □는?`, answer: start - diff * 4, answerType: 'number', hint: '일정하게 작아지는 규칙' };
    },
    mid(rng) {
      const n = randInt(5, 11, rng);
      return { text: `1, 4, 9, 16, 25, ... 규칙에서 ${n}번째 수는 얼마인가요?`, answer: n * n, answerType: 'number', hint: '제곱수 규칙 (n × n)' };
    },
    hard(rng) {
      const k = randInt(4, 9, rng);
      return { text: `바둑돌을 1단계 3개, 2단계 6개, 3단계 9개, ... 로 놓을 때 ${k}단계 바둑돌은 몇 개인가요?`, answer: k * 3, answerType: 'number', hint: '단계 × 3 규칙' };
    },
  },

  // ---------------- 4학년 2학기 ----------------
  g4s2_u1: {
    easy(rng) {
      const d = pick([5, 6, 7, 8, 9, 10], rng);
      const b = randInt(1, d - 3, rng);
      const a = randInt(b + 1, d - 1, rng);
      return { text: `${F(a, d)} - ${F(b, d)} = ?`, answer: (a - b) / d, answerType: 'fraction', hint: '4-2 분모가 같은 진분수 뺄셈' };
    },
    mid(rng) {
      const d = pick([4, 5, 6, 7, 8], rng);
      const w = randInt(2, 5, rng);
      const n = randInt(1, d - 1, rng);
      return { text: `${w} - ${F(n, d)} = ?`, answer: w - n / d, answerType: 'fraction', hint: '4-2 자연수 - 진분수' };
    },
    hard(rng) {
      const d = pick([5, 6, 7, 8, 9], rng);
      const w = randInt(1, 3, rng);
      const n1 = randInt(1, d - 1, rng);
      const n2 = randInt(1, d - 1, rng);
      return { text: `${MF(w, n1, d)} + ${F(n2, d)} = ?`, answer: w + (n1 + n2) / d, answerType: 'fraction', hint: '4-2 대분수 + 진분수' };
    },
  },
  g4s2_u2: {
    easy(rng) {
      const peri = randInt(5, 16, rng) * 3;
      return { text: `둘레가 ${peri}cm인 정삼각형의 한 변의 길이는 몇 cm인가요?`, answer: peri / 3, answerType: 'number', hint: '둘레 ÷ 3' };
    },
    mid(rng) {
      const baseAngle = randInt(35, 78, rng);
      return { text: `이등변삼각형에서 크기가 같은 두 각이 각각 ${baseAngle}°일 때, 나머지 한 각은 몇 도인가요?`, answer: 180 - baseAngle * 2, answerType: 'number', hint: '180° - (밑각 × 2)' };
    },
    hard(rng) {
      const base = randInt(6, 16, rng);
      const eq = randInt(7, 18, rng);
      const peri = base + eq * 2;
      return { text: `둘레가 ${peri}cm인 이등변삼각형에서 길이가 다른 한 변이 ${base}cm일 때, 길이가 같은 변 하나는 몇 cm인가요?`, answer: eq, answerType: 'number', hint: '(둘레 - 밑변) ÷ 2' };
    },
  },
  g4s2_u3: {
    easy(rng) {
      const b = randInt(12, 48, rng) / 10;
      const diff = randInt(11, 52, rng) / 10;
      return { text: `${round(b + diff, 1).toFixed(1)} - ${b.toFixed(1)} = ?`, answer: round(diff), answerType: 'number', hint: '4-2 소수 한 자리 뺄셈' };
    },
    mid(rng) {
      const a = randInt(15, 75, rng) / 10;
      const b = randInt(112, 388, rng) / 100;
      return { text: `${a.toFixed(1)} + ${b.toFixed(2)} = ?`, answer: round(a + b), answerType: 'number', hint: '4-2 소수점 자리 맞추어 덧셈' };
    },
    hard(rng) {
      const whole = randInt(4, 9, rng);
      const b = randInt(115, (whole - 1) * 100 - 15, rng) / 100;
      return { text: `${whole} - ${b.toFixed(2)} = ?`, answer: round(whole - b), answerType: 'number', hint: '4-2 자연수 - 소수 두 자리 수' };
    },
  },
  g4s2_u4: {
    easy(rng) {
      const w = randInt(6, 18, rng);
      const h = randInt(4, 15, rng);
      return { text: `가로 ${w}cm, 세로 ${h}cm인 직사각형의 둘레는 몇 cm인가요?`, answer: (w + h) * 2, answerType: 'number', hint: '(가로 + 세로) × 2' };
    },
    mid(rng) {
      const peri = randInt(6, 20, rng) * 4;
      return { text: `둘레가 ${peri}cm인 정사각형의 한 변의 길이는 몇 cm인가요?`, answer: peri / 4, answerType: 'number', hint: '둘레 ÷ 4' };
    },
    hard(rng) {
      const a = randInt(7, 19, rng);
      const b = randInt(5, 15, rng);
      const peri = (a + b) * 2;
      return { text: `둘레가 ${peri}cm인 평행사변형에서 한 변이 ${a}cm일 때, 이웃하는 다른 변은 몇 cm인가요?`, answer: b, answerType: 'number', hint: '둘레 ÷ 2 - 한 변' };
    },
  },

  // ---------------- 5학년 1학기 ----------------
  g5s1_u1: {
    easy(rng) {
      const a = randInt(12, 35, rng);
      const b = randInt(8, 25, rng);
      const c = randInt(2, 7, rng);
      return { text: `(${a} + ${b}) × ${c} = ?`, answer: (a + b) * c, answerType: 'number', hint: '5-1 괄호 먼저 계산' };
    },
    mid(rng) {
      const b = randInt(3, 9, rng);
      const q = randInt(5, 15, rng);
      const a = randInt(15, 55, rng);
      return { text: `${a} + ${b * q} ÷ ${b} = ?`, answer: a + q, answerType: 'number', hint: '5-1 나눗셈 먼저 계산' };
    },
    hard(rng) {
      const x = randInt(4, 18, rng);
      const a = randInt(3, 8, rng);
      const b = randInt(2, 7, rng);
      const c = randInt(5, Math.min(24, a * (x + b) - 1), rng); // 음수가 나오지 않게
      return { text: `${a} × (□ + ${b}) - ${c} = ${a * (x + b) - c}일 때, □는?`, answer: x, answerType: 'number', hint: '5-1 혼합계산 역산' };
    },
  },
  g5s1_u2: {
    easy(rng) {
      const g = pick([3, 4, 5, 6, 7, 8, 9, 10], rng);
      const [m1, m2] = pick(COPRIME_PAIRS.slice(0, 6), rng);
      return { text: `${g * m1}${josa(g * m1, '과와')} ${g * m2}의 최대공약수는?`, answer: g, answerType: 'number', hint: '5-1 최대공약수' };
    },
    mid(rng) {
      const g = pick([6, 8, 10, 12, 15, 16, 18, 20, 24], rng);
      const [m1, m2] = pick([[2, 3], [3, 4], [2, 5], [3, 5]], rng);
      let cnt = 0;
      for (let i = 1; i <= g; i++) if (g % i === 0) cnt++;
      return { text: `${g * m1}${josa(g * m1, '과와')} ${g * m2}의 공약수는 모두 몇 개인가요?`, answer: cnt, answerType: 'number', hint: '공약수 개수 = 최대공약수의 약수 개수' };
    },
    hard(rng) {
      const g = pick([2, 3, 4, 5], rng);
      const [m1, m2] = pick([[2, 3], [3, 4], [2, 5], [3, 5]], rng);
      const w = g * m1;
      const h = g * m2;
      return {
        text: `가로 ${w}cm, 세로 ${h}cm인 직사각형 타일을 붙여 가장 작은 정사각형을 만들 때, 한 변의 길이는 몇 cm인가요?`,
        answer: lcm(w, h),
        answerType: 'number',
        hint: '5-1 최소공배수 도형 활용',
      };
    },
  },
  g5s1_u3: {
    easy(rng) {
      const diff = randInt(3, 14, rng);
      const x = randInt(8, 25, rng);
      return { text: `형은 동생보다 ${diff}살 많습니다. 동생이 ${x}살일 때 형은 몇 살인가요?`, answer: x + diff, answerType: 'number', hint: '5-1 덧셈 대응 관계' };
    },
    mid(rng) {
      const k = randInt(4, 9, rng);
      const x = randInt(5, 18, rng);
      return { text: `자동차 1대에 바퀴가 4개 있습니다. 자동차 ${x}대와 오토바이 ${k}대(바퀴 2개)의 바퀴는 모두 몇 개인가요?`, answer: x * 4 + k * 2, answerType: 'number', hint: '대응 관계 활용' };
    },
    hard(rng) {
      const a = randInt(2, 6, rng);
      const x = randInt(6, 18, rng);
      const b = randInt(4, Math.min(15, a * x - 1), rng); // 음수가 나오지 않게
      return { text: `대응 관계가 「△ = ○ × ${a} - ${b}」일 때, △가 ${x * a - b}이면 ○은 얼마인가요?`, answer: x, answerType: 'number', hint: '대응 관계 역산' };
    },
  },
  g5s1_u5: {
    easy(rng) {
      const pairs = [[2, 4], [3, 6], [4, 8], [5, 10], [2, 6]];
      const [d1, d2] = pick(pairs, rng);
      const n1 = randInt(1, d1 - 1, rng);
      let n2 = randInt(1, d2 - 1, rng);
      if (n1 * d2 === n2 * d1) {
        n2 = n2 < d2 - 1 ? n2 + 1 : n2 - 1;
      }
      if (n1 * d2 > n2 * d1) {
        return { text: `${F(n1, d1)} - ${F(n2, d2)} = ?`, answer: n1 / d1 - n2 / d2, answerType: 'fraction', hint: '5-1 통분하여 뺄셈' };
      }
      return { text: `${F(n2, d2)} - ${F(n1, d1)} = ?`, answer: n2 / d2 - n1 / d1, answerType: 'fraction', hint: '5-1 통분하여 뺄셈' };
    },
    mid(rng) {
      const pairs = [[2, 3], [3, 4], [2, 5], [3, 5], [4, 5]];
      const [d1, d2] = pick(pairs, rng);
      const w1 = randInt(1, 3, rng);
      const w2 = randInt(1, 2, rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      return { text: `${MF(w1, n1, d1)} + ${MF(w2, n2, d2)} = ?`, answer: w1 + w2 + n1 / d1 + n2 / d2, answerType: 'fraction', hint: '5-1 이분모 대분수 덧셈' };
    },
    hard(rng) {
      const pairs = [[2, 3], [3, 4], [3, 5], [4, 6]];
      const [d1, d2] = pick(pairs, rng);
      const n1 = randInt(1, d1 - 1, rng);
      const n2 = randInt(1, d2 - 1, rng);
      return { text: `물통에 물이 ${MF(1, n1, d1)}L 들어 있습니다. ${F(n2, d2)}L를 마셨다면 남은 물은 몇 L인가요?`, answer: 1 + n1 / d1 - n2 / d2, answerType: 'fraction', hint: '5-1 분수 뺄셈 문장제' };
    },
  },
  g5s1_u6: {
    easy(rng) {
      const b = randInt(6, 18, rng);
      const h = randInt(4, 15, rng);
      return { text: `밑변 ${b}cm, 높이 ${h}cm인 평행사변형의 넓이는? (cm²)`, answer: b * h, answerType: 'number', hint: '밑변 × 높이' };
    },
    mid(rng) {
      const w = randInt(6, 16, rng);
      const h = randInt(5, 14, rng);
      return { text: `넓이가 ${w * h}cm²이고 가로가 ${w}cm인 직사각형의 세로는 몇 cm인가요?`, answer: h, answerType: 'number', hint: '넓이 ÷ 가로' };
    },
    hard(rng) {
      const b = randInt(4, 12, rng) * 2;
      const h = randInt(5, 15, rng);
      const area = (b * h) / 2;
      return { text: `넓이가 ${area}cm²이고 밑변이 ${b}cm인 삼각형의 높이는 몇 cm인가요?`, answer: h, answerType: 'number', hint: '넓이 × 2 ÷ 밑변' };
    },
  },

  // ---------------- 5학년 2학기 ----------------
  g5s2_u1: {
    easy(rng) {
      const n = randInt(121, 889, rng);
      const ans = Math.round(n / 10) * 10;
      return { text: `${n}${josa(n, '을를')} 반올림하여 십의 자리까지 나타내면?`, answer: ans, answerType: 'number', hint: '5-2 반올림' };
    },
    mid(rng) {
      const base = randInt(12, 85, rng) * 100;
      const rem = randInt(11, 95, rng);
      return { text: `${base + rem}${josa(base + rem, '을를')} 버림하여 백의 자리까지 나타내면?`, answer: base, answerType: 'number', hint: '5-2 백의 자리까지 버림' };
    },
    hard(rng) {
      const base = randInt(11, 75, rng) * 100;
      const rem = randInt(1, 99, rng);
      return { text: `구슬 ${base + rem}개를 한 상자에 100개까지 담을 수 있습니다. 구슬을 모두 담으려면 상자는 적어도 몇 개 필요한가요?`, answer: base / 100 + 1, answerType: 'number', hint: '5-2 올림 활용' };
    },
  },
  g5s2_u2: {
    easy(rng) {
      const [n, d] = pickProperReduced([3, 4, 5, 6, 8], rng);
      const k = randInt(2, 9, rng);
      return { text: `${k} × ${F(n, d)} = ?`, answer: (k * n) / d, answerType: 'fraction', hint: '5-2 자연수 × 분수' };
    },
    mid(rng) {
      const w = randInt(1, 3, rng);
      const [n, d] = pickProperReduced([3, 4, 5, 6], rng);
      const k = randInt(2, 5, rng);
      return { text: `${MF(w, n, d)} × ${k} = ?`, answer: ((w * d + n) * k) / d, answerType: 'fraction', hint: '5-2 대분수 × 자연수' };
    },
    hard(rng) {
      const [n1, d1] = pickProperReduced([2, 3, 4, 5], rng);
      const [n2, d2] = pickProperReduced([2, 3, 4, 6], rng);
      const k = randInt(2, 5, rng);
      return { text: `(${F(n1, d1)} + ${F(n2, d2)}) × ${k} = ?`, answer: (n1 / d1 + n2 / d2) * k, answerType: 'fraction', hint: '괄호 먼저 통분 후 곱셈' };
    },
  },
  g5s2_u4: {
    easy(rng) {
      const a = randInt(12, 85, rng) / 100;
      const k = randInt(2, 9, rng);
      return { text: `${a.toFixed(2)} × ${k} = ?`, answer: round(a * k), answerType: 'number', hint: '5-2 소수 두 자리 × 자연수' };
    },
    mid(rng) {
      const a = randInt(12, 35, rng) / 10;
      const b = randInt(4, 15, rng) / 10;
      const c = randInt(2, 5, rng);
      return { text: `(${a.toFixed(1)} + ${b.toFixed(1)}) × ${c} = ?`, answer: round((a + b) * c), answerType: 'number', hint: '5-2 소수 혼합 계산' };
    },
    hard(rng) {
      const w = randInt(14, 48, rng) / 10;
      const h = randInt(12, 36, rng) / 10;
      return { text: `가로 ${w.toFixed(1)}m, 세로 ${h.toFixed(1)}m인 꽃밭의 넓이는 몇 m²인가요?`, answer: round(w * h), answerType: 'number', hint: '5-2 소수의 곱셈 넓이 활용' };
    },
  },
  g5s2_u6: {
    easy(rng) {
      const n = randInt(4, 8, rng);
      const avg = randInt(70, 94, rng);
      return { text: `${n}명의 수학 점수 평균이 ${avg}점일 때, ${n}명의 점수 합계는 몇 점인가요?`, answer: n * avg, answerType: 'number', hint: '합계 = 평균 × 개수' };
    },
    mid(rng) {
      const avg = randInt(20, 80, rng);
      const d1 = randInt(2, 10, rng);
      const d2 = randInt(1, 8, rng);
      return { text: `네 수 ${avg - d1}, ${avg + d1}, ${avg - d2}, ${avg + d2}의 평균은?`, answer: avg, answerType: 'number', hint: '네 수의 합 ÷ 4' };
    },
    hard(rng) {
      const n1 = pick([2, 3, 4], rng);
      const n2 = pick([2, 3, 4, 6], rng);
      const overall = randInt(74, 88, rng);
      const delta = randInt(1, Math.min(5, Math.floor((100 - overall) / n1)), rng); // 평균이 100점을 넘지 않게
      const a1 = overall - delta * n2;
      const a2 = overall + delta * n1;
      return {
        text: `1모둠 ${n1}명 평균이 ${a1}점, 2모둠 ${n2}명 평균이 ${a2}점일 때, 전체 평균은 몇 점인가요?`,
        answer: overall,
        answerType: 'number',
        hint: '전체 총점 ÷ 전체 인원',
      };
    },
  },

  // ---------------- 6학년 1학기 ----------------
  g6s1_u1: {
    easy(rng) {
      const d = pick([4, 5, 6, 7, 8], rng);
      const k = randInt(2, 4, rng);
      const n = k * randInt(1, 3, rng);
      if (n % d === 0) {
        return { text: `${F(3, 5)} ÷ 3 = ?`, answer: 1 / 5, answerType: 'fraction', hint: '분자를 자연수로 나누기' };
      }
      return { text: `${F(n, d)} ÷ ${k} = ?`, answer: n / (d * k), answerType: 'fraction', hint: '6-1 분수 ÷ 자연수' };
    },
    mid(rng) {
      const [n, d] = pickProperReduced([3, 4, 5, 6, 8], rng);
      const k = randInt(2, 5, rng);
      return { text: `끈 ${F(n, d)}m를 ${k}도막으로 똑같이 자르면 한 도막은 몇 m인가요?`, answer: n / (d * k), answerType: 'fraction', hint: '6-1 분수 ÷ 자연수 문장제' };
    },
    hard(rng) {
      const w = randInt(1, 3, rng);
      const [n, d] = pickProperReduced([3, 4, 5, 6], rng);
      const k = randInt(2, 4, rng);
      return { text: `주스 ${MF(w, n, d)}L를 ${k}명이 똑같이 나누어 마시면 한 명이 몇 L씩 마시나요?`, answer: (w * d + n) / (d * k), answerType: 'fraction', hint: '6-1 대분수 ÷ 자연수 문장제' };
    },
  },
  g6s1_u2: {
    easy(rng) {
      const n = pick([3, 4, 5, 6, 7, 8], rng);
      const names = { 3: '삼', 4: '사', 5: '오', 6: '육', 7: '칠', 8: '팔' };
      return { text: `${names[n]}각뿔의 면은 모두 몇 개인가요?`, answer: n + 1, answerType: 'number', hint: '각뿔의 면 = 밑면의 변의 수 + 1' };
    },
    mid(rng) {
      const n = pick([4, 5, 6, 7, 8], rng);
      return { text: `모서리가 ${n * 3}개인 각기둥의 밑면은 몇 각형인가요? (숫자만)`, answer: n, answerType: 'number', hint: '모서리 수 ÷ 3' };
    },
    hard(rng) {
      const n = pick([3, 4, 5, 6, 7, 8], rng);
      const names = { 3: '삼', 4: '사', 5: '오', 6: '육', 7: '칠', 8: '팔' };
      return { text: `${names[n]}각기둥의 꼭짓점 수와 모서리 수의 합은 얼마인가요?`, answer: n * 2 + n * 3, answerType: 'number', hint: '꼭짓점(2n) + 모서리(3n)' };
    },
  },
  g6s1_u3: {
    easy(rng) {
      const b = pick([2, 4, 5], rng);
      const q = randInt(2, 9, rng) / 10;
      return { text: `${round(b * q, 2)} ÷ ${b} = ?`, answer: round(q), answerType: 'number', hint: '6-1 몫이 1보다 작은 소수 나눗셈' };
    },
    mid(rng) {
      const b = pick([4, 5, 6, 8], rng);
      const q = randInt(12, 38, rng) / 10;
      return { text: `철사 ${round(b * q, 2)}m를 ${b}도막으로 똑같이 자르면 한 도막은 몇 m인가요?`, answer: round(q), answerType: 'number', hint: '6-1 소수 ÷ 자연수 문장제' };
    },
    hard(rng) {
      const b = pick([4, 5, 8], rng);
      const a = randInt(1, 9, rng) * b + pick([1, 2, 3], rng);
      const q = round(a / b, 4);
      if (String(q).split('.')[1]?.length > 3) {
        return { text: `7 ÷ 4 = ? (소수로)`, answer: 1.75, answerType: 'number', hint: '자연수 ÷ 자연수를 소수로' };
      }
      return { text: `${a} ÷ ${b} = ? (소수로)`, answer: q, answerType: 'number', hint: '6-1 자연수 ÷ 자연수의 몫을 소수로' };
    },
  },
  g6s1_u4: {
    easy(rng) {
      const b = pick([2, 4, 5, 10, 20], rng);
      let a = randInt(1, b * 2 - 1, rng);
      if (a === b) a = Math.max(1, a - 1);
      return { text: `${a} : ${b}의 비율을 소수로 나타내면?`, answer: round(a / b), answerType: 'number', hint: '비율 = 비교하는 양 ÷ 기준량' };
    },
    mid(rng) {
      const total = pick([200, 300, 400, 500], rng);
      const pct = pick([10, 15, 20, 25], rng);
      return { text: `진하기 ${pct}% 소금물 ${total}g에 들어있는 소금은 몇 g인가요?`, answer: (total * pct) / 100, answerType: 'number', hint: '소금 = 소금물 × 진하기/100' };
    },
    hard(rng) {
      const v1 = randInt(4, 10, rng) * 5;
      const v2 = randInt(4, 10, rng) * 5;
      const t = randInt(2, 6, rng);
      const dist = (v1 + v2) * t;
      return { text: `${dist}km 떨어진 두 지점에서 시속 ${v1}km와 시속 ${v2}km로 마주 보고 출발하면 몇 시간 뒤에 만나나요?`, answer: t, answerType: 'number', hint: '시간 = 거리 ÷ (두 속력의 합)' };
    },
  },
  g6s1_u6: {
    easy(rng) {
      const s = randInt(3, 9, rng);
      return { text: `한 모서리가 ${s}cm인 정육면체의 겉넓이는? (cm²)`, answer: s * s * 6, answerType: 'number', hint: '한 면의 넓이 × 6' };
    },
    mid(rng) {
      const a = randInt(4, 9, rng);
      const b = randInt(3, 8, rng);
      const c = randInt(3, 7, rng);
      return { text: `부피가 ${a * b * c}cm³이고 가로 ${a}cm, 세로 ${b}cm인 직육면체의 높이는 몇 cm인가요?`, answer: c, answerType: 'number', hint: '부피 ÷ (가로 × 세로)' };
    },
    hard(rng) {
      const s = randInt(2, 5, rng);
      return { text: `한 모서리가 ${s}m인 정육면체의 부피는 몇 m³인가요?`, answer: s ** 3, answerType: 'number', hint: '6-1 m³ 부피 계산' };
    },
  },

  // ---------------- 6학년 2학기 ----------------
  g6s2_u1: {
    easy(rng) {
      const d = pick([4, 5, 6, 7, 8], rng);
      const k = randInt(2, 5, rng);
      return { text: `${k} ÷ ${F(1, d)} = ?`, answer: k * d, answerType: 'fraction', hint: '6-2 자연수 ÷ 단위분수 (자연수 칸에만 입력!)' };
    },
    mid(rng) {
      const [n, d] = pickProperReduced([3, 4, 5, 6, 8], rng);
      const k = randInt(2, 6, rng);
      return { text: `${k} ÷ ${F(n, d)} = ?`, answer: (k * d) / n, answerType: 'fraction', hint: '6-2 자연수 ÷ 분수' };
    },
    hard(rng) {
      const [n1, d1] = pickProperReduced([3, 4, 5, 6], rng);
      const [n2, d2] = pickProperReduced([2, 3, 4, 5], rng);
      return { text: `넓이가 ${F(n1, d1)}m²이고 가로가 ${F(n2, d2)}m인 직사각형의 세로는 몇 m인가요?`, answer: (n1 * d2) / (d1 * n2), answerType: 'fraction', hint: '세로 = 넓이 ÷ 가로' };
    },
  },
  g6s2_u2: {
    easy(rng) {
      const b = pick([0.3, 0.5, 0.7, 0.9], rng);
      const q = randInt(4, 15, rng);
      return { text: `${round(b * q, 2)} ÷ ${b} = ?`, answer: q, answerType: 'number', hint: '소수점을 똑같이 옮겨 나누기' };
    },
    mid(rng) {
      const b = pick([0.25, 0.5, 0.75, 1.25], rng);
      const q = randInt(4, 16, rng);
      return { text: `${round(b * q, 2)} ÷ ${b} = ?`, answer: q, answerType: 'number', hint: '6-2 소수 두 자리 나눗셈' };
    },
    hard(rng) {
      const w = pick([1.2, 1.5, 2.4, 2.5], rng);
      const h = randInt(3, 14, rng) / 2;
      return { text: `넓이가 ${round(w * h, 2)}cm²이고 가로가 ${w}cm인 직사각형의 세로는 몇 cm인가요?`, answer: round(h), answerType: 'number', hint: '6-2 소수 나눗셈 넓이 활용' };
    },
  },
  g6s2_u4: {
    easy(rng) {
      const [a, b] = pick(COPRIME_PAIRS, rng);
      const k = randInt(3, 9, rng);
      return { text: `비례식 ${a} : ${b} = □ : ${b * k} 에서 □는?`, answer: a * k, answerType: 'number', hint: '외항의 곱 = 내항의 곱' };
    },
    mid(rng) {
      const [a, b] = pick([[2, 3], [3, 5], [3, 4], [4, 5], [2, 5]], rng);
      const unit = randInt(5, 14, rng);
      const total = (a + b) * unit;
      return { text: `끈 ${total}cm를 ${a} : ${b}${josa(b, '으로')} 나누어 가질 때, 더 긴 끈의 길이는 몇 cm인가요?`, answer: Math.max(a, b) * unit, answerType: 'number', hint: '6-2 비례배분' };
    },
    hard(rng) {
      const [a, b] = pick([[2, 3], [3, 4], [2, 5], [3, 5]], rng);
      const k = randInt(4, 12, rng);
      return { text: `가로와 세로의 비가 ${a} : ${b}인 직사각형에서 가로가 ${a * k}cm일 때, 세로는 몇 cm인가요?`, answer: b * k, answerType: 'number', hint: '6-2 비례식 활용' };
    },
  },
  g6s2_u5: {
    easy(rng) {
      const r = randInt(3, 12, rng);
      return { text: `반지름이 ${r}cm인 원의 원주(둘레)는? (원주율 3.14, cm)`, answer: round(r * 2 * 3.14), answerType: 'number', hint: '지름(반지름×2) × 3.14' };
    },
    mid(rng) {
      const d = randInt(4, 16, rng);
      return { text: `원주가 ${round(d * 3.14)}cm인 원의 지름은 몇 cm인가요? (원주율 3.14)`, answer: d, answerType: 'number', hint: '지름 = 원주 ÷ 3.14' };
    },
    hard(rng) {
      const r = randInt(2, 10, rng) * 2;
      return { text: `반지름이 ${r}cm인 반원(원의 절반)의 넓이는? (원주율 3.14, cm²)`, answer: round((r * r * 3.14) / 2), answerType: 'number', hint: '원의 넓이 ÷ 2' };
    },
  },
  g6s2_u6: {
    easy(rng) {
      const d = randInt(6, 22, rng) * 2;
      return { text: `지름이 ${d}cm인 구의 반지름은 몇 cm인가요?`, answer: d / 2, answerType: 'number', hint: '구의 반지름 = 지름 ÷ 2' };
    },
    mid(rng) {
      const d = randInt(4, 14, rng);
      return { text: `밑면의 지름이 ${d}cm인 원기둥 전개도에서 옆면의 가로는 몇 cm인가요? (원주율 3.14)`, answer: round(d * 3.14), answerType: 'number', hint: '옆면의 가로 = 밑면의 원주' };
    },
    hard(rng) {
      const r = randInt(3, 9, rng);
      const h = randInt(5, 14, rng);
      return { text: `밑면의 반지름이 ${r}cm, 높이가 ${h}cm인 원기둥을 위에서 수직으로 반 자른 단면(직사각형)의 넓이는? (cm²)`, answer: r * 2 * h, answerType: 'number', hint: '밑면의 지름 × 높이' };
    },
  },
};
