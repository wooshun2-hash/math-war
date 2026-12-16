// Skinned animated 3D Units: Warrior (Easy), Archer (Mid, ranged arrows), Cavalry (Hard, mounted warhorse + lance), & Golden Elite (5-streak)
// Uses KayKit Adventurers (CC0) + stylized low-poly 3D bows, quivers, lances, and animated warhorses.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LANE_IDS, TOWER_SPOTS, BASE_POS, sampleLane, getTerrainHeight } from '../../../shared/map.js';

const TEAM_TINT = {
  A: new THREE.Color(0x1f7eff),
  B: new THREE.Color(0xff2e2e),
};

const GOLD_ARMOR = new THREE.Color(0xffcf40);
const ARCHER_TINT = {
  A: new THREE.Color(0x38bdf8), // bright sky-cyan ranger accent
  B: new THREE.Color(0xfb7185), // bright crimson-rose ranger accent
};

function buildSharedUnitMaterials(knightGltf) {
  let baseMat = null;
  knightGltf.scene.traverse((obj) => {
    if (!baseMat && obj.isMesh && obj.material) {
      baseMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    }
  });
  const make = (team, kind) => {
    const c = new THREE.MeshLambertMaterial({
      map: baseMat?.map || null,
    });
    if (kind === 'elite') {
      c.color.copy(GOLD_ARMOR);
      // Warm gold emissive for both teams so Blue's blue emissive doesn't cancel gold into dull gray-green!
      c.emissive = GOLD_ARMOR.clone().multiplyScalar(0.42);
    } else if (kind === 'archer') {
      c.color.setHex(0xffffff).lerp(ARCHER_TINT[team], 0.58);
      c.emissive = ARCHER_TINT[team].clone().multiplyScalar(0.18);
    } else if (kind === 'cavalry') {
      c.color.setHex(0xffffff).lerp(TEAM_TINT[team], 0.52).lerp(GOLD_ARMOR, 0.22);
      c.emissive = TEAM_TINT[team].clone().multiplyScalar(0.24);
    } else {
      c.color.setHex(0xffffff).lerp(TEAM_TINT[team], 0.68);
      c.emissive = TEAM_TINT[team].clone().multiplyScalar(0.2);
    }
    return c;
  };
  return {
    A_warrior: make('A', 'warrior'),
    A_archer: make('A', 'archer'),
    A_cavalry: make('A', 'cavalry'),
    A_elite: make('A', 'elite'),
    B_warrior: make('B', 'warrior'),
    B_archer: make('B', 'archer'),
    B_cavalry: make('B', 'cavalry'),
    B_elite: make('B', 'elite'),
    wood: new THREE.MeshLambertMaterial({ color: 0x7c4a1d }),
    string: new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
    steel: new THREE.MeshLambertMaterial({ color: 0xdbeafe, emissive: 0x1e293b }),
    horseA: new THREE.MeshLambertMaterial({ color: 0xe6dcc8 }), // pale warhorse for Blue
    horseB: new THREE.MeshLambertMaterial({ color: 0x5c3a24 }), // dark bay warhorse for Red
    mane: new THREE.MeshLambertMaterial({ color: 0x2b1b12 }),
    bardingA: new THREE.MeshLambertMaterial({ color: 0x1d6fe8, emissive: 0x0a2558 }),
    bardingB: new THREE.MeshLambertMaterial({ color: 0xd92626, emissive: 0x4d0a0a }),
    pennantA: new THREE.MeshLambertMaterial({ color: 0x1d6fe8, emissive: 0x0a2558, side: THREE.DoubleSide }),
    pennantB: new THREE.MeshLambertMaterial({ color: 0xd92626, emissive: 0x4d0a0a, side: THREE.DoubleSide }),
    goldTrim: new THREE.MeshLambertMaterial({ color: 0xfacc15, emissive: 0x6b4f00 }),
  };
}

// Shared lightweight low-poly geometries for props & warhorse
const SHARED_RING_GEO = new THREE.RingGeometry(0.42, 0.72, 12);
const SHARED_CAV_RING_GEO = new THREE.RingGeometry(0.68, 1.02, 14);
const SHARED_PLUME_GEO = new THREE.ConeGeometry(0.28, 1.05, 6);

