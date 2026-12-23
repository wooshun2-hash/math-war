// Citadels (Lv0~1 walled keep, Lv2~3 grand castle, cloth-shader waving flags, gate torches, collapse/fireworks)
// & 12 Defense Towers (Lv1~3 evolution, empty hologram pads, build/upgrade/destroy animations, arrow volleys)
import * as THREE from 'three';
import { BASE_POS, LANE_IDS, TOWER_SPOTS, getTerrainHeight, sampleLane } from '../../../shared/map.js';

const TEAM_COLOR = {
  A: new THREE.Color(0x2a7fff),
  B: new THREE.Color(0xe63b3b),
};

const GOLD_COLOR = new THREE.Color(0xffc94a);
const WALL_HALF = 7.8; // half side of the citadel's square curtain wall

function cloneWithTeamTint(sceneRoot, team, isGoldTrim = false) {
  const clone = sceneRoot.clone(true);
  const tint = TEAM_COLOR[team];
  clone.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const newMats = mats.map((m) => {
      const c = m.clone();
      const name = (c.name || '').toLowerCase();
      if (name.includes('main') || name.includes('roof') || name.includes('flag') || name.includes('banner')) {
        c.color.copy(tint);
        c.roughness = 0.52;
      } else if (isGoldTrim && (name.includes('wood_light') || name.includes('accent'))) {
        c.color.lerp(GOLD_COLOR, 0.72);
        c.metalness = 0.55;
        c.roughness = 0.32;
      }
      return c;
    });
    obj.material = Array.isArray(obj.material) ? newMats : newMats[0];
  });
  return clone;
}

export class BuildingManager {
  constructor(scene, assets, effects, onCameraShake) {
    this.scene = scene;
    this.assets = assets;
    this.effects = effects;
    this.onCameraShake = onCameraShake || (() => {});
    this.time = 0;
    this.flagUniforms = { uTime: { value: 0 } };

    this.bases = {}; // A, B
    this.towers = {}; // `${laneId}_${slot}` -> state
    this.emptyLabels = []; // world positions of buildable slots
    this.towerLabels = []; // world positions & HP of built towers

    this._initBases();
    this._initTowers();
  }

