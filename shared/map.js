// Shared map geometry, lane splines, tower positions, river, and terrain height
// Used identically by Cloudflare Worker (authoritative sim) and Three.js 3D display.

export const MAP_WIDTH = 220;   // X: -110 .. 110
export const MAP_DEPTH = 136;   // Z: -68 .. 68

export const BASE_POS = {
  A: { x: -84, z: 40 },   // Bottom-left (5반 - Blue)
  B: { x: 84, z: -40 },   // Top-right (6반 - Red)
};

export const LANE_IDS = ['top', 'mid', 'bot'];

export const LANE_LABELS = {
  top: '상단 공격로',
  mid: '중앙 공격로',
  bot: '하단 공격로',
};

// Control points for Catmull-Rom splines (A base -> B base)
const LANE_CONTROL_POINTS = {
  top: [
    [-84, 40],
    [-86, 14],
    [-82, -22],
    [-68, -46],
    [-26, -50],
    [22, -48],
    [60, -45],
    [84, -40],
  ],
  mid: [
    [-84, 40],
    [-58, 28],
    [-30, 14],
    [-10, 4],
    [10, -4],
    [30, -14],
    [58, -28],
    [84, -40],
  ],
  bot: [
    [-84, 40],
    [-60, 45],
    [-22, 48],
    [26, 50],
    [68, 46],
    [82, 22],
    [86, -14],
    [84, -40],
  ],
};

// River spline running NW to SE through center
const RIVER_CONTROL_POINTS = [
  [-52, -74],
  [-34, -42],
  [-16, -18],
  [0, 0],
  [16, 18],
  [34, 42],
  [52, 74],
];

// Tower slot fractions along each lane: 0,1 belong to Team A; 2,3 belong to Team B
export const TOWER_FRACTIONS = [0.17, 0.36, 0.64, 0.83];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function buildSplineTable(controlPoints, stepsPerSeg = 32) {
  const pts = [];
  const n = controlPoints.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = controlPoints[Math.max(0, i - 1)];
    const p1 = controlPoints[i];
    const p2 = controlPoints[i + 1];
    const p3 = controlPoints[Math.min(n - 1, i + 2)];
    const segSteps = i === n - 2 ? stepsPerSeg : stepsPerSeg;
    for (let s = 0; s < segSteps; s++) {
      const t = s / segSteps;
      const x = catmullRom(p0[0], p1[0], p2[0], p3[0], t);
      const z = catmullRom(p0[1], p1[1], p2[1], p3[1], t);
      pts.push({ x, z, dist: 0 });
    }
  }
  const last = controlPoints[n - 1];
  pts.push({ x: last[0], z: last[1], dist: 0 });

  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dz = pts[i].z - pts[i - 1].z;
    acc += Math.hypot(dx, dz);
    pts[i].dist = acc;
  }

  return { pts, length: acc };
}

export const LANES = {};
for (const id of LANE_IDS) {
  LANES[id] = buildSplineTable(LANE_CONTROL_POINTS[id], 36);
}

export const RIVER = buildSplineTable(RIVER_CONTROL_POINTS, 28);

export function getLaneLength(laneId) {
  return LANES[laneId].length;
}

export function sampleSpline(table, dist) {
  const { pts, length } = table;
  const clamped = Math.max(0, Math.min(length, dist));
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].dist <= clamped) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const span = b.dist - a.dist || 1;
  const frac = (clamped - a.dist) / span;
  const x = a.x + (b.x - a.x) * frac;
  const z = a.z + (b.z - a.z) * frac;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  return {
    x,
    z,
    tx: dx / len,
    tz: dz / len,
    t: clamped / length,
    dist: clamped,
  };
}

export function sampleLane(laneId, dist) {
  return sampleSpline(LANES[laneId], dist);
}

export function sampleLaneByFrac(laneId, frac) {
  return sampleSpline(LANES[laneId], frac * LANES[laneId].length);
}

// Compute minimum squared distance from (x, z) to a polyline table
export function distToSpline(table, x, z) {
  const pts = table.pts;
  let bestSq = Infinity;
  let bestDist = 0;
  for (let i = 0; i < pts.length; i += 2) {
    const dx = x - pts[i].x;
    const dz = z - pts[i].z;
    const sq = dx * dx + dz * dz;
    if (sq < bestSq) {
      bestSq = sq;
      bestDist = pts[i].dist;
    }
  }
  return { dist: Math.sqrt(bestSq), along: bestDist };
}

