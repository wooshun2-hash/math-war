// Lighting (warm directional sun + soft shadows + hemisphere + fog),
// gradient sky dome, InstancedMesh forests/rocks/mountains with wind vertex sway,
// and ambient sunlit dust/pollen GPU particles.
import * as THREE from 'three';
import {
  MAP_WIDTH,
  MAP_DEPTH,
  BASE_POS,
  WATER_LEVEL,
  getTerrainHeight,
  distToNearestLane,
  distToRiver,
} from '../../../shared/map.js';

function seededRng(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function collectMeshParts(root) {
  const parts = [];
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      const geo = obj.geometry.clone();
      geo.applyMatrix4(obj.matrixWorld);
      parts.push({ geo, mat: obj.material });
    }
  });
  return parts;
}

export class EnvironmentBuilder {
  constructor(scene, assets, quality = 'high') {
    this.scene = scene;
    this.assets = assets;
    this.windUniform = { value: 0 };
    this.sunLight = null;
    this.pollenPoints = null;

    this._setupSkyAndFog();
    this._setupLights(quality);
    this._placeInstancedNature();
    this._buildAmbientParticles();
  }

  _setupSkyAndFog() {
    if (this.assets.envMap) {
      this.scene.environment = this.assets.envMap;
      this.scene.environmentIntensity = 0.55;
    }

    // Crisp atmospheric depth haze (low density so battlefield stays vivid & sharp)
    this.scene.fog = new THREE.FogExp2(0xd8e6f4, 0.00055);

    // Gradient sky dome
    const skyGeo = new THREE.SphereGeometry(420, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x285a94) },
        uMid: { value: new THREE.Color(0x7cb3e2) },
        uHorizon: { value: new THREE.Color(0xf6dfb8) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.25, h));
          col = mix(col, uTop, smoothstep(0.25, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));
  }

  _setupLights(quality) {
    // Warm Civ6 / LoL golden sunlight with crisp deep shadows
    const sun = new THREE.DirectionalLight(0xffe8bf, 3.25);
    sun.position.set(82, 112, 62);
    sun.castShadow = true;

    const shadowRes = quality === 'low' ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowRes, shadowRes);
    sun.shadow.camera.near = 25;
    sun.shadow.camera.far = 320;
    const d = 132;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d * 0.85;
    sun.shadow.camera.bottom = -d * 0.85;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
    this.scene.add(sun);
    this.sunLight = sun;

    // Sky-ground hemisphere fill for rich shadowed valleys
    const hemi = new THREE.HemisphereLight(0x9ac8ff, 0x3b3d28, 0.72);
    this.scene.add(hemi);

    // Cool rim light from NW to separate silhouettes
    const rim = new THREE.DirectionalLight(0x7caeff, 0.65);
    rim.position.set(-90, 58, -72);
    this.scene.add(rim);
  }

  setShadowQuality(quality) {
    if (!this.sunLight) return;
    const res = quality === 'low' ? 1024 : 2048;
    if (this.sunLight.shadow.mapSize.x !== res) {
      this.sunLight.shadow.mapSize.set(res, res);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  _applyWindSway(material) {
    const mat = material.clone();
    const uTime = this.windUniform;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uWindTime;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float swayAmt = max(0.0, position.y - 0.1) * 0.045;
          vec4 instPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float phase = instPos.x * 0.17 + instPos.z * 0.13;
          transformed.x += sin(uWindTime * 1.9 + phase) * swayAmt;
          transformed.z += cos(uWindTime * 1.5 + phase * 1.3) * swayAmt * 0.7;
          `
        );
    };
    return mat;
  }

  _placeInstancedNature() {
    const rng = seededRng(2026);
    const treeTransforms = { pineTree: [], tree1: [], tree2: [] };
    const rockTransforms = { rock1: [], rock2: [], rock3: [] };
    const mountainTransforms = [];

    const dummy = new THREE.Object3D();

    // 1. Place ~320 lush stylized trees (normalized height ~7..13 units)
    let tries = 0;
    while (tries < 2400 && treeTransforms.pineTree.length + treeTransforms.tree1.length + treeTransforms.tree2.length < 320) {
      tries++;
      const x = (rng() - 0.5) * (MAP_WIDTH + 8);
      const z = (rng() - 0.5) * (MAP_DEPTH + 8);
      const laneD = distToNearestLane(x, z).dist;
      const riverD = distToRiver(x, z);
      const baseD = Math.min(
        Math.hypot(x - BASE_POS.A.x, z - BASE_POS.A.z),
        Math.hypot(x - BASE_POS.B.x, z - BASE_POS.B.z)
      );
      if (laneD < 9.5 || riverD < 7.5 || baseD < 23.0) continue;

      const y = getTerrainHeight(x, z);
      if (y < WATER_LEVEL + 0.8 || y > 13.5) continue;

      const key = y > 6.5 ? 'pineTree' : rng() < 0.5 ? 'pineTree' : rng() < 0.78 ? 'tree1' : 'tree2';
      const baseScale = key === 'pineTree' ? 14.0 : 10.5;
      const scale = baseScale * (0.78 + rng() * 0.45);
      dummy.position.set(x, y - 0.35, z);
      dummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();

      treeTransforms[key].push(dummy.matrix.clone());
    }

    // 2. Place ~110 rocks along riverbanks, cliffs, and jungle clearings
    tries = 0;
    while (tries < 900 && rockTransforms.rock1.length + rockTransforms.rock2.length + rockTransforms.rock3.length < 110) {
      tries++;
      const x = (rng() - 0.5) * (MAP_WIDTH + 6);
      const z = (rng() - 0.5) * (MAP_DEPTH + 6);
      const laneD = distToNearestLane(x, z).dist;
      const baseD = Math.min(
        Math.hypot(x - BASE_POS.A.x, z - BASE_POS.A.z),
        Math.hypot(x - BASE_POS.B.x, z - BASE_POS.B.z)
      );
      if (laneD < 8.0 || baseD < 22.0) continue;

      const y = getTerrainHeight(x, z);
      if (y < WATER_LEVEL - 0.2) continue;

      const scale = 4.8 + rng() * 5.2;
      dummy.position.set(x, y - 0.5, z);
      dummy.rotation.set(rng() * 0.18, rng() * Math.PI * 2, rng() * 0.18);
      dummy.scale.set(scale, scale * (0.7 + rng() * 0.45), scale);
      dummy.updateMatrix();

      const rKey = rng() < 0.34 ? 'rock1' : rng() < 0.67 ? 'rock2' : 'rock3';
      rockTransforms[rKey].push(dummy.matrix.clone());
    }

    // 3. Place dramatic low-poly mountain peaks along NORTH, WEST, and EAST backdrop only
    // (Keep south foreground clear so the RTS camera has 100% unobstructed view of bot lane!)
    const rimPoints = [
      [-114, -56], [-92, -64], [-62, -66], [-24, -66], [14, -66], [52, -66], [96, -62],
      [-116, -22], [-116, 12], [116, -26], [116, 12],
    ];
    for (const [mx, mz] of rimPoints) {
      const y = getTerrainHeight(mx, mz);
      dummy.position.set(mx, y - 3.0, mz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(20 + rng() * 6, 15 + rng() * 6, 20 + rng() * 6);
      dummy.updateMatrix();
      mountainTransforms.push(dummy.matrix.clone());
    }

    // Build InstancedMeshes
    const addInstanced = (modelKey, matrices, useWind = false) => {
      if (!matrices.length || !this.assets.models[modelKey]) return;
      const parts = collectMeshParts(this.assets.models[modelKey].scene);
      for (const part of parts) {
        const mat = useWind ? this._applyWindSway(part.mat) : part.mat;
        const im = new THREE.InstancedMesh(part.geo, mat, matrices.length);
        im.castShadow = true;
        im.receiveShadow = true;
        for (let i = 0; i < matrices.length; i++) {
          im.setMatrixAt(i, matrices[i]);
        }
        im.instanceMatrix.needsUpdate = true;
        this.scene.add(im);
      }
    };

    for (const [k, mats] of Object.entries(treeTransforms)) addInstanced(k, mats, true);
    for (const [k, mats] of Object.entries(rockTransforms)) addInstanced(k, mats, false);
    addInstanced('mountain', mountainTransforms, false);

    // Decorative Windmills in peaceful rear corners of each team's territory
    if (this.assets.models.windmill) {
      const wmSpots = [
        { x: -64, z: 54, rot: 0.5 },
        { x: 64, z: -54, rot: -2.5 },
      ];
      for (const sp of wmSpots) {
        const wm = this.assets.models.windmill.scene.clone(true);
        wm.position.set(sp.x, getTerrainHeight(sp.x, sp.z) - 0.1, sp.z);
        wm.rotation.y = sp.rot;
        wm.scale.setScalar(8.5);
        this.scene.add(wm);
      }
    }
  }

  _buildAmbientParticles() {
    // Floating sunlit dust/pollen motes drifting gently above the battlefield
    const count = 260;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const rng = seededRng(909);
    for (let i = 0; i < count; i++) {
      positions[i * 3 + 0] = (rng() - 0.5) * MAP_WIDTH;
      positions[i * 3 + 1] = 2.5 + rng() * 18.0;
      positions[i * 3 + 2] = (rng() - 0.5) * MAP_DEPTH;
      phases[i] = rng() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: this.windUniform,
      },
      vertexShader: `
        attribute float aPhase;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.45 + aPhase) * 2.5;
          p.y += cos(uTime * 0.38 + aPhase * 1.7) * 1.1;
          p.z += cos(uTime * 0.4 + aPhase * 0.8) * 2.0;
          vAlpha = 0.25 + 0.35 * sin(uTime * 1.2 + aPhase);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(240.0 / -mv.z, 2.0, 7.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.05, d);
          gl_FragColor = vec4(1.0, 0.94, 0.72, soft * vAlpha);
        }
      `,
    });

    this.pollenPoints = new THREE.Points(geo, mat);
    this.scene.add(this.pollenPoints);
  }

  update(dt) {
    this.windUniform.value += dt;
  }
}
