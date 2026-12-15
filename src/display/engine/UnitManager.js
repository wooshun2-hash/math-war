// Skinned animated 3D Knight & Elite soldiers using KayKit Adventurers (CC0)
// Maps aggregated server lane pools + marching squads -> visible 3-rank formations,
// clash animations, actual Death_A fall animations on casualties, and victory Cheers.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { LANE_IDS, sampleLane, getTerrainHeight } from '../../../shared/map.js';

const TEAM_TINT = {
  A: new THREE.Color(0x1f7eff),
  B: new THREE.Color(0xff2e2e),
};

const GOLD_ARMOR = new THREE.Color(0xffcf40);

function buildSharedUnitMaterials(knightGltf) {
  let baseMat = null;
  knightGltf.scene.traverse((obj) => {
    if (!baseMat && obj.isMesh && obj.material) {
      baseMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    }
  });
  const make = (team, isElite) => {
    const c = new THREE.MeshLambertMaterial({
      map: baseMat?.map || null,
    });
    if (isElite) {
      c.color.copy(GOLD_ARMOR);
      c.emissive = TEAM_TINT[team].clone().multiplyScalar(0.32);
    } else {
      c.color.setHex(0xffffff).lerp(TEAM_TINT[team], 0.68);
      c.emissive = TEAM_TINT[team].clone().multiplyScalar(0.2);
    }
    return c;
  };
  return {
    A_reg: make('A', false),
    A_elite: make('A', true),
    B_reg: make('B', false),
    B_elite: make('B', true),
  };
}

const SHARED_RING_GEO = new THREE.RingGeometry(0.42, 0.72, 12);
const SHARED_PLUME_GEO = new THREE.ConeGeometry(0.28, 1.05, 6);

function createUnitInstance(knightGltf, sharedMats, team, isElite) {
  const root = SkeletonUtils.clone(knightGltf.scene);
  const scale = isElite ? 3.15 : 2.25;
  root.scale.setScalar(scale);

  const sharedMat = sharedMats[`${team}_${isElite ? 'elite' : 'reg'}`];
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    // Soldiers have ground team rings; disabling per-soldier skinned shadow pass cuts GPU cost by ~50%
    obj.castShadow = false;
    obj.receiveShadow = false;
    obj.frustumCulled = false;
    obj.material = sharedMat;
  });

  // Ground team halo ring under feet (depthWrite: false + polygonOffset prevents Z-fighting flicker!)
  const disc = new THREE.Mesh(
    SHARED_RING_GEO,
    new THREE.MeshBasicMaterial({
      color: isElite ? 0xffd24c : TEAM_TINT[team],
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      opacity: isElite ? 0.92 : 0.7,
    })
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.14;
  disc.renderOrder = 2;
  root.add(disc);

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
    root.add(plume);
  }

  // AnimationMixer with core clips
  const mixer = new THREE.AnimationMixer(root);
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
        act.timeScale = 0.85;
      } else if (alias === 'attack') {
        act.timeScale = 1.0;
      }
      actions[alias] = act;
    }
  }

  let currentAnim = null;
  const play = (name, phaseOffset = 0) => {
    if (currentAnim === name || !actions[name]) return;
    if (currentAnim && actions[currentAnim]) {
      actions[currentAnim].fadeOut(0.18);
    }
    const next = actions[name];
    next.reset();
    if (phaseOffset > 0 && name !== 'death') {
      next.time = phaseOffset % (next.getClip().duration || 1);
    }
    next.fadeIn(0.18).play();
    currentAnim = name;
  };

  play('idle', Math.random() * 2);

  return {
    root,
    mixer,
    play,
    team,
    isElite,
    active: false,
    dying: false,
    deathTimer: 0,
    phase: Math.random() * 10,
    targetPos: new THREE.Vector3(),
    targetYaw: 0,
  };
}

export class UnitManager {
  constructor(scene, assets, effects, quality = 'high') {
    this.scene = scene;
    this.knightGltf = assets.models.knight;
    this.sharedMats = this.knightGltf ? buildSharedUnitMaterials(this.knightGltf) : null;
    this.effects = effects;
    this.maxUnits = quality === 'high' ? 42 : quality === 'medium' ? 34 : 30;
    this.pools = {
      A_reg: [],
      A_elite: [],
      B_reg: [],
      B_elite: [],
    };
    this.dyingUnits = [];
    this.boundUnits = new Map(); // slotKey -> unit (prevents cross-lane teleportation!)
    this.prevCounts = {}; // `${laneId}_${team}` -> visible count for death trigger
    this.marchInterp = new Map(); // marchId -> smooth 60fps distance along lane
    this.sparkTimer = 0;
    this.animFrame = 0;
    this.animAccumDt = 0;
  }

  setQuality(quality) {
    this.maxUnits = quality === 'high' ? 42 : quality === 'medium' ? 34 : 30;
  }

