// Main Three.js WebGL2 RTS Battlefield Scene Controller
import * as THREE from 'three';
import { LANE_IDS, sampleLane, getTerrainHeight } from '../../../shared/map.js';
import { L } from '../../../shared/i18n.js';
import { loadAllAssets } from './AssetLoader.js';
import { TerrainBuilder } from './TerrainBuilder.js';
import { EnvironmentBuilder } from './EnvironmentBuilder.js';
import { EffectsManager } from './EffectsManager.js';
import { BuildingManager } from './BuildingManager.js';
import { UnitManager } from './UnitManager.js';
import { PostFX, QUALITY_PRESETS } from './PostFX.js';

export class BattleScene {
  constructor(canvas, worldOverlayEl, { quality = 'high', manualQuality = false } = {}) {
    this.canvas = canvas;
    this.worldOverlayEl = worldOverlayEl;
    this.quality = quality;
    this.manualQuality = manualQuality;

    // WebGL2 check
    const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
    if (!gl) {
      throw new Error('WEBGL2_UNSUPPORTED');
    }

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      context: gl,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.viewW = 1280;
    this.viewH = 720;

    this.scene = new THREE.Scene();

    // Fixed RTS Perspective Camera (~54 deg downward tilt, narrow 34 deg FOV framing entire 16:9 battlefield)
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 10, 900);
    this.baseCamPos = new THREE.Vector3(0, 198, 148);
    this.baseCamLook = new THREE.Vector3(0, 2, 2);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseCamLook);

    this.shakeIntensity = 0;
    this.shakeTime = 0;
    this.zoomPulse = 0;
    this.time = 0;

    this.snapshot = null;
    this.interpFronts = { top: 0, mid: 0, bot: 0 };
    this.initializedFronts = false;

    // Performance & adaptive quality monitor (zero-allocation ring buffer)
    this._frameBuf = new Float32Array(60);
    this._frameIdx = 0;
    this._frameCount = 0;
    this._frameSum = 0;
    this.avgFrameMs = 16.6;
    this.lowFpsStreak = 0;
    this.lastRafMs = 0;
    this.lastRenderMs = 0;
    this.running = false;
    this.ready = false;

    // World-space DOM badges cache
    this.frontBadges = {};
    this.slotBadges = new Map();
    this.towerBadges = new Map();
    this._projVec = new THREE.Vector3();
    this._projOut = { x: 0, y: 0, visible: false };
    this._badgeTick = 0;
  }

  async init(onProgress) {
    this.assets = await loadAllAssets(this.renderer, onProgress);

    this.terrain = new TerrainBuilder(this.scene, this.assets.textures, this.assets.envMap);
    this.env = new EnvironmentBuilder(this.scene, this.assets, this.quality);
    this.effects = new EffectsManager(this.scene, this.quality);
    this.buildings = new BuildingManager(
      this.scene,
      this.assets,
      this.effects,
      (intensity, duration) => this.triggerCameraShake(intensity, duration)
    );
    this.units = new UnitManager(this.scene, this.assets, this.effects, this.quality);
    this.postfx = new PostFX(this.renderer, this.scene, this.camera, this.quality);

    this._initWorldBadges();
    this.resize();
    this.renderer.shadowMap.needsUpdate = true;
    this.ready = true;
    this.startLoop();
  }

  _initWorldBadges() {
    if (!this.worldOverlayEl) return;
    this.worldOverlayEl.innerHTML = '';
    for (const laneId of LANE_IDS) {
      const el = document.createElement('div');
      el.className = 'world-front-badge';
      el.innerHTML = `
        <div class="wfb-tag"></div>
        <div class="wfb-bar">
          <div class="wfb-a" style="width:50%"></div>
          <div class="wfb-b" style="width:50%"></div>
        </div>
        <div class="wfb-nums"><span class="num-a">0</span><span class="num-b">0</span></div>
      `;
      el.style.display = 'none';
      this.worldOverlayEl.appendChild(el);
      this.frontBadges[laneId] = {
        el,
        tag: el.querySelector('.wfb-tag'),
        barA: el.querySelector('.wfb-a'),
        barB: el.querySelector('.wfb-b'),
        numA: el.querySelector('.num-a'),
        numB: el.querySelector('.num-b'),
        lastPowA: -1,
        lastPowB: -1,
        lastTag: '',
      };
    }
  }

  triggerCameraShake(intensity = 1.4, duration = 0.5) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.zoomPulse = 1.0;
  }

  setQuality(q) {
    if (this.quality === q) return;
    this.quality = q;
    this.postfx?.setQuality(q);
    this.env?.setShadowQuality(q);
    this.units?.setQuality(q);
    this.effects?.setQuality(q);
    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.viewW = w;
    this.viewH = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.postfx?.setSize(w, h);
  }

  applySnapshot(snap) {
    if (!snap) return;
    this.snapshot = snap;
    if (!this.initializedFronts && snap.lanes) {
      for (const id of LANE_IDS) {
        this.interpFronts[id] = snap.lanes[id].front;
      }
      this.initializedFronts = true;
    }
    if (this.ready) {
      this.buildings.syncSnapshot(snap);
      if (snap.events && snap.events.length) {
        this.buildings.handleEvents(snap.events);
        for (const ev of snap.events) {
          if (ev.type === 'tower_build' || ev.type === 'tower_upgrade' || ev.type === 'tower_destroy' || ev.type === 'base_upgrade') {
            this.renderer.shadowMap.needsUpdate = true;
          }
          if (ev.type === 'ult_purge' && this.effects) {
            const fracs = ev.team === 'A' ? [0.16, 0.32, 0.48] : [0.84, 0.68, 0.52];
            for (const laneId of LANE_IDS) {
              for (const frac of fracs) {
                const pt = sampleLane(laneId, frac);
                const y = getTerrainHeight(pt.x, pt.z);
                this.effects.spawnUltShockwave(pt.x, y, pt.z, ev.team);
              }
            }
          }
          if ((ev.type === 'obj_start' || ev.type === 'obj_win') && this.effects) {
            const cy = getTerrainHeight(0, 0);
            this.effects.spawnGoldAura(0, cy + 2.5, 0, 55);
            this.effects.spawnUltShockwave(0, cy + 0.5, 0, ev.team || 'A');
            if (ev.type === 'obj_win' && (ev.objType === 'dragon' || ev.objType === 'baron')) {
              // Dramatic purge shockwaves sweeping all 3 lanes (Baron = full wipe, Dragon = half wipe)
              const fracs = ev.objType === 'baron' ? [0.2, 0.4, 0.6, 0.8] : [0.3, 0.5, 0.7];
              for (const laneId of LANE_IDS) {
                for (const frac of fracs) {
                  const pt = sampleLane(laneId, frac);
                  const y = getTerrainHeight(pt.x, pt.z);
                  this.effects.spawnUltShockwave(pt.x, y, pt.z, ev.team || 'A');
                }
              }
            }
            this.triggerCameraShake(1.4, 0.45);
          }
          if (ev.type === 'hero_summon' && this.effects) {
            const pt = sampleLane(ev.lane || 'mid', ev.team === 'A' ? 0.08 : 0.92);
            const y = getTerrainHeight(pt.x, pt.z);
            this.effects.spawnGoldAura(pt.x, y + 2.0, pt.z, 32);
          }
        }
      }
    }
  }

  pauseLoop() {
    this.running = false;
  }

  stepFrames(count = 4, dt = 0.05) {
    let totalMs = 0;
    for (let i = 0; i < count; i++) {
      const t0 = performance.now();
      this._update(dt);
      this.postfx.render(dt);
      totalMs += performance.now() - t0;
    }
    this.avgFrameMs = totalMs / Math.max(1, count);
    return this.avgFrameMs;
  }

  startLoop() {
    if (this.running) return;
    this.running = true;
    this.lastRafMs = performance.now();
    this.lastRenderMs = this.lastRafMs;
    const step = (now) => {
      if (!this.running) return;
      requestAnimationFrame(step);

      // Pause 3D rendering completely while tab is hidden
      if (document.hidden) {
        this.lastRafMs = now;
        this.lastRenderMs = now;
        return;
      }

      // Apply 30fps frame limiter in 'low' quality mode to keep classroom laptops cool
      const fpsCap = QUALITY_PRESETS[this.quality]?.fpsCap || 60;
      if (fpsCap < 55 && now - this.lastRenderMs < 1000 / (fpsCap + 2)) {
        return;
      }
      this.lastRenderMs = now;

      const rawDt = Math.max(0.001, (now - this.lastRafMs) / 1000);
      this.lastRafMs = now;
      const dt = Math.min(0.1, rawDt);

      const t0 = performance.now();
      this._update(dt);
      this.postfx.render(dt);
      const renderMs = performance.now() - t0;

      // Zero-allocation rolling 60-frame average
      const prev = this._frameBuf[this._frameIdx];
      this._frameBuf[this._frameIdx] = renderMs;
      this._frameSum += renderMs - prev;
      this._frameIdx = (this._frameIdx + 1) % 60;
      if (this._frameCount < 60) this._frameCount++;
      this.avgFrameMs = this._frameSum / this._frameCount;

      if (!this.manualQuality && this._frameCount === 60) {
        if (this.avgFrameMs > 24) {
          this.lowFpsStreak++;
          if (this.lowFpsStreak > 45) {
            this.lowFpsStreak = 0;
            if (this.quality === 'high') this.setQuality('medium');
            else if (this.quality === 'medium') this.setQuality('low');
          }
        } else {
          this.lowFpsStreak = 0;
        }
      }
    };
    requestAnimationFrame(step);
  }

  _update(dt) {
    this.time += dt;

    // Smoothly interpolate frontline positions between 200ms server snapshots
    const frontFracs = {};
    if (this.snapshot?.lanes) {
      for (const id of LANE_IDS) {
        const l = this.snapshot.lanes[id];
        this.interpFronts[id] += (l.front - this.interpFronts[id]) * Math.min(1, dt * 7);
        frontFracs[id] = this.interpFronts[id] / l.total;
      }
    }

    // Subtle cinematic camera drift + shake + zoom pulse
    const driftX = Math.sin(this.time * 0.14) * 2.4;
    const driftY = Math.cos(this.time * 0.11) * 1.1;
    const driftZ = Math.sin(this.time * 0.09) * 1.4;

    let sx = 0, sy = 0, sz = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const amt = this.shakeIntensity * (this.shakeTime * 2);
      sx = (Math.random() - 0.5) * amt;
      sy = (Math.random() - 0.5) * amt;
      sz = (Math.random() - 0.5) * amt;
    }
    if (this.zoomPulse > 0) {
      this.zoomPulse = Math.max(0, this.zoomPulse - dt * 2.4);
    }

    this.camera.position.set(
      this.baseCamPos.x + driftX + sx,
      this.baseCamPos.y + driftY + sy - this.zoomPulse * 4.5,
      this.baseCamPos.z + driftZ + sz - this.zoomPulse * 3.0
    );
    this.camera.lookAt(this.baseCamLook.x + sx * 0.4, this.baseCamLook.y, this.baseCamLook.z + sz * 0.4);

    // Update subsystems
    this.terrain.update(dt, frontFracs);
    this.env.update(dt);
    this.buildings.update(dt, this.snapshot);
    this.units.update(dt, this.snapshot, this.interpFronts);
    this.effects.update(dt);
    this._updateWorldBadges();
  }

  _projectToScreen(x, y, z) {
    this._projVec.set(x, y, z).project(this.camera);
    this._projOut.x = (this._projVec.x * 0.5 + 0.5) * this.viewW;
    this._projOut.y = (-this._projVec.y * 0.5 + 0.5) * this.viewH;
    this._projOut.visible = this._projVec.z < 1;
    return this._projOut;
  }

  _updateWorldBadges() {
    if (!this.worldOverlayEl || !this.snapshot) return;
    this._badgeTick++;
    if (this.quality !== 'high' && (this._badgeTick & 1) === 1) return;

    // 1. Frontline troop ratio bars & clash/breakthrough tags (cached refs, zero forced reflow)
    for (const laneId of LANE_IDS) {
      const b = this.frontBadges[laneId];
      if (!b) continue;
      const lane = this.snapshot.lanes[laneId];
      const powA = Math.round(lane.pool.A.n + 8 * lane.pool.A.e);
      const powB = Math.round(lane.pool.B.n + 8 * lane.pool.B.e);
      if (powA + powB < 1) {
        if (b.el.style.display !== 'none') b.el.style.display = 'none';
        continue;
      }

      const dist = this.interpFronts[laneId];
      const s = sampleLane(laneId, dist);
      const y = getTerrainHeight(s.x, s.z) + 6.4;
      const scr = this._projectToScreen(s.x, y, s.z);
      if (!scr.visible) {
        if (b.el.style.display !== 'none') b.el.style.display = 'none';
        continue;
      }

      if (b.el.style.display !== 'flex') b.el.style.display = 'flex';
      const rx = Math.round(scr.x);
      const ry = Math.round(scr.y);
      if (b.lastX !== rx || b.lastY !== ry) {
        b.lastX = rx;
        b.lastY = ry;
        b.el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
      }

      if (b.lastPowA !== powA || b.lastPowB !== powB) {
        b.lastPowA = powA;
        b.lastPowB = powB;
        const pctA = Math.round((powA / Math.max(1, powA + powB)) * 100);
        b.barA.style.width = `${pctA}%`;
        b.barB.style.width = `${100 - pctA}%`;
        b.numA.textContent = powA;
        b.numB.textContent = powB;
      }

      const frac = dist / lane.total;
      let nextTag = '';
      let nextCls = 'wfb-tag';
      if (frac > 0.82 || frac < 0.18) {
        nextTag = L('🔥 돌파 임박!', '🔥 Breaking Through!');
        nextCls = 'wfb-tag urgent';
      } else if (lane.clashing && powA + powB >= 45) {
        nextTag = L('⚔️ 대규모 격전', '⚔️ Major Clash');
        nextCls = 'wfb-tag clash';
      }
      if (b.lastTag !== nextTag) {
        b.lastTag = nextTag;
        b.tag.textContent = nextTag;
        b.tag.className = nextCls;
      }
    }

    // 2. Empty buildable tower slot labels
    const activeKeys = new Set();
    for (const slot of this.buildings.emptyLabels) {
      activeKeys.add(slot.key);
      let el = this.slotBadges.get(slot.key);
      if (!el) {
        el = document.createElement('div');
        el.className = `world-slot-badge team-${slot.team}`;
        this.worldOverlayEl.appendChild(el);
        this.slotBadges.set(slot.key, el);
      }
      const nextLabel = slot.destroyed ? L('재건 가능', 'Can Rebuild') : L('건설 가능', 'Can Build');
      if (el._lastText !== nextLabel) {
        el._lastText = nextLabel;
        el.textContent = nextLabel;
      }
      const scr = this._projectToScreen(slot.x, slot.y, slot.z);
      if (scr.visible) {
        if (el.style.display !== 'block') el.style.display = 'block';
        const rx = Math.round(scr.x);
        const ry = Math.round(scr.y);
        if (el._lastX !== rx || el._lastY !== ry) {
          el._lastX = rx;
          el._lastY = ry;
          el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
        }
      } else if (el.style.display !== 'none') {
        el.style.display = 'none';
      }
    }
    for (const [k, el] of this.slotBadges) {
      if (!activeKeys.has(k)) {
        el.remove();
        this.slotBadges.delete(k);
      }
    }

    // 3. Built tower floating HP bars (cached refs, zero forced reflow)
    const activeTowerKeys = new Set();
    for (const tw of this.buildings.towerLabels || []) {
      activeTowerKeys.add(tw.key);
      let b = this.towerBadges.get(tw.key);
      if (!b) {
        const el = document.createElement('div');
        el.className = `world-tower-hp team-${tw.team}`;
        el.innerHTML = `
          <div class="wth-top"><span class="wth-lv"></span><span class="wth-num"></span></div>
          <div class="wth-track"><div class="wth-fill"></div></div>
        `;
        this.worldOverlayEl.appendChild(el);
        b = {
          el,
          lv: el.querySelector('.wth-lv'),
          num: el.querySelector('.wth-num'),
          fill: el.querySelector('.wth-fill'),
          lastHp: -1,
          lastLv: -1,
          lastX: -9999,
          lastY: -9999,
        };
        this.towerBadges.set(tw.key, b);
      }
      if (b.lastHp !== tw.hp || b.lastLv !== tw.level) {
        b.lastHp = tw.hp;
        b.lastLv = tw.level;
        const pct = Math.max(0, Math.min(100, (tw.hp / Math.max(1, tw.maxHp)) * 100));
        b.lv.textContent = tw.level >= 2 ? L('2차', 'Inner') : L('1차', 'Outer');
        b.num.textContent = `${tw.hp}`;
        b.fill.style.width = `${pct}%`;
      }
      const scr = this._projectToScreen(tw.x, tw.y, tw.z);
      if (scr.visible) {
        if (b.el.style.display !== 'flex') b.el.style.display = 'flex';
        const rx = Math.round(scr.x);
        const ry = Math.round(scr.y);
        if (b.lastX !== rx || b.lastY !== ry) {
          b.lastX = rx;
          b.lastY = ry;
          b.el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
        }
      } else {
        if (b.el.style.display !== 'none') b.el.style.display = 'none';
      }
    }
    for (const [k, b] of this.towerBadges) {
      if (!activeTowerKeys.has(k)) {
        b.el.remove();
        this.towerBadges.delete(k);
      }
    }
  }
}