export function distToNearestLane(x, z) {
  let minD = Infinity;
  let nearestLane = 'mid';
  let along = 0;
  for (const id of LANE_IDS) {
    const r = distToSpline(LANES[id], x, z);
    if (r.dist < minD) {
      minD = r.dist;
      nearestLane = id;
      along = r.along;
    }
  }
  return { dist: minD, laneId: nearestLane, along };
}

export function distToRiver(x, z) {
  return distToSpline(RIVER, x, z).dist;
}

// Deterministic pseudo-noise for terrain hills and mountain ridges
function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x, z) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    v += amp * smoothNoise(x * freq, z * freq);
    freq *= 2.05;
    amp *= 0.48;
  }
  return v;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Shared terrain height (Y) at world (x, z)
// Lanes are carved flat at Y ≈ 1.4, river bed drops to Y ≈ -2.6,
// jungle highlands and outer mountain ridges rise up to Y ≈ 12..18.
export const WATER_LEVEL = -0.55;
export const LANE_HEIGHT = 1.4;

export function getTerrainHeight(x, z) {
  const laneInfo = distToNearestLane(x, z);
  const riverD = distToRiver(x, z);
  const baseAD = Math.hypot(x - BASE_POS.A.x, z - BASE_POS.A.z);
  const baseBD = Math.hypot(x - BASE_POS.B.x, z - BASE_POS.B.z);
  const baseD = Math.min(baseAD, baseBD);

  // Rolling hills + jagged mountain peaks in jungle & perimeter
  const n1 = fbm(x * 0.022 + 3.1, z * 0.022 - 1.7);
  const n2 = fbm(x * 0.055 - 7.4, z * 0.055 + 4.2);
  let h = 1.6 + (n1 - 0.35) * 10.5 + (n2 - 0.5) * 3.2;

  // Jungle plateau ridges between lanes
  const jungleMask = smoothstep(8.5, 19.0, laneInfo.dist) * smoothstep(20.0, 32.0, baseD);
  h += jungleMask * (4.2 + n1 * 7.5);

  // Dramatic mountain rim around NORTH, WEST, and EAST backdrop;
  // keep SOUTH foreground (z > 0) a low, gentle slope so bottom-lane towers stay 100% unobstructed.
  const southFade = 1 - smoothstep(26, 46, z);
  const edgeX = smoothstep(86, 108, Math.abs(x)) * (0.35 + 0.65 * southFade);
  const edgeZNorth = smoothstep(49, 66, Math.max(0, -z));
  const rim = Math.max(edgeX, edgeZNorth);
  h += rim * (9.0 + n1 * 11.0);

  const edgeZSouth = smoothstep(56, 78, Math.max(0, z));
  h += edgeZSouth * (2.0 + n1 * 2.2);

  // Flatten lanes into smooth carved roads
  const laneBlend = smoothstep(4.2, 11.5, laneInfo.dist);
  h = LANE_HEIGHT * (1 - laneBlend) + h * laneBlend;

  // Flatten citadel plazas slightly elevated
  const baseBlend = smoothstep(14.0, 24.0, baseD);
  const baseHeight = 2.1;
  h = baseHeight * (1 - baseBlend) + h * baseBlend;

  // Carve river channel (except leave gentle bridge approaches on lanes)
  const riverCarve = 1 - smoothstep(3.8, 10.2, riverD);
  const onLane = 1 - smoothstep(3.2, 6.2, laneInfo.dist);
  const effectiveRiverCarve = riverCarve * (1 - onLane * 0.55);
  const riverBed = -2.8;
  h = h * (1 - effectiveRiverCarve) + riverBed * effectiveRiverCarve;

  // Keep lane bridges smoothly above water when crossing river
  if (onLane > 0.2 && riverD < 9.5) {
    const bridgeArch = Math.cos(Math.min(1, riverD / 9.5) * Math.PI * 0.5) * 0.9;
    h = Math.max(h, LANE_HEIGHT + bridgeArch * onLane);
  }

  return h;
}

// Precomputed tower world coordinates
export const TOWER_SPOTS = {};
for (const laneId of LANE_IDS) {
  TOWER_SPOTS[laneId] = TOWER_FRACTIONS.map((frac, idx) => {
    const s = sampleLaneByFrac(laneId, frac);
    const team = idx < 2 ? 'A' : 'B';
    // Offset slightly to the side of the road for visual clarity while still guarding the lane
    const side = laneId === 'top' ? -1 : 1;
    const nx = -s.tz * side;
    const nz = s.tx * side;
    const tx = s.x + nx * 4.6;
    const tz = s.z + nz * 4.6;
    return {
      slot: idx,
      team,
      frac,
      dist: s.dist,
      laneX: s.x,
      laneZ: s.z,
      x: tx,
      z: tz,
      y: getTerrainHeight(tx, tz),
    };
  });
}
