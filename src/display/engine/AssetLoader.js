// Parallel glTF, PBR texture, and HDRI asset loader with progress reporting
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

const MODEL_MANIFEST = {
  watchTower1: '/assets/models/rts/WatchTower_Lv1.gltf',
  watchTower2: '/assets/models/rts/WatchTower_Lv2.gltf',
  watchTower3: '/assets/models/rts/WatchTower_Lv3.gltf',
  citadel0: '/assets/models/rts/Citadel_Lv0.gltf',
  citadel1: '/assets/models/rts/Citadel_Lv1.gltf',
  citadel2: '/assets/models/rts/Citadel_Lv2.gltf',
  citadel3: '/assets/models/rts/Citadel_Lv3.gltf',
  wall: '/assets/models/rts/Wall.gltf',
  wallTower: '/assets/models/rts/WallTower.gltf',
  wallGate: '/assets/models/rts/WallGate.gltf',
  barracks: '/assets/models/rts/Barracks.gltf',
  windmill: '/assets/models/rts/Windmill.gltf',
  pineTree: '/assets/models/rts/PineTree.gltf',
  tree1: '/assets/models/rts/Tree1.gltf',
  tree2: '/assets/models/rts/Tree2.gltf',
  rock1: '/assets/models/rts/Rock1.gltf',
  rock2: '/assets/models/rts/Rock2.gltf',
  rock3: '/assets/models/rts/Rock3.gltf',
  mountain: '/assets/models/rts/Mountain.gltf',
  knight: '/assets/models/units/Knight_opt.glb',
  barbarian: '/assets/models/units/Barbarian_opt.glb',
};

const TEXTURE_MANIFEST = {
  grassDiff: { url: '/assets/textures/grass_diffuse.jpg', srgb: true },
  grassNor: { url: '/assets/textures/grass_nor_gl.jpg', srgb: false },
  grassRough: { url: '/assets/textures/grass_rough.jpg', srgb: false },
  dirtDiff: { url: '/assets/textures/dirt_diffuse.jpg', srgb: true },
  dirtNor: { url: '/assets/textures/dirt_nor_gl.jpg', srgb: false },
  rockDiff: { url: '/assets/textures/rock_diffuse.jpg', srgb: true },
  rockNor: { url: '/assets/textures/rock_nor_gl.jpg', srgb: false },
  snowDiff: { url: '/assets/textures/snow_diffuse.jpg', srgb: true },
  roadDiff: { url: '/assets/textures/road_diffuse.jpg', srgb: true },
  roadNor: { url: '/assets/textures/road_nor_gl.jpg', srgb: false },
};

export async function loadAllAssets(renderer, onProgress = () => {}) {
  const gltfLoader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  const rgbeLoader = new RGBELoader();

  const totalItems = Object.keys(MODEL_MANIFEST).length + Object.keys(TEXTURE_MANIFEST).length + 1;
  let loaded = 0;

  const bump = (label) => {
    loaded++;
    onProgress(Math.min(100, Math.round((loaded / totalItems) * 100)), label);
  };

  const models = {};
  const textures = {};
  let envMap = null;

  const modelTasks = Object.entries(MODEL_MANIFEST).map(async ([key, url]) => {
    const gltf = await gltfLoader.loadAsync(url);
    gltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            // Unify stylized medieval PBR roughness/tone across packs
            if (m.roughness !== undefined) m.roughness = Math.max(0.42, Math.min(0.88, m.roughness));
            if (m.metalness !== undefined) m.metalness = Math.min(0.45, m.metalness);
          }
        }
      }
    });
    models[key] = gltf;
    bump(`3D 모델 로딩 (${key})`);
  });

  const texTasks = Object.entries(TEXTURE_MANIFEST).map(async ([key, cfg]) => {
    const tex = await texLoader.loadAsync(cfg.url);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (cfg.srgb) tex.colorSpace = THREE.SRGBColorSpace;
    textures[key] = tex;
    bump(`PBR 텍스처 로딩 (${key})`);
  });

  const hdrTask = (async () => {
    try {
      const hdr = await rgbeLoader.loadAsync('/assets/textures/sky_1k.hdr');
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      envMap = pmrem.fromEquirectangular(hdr).texture;
      hdr.dispose();
      pmrem.dispose();
    } catch (e) {
      console.warn('HDRI fallback:', e);
    }
    bump('하늘 환경맵 생성');
  })();

  await Promise.all([...modelTasks, ...texTasks, hdrTask]);
  return { models, textures, envMap };
}
