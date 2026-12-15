// High-detail heightmap terrain with 5-layer PBR splat shader, flowing reflective river,
// stone bridges, and glowing lane territory energy streams.
import * as THREE from 'three';
import {
  MAP_WIDTH,
  MAP_DEPTH,
  WATER_LEVEL,
  LANE_IDS,
  LANES,
  RIVER,
  BASE_POS,
  getTerrainHeight,
  distToNearestLane,
  distToRiver,
  sampleLane,
} from '../../../shared/map.js';

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export class TerrainBuilder {
  constructor(scene, textures, envMap) {
    this.scene = scene;
    this.textures = textures;
    this.envMap = envMap;
    this.uniforms = {
      uTime: { value: 0 },
    };
    this.energyMeshes = {};
    this.waterMesh = null;

    this._buildTerrainMesh();
    this._buildWater();
    this._buildBridges();
    this._buildLaneEnergyLines();
  }

  _buildTerrainMesh() {
    const segX = 200;
    const segZ = 128;
    const geo = new THREE.PlaneGeometry(MAP_WIDTH + 30, MAP_DEPTH + 30, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const count = pos.count;
    // Splat weights stored in vertex attributes:
    // aSplat: x=roadMask, y=dirtMask, z=rockMask, w=snowMask
    // aWheel: x=wheelTrackMask, y=riverBankMask
    const splatArr = new Float32Array(count * 4);
    const detailArr = new Float32Array(count * 2);

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);
    }
    geo.computeVertexNormals();
    const norm = geo.attributes.normal;

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = norm.getY(i);
      const slope = 1 - Math.max(0, Math.min(1, ny));

      const laneD = distToNearestLane(x, z).dist;
      const riverD = distToRiver(x, z);
      const baseD = Math.min(
        Math.hypot(x - BASE_POS.A.x, z - BASE_POS.A.z),
        Math.hypot(x - BASE_POS.B.x, z - BASE_POS.B.z)
      );

      // Road mask (cobblestone lane + citadel plaza)
      const roadLane = 1 - smoothstep(3.0, 5.8, laneD);
      const roadPlaza = 1 - smoothstep(12.5, 17.5, baseD);
      const roadMask = Math.max(roadLane, roadPlaza);

      // Dirt shoulder around roads and riverbanks
      const roadEdge = smoothstep(2.6, 4.8, laneD) * (1 - smoothstep(4.8, 8.6, laneD));
      const riverBank = 1 - smoothstep(3.5, 10.5, riverD);
      const dirtMask = Math.min(1, roadEdge * 0.85 + riverBank * 0.9);

      // Rock on steep cliffs & high elevation
      const rockMask = Math.min(1, smoothstep(0.14, 0.36, slope) + smoothstep(8.2, 13.5, y) * 0.75);

      // Snow on mountain peaks
      const snowMask = smoothstep(13.2, 17.8, y) * (1 - smoothstep(0.35, 0.55, slope));

      // Wheel ruts along lane (~1.4 units off center)
      const wheelTrack = Math.exp(-Math.pow((laneD - 1.45) / 0.52, 2)) * roadLane;

      splatArr[i * 4 + 0] = roadMask;
      splatArr[i * 4 + 1] = dirtMask;
      splatArr[i * 4 + 2] = rockMask;
      splatArr[i * 4 + 3] = snowMask;

      detailArr[i * 2 + 0] = wheelTrack;
      detailArr[i * 2 + 1] = riverBank;
    }

    geo.setAttribute('aSplat', new THREE.BufferAttribute(splatArr, 4));
    geo.setAttribute('aDetail', new THREE.BufferAttribute(detailArr, 2));

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.04,
    });

    const tex = this.textures;
    const sharedTime = this.uniforms.uTime;

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = sharedTime;
      shader.uniforms.uGrassDiff = { value: tex.grassDiff };
      shader.uniforms.uGrassNor = { value: tex.grassNor };
      shader.uniforms.uDirtDiff = { value: tex.dirtDiff };
      shader.uniforms.uRockDiff = { value: tex.rockDiff };
      shader.uniforms.uRockNor = { value: tex.rockNor };
      shader.uniforms.uSnowDiff = { value: tex.snowDiff };
      shader.uniforms.uRoadDiff = { value: tex.roadDiff };
      shader.uniforms.uRoadNor = { value: tex.roadNor };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 aSplat;
          attribute vec2 aDetail;
          varying vec4 vSplat;
          varying vec2 vDetail;
          varying vec3 vWorldPos;
          `
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vSplat = aSplat;
          vDetail = aDetail;
          vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform sampler2D uGrassDiff;
          uniform sampler2D uGrassNor;
          uniform sampler2D uDirtDiff;
          uniform sampler2D uRockDiff;
          uniform sampler2D uRockNor;
          uniform sampler2D uSnowDiff;
          uniform sampler2D uRoadDiff;
          uniform sampler2D uRoadNor;
          varying vec4 vSplat;
          varying vec2 vDetail;
          varying vec3 vWorldPos;

          float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }
          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }
          // Anti-tiling dual-scale texture sample
          vec3 sampleAntiTile(sampler2D samp, vec2 uv, float macro) {
            vec3 c1 = texture2D(samp, uv).rgb;
            vec3 c2 = texture2D(samp, uv * 0.37 + vec2(macro * 0.25, -macro * 0.18)).rgb;
            return mix(c1, c2, 0.42);
          }
          `
        )
        .replace(
          '#include <map_fragment>',
          `
          vec2 wp = vWorldPos.xz;
          float macro = vnoise(wp * 0.032) * 0.65 + vnoise(wp * 0.085) * 0.35;
          vec2 uvGrass = wp * 0.085;
          vec2 uvDirt  = wp * 0.095;
          vec2 uvRock  = wp * 0.068;
          vec2 uvRoad  = wp * 0.145;
          vec2 uvSnow  = wp * 0.08;

          vec3 colGrass = sampleAntiTile(uGrassDiff, uvGrass, macro) * vec3(0.68, 1.08, 0.52);
          // Warm sunlit meadow color variation (Civ VI / LoL palette)
          colGrass *= mix(vec3(0.76, 0.94, 0.62), vec3(1.18, 1.08, 0.72), macro);

          vec3 colDirt = sampleAntiTile(uDirtDiff, uvDirt, macro) * vec3(1.06, 0.86, 0.64);
          vec3 colRock = sampleAntiTile(uRockDiff, uvRock, macro) * vec3(0.78, 0.75, 0.72);
          vec3 colRoad = sampleAntiTile(uRoadDiff, uvRoad, macro) * vec3(1.22, 1.08, 0.84);
          vec3 colSnow = texture2D(uSnowDiff, uvSnow).rgb * vec3(0.95, 0.98, 1.04);

          float wRoad = clamp(vSplat.x, 0.0, 1.0);
          float wDirt = clamp(vSplat.y, 0.0, 1.0);
          float wRock = clamp(vSplat.z, 0.0, 1.0);
          float wSnow = clamp(vSplat.w, 0.0, 1.0);

          vec3 baseCol = colGrass;
          baseCol = mix(baseCol, colDirt, wDirt * 0.85);
          baseCol = mix(baseCol, colRock, wRock);
          baseCol = mix(baseCol, colSnow, wSnow);
          baseCol = mix(baseCol, colRoad, wRoad);

          // Darken subtle wheel tracks on road
          baseCol *= (1.0 - vDetail.x * 0.24);
          // Wet dark riverbank near water level
          float wet = smoothstep(0.6, -0.45, vWorldPos.y);
          baseCol *= mix(1.0, 0.56, wet);

          // Subtle team-side biome tint (cool lush west / warm golden-autumn east)
          float sideTint = smoothstep(-90.0, 90.0, vWorldPos.x - vWorldPos.z * 0.45);
          baseCol *= mix(vec3(0.95, 1.0, 1.04), vec3(1.05, 0.99, 0.94), sideTint);

          // Drifting soft cloud shadows across battlefield
          vec2 cloudUv = wp * 0.011 + vec2(uTime * 0.018, uTime * 0.009);
          float cloud = vnoise(cloudUv) * 0.65 + vnoise(cloudUv * 2.1 + 3.1) * 0.35;
          float cloudShade = mix(0.82, 1.04, smoothstep(0.32, 0.74, cloud));
          baseCol *= cloudShade;

          diffuseColor.rgb *= baseCol;
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float wetR = smoothstep(0.5, -0.45, vWorldPos.y);
          roughnessFactor = mix(roughnessFactor, 0.25, wetR);
          roughnessFactor = mix(roughnessFactor, 0.68, clamp(vSplat.x, 0.0, 1.0));
          `
        );
    };

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    this.scene.add(mesh);
    this.terrainMesh = mesh;
  }

  _buildWater() {
    // River plane covering the carved river bed with animated dual-layer normal ripples,
    // shore foam, and sky Fresnel reflection.
    const geo = new THREE.PlaneGeometry(MAP_WIDTH + 20, MAP_DEPTH + 20, 110, 80);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const depthArr = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const terrainY = getTerrainHeight(x, z);
      depthArr[i] = Math.max(0, WATER_LEVEL - terrainY);
    }
    geo.setAttribute('aDepth', new THREE.BufferAttribute(depthArr, 1));

    const waterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: this.uniforms.uTime,
        uNormalMap: { value: this.textures.grassNor },
        uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
      },
      vertexShader: `
        attribute float aDepth;
        varying float vDepth;
        varying vec3 vWorldPos;
        uniform float uTime;
        void main() {
          vDepth = aDepth;
          vec3 p = position;
          p.y += sin(p.x * 0.22 + uTime * 2.1) * 0.04 + cos(p.z * 0.25 - uTime * 1.7) * 0.04;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform sampler2D uNormalMap;
        uniform vec3 uSunDir;
        varying float vDepth;
        varying vec3 vWorldPos;

        void main() {
          if (vDepth <= 0.01) discard;
          vec2 uv1 = vWorldPos.xz * 0.065 + vec2(uTime * 0.045, uTime * 0.065);
          vec2 uv2 = vWorldPos.xz * 0.11 - vec2(uTime * 0.032, -uTime * 0.05);
          vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
          vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
          vec3 N = normalize(vec3((n1.x + n2.x) * 0.32, 1.0, (n1.y + n2.y) * 0.32));

          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

          vec3 shallowCol = vec3(0.16, 0.56, 0.62);
          vec3 deepCol    = vec3(0.05, 0.22, 0.36);
          vec3 skyCol     = vec3(0.64, 0.82, 0.98);
          vec3 waterCol = mix(shallowCol, deepCol, clamp(vDepth * 0.65, 0.0, 1.0));
          waterCol = mix(waterCol, skyCol, fresnel * 0.62);

          // Sun specular sparkle
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 96.0);
          waterCol += vec3(1.0, 0.94, 0.80) * spec * 1.35;

          // Animated shoreline foam
          float foamWave = sin(vDepth * 16.0 - uTime * 3.2) * 0.5 + 0.5;
          float foam = smoothstep(0.45, 0.04, vDepth) * (0.6 + 0.4 * foamWave);
          waterCol = mix(waterCol, vec3(0.92, 0.96, 1.0), foam * 0.72);

          float alpha = smoothstep(0.01, 0.22, vDepth) * 0.90;
          gl_FragColor = vec4(waterCol, alpha);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, waterMat);
    mesh.position.y = WATER_LEVEL;
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    this.waterMesh = mesh;
  }

  _buildBridges() {
    // Low stone bridge parapets where each lane crosses the river (t ≈ 0.5)
    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockDiff,
      roughness: 0.78,
      metalness: 0.08,
      color: 0xd4cbb8,
    });

    for (const laneId of LANE_IDS) {
      const s = sampleLane(laneId, LANES[laneId].length * 0.5);
      const y = getTerrainHeight(s.x, s.z);
      const angle = Math.atan2(s.tx, s.tz);

      const bridgeGroup = new THREE.Group();
      bridgeGroup.position.set(s.x, y, s.z);
      bridgeGroup.rotation.y = angle;

      // Left & right low stone bridge walls + pillars
      const wallGeo = new THREE.BoxGeometry(0.9, 1.1, 13.5);
      const postGeo = new THREE.BoxGeometry(1.35, 1.8, 1.35);

      for (const side of [-1, 1]) {
        const w = new THREE.Mesh(wallGeo, stoneMat);
        w.position.set(side * 4.4, 0.55, 0);
        w.castShadow = true;
        w.receiveShadow = true;
        bridgeGroup.add(w);

        for (const zOff of [-6.2, 0, 6.2]) {
          const post = new THREE.Mesh(postGeo, stoneMat);
          post.position.set(side * 4.4, 0.9, zOff);
          post.castShadow = true;
          post.receiveShadow = true;
          bridgeGroup.add(post);
        }
      }
      this.scene.add(bridgeGroup);
    }
  }

  _buildLaneEnergyLines() {
    // Glowing territory ribbon along each lane split at frontFrac (Blue A vs Red B)
    for (const laneId of LANE_IDS) {
      const table = LANES[laneId];
      const count = 88;
      const points = [];
      for (let i = 0; i <= count; i++) {
        const s = sampleLane(laneId, (i / count) * table.length);
        const y = getTerrainHeight(s.x, s.z) + 0.18;
        points.push(new THREE.Vector3(s.x, y, s.z));
      }

      const curve = new THREE.CatmullRomCurve3(points);
      const tubeGeo = new THREE.TubeGeometry(curve, 96, 0.42, 6, false);

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uFront: { value: 0.5 },
          uTime: this.uniforms.uTime,
          uColA: { value: new THREE.Color(0x3b8bff) },
          uColB: { value: new THREE.Color(0xff4444) },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uFront;
          uniform float uTime;
          uniform vec3 uColA;
          uniform vec3 uColB;
          varying vec2 vUv;
          void main() {
            float t = vUv.x;
            float isA = 1.0 - smoothstep(uFront - 0.015, uFront + 0.015, t);
            vec3 col = mix(uColB, uColA, isA);
            // Flowing energy pulse toward frontline
            float dir = isA > 0.5 ? -1.0 : 1.0;
            float pulse = 0.65 + 0.35 * sin(t * 90.0 + dir * uTime * 5.0);
            // Bright clash highlight near front
            float clash = exp(-pow((t - uFront) * 32.0, 2.0));
            col = mix(col, vec3(1.0, 0.92, 0.6), clash * 0.85);
            float alpha = (0.36 * pulse + clash * 0.45) * smoothstep(0.0, 0.04, t) * smoothstep(1.0, 0.96, t);
            gl_FragColor = vec4(col * 1.4, alpha);
          }
        `,
      });

      const mesh = new THREE.Mesh(tubeGeo, mat);
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      this.energyMeshes[laneId] = mat;
    }
  }

  update(dt, laneFrontFracs) {
    this.uniforms.uTime.value += dt;
    if (laneFrontFracs) {
      for (const laneId of LANE_IDS) {
        if (typeof laneFrontFracs[laneId] === 'number') {
          this.energyMeshes[laneId].uniforms.uFront.value = laneFrontFracs[laneId];
        }
      }
    }
  }
}
