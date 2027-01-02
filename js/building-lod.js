import * as THREE from 'three';

// 通用多建筑按需精细 LOD 引擎（全校 52 栋主力实体建筑全覆盖）
// 冷启动高空总览 0 额外 drawCall / 0 额外纹理；进入正常漫游与中远距离（桌面 320m / 手机 160m）
// 全范围平滑切换轻量化单位立方体精细 GLB（不再 60m 就退回粗模），仅在极高空鸟瞰（桌面 >380m / 手机 >200m）回退合批。

export const LOD_BUILDING_REGISTRY = [
  { id: 'bld_lib',            url: '../assets/moruo-exterior.glb?v=35',       heightBias: 10 },
  { id: 'bld_t1',             url: '../assets/models/bld_t1.glb?v=35',        heightBias: 12 },
  { id: 'bld_t2',             url: '../assets/models/bld_t2.glb?v=35',        heightBias: 10 },
  { id: 'bld_t3',             url: '../assets/models/bld_t3.glb?v=35',        heightBias: 10 },
  { id: 'bld_t4',             url: '../assets/models/bld_t4.glb?v=35',        heightBias: 6 },
  { id: 'bld_museum',         url: '../assets/models/bld_museum.glb?v=35',    heightBias: 7 },
  { id: 'bld_lab_engtrain',   url: '../assets/models/bld_lab_engtrain.glb?v=35', heightBias: 9 },
  { id: 'bld_nuc_lab',        url: '../assets/models/bld_nuc_lab.glb?v=35',   heightBias: 8 },
  { id: 'bld_gate_west_main', url: '../assets/models/bld_gate_west_main.glb?v=35', heightBias: 6 },
  { id: 'bld_t6',             url: '../assets/models/bld_t6.glb?v=35',        heightBias: 6 },
  { id: 'bld_t7',             url: '../assets/models/bld_t7.glb?v=35',        heightBias: 6 },
  { id: 'bld_t8',             url: '../assets/models/bld_t8.glb?v=35',        heightBias: 10 },
  { id: 'bld_track_stand',    url: '../assets/models/bld_track_stand.glb?v=35', heightBias: 5 },
  { id: 'bld_canteen2',       url: '../assets/models/bld_canteen2.glb?v=35',  heightBias: 5 },
  { id: 'bld_canteen_chenxi', url: '../assets/models/bld_canteen_chenxi.glb?v=35', heightBias: 7 },
  { id: 'bld_fl_e_h3',        url: '../assets/models/bld_fl_e_h3.glb?v=35',   heightBias: 5 },
  { id: 'bld_gym_blue',       url: '../assets/models/bld_gym_blue.glb?v=35',  heightBias: 6 },
  { id: 'bld_clinic_585',     url: '../assets/models/bld_clinic_585.glb?v=35', heightBias: 5 },
  { id: 'bld_gym_dome',       url: '../assets/models/bld_gym_dome.glb?v=35',  heightBias: 7 },
  { id: 'bld_canteen_lake',   url: '../assets/models/bld_canteen_lake.glb?v=35', heightBias: 5 },
  { id: 'bld_pavilion_lake',  url: '../assets/models/bld_pavilion_lake.glb?v=35', heightBias: 3 },
  { id: 'bld_gate_south_main', url: '../assets/models/bld_gate_south_main.glb?v=35', heightBias: 4 },
  { id: 'bld_gate_east_main', url: '../assets/models/bld_gate_east_main.glb?v=35', heightBias: 4 },
  { id: 'bld_bmy_nw',         url: '../assets/models/bld_bmy_nw.glb?v=35',    heightBias: 10 },
  { id: 'bld_bmy_wm',         url: '../assets/models/bld_bmy_wm.glb?v=35',    heightBias: 10 },
  { id: 'bld_bmy_ws',         url: '../assets/models/bld_bmy_ws.glb?v=35',    heightBias: 10 },
  { id: 'bld_bmy_en',         url: '../assets/models/bld_bmy_en.glb?v=35',    heightBias: 10 },
  { id: 'bld_bmy_em',         url: '../assets/models/bld_bmy_em.glb?v=35',    heightBias: 10 },
  { id: 'bld_bmy_es',         url: '../assets/models/bld_bmy_es.glb?v=35',    heightBias: 10 },
  { id: 'bld_cxy_w',          url: '../assets/models/bld_cxy_w.glb?v=35',     heightBias: 10 },
  { id: 'bld_cxy_m',          url: '../assets/models/bld_cxy_m.glb?v=35',     heightBias: 10 },
  { id: 'bld_cxy_e',          url: '../assets/models/bld_cxy_e.glb?v=35',     heightBias: 10 },
  { id: 'bld_fl_a',           url: '../assets/models/bld_fl_a.glb?v=35',      heightBias: 10 },
  { id: 'bld_fl_c',           url: '../assets/models/bld_fl_c.glb?v=35',      heightBias: 10 },
  { id: 'bld_fl_d',           url: '../assets/models/bld_fl_d.glb?v=35',      heightBias: 10 },
  { id: 'bld_fl_e',           url: '../assets/models/bld_fl_e.glb?v=35',      heightBias: 10 },
  { id: 'bld_fl_nw',          url: '../assets/models/bld_fl_nw.glb?v=35',     heightBias: 8 },
  { id: 'bld_fl_court',       url: '../assets/models/bld_fl_court.glb?v=35',  heightBias: 10 },
  { id: 'bld_fl_mid_s',       url: '../assets/models/bld_fl_mid_s.glb?v=35',  heightBias: 10 },
  { id: 'bld_fl_s',           url: '../assets/models/bld_fl_s.glb?v=35',      heightBias: 10 },
  { id: 'bld_fl_se1',         url: '../assets/models/bld_fl_se1.glb?v=35',    heightBias: 10 },
  { id: 'bld_fl_e_n1',        url: '../assets/models/bld_fl_e_n1.glb?v=35',   heightBias: 10 },
  { id: 'bld_wj_n_w1',        url: '../assets/models/bld_wj_n_w1.glb?v=35',   heightBias: 11 },
  { id: 'bld_wj_nw_slope',    url: '../assets/models/bld_wj_nw_slope.glb?v=35', heightBias: 11 },
  { id: 'bld_wj_w_red',       url: '../assets/models/bld_wj_w_red.glb?v=35',  heightBias: 11 },
  { id: 'bld_wj_n_big',       url: '../assets/models/bld_wj_n_big.glb?v=35',  heightBias: 11 },
  { id: 'bld_wj_n_mid_h',     url: '../assets/models/bld_wj_n_mid_h.glb?v=35', heightBias: 11 },
  { id: 'bld_wj_n_e_sq',      url: '../assets/models/bld_wj_n_e_sq.glb?v=35', heightBias: 11 },
  { id: 'bld_wj_c_north',     url: '../assets/models/bld_wj_c_north.glb?v=35', heightBias: 11 },
  { id: 'bld_wj_c_south',     url: '../assets/models/bld_wj_c_south.glb?v=35', heightBias: 11 },
  { id: 'bld_wj_pink',        url: '../assets/models/bld_wj_pink.glb?v=35',   heightBias: 11 },
  { id: 'bld_wj_e_slope',     url: '../assets/models/bld_wj_e_slope.glb?v=35', heightBias: 11 },
  { id: 'bld_wj_51',          url: '../assets/models/bld_wj_51.glb?v=35',     heightBias: 11 },
];