// Archer bow & quiver
const BOW_ARC_GEO = new THREE.TorusGeometry(0.58, 0.055, 5, 12, Math.PI * 1.15);
const BOW_STR_GEO = new THREE.CylinderGeometry(0.015, 0.015, 1.08, 4);
const QUIVER_GEO = new THREE.CylinderGeometry(0.14, 0.11, 0.68, 6);
const HOOD_GEO = new THREE.ConeGeometry(0.36, 0.42, 6);

// Cavalry warhorse & lance (merge static body+neck+head into 1 draw call!)
const _hBody = new THREE.BoxGeometry(0.66, 0.56, 1.48);
_hBody.translate(0, 0.88, 0);
const _hNeck = new THREE.BoxGeometry(0.34, 0.64, 0.42);
_hNeck.rotateX(0.42);
_hNeck.translate(0, 1.32, 0.62);
const _hHead = new THREE.BoxGeometry(0.30, 0.30, 0.62);
_hHead.rotateX(0.25);
_hHead.translate(0, 1.56, 0.90);
const HORSE_MERGED_BODY_GEO = mergeGeometries([_hBody, _hNeck, _hHead]);
_hBody.dispose();
_hNeck.dispose();
_hHead.dispose();

const HORSE_BARDING_GEO = new THREE.BoxGeometry(0.74, 0.44, 1.12);
const HORSE_LEG_GEO = new THREE.BoxGeometry(0.16, 0.66, 0.18);
const HORSE_TAIL_GEO = new THREE.BoxGeometry(0.12, 0.52, 0.14);
const LANCE_SHAFT_GEO = new THREE.CylinderGeometry(0.045, 0.075, 2.75, 6);
const LANCE_TIP_GEO = new THREE.ConeGeometry(0.11, 0.42, 5);
const PENNANT_GEO = new THREE.PlaneGeometry(0.48, 0.24);

function attachArcherGear(root, team, sharedMats) {
  // Longbow held on front-left
  const bowGroup = new THREE.Group();
  bowGroup.position.set(0.42, 1.18, 0.48);
  bowGroup.rotation.y = Math.PI / 2;

  const arc = new THREE.Mesh(BOW_ARC_GEO, sharedMats.wood);
  arc.rotation.z = -Math.PI * 0.575;
  bowGroup.add(arc);

  const str = new THREE.Mesh(BOW_STR_GEO, sharedMats.string);
  str.position.x = -0.14;
  bowGroup.add(str);
  root.add(bowGroup);

  // Back quiver
  const quiver = new THREE.Mesh(QUIVER_GEO, sharedMats.wood);
  quiver.position.set(-0.18, 1.25, -0.34);
  quiver.rotation.z = 0.35;
  quiver.rotation.x = -0.18;
  root.add(quiver);

  // Pointed ranger cap/hood accent
  const hood = new THREE.Mesh(HOOD_GEO, team === 'A' ? sharedMats.bardingA : sharedMats.bardingB);
  hood.position.set(0, 2.08, -0.05);
  hood.rotation.x = -0.22;
  root.add(hood);
}