  _acquire(team, isElite) {
    const key = `${team}_${isElite ? 'elite' : 'reg'}`;
    const arr = this.pools[key];
    for (const u of arr) {
      // Never hijack a unit currently bound to another lane/slot!
      if (!u.active && !u.dying && !u.slotKey) {
        u.active = true;
        u.root.visible = true;
        u.justBound = true;
        return u;
      }
    }
    const u = createUnitInstance(this.knightGltf, this.sharedMats, team, isElite);
    u.active = true;
    u.slotKey = null;
    u.justBound = true;
    this.scene.add(u.root);
    arr.push(u);
    return u;
  }

  _acquireForSlot(slotKey, team, isElite) {
    const existing = this.boundUnits.get(slotKey);
    if (existing && !existing.dying && existing.team === team && existing.isElite === isElite) {
      existing.active = true;
      existing.root.visible = true;
      existing.justBound = false;
      return existing;
    }
    if (existing) {
      existing.slotKey = null;
      this.boundUnits.delete(slotKey);
    }
    const u = this._acquire(team, isElite);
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

    // Compute total power across all lanes to proportionally allocate up to maxUnits
    let totalWeight = 0;
    const laneDemand = {};
    for (const laneId of LANE_IDS) {
      const l = snap.lanes[laneId];
      for (const team of ['A', 'B']) {
        const p = l.pool[team];
        const mCount = l.marching.filter((m) => m.team === team).length;
        const w = Math.min(30, Math.ceil(p.n / 4)) + Math.min(8, Math.ceil(p.e)) + Math.min(8, mCount * 2);
        laneDemand[`${laneId}_${team}`] = w;
        totalWeight += w;
      }
    }

    const scaleCap = totalWeight > this.maxUnits ? this.maxUnits / totalWeight : 1;

    const seenMarchIds = new Set();

    // Place frontline & marching formations per lane
    for (const laneId of LANE_IDS) {
      const lane = snap.lanes[laneId];
      const frontDist = interpFronts?.[laneId] ?? lane.front;

      for (const team of ['A', 'B']) {
        const dir = team === 'A' ? 1 : -1;
        const pool = lane.pool[team];

        // Visible regular & elite counts (1:1 mapping for 1/2/3 spawns, capped by maxUnits)
        let visReg = pool.n > 0.2 ? Math.max(1, Math.min(18, Math.round(pool.n * scaleCap))) : 0;
        let visElite = pool.e > 0.1 ? Math.max(1, Math.min(6, Math.round(pool.e * scaleCap))) : 0;

        // Detect casualties -> trigger Death_A animation!
        const key = `${laneId}_${team}`;
        const prev = this.prevCounts[key] || 0;
        const curTotal = visReg + visElite;
        if (prev > curTotal && lane.inCombat) {
          const deadNum = Math.min(3, prev - curTotal);
          const s = sampleLane(laneId, frontDist - dir * 2.2);
          const y = Math.max(0.55, getTerrainHeight(s.x, s.z));
          for (let d = 0; d < deadNum; d++) {
            const corpse = this._acquire(team, false);
            corpse.dying = true;
            corpse.deathTimer = 2.4;
            const spread = (Math.random() - 0.5) * 4.5;
            corpse.root.position.set(s.x - s.tz * spread, y, s.z + s.tx * spread);
            corpse.root.rotation.y = Math.atan2(s.tx * dir, s.tz * dir);
            corpse.play('death', 0);
            this.dyingUnits.push(corpse);
          }
        }
        this.prevCounts[key] = curTotal;

        // Place frontline units in 3-rank formation with independent elite/reg slot keys (no index shift!)
        const totalFrontUnits = visReg + visElite;
        for (let idx = 0; idx < totalFrontUnits; idx++) {
          const isElite = idx < visElite;
          const localIdx = isElite ? idx : idx - visElite;
          const slotKey = `f_${laneId}_${team}_${isElite ? 'e' : 'r'}_${localIdx}`;
          const u = this._acquireForSlot(slotKey, team, isElite);

          const rank = Math.floor(idx / 3); // 0, 1, 2...
          const col = (idx % 3) - 1; // -1, 0, 1
          const jitterAlong = Math.sin(idx * 2.7 + u.phase) * 0.7;
          const jitterLat = Math.cos(idx * 3.1 + u.phase) * 0.55;

          const dist = Math.max(
            6,
            Math.min(lane.total - 6, frontDist - dir * (1.8 + rank * 2.5 + jitterAlong))
          );
          const s = sampleLane(laneId, dist);
          const lat = col * 2.35 + jitterLat;
          const wx = s.x - s.tz * lat;
          const wz = s.z + s.tx * lat;
          const wy = Math.max(0.55, getTerrainHeight(wx, wz));

          const baseScale = isElite ? 3.15 : 2.25;
          const pwrBoost = Math.min(1.38, 1 + Math.max(0, (pool.pwr || 1) - 1) * 0.16);
          u.root.scale.setScalar(baseScale * pwrBoost);

          u.targetPos.set(wx, wy, wz);
          if (u.justBound || u.root.position.distanceToSquared(u.targetPos) > 400) {
            u.root.position.copy(u.targetPos);
          } else {
            u.root.position.lerp(u.targetPos, Math.min(1, dt * 8));
          }
          u.root.rotation.y = Math.atan2(s.tx * dir, s.tz * dir);

          // Choose animation
          if (snap.status === 'ended' && snap.result?.winner === team) {
            u.play('cheer', u.phase);
          } else if (snap.status === 'plan' || snap.status === 'paused' || snap.status === 'lobby') {
            u.play('idle', u.phase);
          } else if (lane.inCombat && rank <= 2) {
            u.play('attack', u.phase);
          } else {
            u.play('run', u.phase);
          }
        }

        // Place marching squads running smoothly at 60fps along the lane toward front
        const myMarch = lane.marching.filter((m) => m.team === team).slice(0, 5);
        for (const m of myMarch) {
          seenMarchIds.add(m.id);
          let smoothPos = this.marchInterp.get(m.id);
          if (smoothPos === undefined) {
            smoothPos = m.pos;
          } else if (snap.status === 'playing') {
            // Advance smoothly at 60fps matching each squad's upgraded spdMult, clamped so it never overshoots frontline
            const predicted = smoothPos + dir * 10 * (m.spdMult || 1) * (snap.cfg?.timeScale || 1) * dt;
            smoothPos = THREE.MathUtils.lerp(predicted, m.pos, Math.min(1, dt * 8));
            smoothPos = team === 'A' ? Math.min(frontDist, smoothPos) : Math.max(frontDist, smoothPos);
          } else {
            smoothPos = m.pos;
          }
          this.marchInterp.set(m.id, smoothPos);

          const squadVis = Math.max(1, Math.min(3, Math.round(m.n)));
          for (let k = 0; k < squadVis; k++) {
            const isElite = (m.e > 0 && k === 0) || (m.pwr >= 2.2 && k === 0);
            const u = this._acquireForSlot(`m_${m.id}_${k}`, team, isElite);
            const baseScale = isElite ? 3.0 : 2.25;
            const pwrBoost = Math.min(1.35, 1 + Math.max(0, (m.pwr || 1) - 1) * 0.16);
            u.root.scale.setScalar(baseScale * pwrBoost);
            const dist = Math.max(4, Math.min(lane.total - 4, smoothPos - dir * k * 2.2));
            const s = sampleLane(laneId, dist);
            const lat = ((k % 3) - 1) * 1.6;
            const wx = s.x - s.tz * lat;
            const wz = s.z + s.tx * lat;
            const wy = Math.max(0.55, getTerrainHeight(wx, wz));
            u.root.position.set(wx, wy, wz);
            u.root.rotation.y = Math.atan2(s.tx * dir, s.tz * dir);
            u.play(snap.status === 'playing' ? 'run' : 'idle', u.phase);
          }
        }
      }

      // Clash sparks, dust & ground battle scorch decals at frontline
      if (lane.clashing && snap.status === 'playing') {
        this.sparkTimer -= dt;
        if (this.sparkTimer <= 0) {
          this.sparkTimer = 0.08;
          const s = sampleLane(laneId, frontDist);
          const gy = getTerrainHeight(s.x, s.z);
          this.effects.spawnClashSpark(s.x + (Math.random() - 0.5) * 3, gy + 1.4, s.z + (Math.random() - 0.5) * 3);
          if (Math.random() < 0.25) {
            this.effects.spawnGroundScorch(s.x + (Math.random() - 0.5) * 3.5, gy, s.z + (Math.random() - 0.5) * 3.5, 1.1);
          }
        }
      }
    }

    // Clean up finished marching squad interpolations & inactive slot bindings
    for (const id of this.marchInterp.keys()) {
      if (!seenMarchIds.has(id)) this.marchInterp.delete(id);
    }
    for (const [sKey, u] of this.boundUnits) {
      if (!u.active || u.dying) {
        u.slotKey = null;
        this.boundUnits.delete(sKey);
      }
    }

    // Hide unused pooled units & advance animation mixers smoothly every frame (no alternating-frame flicker)
    for (const arr of Object.values(this.pools)) {
      for (const u of arr) {
        if (!u.active && !u.dying) {
          u.root.visible = false;
        } else {
          u.mixer.update(dt);
        }
      }
    }

    // Update dying corpses
    for (let i = this.dyingUnits.length - 1; i >= 0; i--) {
      const c = this.dyingUnits[i];
      c.deathTimer -= dt;
      if (c.deathTimer < 0.6) {
        c.root.position.y -= dt * 1.4;
      }
      if (c.deathTimer <= 0) {
        c.dying = false;
        c.active = false;
        c.root.visible = false;
        this.dyingUnits.splice(i, 1);
      }
    }
  }
}