const LOD_ID_SET = new Set(LOD_BUILDING_REGISTRY.map(r => r.id));
export function isLodBuilding(bid) {
  return LOD_ID_SET.has(bid);
}

// 按建筑 ID 分桶记录原合批 InstancedMesh 槽位（mesh -> Array<[index, originalMatrix]>）
const slotsByBid = new Map();
export function rememberBuildingSlot(mesh, index, matrix) {
  const bid = matrix && (matrix.lodBid || (matrix.libraryFacade ? 'bld_lib' : null));
  if (!bid || !LOD_ID_SET.has(bid)) return;
  let perMesh = slotsByBid.get(bid);
  if (!perMesh) {
    perMesh = new Map();
    slotsByBid.set(bid, perMesh);
  }
  let list = perMesh.get(mesh);
  if (!list) {
    list = [];
    perMesh.set(mesh, list);
  }
  list.push([index, matrix]);
}

// 兼容旧导入名
export const rememberLibrary = rememberBuildingSlot;

const HIDDEN_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);
const MAX_CONCURRENT_LOADS = 4;

export function installBuildingLOD({ campus, camera, bundle, worldRoot, isMobile = false }) {
  const defaultNearM = isMobile ? 200 : 320;
  const defaultFarM = isMobile ? 240 : 380;
  const maxActiveBuildings = isMobile ? 10 : 24;
  const maxCachedModels = isMobile ? 16 : 36;
  const original = campus.libraryBatch;
  const parentGroup = (original && original.parent) || worldRoot;
  const lodRoot = new THREE.Group();
  lodRoot.name = 'buildingNearLODGroup';
  parentGroup.add(lodRoot);

  // 全局仅共享 1 份玻璃材质（不透明材质直接复用 original.material，0 纹理新增）
  let sharedGlassMat = null;
  let gltfLoaderPromise = null;
  function getLoader() {
    if (!gltfLoaderPromise) {
      gltfLoaderPromise = import('../vendor/loaders/GLTFLoader.js?v=46')
        .then(m => new m.GLTFLoader());
    }
    return gltfLoaderPromise;
  }

  const entries = new Map();
  let useSeq = 0;
  let inFlightLoads = 0;

  for (const cfg of LOD_BUILDING_REGISTRY) {
    const b = bundle.buildings.find(item => item.id === cfg.id);
    if (!b) continue;
    const perMesh = slotsByBid.get(cfg.id) || new Map();
    const slotCount = [...perMesh.values()].reduce((n, arr) => n + arr.length, 0);
    const nearM = cfg.nearM ?? defaultNearM;
    const farM = cfg.farM ?? defaultFarM;
    const entry = {
      id: cfg.id,
      cfg: { ...cfg, nearM, farM },
      b,
      perMesh,
      group: null,
      meshes: [],
      retryAt: 0,
      lastUsed: 0,
      state: {
        id: cfg.id,
        mode: 'auto',
        near: false,
        status: 'idle',
        distance: Infinity,
        count: slotCount,
        nearM,
        farM,
      },
    };
    entries.set(cfg.id, entry);
  }

  function calcDistance(entry) {
    const p = camera.position;
    const b = entry.b;
    const rot = b.rot || 0;
    let dx = p.x - b.x;
    let dz = p.z - b.z;
    if (rot) {
      const c = Math.cos(rot), s = Math.sin(rot);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      dx = lx;
      dz = lz;
    }
    const ox = Math.max(0, Math.abs(dx) - b.w * 0.5);
    const oz = Math.max(0, Math.abs(dz) - b.d * 0.5);
    const dy = p.y - b.baseRelY - (entry.cfg.heightBias ?? 10);
    return Math.hypot(ox, oz, dy);
  }

  function setEntryVisible(entry, active) {
    if (!entry.group || entry.state.near === active) return;
    for (const [mesh, list] of entry.perMesh) {
      for (const [index, matrix] of list) {
        mesh.setMatrixAt(index, active ? HIDDEN_MATRIX : matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    entry.group.visible = active;
    entry.state.near = active;
    if (active) entry.lastUsed = ++useSeq;
  }

  function disposeEntryModel(entry) {
    if (!entry.group) return;
    setEntryVisible(entry, false);
    lodRoot.remove(entry.group);
    for (const m of entry.meshes) {
      if (typeof m.dispose === 'function') m.dispose();
    }
    entry.group = null;
    entry.meshes = [];
    entry.state.status = 'idle';
  }

  function pruneCacheIfNeeded() {
    const loaded = [...entries.values()].filter(e => e.group !== null);
    if (loaded.length <= maxCachedModels) return;
    const evictable = loaded.filter(e => !e.state.near).sort((a, b) => a.lastUsed - b.lastUsed);
    while ([...entries.values()].filter(e => e.group !== null).length > maxCachedModels && evictable.length > 0) {
      disposeEntryModel(evictable.shift());
    }
  }

  async function loadEntry(entry) {
    entry.state.status = 'loading';
    inFlightLoads++;
    try {
      if (!original?.geometry || !original?.material) {
        throw new Error('missing shared landmark batch');
      }
      const loader = await getLoader();
      const gltf = await loader.loadAsync(new URL(entry.cfg.url, import.meta.url).href);
      const parts = [];
      gltf.scene.traverse(obj => {
        if (obj.isInstancedMesh && obj.instanceColor && obj.count > 0) parts.push(obj);
      });
      if (!parts.length) throw new Error('empty GLB instanced meshes');

      const opaqueParts = [];
      const glassParts = [];
      for (const part of parts) {
        if (part.name === 'Glass') glassParts.push(part);
        else opaqueParts.push(part);
      }

      const origin = new THREE.Matrix4()
        .makeRotationY(entry.b.rot || 0)
        .setPosition(entry.b.x, entry.b.baseRelY, entry.b.z);
      const tmpMat = new THREE.Matrix4();
      const tmpColor = new THREE.Color();
      const grp = new THREE.Group();
      grp.name = 'LOD_' + entry.id;
      grp.visible = false;
      const created = [];

      const buildMerged = (list, mat, castShadow, suffix) => {
        const total = list.reduce((s, p) => s + p.count, 0);
        if (!total) return;
        const im = new THREE.InstancedMesh(original.geometry, mat, total);
        im.name = `LOD_${entry.id}_${suffix}`;
        im.castShadow = castShadow;
        im.receiveShadow = true;
        let dst = 0;
        for (const p of list) {
          for (let j = 0; j < p.count; j++) {
            p.getMatrixAt(j, tmpMat);
            p.getColorAt(j, tmpColor);
            im.setMatrixAt(dst, tmpMat.premultiply(origin));
            im.setColorAt(dst++, tmpColor);
          }
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        grp.add(im);
        created.push(im);
      };

      buildMerged(opaqueParts, original.material, original.castShadow, 'opaque');
      if (glassParts.length) {
        if (!sharedGlassMat) {
          sharedGlassMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.24,
            metalness: 0.18,
          });
        }
        buildMerged(glassParts, sharedGlassMat, false, 'glass');
      }

      for (const p of parts) {
        p.geometry?.dispose?.();
        p.material?.dispose?.();
        p.dispose?.();
      }

      lodRoot.add(grp);
      entry.group = grp;
      entry.meshes = created;
      entry.lastUsed = ++useSeq;
      entry.state.status = 'ready';
      pruneCacheIfNeeded();
    } catch (err) {
      entry.state.status = 'fallback';
      entry.retryAt = performance.now() + 30000;
      console.warn(`建筑 ${entry.id} 近景保留原模型`, err);
    } finally {
      inFlightLoads = Math.max(0, inFlightLoads - 1);
    }
  }

  function update() {
    const now = performance.now();
    const candidates = [];

    for (const entry of entries.values()) {
      const dist = calcDistance(entry);
      entry.state.distance = dist;
      const threshold = entry.state.near ? entry.cfg.farM : entry.cfg.nearM;
      const eligible = entry.state.mode !== 'original' && dist < threshold;
      if (eligible) candidates.push(entry);
    }

    // 严格按距离最近排序，桌面最多活跃 24 栋、手机最多 10 栋；并发拉取限 4 栋防瞬时网络峰值
    candidates.sort((a, b) => a.state.distance - b.state.distance);
    const activeList = candidates.slice(0, maxActiveBuildings);
    const activeSet = new Set(activeList.map(e => e.id));

    for (const entry of activeList) {
      if (!entry.group && entry.state.status !== 'loading' && now >= entry.retryAt && inFlightLoads < MAX_CONCURRENT_LOADS) {
        loadEntry(entry);
      }
    }
    for (const entry of entries.values()) {
      const wantActive = activeSet.has(entry.id);
      if (entry.group) {
        setEntryVisible(entry, wantActive);
      }
    }
  }

  function getEntry(bid) {
    return entries.get(bid) || null;
  }

  function setMode(mode, bid = null) {
    if (bid) {
      const e = entries.get(bid);
      if (e) e.state.mode = mode;
    } else {
      for (const e of entries.values()) e.state.mode = mode;
    }
    update();
  }

  function getStats() {
    const list = [...entries.values()].map(e => ({
      id: e.id,
      status: e.state.status,
      near: e.state.near,
      mode: e.state.mode,
      distance: Number.isFinite(e.state.distance) ? Number(e.state.distance.toFixed(1)) : null,
      slots: e.state.count,
    }));
    return {
      maxActive: maxActiveBuildings,
      nearM: defaultNearM,
      farM: defaultFarM,
      activeIds: list.filter(x => x.near).map(x => x.id),
      loadedIds: list.filter(x => x.status === 'ready').map(x => x.id),
      buildings: list,
    };
  }

  const libEntry = entries.get('bld_lib');
  const libraryLOD = {
    state: libEntry ? libEntry.state : { mode: 'auto', near: false, status: 'idle', distance: Infinity, count: 0 },
    update,
  };

  return {
    entries,
    libraryLOD,
    update,
    getEntry,
    setMode,
    getStats,
  };
}

// 兼容旧工厂名
export function installLibrary(opts) {
  return installBuildingLOD(opts).libraryLOD;
}