function createWarhorseMount(team, sharedMats) {
  const horse = new THREE.Group();
  const bodyMat = team === 'A' ? sharedMats.horseA : sharedMats.horseB;
  const bardMat = team === 'A' ? sharedMats.bardingA : sharedMats.bardingB;

  const body = new THREE.Mesh(HORSE_MERGED_BODY_GEO, bodyMat);
  horse.add(body);

  // Armored caparison / saddle cloth
  const barding = new THREE.Mesh(HORSE_BARDING_GEO, bardMat);
  barding.position.set(0, 0.90, -0.02);
  horse.add(barding);

  const tail = new THREE.Mesh(HORSE_TAIL_GEO, sharedMats.mane);
  tail.position.set(0, 0.82, -0.82);
  tail.rotation.x = -0.45;
  horse.add(tail);

  // 4 animated legs (pivoted at hip/shoulder)
  const legSpecs = [
    [-0.22, 0.62, 0.50, 0],
    [0.22, 0.62, 0.50, Math.PI],
    [-0.22, 0.62, -0.50, Math.PI],
    [0.22, 0.62, -0.50, 0],
  ];
  const legs = legSpecs.map(([lx, ly, lz, phase]) => {
    const pivot = new THREE.Group();
    pivot.position.set(lx, ly, lz);
    const mesh = new THREE.Mesh(HORSE_LEG_GEO, bodyMat);
    mesh.position.y = -0.30;
    pivot.add(mesh);
    horse.add(pivot);
    return { pivot, phase };
  });

  // Jousting lance with team pennant
  const lanceGroup = new THREE.Group();
  lanceGroup.position.set(0.46, 1.68, 0.45);
  lanceGroup.rotation.x = Math.PI * 0.44;
  const shaft = new THREE.Mesh(LANCE_SHAFT_GEO, sharedMats.wood);
  lanceGroup.add(shaft);
  const tip = new THREE.Mesh(LANCE_TIP_GEO, sharedMats.steel);
  tip.position.y = 1.56;
  lanceGroup.add(tip);
  const pennant = new THREE.Mesh(PENNANT_GEO, team === 'A' ? sharedMats.pennantA : sharedMats.pennantB);
  pennant.position.set(0.24, 1.12, 0);
  lanceGroup.add(pennant);
  horse.add(lanceGroup);

  return { horse, legs, lanceGroup };
}

