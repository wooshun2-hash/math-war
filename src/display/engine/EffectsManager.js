// GPU Soft-Particle System (sparks, dust, smoke, fire embers, golden upgrade aura,
// sky-drop noise bonus, victory fireworks) + parabolic arrow/ballista projectiles + ground decals.
import * as THREE from 'three';

const MAX_PARTICLES = 1800;

export class EffectsManager {
  constructor(scene, quality = 'high') {
    this.scene = scene;
    this.particleScale = quality === 'high' ? 1.0 : quality === 'medium' ? 0.65 : 0.35;

    // Ring buffer GPU particle pool
    this.cursor = 0;
    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.velocities = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);
    this.sizes = new Float32Array(MAX_PARTICLES);
    this.life = new Float32Array(MAX_PARTICLES);
    this.maxLife = new Float32Array(MAX_PARTICLES);
    this.gravity = new Float32Array(MAX_PARTICLES);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES), 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (320.0 / max(10.0, -mv.z)), 1.0, 48.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.01) discard;
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float soft = pow(smoothstep(0.5, 0.0, d), 1.6);
          gl_FragColor = vec4(vColor, soft * vAlpha);
        }
      `,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.scene.add(this.points);

    // Parabolic arrow / ballista bolts
    this.arrows = [];
    this.arrowGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.2, 5);
    this.arrowGeo.rotateX(Math.PI / 2);
    this.fireArrowProto = { A: this._makeFireArrow(0x35a8ff), B: this._makeFireArrow(0xff4a4a) };
    this.arrowMatA = new THREE.MeshBasicMaterial({ color: 0x99d6ff });
    this.arrowMatB = new THREE.MeshBasicMaterial({ color: 0xffb38a });

    // Ground battle scorch decals disabled for a clean, bright battlefield
    this.decals = [];
  }

  // Oversized flaming arrow pointing +Z (the fletching carries the team color); clones share geometry & materials
  _makeFireArrow(teamColor) {
    const group = new THREE.Group();
    const add = (geo, color, z, extra = {}) => {
      geo.rotateX(Math.PI / 2);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, ...extra }));
      mesh.position.z = z;
      group.add(mesh);
    };
    const glow = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
    add(new THREE.CylinderGeometry(0.13, 0.13, 4.2, 6), 0x5a3a1e, 0); // shaft
    add(new THREE.ConeGeometry(0.34, 1.0, 6), 0xffe9a8, 2.5); // glowing arrowhead
    add(new THREE.ConeGeometry(0.42, 1.0, 4), teamColor, -1.9); // fletching
    // Flame tongues wrap the head and taper back along the shaft
    add(new THREE.ConeGeometry(0.62, 3.0, 8).rotateX(Math.PI), 0xff6a14, 0.9, { ...glow, opacity: 0.75 });
    add(new THREE.ConeGeometry(0.36, 1.9, 8).rotateX(Math.PI), 0xffd24a, 1.4, { ...glow, opacity: 0.9 });
    group.scale.setScalar(1.3); // readable on a classroom TV
    return group;
  }

  spawnGroundScorch() {
    // intentionally disabled
  }

  setQuality(quality) {
    this.particleScale = quality === 'high' ? 1.0 : quality === 'medium' ? 0.65 : 0.35;
  }

  _emit(x, y, z, vx, vy, vz, r, g, b, size, duration, grav = -9.8) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;

    this.positions[i * 3 + 0] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;

    this.velocities[i * 3 + 0] = vx;
    this.velocities[i * 3 + 1] = vy;
    this.velocities[i * 3 + 2] = vz;

    this.colors[i * 3 + 0] = r;
    this.colors[i * 3 + 1] = g;
    this.colors[i * 3 + 2] = b;

    this.sizes[i] = size;
    this.life[i] = duration;
    this.maxLife[i] = duration;
    this.gravity[i] = grav;
  }

  spawnClashSpark(x, y, z) {
    const n = Math.max(2, Math.round(6 * this.particleScale));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.0;
      this._emit(
        x, y, z,
        Math.cos(a) * spd, 2.5 + Math.random() * 4.5, Math.sin(a) * spd,
        1.0, 0.78 + Math.random() * 0.2, 0.28,
        2.2 + Math.random() * 1.4,
        0.35 + Math.random() * 0.25,
        -12
      );
    }
    // Dust puff
    this._emit(x, y - 0.8, z, (Math.random() - 0.5) * 1.5, 1.2, (Math.random() - 0.5) * 1.5, 0.55, 0.48, 0.38, 4.5, 0.7, 0.5);
  }

  spawnUltShockwave(x, y, z, team) {
    const n = Math.max(18, Math.round(52 * this.particleScale));
    const isA = team === 'A';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
      const spd = 7 + Math.random() * 11;
      const gold = i % 3 === 0;
      const r = gold ? 1.0 : isA ? 0.35 : 1.0;
      const g = gold ? 0.86 : isA ? 0.72 : 0.32;
      const b = gold ? 0.32 : isA ? 1.0 : 0.28;
      this._emit(
        x, y + 0.6, z,
        Math.cos(a) * spd, 4.5 + Math.random() * 7.5, Math.sin(a) * spd,
        r, g, b,
        4.2 + Math.random() * 2.6,
        0.75 + Math.random() * 0.45,
        -9.5
      );
    }
    this.spawnGroundScorch(x, y, z, 2.2);
  }

  spawnTorchEmber(x, y, z) {
    this._emit(
      x + (Math.random() - 0.5) * 0.6,
      y,
      z + (Math.random() - 0.5) * 0.6,
      (Math.random() - 0.5) * 0.8,
      2.2 + Math.random() * 2.4,
      (Math.random() - 0.5) * 0.8,
      1.0, 0.52 + Math.random() * 0.35, 0.12,
      2.4,
      0.7 + Math.random() * 0.5,
      1.2
    );
  }

  spawnSmoke(x, y, z) {
    this._emit(
      x, y, z,
      (Math.random() - 0.5) * 1.4,
      2.4 + Math.random() * 1.8,
      (Math.random() - 0.5) * 1.4,
      0.38, 0.35, 0.34,
      7.5 + Math.random() * 3.5,
      1.6 + Math.random() * 0.8,
      0.6
    );
  }

  spawnDustBurst(x, y, z, count = 24) {
    const n = Math.max(6, Math.round(count * this.particleScale));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 3.0 + Math.random() * 4.0;
      this._emit(
        x + Math.cos(a) * 1.8, y, z + Math.sin(a) * 1.8,
        Math.cos(a) * spd, 1.8 + Math.random() * 2.5, Math.sin(a) * spd,
        0.72, 0.62, 0.48,
        5.2,
        0.95 + Math.random() * 0.45,
        -2.5
      );
    }
  }

  spawnGoldAura(x, y, z, count = 32) {
    const n = Math.max(8, Math.round(count * this.particleScale));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 2.0 + Math.random() * 3.2;
      this._emit(
        x + Math.cos(a) * r, y + Math.random() * 2, z + Math.sin(a) * r,
        Math.cos(a) * 1.2, 5.5 + Math.random() * 5.0, Math.sin(a) * 1.2,
        1.0, 0.84, 0.25,
        3.6 + Math.random() * 2.0,
        1.1 + Math.random() * 0.6,
        1.5
      );
    }
  }

  spawnExplosion(x, y, z, scale = 1.0) {
    const n = Math.max(12, Math.round(42 * scale * this.particleScale));
    for (let i = 0; i < n; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.6;
      const spd = (4 + Math.random() * 11) * scale;
      const isFire = i < n * 0.65;
      this._emit(
        x, y, z,
        Math.cos(theta) * Math.sin(phi) * spd,
        Math.cos(phi) * spd + 3,
        Math.sin(theta) * Math.sin(phi) * spd,
        isFire ? 1.0 : 0.45,
        isFire ? 0.35 + Math.random() * 0.45 : 0.42,
        isFire ? 0.1 : 0.4,
        (isFire ? 4.8 : 7.8) * scale,
        0.7 + Math.random() * 0.8,
        isFire ? -9 : 1.2
      );
    }
  }

  spawnSkyDrop(x, y, z, team) {
    const isA = team === 'A';
    const n = Math.max(10, Math.round(30 * this.particleScale));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this._emit(
        x + Math.cos(a) * 2.5,
        y + 18 + Math.random() * 10,
        z + Math.sin(a) * 2.5,
        0, -24, 0,
        isA ? 0.35 : 1.0,
        isA ? 0.72 : 0.35,
        isA ? 1.0 : 0.35,
        4.2,
        0.95,
        0
      );
    }
  }

  spawnFirework(x, y, z, team) {
    const isA = team === 'A';
    const n = Math.max(16, Math.round(48 * this.particleScale));
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(1 - u * u);
      const spd = 8 + Math.random() * 9;
      const gold = i % 3 === 0;
      this._emit(
        x, y, z,
        rad * Math.cos(th) * spd,
        u * spd,
        rad * Math.sin(th) * spd,
        gold ? 1.0 : isA ? 0.3 : 1.0,
        gold ? 0.86 : isA ? 0.72 : 0.3,
        gold ? 0.28 : isA ? 1.0 : 0.3,
        3.6,
        1.2 + Math.random() * 0.6,
        -6.5
      );
    }
  }

  spawnUnitDissolve(x, y, z, team, kind = 'warrior') {
    const isA = team === 'A';
    const isElite = kind === 'elite';
    const isCav = kind === 'cavalry';
    const isArch = kind === 'archer';
    const baseCount = isCav || isElite ? 30 : 22;
    const n = Math.max(8, Math.round(baseCount * this.particleScale));
    const height = isCav ? 4.2 : isElite ? 4.4 : 3.2;
    const radius = isCav ? 1.55 : 0.95;

    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = Math.random() * radius;
      const py = y + 0.25 + Math.random() * height;
      const outSpd = 0.8 + Math.random() * 2.8;
      const upSpd = 2.0 + Math.random() * 4.8;

      let r, g, b;
      const pick = i % 4;
      if (isElite) {
        r = 1.0;
        g = pick === 0 ? 0.96 : 0.82 + Math.random() * 0.14;
        b = pick === 0 ? 0.72 : 0.22 + Math.random() * 0.2;
      } else if (pick === 0) {
        // Bright stardust sparkle
        r = 0.96;
        g = 0.95;
        b = 0.92;
      } else if (pick === 1) {
        // Soft ash / dust mote
        r = 0.76;
        g = 0.73;
        b = 0.68;
      } else if (isArch) {
        r = isA ? 0.34 : 1.0;
        g = isA ? 0.88 : 0.62;
        b = isA ? 0.96 : 0.32;
      } else {
        r = isA ? 0.38 : 1.0;
        g = isA ? 0.74 : 0.38;
        b = isA ? 1.0 : 0.34;
      }

      this._emit(
        x + Math.cos(a) * rr,
        py,
        z + Math.sin(a) * rr,
        Math.cos(a) * outSpd + (Math.random() - 0.5) * 1.2,
        upSpd,
        Math.sin(a) * outSpd + (Math.random() - 0.5) * 1.2,
        r, g, b,
        1.8 + Math.random() * 2.6,
        0.65 + Math.random() * 0.65,
        1.4
      );
    }
  }

  spawnDissolveWisp(x, y, z, team, kind = 'warrior') {
    const isA = team === 'A';
    const isElite = kind === 'elite';
    const n = Math.max(2, Math.round(4 * this.particleScale));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this._emit(
        x + Math.cos(a) * 0.5,
        y + Math.random() * 1.8,
        z + Math.sin(a) * 0.5,
        Math.cos(a) * 1.2,
        2.6 + Math.random() * 3.0,
        Math.sin(a) * 1.2,
        isElite ? 1.0 : isA ? 0.55 : 1.0,
        isElite ? 0.88 : isA ? 0.82 : 0.55,
        isElite ? 0.42 : isA ? 1.0 : 0.45,
        1.6 + Math.random() * 1.8,
        0.45 + Math.random() * 0.35,
        1.8
      );
    }
  }

  spawnArrow(start, end, team) {
    const mesh = new THREE.Mesh(this.arrowGeo, team === 'A' ? this.arrowMatA : this.arrowMatB);
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.arrows.push({
      mesh,
      start: start.clone(),
      end: end.clone(),
      t: 0,
      duration: 0.34,
      arcHeight: 2.0 + start.distanceTo(end) * 0.10,
    });
  }

  // Citadel volley: three flaming arrows loosed in quick succession, high arc, small fire burst on impact
  spawnFireArrows(start, end, team) {
    for (let i = 0; i < 3; i++) {
      const mesh = this.fireArrowProto[team].clone();
      mesh.visible = false; // shown once its launch delay (negative t) has passed
      this.scene.add(mesh);
      this.arrows.push({
        mesh,
        start: start.clone(),
        end: end.clone().add(new THREE.Vector3((Math.random() - 0.5) * 5, 0, (Math.random() - 0.5) * 5)),
        t: -i * 0.18,
        duration: 0.7,
        arcHeight: 7,
        fire: true,
        trail: 0,
      });
    }
  }

  update(dt) {
    const alphaAttr = this.points.geometry.attributes.aAlpha;
    const posAttr = this.points.geometry.attributes.position;

    let anyChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i] <= 0) {
        if (alphaAttr.array[i] !== 0) {
          alphaAttr.array[i] = 0;
          anyChanged = true;
        }
        continue;
      }
      anyChanged = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        alphaAttr.array[i] = 0;
        continue;
      }
      this.velocities[i * 3 + 1] += this.gravity[i] * dt;
      this.positions[i * 3 + 0] += this.velocities[i * 3 + 0] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;

      alphaAttr.array[i] = Math.min(1, this.life[i] / this.maxLife[i]);
    }

    if (anyChanged) {
      posAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      this.points.geometry.attributes.aColor.needsUpdate = true;
      this.points.geometry.attributes.aSize.needsUpdate = true;
    }

    // Update parabolic arrows (zero-allocation scratch vectors)
    if (!this._tmpP) {
      this._tmpP = new THREE.Vector3();
      this._tmpNext = new THREE.Vector3();
    }
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.t += dt / a.duration;
      if (a.t >= 1) {
        if (a.fire) this.spawnExplosion(a.end.x, a.end.y, a.end.z, 0.25);
        else this.spawnClashSpark(a.end.x, a.end.y, a.end.z);
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
        continue;
      }
      if (a.t < 0) continue;
      a.mesh.visible = true;
      this._tmpP.lerpVectors(a.start, a.end, a.t);
      this._tmpP.y += Math.sin(a.t * Math.PI) * a.arcHeight;
      const nextT = Math.min(1, a.t + 0.05);
      this._tmpNext.lerpVectors(a.start, a.end, nextT);
      this._tmpNext.y += Math.sin(nextT * Math.PI) * a.arcHeight;

      a.mesh.position.copy(this._tmpP);
      a.mesh.lookAt(this._tmpNext);

      if (a.fire) {
        // Ember trail, emitted by time so it looks the same at any frame rate
        a.trail += dt * 45 * this.particleScale;
        for (; a.trail >= 1; a.trail--) {
          this._emit(
            this._tmpP.x, this._tmpP.y, this._tmpP.z,
            (Math.random() - 0.5) * 1.6, 0.6 + Math.random() * 1.4, (Math.random() - 0.5) * 1.6,
            1.0, 0.35 + Math.random() * 0.4, 0.08,
            2.6 + Math.random() * 1.6,
            0.25 + Math.random() * 0.25,
            1.5
          );
        }
      }
    }
  }
}