  _createFlagBanner(team, height = 10) {
    const group = new THREE.Group();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x4b3828, roughness: 0.7, metalness: 0.2 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, height, 8), poleMat);
    pole.position.y = height * 0.5;
    pole.castShadow = true;
    group.add(pole);

    const finial = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf6cf78, metalness: 0.7, roughness: 0.25 })
    );
    finial.position.y = height + 0.2;
    group.add(finial);

    // Cloth-shader waving flag
    const flagGeo = new THREE.PlaneGeometry(3.8, 2.1, 14, 6);
    flagGeo.translate(1.9, 0, 0);
    const flagMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: this.flagUniforms.uTime,
        uColor: { value: TEAM_COLOR[team] },
        uGold: { value: GOLD_COLOR },
      },
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float wave = sin(p.x * 2.1 - uTime * 5.2) * 0.32 * uv.x;
          float flutter = cos(p.x * 4.5 - uTime * 8.5 + p.y * 2.0) * 0.08 * uv.x;
          p.z += wave + flutter;
          p.y += sin(p.x * 1.4 - uTime * 3.8) * 0.10 * uv.x;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform vec3 uGold;
        varying vec2 vUv;
        void main() {
          // Heraldic gold trim & center emblem stripe
          float border = step(vUv.y, 0.12) + step(0.88, vUv.y) + step(0.92, vUv.x);
          float chevron = smoothstep(0.08, 0.02, abs(vUv.y - 0.5 - abs(vUv.x - 0.45) * 0.45));
          vec3 col = mix(uColor, uGold, clamp(border + chevron * 0.85, 0.0, 1.0));
          float shade = 0.82 + 0.18 * sin(vUv.x * 9.0);
          gl_FragColor = vec4(col * shade, 1.0);
        }
      `,
    });
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(0, height - 1.3, 0);
    flag.castShadow = true;
    group.add(flag);

    return group;
  }

  _createTorch(x, y, z) {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.3, 3.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.85 })
    );
    post.position.y = 1.6;
    group.add(post);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.48, 1.15, 7),
      new THREE.MeshBasicMaterial({ color: 0xffaa33 })
    );
    flame.position.y = 3.55;
    group.add(flame);

    // Keep visual flame & embers without per-pixel PointLight cost (saves significant GPU shader load on classroom PCs)
    return { group, flame, light: null, worldPos: new THREE.Vector3(x, y + 3.6, z) };
  }

  _initBases() {
    for (const team of ['A', 'B']) {
      const pos = BASE_POS[team];
      const baseY = getTerrainHeight(pos.x, pos.z);
      const facing = team === 'A' ? Math.atan2(84, -40) : Math.atan2(-84, 40);

      const root = new THREE.Group();
      root.position.set(pos.x, baseY, pos.z);
      this.scene.add(root);

      // Stone plinth under citadel
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(12.5, 14.5, 1.4, 12),
        new THREE.MeshStandardMaterial({ color: 0x6f706c, roughness: 0.85 })
      );
      plinth.position.y = 0.2;
      plinth.receiveShadow = true;
      root.add(plinth);

      // Glowing team aura ring around plinth
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(13.2, 14.6, 36),
        new THREE.MeshBasicMaterial({
          color: TEAM_COLOR[team],
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.62,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.35;
      root.add(ring);

      // Closed curtain wall: gate front (+Z), towered back, plain side walls butting into the corner towers.
      // Hidden from Lv2 on, where the grand castle model brings its own walls.
      const fortGroup = new THREE.Group();
      fortGroup.rotation.y = facing;
      root.add(fortGroup);
      const curtain = new THREE.Group();
      fortGroup.add(curtain);
      this._addModel(curtain, team, 'wallGate', 0, 0.7, WALL_HALF, 0, 9);
      this._addModel(curtain, team, 'wallTower', 0, 0.7, -WALL_HALF, Math.PI, 9);
      this._addModel(curtain, team, 'wall', -WALL_HALF, 0.7, 0, -Math.PI / 2, 9);
      this._addModel(curtain, team, 'wall', WALL_HALF, 0.7, 0, Math.PI / 2, 9);

      // Waving flags & torches flanking the gate
      for (const side of [-1, 1]) {
        const flag = this._createFlagBanner(team, 13.5);
        flag.position.set(side * 6.6, 0.7, 10.4);
        fortGroup.add(flag);
      }
      const torches = [-1, 1].map((side) => {
        const local = new THREE.Vector3(side * 3.4, 0, 10.6).applyAxisAngle(THREE.Object3D.DEFAULT_UP, facing);
        const torch = this._createTorch(pos.x + local.x, baseY + 0.5, pos.z + local.z);
        this.scene.add(torch.group);
        return torch;
      });

      // Main keep container (swapped on baseLevel 0..3)
      const keepHolder = new THREE.Group();
      keepHolder.rotation.y = facing;
      root.add(keepHolder);

      this.bases[team] = {
        team,
        root,
        keepHolder,
        fortGroup,
        curtain,
        ring,
        torches,
        level: -1,
        baseY,
        collapsed: false,
        collapseProgress: 0,
        fireworkTimer: 0,
        shootTargets: [], // [{ laneId, dist }] lanes with besiegers in citadel range
        shootTimer: 0,
      };
      this._setBaseLevelModel(team, 0);
    }
  }

  _setBaseLevelModel(team, level) {
    const b = this.bases[team];
    if (b.level === level) return;
    b.level = level;
    while (b.keepHolder.children.length) b.keepHolder.remove(b.keepHolder.children[0]);

    const grand = level >= 2;
    b.curtain.visible = !grand;
    b.shotHeight = grand ? 15 : 12; // arrows leave from the keep's roofline
    if (grand) {
      // Lv2~3: grand castle with its own walls, gold-trimmed
      this._addModel(b.keepHolder, team, 'grandCastle', 0, 0.8, 0, 0, level >= 3 ? 12.8 : 11.4, true);
      return;
    }
    // Lv0~1: twin-towered keep on a stone terrace inside the curtain wall
    const terrace = new THREE.Mesh(
      new THREE.BoxGeometry(12.4, 1.6, 12.4),
      new THREE.MeshStandardMaterial({ color: 0x8b8a82, roughness: 0.85 })
    );
    terrace.position.y = 1.5;
    terrace.receiveShadow = true;
    b.keepHolder.add(terrace);
    this._addModel(b.keepHolder, team, 'barracks', 0, 2.3, 0, 0, 7);
    if (level === 1) {
      // Lv1: tall watchtowers rise over the two rear corners
      for (const side of [-1, 1]) this._addModel(b.keepHolder, team, 'watchTower2', side * WALL_HALF, 0.7, -WALL_HALF, 0, 9);
    }
  }

  _addModel(parent, team, key, x, y, z, rotY, scale, goldTrim = false) {
    const asset = this.assets.models[key];
    if (!asset) return;
    const m = cloneWithTeamTint(asset.scene, team, goldTrim);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    m.scale.setScalar(scale);
    parent.add(m);
  }

  _initTowers() {
    for (const laneId of LANE_IDS) {
      for (const spot of TOWER_SPOTS[laneId]) {
        const key = `${laneId}_${spot.slot}`;
        const root = new THREE.Group();
        root.position.set(spot.x, spot.y, spot.z);
        this.scene.add(root);

        // Empty buildable slot hologram pad
        const padGroup = new THREE.Group();
        const padRing = new THREE.Mesh(
          new THREE.RingGeometry(3.2, 4.1, 28),
          new THREE.MeshBasicMaterial({
            color: TEAM_COLOR[spot.team],
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.72,
          })
        );
        padRing.rotation.x = -Math.PI / 2;
        padRing.position.y = 0.25;
        padGroup.add(padRing);

        const holoBeam = new THREE.Mesh(
          new THREE.CylinderGeometry(2.8, 3.4, 5.2, 16, 1, true),
          new THREE.MeshBasicMaterial({
            color: TEAM_COLOR[spot.team],
            transparent: true,
            opacity: 0.20,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        holoBeam.position.y = 2.7;
        padGroup.add(holoBeam);
        root.add(padGroup);

        // Built tower holder
        const modelHolder = new THREE.Group();
        root.add(modelHolder);

        // 3D Health bar ring around tower base
        const hpRing = new THREE.Mesh(
          new THREE.RingGeometry(4.0, 4.9, 24),
          new THREE.MeshBasicMaterial({
            color: TEAM_COLOR[spot.team],
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
          })
        );
        hpRing.rotation.x = -Math.PI / 2;
        hpRing.position.y = 0.24;
        root.add(hpRing);

        this.towers[key] = {
          key,
          laneId,
          slot: spot.slot,
          team: spot.team,
          spot,
          root,
          padGroup,
          padRing,
          holoBeam,
          modelHolder,
          hpRing,
          level: -1,
          hpRatio: 1,
          buildAnim: 0, // 0..1 rising from ground
          destroyAnim: 0, // >0 collapsing
          shootTimer: 0,
        };
      }
    }
  }

  _setTowerLevelModel(twState, level) {
    if (twState.level === level) return;
    twState.level = level;
    while (twState.modelHolder.children.length) {
      twState.modelHolder.remove(twState.modelHolder.children[0]);
    }

    if (level <= 0) {
      twState.padGroup.visible = false;
      twState.hpRing.visible = false;
      return;
    }

    twState.padGroup.visible = false;
    twState.hpRing.visible = true;

    const mKey = `watchTower${Math.max(1, Math.min(3, level))}`;
    if (this.assets.models[mKey]) {
      const m = cloneWithTeamTint(this.assets.models[mKey].scene, twState.team, level >= 3);
      const sc = 7.4 + (level - 1) * 1.45;
      m.scale.setScalar(sc);
      twState.modelHolder.add(m);
    }

    // Small pennant on top of tower
    const flag = this._createFlagBanner(twState.team, 4.6);
    flag.scale.setScalar(0.68);
    flag.position.set(0, 8.6 + (level - 1) * 2.1, 0);
    twState.modelHolder.add(flag);
  }

  handleEvents(events = []) {
    for (const ev of events) {
      if (ev.type === 'tower_build') {
        const tw = this.towers[`${ev.lane}_${ev.slot}`];
        if (tw) {
          tw.buildAnim = 0.01;
          tw.destroyAnim = 0;
          this.effects.spawnDustBurst(tw.spot.x, tw.spot.y + 0.5, tw.spot.z, 26);
          this.effects.spawnGoldAura(tw.spot.x, tw.spot.y + 1.0, tw.spot.z, 22);
        }
      } else if (ev.type === 'tower_upgrade') {
        const tw = this.towers[`${ev.lane}_${ev.slot}`];
        if (tw) {
          tw.buildAnim = 0.35;
          this.effects.spawnGoldAura(tw.spot.x, tw.spot.y + 1.5, tw.spot.z, 40);
        }
      } else if (ev.type === 'tower_repair') {
        const tw = this.towers[`${ev.lane}_${ev.slot}`];
        if (tw) {
          this.effects.spawnGoldAura(tw.spot.x, tw.spot.y + 1.5, tw.spot.z, 18);
        }
      } else if (ev.type === 'tower_destroy') {
        const tw = this.towers[`${ev.lane}_${ev.slot}`];
        if (tw) {
          tw.destroyAnim = 1.0;
          this.effects.spawnExplosion(tw.spot.x, tw.spot.y + 3.0, tw.spot.z, 1.35);
          this.onCameraShake(1.6, 0.55);
        }
      } else if (ev.type === 'base_upgrade' || ev.type === 'army_upgrade') {
        const pos = BASE_POS[ev.team];
        const y = getTerrainHeight(pos.x, pos.z);
        this.effects.spawnGoldAura(pos.x, y + 3.0, pos.z, 45);
      } else if (ev.type === 'noise_bonus') {
        const s = sampleLane(ev.lane, ev.team === 'A' ? 28 : 220);
        const y = getTerrainHeight(s.x, s.z);
        this.effects.spawnSkyDrop(s.x, y, s.z, ev.team);
      } else if (ev.type === 'match_end') {
        this.onCameraShake(2.2, 0.9);
      }
    }
  }

  syncSnapshot(snap) {
    if (!snap) return;

    // Sync bases
    for (const team of ['A', 'B']) {
      const tm = snap.teams[team];
      this._setBaseLevelModel(team, tm.baseLevel);
      const b = this.bases[team];
      const lost = snap.status === 'ended' && snap.result && snap.result.winner !== 'draw' && snap.result.winner !== team;
      b.collapsed = lost || tm.baseHp <= 0;
      b.shootTargets =
        snap.status === 'playing' && !b.collapsed
          ? LANE_IDS.filter((id) => snap.lanes[id].baseShooting?.[team]).map((id) => ({ laneId: id, dist: snap.lanes[id].front }))
          : [];
    }

    // Sync towers
    this.emptyLabels = [];
    this.towerLabels = [];
    for (const laneId of LANE_IDS) {
      const lane = snap.lanes[laneId];
      for (const tw of lane.towers) {
        const st = this.towers[`${laneId}_${tw.slot}`];
        if (!st) continue;
        if (tw.level > 0) {
          this._setTowerLevelModel(st, tw.level);
          st.hpRatio = tw.maxHp > 0 ? tw.hp / tw.maxHp : 1;
          st.shooting = tw.shooting;
          st.frontDist = lane.front;
          this.towerLabels.push({
            key: st.key,
            team: st.team,
            level: tw.level,
            hp: Math.round(tw.hp),
            maxHp: Math.round(tw.maxHp),
            x: st.spot.x,
            y: st.spot.y + 9.2 + tw.level * 1.1,
            z: st.spot.z,
          });
        } else {
          if (st.destroyAnim <= 0) this._setTowerLevelModel(st, 0);
          st.shooting = false;
        }
      }
    }
  }

  update(dt, snap) {
    this.time += dt;
    this.flagUniforms.uTime.value = this.time;

    // Animate torches & base victory/defeat cutscenes
    for (const team of ['A', 'B']) {
      const b = this.bases[team];
      for (const torch of b.torches) {
        const flicker = 0.85 + 0.3 * Math.sin(this.time * 13 + torch.worldPos.x);
        torch.flame.scale.set(1, flicker, 1);
        if (torch.light) torch.light.intensity = 12 * flicker;
        if (Math.random() < dt * 9) {
          this.effects.spawnTorchEmber(torch.worldPos.x, torch.worldPos.y, torch.worldPos.z);
        }
      }

      // Low HP base smoke
      if (snap && snap.teams[team].baseHp < snap.teams[team].baseMaxHp * 0.45 && Math.random() < dt * 7) {
        const pos = BASE_POS[team];
        this.effects.spawnSmoke(
          pos.x + (Math.random() - 0.5) * 10,
          b.baseY + 5,
          pos.z + (Math.random() - 0.5) * 10
        );
      }

      // Citadel fires flaming arrows at besiegers (same target point as the towers: the lane front)
      if (b.shootTargets.length) {
        b.shootTimer -= dt;
        if (b.shootTimer <= 0) {
          b.shootTimer = 0.55;
          const pos = BASE_POS[team];
          for (const { laneId, dist } of b.shootTargets) {
            const target = sampleLane(laneId, dist);
            this.effects.spawnFireArrows(
              new THREE.Vector3(pos.x, b.baseY + b.shotHeight, pos.z),
              new THREE.Vector3(
                target.x + (Math.random() - 0.5) * 4,
                getTerrainHeight(target.x, target.z) + 1.2,
                target.z + (Math.random() - 0.5) * 4
              ),
              team
            );
          }
        }
      }

      // Defeat collapse cutscene
      if (b.collapsed && b.collapseProgress < 1) {
        b.collapseProgress = Math.min(1, b.collapseProgress + dt * 0.45);
        b.keepHolder.position.y = -b.collapseProgress * 7.5;
        b.keepHolder.rotation.z = b.collapseProgress * 0.28;
        if (Math.random() < dt * 12) {
          const pos = BASE_POS[team];
          this.effects.spawnExplosion(
            pos.x + (Math.random() - 0.5) * 12,
            b.baseY + 3 + Math.random() * 4,
            pos.z + (Math.random() - 0.5) * 12,
            0.7
          );
        }
      } else if (!b.collapsed && b.collapseProgress > 0) {
        b.collapseProgress = 0;
        b.keepHolder.position.y = 0;
        b.keepHolder.rotation.z = 0;
      }

      // Victory fireworks
      if (snap && snap.status === 'ended' && snap.result?.winner === team) {
        b.fireworkTimer -= dt;
        if (b.fireworkTimer <= 0) {
          b.fireworkTimer = 0.55 + Math.random() * 0.45;
          const pos = BASE_POS[team];
          this.effects.spawnFirework(
            pos.x + (Math.random() - 0.5) * 24,
            b.baseY + 18 + Math.random() * 14,
            pos.z + (Math.random() - 0.5) * 24,
            team
          );
        }
      }
    }

    // Animate towers (build rise, destroy collapse, hologram pulse, parabolic arrow volleys)
    for (const tw of Object.values(this.towers)) {
      if (tw.padGroup.visible) {
        tw.padRing.rotation.z = this.time * 0.7;
        tw.holoBeam.material.opacity = 0.12 + 0.08 * Math.sin(this.time * 3.2 + tw.slot);
      }

      if (tw.buildAnim > 0 && tw.buildAnim < 1) {
        tw.buildAnim = Math.min(1, tw.buildAnim + dt * 1.4);
        const ease = 1 - Math.pow(1 - tw.buildAnim, 3);
        tw.modelHolder.position.y = (1 - ease) * -6.0;
        tw.modelHolder.scale.setScalar(0.5 + 0.5 * ease);
        if (tw.buildAnim >= 1) {
          tw.modelHolder.position.y = 0;
          tw.modelHolder.scale.setScalar(1);
          tw.buildAnim = 0;
        }
      }

      if (tw.destroyAnim > 0) {
        tw.destroyAnim = Math.max(0, tw.destroyAnim - dt * 0.9);
        const p = 1 - tw.destroyAnim;
        tw.modelHolder.position.y = -p * 5.5;
        tw.modelHolder.rotation.z = p * 0.42;
        if (tw.destroyAnim === 0) {
          tw.modelHolder.position.y = 0;
          tw.modelHolder.rotation.z = 0;
          this._setTowerLevelModel(tw, 0);
        }
      }

      if (tw.level > 0) {
        // Color HP ring green/team -> yellow -> red
        if (tw.hpRatio < 0.35) tw.hpRing.material.color.setHex(0xff3b3b);
        else if (tw.hpRatio < 0.65) tw.hpRing.material.color.setHex(0xffc94a);
        else tw.hpRing.material.color.copy(TEAM_COLOR[tw.team]);

        // Shoot arrows at enemy front
        if (tw.shooting) {
          tw.shootTimer -= dt;
          if (tw.shootTimer <= 0) {
            tw.shootTimer = Math.max(0.28, 0.72 - tw.level * 0.14);
            const target = sampleLane(tw.laneId, tw.frontDist);
            const ty = getTerrainHeight(target.x, target.z) + 1.2;
            this.effects.spawnArrow(
              new THREE.Vector3(tw.spot.x, tw.spot.y + 6.5 + tw.level, tw.spot.z),
              new THREE.Vector3(
                target.x + (Math.random() - 0.5) * 3.0,
                ty,
                target.z + (Math.random() - 0.5) * 3.0
              ),
              tw.team
            );
          }
        }
      }
    }
  }
}