function createUnitInstance(knightGltf, sharedMats, team, kind) {
  const isElite = kind === 'elite';
  const isCavalry = kind === 'cavalry';
  const isArcher = kind === 'archer';

  const container = new THREE.Group();
  const rider = SkeletonUtils.clone(knightGltf.scene);
  const sharedMat = sharedMats[`${team}_${kind}`] || sharedMats[`${team}_warrior`];

  rider.traverse((obj) => {
    if (!obj.isMesh) return;
    if ((isArcher || isCavalry) && !obj.isSkinnedMesh) {
      obj.visible = false;
      return;
    }
    obj.castShadow = false;
    obj.receiveShadow = false;
    obj.frustumCulled = false;
    obj.material = sharedMat;
  });

  let horseRig = null;
  if (isCavalry) {
    horseRig = createWarhorseMount(team, sharedMats);
    container.add(horseRig.horse);
    rider.position.set(0, 0.92, -0.06);
    rider.scale.setScalar(0.86);
    container.add(rider);
  } else {
    if (isArcher) {
      attachArcherGear(rider, team, sharedMats);
    }
    container.add(rider);
  }

  const baseScale = isElite ? 3.35 : isCavalry ? 2.45 : isArcher ? 2.05 : 2.25;
  container.scale.setScalar(baseScale);

  // Ground team halo ring under feet (shared material per team/kind)
  const ringKey = `${team}_${kind}`;
  if (!sharedMats._rings) sharedMats._rings = {};
  if (!sharedMats._rings[ringKey]) {
    sharedMats._rings[ringKey] = new THREE.MeshBasicMaterial({
      color: isElite ? 0xffd24c : isArcher ? ARCHER_TINT[team] : TEAM_TINT[team],
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      opacity: isElite ? 0.92 : 0.72,
    });
  }
  const disc = new THREE.Mesh(
    isCavalry ? SHARED_CAV_RING_GEO : SHARED_RING_GEO,
    sharedMats._rings[ringKey]
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.14;
  disc.renderOrder = 2;
  container.add(disc);

  // Elite golden plume crest above helmet
  if (isElite) {
    const plume = new THREE.Mesh(
      SHARED_PLUME_GEO,
      new THREE.MeshStandardMaterial({
        color: TEAM_TINT[team],
        emissive: TEAM_TINT[team],
        emissiveIntensity: 0.6,
        roughness: 0.35,
      })
    );
    plume.position.set(0, 2.25, -0.1);
    plume.rotation.x = -0.35;
    container.add(plume);
  }

  // AnimationMixer bound to rider skeleton
  const mixer = new THREE.AnimationMixer(rider);
  const actions = {};
  const clipMap = {
    idle: 'Idle',
    run: 'Running_A',
    attack: '1H_Melee_Attack_Slice_Diagonal',
    hit: 'Hit_A',
    death: 'Death_A',
    cheer: 'Cheer',
  };
  for (const [alias, clipName] of Object.entries(clipMap)) {
    const clip = knightGltf.animations.find((a) => a.name === clipName);
    if (clip) {
      const act = mixer.clipAction(clip);
      if (alias === 'death') {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      } else if (alias === 'run') {
        act.timeScale = isCavalry ? 0.55 : 0.85;
      } else if (alias === 'attack') {
        act.timeScale = isArcher ? 0.75 : 1.0;
      }
      actions[alias] = act;
    }
  }

  let currentAnim = null;
  const play = (name, phaseOffset = 0) => {
    if (currentAnim === name || !actions[name]) return;
    const prev = currentAnim ? actions[currentAnim] : null;
    const next = actions[name];
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.reset();
    if (phaseOffset > 0 && name !== 'death') {
      next.time = phaseOffset % (next.getClip().duration || 1);
    }
    if (prev) {
      next.play();
      prev.crossFadeTo(next, 0.2, false);
    } else {
      next.fadeIn(0.18).play();
    }
    currentAnim = name;
  };

  play('idle', Math.random() * 2);

  return {
    root: container,
    horseRig,
    mixer,
    play,
    team,
    kind,
    baseScale,
    active: false,
    dying: false,
    deathTimer: 0,
    phase: Math.random() * 10,
    gallopT: Math.random() * 6,
    arrowCd: 0.4 + Math.random() * 1.1,
    targetPos: new THREE.Vector3(),
    targetYaw: 0,
  };
}

const UNIT_KINDS = ['warrior', 'archer', 'cavalry', 'elite'];

function lerpAngle(cur, target, t) {
  let diff = target - cur;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return cur + diff * t;
}

export class UnitManager {
  constructor(scene, assets, effects, quality = 'high') {
    this.scene = scene;
    this.knightGltf = assets.models.knight;
    this.sharedMats = this.knightGltf ? buildSharedUnitMaterials(this.knightGltf) : null;
    this.effects = effects;
    this.quality = quality;
    this.maxUnits = quality === 'high' ? 64 : quality === 'medium' ? 48 : 36;
    this.pools = {};
    for (const team of ['A', 'B']) {
      for (const kind of UNIT_KINDS) {
        this.pools[`${team}_${kind}`] = [];
      }
    }
    this.dyingUnits = [];
    this.boundUnits = new Map(); // slotKey -> unit (prevents cross-lane teleportation!)
    this.prevCounts = {}; // `${laneId}_${team}` -> visible count for death trigger
    this.marchInterp = new Map(); // marchId -> smooth 60fps distance along lane
    this.sparkTimer = 0;
    this._animTick = 0;
  }

  setQuality(quality) {
    this.quality = quality;
    this.maxUnits = quality === 'high' ? 64 : quality === 'medium' ? 48 : 36;
  }

  _acquire(team, kind = 'warrior') {
    const cleanKind = UNIT_KINDS.includes(kind) ? kind : 'warrior';
    const key = `${team}_${cleanKind}`;
    const arr = this.pools[key];
    for (const u of arr) {
      if (!u.active && !u.dying && !u.slotKey) {
        u.active = true;
        u.root.visible = true;
        u.root.scale.setScalar(u.baseScale);
        u.root.rotation.set(0, 0, 0);
        u.justBound = true;
        return u;
      }
    }
    const u = createUnitInstance(this.knightGltf, this.sharedMats, team, cleanKind);
    u.active = true;
    u.slotKey = null;
    u.justBound = true;
    this.scene.add(u.root);
    arr.push(u);
    return u;
  }

  _acquireForSlot(slotKey, team, kind = 'warrior') {
    const cleanKind = UNIT_KINDS.includes(kind) ? kind : 'warrior';
    const existing = this.boundUnits.get(slotKey);
    if (existing && !existing.dying && existing.team === team && existing.kind === cleanKind) {
      existing.active = true;
      existing.root.visible = true;
      existing.justBound = false;
      return existing;
    }
    if (existing) {
      existing.slotKey = null;
      this.boundUnits.delete(slotKey);
    }
    const u = this._acquire(team, cleanKind);
    u.slotKey = slotKey;
    this.boundUnits.set(slotKey, u);
    return u;
  }

  update(dt, snap, interpFronts) {
    if (!snap || !this.knightGltf) return;

    // Reset active flags for this frame (except dying corpses)
    for (const arr of Object.values(this.pools)) {
      for (const u of arr) {
        if (!u.dying) u.active = false;
      }
    }

    // Stable per-lane formation counts (no global scaleCap oscillation that causes units to blink in/out!)
    const seenMarchIds = new Set();

    // Place frontline & marching formations per lane
    for (const laneId of LANE_IDS) {
      const lane = snap.lanes[laneId];
      const frontDist = interpFronts?.[laneId] ?? lane.front;

      for (const team of ['A', 'B']) {
        const dir = team === 'A' ? 1 : -1;
        const pool = lane.pool[team];

        // 1:1 soldier mapping (if 2 soldiers arrive, 2 stay visible; never halve on arrival!)
        const rawW = pool.w ?? pool.n;
        const rawA = pool.a ?? 0;
        const rawC = pool.c ?? 0;
        const qCaps = this.quality === 'low'
          ? { e: 3, c: 4, w: 6, a: 4 }
          : this.quality === 'medium'
            ? { e: 4, c: 5, w: 8, a: 5 }
            : { e: 5, c: 6, w: 10, a: 6 };
        const visElite = pool.e > 0.1 ? Math.max(1, Math.min(qCaps.e, Math.ceil(pool.e))) : 0;
        const visCav = rawC > 0.25 ? Math.max(1, Math.min(qCaps.c, Math.ceil(rawC))) : 0;
        const visWar = rawW > 0.25 ? Math.max(1, Math.min(qCaps.w, Math.ceil(rawW))) : 0;
        const visArch = rawA > 0.25 ? Math.max(1, Math.min(qCaps.a, Math.ceil(rawA))) : 0;

        // Ordered tactical formation: Elites & Cavalry & Warriors up front; Archers stay behind only when melee meatshield exists!
        const hasFrontMelee = visElite + visCav + visWar > 0;
        const frontList = [];
        for (let i = 0; i < visElite; i++) frontList.push({ kind: 'elite', localIdx: i, backOffset: 0 });
        for (let i = 0; i < visCav; i++) frontList.push({ kind: 'cavalry', localIdx: i, backOffset: 0.35 });
        for (let i = 0; i < visWar; i++) frontList.push({ kind: 'warrior', localIdx: i, backOffset: 0 });
        for (let i = 0; i < visArch; i++) frontList.push({ kind: 'archer', localIdx: i, backOffset: hasFrontMelee ? 5.2 : 0.4 });

        // Resolve real archer targets for this team: live enemy frontline units -> enemy tower -> enemy castle
        const enemyTeam = team === 'A' ? 'B' : 'A';
        const enemyPool = lane.pool[enemyTeam];
        const enemyUnitPositions = [];
        if (enemyPool && enemyPool.n + enemyPool.e > 0.2) {
          const enemyPrefix = `f_${laneId}_${enemyTeam}_`;
          for (const [bKey, bu] of this.boundUnits) {
            if (bKey.startsWith(enemyPrefix) && !bu.dying && bu.root.visible) {
              enemyUnitPositions.push(bu.root.position);
            }
          }
        }
        let fallbackTarget = null;
        if (enemyPool && enemyPool.n + enemyPool.e > 0.2) {
          const ef = sampleLane(laneId, Math.max(4, Math.min(lane.total - 4, frontDist + dir * 2.4)));
          fallbackTarget = { x: ef.x, y: Math.max(0.55, getTerrainHeight(ef.x, ef.z)) + 1.8, z: ef.z };
        } else {
          // Check alive enemy tower within range of frontline
          const spots = TOWER_SPOTS[laneId] || [];
          let bestTw = null;
          let bestDist = 36;
          for (const tw of lane.towers || []) {
            if (tw.team !== enemyTeam || tw.level <= 0 || tw.hp <= 0) continue;
            const sp = spots[tw.slot];
            if (!sp) continue;
            const d = Math.abs(sp.dist - frontDist);
            if (d < bestDist) {
              bestDist = d;
              bestTw = sp;
            }
          }
          if (bestTw) {
            fallbackTarget = { x: bestTw.x, y: bestTw.y + 4.5, z: bestTw.z };
          } else if (team === 'A' ? frontDist >= lane.total - 30 : frontDist <= 30) {
            const bp = BASE_POS[enemyTeam];
            fallbackTarget = { x: bp.x, y: 5.5, z: bp.z };
          }
        }

        for (let idx = 0; idx < frontList.length; idx++) {
          const item = frontList[idx];
          const slotKey = `f_${laneId}_${team}_${item.kind}_${item.localIdx}`;
          const u = this._acquireForSlot(slotKey, team, item.kind);

          const isArcher = item.kind === 'archer';
          const rankIdx = isArcher ? item.localIdx : idx;
          const rank = Math.floor(rankIdx / 3);
          const col = (rankIdx % 3) - 1;
          const jitterAlong = Math.sin(idx * 2.7 + u.phase) * 0.65;
          const jitterLat = Math.cos(idx * 3.1 + u.phase) * 0.55;

          const spacing = item.kind === 'cavalry' ? 2.1 : 1.65;
          const meleeGap = lane.clashing ? 0.65 : 1.2;
          const dist = Math.max(
            6,
            Math.min(lane.total - 6, frontDist - dir * (meleeGap + item.backOffset + rank * spacing + jitterAlong * 0.5))
          );
          const s = sampleLane(laneId, dist);
          const lat = col * 2.45 + jitterLat;
          const wx = s.x - s.tz * lat;
          const wz = s.z + s.tx * lat;
          const wy = Math.max(0.55, getTerrainHeight(wx, wz));

          const pwrBoost = Math.min(1.32, 1 + Math.max(0, (pool.pwr || 1) - 1) * 0.14);
          u.root.scale.setScalar(u.baseScale * pwrBoost);

          const desiredYaw = Math.atan2(s.tx * dir, s.tz * dir);
          u.targetPos.set(wx, wy, wz);
          if (u.justBound || u.root.position.distanceToSquared(u.targetPos) > 400) {
            u.root.position.copy(u.targetPos);
            u.root.rotation.y = desiredYaw;
          } else {
            u.root.position.lerp(u.targetPos, Math.min(1, dt * 8));
            u.root.rotation.y = lerpAngle(u.root.rotation.y, desiredYaw, Math.min(1, dt * 10));
          }

          // Choose animation & ranged archer arrow volleys
          const isMoving = snap.status === 'playing' && !lane.inCombat;
          if (snap.status === 'ended' && snap.result?.winner === team) {
            u.play('cheer', u.phase);
          } else if (snap.status === 'plan' || snap.status === 'paused' || snap.status === 'lobby') {
            u.play('idle', u.phase);
          } else if (lane.inCombat && (isArcher || rank <= 2)) {
            u.play('attack', u.phase);
            if (isArcher && (enemyUnitPositions.length > 0 || fallbackTarget)) {
              const aim = enemyUnitPositions.length > 0
                ? enemyUnitPositions[idx % enemyUnitPositions.length]
                : fallbackTarget;
              // Face the actual target smoothly (enemy unit, tower, or castle)
              const aimYaw = Math.atan2(aim.x - u.root.position.x, aim.z - u.root.position.z);
              u.root.rotation.y = lerpAngle(u.root.rotation.y, aimYaw, Math.min(1, dt * 12));
              u.arrowCd -= dt;
              if (u.arrowCd <= 0) {
                u.arrowCd = 1.05 + Math.random() * 0.75;
                const tgt = enemyUnitPositions.length > 0
                  ? enemyUnitPositions[Math.floor(Math.random() * enemyUnitPositions.length)]
                  : fallbackTarget;
                const start = new THREE.Vector3(u.root.position.x, u.root.position.y + 2.8, u.root.position.z);
                const end = new THREE.Vector3(
                  tgt.x + (Math.random() - 0.5) * 1.1,
                  (tgt.y ?? 1.5) + (enemyUnitPositions.length > 0 ? 1.8 : 0),
                  tgt.z + (Math.random() - 0.5) * 1.1
                );
                this.effects.spawnArrow(start, end, team);
              }
            }
          } else {
            u.play('run', u.phase);
          }

          // Animate warhorse legs & lance bobbing for Cavalry
          if (u.horseRig) {
            const gallopSpd = isMoving ? 14 : lane.inCombat ? 7 : 0;
            if (gallopSpd > 0) {
              u.gallopT += dt * gallopSpd;
              for (const leg of u.horseRig.legs) {
                leg.pivot.rotation.x = Math.sin(u.gallopT + leg.phase) * (isMoving ? 0.65 : 0.25);
              }
              u.horseRig.lanceGroup.rotation.x = Math.PI * 0.44 + Math.sin(u.gallopT * 0.8) * (lane.inCombat ? 0.22 : 0.06);
            } else {
              for (const leg of u.horseRig.legs) leg.pivot.rotation.x = 0;
            }
          }
        }

        // Place marching squads running smoothly along the lane toward front
        // Sticky selection + exact 1:1 squad count (2 solved -> 2 march, 5-streak -> 1 elite + 2 soldiers)
        const maxMarchSquads = this.quality === 'low' ? 10 : this.quality === 'medium' ? 14 : 18;
        const allMyMarch = lane.marching.filter((m) => m.team === team);
        let myMarch;
        if (allMyMarch.length <= maxMarchSquads) {
          myMarch = allMyMarch;
        } else {
          const picked = [];
          const pickedIds = new Set();
          const addSquad = (m) => {
            if (picked.length < maxMarchSquads && !pickedIds.has(m.id)) {
              picked.push(m);
              pickedIds.add(m.id);
            }
          };
          // 1. Always show Golden Elite Knight squads first
          for (const m of allMyMarch) if (m.e > 0) addSquad(m);
          // 2. Keep already-visible squads sticky until they finish marching
          for (const m of allMyMarch) if (this.marchInterp.has(m.id)) addSquad(m);
          // 3. Fill remaining slots with newest squads exiting the castle
          for (let i = allMyMarch.length - 1; i >= 0; i--) addSquad(allMyMarch[i]);
          myMarch = picked;
        }
        for (const m of myMarch) {
          seenMarchIds.add(m.id);
          let smoothPos = this.marchInterp.get(m.id);
          if (smoothPos === undefined) {
            smoothPos = m.pos;
          } else if (snap.status === 'playing') {
            const prevPos = smoothPos;
            const predicted = smoothPos + dir * 10 * (m.spdMult || 1) * (snap.cfg?.timeScale || 1) * dt;
            smoothPos = THREE.MathUtils.lerp(predicted, m.pos, Math.min(1, dt * 6));
            // Never jitter backwards during march, and never overshoot the frontline
            smoothPos = team === 'A'
              ? Math.min(frontDist, Math.max(prevPos, smoothPos))
              : Math.max(frontDist, Math.min(prevPos, smoothPos));
          } else {
            smoothPos = m.pos;
          }
          this.marchInterp.set(m.id, smoothPos);

          const eliteN = Math.round(m.e || 0);
          const regN = Math.round(m.n || 0);
          const squadVis = Math.max(1, Math.min(4, eliteN + regN));
          const marchKind = m.unitType || 'warrior';
          for (let k = 0; k < squadVis; k++) {
            const kind = k < eliteN ? 'elite' : marchKind;
            const u = this._acquireForSlot(`m_${m.id}_${k}`, team, kind);
            const pwrBoost = Math.min(1.3, 1 + Math.max(0, (m.pwr || 1) - 1) * 0.14);
            u.root.scale.setScalar(u.baseScale * pwrBoost);
            // Clamp start distance cleanly outside citadel plinth/gate (radius ~18) so newly spawned Blue/Red units appear immediately on the road
            const rawDist = smoothPos - dir * k * (kind === 'cavalry' ? 3.2 : 2.2);
            const dist = Math.max(18, Math.min(lane.total - 18, rawDist));
            const s = sampleLane(laneId, dist);
            const lat = ((k % 3) - 1) * 1.75;
            const wx = s.x - s.tz * lat;
            const wz = s.z + s.tx * lat;
            const wy = Math.max(0.55, getTerrainHeight(wx, wz));
            const desiredYaw = Math.atan2(s.tx * dir, s.tz * dir);
            u.root.position.set(wx, wy, wz);
            u.root.rotation.y = u.justBound
              ? desiredYaw
              : lerpAngle(u.root.rotation.y, desiredYaw, Math.min(1, dt * 12));
            u.play(snap.status === 'playing' ? 'run' : 'idle', u.phase);

            if (u.horseRig && snap.status === 'playing') {
              u.gallopT += dt * 16;
              for (const leg of u.horseRig.legs) {
                leg.pivot.rotation.x = Math.sin(u.gallopT + leg.phase) * 0.72;
              }
            }
          }
        }
      }

      // Clash sparks at frontline
      if (lane.clashing && snap.status === 'playing') {
        this.sparkTimer -= dt;
        if (this.sparkTimer <= 0) {
          this.sparkTimer = 0.08;
          const s = sampleLane(laneId, frontDist);
          const gy = getTerrainHeight(s.x, s.z);
          this.effects.spawnClashSpark(s.x + (Math.random() - 0.5) * 3, gy + 1.4, s.z + (Math.random() - 0.5) * 3);
        }
      }
    }

    // Clean up finished marching squad interpolations & inactive slot bindings
    for (const id of this.marchInterp.keys()) {
      if (!seenMarchIds.has(id)) this.marchInterp.delete(id);
    }
    let dissolvesThisFrame = 0;
    for (const [sKey, u] of this.boundUnits) {
      if (!u.active || u.dying) {
        if (!u.dying && sKey.startsWith('f_') && snap.status === 'playing' && dissolvesThisFrame < 4 && this.dyingUnits.length < 18) {
          const laneId = sKey.split('_')[1];
          if (snap.lanes[laneId]?.inCombat) {
            u.dying = true;
            u.deathDuration = 0.62;
            u.deathTimer = 0.62;
            u.dissolveTick = 0;
            u.root.visible = true;
            this.dyingUnits.push(u);
            this.effects.spawnUnitDissolve(u.root.position.x, u.root.position.y, u.root.position.z, u.team, u.kind);
            dissolvesThisFrame++;
          }
        }
        u.slotKey = null;
        this.boundUnits.delete(sKey);
      }
    }

    // Hide unused pooled units & advance animation mixers smoothly every rendered frame
    for (const arr of Object.values(this.pools)) {
      for (const u of arr) {
        if (!u.active && !u.dying) {
          u.root.visible = false;
        } else {
          u.mixer.update(dt);
        }
      }
    }

    // Update dissolving units (shrink + lift + swirl into glowing dust for Warrior, Archer, Cavalry & Elite)
    for (let i = this.dyingUnits.length - 1; i >= 0; i--) {
      const c = this.dyingUnits[i];
      c.deathTimer -= dt;
      const dur = c.deathDuration || 0.62;
      const t = Math.max(0, c.deathTimer / dur);
      const shrink = Math.max(0.02, c.baseScale * t * t);
      c.root.scale.set(shrink, c.baseScale * (0.28 + 0.72 * t), shrink);
      c.root.position.y += dt * 1.65;
      c.root.rotation.y += dt * 2.6;

      c.dissolveTick = (c.dissolveTick || 0) + dt;
      if (c.dissolveTick >= 0.13 && t > 0.2) {
        c.dissolveTick = 0;
        this.effects.spawnDissolveWisp(c.root.position.x, c.root.position.y + 0.5, c.root.position.z, c.team, c.kind);
      }

      if (c.deathTimer <= 0) {
        c.dying = false;
        c.active = false;
        c.root.visible = false;
        c.root.scale.setScalar(c.baseScale);
        c.root.rotation.set(0, 0, 0);
        this.dyingUnits.splice(i, 1);
      }
    }
  }
}
