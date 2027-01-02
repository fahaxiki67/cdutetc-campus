import {finishRoadBed,smoothRows,solveRoadNetwork} from './grade.js?v=48';
import {buildDormWalls} from './dorm-walls.js?v=48';
import { isLodBuilding, rememberBuildingSlot } from './building-lod.js?v=48';
// 157 栋建筑与全校室外构件精修版：共享几何池、材质分桶 InstancedMesh 合批、133 处深嵌实心玻璃门斗
// 石梯（每级下扎 ≥0.22m + 顶底平整过渡板 + 落地竖直实心侧护墙，零斜杆栏板）、挡墙、闭环顺坡围墙、贴地道路与标线（高于路面 0.03m）
import { crownGeometry, leafTexture, branchedTrunkGeometry } from './landscape.js?v=48';
import * as THREE from 'three';
import { EXEMPT_CATS } from './terrain.js?v=48';

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function smoothstep01(t) { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); }

export class CampusBuilder {
  constructor(bundle, styles, terrain, keyPoints, quality = 'high', opts = {}) {
    this.bundle = bundle;
    this.styles = styles || {};
    this.terrain = terrain;
    this.kp = keyPoints;
    this.quality = quality;
    this.cleanCopy = opts.cleanCopy || null;
    this.blueprints = opts.blueprints || {};
    this.storyRoutesData = opts.storyRoutesData || null;
    this.era = '2026';

    this.group = new THREE.Group();
    this.group.name = 'campusEraRootGroup';

    this.geoPool = {
      unitBox: new THREE.BoxGeometry(1, 1, 1),
      unitCyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
      unitCyl6: new THREE.CylinderGeometry(0.5, 0.62, 1, 7),
      roofPrism: this._makePrismGeometry(),
      quadXY: new THREE.PlaneGeometry(1, 1),
      quadXZ: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    };

    this.materialCache = new Map();
    this.facadeTexCache = new Map();
    this.v2TexCache = new Map();
    this.eraTintMaterials = [];

    this.buildingGroups = new Map();
    this.windowMatrices = [];
    this.sillMatrices = [];
    this.treePositions = [];
    this.lampPositions = [];
    this.stairStepsAudit = [];
    this.landingSlabsAudit = [];
    this.cheekWallsAudit = [];
    this.walkableExtraSteps = [];
    this.decks = [];
    this.barriers = [];
    this.entrancePaths=[];
    this.stairStepInstances = [];
    this.railMatrices = [];
    this.stringerMatrices = [];
    this.landingSlabMatrices = [];
    this.vestibuleBoxes2D = [];
    this.canopySets = {};
    this.snowItems = [];
    this.roadSegments2D = [];
    this.roadMarkingVertices = [];
    this._roadTriBuckets = new Map();
    this._walkTriBuckets = new Map();
    this._staticBoxBuckets = new Map();
    this._geoInstBuckets = new Map();
    this._batchStatic = false;
    this.currentWeather = 'summer';

    this._initSharedTextures();

    this._batchStatic = true;
    this._buildRoadsAndLots();
    this._buildBuildings();
    this._buildStairs();
    this._buildRetainingAndPerimeterWalls();
    this._buildTreesAndLamps();
    this._buildStoryRouteLines();
    this._buildSeasonCanopiesAndSnow();
    this._flushStaticBatches();
    this._flushWindows();
    this._flushStairAndRailInstances();
    this._batchStatic = false;

    this.setWeather('summer');
  }

  _initSharedTextures() {
    const base = window.__V2A_BASE || new URL('./assets/web_ready_assets/v2_polish/', location.href).href;
    const loader = new THREE.TextureLoader();
    const loadRepeat = (file, rx = 1, ry = 1) => {
      const key = file + '|' + rx + '|' + ry;
      if (this.v2TexCache.has(key)) return this.v2TexCache.get(key);
      const tex = loader.load(base + 'textures/' + file + '?v=35');
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.repeat.set(rx, ry);
      this.v2TexCache.set(key, tex);
      return tex;
    };
    this.sharedTex = {
      asphalt: loadRepeat('asphalt_road.webp', 1, 1),
      rubble: loadRepeat('rubble_stone_wall.webp', 1, 1),
      plaza: loadRepeat('plaza_stone_tiles.webp', 1, 1),
      terrazzo: loadRepeat('terrazzo_floor.webp', 1, 1),
      wood: loadRepeat('wood_desk.webp', 1, 1),
    };
    // 共用一块窗样。上部气窗、深色窗洞、左右收边与窗台分层，窗格明暗由实例色控制。
    const wcv = document.createElement('canvas');
    wcv.width = 192; wcv.height = 144;
    const wc = wcv.getContext('2d');
    const rect=(fill,x,y,w,h)=>{wc.fillStyle=fill;wc.fillRect(x,y,w,h);};
    rect('#827869',0,0,192,144);
    rect('#efe9da',0,0,192,137);
    rect('#3a4140',4,3,184,130);
    const grad=wc.createLinearGradient(0,8,0,130);
    for(const [t,c] of [[0,'#22323c'],[.13,'#7490a1'],[.28,'#a2beca'],[.62,'#6c8794'],[1,'#405869']])grad.addColorStop(t,c);
    rect(grad,8,7,176,123);
    rect('rgba(18,28,36,.38)',8,7,176,10);
    for(const x of [9,141]) {
      rect('rgba(224,216,184,.12)',x,40,41,89);
      for(let i=0;i<5;i++)rect('rgba(234,228,209,.1)',x+7*i,40,3,89);
    }
    for(const x of [6,64,125,183]){
      rect('#2c3942',x-2,6,6,125);
      rect('#dadbd3',x,6,2.2,125);
    }
    for(const y of [6,36,130]) {
      rect('#28373c',7,y,178,5);
      rect('#e2e3da',7,y,178,2.4);
    }
    rect('#fbf6e9',0,134,192,6);
    const wtex = new THREE.CanvasTexture(wcv);
    wtex.colorSpace = THREE.SRGBColorSpace;
    wtex.anisotropy = 4;
    this.windowTex = wtex;

    // 校内坡屋面沿屋脊方向铺瓦，端头三角面保持横向纹理。
    const tile=this.geoPool.roofPrism.clone();
    const tv=tile.attributes.position;
    for(let i=0;i<tv.count;i++){
      const axis=i<12?tv.getZ(i):tv.getX(i);
      tile.attributes.uv.setXY(i,(axis+.5)*(i<12?8:3),tv.getY(i)*2.75);
    }
    this.geoPool.tileRoof=tile;
    this.tileMat=this._getMat('tileRoof',{map:loadRepeat('roof_red_tile.webp'),color:0xf7e4d0,roughness:.92});
    // 停车场车位线贴图（1 张纹理全校园停车场共享）
    const pcv = document.createElement('canvas');
    pcv.width = 256; pcv.height = 256;
    const pc = pcv.getContext('2d');
    pc.fillStyle = '#626567'; pc.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      pc.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
      pc.fillRect((i * 37) % 256, (i * 91) % 256, 2, 2);
    }
    pc.fillStyle = '#EAE5D8';
    for (let x = 16; x < 256; x += 32) { pc.fillRect(x, 12, 3, 92); pc.fillRect(x, 152, 3, 92); }
    const ptex = new THREE.CanvasTexture(pcv);
    ptex.colorSpace = THREE.SRGBColorSpace;
    ptex.wrapS = THREE.RepeatWrapping; ptex.wrapT = THREE.RepeatWrapping;
    this.parkingTex = ptex;
  }

  // 用调整后的地形、道路和步道计算可见表面。原始高程仅作为建模基准。
  renderGroundY(x, z) {
    const m = this.terrain.sampleTerrainMeshY(x, z);
    const r = this.roadHeightAt(x, z);
    let y = m;
    if (r !== null && r !== undefined && r > y) y = r;
    const walk=this.sidewalkHeightAt(x,z);
    return walk===null ? y : Math.max(walk,y);
  }

  surfaceYAt(x, z) {
    return this.renderGroundY(x, z);
  }

  roadHeightAt(x, z) {
    return this._surfaceAt(this._roadTriBuckets,x,z);
  }

  sidewalkHeightAt(x, z) {
    return this._surfaceAt(this._walkTriBuckets,x,z);
  }

  _surfaceAt(buckets,x,z) {
    const k = Math.floor(x / 16) + ',' + Math.floor(z / 16);
    const arr = buckets.get(k);
    if (!arr) return null;
    let best = null;
    for (let i = 0; i < arr.length; i++) {
      const t = arr[i];
      if (x < t.minX || x > t.maxX || z < t.minZ || z > t.maxZ) continue;
      const den = (t.bz - t.cz) * (t.ax - t.cx) + (t.cx - t.bx) * (t.az - t.cz);
      if (Math.abs(den) < 1e-8) continue;
      const l1 = ((t.bz - t.cz) * (x - t.cx) + (t.cx - t.bx) * (z - t.cz)) / den;
      const l2 = ((t.cz - t.az) * (x - t.cx) + (t.ax - t.cx) * (z - t.cz)) / den;
      const l3 = 1 - l1 - l2;
      if (l1 >= -1e-3 && l2 >= -1e-3 && l3 >= -1e-3) {
        const y = l1 * t.ay + l2 * t.by + l3 * t.cy;
        if (best === null || y > best) best = y;
      }
    }
    return best;
  }

  _indexRoadTriangle(a, b, c, buckets=this._roadTriBuckets) {
    const t = {
      ax: a.x, ay: a.y, az: a.z,
      bx: b.x, by: b.y, bz: b.z,
      cx: c.x, cy: c.y, cz: c.z,
      minX: Math.min(a.x, b.x, c.x) - 0.05, maxX: Math.max(a.x, b.x, c.x) + 0.05,
      minZ: Math.min(a.z, b.z, c.z) - 0.05, maxZ: Math.max(a.z, b.z, c.z) + 0.05,
    };
    const bx0 = Math.floor(t.minX / 16), bx1 = Math.floor(t.maxX / 16);
    const bz0 = Math.floor(t.minZ / 16), bz1 = Math.floor(t.maxZ / 16);
    for (let bx = bx0; bx <= bx1; bx++) {
      for (let bz = bz0; bz <= bz1; bz++) {
        const k = bx + ',' + bz;
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(t);
      }
    }
  }

  _roadApronAdjust(x, z, rawY) {
    const k = Math.floor(x / 20) + ',' + Math.floor(z / 20);
    const cand = this.terrain.doorPadBuckets ? this.terrain.doorPadBuckets.get(k) : null;
    if (!cand) return rawY;
    let out = rawY;
    for (const dp of cand) {
      const dx = x - dp.x, dz = z - dp.z;
      if (Math.abs(dx) > 8.5 || Math.abs(dz) > 8.5) continue;
      const d = Math.hypot(dx, dz);
      if (d < 8.5) {
        const s = smoothstep01((d - 4.6) / 3.9);
        const target = Math.min(out, dp.padRelY - 0.25);
        out = target + (out - target) * s;
        if (d <= 6.0) out = Math.min(out, dp.padRelY + 0.03);
      }
    }
    return out;
  }

  _makePrismGeometry() {
    const geo = new THREE.BufferGeometry();
    const v = [
      -0.5, 0, -0.5, -0.5, 0, 0.5, 0, 1, 0.5,
      -0.5, 0, -0.5, 0, 1, 0.5, 0, 1, -0.5,
      0.5, 0, 0.5, 0.5, 0, -0.5, 0, 1, -0.5,
      0.5, 0, 0.5, 0, 1, -0.5, 0, 1, 0.5,
      -0.5, 0, 0.5, 0.5, 0, 0.5, 0, 1, 0.5,
      0.5, 0, -0.5, -0.5, 0, -0.5, 0, 1, -0.5,
      -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5,
      -0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5,
    ];
    const uvs = [];
    for (let i = 0; i < v.length; i += 3) uvs.push(v[i] + 0.5, v[i + 1]);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  }

  _getFacadeMaterial(wcHex, cat) {
    const c = new THREE.Color(wcHex || '#D8D2C4').convertLinearToSRGB();
    // 色彩量化合并材质桶（控制材质总数与 draw calls）
    const qr = Math.min(255, Math.round(c.r * 255 / 10) * 10);
    const qg = Math.min(255, Math.round(c.g * 255 / 10) * 10);
    const qb = Math.min(255, Math.round(c.b * 255 / 10) * 10);
    const hex = '#' + [qr, qg, qb].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    const key = 'facade_' + hex;
    if (this.materialCache.has(key)) return this.materialCache.get(key);
    const mat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9, vertexColors: true });
    if (!this.geoPool.facade) {
      const geo = this.geoPool.unitBox.clone();
      const pos = geo.attributes.position, shades=[];
      for(let i=0;i<pos.count;i++){
        const t=pos.getY(i)>0?1:.73;
        shades.push(t,t,t*.99);
      }
      geo.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));
      this.geoPool.facade=geo;
    }
    mat.userData.baseColorHex = hex;
    this.materialCache.set(key, mat);
    this.eraTintMaterials.push(mat);
    return mat;
  }

  _getMat(key, opts) {
    const k = 'M_' + key;
    if (!this.materialCache.has(k)) {
      const mat = new THREE.MeshStandardMaterial(opts);
      this.materialCache.set(k, mat);
    }
    return this.materialCache.get(k);
  }

  _addBox(parent, mat, x, y, z, sx, sy, sz, ry = 0, castShadow = false) {
    if (this._batchStatic) {
      parent.updateWorldMatrix(true, false);
      const local = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, 0)),
        new THREE.Vector3(sx, sy, sz)
      );
      const world = new THREE.Matrix4().multiplyMatrices(parent.matrixWorld, local);
    if (this._lodBid) world.lodBid = this._lodBid;
      let bucket = this._staticBoxBuckets.get(mat.uuid);
      if (!bucket) { bucket = { mat, matrices: [] }; this._staticBoxBuckets.set(mat.uuid, bucket); }
      if(this._libraryLeaf)world.libraryLeaf=this._libraryLeaf;
      bucket.matrices.push(world);
      return { userData: {}, isBatchedProxy: true };
    }
    const m = new THREE.Mesh(this.geoPool.unitBox, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.y = ry || 0;
    m.castShadow = !!castShadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  _addGeoInstance(geo, mat, x, y, z, sx, sy, sz, ry = 0, parent = this.group) {
    parent.updateWorldMatrix(true, false);
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, 0)),
      new THREE.Vector3(sx, sy, sz)
    );
    const world = new THREE.Matrix4().multiplyMatrices(parent.matrixWorld, local);
    if (this._lodBid) world.lodBid = this._lodBid;
    const k = geo.uuid + '_' + mat.uuid;
    if (!this._geoInstBuckets.has(k)) this._geoInstBuckets.set(k, { geo, mat, matrices: [] });
    this._geoInstBuckets.get(k).matrices.push(world);
  }

  _flushStaticBatches() {
    for (const bucket of this._staticBoxBuckets.values()) {
      if (!bucket.matrices.length) continue;
      const geo=bucket.mat.userData.baseColorHex?this.geoPool.facade:this.geoPool.unitBox;
      const im = new THREE.InstancedMesh(geo, bucket.mat, bucket.matrices.length);
      bucket.matrices.forEach((m, i) => {im.setMatrixAt(i, m); rememberBuildingSlot(im,i,m); if(m.libraryLeaf)(this.libraryLeaves??=[]).push([im,i,m,m.libraryLeaf]);});
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      im.receiveShadow = true;
      im.name = 'staticBoxBucket_' + bucket.mat.uuid.slice(0, 6);
      this.group.add(im);
    }
    this._staticBoxBuckets.clear();
    for (const bucket of this._geoInstBuckets.values()) {
      if (!bucket.matrices.length) continue;
      const im = new THREE.InstancedMesh(bucket.geo, bucket.mat, bucket.matrices.length);
      bucket.matrices.forEach((m, i) => {im.setMatrixAt(i, m); rememberBuildingSlot(im,i,m);});
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      im.castShadow = bucket.geo===this.geoPool.tileRoof || bucket.geo===this.geoPool.roofPrism;
      im.name = 'staticGeoBucket_' + bucket.mat.uuid.slice(0, 6);
      this.group.add(im);
    }
    this._geoInstBuckets.clear();
  }

  // Pass 1：道路平滑骨架采样（去除 sampleOfficialY 虚高污染，南坡礼士路保持既有样板零退化）
  _sampleRoadRibbonRows(r, rIdx, bucketKey, baseLiftM, opts) {
    const points3 = r.points;
    const widthM = r.w;
    const raw = points3.map(p => ({ x: p[0], z: p.length === 3 ? p[2] : p[1] }));
    if (raw.length < 2) return null;
    const cum = [0];
    for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z));
    const total = cum[cum.length - 1];
    if (total < 3) return null;
    const nBase = Math.max(3, Math.ceil(total / 2.4));
    const centers = [];
    let segIdx = 0;
    for (let k = 0; k <= nBase; k++) {
      const s = (k / nBase) * total;
      while (segIdx < raw.length - 2 && cum[segIdx + 1] < s) segIdx++;
      const sl = (cum[segIdx + 1] - cum[segIdx]) || 1;
      const t = clamp((s - cum[segIdx]) / sl, 0, 1);
      centers.push({ x: raw[segIdx].x + (raw[segIdx + 1].x - raw[segIdx].x) * t, z: raw[segIdx].z + (raw[segIdx + 1].z - raw[segIdx].z) * t, s });
    }
    for (let i = 1; i < centers.length - 1; i++) {
      centers[i].x = (centers[i - 1].x + centers[i].x * 2 + centers[i + 1].x) * 0.25;
      centers[i].z = (centers[i - 1].z + centers[i].z * 2 + centers[i + 1].z) * 0.25;
    }
    const sc = [0];
    for (let i = 1; i < centers.length; i++) sc.push(sc[i - 1] + Math.hypot(centers[i].x - centers[i - 1].x, centers[i].z - centers[i - 1].z));
    const scTotal = sc[sc.length - 1] || total;
    const centerAt = (sIn) => {
      const s = clamp(sIn, 0, scTotal);
      let lo = 0, hi = sc.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (sc[mid] <= s) lo = mid; else hi = mid; }
      const span = (sc[hi] - sc[lo]) || 1;
      const t = clamp((s - sc[lo]) / span, 0, 1);
      return { x: centers[lo].x + (centers[hi].x - centers[lo].x) * t, z: centers[lo].z + (centers[hi].z - centers[lo].z) * t };
    };
    const baseHalf = widthM * 0.5;
    const uFracs = [-1, 0, 1];
    const isLishi = bucketKey === 'lishi';
    const waterGuard = (px, pz, y) => {
      for (const wb of (this.terrain.waterBodies || [])) {
        if (this.terrain.pointInPoly(px, pz, wb.polygonXZ || [])) {
          if (wb.waterRelY + 0.35 > y) return wb.waterRelY + 0.35;
        }
      }
      return y;
    };
    const buildRow = (sArc) => {
      const s = clamp(sArc, 0, scTotal);
      const c = centerAt(s);
      const a = centerAt(s - 1.2), b = centerAt(s + 1.2);
      let tx = b.x - a.x, tz = b.z - a.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const nx = -tz, nz = tx;
      // 南坡礼士路在半亩园夹道以南(z>25)恢复真实宽阔校园大道(8.4m)，夹道段平顺收至6.8m不擦楼
      const half = isLishi ? (baseHalf + 0.8 * smoothstep01((c.z - 25) / 30)) : baseHalf;
      const row = [];
      for (const uf of uFracs) {
        const px = c.x + nx * half * uf, pz = c.z + nz * half * uf;
        let rawGy;
        if (isLishi) {
          rawGy = Math.max(this.terrain.sampleOfficialY(px, pz), this.terrain.sampleTerrainMeshY(px, pz)) + baseLiftM;
        } else if (uf === 0) {
          // 中线采用三点加权平均并锚定压平后的渲染地形，避免单侧山坡把整条路架空
          const gC = this.terrain.sampleTerrainMeshY(px, pz);
          const gL = this.terrain.sampleTerrainMeshY(c.x - nx * half * 0.45, c.z - nz * half * 0.45);
          const gR = this.terrain.sampleTerrainMeshY(c.x + nx * half * 0.45, c.z + nz * half * 0.45);
          rawGy = waterGuard(px, pz, (gL * 0.2 + gC * 0.6 + gR * 0.2) + baseLiftM);
          // 紧邻实体楼平场台地的狭窄支路顺势微抬，防因不可削楼导致单侧浅埋
          for (const sgn of [-1, 1]) {
            const ox = c.x + nx * (half + 1.2) * sgn, oz = c.z + nz * (half + 1.2) * sgn;
            if (this.terrain.pointInBuildingOBB(ox, oz, true)) {
              const padG = this.terrain.sampleTerrainMeshY(ox, oz);
              if (padG - rawGy > 0.04 && padG - rawGy < 2.60) rawGy = Math.max(rawGy, Math.min(padG + 0.14, rawGy + 0.62));
            }
          }
        } else {
          rawGy = waterGuard(px, pz, this.terrain.sampleTerrainMeshY(px, pz) + baseLiftM);
          // 若紧邻路缘 1.2m 处恰落在实体楼平场台地上且高于路面 >0.04m，顺势微抬路面防路侧浅埋
          const ox = px + nx * uf * 1.2, oz = pz + nz * uf * 1.2;
          if (this.terrain.pointInBuildingOBB(ox, oz, true)) {
            const padG = this.terrain.sampleTerrainMeshY(ox, oz);
            if (padG - rawGy > 0.04 && padG - rawGy < 2.60) rawGy = Math.max(rawGy, Math.min(padG + 0.14, rawGy + 0.65));
          }
        }
        const gy = this._roadApronAdjust(px, pz, rawGy);
        row.push(new THREE.Vector3(px, gy, pz));
      }
      return { s: sInKey(s), row };
    };
    const sInKey = (v) => Math.round(v * 1000);
    // 自适应细分：基础步长 ≤6m，当弦高差 >0.035m 或中心线曲率偏移 >0.18m 时对半细分（最大深度 5）
    const sArr = [];
    const nInit = Math.max(3, Math.ceil(scTotal / 6.0));
    for (let i = 0; i <= nInit; i++) sArr.push((i / nInit) * scTotal);
    if (isLishi) {
      for (const z of [309, 307, 305, 303, 300, 252, 250, 248, 136, 133, 130, 127, 124, -39, -42, -44, -46, -48]) {
        const i = centers.findIndex(c => c.z <= z);
        if (i < 1) continue;
        const t = (centers[i - 1].z - z) / (centers[i - 1].z - centers[i].z);
        sArr.push(sc[i - 1] + t * (sc[i] - sc[i - 1]));
      }
    }
    const rowCache = new Map();
    const getRow = (sVal) => {
      const key = sInKey(sVal);
      if (!rowCache.has(key)) rowCache.set(key, buildRow(sVal).row);
      return rowCache.get(key);
    };
    const refine = (sA, sB, depth) => {
      if (depth >= 5 || (sB - sA) < 1.1) return;
      const sM = (sA + sB) * 0.5;
      const rA = getRow(sA), rB = getRow(sB), rM = getRow(sM);
      let need = false;
      for (let k = 0; k < 3; k++) {
        const linY = (rA[k].y + rB[k].y) * 0.5, linX = (rA[k].x + rB[k].x) * 0.5, linZ = (rA[k].z + rB[k].z) * 0.5;
        if (Math.abs(rM[k].y - linY) > 0.035 || Math.hypot(rM[k].x - linX, rM[k].z - linZ) > 0.2) { need = true; break; }
      }
      if (need) {
        sArr.push(sM);
        refine(sA, sM, depth + 1);
        refine(sM, sB, depth + 1);
      }
    };
    for (let i = 0; i < nInit; i++) refine(sArr[i], sArr[i + 1], 0);
    const finalS = Array.from(new Set(sArr.map(sInKey))).sort((a, b) => a - b).map(v => v / 1000);
    const rows = finalS.map(sVal => getRow(sVal));
    smoothRows(rows, isLishi ? { legacyLishi: true } : opts);
    if (isLishi) {
      // 校医院入口位于红砖道外缘。按入口标高向两侧缓接，预留下沉路缘石的高度。
      const door = this.kp.doorVestibuleCapsV2.find(d => d.bid === 'bld_clinic_585');
      if (door) for (const row of rows) {
        const weight = 1 - smoothstep01((Math.abs(row[1].z - door.z) - 4) / 13);
        const drop = weight * Math.max(0, row[1].y - door.padRelY + .32);
        for (const v of row) v.y -= drop;
      }
    }
    return {
      id: r.id, rIdx, bucketKey, w: widthM,
      priority: opts.priority, locked: isLishi, maxGrade: opts.maxGrade,
      rows,
    };
  }

  // Pass 3：统一烘焙已解算完成的路网顶面三角网与步行高程索引（直段抽稀已在 solveRoadNetwork 锁死前完成，保证同构零漂移）
  _emitRoadTopSurface(entry) {
    const { bucketKey, rows } = entry;
    if (bucketKey === 'lishi') this.southRows = rows;

    let b = this._roadGeoBuckets.get(bucketKey);
    if (!b) { b = { pos: [], uv: [] }; this._roadGeoBuckets.set(bucketKey, b); }
    const plazaYaw = this.blueprints.westGate.yaw;
    const co = Math.cos(plazaYaw), si = Math.sin(plazaYaw);
    const pushTri = (p1, p2, p3) => {
      if (bucketKey === 'normal' && p1.x < 52 && p1.z > -60 && p1.z < 22) {
        const x = (p1.x + p2.x + p3.x) / 3 - 4, z = (p1.z + p2.z + p3.z) / 3 + 16;
        if (Math.abs(x * co - z * si) < 31.5 && Math.abs(x * si + z * co) < 22.5) {
          if (!this._roadGeoBuckets.has('gatePaving')) this._roadGeoBuckets.set('gatePaving', { pos: [], uv: [] });
          const apron = this._roadGeoBuckets.get('gatePaving');
          for (const p of [p1, p2, p3]) {
            const dx = p.x - 4, dz = p.z + 16;
            apron.pos.push(p.x, p.y, p.z);
            apron.uv.push((dx * co - dz * si + 31.5) / 4.8, (dx * si + dz * co + 22.5) / 4.8);
          }
          return;
        }
      }
      b.pos.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
      const uvS = bucketKey === 'plazaRoad' ? (1 / 4.8) : 0.14;
      b.uv.push(p1.x * uvS, p1.z * uvS, p2.x * uvS, p2.z * uvS, p3.x * uvS, p3.z * uvS);
    };
    const mc = 2;
    for (let i = 0; i < rows.length - 1; i++) {
      const r0 = rows[i], r1 = rows[i + 1];
      const skipRenderOverXiaoba = (bucketKey === 'lishi' && Math.max(r0[1].z, r1[1].z) > 307.45);
      for (let k = 0; k < mc; k++) {
        this._indexRoadTriangle(r0[k], r0[k + 1], r1[k]);
        this._indexRoadTriangle(r0[k + 1], r1[k + 1], r1[k]);
        if (!skipRenderOverXiaoba) {
          pushTri(r0[k], r0[k + 1], r1[k]);
          pushTri(r0[k + 1], r1[k + 1], r1[k]);
        }
      }
    }
  }

  // Pass 5：双向护坡完成后再按真实剩余落差补齐裙边（校内真陡坡高差 >0.85m 合并为长段毛石挡墙，严控三角面与零新增 drawCall）
  _emitRoadEdgeSkirts(entry) {
    const { id, bucketKey, rows } = entry;
    const isCampus = !id.startsWith('road_ext_');
    let b = this._roadGeoBuckets.get(bucketKey);
    if (!b) { b = { pos: [], uv: [] }; this._roadGeoBuckets.set(bucketKey, b); }
    const uvS = bucketKey === 'plazaRoad' ? (1 / 4.8) : 0.14;
    const pushSkirtTri = (p1, p2, p3) => {
      b.pos.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
      b.uv.push(p1.x * uvS, p1.z * uvS, p2.x * uvS, p2.z * uvS, p3.x * uvS, p3.z * uvS);
    };
    const down = (v, g) => new THREE.Vector3(v.x, Math.min(v.y - 1.15, g - 0.85), v.z);
    const flushRubbleRun = (run) => {
      if (!run) return;
      const { p0, p1, c0, c1, minG } = run;
      const dx = p1.x - p0.x, dz = p1.z - p0.z;
      const segL = Math.hypot(dx, dz);
      if (segL < 0.25) return;
      let inX = ((c0.x + c1.x) - (p0.x + p1.x)) * 0.5;
      let inZ = ((c0.z + c1.z) - (p0.z + p1.z)) * 0.5;
      const inL = Math.hypot(inX, inZ) || 1;
      inX = (inX / inL) * 0.20; inZ = (inZ / inL) * 0.20;
      const mx = (p0.x + p1.x) * 0.5 + inX, mz = (p0.z + p1.z) * 0.5 + inZ;
      const gMid = Math.min(
        this.terrain.sampleTerrainMeshY(mx, mz),
        this.terrain.sampleTerrainMeshY(mx - inX * 3.0, mz - inZ * 3.0),
        this.terrain.sampleTerrainMeshY(p0.x - inX * 2.5, p0.z - inZ * 2.5),
        this.terrain.sampleTerrainMeshY(p1.x - inX * 2.5, p1.z - inZ * 2.5)
      );
      const topMid = (p0.y + p1.y) * 0.5 - 0.06 - (run.sag || 0);
      // 剪切矩阵会把盒体高端底边整体抬高约 |p1.y - p0.y| * 0.5，须足额加厚底埋深度防拐角悬空露黑洞
      const shearHalf = Math.abs(p1.y - p0.y) * 0.58;
      const botY = Math.min(minG, gMid, p0.y - 1.0, p1.y - 1.0) - shearHalf - 1.85;
      const h = Math.max(0.7, topMid - botY);
      const yaw = Math.atan2(dx, dz);
      const m4 = new THREE.Matrix4().compose(
        new THREE.Vector3(mx, (topMid + botY) * 0.5, mz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
        new THREE.Vector3(0.36, h, segL + 0.16)
      );
      m4.elements[9] = (p1.y - p0.y) * (1 + 0.16 / segL);
      this._roadRubbleSkirtMatrices.push(m4);
    };
    const skirtLimit = isCampus ? 0.45 : (bucketKey === 'xiaoba' ? 0.42 : 0.78);
    const rubbleLimit = 1.25;
    for (const side of [0, 2]) {
      let run = null;
      for (let i = 0; i < rows.length - 1; i++) {
        const r0 = rows[i], r1 = rows[i + 1];
        if (bucketKey === 'lishi' && Math.max(r0[1].z, r1[1].z) > 307.45) {
          flushRubbleRun(run); run = null; continue;
        }
        const p0 = r0[side], p1 = r1[side];
        const g0 = this.terrain.sampleTerrainMeshY(p0.x, p0.z);
        const g1 = this.terrain.sampleTerrainMeshY(p1.x, p1.z);
        const drop = Math.max(p0.y - g0, p1.y - g1);
        if (isCampus && drop > rubbleLimit) {
          const dx = p1.x - p0.x, dz = p1.z - p0.z;
          const sl = Math.hypot(dx, dz) || 1;
          const ux = dx / sl, uz = dz / sl;
          const grade = (p1.y - p0.y) / sl;
          if (run) {
            const runL = Math.hypot(p1.x - run.p0.x, p1.z - run.p0.z);
            const dot = run.ux * ux + run.uz * uz;
            const gradeDiff = Math.abs(grade - run.grade);
            if (runL > 12.0 || dot < 0.975 || gradeDiff > 0.055) {
              flushRubbleRun(run);
              run = { p0, p1, c0: r0[1], c1: r1[1], minG: Math.min(g0, g1), ux, uz, grade, sag: 0 };
            } else {
              run.p1 = p1; run.c1 = r1[1]; run.minG = Math.min(run.minG, g0, g1);
            }
          } else {
            run = { p0, p1, c0: r0[1], c1: r1[1], minG: Math.min(g0, g1), ux, uz, grade, sag: 0 };
          }
        } else {
          flushRubbleRun(run); run = null;
          if (drop > skirtLimit) {
            const d0 = down(p0, g0), d1 = down(p1, g1);
            if (side === 0) { pushSkirtTri(d0, d1, p1); pushSkirtTri(d0, p1, p0); }
            else { pushSkirtTri(p0, p1, d1); pushSkirtTri(p0, d1, d0); }
          }
        }
      }
      flushRubbleRun(run);
    }
  }

  _buildRoadsAndLots() {
    this._roadGeoBuckets = new Map();
    this._roadRubbleSkirtMatrices = [];
    const curbMat = this._getMat('curbStone', { color: 0xd3cdbf, roughness: 0.85 });
    const curbMatrices = [];
    const roadEntries = [];

    // Pass 1：全校 71 条道路采集初始压平地形骨架
    this.bundle.roads.forEach((r, rIdx) => {
      const isPlazaRoad = r.style === 'plaza' || r.id === 'road_campus_teach_axis';
      const isArterial = r.id === 'road_ext_xiaoba' || r.id === 'road_ext_lvxin' || r.id === 'road_ext_bridge' || r.id === 'road_ext_xueyuan';
      const isLishi = r.id === 'road_campus_lishi';
      const bucketKey = isLishi ? 'lishi'
        : r.id === 'road_ext_xiaoba' ? 'xiaoba'
        : isPlazaRoad ? 'plazaRoad'
        : r.style === 'branch' ? 'branch'
        : 'normal';
      // 等级基准抬高收窄至 1cm 渲染层级（略抬 +4cm 防路侧贴楼浅埋；礼士路保持既有样板 0.255m 零退化）
      const tierLift = isLishi ? 0.255
        : isArterial ? 0.225
        : bucketKey === 'normal' ? 0.215
        : bucketKey === 'plazaRoad' ? 0.205
        : 0.195;
      const baseLiftM = tierLift + (rIdx % 12) * 0.0005;
      const isCampusMain = r.id.startsWith('road_campus_') && !isLishi;
      const priority = isLishi ? 1.0
        : isArterial ? 0.95
        : (isCampusMain && r.id !== 'road_campus_teach_axis') ? 0.85
        : (r.id === 'road_campus_teach_axis' || isPlazaRoad) ? 0.68
        : 0.42;
      const longWin = ['road_campus_xiwu', 'road_campus_wanjing_n', 'road_campus_teach_axis', 'road_campus_wenxue'].includes(r.id);
      const smoothOpts = {
        priority,
        winR: longWin ? 13 : (isArterial || isCampusMain ? 11 : 8),
        maxGrade: isArterial ? 0.125 : (isCampusMain ? 0.125 : 0.165),
        maxCross: (isArterial || isCampusMain) ? 0.032 : 0.040,
      };
      const entry = this._sampleRoadRibbonRows(r, rIdx, bucketKey, baseLiftM, smoothOpts);
      if (entry) roadEntries.push(entry);

      const pts = r.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const x0 = pts[i][0], z0 = pts[i][2], x1 = pts[i + 1][0], z1 = pts[i + 1][2];
        const effHalfW = isLishi ? (r.w * 0.5 + 0.8 * smoothstep01((((z0 + z1) * 0.5) - 25) / 30)) : (r.w * 0.5);
        this.roadSegments2D.push({ x0, z0, x1, z1, halfW: effHalfW, id: r.id });
      }
    });

    // Pass 2：全校路网路口高程统一解算 + 纵坡限幅 + 高优路面逐顶点精确锁死
    solveRoadNetwork(roadEntries);

    // Pass 3：统一烘焙路面顶面与步行高程索引
    for (const entry of roadEntries) this._emitRoadTopSurface(entry);

    // Pass 4：路侧双向护坡融合（下坡安全软回填 + 上坡外扩削坡）
    finishRoadBed(this, roadEntries);

    // Pass 5：基于护坡后的真实地形补齐路侧裙边与陡坡毛石挡墙
    for (const entry of roadEntries) this._emitRoadEdgeSkirts(entry);

    // Pass 6：基于最终定型路面布置大干道路缘石（跳过交叉路口开口并按两端高程顺坡贴合，杜绝路口悬空刺条）
    const hitsOtherRoad = (px, pz, selfId) => {
      for (let i = 0; i < this.roadSegments2D.length; i++) {
        const s = this.roadSegments2D[i];
        if (s.id === selfId) continue;
        const dx = s.x1 - s.x0, dz = s.z1 - s.z0, l2 = dx * dx + dz * dz || 1;
        const t = clamp(((px - s.x0) * dx + (pz - s.z0) * dz) / l2, 0, 1);
        const d = Math.hypot(px - (s.x0 + t * dx), pz - (s.z0 + t * dz));
        if (d < s.halfW + 0.85) return true;
      }
      return false;
    };
    this.bundle.roads.forEach((r) => {
      const placeCurb = (r.w >= 10.5 || r.id === 'road_ext_xiaoba');
      if (!placeCurb) return;
      const pts = r.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const x0 = pts[i][0], z0 = pts[i][2], x1 = pts[i + 1][0], z1 = pts[i + 1][2];
        const segLen = Math.hypot(x1 - x0, z1 - z0);
        if (segLen < 0.6) continue;
        const yaw = Math.atan2(x1 - x0, z1 - z0);
        const ux = (x1 - x0) / segLen, uz = (z1 - z0) / segLen;
        const nx = -uz, nz = ux;
        const subN = Math.max(1, Math.ceil(segLen / 13));
        for (let k = 0; k < subN; k++) {
          const tm = (k + 0.5) / subN;
          const subL = segLen / subN;
          for (const side of [-1, 1]) {
            const cx = x0 + (x1 - x0) * tm + nx * side * (r.w * 0.5 + 0.14);
            const cz = z0 + (z1 - z0) * tm + nz * side * (r.w * 0.5 + 0.14);
            // 肖坝路口预留整条礼士路开口，横向路缘不可伸进宽阔坡脚车道与红砖人行道。
            if (r.id === 'road_ext_xiaoba' && Math.hypot(cx - 519, cz - 307) < subL * .5 + 7.8) continue;
            // 门斗压平区 4.8m 内不摆放横穿入口的路缘石
            if (this._isInDoorApronCore(cx, cz, 4.8)) continue;
            // 横跨石梯时不摆路缘石（石梯自身有侧护墙）
            if (this._isOnStairCorridor(cx, cz)) continue;
            const e0x = cx - ux * (subL * 0.48), e0z = cz - uz * (subL * 0.48);
            const e1x = cx + ux * (subL * 0.48), e1z = cz + uz * (subL * 0.48);
            // 跳过与其他道路交叉路口，防白色长条路缘石横切/悬空刺出路口
            if (hitsOtherRoad(cx, cz, r.id) || hitsOtherRoad(e0x, e0z, r.id) || hitsOtherRoad(e1x, e1z, r.id)) continue;
            const sampleCurbTop = (px, pz) => {
              const gP = this.renderGroundY(px, pz);
              const rIn = this.roadHeightAt(px - nx * side * 0.45, pz - nz * side * 0.45);
              return Math.max(gP + 0.12, (rIn !== null ? rIn : gP) + 0.09);
            };
            const top0 = sampleCurbTop(e0x, e0z);
            const top1 = sampleCurbTop(e1x, e1z);
            const topMid = (top0 + top1) * 0.5;
            const gMin = Math.min(this.renderGroundY(cx, cz), this.renderGroundY(e0x, e0z), this.renderGroundY(e1x, e1z));
            const bot = Math.min(gMin, top0, top1) - Math.abs(top1 - top0) * 0.55 - 0.85;
            const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
            const m4 = new THREE.Matrix4().compose(
              new THREE.Vector3(cx, (topMid + bot) * 0.5, cz), q, new THREE.Vector3(0.25, Math.max(0.35, topMid - bot), subL + 0.12)
            );
            m4.elements[9] = (top1 - top0) * (1 + 0.12 / Math.max(0.5, subL));
            curbMatrices.push(m4);
          }
        }
      }
    });
    // 道路按沥青、肖坝路、园区支路与广场铺地分组。
    for (const [key, b] of this._roadGeoBuckets.entries()) {
      if (!b.pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geo.computeVertexNormals();
      const isStone = key === 'gatePaving' || key === 'plazaRoad';
      const isMainAsph = key === 'xiaoba' || key === 'normal' || key === 'lishi';
      const mat = new THREE.MeshStandardMaterial({
        map: isStone ? this.sharedTex.plaza : this.sharedTex.asphalt,
        color: key === 'gatePaving' ? 0xfffcf5 : key === 'plazaRoad' ? 0xf6f2e8 : key === 'branch' ? 0xe4e1d8 : (key === 'xiaoba' ? 0xdde2e8 : 0xf2f0ea),
        roughness: isStone ? 0.90 : 0.86, metalness: 0.02, side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: key === 'xiaoba' ? -3.0 : (isMainAsph ? -2.2 : (key === 'branch' ? -1.2 : 0.4)),
        polygonOffsetUnits: key === 'xiaoba' ? -3.0 : (isMainAsph ? -2.2 : (key === 'branch' ? -1.2 : 0.4)),
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.renderOrder = key === 'xiaoba' ? 6 : (isMainAsph ? 5 : (key === 'branch' ? 4 : 3));
      mesh.name = 'roadsMerged_' + key;
      this.group.add(mesh);
    }

    this._roadGeoBuckets.clear();
    if (curbMatrices.length) {
      const im = new THREE.InstancedMesh(this._getFaceCulledBoxGeo('curb6', ['py', 'px', 'nx']), curbMat, curbMatrices.length);
      curbMatrices.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      im.name = 'roadCurbsInstanced';
      this.group.add(im);
    }

    // 南坡礼士路采用浅色车道和两侧抬高的砖面步台
    this._buildSouthSlopeSidewalks();
    this._buildLaneMarkings();
    this._buildParkingLots();
    this._buildEntranceWalkways();
  }

  // 全校楼栋门斗自动入户硬化连通路：起点锁门斗底坪、终点锁接驳处 roadHeightAt，中间顺坡封裙、超陡自动补规整微台阶
  _buildEntranceWalkways() {
    const caps = (this.kp && this.kp.doorVestibuleCapsV2) || [];
    const bldById = new Map((this.bundle.buildings || []).map(b => [b.id, b]));
    const pos = [], uv = [];
    const pushQuad = (a, b, c, d, walkable = true) => {
      if (walkable) {
        const liftTri = (p1, p2, p3) => {
          const mx = (p1.x + p2.x + p3.x) / 3, mz = (p1.z + p2.z + p3.z) / 3;
          const my = (p1.y + p2.y + p3.y) / 3;
          const gm = this.terrain.sampleTerrainMeshY(mx, mz);
          if (my < gm + 0.045) {
            const lift = (gm + 0.05) - my;
            p1.y += lift; p2.y += lift; p3.y += lift;
          }
        };
        liftTri(a, b, c);
        liftTri(c, b, d);
        this._indexRoadTriangle(a, b, c, this._walkTriBuckets);
        this._indexRoadTriangle(c, b, d, this._walkTriBuckets);
      }
      for (const v of [a, b, c, c, b, d]) {
        pos.push(v.x, v.y, v.z);
        uv.push(v.x * 0.22, v.z * 0.22);
      }
    };
    const pushSkirt = (p0, p1) => {
      const g0 = this.terrain.sampleTerrainMeshY(p0.x, p0.z);
      const g1 = this.terrain.sampleTerrainMeshY(p1.x, p1.z);
      if (p0.y - g0 <= 0.08 && p1.y - g1 <= 0.08) return;
      const b0 = new THREE.Vector3(p0.x, Math.min(g0, p0.y) - 0.42, p0.z);
      const b1 = new THREE.Vector3(p1.x, Math.min(g1, p1.y) - 0.42, p1.z);
      pushQuad(p0, p1, b0, b1, false);
    };
    const nearestRoadPt = (x, z) => {
      let best = null, bestD = Infinity;
      for (const s of (this.roadSegments2D || [])) {
        const dx = s.x1 - s.x0, dz = s.z1 - s.z0, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - s.x0) * dx + (z - s.z0) * dz) / l2));
        const px = s.x0 + t * dx, pz = s.z0 + t * dz;
        const d = Math.hypot(x - px, z - pz);
        if (d < bestD) { bestD = d; best = { x: px, z: pz, d, halfW: s.halfW, id: s.id }; }
      }
      return best;
    };
    for (const c of caps) {
      const b = bldById.get(c.bid);
      // 跳过校门与保安亭（如南校门保安亭旁绝不乱拉斜石板扎进大马路！）
      if (!b || b.cat === 'gate' || b.cat === 'gatehouse' || b.zone !== 'campus') continue;
      const yaw = (c.outYawLocal || 0) + (b.rot || 0);
      const sx = Math.sin(yaw), sz = Math.cos(yaw);
      const nx = sz, nz = -sx;
      const xStart = c.x + sx * 1.4, zStart = c.z + sz * 1.4;
      const nr = nearestRoadPt(xStart, zStart);
      if (!nr) continue;
      this.entrancePaths.push([c.x, c.z, nr.x, nr.z]);
      const isLishiBrick = nr.id === 'road_campus_lishi' && nr.z > 35;
      const stopRadius = isLishiBrick ? (nr.halfW + 2.20) : Math.max(0.5, nr.halfW - 0.20);
      const gap = nr.d - stopRadius;
      const gStart = this.terrain.sampleTerrainMeshY(xStart, zStart);
      // 门前底坪严格保留门斗下步空间（<= b.baseRelY - 0.25）且贴地不埋土
      const yDoor = Math.max(gStart + 0.035, Math.min(b.baseRelY - 0.25, gStart + 0.04));

      const rYCenter = this.roadHeightAt(nr.x, nr.z);
      const baseRoadY0 = rYCenter !== null ? rYCenter : (gStart + 0.04);
      const yRoad0 = isLishiBrick
        ? ((this.sidewalkHeightAt(nr.x, nr.z) ?? (baseRoadY0 + 0.11)) - 0.015)
        : (baseRoadY0 - 0.02);

      // 1) 门前硬质石板迎宾小坪（近路短距时自动收短并向路缘顺接，防形成孤立台阶坪）
      const isShortApproach = nr.d < 10.0;
      const landDepth = isShortApproach ? Math.min(0.55, Math.max(0.35, gap * 0.15)) : (gap < 7.5 ? Math.min(0.85, Math.max(0.45, gap * 0.20)) : Math.min(2.2, Math.max(0.9, gap + 0.35)));
      if (gap > -0.3) {
        const slopeLanding = gap < 2.2;
        const landPts = [[-2.1, 0.2], [2.1, 0.2], [-2.1, 0.2 + landDepth], [2.1, 0.2 + landDepth]].map(([u, v], idx) => {
          const px = xStart + nx * u + sx * v, pz = zStart + nz * u + sz * v;
          const baseY = (slopeLanding && idx >= 2) ? yRoad0 : yDoor;
          const py = Math.max(baseY, this.terrain.sampleTerrainMeshY(px, pz) + 0.03);
          return new THREE.Vector3(px, py, pz);
        });
        pushQuad(landPts[0], landPts[1], landPts[2], landPts[3], true);
      }

      // 2) 若门口距目标路外缘在 1.2m~34m 之间，双端标高锁死直抵目标路外缘
      if (gap < 1.2 || gap > 34.0) continue;
      const xA = xStart + sx * (0.2 + landDepth - 0.15), zA = zStart + sz * (0.2 + landDepth - 0.15);
      const toRoadDx = nr.x - xA, toRoadDz = nr.z - zA;
      const toRoadLen = Math.hypot(toRoadDx, toRoadDz);
      if (toRoadLen <= stopRadius + 0.5) continue;
      const ux = toRoadDx / toRoadLen, uz = toRoadDz / toRoadLen;
      const runL = toRoadLen - stopRadius;
      const xB = xA + ux * runL, zB = zA + uz * runL;
      const pxN = -uz * 1.2, pzN = ux * 1.2;
      let blocked = false;
      const segs = Math.max(4, Math.ceil(runL / 1.5));
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        const mx = xA + ux * runL * t, mz = zA + uz * runL * t;
        if (this.terrain.isWater(mx, mz)) { blocked = true; break; }
        const hitB = this.terrain.pointInBuildingOBB(mx, mz, true);
        if (hitB && hitB.id !== b.id) { blocked = true; break; }
      }
      if (blocked) continue;

      const rY = this.roadHeightAt(nr.x, nr.z);
      const rEdgeY = this.roadHeightAt(xB, zB);
      const baseRoadY = rY !== null ? rY : (rEdgeY !== null ? rEdgeY : (this.terrain.sampleTerrainMeshY(xB, zB) + 0.04));
      const yRoad = isLishiBrick
        ? ((this.sidewalkHeightAt(xB, zB) ?? (baseRoadY + 0.11)) - 0.015)
        : (baseRoadY - 0.02);
      const dyTotal = yRoad - yDoor;
      const gradeAbs = Math.abs(dyTotal) / Math.max(1.0, runL);
      // 路侧留出平顺齐平颈部（短距高差在门前步梯段快速收坡，靠路侧平接 yRoad）
      const collarDist = isShortApproach ? Math.max(2.6, runL * 0.78) : Math.min(3.4, Math.max(1.8, runL * 0.52));
      const tCollar = clamp(1.0 - collarDist / runL, 0.16, 0.72);
      const profileY = (t, px, pz) => {
        let base;
        if (t >= tCollar) {
          base = yRoad;
        } else {
          const u = clamp(t / tCollar, 0, 1);
          const blend = 0.35 * u + 0.65 * smoothstep01(u);
          base = yDoor + dyTotal * blend;
        }
        // 靠路齐平颈部：已踏上马路面则贴齐路高，仍在草坡上则严格高出地形 +0.035m，彻底杜绝绿草皮切穿水泥步道
        const gMesh = this.terrain.sampleTerrainMeshY(px, pz);
        if (t >= tCollar) {
          const rHere = this.roadHeightAt(px, pz);
          if (rHere !== null) return Math.max(base, rHere - 0.015);
          return Math.max(base, gMesh + 0.035);
        }
        return Math.max(base, gMesh + 0.035);
      };

      for (let i = 0; i < segs; i++) {
        const t0 = i / segs, t1 = (i + 1) / segs;
        const p0x = xA + ux * runL * t0, p0z = zA + uz * runL * t0;
        const p1x = xA + ux * runL * t1, p1z = zA + uz * runL * t1;
        const aL = new THREE.Vector3(p0x - pxN, profileY(t0, p0x - pxN, p0z - pzN), p0z - pzN);
        const aR = new THREE.Vector3(p0x + pxN, profileY(t0, p0x + pxN, p0z + pzN), p0z + pzN);
        const bL = new THREE.Vector3(p1x - pxN, profileY(t1, p1x - pxN, p1z - pzN), p1z - pzN);
        const bR = new THREE.Vector3(p1x + pxN, profileY(t1, p1x + pxN, p1z + pzN), p1z + pzN);
        pushQuad(aL, aR, bL, bR, true);
        pushSkirt(aL, bL);
        pushSkirt(bR, aR);
      }

      // 超陡入户道（总高差 >0.65m 或纵坡 >16%）自动在斜坡中段铺设嵌入式规整石台阶（复用 stairStepInstances，零新增 drawCall）
      if (Math.abs(dyTotal) > 0.65 || gradeAbs > 0.16) {
        const spanL = runL * tCollar * 0.9;
        const nMicro = clamp(Math.ceil(Math.abs(dyTotal) / 0.155), 3, Math.max(3, Math.floor(spanL / 0.36)));
        const stepDepth = spanL / nMicro + 0.04;
        const walkYaw = Math.atan2(ux, uz);
        const qStep = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, walkYaw, 0));
        for (let k = 0; k < nMicro; k++) {
          const tm = (0.04 + ((k + 0.5) / nMicro) * 0.90) * tCollar;
          const sxM = xA + ux * runL * tm, szM = zA + uz * runL * tm;
          const topY = profileY(tm, sxM, szM) + 0.035;
          const gMin = Math.min(
            this.terrain.sampleTerrainMeshY(sxM, szM),
            this.terrain.sampleTerrainMeshY(sxM - pxN, szM - pzN),
            this.terrain.sampleTerrainMeshY(sxM + pxN, szM + pzN)
          );
          const botY = Math.min(gMin, topY - 0.16) - 0.36;
          this.stairStepInstances.push({
            matrix: new THREE.Matrix4().compose(
              new THREE.Vector3(sxM, (topY + botY) * 0.5, szM), qStep,
              new THREE.Vector3(2.36, topY - botY, stepDepth)
            ),
            cx: sxM, cz: szM, topY, botY, stairId: 'walkway_' + b.id + '_' + k,
          });
          this.walkableExtraSteps.push({ cx: sxM, cz: szM, topY, w: 2.36, depth: stepDepth, rot: walkYaw });
        }
      }
    }
    if (pos.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        map: this.sharedTex.plaza, color: 0xeee9dc, roughness: 0.90, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: 1.8, polygonOffsetUnits: 1.8,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.renderOrder = 2;
      mesh.name = 'entranceWalkwaysMerged';
      this.group.add(mesh);
    }
  }

  deckAt(x, z) {
    if (x < 0 || x > 480 || z > 0 || z < -400) return null;
    return this.decks.find(d => this.terrain.pointInOBB(x, z, d.cx, d.cz, d.w, d.depth, d.rot));
  }

  blocksWalk(x, z) {
    return this.barriers.some(([ax, az, bx, bz, r]) => {
      if (x < Math.min(ax,bx)-r || x > Math.max(ax,bx)+r || z < Math.min(az,bz)-r || z > Math.max(az,bz)+r) return false;
      const dx=bx-ax, dz=bz-az;
      const t=Math.max(0, Math.min(1, ((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz || 1)));
      return Math.hypot(x-ax-t*dx,z-az-t*dz) < r;
    });
  }

  _buildSouthSlopeSidewalks() {
    // 车道、左右步台及步行面共用横断面。两头收坡，让出肖坝路和西物大道。
    if(!this.southRows)return;
    const pos=[],uv=[],colors=[];
    const brick=new THREE.Color(0xb57965),edge=new THREE.Color(0xc6b9a5);
    const face=(a,b,c,d,tint,walk=false)=>{
      if(walk){
        const liftTri=(p1,p2,p3)=>{
          const mx=(p1.x+p2.x+p3.x)/3, mz=(p1.z+p2.z+p3.z)/3, my=(p1.y+p2.y+p3.y)/3;
          const gm=this.terrain.sampleTerrainMeshY(mx,mz);
          if(my<gm+0.03){
            const lift=(gm+0.035)-my;
            p1.y+=lift; p2.y+=lift; p3.y+=lift;
          }
        };
        liftTri(a,b,c);
        liftTri(c,b,d);
      }
      for(const v of [a,b,c,c,b,d]){
        pos.push(v.x,v.y,v.z);
        uv.push(v.x*.39,v.z*.39);
        colors.push(tint.r,tint.g,tint.b);
      }
      if(walk){
        this._indexRoadTriangle(a,b,c,this._walkTriBuckets);
        this._indexRoadTriangle(c,b,d,this._walkTriBuckets);
      }
    };
    for(const side of [0,2]){
      let prev=null;
      const close=section=>{
        if(section)face(section.a,section.c,section.inner,section.outer,edge);
      };
      for(const row of this.southRows){
        const center=row[1], curb=row[side];
        // 北端精确止于西物大道南路缘(Z>=-40.2)，彻底消除红砖道末端扎进西物大道黑柏油路（图5红框1）！
        if(center.z>306.6 || center.z< -40.2){close(prev);prev=null;continue;}
        const dir=curb.clone().sub(center);
        dir.y=0;
        dir.normalize();
        const at=d=>curb.clone().addScaledVector(dir,d);
        // 顺坡平铺宽阔红砖人行道（贴地微高标准路缘石+0.13m，无台阶感；半亩园夹道与医院外墙处自动收窄不穿楼）
        const a=at(-.018), b=at(.15);
        let width=center.z>35 ? 2.35 : 1.45;
        if(side===0 && center.z>112 && center.z<144) width=Math.min(width, Math.max(1.25, (curb.x-549.1)/(-dir.x)));
        if(side===2 && center.z<25 && center.z> -48) width=Math.min(width,(567.84-curb.x)/dir.x);
        const c=at(width);
        if(width<.2 || this.terrain.pointInBuildingOBB(b.x,b.z,true) ||
           this.terrain.pointInBuildingOBB(c.x,c.z,true)){close(prev);prev=null;continue;}
        const blend=smoothstep01(Math.min(306.6-center.z,center.z+48)/8);
        const outerG=Math.min(this.terrain.sampleTerrainMeshY(c.x,c.z)+.06, center.y+.18);
        // 半亩园东通道 T 口(side===0, z≈15.8)采用平滑下沉路缘坡口，人车无台阶进出
        const bmyMouthDip = (side === 0) ? (1 - smoothstep01(Math.max(0, Math.abs(center.z - 15.8) - 1.5) / 2.6)) : 0;
        const curbLift = 0.13 * (1 - bmyMouthDip) + 0.03 * bmyMouthDip;
        const top=Math.max(center.y + curbLift, curb.y + (0.055 * (1 - bmyMouthDip) + 0.015 * bmyMouthDip), outerG * (1 - bmyMouthDip) + (center.y + 0.03) * bmyMouthDip);
        for(const p of [a,b,c]){
          const end=this.roadHeightAt(p.x,p.z) ?? curb.y;
          p.y=(end+.018)*(1-blend)+top*blend;
        }
        const inner=at(-.018),outer=at(width);
        inner.y=curb.y-.45;
        outer.y=Math.min(this.terrain.sampleTerrainMeshY(c.x,c.z),a.y)-.65;
        if(prev){
          face(prev.a,prev.b,a,b,edge,true);
          face(prev.b,prev.c,b,c,brick,true);
          face(prev.inner,prev.a,inner,a,edge);
          face(prev.c,prev.outer,c,outer,edge);
        }
        const section={a,b,c,inner,outer};
        if(!prev)close(section);
        prev=section;
      }
      close(prev);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geo.computeVertexNormals();
    const mat=new THREE.MeshStandardMaterial({map:this.sharedTex.plaza,vertexColors:true,side:THREE.DoubleSide,roughness:.9});
    const mesh=new THREE.Mesh(geo,mat);
    mesh.name='southSlopeRaisedSidewalks';
    mesh.receiveShadow=true;
    this.group.add(mesh);
  }

  _isInDoorApronCore(x, z, radiusM) {
    const k = Math.floor(x / 20) + ',' + Math.floor(z / 20);
    const cand = this.terrain.doorPadBuckets ? this.terrain.doorPadBuckets.get(k) : null;
    if (!cand) return false;
    for (const dp of cand) {
      if (Math.hypot(x - dp.x, z - dp.z) < radiusM) return true;
    }
    return false;
  }

  _isOnStairCorridor(x, z, extraPad = 0.5) {
    for (const st of this.bundle.stairs || []) {
      const x0 = st.startXZ[0], z0 = st.startXZ[1], dx = st.endXZ[0] - x0, dz = st.endXZ[1] - z0;
      const segL = Math.hypot(dx, dz) || 1;
      const ux = dx / segL, uz = dz / segL;
      const along = (x - x0) * ux + (z - z0) * uz;
      const endExt = Math.min(2.4, extraPad);
      const tClamped = clamp(along, -endExt, segL + endExt);
      const px = x0 + ux * tClamped, pz = z0 + uz * tClamped;
      if (Math.hypot(x - px, z - pz) < (st.w || 5) * 0.5 + extraPad) return true;
    }
    return false;
  }

  // 扁平标线带：每个顶点都精确落在 roadHeightAt + 0.03，绝不被 +0.22m 路面活埋
  _pushMarkStrip(x0, z0, x1, z1, widthM, bucketArr, depth = 0) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 1e-4) return;
    // 自适应二分：当路段弯折/横坡变化导致中点或侧边中点与端点线性插值偏差 >6mm 时细分（红线净空 30mm，裕量 4.7 倍以上）
    if (depth < 3 && len > 2.2) {
      const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
      const nx = -(z1 - z0) / len, nz = (x1 - x0) / len;
      const hw = widthM * 0.5;
      const yaL = this.roadHeightAt(x0 - nx * hw, z0 - nz * hw), ybL = this.roadHeightAt(x1 - nx * hw, z1 - nz * hw);
      const yaR = this.roadHeightAt(x0 + nx * hw, z0 + nz * hw), ybR = this.roadHeightAt(x1 + nx * hw, z1 + nz * hw);
      const ymL = this.roadHeightAt(mx - nx * hw, mz - nz * hw), ymR = this.roadHeightAt(mx + nx * hw, mz + nz * hw);
      const vals = [yaL, ybL, yaR, ybR, ymL, ymR];
      if (vals.some(v => v === null) ||
          (ymL !== null && Math.abs(ymL - (yaL + ybL) * 0.5) > 0.014) ||
          (ymR !== null && Math.abs(ymR - (yaR + ybR) * 0.5) > 0.014)) {
        this._pushMarkStrip(x0, z0, mx, mz, widthM, bucketArr, depth + 1);
        this._pushMarkStrip(mx, mz, x1, z1, widthM, bucketArr, depth + 1);
        return;
      }
    }
    const ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    const hw = widthM * 0.5;
    const ptsXZ = [
      [x0 - uz * hw, z0 + ux * hw],
      [x1 - uz * hw, z1 + ux * hw],
      [x0 + uz * hw, z0 - ux * hw],
      [x1 + uz * hw, z1 - ux * hw],
    ];
    const V = [];
    for (const [px, pz] of ptsXZ) {
      const ry = this.roadHeightAt(px, pz);
      if (ry === null || ry === undefined) return; // 任一角不落在路面内则跳过本段，防越界悬空
      V.push(new THREE.Vector3(px, ry + 0.03, pz));
    }
    const emit = (p, q, r) => {
      bucketArr.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
      this.roadMarkingVertices.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
    };
    emit(V[0], V[1], V[2]);
    emit(V[2], V[1], V[3]);
  }

  _buildLaneMarkings() {
    this.whiteMarkPos = [];
    this.yellowMarkPos = [];
    const isXiaobaId = (id) => id === 'road_xiaoba_main' || id === 'road_ext_xiaoba';
    // 主干道交叉口避让查询：避免 T 字/十字路口标线相互穿插扎出对面（图9！）
    const majorRoadSegs = (this.roadSegments2D || []).filter(s =>
      !s.id.startsWith('road_branch_') && s.id !== 'road_campus_teach_axis' &&
      (!s.id.startsWith('road_ext_') || ['road_ext_xiaoba', 'road_ext_lvxin', 'road_ext_bridge', 'road_ext_xueyuan'].includes(s.id))
    );
    const inOtherMajorJunction = (mx, mz, myId) => {
      for (const s of majorRoadSegs) {
        if (s.id === myId) continue;
        const dx = s.x1 - s.x0, dz = s.z1 - s.z0, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((mx - s.x0) * dx + (mz - s.z0) * dz) / l2));
        if (Math.hypot(mx - (s.x0 + t * dx), mz - (s.z0 + t * dz)) < s.halfW + 1.8) return true;
      }
      return false;
    };
    for (const r of this.bundle.roads) {
      const isXiaoba = isXiaobaId(r.id);
      if (r.style === 'plaza' || r.style === 'branch' || r.id === 'road_campus_teach_axis') continue;
      // 施划分级：肖坝路（双黄实线+白边线）；校园双向主干道及南坡礼士路（中央醒目黄色虚线，图1+图9！）；外部大干道（白虚线+边线）
      const isCampusYellowDash = ['road_campus_xiwu', 'road_campus_wenxue', 'road_campus_fanglin', 'road_campus_chenxi_w', 'road_campus_chenxi_e', 'road_campus_lishi'].includes(r.id);
      const isArterial = isXiaoba || r.w >= 12;
      if (!isXiaoba && !isCampusYellowDash && r.w < 9.0) continue;
      const pts = r.points;
      const drawDashes = !isXiaoba;
      const drawEdgeLine = isXiaoba || r.w >= 14;
      const drawDoubleYellow = isXiaoba;
      const dashLanes = drawDoubleYellow ? [-0.22, 0.22] : [0];
      let cumDist = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0], az = pts[i][2], bx = pts[i + 1][0], bz = pts[i + 1][2];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 0.5) continue;
        const ux = (bx - ax) / segLen, uz = (bz - az) / segLen;
        const nx = -uz, nz = ux;
        const lineRun = (off, wBar, arr, sFrom, sTo, skipJunc = false) => {
          const runLen = sTo - sFrom;
          if (runLen < 0.25) return;
          const x0 = ax + ux * sFrom + nx * off, z0 = az + uz * sFrom + nz * off;
          const x1 = ax + ux * sTo + nx * off, z1 = az + uz * sTo + nz * off;
          if (skipJunc && inOtherMajorJunction((x0 + x1) * 0.5, (z0 + z1) * 0.5, r.id)) return;
          this._pushMarkStrip(x0, z0, x1, z1, wBar, arr);
        };
        if (drawDoubleYellow) {
          for (const off of dashLanes) {
            lineRun(off, 0.15, this.yellowMarkPos, 0, segLen, false);
          }
        } else if (isCampusYellowDash) {
          // 校园主干道与南坡中间车道：真实黄色虚线（2.6m 实 / 3.0m 间隔，跨段连续相位，路口自动断线，图1 & 图9！）
          const skipWestPlaza = (r.id === 'road_campus_xiwu' && ax < 48 && bx < 48);
          const skipLishiGate = (r.id === 'road_campus_lishi' && ((az + bz) * 0.5 < 110 || (az + bz) * 0.5 > 296));
          if (!skipWestPlaza && !skipLishiGate) {
            const period = 5.6, dashLen = 2.6;
            const startCycle = Math.floor(cumDist / period) * period;
            for (let g0 = startCycle; g0 < cumDist + segLen; g0 += period) {
              const s0 = Math.max(0, g0 - cumDist);
              const s1 = Math.min(segLen, g0 + dashLen - cumDist);
              if (s1 - s0 >= 0.45) lineRun(0, 0.16, this.yellowMarkPos, s0, s1, true);
            }
          }
          // v9.7: 对照 B 站实拍视频帧，南坡礼士路车道两侧加绘醒目白色实线边线（位于蓝白护栏内侧 ±2.35m，0 新增 drawCall！）
          if (r.id === 'road_campus_lishi' && !skipLishiGate) {
            for (const side of [-1, 1]) {
              lineRun(side * 2.35, 0.12, this.whiteMarkPos, 0, segLen, true);
            }
          }
          // 校园主干道与西物大道交口处增补短白虚线导流线（复现视频帧路口白虚线）
          if (r.id === 'road_campus_xiwu' && !skipWestPlaza) {
            const midZ = (az + bz) * 0.5;
            if (midZ < 0 && ax > 60 && ax < 900) {
              for (const side of [-1, 1]) {
                const offW = side * (r.w * 0.5 - 0.55);
                const mxE = (ax + bx) * 0.5 + nx * offW, mzE = (az + bz) * 0.5 + nz * offW;
                if (inOtherMajorJunction(mxE, mzE, r.id)) {
                  for (let s = 0; s < segLen; s += 2.6) {
                    const s2 = Math.min(segLen, s + 1.3);
                    if (s2 - s >= 0.35) lineRun(offW, 0.13, this.whiteMarkPos, s, s2, false);
                  }
                }
              }
            }
          }
        } else if (drawDashes) {
          for (let s = 0; s < segLen; s += 4.5) {
            const s2 = Math.min(segLen, s + 2.6);
            if (s2 - s >= 0.5) lineRun(0, 0.15, this.whiteMarkPos, s, s2, true);
          }
        }
        if (drawEdgeLine) {
          for (const side of [-1, 1]) {
            lineRun(side * (r.w * 0.5 - 0.42), 0.14, this.whiteMarkPos, 0, segLen, false);
          }
        }
        const zebras = [];
        if (isXiaoba && this.blueprints.xiaobaRoad) {
          for (const zm of (this.blueprints.xiaobaRoad.zebraCrossingsAlongM || [])) {
            if (zm >= cumDist - 0.5 && zm < cumDist + segLen) zebras.push(zm - cumDist);
          }
        } else if (isArterial && (i === Math.floor(pts.length * 0.3) || i === Math.floor(pts.length * 0.7))) {
          zebras.push(segLen * 0.5);
        }
        for (const zs of zebras) {
          if (zs < 2 || zs > segLen - 2) continue;
          const nBars = Math.floor((r.w - 1.4) / 1.15);
          for (let b = 0; b < nBars; b++) {
            const off = -((nBars - 1) * 1.15) * 0.5 + b * 1.15;
            const cxB = ax + ux * zs + nx * off, czB = az + uz * zs + nz * off;
            this._pushMarkStrip(cxB - ux * 1.4, czB - uz * 1.4, cxB + ux * 1.4, czB + uz * 1.4, 0.56, this.whiteMarkPos);
          }
        }
        cumDist += segLen;
      }
    }
    const mkMesh = (posArr, color, name) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, this._getMat(name + 'Mat', { color, roughness: 0.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      m.name = name;
      m.renderOrder = 8;
      m.userData.isRoadMarking = true;
      this.group.add(m);
      return m;
    };
    this.roadMarkMeshes = [
      mkMesh(this.whiteMarkPos, 0xf2f0e6, 'roadWhiteMarkingsMerged'),
      mkMesh(this.yellowMarkPos, 0xe8b92c, 'roadDoubleYellowMarkingsMerged'),
    ];
  }

  verifyRoadMarkings() {
    let checked = 0, buried = 0, minOff = Infinity, maxOff = -Infinity;
    for (let i = 0; i < this.roadMarkingVertices.length; i += 3) {
      const x = this.roadMarkingVertices[i], y = this.roadMarkingVertices[i + 1], z = this.roadMarkingVertices[i + 2];
      const ry = this.roadHeightAt(x, z);
      if (ry === null) continue;
      checked++;
      const off = y - ry;
      minOff = Math.min(minOff, off);
      maxOff = Math.max(maxOff, off);
      if (off < 0.02) buried++;
    }
    return {
      checkedVertices: checked,
      buriedCount: buried,
      minAboveRoadM: Number((minOff === Infinity ? 0 : minOff).toFixed(4)),
      maxAboveRoadM: Number((maxOff === -Infinity ? 0 : maxOff).toFixed(4)),
      targetAboveRoadM: 0.03,
      passed: checked > 0 && buried === 0 && minOff >= 0.028 && maxOff <= 0.032,
    };
  }

  _buildParkingLots() {
    const existingBids = new Set((this.bundle.buildings || []).map(b => b.id));
    const parkMat = this._getMat('parkingTexMat', { map: this.parkingTex, color: 0xffffff, roughness: 0.92 });
    for (const pl of (this.bundle.parkingLots || [])) {
      // 跳过已在 buildings 渲染过的同名停车场（根除双层盒体重叠导致的贴图闪烁 Z-fighting）
      if (existingBids.has('bld_' + pl.id) || existingBids.has(pl.id)) continue;
      const topY = Math.max(this.terrain.sampleOfficialY(pl.x, pl.z), this.terrain.sampleTerrainMeshY(pl.x, pl.z)) + 0.03;
      this._addBox(this.group, parkMat, pl.x, topY - 0.55, pl.z, pl.w, 1.1, pl.d, pl.rot || 0);
    }
  }

  _isNearRoad(x, z, bufferM) {
    for (const seg of this.roadSegments2D) {
      if (x < Math.min(seg.x0, seg.x1) - bufferM - seg.halfW || x > Math.max(seg.x0, seg.x1) + bufferM + seg.halfW) continue;
      if (z < Math.min(seg.z0, seg.z1) - bufferM - seg.halfW || z > Math.max(seg.z0, seg.z1) + bufferM + seg.halfW) continue;
      const dx = seg.x1 - seg.x0, dz = seg.z1 - seg.z0;
      const l2 = dx * dx + dz * dz || 1;
      const t = clamp(((x - seg.x0) * dx + (z - seg.z0) * dz) / l2, 0, 1);
      const px = seg.x0 + t * dx, pz = seg.z0 + t * dz;
      if (Math.hypot(x - px, z - pz) < seg.halfW + bufferM) return true;
    }
    return false;
  }

  _roadClearanceAt(x, z) {
    let best = Infinity;
    for (const seg of this.roadSegments2D) {
      const dx = seg.x1 - seg.x0, dz = seg.z1 - seg.z0;
      const l2 = dx * dx + dz * dz || 1;
      const t = clamp(((x - seg.x0) * dx + (z - seg.z0) * dz) / l2, 0, 1);
      const d = Math.hypot(x - (seg.x0 + t * dx), z - (seg.z0 + t * dz)) - seg.halfW;
      if (d < best) best = d;
    }
    return best;
  }

  _makeSportsTrackTexture() {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 640;
    const ctx = cv.getContext('2d');
    // 外环红色塑胶、内场绿茵
    ctx.fillStyle = '#a34e46'; ctx.fillRect(0, 0, 1024, 640);
    const cx = 512, cy = 320, straightHalf = 201, outerR = 289;
    const ringPath = (r, sh) => {
      ctx.beginPath();
      ctx.arc(cx - sh, cy, r, Math.PI * 0.5, Math.PI * 1.5);
      ctx.lineTo(cx + sh, cy - r);
      ctx.arc(cx + sh, cy, r, Math.PI * 1.5, Math.PI * 2.5);
      ctx.closePath();
    };
    ringPath(outerR, straightHalf);
    ctx.fillStyle = '#a34e46'; ctx.fill();
    // 内场草皮
    const innerR = outerR - 6 * 9; // 内场宽度与跑道分道线分别控制
    ringPath(innerR, straightHalf);
    ctx.fillStyle = '#3C8A52'; ctx.fill();
    // 草皮深浅条纹
    ctx.save();
    ringPath(innerR, straightHalf); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    for (let i = -12; i < 12; i += 2) ctx.fillRect(cx + i * 34, 0, 34, 640);
    ctx.restore();
    // 跑道分道白线
    ctx.strokeStyle = '#F8F5EC'; ctx.lineWidth = 1.45;
    for (let l = 0; l <= 6; l++) {
      ringPath(outerR - l * 9, straightHalf); ctx.stroke();
    }
    // 内场足球场白线
    const fw = 642, fh = 372, fx = cx - fw / 2, fy = cy - fh / 2;
    ctx.strokeStyle = '#F8F5EC'; ctx.lineWidth = 2.3;
    ctx.strokeRect(fx, fy, fw, fh);
    ctx.beginPath(); ctx.moveTo(cx, fy); ctx.lineTo(cx, fy + fh); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 52, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeRect(fx, cy - 88, 84, 176);
    ctx.strokeRect(fx + fw - 84, cy - 88, 84, 176);
    // 跑道终点线
    ctx.fillStyle = '#F8F5EC'; ctx.fillRect(cx + straightHalf - 2, cy + innerR, 4, outerR - innerR);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  _makeS04RinkTexture() {
    const cv = document.createElement('canvas');
    cv.width=512; cv.height=1024;
    const c=cv.getContext('2d');
    c.fillStyle='#b0bd8a'; c.fillRect(0,0,512,1024);
    const ring=(r,col)=>{
      c.beginPath();
      c.arc(256,260,r,Math.PI,2*Math.PI);
      c.arc(256,764,r,0,Math.PI);
      c.closePath(); c.fillStyle=col; c.fill();
    };
    ring(252,'#e3dbc5'); ring(238,'#b9624b'); ring(182,'#ede3c6'); ring(178,'#527fa3');
    for(const y of [346,678]){
      c.strokeStyle='#e3e0d3'; c.lineWidth=3; c.strokeRect(91,y-151,330,302);
      c.fillStyle='#f0e8d8';
      for(const x of [168,344]){
        c.beginPath(); c.arc(x,y,27,0,Math.PI*2); c.fill();
      }
    }
    const tex=new THREE.CanvasTexture(cv);
    tex.colorSpace=THREE.SRGBColorSpace;
    tex.anisotropy=4;
    return tex;
  }

  // 平场范围按封库模型，线位为示意。东区保留浅色硬地一侧。
  _courtFinish(east) {
    const cv=document.createElement('canvas');
    cv.width=512; cv.height=512;
    const c=cv.getContext('2d');
    c.fillStyle=east?'#c2bdab':'#b46b54'; c.fillRect(0,0,512,512);
    const rows=east?3:2;
    c.scale(east ? .83 : 1,2/rows);
    for(let i=0;i<rows;i++){
      c.save(); c.translate(256,i*256+128);
      c.fillStyle=east?'#809773':'#688f66'; c.fillRect(-204,-110,408,220);
      c.strokeStyle='#efe7d5'; c.lineWidth=3;
      c.strokeRect(-204,-110,408,220);
      c.beginPath(); c.moveTo(0,-110); c.lineTo(0,110); c.stroke();
      c.beginPath(); c.arc(0,0,26,0,Math.PI*2); c.stroke();
      for(const k of [-1,1]){
        c.fillStyle='#b67158'; c.fillRect(k*204,-35,-k*84,70);
        c.strokeRect(k*204,-35,-k*84,70);
        c.beginPath(); c.arc(k*120,0,25,0,Math.PI*2); c.stroke();
      }
      c.restore();
    }
    const tex=new THREE.CanvasTexture(cv);
    tex.colorSpace=THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({map:tex,roughness:.93});
  }

  _makeOpenCourtsTexture() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 1024;
    const ctx = cv.getContext('2d');
    // 贴合卫星图实景：浅灰硬地周边 + 3 片亮蓝标准篮球场 + 1 片鲜绿排球/综合球场
    ctx.fillStyle = '#D6D3CB'; ctx.fillRect(0, 0, 512, 1024);
    ctx.strokeStyle = '#9E9B92'; ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 1008);
    const courtColors = ['#588b60', '#497da3', '#497da3', '#497da3'];
    const borderColors = ['#78a177', '#769eb4', '#769eb4', '#769eb4'];
    for (let i = 0; i < 4; i++) {
      const y0 = 28 + i * 244, ch = 224;
      ctx.fillStyle = borderColors[i];
      ctx.fillRect(34, y0, 444, ch);
      ctx.fillStyle = courtColors[i];
      ctx.fillRect(54, y0 + 16, 404, ch - 32);
      ctx.strokeStyle = '#F7F8FA'; ctx.lineWidth = 4;
      ctx.strokeRect(54, y0 + 16, 404, ch - 32);
      ctx.beginPath(); ctx.moveTo(256, y0 + 16); ctx.lineTo(256, y0 + ch - 16); ctx.stroke();
      ctx.beginPath(); ctx.arc(256, y0 + ch * 0.5, 28, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeRect(54, y0 + ch * 0.5 - 38, 66, 76);
      ctx.strokeRect(392, y0 + ch * 0.5 - 38, 66, 76);
      ctx.beginPath(); ctx.arc(120, y0 + ch * 0.5, 24, -Math.PI * 0.5, Math.PI * 0.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(392, y0 + ch * 0.5, 24, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  // 全校露天球场统一合批绿色铁丝围网＋篮球架（零额外 drawCall 爆炸，四角入口留豁口）
  _addCourtFenceAndHoops(gParent, w, d, baseY, opts = {}) {
    const fH = opts.fenceH || 4.0;
    const fY = baseY + fH * 0.5;
    const fPostMat = this._getMat('courtFencePost', { color: 0x2f6b48, roughness: 0.6 });
    const fMeshMat = this._getMat('courtFenceNet', { color: 0x3b8457, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
    const gapSides = new Set(opts.gapSides || ['nz', 'pz']);
    const gapHalf = opts.gapHalf || 3.4;
    // 东西两边（±X）
    for (const sx of [-1, 1]) {
      const px = sx * (w * 0.5 - 0.3);
      const hasGap = gapSides.has(sx < 0 ? 'nx' : 'px');
      for (let lz = -d * 0.48; lz <= d * 0.48 + 0.1; lz += 10.0) {
        if (hasGap && Math.abs(lz) < gapHalf) continue;
        this._addBox(gParent, fPostMat, px, fY, lz, 0.14, fH, 0.14);
      }
      if (hasGap) {
        const segLen = Math.max(2, d * 0.5 - gapHalf - 0.4);
        const offZ = gapHalf + segLen * 0.5;
        for (const sg of [-1, 1]) {
          this._addBox(gParent, fPostMat, px, baseY + fH, sg * offZ, 0.12, 0.12, segLen);
          this._addBox(gParent, fPostMat, px, baseY + fH * 0.5, sg * offZ, 0.10, 0.10, segLen);
          this._addGeoInstance(this.geoPool.quadXY, fMeshMat, px, fY, sg * offZ, segLen, fH, 1, Math.PI * 0.5, gParent);
        }
      } else {
        this._addBox(gParent, fPostMat, px, baseY + fH, 0, 0.12, 0.12, d - 0.6);
        this._addBox(gParent, fPostMat, px, baseY + fH * 0.5, 0, 0.10, 0.10, d - 0.6);
        this._addGeoInstance(this.geoPool.quadXY, fMeshMat, px, fY, 0, d - 0.8, fH, 1, Math.PI * 0.5, gParent);
      }
    }
    // 南北两边（±Z）
    for (const sz of [-1, 1]) {
      const pz = sz * (d * 0.5 - 0.3);
      const hasGap = gapSides.has(sz < 0 ? 'nz' : 'pz');
      for (let lx = -w * 0.48; lx <= w * 0.48 + 0.1; lx += 8.0) {
        if (hasGap && Math.abs(lx) < gapHalf) continue;
        this._addBox(gParent, fPostMat, lx, fY, pz, 0.14, fH, 0.14);
      }
      if (hasGap) {
        const segLen = Math.max(2, w * 0.5 - gapHalf - 0.4);
        const offX = gapHalf + segLen * 0.5;
        for (const sg of [-1, 1]) {
          this._addBox(gParent, fPostMat, sg * offX, baseY + fH, pz, segLen, 0.12, 0.12);
          this._addBox(gParent, fPostMat, sg * offX, baseY + fH * 0.5, pz, segLen, 0.10, 0.10);
          this._addGeoInstance(this.geoPool.quadXY, fMeshMat, sg * offX, fY, pz, segLen, fH, 1, 0, gParent);
        }
      } else {
        this._addBox(gParent, fPostMat, 0, baseY + fH, pz, w - 0.6, 0.12, 0.12);
        this._addBox(gParent, fPostMat, 0, baseY + fH * 0.5, pz, w - 0.6, 0.10, 0.10);
        this._addGeoInstance(this.geoPool.quadXY, fMeshMat, 0, fY, pz, w - 0.8, fH, 1, 0, gParent);
      }
    }
    // 标准篮球架（按给定行中心 Z 或行总数自动排布）
    const hoopPoleMat = this._getMat('hoopPole', { color: 0x3b4d5e, roughness: 0.45, metalness: 0.5 });
    const boardMat = this._getMat('hoopBoard', { color: 0xf7f8fa, roughness: 0.35 });
    const rimMat = this._getMat('hoopRim', { color: 0xe85a2a, roughness: 0.4, metalness: 0.4 });
    const czList = opts.hoopZs || [];
    const spanX = opts.hoopXOff || (w * 0.5 - 4.4);
    const xLeft = opts.hoopXLeft !== undefined ? opts.hoopXLeft : -spanX;
    const xRight = opts.hoopXRight !== undefined ? opts.hoopXRight : spanX;
    for (const cz of czList) {
      for (const [bx, side] of [[xLeft, -1], [xRight, 1]]) {
        this._addBox(gParent, hoopPoleMat, bx, baseY + 1.65, cz, 0.22, 3.3, 0.22);
        this._addBox(gParent, hoopPoleMat, bx - side * 0.75, baseY + 3.15, cz, 1.5, 0.16, 0.16);
        this._addBox(gParent, boardMat, bx - side * 1.45, baseY + 3.35, cz, 0.10, 1.05, 1.8);
        this._addBox(gParent, rimMat, bx - side * 1.78, baseY + 3.05, cz, 0.52, 0.08, 0.52);
      }
    }
  }

  _buildBuildings() {
    const baseYFor = (b) => b.baseRelY;
    const fhDefault = 3.6;
    this._doorCapsByBid = new Map();
    for (const cap of (this.kp.doorVestibuleCapsV2 || [])) {
      if (!this._doorCapsByBid.has(cap.bid)) this._doorCapsByBid.set(cap.bid, []);
      this._doorCapsByBid.get(cap.bid).push(cap);
    }

    const plinthMat = this._getMat('plinthGranite', { color: 0x9c9486, roughness: 0.9 });
    const corrRoofMat = this._getMat('corrRoof', { color: 0xded8cb, roughness: 0.75 });
    const busBlueMat = this._getMat('busBlueRoof', { color: 0x2b6cb0, roughness: 0.55, metalness: 0.12 });
    const glassMat = this._getMat('shelterGlass', { color: 0x9fd3e6, transparent: true, opacity: 0.42, roughness: 0.12, metalness: 0.2, depthWrite: false });

    for (const b of this.bundle.buildings) {
      const st = this.styles[b.id] || {};
      const isOutsideBg = (b.zone === 'outside' && b.cat !== 'station' && b.cat !== 'bus_stop' && b.id !== 'bld_clinic_585');
      let wc = st.wc || b.wc || '#D8D2C4';
      let rc = st.rc || '#9E3B2C';
      if (isOutsideBg) {
        // 对照高德 Z18 卫星图按真实街区风貌分区配色，既告别单调纯灰白模，又与校内明黄教学/宿舍群自然区分
        if (b.id.startsWith('bld_flb_')) {
          wc = '#dfd5c5'; rc = '#9d4f3f'; // 佛伦堡红顶洋房住区
        } else if (b.id.startsWith('bld_mtf_') || b.id.startsWith('bld_jzsa_')) {
          wc = '#d3d0c9'; rc = '#6e757e'; // 满庭芳 / 嘉州水岸现代高层
        } else if (b.id.startsWith('bld_np_p_')) {
          wc = '#dcd4c4'; rc = '#7b8088'; // 肖坝路南侧 21 栋坡脚商住楼
        } else if (b.id.startsWith('bld_fam_east_')) {
          wc = '#dcd5c3'; rc = '#8a5d4b'; // 东侧原585所家属区条楼
        } else if (b.id.startsWith('bld_lesw_') || b.id.startsWith('bld_wgy_')) {
          wc = '#e2dac6'; rc = '#7e6656'; // 乐山外国语中小学
        } else {
          wc = b.cat === 'commercial' ? '#d8d2c6' : '#cfcdc6';
          rc = '#7c828a';
        }
      } else if (b.id === 'bld_lib') {
        rc = '#394048'; // 对照 720yun 图书馆航拍实景：深炭灰屋顶
      } else if (b.id === 'bld_canteen2') {
        rc = '#c73a32'; // 对照 720yun 问学路航拍实景：二四食堂明红坡屋顶
      } else if (b.id === 'bld_clinic_585') {
        wc = '#f1efe9';
        rc = '#6d7884';
      }
      if (b.id==='bld_museum') wc='#e9c581';
      if (b.cat==='teaching') wc=b.id==='bld_t1'?'#f4dca5':'#efd494';
      if (b.cat==='dormitory' && !isOutsideBg) wc=b.id.startsWith('bld_fl')?'#e9c99b':'#f3dba4';
      if (!isOutsideBg && b.cat==='teaching') { wc='#f1dfbf'; rc='#aa624b'; }
      if (!isOutsideBg && b.cat==='dormitory') { wc='#f2dfbc'; rc='#b6654b'; }
      const fh = st.fh || (b.floors ? (b.h / b.floors) : fhDefault);
      const baseY = baseYFor(b);

      if (EXEMPT_CATS.has(b.cat)) {
        // 露天/场地豁免类（不挂门斗，另由 doorVestibuleCompleteForNonExempt 只统计非豁免房屋）
        if (b.cat === 'sports_ground' || b.cat === 'open_paved' || b.cat === 'parking') {
          if (b.id === 'bld_rink_s04') {
            this.s04Group = new THREE.Group();
            this.s04Group.name = 'bld_rink_s04_blueRink';
            this.s04Group.position.set(b.x, 0, b.z);
            this.s04Group.rotation.y = b.rot || 0;
            const s04Tex = this._makeS04RinkTexture();
            const s04Mat = new THREE.MeshStandardMaterial({ map: s04Tex, roughness: 0.72, metalness: 0.03 });
            const s04Mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, 1.3, b.d), s04Mat);
            s04Mesh.position.set(0, b.baseRelY + 0.045 - 0.65, 0);
            s04Mesh.receiveShadow = true;
            this.s04Group.add(s04Mesh);
            // v43: 轮滑场外圈深灰沥青缓冲区、四周绿色围网与西侧阶梯观众看台（均挂入 s04Group，切 2014 零残留！）
            const rinkApronMat = this._getMat('rinkApronAsphalt', { color: 0x565b61, roughness: 0.92 });
            const rinkApron = new THREE.Mesh(new THREE.BoxGeometry(b.w + 6.4, 1.18, b.d + 6.4), rinkApronMat);
            rinkApron.position.set(0, b.baseRelY + 0.015 - 0.65, 0);
            rinkApron.receiveShadow = true;
            this.s04Group.add(rinkApron);
            const rfPostMat = this._getMat('courtFencePost', { color: 0x2f6b48, roughness: 0.6 });
            const rfNetMat = this._getMat('courtFenceNet', { color: 0x3b8457, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false });
            const rHW = b.w * 0.5 + 2.7, rHD = b.d * 0.5 + 2.7, rBaseY = b.baseRelY + 0.05;
            const addRinkFenceSide = (x0, z0, x1, z1) => {
              const len = Math.hypot(x1 - x0, z1 - z0);
              const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
              const yaw = Math.atan2(x1 - x0, z1 - z0);
              const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, len), rfPostMat);
              topRail.position.set(mx, rBaseY + 2.55, mz); topRail.rotation.y = yaw;
              this.s04Group.add(topRail);
              const net = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.45), rfNetMat);
              net.position.set(mx, rBaseY + 1.32, mz); net.rotation.y = yaw + Math.PI * 0.5;
              this.s04Group.add(net);
              const cnt = Math.max(2, Math.round(len / 8));
              for (let k = 0; k <= cnt; k++) {
                const t = k / cnt;
                const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.6, 0.11), rfPostMat);
                post.position.set(x0 + (x1 - x0) * t, rBaseY + 1.3, z0 + (z1 - z0) * t);
                this.s04Group.add(post);
              }
            };
            addRinkFenceSide(-rHW, -rHD, rHW, -rHD);
            addRinkFenceSide(-rHW, rHD, rHW, rHD);
            addRinkFenceSide(rHW, -rHD, rHW, rHD);
            // 西侧留 8m 入口开口，两侧围网 + 3 级观众看台（对照 P0094 / P0098）
            addRinkFenceSide(-rHW, -rHD, -rHW, -18);
            addRinkFenceSide(-rHW, 18, -rHW, rHD);
            const standStepMat = this._getMat('rinkStandStone', { color: 0xd6d1c6, roughness: 0.85 });
            const standSeatMat = this._getMat('rinkStandBlue', { color: 0x2b6fa8, roughness: 0.62 });
            for (let tier = 0; tier < 3; tier++) {
              const step = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45 + tier * 0.42, 26.0), standStepMat);
              step.position.set(-rHW - 1.1 - tier * 1.05, rBaseY + (0.45 + tier * 0.42) * 0.5, 0);
              this.s04Group.add(step);
              const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 24.8), standSeatMat);
              seat.position.set(-rHW - 1.1 - tier * 1.05, rBaseY + 0.45 + tier * 0.42 + 0.08, 0);
              this.s04Group.add(seat);
            }
            this.group.add(this.s04Group);

            this.s04Era2014Group = new THREE.Group();
            this.s04Era2014Group.name = 'bld_rink_s04_era2014Lawn';
            this.s04Era2014Group.position.set(b.x, 0, b.z);
            this.s04Era2014Group.rotation.y = b.rot || 0;
            const lawnMat = this._getMat('s04Lawn2014', { color: 0x6d9b58, roughness: 0.96 });
            const lawnMesh = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.995, 1.3, b.d * 0.995), lawnMat);
            lawnMesh.position.set(0, b.baseRelY + 0.05 - 0.65, 0);
            this.s04Era2014Group.add(lawnMesh);
            this.s04Era2014Group.visible = false;
            this.group.add(this.s04Era2014Group);
          } else if (b.id === (this.blueprints.sports ? this.blueprints.sports.trackBid : 'bld_track_main')) {
            // 主运动场基底垫层 + 矢量 6 跑道/绿茵足球场贴面（微抬 +0.09m 彻底消灭南缘草坡锯齿吃跑道）+ 运动场实体围墙/围网（留东西北3门洞及南看台开口！）
            const subMat = this._getMat('trackSubPad', { color: 0xa86e58, roughness: 0.94 });
            this._addBox(this.group, subMat, b.x, b.baseRelY + 0.04 - 0.65, b.z, b.w, 1.3, b.d, b.rot || 0);
            const trackTex = this._makeSportsTrackTexture();
            const topPlane = new THREE.Mesh(this.geoPool.quadXZ, new THREE.MeshStandardMaterial({ map: trackTex, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 }));
            topPlane.scale.set(b.w, 1, b.d);
            topPlane.position.set(b.x, b.baseRelY + 0.095, b.z);
            topPlane.rotation.y = b.rot || 0;
            topPlane.receiveShadow = true;
            topPlane.name = 'mainTrackVectorSurface';
            this.group.add(topPlane);
            this.mainTrackSurfaceMesh = topPlane;
            // 主运动场四周实体矮墙基座 + 3.2m 深绿运动场围网（西入口、北入口、东入口与南看台前留大门洞）
            const gTrackFence = new THREE.Group();
            gTrackFence.name = 'mainTrackPerimeterFence';
            gTrackFence.position.set(b.x, 0, b.z);
            gTrackFence.rotation.y = b.rot || 0;
            this.group.add(gTrackFence);
            const hwT = b.w * 0.5 + 0.5, hdT = b.d * 0.5 + 0.5, fTopY = b.baseRelY + 0.09;
            const curbWallMat = this._getMat('openCourtBase', { color: 0xbcb8ae, roughness: 0.92 });
            const postMat = this._getMat('courtFencePost', { color: 0x2f6b48, roughness: 0.6 });
            const meshMat = this._getMat('courtFenceNet', { color: 0x3b8457, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
            const addTrackSpan = (x0, z0, x1, z1) => {
              const len = Math.hypot(x1 - x0, z1 - z0);
              if (len < 1.0) return;
              const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
              const yaw = Math.atan2(x1 - x0, z1 - z0);
              // 0.75m 浅灰混凝土矮墙基座 + 上方 2.45m 绿色通透铁丝围网（复用合批池 0 额外 drawCall！）+ 间距 6m 立柱
              this._addBox(gTrackFence, curbWallMat, mx, fTopY + 0.25, mz, 0.28, 1.0, len, yaw);
              this._addBox(gTrackFence, postMat, mx, fTopY + 3.20, mz, 0.09, 0.09, len, yaw);
              this._addBox(gTrackFence, postMat, mx, fTopY + 1.95, mz, 0.07, 0.07, len, yaw);
              this._addGeoInstance(this.geoPool.quadXY, meshMat, mx, fTopY + 1.98, mz, len, 2.45, 1, yaw + Math.PI * 0.5, gTrackFence);
              const nP = Math.max(2, Math.round(len / 6.0));
              for (let pi = 0; pi <= nP; pi++) {
                const t = pi / nP;
                this._addBox(gTrackFence, postMat, x0 + (x1 - x0) * t, fTopY + 1.65, z0 + (z1 - z0) * t, 0.12, 3.25, 0.12, yaw);
              }
            };
            // 北边围墙围网（正中留 8m 北大门）
            addTrackSpan(-hwT, -hdT, -4.0, -hdT);
            addTrackSpan(4.0, -hdT, hwT, -hdT);
            // 西边围墙围网（正中留 8m 西大门接晨曦东路）
            addTrackSpan(-hwT, -hdT, -hwT, -4.5);
            addTrackSpan(-hwT, 4.5, -hwT, hdT);
            // 东边围墙围网（正中留 6m 东入口）
            addTrackSpan(hwT, -hdT, hwT, -3.5);
            addTrackSpan(hwT, 3.5, hwT, hdT);
            // 南边两侧围墙围网（中间 106m 留给彩绘主看台！）
            addTrackSpan(-hwT, hdT, -54.0, hdT);
            addTrackSpan(54.0, hdT, hwT, hdT);
          } else if (b.id === 'bld_gym_roofcourts') {
            // 按 2020 官方校园地图与卫星图实景：还原为贴地露天运动场（3 蓝 1 绿球场＋6 篮球架＋四周 4.0m 绿色铁丝围网，统一合批）
            const gOpen = new THREE.Group();
            gOpen.position.set(b.x, 0, b.z);
            gOpen.rotation.y = b.rot || 0;
            this.group.add(gOpen);
            this.buildingGroups.set(b.id, gOpen);
            const subMat = this._getMat('openCourtBase', { color: 0xbcb8ae, roughness: 0.92 });
            this._addBox(gOpen, subMat, 0, b.baseRelY + 0.02 - 0.65, 0, b.w, 1.3, b.d);
            const cTex = this._makeOpenCourtsTexture();
            const cPlane = new THREE.Mesh(
              this.geoPool.quadXZ,
              new THREE.MeshStandardMaterial({ map: cTex, roughness: 0.84, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
            );
            cPlane.scale.set(b.w - 0.8, 1, b.d - 0.8);
            cPlane.position.set(0, b.baseRelY + 0.06, 0);
            cPlane.receiveShadow = true;
            cPlane.name = 'openSportsCourtsSurface';
            gOpen.add(cPlane);
            const hoopZs = [1, 2, 3].map(ci => -b.d * 0.5 + (28 + ci * 244 + 112) / 1024 * b.d);
            this._addCourtFenceAndHoops(gOpen, b.w, b.d, b.baseRelY, { fenceH: 4.0, gapSides: ['nz', 'pz'], gapHalf: 3.5, hoopZs });
          } else if (b.id === 'bld_lesw_track') {
            // 乐山外国语学校 400m 标准田径场：复用矢量红跑道绿茵贴图，彻底消灭 47m 巨型豆腐块！
            const subMat = this._getMat('trackSubPad', { color: 0xa86e58, roughness: 0.94 });
            this._addBox(this.group, subMat, b.x, b.baseRelY + 0.02 - 0.65, b.z, b.w, 1.3, b.d, b.rot || 0);
            const trackTex = this._makeSportsTrackTexture();
            const topPlane = new THREE.Mesh(this.geoPool.quadXZ, new THREE.MeshStandardMaterial({ map: trackTex, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
            // 外国语操场南北长(d=188 > w=108)，旋转 90° 让直道沿南北
            topPlane.scale.set(b.d, 1, b.w);
            topPlane.position.set(b.x, b.baseRelY + 0.06, b.z);
            topPlane.rotation.y = (b.rot || 0) + Math.PI * 0.5;
            topPlane.receiveShadow = true;
            this.group.add(topPlane);
          } else if (b.id === 'bld_wgy_pitch') {
            // 外国语小学露天绿茵小足球场（复用 openCourtBase / curbMat 省 drawCalls）
            const subMat = this._getMat('openCourtBase', { color: 0xbcb8ae, roughness: 0.92 });
            this._addBox(this.group, subMat, b.x, b.baseRelY + 0.02 - 0.65, b.z, b.w, 1.3, b.d, b.rot || 0);
            const greenMat = this._getMat('courtFencePost', { color: 0x2f6b48, roughness: 0.6 });
            this._addBox(this.group, greenMat, b.x, b.baseRelY + 0.04, b.z, b.w - 1.2, 0.04, b.d - 1.2, b.rot || 0);
          } else if (b.id === 'bld_np_south_plaza') {
            // 肖坝路南侧南门外广场：改用温润花岗岩铺装石板大坪，中心多层圆形景观花坛与造型树交由 landmarks.js 精建（彻底告别绿色硬方盒！）
            const plazaMat = this._getMat('plazaPavedMat', { map: this.sharedTex.plaza, color: 0xf0eae0, roughness: 0.88 });
            const rimMat = this._getMat('curbStone', { color: 0xd3cdbf, roughness: 0.85 });
            const py = b.baseRelY + 0.04;
            this._addBox(this.group, plazaMat, b.x, py - 0.65, b.z, b.w, 1.3, b.d, b.rot || 0);
            this._addBox(this.group, rimMat, b.x, py + 0.05, b.z - b.d * 0.5 + 0.2, b.w, 0.14, 0.4, b.rot || 0);
            this._addBox(this.group, rimMat, b.x, py + 0.05, b.z + b.d * 0.5 - 0.2, b.w, 0.14, 0.4, b.rot || 0);
          } else {
            const court = b.id === 'bld_court_east_grid' || b.id === 'bld_court_chenxi_red' || b.id === 'bld_court_southwest';
            const padMat = court ? this._courtFinish(b.id === 'bld_court_east_grid') : b.cat === 'parking'
              ? this._getMat('parkingTexMat', { map: this.parkingTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 })
              : this._getMat('plazaPavedMat', { map: this.sharedTex.plaza, color: 0xf4efe4, roughness: 0.88 });
            // 肖坝车站站前停车场北缘收口至 Z>=404.2；停车场表面微抬至 +0.10m 彻底消除草坡三角折痕斜穿！
            const pxB = b.x;
            const pzB = b.id === 'bld_park_station_front' ? 421.5 : b.z;
            const pdB = b.id === 'bld_park_station_front' ? 33.0 : b.d;
            const liftPad = (b.cat === 'parking') ? 0.11 : 0.04;
            this._addBox(this.group, padMat, pxB, b.baseRelY + liftPad - 0.65, pzB, b.w, 1.3, pdB, b.rot || 0);
            if (court) {
              const gC = new THREE.Group();
              gC.position.set(b.x, 0, b.z);
              gC.rotation.y = b.rot || 0;
              this.group.add(gC);
              const isEast = b.id === 'bld_court_east_grid';
              const rows = isEast ? 3 : 2;
              const hoopZs = Array.from({ length: rows }, (_, i) => -b.d * 0.5 + (i + 0.5) * (b.d / rows));
              this._addCourtFenceAndHoops(gC, b.w, b.d, b.baseRelY + 0.04, {
                fenceH: 4.0,
                gapSides: isEast ? ['nx', 'pz'] : ['px', 'pz'],
                gapHalf: 3.4,
                hoopZs,
                hoopXLeft: isEast ? (-b.w * 0.5 + 3.0) : (-b.w * 0.5 + 3.6),
                hoopXRight: isEast ? (b.w * 0.5 * 0.66 - 4.6) : (b.w * 0.5 - 3.6),
              });
            }
            // 对照 Z18 卫星图：在晨曦园红绿球场东侧与晨曦西路之间补齐中片连片标准露天篮球场（带 4m 绿铁丝围栏＋6 篮球架）
            if (b.id === 'bld_court_chenxi_red') {
              const mx = 668.5, mz = 86.0, mw = 40.0, md = 76.0;
              const gMidY = Math.max(
                14.48,
                this.terrain.sampleTerrainMeshY(mx, mz),
                this.terrain.sampleTerrainMeshY(mx - 15, mz - 28),
                this.terrain.sampleTerrainMeshY(mx + 15, mz + 28)
              );
              const mCourtMat = this._courtFinish(true);
              this._addBox(this.group, mCourtMat, mx, gMidY + 0.06 - 0.75, mz, mw, 1.5, md, 0);
              const gMid = new THREE.Group();
              gMid.position.set(mx, 0, mz);
              this.group.add(gMid);
              const midZs = [-md / 3, 0, md / 3];
              this._addCourtFenceAndHoops(gMid, mw, md, gMidY + 0.06, {
                fenceH: 4.0,
                gapSides: ['px', 'nz', 'pz'],
                gapHalf: 3.6,
                hoopZs: midZs,
                hoopXLeft: -mw * 0.5 + 2.6,
                hoopXRight: mw * 0.5 * 0.66 - 3.4,
              });
            }
          }
        } else if (b.cat === 'bus_stop') {
          // 蓝顶公交站亭（车站处 2 座站亭精确落到肖坝路南北两侧人行道外缘，绝不骑在马路柏油上！）
          let bsx = b.x, bsz = b.z, bsRot = b.rot || 0;
          if (b.id === 'bld_bus_station_n') { bsx = 918.0; bsz = 405.8; bsRot = 0.0; }
          else if (b.id === 'bld_bus_station_s') { bsx = 935.0; bsz = 378.8; bsRot = Math.PI; }
          const bsY = this.terrain.sampleTerrainMeshY(bsx, bsz);
          const g = new THREE.Group();
          g.position.set(bsx, bsY, bsz);
          g.rotation.y = bsRot;
          this.group.add(g);
          this.buildingGroups.set(b.id, g);
          // 站台铺装底座
          this._addBox(g, plinthMat, 0, -0.35, 0, b.w + 0.8, 0.9, b.d + 1.0);
          // 4 根金属立柱下埋地面 0.55m
          for (const px of [-b.w * 0.42, b.w * 0.42]) {
            for (const pz of [-b.d * 0.32, b.d * 0.32]) {
              this._addBox(g, plinthMat, px, 1.05, pz, 0.16, 3.6, 0.16);
            }
          }
          this._addBox(g, busBlueMat, 0, 2.85, 0.15, b.w + 1.2, 0.22, b.d + 1.5);
          this._addBox(g, busBlueMat, 0, 2.72, b.d * 0.5 + 0.65, b.w + 1.2, 0.12, 0.18);
          // 背侧玻璃挡板与长条坐凳
          this._addBox(g, glassMat, 0, 1.3, -b.d * 0.32, b.w * 0.86, 2.0, 0.06);
          this._addBox(g, this._getMat('woodBench', { map: this.sharedTex.wood, roughness: 0.8 }), 0, 0.45, -0.15, b.w * 0.78, 0.1, 0.42);
        } else if (b.cat === 'corridor') {
          const coC = Math.cos(b.rot || 0), siC = Math.sin(b.rot || 0);
          let maxOffY = -Infinity;
          for (const [cu, cv] of [[-b.w * 0.5, -b.d * 0.5], [b.w * 0.5, -b.d * 0.5], [b.w * 0.5, b.d * 0.5], [-b.w * 0.5, b.d * 0.5]]) {
            maxOffY = Math.max(maxOffY, this.terrain.sampleOfficialY(b.x + cu * coC + cv * siC, b.z - cu * siC + cv * coC));
          }
          const corrBase = Math.max(baseY, maxOffY);
          b.baseRelY = corrBase;
          b._renderTopY = corrBase;
          const g = new THREE.Group();
          g.position.set(b.x, corrBase, b.z);
          g.rotation.y = b.rot || 0;
          this.group.add(g);
          this.buildingGroups.set(b.id, g);
          this._lodBid = isLodBuilding(b.id) ? b.id : null;
          this._addBox(g, corrRoofMat, 0, b.h, 0, b.w + 0.8, 0.32, b.d + 0.8);
          this._addBox(g, plinthMat, 0, -0.32, 0, b.w + 0.3, 0.72, b.d + 0.3);
          const alongZ = b.d >= b.w;
          const span = alongZ ? b.d : b.w;
          const spanOther = alongZ ? b.w : b.d;
          const nCol = Math.max(2, Math.round(span / 3.4));
          for (let i = 0; i <= nCol; i++) {
            const u = -span * 0.5 + 0.45 + (span - 0.9) * (i / nCol);
            for (const s of [-1, 1]) {
              const v = s * (spanOther * 0.5 - 0.3);
              const lx = alongZ ? v : u, lz = alongZ ? u : v;
              this._addBox(g, plinthMat, lx, b.h * 0.5 - 0.3, lz, 0.42, b.h + 0.6, 0.42);
            }
          }
          this._addBox(g, this._getMat('woodBench', { map: this.sharedTex.wood, roughness: 0.8 }), 0, 0.45, 0, alongZ ? 0.45 : b.w * 0.9, 0.12, alongZ ? b.d * 0.9 : 0.45);
          this._lodBid = null;
        }
        continue;
      }

      // ===== 非豁免实体建筑 =====
      const group = new THREE.Group();
      group.position.set(b.x, 0, b.z);
      group.rotation.y = b.rot || 0;
      group.userData = { id: b.id, cat: b.cat, baseRelY: baseY, h: b.h };
      this.group.add(group);
      this.buildingGroups.set(b.id, group);

      const padTop = baseY;
      b._renderTopY = padTop;
      const wallHex = b.id === 'bld_lib' ? ((this.blueprints.library && this.blueprints.library.facadeColor) || '#CFA184') : wc;
      const wallMat = this._getFacadeMaterial(wallHex, b.cat);

      // 深埋基础裙边（全校含校外建筑均动态采高封底 0 悬空；高差 >=2.2m 的校内山地台地建筑升级深灰青石高石坝）
      let minAroundG = baseY;
      if (b.cat !== 'gate' && b.cat !== 'monument' && b.cat !== 'corridor' && b.cat !== 'open_paved' && b.cat !== 'parking' && b.cat !== 'sports_ground') {
        const co = Math.cos(b.rot || 0), si = Math.sin(b.rot || 0);
        const ex = b.w * 0.5 + 2.4, ez = b.d * 0.5 + 2.4;
        for (const [lx, lz] of [[-ex, -ez], [ex, -ez], [ex, ez], [-ex, ez], [0, -ez], [0, ez], [-ex, 0], [ex, 0]]) {
          const wx = b.x + lx * co + lz * si, wz = b.z - lx * si + lz * co;
          minAroundG = Math.min(minAroundG, this.terrain.sampleTerrainMeshY(wx, wz));
        }
      }
      const realDrop = baseY - minAroundG;
      const isHighStoneDam = !isOutsideBg && realDrop >= 2.2 && b.cat !== 'gate' && b.cat !== 'monument' && b.cat !== 'corridor';
      const drop = Math.max(1.2, (b.foundationDropM || 0.8) + 0.6, realDrop + (isHighStoneDam ? 1.4 : 1.0));
      b._skirtDrop = drop;
      if (b.cat !== 'gate') {
        if (isHighStoneDam) {
          const damMat = this._getMat('highStoneDam', { map: this.sharedTex.rubble, color: 0x6f6e68, roughness: 0.96 });
          const damCapMat = this._getMat('stoneDamCap', { color: 0xbcb6aa, roughness: 0.86 });
          this._addBox(group, damMat, 0, baseY - drop * 0.5, 0, b.w + 0.68, drop + 0.12, b.d + 0.68);
          this._addBox(group, damCapMat, 0, baseY - 0.14, 0, b.w + 0.92, 0.34, b.d + 0.92);
        } else {
          const skirtMat = this._getMat('plinthSkirt', { color: 0x9a9182, roughness: 0.92 });
          this._addBox(group, skirtMat, 0, baseY - drop * 0.5, 0, b.w + 0.24, drop + 0.1, b.d + 0.24);
        }
      }

      this._lodBid = isLodBuilding(b.id) ? b.id : null;
      const skipBody = b.cat === 'gate' || b.cat === 'monument';
      if (!skipBody) {
        this._addBox(group, wallMat, 0, baseY + b.h * 0.5, 0, b.w, b.h, b.d);
        // 建筑底部微弱接触阴影底圈（Contact AO，消除楼体飘浮感）
        const aoMat = this._getMat('buildingContactAO', { color: 0x3b4036, transparent: true, opacity: 0.22, depthWrite: false });
        this._addBox(group, aoMat, 0, baseY + 0.03, 0, b.w + 0.9, 0.06, b.d + 0.9);
        // 按实拍补足校内建筑立面层次腰线与顶檐线条（校外背景楼不加高饱和红黄装饰带）
        if (!isOutsideBg && st.trim === 'dorm' && b.h >= 6) {
          const dormCrimson = this._getMat('dormCrimsonTrim', { color: 0xa35442, roughness: 0.78 });
          const dormBlueBand = this._getMat('dormBlueBand', { color: 0x4c82a8, roughness: 0.72 });
          this._addBox(group, dormCrimson, 0, baseY + b.h - 0.35, 0, b.w + 0.34, 0.68, b.d + 0.34);
          this._addBox(group, dormBlueBand, 0, baseY + Math.min(3.1, b.h * 0.25), 0, b.w + 0.14, 0.42, b.d + 0.14);
        } else if (!isOutsideBg && st.trim === 'teach' && b.h >= 8) {
          const teachMold = this._getMat('teachCorniceMold', { color: 0xfaf4e4, roughness: 0.82 });
          const teachEave = this._getMat('teachRedBrownEave', { color: 0x864638, roughness: 0.78 });
          this._addBox(group, teachEave, 0, baseY + b.h + 0.18, 0, b.w + 0.62, 0.46, b.d + 0.62);
          this._addBox(group, teachMold, 0, baseY + b.h - 0.38, 0, b.w + 0.22, 0.26, b.d + 0.22);
          this._addBox(group, teachMold, 0, baseY + 4.0, 0, b.w + 0.18, 0.22, b.d + 0.18);
        } else if (isOutsideBg && b.h >= 8) {
          // 校外周边建筑精修：补齐女儿墙顶檐收边、商住楼底商挑檐雨棚与高层屋顶机房剪影（去底面省面，零新增 DrawCall）
          const noBotGeo = this._getFaceCulledBoxGeo('outsideNoBottom', ['py', 'px', 'nx', 'pz', 'nz']);
          const outTrim = this._getMat('outsideCorniceTrim', { color: 0xb9b4a8, roughness: 0.85 });
          this._addGeoInstance(noBotGeo, outTrim, 0, baseY + b.h - 0.26, 0, b.w + 0.36, 0.44, b.d + 0.36, 0, group);
          if (b.id.startsWith('bld_np_p_') || b.cat === 'commercial' || b.id.startsWith('bld_fam_east_')) {
            const shopBaseMat = this._getMat('outsideShopBase', { color: 0x454e58, roughness: 0.62, metalness: 0.18 });
            const shopAwningMat = this._getMat('outsideShopAwning', { color: b.id.startsWith('bld_fam_east_') ? 0x3b677d : 0x9b4839, roughness: 0.72 });
            this._addGeoInstance(noBotGeo, shopBaseMat, 0, baseY + 1.65, 0, b.w + 0.12, 3.25, b.d + 0.12, 0, group);
            this._addGeoInstance(noBotGeo, shopAwningMat, 0, baseY + 3.42, 0, b.w + 1.15, 0.28, b.d + 1.15, 0, group);
          } else if (b.h >= 17) {
            const roofMachMat = this._getMat('outsideRoofMachine', { color: 0x989ca2, roughness: 0.84 });
            this._addGeoInstance(noBotGeo, roofMachMat, 0, baseY + b.h + 1.25, 0, Math.min(5.4, b.w * 0.36), 2.3, Math.min(5.4, b.d * 0.36), 0, group);
            // 对照实拍 P0273（南门外肖坝路）：满庭芳本部 4 栋高层还原极具辨识度的砖红＋深灰双拼现代外立面与底商挑檐！
            if (b.id.startsWith('bld_mtf_main_')) {
              const mtfBrick = this._getMat('mtfRedBrickBand', { color: 0x9c483d, roughness: 0.84 });
              const mtfShopBase = this._getMat('outsideShopBase', { color: 0x454e58, roughness: 0.62, metalness: 0.18 });
              const mtfShopAwning = this._getMat('outsideShopAwning', { color: 0x9b4839, roughness: 0.72 });
              // 砖红立面带紧贴外墙 +0.025m，严格退让窗户层 (+0.07m) 彻底杜绝红灰重叠闪烁！
              this._addGeoInstance(noBotGeo, mtfBrick, 0, baseY + b.h * 0.56, 0, b.w + 0.05, b.h * 0.62, b.d * 0.44, 0, group);
              this._addGeoInstance(noBotGeo, mtfShopBase, 0, baseY + 1.85, 0, b.w + 0.18, 3.65, b.d + 0.18, 0, group);
              this._addGeoInstance(noBotGeo, mtfShopAwning, 0, baseY + 3.82, 0, b.w + 1.25, 0.30, b.d + 1.25, 0, group);
            }
          }
        }

        // 屋面女儿墙压顶（平顶类）
        const rt = b.rt || st.rt || 'flat';
        const isGable = rt === 'gable' || rt === 'sawtooth_gable' || rt === 'gable_metal';
        if (b.id !== 'bld_museum' && b.id !== 'bld_station_main') {
          const rMat = this._getMat('roof_' + rc, { color: rc, roughness: 0.82 });
          rMat.userData.membrane=true;
          if (isGable) {
            const prismRot = (b.w > b.d) ? Math.PI * 0.5 : 0;
            const sx = prismRot === 0 ? b.w + 0.7 : b.d + 0.7;
            const sz = prismRot === 0 ? b.d + 0.7 : b.w + 0.7;
            const rh = Math.min(3.4, Math.max(1.2, (prismRot === 0 ? b.d : b.w) * 0.17));
            if(!isOutsideBg){
              const ridge=this._getMat('ridgeTile',{color:0x9a5741,roughness:.86});
              this._addBox(group,ridge,0,baseY+b.h+rh-.05,0,.43,.32,sz+.2,prismRot);
              for(const side of [-1,1]){
                const a=side*(sx*.5-.08);
                this._addBox(group,ridge,a*Math.cos(prismRot),baseY+b.h,-a*Math.sin(prismRot),.22,.26,sz+.08,prismRot);
              }
            }
            const tiled=!isOutsideBg && rt==='gable';
            this._addGeoInstance(tiled?this.geoPool.tileRoof:this.geoPool.roofPrism,tiled?this.tileMat:rMat, 0, baseY + b.h - 0.05, 0, sx, rh, sz, prismRot, group);
            if (rt !== 'membrane') {
              // 记录雪帽（挂 winterSnow 父组统一控制）
              this.snowItems.push({ type: 'prism', wx: b.x, wy: baseY + b.h + 0.09, wz: b.z, rotY: (b.rot || 0) + prismRot, sx: sx * 0.996, sy: rh * 0.992, sz: sz * 0.996 });
            }
          } else {
            const slabH = b.cat === 'open_paved' ? 0.4 : 0.35;
            this._addBox(group, rMat, 0, baseY + b.h + slabH * 0.5 - 0.05, 0, b.w + 0.36, slabH, b.d + 0.36);
            if(!isOutsideBg && ['teaching','dormitory'].includes(b.cat)){
              const cap=this._getMat('roofEdge',{color:0xd7c7ad,roughness:.84});
              const line=this._getMat('roofJoint',{color:0x995543,roughness:.9});
              const y=baseY+b.h+.51;
              // 浅色压顶、收边和分缝按屋面的长短轴排列。
              const coping=this._getMat('roofCoping',{color:0xf0e2cd,roughness:.86});
              const shadow=this._getMat('roofReveal',{color:0x825145,roughness:.87});
              for(const sign of [-1,1]){
                this._addBox(group,coping,sign*(b.w/2-.11),y+.28,0,.44,.13,b.d+.18);
                this._addBox(group,coping,0,y+.28,sign*(b.d/2-.11),b.w-.28,.13,.44);
                this._addBox(group,shadow,sign*(b.w/2-.42),y-.17,0,.34,.10,b.d-.48);
                this._addBox(group,shadow,0,y-.17,sign*(b.d/2-.42),b.w-.84,.10,.34);
              }
              for(const side of [-1,1]){
                this._addBox(group,cap,side*(b.w/2-.11),y,0,.26,.49,b.d+.12);
                this._addBox(group,cap,0,y,side*(b.d/2-.11),b.w-.28,.49,.26);
              }
              const deep=b.d>b.w, span=Math.max(b.w,b.d), cross=Math.min(b.w,b.d)-.45;
              for(let j=-span/2+5;j<span/2-1;j+=5){
                this._addBox(group,line,deep?0:j,y-.096,deep?j:0,deep?cross:.16,.12,deep ? .16 : cross);
              }
            }
            if (b.id === 'bld_lib') {
              // 图书馆深灰大坡顶＋采光天窗（对照 2019 图书馆航拍）
              const libSkylight = this._getMat('libSkylightGlass', { color: 0x5c96be, roughness: 0.2, metalness: 0.35 });
              libSkylight.userData.skylight=true;
              const trim=this._getMat('skylightFrame',{color:0xbac3bd,metalness:.32,roughness:.48});
              const y=baseY+b.h+slabH+.46;
              const w=b.w*.34,d=b.d*.36;
              for(let i=0;i<=8;i++){
                this._addBox(group,trim,(i/8-.5)*w,y,-4,.14,.13,d+.18);
                this._addBox(group,trim,0,y+.015,(i/8-.5)*d-4,w+.14,.13,.13);
              }
              for(const side of [-1,1]){
                this._addBox(group,trim,side*w/2,y-.27,-4,.17,.61,d);
                this._addBox(group,trim,0,y-.27,side*d/2-4,w+.17,.61,.17);
              }
              this._addBox(group, libSkylight, 0, baseY + b.h + slabH + 0.25, -4, b.w * 0.34, 0.42, b.d * 0.36);
            }
            if (b.id !== 'bld_rink_s04') {
              this.snowItems.push({ type: 'box', wx: b.x, wy: baseY + b.h + slabH + 0.06, wz: b.z, rotY: b.rot || 0, sx: b.w * 0.98, sy: 0.14, sz: b.d * 0.98 });
            }
          }
        } else {
          // 博物馆与车站由地标模块精建锯齿天窗/拱顶与波浪金属屋面，此处仅做平屋面封口板
          const rMat = this._getMat('roof_' + rc, { color: rc, roughness: 0.82 });
          this._addBox(group, rMat, 0, baseY + b.h + 0.12, 0, b.w, 0.3, b.d);
          this.snowItems.push({ type: 'box', wx: b.x, wy: baseY + b.h + 0.34, wz: b.z, rotY: b.rot || 0, sx: b.w * 0.97, sy: 0.12, sz: b.d * 0.97 });
        }

        // 4 面窗列（按真实面宽独立排布、跳过一层门斗帽区 4.6m 与图书馆中庭幕墙区）
        const caps = this._doorCapsByBid.get(b.id) || [];
        const flCount = !isOutsideBg && b.floors>0 ? b.floors : Math.max(1, Math.min(12, Math.round(b.h / fh)));
        const floorStep = b.h / flCount;
        const winH = Math.min(1.95, Math.max(1.2, floorStep * 0.54));
        const faces = [
          { axis: 'z', sign: 1, faceHalf: b.d * 0.5, spanHalf: b.w * 0.5, ry: 0 },
          { axis: 'z', sign: -1, faceHalf: b.d * 0.5, spanHalf: b.w * 0.5, ry: Math.PI },
          { axis: 'x', sign: 1, faceHalf: b.w * 0.5, spanHalf: b.d * 0.5, ry: Math.PI * 0.5 },
          { axis: 'x', sign: -1, faceHalf: b.w * 0.5, spanHalf: b.d * 0.5, ry: -Math.PI * 0.5 },
        ];
        const bayPitch = b.cat === 'commercial' ? 4.0 : 3.4;
        for (const f of faces) {
          const usableHalf = f.spanHalf - 1.1;
          if (usableHalf < 1.2) continue;
          const bays = Math.max(1, Math.floor((usableHalf * 2) / bayPitch));
          const pitch = (usableHalf * 2) / bays;
          if (b.id === 'bld_track_stand' && f.sign<0 && f.axis==='z') continue;
          // 长立面分段，转角与窗间设浅色壁柱，入口上方留空。
          if(!isOutsideBg && ['teaching','dormitory'].includes(b.cat) && b.h>9 &&
             f.spanHalf>f.faceHalf && bays>=6){
            const stone=this._getMat('bayTrim',{color:0xe6d8bf,roughness:.85});
            const count=Math.ceil(bays/4);
            for(let bi=0;bi<=count;bi++){
              const u=-usableHalf+Math.round(bi*bays/count)*pitch;
              const lx=f.axis==='z'?u:f.sign*(f.faceHalf+.044);
              const lz=f.axis==='z'?f.sign*(f.faceHalf+.044):u;
              const wx=b.x+lx*Math.cos(b.rot||0)+lz*Math.sin(b.rot||0);
              const wz=b.z-lx*Math.sin(b.rot||0)+lz*Math.cos(b.rot||0);
              if(caps.some(c=>Math.hypot(wx-c.x,wz-c.z)<5.4))continue;
              this._addBox(group,stone,lx,baseY+b.h*.5-.1,lz,.39,b.h-1.32,.19,f.ry);
            }
          }
          for (let fl = 0; fl < flCount; fl++) {
            const wy = baseY + fl * floorStep + Math.min(0.95, floorStep * 0.28) + winH * 0.5;
            if (wy + winH * 0.5 > baseY + b.h - 0.45) continue;
            for (let bi = 0; bi < bays; bi++) {
              const u = -usableHalf + (bi + 0.5) * pitch;
              const lx = f.axis === 'z' ? u : f.sign * (f.faceHalf + 0.07);
              const lz = f.axis === 'z' ? f.sign * (f.faceHalf + 0.07) : u;
              const wx = b.x + lx * Math.cos(b.rot || 0) + lz * Math.sin(b.rot || 0);
              const wz = b.z - lx * Math.sin(b.rot || 0) + lz * Math.cos(b.rot || 0);
              // 门斗帽上方与侧方净空避让
              let nearCap = false;
              for (const cap of caps) {
                if (Math.hypot(wx - cap.x, wz - cap.z) < 4.7 && wy < cap.padRelY + 5.2) { nearCap = true; break; }
              }
              if (nearCap) continue;
              // 图书馆正立面中庭玻璃幕墙区不排普通方窗
              if (b.id === 'bld_lib' && f.axis === 'z' && f.sign === 1 && Math.abs(u) < 11.4 && wy > baseY + 4.5) continue;
              if(b.id==='bld_t1' && f.axis==='x' && f.sign===1 && Math.abs(u)<4.7)continue;
              // 车站西门斗区 + 正北主立面（面向肖坝路与站前发车广场）大玻璃幕墙大厅由地标模块精建，此处避让普通小窗！
              if (b.id === 'bld_station_main' && f.axis === 'x' && f.sign === -1 && Math.abs(u) < 14 && wy < baseY + 10.5) continue;
              if (b.id === 'bld_station_main' && f.axis === 'z' && f.sign === -1 && Math.abs(u) < 35) continue;
              const winW = Math.min(2.35, pitch * 0.64);
              this._addWindowInstance(group, lx, wy, lz, winW + 0.28, winH + 0.32, f.ry);
              if (!isOutsideBg && b.h>=8 && f.spanHalf>=f.faceHalf && b.cat!=='sports_venue' &&
                  (b.cat!=='dormitory'||['bld_bmy_nw','bld_cxy_m','bld_fl_court'].includes(b.id))){
                const sill=this._getMat('sillStone',{color:0xe0d6bf,roughness:.86});
                const lip=this._getFaceCulledBoxGeo('windowLip',['py','ny','pz','px','nx']);
                this._addGeoInstance(lip,sill,lx,wy-winH*.5-.15,lz,winW+.39,.115,.41,f.ry,group);
              }
            }
          }
        }
      }

      this._lodBid = null;
      // 全部非豁免建筑：按 doorVestibuleCapsV2 生成深嵌实心玻璃门斗（校门与卧石另建实体）
      for (const cap of (this._doorCapsByBid.get(b.id) || [])) {
        this._buildSolidDoorVestibule(group, b, st, cap);
      }

      // 教学楼一楼架空通透柱廊连廊＋侧边明黄折跑室外楼梯＋中间主入口双跑直上二楼大楼梯（对照实拍图8/图9与3/4/7教全景）
      if (!isOutsideBg && ['bld_t1', 'bld_t2', 'bld_t3', 'bld_t4', 'bld_t6', 'bld_t7', 'bld_t8'].includes(b.id)) {
        this._lodBid = isLodBuilding(b.id) ? b.id : null;
        const mainCaps = this._doorCapsByBid.get(b.id) || [];
        const longAlongZ = b.d > b.w;
        const fAxis = longAlongZ ? 'x' : 'z';
        // 严格对照 3/4/7教 4K全景：7教朝东(+X)面向中心大庭院，4教/3教朝西(-X)，6教/8教朝南(+Z)，2教朝北(-Z)，1教朝东(+X)
        let fSign = 1;
        if (['bld_t3', 'bld_t4', 'bld_t2'].includes(b.id)) fSign = -1;
        const faceHalf = (fAxis === 'x' ? b.w : b.d) * 0.5;
        const spanHalf = (fAxis === 'x' ? b.d : b.w) * 0.5 - 1.2;
        const ry = fAxis === 'x' ? (fSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : (fSign > 0 ? 0 : Math.PI);
        const colMat = this._getMat('teachCorridorYellow', { color: 0xf0be3e, roughness: 0.76 });
        const stairBrightMat = this._getMat('teachStairBrightYellow', { color: 0xf4b41e, roughness: 0.72 });
        const shadeMat = this._getMat('teachCorridorShade', { color: 0x5c5345, roughness: 0.94 });
        const railMat = this._getMat('teachStairRailLight', { color: 0xf0ece2, roughness: 0.62 });
        const treadMat = this._getMat('teachStairTread', { color: 0xc9c2b4, roughness: 0.86 });
        const corrH = 3.95;
        const outDist = faceHalf + 1.05;
        const rotB = b.rot || 0, coB = Math.cos(rotB), siB = Math.sin(rotB);
        const toWorld = (lx, lz) => [b.x + lx * coB + lz * siB, b.z - lx * siB + lz * coB];
        const nearAnyCap = (u) => {
          const lx = fAxis === 'z' ? u : fSign * outDist;
          const lz = fAxis === 'z' ? fSign * outDist : u;
          const [wx, wz] = toWorld(lx, lz);
          return mainCaps.some(c => Math.hypot(wx - c.x, wz - c.z) < 5.1);
        };
        // 1) 一楼架空柱廊外连廊（深凹阴影腔营造一楼通透架空悬空感 + 明黄方柱支撑二楼悬挑楼板）
        const segLen = 4.4;
        const nSeg = Math.max(2, Math.floor((spanHalf * 2) / segLen));
        const pitch = (spanHalf * 2) / nSeg;
        for (let si = 0; si < nSeg; si++) {
          const u0 = -spanHalf + si * pitch, u1 = u0 + pitch, um = (u0 + u1) * 0.5;
          if (nearAnyCap(um)) continue;
          const lxSh = fAxis === 'z' ? um : fSign * (faceHalf + 0.08);
          const lzSh = fAxis === 'z' ? fSign * (faceHalf + 0.08) : um;
          const lxOut = fAxis === 'z' ? um : fSign * outDist;
          const lzOut = fAxis === 'z' ? fSign * outDist : um;
          // 深影架空底层背景 + 悬挑二楼明黄大梁底板 + 一楼柱列（底部敞开无实墙，呈现一楼架空连廊）
          this._addBox(group, shadeMat, lxSh, baseY + corrH * 0.48, lzSh, pitch - 0.08, corrH - 0.16, 0.14, ry);
          this._addBox(group, colMat, fAxis === 'z' ? um : fSign * (faceHalf + 0.58), baseY + corrH, fAxis === 'z' ? fSign * (faceHalf + 0.58) : um, pitch + 0.08, 0.44, 1.32, ry);
          const lxP = fAxis === 'z' ? u0 : fSign * outDist;
          const lzP = fAxis === 'z' ? fSign * outDist : u0;
          this._addBox(group, colMat, lxP, baseY + corrH * 0.5, lzP, 0.42, corrH + 0.12, 0.42, ry);
          if (si === nSeg - 1 || nearAnyCap(um + pitch)) {
            const lxP2 = fAxis === 'z' ? u1 : fSign * outDist;
            const lzP2 = fAxis === 'z' ? fSign * outDist : u1;
            this._addBox(group, colMat, lxP2, baseY + corrH * 0.5, lzP2, 0.42, corrH + 0.12, 0.42, ry);
          }
          // 较高层教学楼同步在二楼外廊补浅挑板护栏，强化外廊层次
          if (b.h >= 10) {
            this._addBox(group, colMat, lxOut, baseY + corrH + 0.58, lzOut, pitch - 0.12, 0.92, 0.16, ry);
            this._addBox(group, railMat, lxOut, baseY + corrH + 1.1, lzOut, pitch - 0.12, 0.08, 0.08, ry);
          }
        }

        // 2) 中间主入口走进去的「双跑直上二楼大楼梯」（紧贴入口内侧且退开牌匾下方，绝不遮挡门牌字）
        const midU = 0;
        const midBaseOut = faceHalf + 0.36;
        const addFlightSteps = (uCenter, yStart, yEnd, dOut, widthU, dirSign) => {
          const nSt = 5;
          for (let k = 0; k < nSt; k++) {
            const f = (k + 0.5) / nSt;
            const sy = yStart + (yEnd - yStart) * f;
            const su = uCenter + dirSign * (f - 0.5) * widthU;
            const lx = fAxis === 'z' ? su : fSign * dOut;
            const lz = fAxis === 'z' ? fSign * dOut : su;
            this._addBox(group, stairBrightMat, lx, sy - 0.12, lz, widthU / nSt + 0.08, 0.22, 0.72, ry);
            this._addBox(group, treadMat, lx, sy + 0.01, lz, widthU / nSt + 0.05, 0.05, 0.74, ry);
            this._addBox(group, railMat, fAxis === 'z' ? su : fSign * (dOut + 0.32), sy + 0.42, fAxis === 'z' ? fSign * (dOut + 0.32) : su, 0.06, 0.72, 0.06, ry);
          }
        };
        addFlightSteps(midU - 3.6, baseY + 0.2, baseY + 1.95, midBaseOut, 2.4, -1);
        addFlightSteps(midU + 3.6, baseY + 1.95, baseY + 3.75, midBaseOut, 2.4, 1);
        // 3) 教学楼两侧山墙外挂「明黄色折跑侧边楼梯」（7栋教学楼全覆盖，紧贴山墙不占道）
        const nSideFloors = Math.min(3, Math.max(1, Math.floor(b.h / 4.0) - 1));
        for (const endSign of [-1, 1]) {
          const uEnd = endSign * (spanHalf + 1.25);
          const [ewx, ewz] = toWorld(fAxis === 'z' ? uEnd : 0, fAxis === 'z' ? 0 : uEnd);
          if (this._isNearRoad(ewx, ewz, 0.6)) continue;
          const endRy = ry + endSign * Math.PI * 0.5;
          const stairDepth = Math.min(6.4, (fAxis === 'x' ? b.w : b.d) * 0.42);
          // 侧边开放楼梯间两根明黄边柱 + 各层平台与折跑踏步＋白栏杆
          for (const dSide of [-stairDepth * 0.45, stairDepth * 0.45]) {
            const lxC = fAxis === 'z' ? (uEnd + endSign * 0.95) : dSide;
            const lzC = fAxis === 'z' ? dSide : (uEnd + endSign * 0.95);
            this._addBox(group, colMat, lxC, baseY + (nSideFloors + 0.5) * 2.0, lzC, 0.34, (nSideFloors + 1) * 4.0, 0.34, endRy);
          }
          for (let fl = 0; fl < nSideFloors; fl++) {
            const y0 = baseY + fl * 4.0;
            // 半层休息平台（外挑）
            const lxP = fAxis === 'z' ? (uEnd + endSign * 0.85) : 0;
            const lzP = fAxis === 'z' ? 0 : (uEnd + endSign * 0.85);
            this._addBox(group, stairBrightMat, lxP, y0 + 2.0, lzP, 1.75, 0.24, stairDepth, ry);
            this._addBox(group, railMat, fAxis === 'z' ? (uEnd + endSign * 1.68) : 0, y0 + 2.6, fAxis === 'z' ? 0 : (uEnd + endSign * 1.68), 0.08, 0.95, stairDepth, ry);
            // 梯段踏步（下跑 + 上跑折返）
            for (let stIdx = 0; stIdx < 4; stIdx++) {
              const frac = (stIdx + 0.5) / 4;
              const yRun1 = y0 + 0.25 + frac * 1.7;
              const yRun2 = y0 + 2.15 + frac * 1.7;
              const dPos1 = -stairDepth * 0.4 + frac * stairDepth * 0.8;
              const dPos2 = stairDepth * 0.4 - frac * stairDepth * 0.8;
              const lx1 = fAxis === 'z' ? (uEnd + endSign * 0.45) : dPos1;
              const lz1 = fAxis === 'z' ? dPos1 : (uEnd + endSign * 0.45);
              const lx2 = fAxis === 'z' ? (uEnd + endSign * 1.25) : dPos2;
              const lz2 = fAxis === 'z' ? dPos2 : (uEnd + endSign * 1.25);
              this._addBox(group, stairBrightMat, lx1, yRun1, lz1, 0.78, 0.26, stairDepth * 0.22, ry);
              this._addBox(group, stairBrightMat, lx2, yRun2, lz2, 0.78, 0.26, stairDepth * 0.22, ry);
              this._addBox(group, railMat, fAxis === 'z' ? (uEnd + endSign * 1.65) : dPos2, yRun2 + 0.52, fAxis === 'z' ? dPos2 : (uEnd + endSign * 1.65), 0.06, 0.85, 0.06, ry);
            }
          }
        }
        this._lodBid = null;
      }
    }
  }

  _addWindowInstance(parent, lx, y, lz, sx, sy, ry) {
    parent.updateWorldMatrix(true, false);
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(lx, y, lz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
      new THREE.Vector3(sx, sy, 1)
    );
    const matrix = new THREE.Matrix4().multiplyMatrices(parent.matrixWorld, local);
    if(this._lodBid) matrix.lodBid=this._lodBid;
    this.windowMatrices.push(matrix);
  }

  _flushWindows() {
    if (!this.windowMatrices.length) return;
    const mat = new THREE.MeshStandardMaterial({ map:this.windowTex,roughness:.42,metalness:.06,emissiveMap:this.windowTex,emissive:0xffffff,emissiveIntensity:.11 });
    this.windowMat = mat;
    const im = new THREE.InstancedMesh(this.geoPool.quadXY, mat, this.windowMatrices.length);
    const tint = new THREE.Color();
    this.windowMatrices.forEach((m, i) => {
      rememberBuildingSlot(im,i,m);
      im.setMatrixAt(i, m);
      const e=m.elements;
      const n=Math.sin(e[12]*12.91+e[13]*21.7+e[14]*4.53);
      const v=.92+.19*n;
      im.setColorAt(i,tint.setRGB(v,n>.89?v*.945:v,n>.89?v*.82:v*1.025));
    });
    im.instanceMatrix.needsUpdate = true;
    im.receiveShadow = true;
    this.windowMatrices.length=0;
    im.name = 'facadeWindowQuadsInstanced';
    this.group.add(im);
  }

  // 133 个实心深嵌门斗：内退玻璃门 + 金属竖梃横梃 + 门把手 + 实心侧墙/挑檐 + 落地台阶 + 顶底过渡板 + 竖直实心侧护墙
  _buildSolidDoorVestibule(bg, b, st, cap) {
    const dg = new THREE.Group();
    let lxCenter = cap.lx;
    let lzCenter = cap.lz;
    const shiftLX = (b.id === 'bld_gate_west_main' && this.blueprints.westGate) ? (this.blueprints.westGate.vestibuleShiftLocalX || 0) : 0;
    lxCenter += shiftLX;
    dg.position.set(lxCenter, cap.padRelY, lzCenter);
    dg.rotation.y = cap.outYawLocal || 0;
    dg.userData = {
      isSolidDoorVestibule: true,
      bid: b.id,
      tag: cap.tag || 'main',
      capLX: cap.lx,
      capLZ: cap.lz,
      shiftLX,
      vestibuleOffsetFromWallM: 2.0,
      padRelY: cap.padRelY,
    };
    bg.add(dg);
    bg.updateWorldMatrix(true, true);
    dg.updateWorldMatrix(true, true);

    const padRelY = cap.padRelY;
    const isLibMain = (b.id === 'bld_lib' && (cap.tag || 'main') === 'main');

    const frameMat = this._getMat('vestFrameMetal', { color: 0x3d444b, roughness: 0.38, metalness: 0.55 });
    const steelMat = this._getMat('vestSteel', { color: 0xc4cbd2, roughness: 0.26, metalness: 0.72 });
    const pierMat = this._getMat('vestPierStone', { color: 0xd5ccbc, roughness: 0.84 });
    const roofMat = this._getMat('vestRoofStone', { color: 0xc9c0b0, roughness: 0.82 });
    const glassMat = this._getMat('vestGlass', { color: 0x93cde3, transparent: true, opacity: 0.34, roughness: 0.08, metalness: 0.22, depthWrite: false });
    const innerDoorMat = this._getMat('vestInnerDoor', { color: 0x6a5a48, roughness: 0.42, metalness: 0.45 });
    const innerGlassMat = this._getMat('vestInnerGlass', { color: 0x3e6a82, roughness: 0.2, metalness: 0.3 });
    const slabTopMat = this._getMat('thresholdSlab', { color: 0xd9d2c5, roughness: 0.8 });

    const vw = 4.4, vh = 4.4;
    // 两侧实心石材门垛（底深埋 padRelY 下 0.65m）
    for (const s of [-1, 1]) {
      this._addBox(dg, pierMat, s * 1.92, 1.875, -0.9, 0.56, 5.05, 2.9);
    }
    // 内退金属双开门（位于墙体前表面 z_dg=-1.90）+ 门框 + 横窗玻璃 + 推杠
    this._addBox(dg, innerGlassMat, 0, 3.38, -1.93, 2.9, 1.42, 0.07);
    for (const s of [-1, 1]) {
      this._addBox(dg, innerDoorMat, s * 0.52, 1.33, -1.90, 1.0, 2.66, 0.08);
      this._addBox(dg, innerGlassMat, s * 0.52, 1.72, -1.85, 0.32, 1.25, 0.02);
      this._addBox(dg, steelMat, s * 0.23, 1.12, -1.83, 0.38, 0.06, 0.05);
    }
    this._addBox(dg, frameMat, -1.06, 1.33, -1.87, 0.09, 2.68, 0.09);
    this._addBox(dg, frameMat, 1.06, 1.33, -1.87, 0.09, 2.68, 0.09);
    this._addBox(dg, frameMat, 0, 2.67, -1.87, 2.2, 0.09, 0.09);
    this._addBox(dg, frameMat, 0, 4.1, -1.89, 3.0, 0.09, 0.09);

    // 侧墙玻璃与不锈钢竖梃（玻璃自墙面向外伸展，不悬空）
    for (const s of [-1, 1]) {
      this._addBox(dg, glassMat, s * 1.61, 2.05, -0.62, 0.06, 3.9, 2.2);
      for (const zz of [-1.62, 0.42]) {
        this._addBox(dg, steelMat, s * 1.61, 2.05, zz, 0.065, 3.95, 0.065);
      }
      this._addBox(dg, steelMat, s * 1.61, 4.02, -0.62, 0.07, 0.1, 2.2);
    }

    // 正面玻璃幕墙 + 双扇平开玻璃门 + 竖梃横梃 + 拉手 + 门斗顶实心挑檐
    // 横梃（顶梁与门顶梁）
    this._addBox(dg, frameMat, 0, 4.14, 0.52, 3.32, 0.1, 0.1);
    this._addBox(dg, frameMat, 0, 3.04, 0.52, 3.32, 0.1, 0.1);
    // 两侧竖梃与中梃
    for (const xx of [-1.62, -0.95, 0, 0.95, 1.62]) {
      this._addBox(dg, frameMat, xx, 2.11, 0.52, xx === 0 ? 0.09 : 0.065, 4.1, 0.1);
    }
    // 上亮子玻璃（一整片在横梃后）
    this._addBox(dg, glassMat, 0, 3.6, 0.53, 3.2, 1.02, 0.04);
    // 两侧固定玻璃
    for (const s of [-1, 1]) {
      this._addBox(dg, glassMat, s * 1.285, 1.56, 0.53, 0.62, 2.86, 0.04);
    }
    // 中间双扇玻璃门扇（门扇框 + 玻璃芯 + 双拉手）
    for (const s of [-1, 1]) {
      this._libraryLeaf=isLibMain?s:0;
      const cxLeaf = s * 0.47;
      this._addBox(dg, glassMat, cxLeaf, 1.56, 0.53, 0.82, 2.82, 0.035);
      this._addBox(dg, steelMat, cxLeaf, 0.16, 0.535, 0.88, 0.08, 0.055);
      // 竖向拉手（截面加厚直接生根贴到玻璃面 z=0.5475，无悬空支座）
      this._addBox(dg, steelMat, s * 0.13, 1.38, 0.585, 0.042, 0.86, 0.075);
    }
    this._libraryLeaf=0;
    // 门斗顶部实心挑檐顶板（盖住门斗顶部，前挑 0.65m）
    this._addBox(dg, roofMat, 0, vh + 0.14, -0.55, vw + 0.56, 0.28, 3.65);
    this._addBox(dg, frameMat, 0, vh + 0.1, 1.26, vw + 0.6, 0.18, 0.06);

    // 门斗主体 2D OBB 供漫步防穿玻璃碰撞
    const yawW = (b.rot || 0) + (cap.outYawLocal || 0);
    const dgW = new THREE.Vector3();
    dg.getWorldPosition(dgW);
    this.vestibuleBoxes2D.push({
      cx: dgW.x + Math.sin(yawW) * (-0.9),
      cz: dgW.z + Math.cos(yawW) * (-0.9),
      w: vw + 0.1, d: 2.95, rot: yawW,
    });

    // ===== 台阶、顶底过渡石板与落地竖直侧护墙 =====
    const localToWorld = (xd, zd) => {
      const v = new THREE.Vector3(xd, 0, zd).applyMatrix4(dg.matrixWorld);
      return { x: v.x, z: v.z };
    };

    // 1) 门槛平整过渡石板（顶面与 padRelY 差 0.002m <= 0.04，底埋入地面）
    const thSamples = [];
    for (const [ux, vz] of [[0, -0.75], [-1.3, -1.8], [1.3, -1.8], [-1.3, 0.3], [1.3, 0.3]]) {
      const w = localToWorld(ux, vz);
      thSamples.push(this.renderGroundY(w.x, w.z));
    }
    const thTop = padRelY + 0.002;
    const thBot = Math.min(...thSamples) - 0.3;
    const thW = localToWorld(0, -0.75);
    const thDepth = 2.7, thWidth = 3.2;
    this._addBox(dg, slabTopMat, 0, thTop - padRelY - (thTop - thBot) * 0.5, -0.75, thWidth, thTop - thBot, thDepth);
    this.landingSlabsAudit.push({ cx: thW.x, cz: thW.z, topY: thTop, botY: thBot, w: thWidth, depth: thDepth, rot: yawW, kind: 'threshold_landing', padRelY, dyFromPadM: 0.002 });
    this.walkableExtraSteps.push({ cx: thW.x, cz: thW.z, topY: thTop, w: thWidth, depth: thDepth, rot: yawW });

    // 2) 向前探测路缘/车道边界，确定踏步不得伸上沥青路面
    let zCurbLimit = 4.15;
    for (let s = 0.9; s <= 8.0; s += 0.25) {
      const w = localToWorld(0, s);
      const ry = this.roadHeightAt(w.x, w.z);
      const rc = this._roadClearanceAt(w.x, w.z);
      if (rc < 0.3 || (ry !== null && ry > padRelY - 0.06)) {
        zCurbLimit = Math.max(2.0, s - 0.35);
        break;
      }
    }

    let nSteps = 3, zStart = 0.58, zEnd = Math.min(zCurbLimit - 0.85, 2.45);
    if (isLibMain) {
      nSteps = 0;
      zStart = 0.62;
      // 图书馆正面 9.6m 宽大台阶：直抵门前路缘（8~12 级）
      zEnd = Math.max(3.2, zCurbLimit - 0.35);
      // 估算落差决定级数
      let footG = 0, cnt = 0;
      for (const dzs of [zEnd - 0.3, zEnd]) {
        const w = localToWorld(0, dzs);
        footG += this.renderGroundY(w.x, w.z); cnt++;
      }
      footG /= Math.max(1, cnt);
      nSteps = clamp(Math.round((padRelY - footG) / 0.15), 8, 12);
    }
    zEnd = Math.max(zStart + nSteps * 0.42, zEnd);
    const runLen = zEnd - zStart;
    const treadW = isLibMain ? 9.6 : 3.26;
    const zL0 = zEnd - 0.03, zL1 = Math.max(zL0 + .4, Math.min(zCurbLimit, zEnd + .85));
    const ldDepth=zL1-zL0,ldCenterW=localToWorld(0,(zL0+zL1)/2);
    const landing=this._footprintMinMaxG(ldCenterW.x,ldCenterW.z,treadW+.2,ldDepth,yawW,12);
    const ldTop=landing.maxG+.042, ldBot=landing.minG-.38;
    // 高差大时在原有进深内加密台阶，将落差分摊到整段楼梯。
    const drop=padRelY-ldTop;
    if(!isLibMain)nSteps=clamp(Math.ceil(Math.abs(drop)/.16)-1,3,Math.max(3,Math.floor(runLen/.25)));
    const stepDepth=runLen/nSteps+.035;
    const rise=drop/(nSteps+1);
    for (let i = 0; i < nSteps; i++) {
      const zA = zStart + (runLen * i) / nSteps;
      const zB = zStart + (runLen * (i + 1)) / nSteps;
      const zm = (zA + zB) * 0.5;
      const pW = localToWorld(0, zm);
      const fpStep = this._footprintMinMaxG(pW.x, pW.z, treadW, stepDepth, yawW, 12);
      const minG = fpStep.minG;
      const topY = Math.max(padRelY - rise * (i+1), fpStep.maxG + .06);
      // 旋转矩形全包围盒 25 点最小地面下扎 0.42m（硬指标 ≥0.22m）
      const botY = minG - 0.42;
      this.stairStepInstances.push({
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(pW.x, (topY + botY) * 0.5, pW.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yawW, 0)),
          new THREE.Vector3(treadW, topY - botY, stepDepth)
        ),
        cx: pW.x, cz: pW.z, topY, botY, stairId: 'door_' + b.id + '_' + i,
      });
      this.stairStepsAudit.push({
        cx: pW.x, cz: pW.z, topY, botY, w: treadW, depth: stepDepth, rot: yawW,
        stairId: 'door_' + b.id, kind: isLibMain ? 'library_front_tread' : 'door_vestibule_tread',
        minLocalRenderGroundM: minG,
      });
    }

    // 3) 底部平整过渡石板（与末级踏步平顺相接、不盖路）
    this.landingSlabMatrices.push(new THREE.Matrix4().compose(
      new THREE.Vector3(ldCenterW.x, (ldTop + ldBot) * 0.5, ldCenterW.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yawW, 0)),
      new THREE.Vector3(treadW + 0.2, ldTop - ldBot, ldDepth)
    ));
    this.landingSlabsAudit.push({ cx: ldCenterW.x, cz: ldCenterW.z, topY: ldTop, botY: ldBot, w: treadW + 0.2, depth: ldDepth, rot: yawW, kind: 'bottom_transition_slab', padRelY });
    this.walkableExtraSteps.push({ cx: ldCenterW.x, cz: ldCenterW.z, topY: ldTop, w: treadW + 0.2, depth: ldDepth, rot: yawW });

    // 4) 两侧落地实心侧护墙（纯竖直 Box，rotation.x=0，绝无斜杆）+ 水平压顶石
    const segN = Math.max(2, Math.ceil(runLen / 1.3));
    const sideOff = treadW * 0.5 + 0.16;
    for (const s of [-1, 1]) {
      for (let k = 0; k < segN; k++) {
        const za = zStart - 0.05 + (runLen * k) / segN;
        const zb = zStart - 0.05 + (runLen * (k + 1)) / segN + 0.06;
        const zc = (za + zb) * 0.5;
        const segLen = zb - za;
        const wcCenterTmp = localToWorld(s * sideOff, zc);
        const cwFp = this._footprintMinMaxG(wcCenterTmp.x, wcCenterTmp.z, 0.32, segLen, yawW, 4);
        const gs = [cwFp.minG, cwFp.maxG];
        // 该段内台阶顶标高
        const segMidIdx = clamp(Math.floor(((zc - zStart) / Math.max(0.1, runLen)) * nSteps), 0, nSteps - 1);
        // 直接取本门实际生成的踏步标高，localToWorld 只提供 XZ。
        const treadTopHere = this.stairStepsAudit[this.stairStepsAudit.length-nSteps+segMidIdx].topY;
        const wallTop = Math.max(treadTopHere, Math.min(...gs) + 0.25) + 0.88;
        const wallBot = cwFp.minG - 0.60;
        const wcW = localToWorld(s * sideOff, zc);
        this.stringerMatrices.push(new THREE.Matrix4().compose(
          new THREE.Vector3(wcW.x, (wallTop + wallBot) * 0.5, wcW.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yawW, 0)),
          new THREE.Vector3(0.32, wallTop - wallBot, segLen)
        ));
        // 顶部水平压顶石（不倾斜）
        this.railMatrices.push(new THREE.Matrix4().compose(
          new THREE.Vector3(wcW.x, wallTop + 0.05, wcW.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yawW, 0)),
          new THREE.Vector3(0.4, 0.1, segLen + 0.02)
        ));
        this.cheekWallsAudit.push({ cx: wcW.x, cz: wcW.z, botY: wallBot, topY: wallTop, w: 0.32, depth: segLen, rot: yawW, pitch: 0, roll: 0 });
      }
    }

    // 门斗主结构石材顶部雪盖（挂父组 snowRoot）
    this.snowItems.push({
      type: 'box',
      wx: dgW.x + Math.sin(yawW) * (-0.55), wy: padRelY + vh + 0.33, wz: dgW.z + Math.cos(yawW) * (-0.55),
      rotY: yawW, sx: vw + 0.46, sy: 0.1, sz: 3.45,
    });
  }

  _buildStairs() {
    const stepMat = this._getMat('stairStone', { color: 0xc8c0b0, roughness: 0.86 });
    this._stepMaterial = stepMat;

    for (const st of this.bundle.stairs) {
      const sx = st.startXZ[0], sz = st.startXZ[1];
      const ex = st.endXZ[0], ez = st.endXZ[1];
      const dx = ex - sx, dz = ez - sz;
      const L = Math.hypot(dx, dz);
      if (L < 0.5) continue;
      const ux = dx / L, uz = dz / L;
      const rx = -uz, rz = ux;
      const w = Math.max(2.5, st.w || 5);
      const yaw = Math.atan2(dx, dz);
      const gateStair=st.id==='st_gate_steps';
      const midL = st.midLanding || null;
      const midFrac = midL ? (midL.frac || 0.5) : null;
      const midHalfFrac = midL ? Math.min(0.18, (midL.lenM || 2.8) * 0.5 / L) : 0;
      const nSteps = gateStair?5:Math.max(4, Math.min(260, Math.round(L / 0.44)));
      const segDepth = L / nSteps + 0.06;
      const raw = [];
      const qYaw = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
      // 动态锚定起止端真实步行面 renderGroundY（配合阶段 D 石梯床基层削平，双端差严控 <=0.16m）
      const yFootOut = this.renderGroundY(sx - ux * 1.8, sz - uz * 1.8);
      const yHeadOut = this.renderGroundY(ex + ux * 1.8, ez + uz * 1.8);
      const yStartEdge = this.renderGroundY(sx + ux * 0.4, sz + uz * 0.4);
      const yEndEdge = this.renderGroundY(ex - ux * 0.4, ez - uz * 0.4);
      const startAnchorY = Math.max(yStartEdge + 0.025, yFootOut + clamp(yStartEdge - yFootOut, -0.04, 0.08));
      const endAnchorY = Math.max(yEndEdge + 0.025, yHeadOut + clamp(yEndEdge - yHeadOut, -0.04, 0.08));

      for (let i = 0; i < nSteps; i++) {
        const t0 = i / nSteps, t1 = (i + 1) / nSteps, tm = (t0 + t1) * 0.5;
        const cx = sx + dx * tm, cz = sz + dz * tm;
        // 中间缓步平台区（如一教下教学广场双联大石梯）：跳过普通踏步，改在循环后铺设整块水平花岗岩缓步平台
        if (midL && Math.abs(tm - midFrac) <= midHalfFrac) {
          const midY = startAnchorY + (endAnchorY - startAnchorY) * midFrac;
          const fpM = this._footprintMinMaxG(cx, cz, w, segDepth, yaw, 4);
          raw.push({ cx, cz, topY: Math.max(midY + 0.04, fpM.gC + 0.06), botY: fpM.minG - 0.46, isMid: true });
          continue;
        }
        const fpSt = this._footprintMinMaxG(cx, cz, w, segDepth, yaw, 12);
        const gMin = fpSt.minG, gMax = fpSt.maxG, gC = fpSt.gC;
        // 上下两跑各自平滑线性衔接中间平台标高
        let effT = tm;
        if (midL) {
          if (tm < midFrac - midHalfFrac) effT = (tm / Math.max(0.05, midFrac - midHalfFrac)) * midFrac;
          else effT = midFrac + ((tm - (midFrac + midHalfFrac)) / Math.max(0.05, 1.0 - (midFrac + midHalfFrac))) * (1.0 - midFrac);
        }
        const linY = startAnchorY + (endAnchorY - startAnchorY) * effT;
        const endFade = smoothstep01(Math.min(tm, 1 - tm) / 0.14);
        const sideLift = Math.min(gMax + 0.04, linY + 0.18);
        const topY = gateStair
          ? Math.max(gC + 0.035, linY)
          : Math.max(linY, gC + 0.045, linY * (1 - endFade) + sideLift * endFade);
        const botY = gMin - 0.46;
        raw.push({ cx, cz, topY, botY });
        this.stairStepInstances.push({
          matrix: new THREE.Matrix4().compose(new THREE.Vector3(cx, (topY + botY) * 0.5, cz), qYaw, new THREE.Vector3(w, topY - botY, segDepth)),
          cx, cz, topY, botY, stairId: st.id,
        });
        this.stairStepsAudit.push({ cx, cz, topY, botY, w, depth: segDepth, rot: yaw, stairId: st.id, kind: 'campus_stone_stair' });
      }
      // 铺设实体水平中间缓步平台（完整深埋入地、可步行、两侧与栏墙平接！）
      if (midL) {
        const mLen = (midL.lenM || 2.8) + 0.18;
        const mCx = sx + dx * midFrac, mCz = sz + dz * midFrac;
        const mFp = this._footprintMinMaxG(mCx, mCz, w + 0.16, mLen, yaw, 6);
        const midLinY = startAnchorY + (endAnchorY - startAnchorY) * midFrac;
        const mTop = Math.max(midLinY + 0.04, mFp.gC + 0.06);
        const mBot = mFp.minG - 0.48;
        this.landingSlabMatrices.push(new THREE.Matrix4().compose(
          new THREE.Vector3(mCx, (mTop + mBot) * 0.5, mCz), qYaw, new THREE.Vector3(w + 0.16, mTop - mBot, mLen)
        ));
        this.landingSlabsAudit.push({ cx: mCx, cz: mCz, topY: mTop, botY: mBot, w: w + 0.16, depth: mLen, rot: yaw, kind: 'stair_mid_landing_platform' });
        this.walkableExtraSteps.push({ cx: mCx, cz: mCz, topY: mTop, w: w + 0.16, depth: mLen, rot: yaw });
      }

      // 顶底平整过渡石板（加长至 2.15m 形成真实梯口休息平台，平顺衔接首尾踏步 <=0.12m 且绝不伸上马路）
      for (const endIdx of [0, 1]) {
        const anchor = endIdx === 0 ? raw[0] : raw[raw.length - 1];
        const dirSign = endIdx === 0 ? -1 : 1;
        const endOutY = endIdx === 0 ? yFootOut : yHeadOut;
        const lDepth = 2.15;
        const lxC = anchor.cx + ux * dirSign * (lDepth * 0.5 + segDepth * 0.5);
        const lzC = anchor.cz + uz * dirSign * (lDepth * 0.5 + segDepth * 0.5);
        if (this._roadClearanceAt(lxC, lzC) < 0.45) continue;
        const lFp = this._footprintMinMaxG(lxC, lzC, w + 0.35, lDepth, yaw, 4);
        const topY = Math.max(lFp.gC + 0.035, anchor.topY - 0.11, Math.min(anchor.topY - 0.04, endOutY + 0.08));
        const botY = lFp.minG - 0.44;
        this.landingSlabMatrices.push(new THREE.Matrix4().compose(
          new THREE.Vector3(lxC, (topY + botY) * 0.5, lzC),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
          new THREE.Vector3(w + 0.35, topY - botY, lDepth)
        ));
        this.landingSlabsAudit.push({ cx: lxC, cz: lzC, topY, botY, w: w + 0.35, depth: lDepth, rot: yaw, kind: 'stair_end_transition_slab' });
        this.walkableExtraSteps.push({ cx: lxC, cz: lzC, topY, w: w + 0.35, depth: lDepth, rot: yaw });
      }

      // 两侧落地实心侧护墙（竖直石柱墩/竖直实心栏墙，分段水平压顶，绝无斜长方体栏板）
      for (const side of [-1, 1]) {
        const off = side * (w * 0.5 + 0.2);
        const segN = Math.max(3, Math.ceil(L / 2.2));
        for (let k = 0; k < segN; k++) {
          const idxA = Math.min(nSteps - 1, Math.floor(k * nSteps / segN));
          const idxB = Math.min(nSteps - 1, Math.floor((k + 1) * nSteps / segN) + 1);
          const a = raw[idxA], bR = raw[Math.min(nSteps - 1, idxB)];
          const ax = a.cx + rx * off, az = a.cz + rz * off;
          const bx = bR.cx + rx * off, bz = bR.cz + rz * off;
          const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
          const segL = Math.hypot(bx - ax, bz - az) + 0.16;
          const segYaw = Math.atan2(bx - ax, bz - az);
          const gA = this.renderGroundY(ax, az), gB = this.renderGroundY(bx, bz), gM = this.renderGroundY(mx, mz);
          const cwFpSt = this._footprintMinMaxG(mx, mz, 0.38, segL, segYaw, 4);
          const wallBot = Math.min(cwFpSt.minG, gA, gB, gM) - 0.60;
          const wallTop = Math.max(a.topY, bR.topY, cwFpSt.minG + 0.15) + (gateStair ? .05 : .88);
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, segYaw, 0));
          this.stringerMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(mx, (wallTop + wallBot) * 0.5, mz), q, new THREE.Vector3(0.38, wallTop - wallBot, segL)));
          // 顶部水平压顶板（保持水平不俯仰）
          this.railMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(mx, wallTop + 0.065, mz), q, new THREE.Vector3(0.48, 0.13, segL + 0.02)));
          this.cheekWallsAudit.push({ cx: mx, cz: mz, botY: wallBot, topY: wallTop, w: 0.38, depth: segL, rot: segYaw, pitch: 0, roll: 0 });
        }
        // 竖直石柱栏杆点缀立柱（全部竖直！）供 stairHandrailInstances 计数与视觉节奏
        if(gateStair)continue;
        const postEvery = Math.max(6, Math.round(nSteps / 7));
        for (let i = 0; i < nSteps; i += postEvery) {
          const r = raw[i];
          const px = r.cx + rx * (w * 0.5 + 0.2), pz = r.cz + rz * (w * 0.5 + 0.2);
          const bY = r.botY, tY = r.topY + 1.12;
          this.railMatrices.push(new THREE.Matrix4().compose(
            new THREE.Vector3(px, (tY + bY) * 0.5, pz),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
            new THREE.Vector3(0.34, tY - bY, 0.34)
          ));
        }
      }
    }

    // walkConnectors 合并为 1 个网格（不逐个 draw call）
    const connGeos = [];
    const connMat = this._getMat('connPaving', { color: 0xc2baab, roughness: 0.9, side: THREE.DoubleSide });
    for (const wc of (this.kp.walkConnectors || [])) {
      if (wc.kind !== 'auto_terrace_link' || !Array.isArray(wc.points) || wc.points.length < 2) continue;
      const subRuns = [];
      let cur = [];
      for (let i = 0; i < wc.points.length; i++) {
        const p = wc.points[i];
        const x = p[0], z = p[2];
        if (!this.terrain.pointInBuildingOBB(x, z, true)) cur.push(p);
        else { if (cur.length >= 2) subRuns.push(cur); cur = []; }
      }
      if (cur.length >= 2) subRuns.push(cur);
      for (const run of subRuns) {
        const m = this.terrain.buildRibbonMesh(run, 2.2, connMat, 0.09, 0.9);
        if (m) connGeos.push(m.geometry);
      }
    }
    if (connGeos.length) {
      const merged = mergeNonIndexedGeometries(connGeos);
      const mesh = new THREE.Mesh(merged, connMat);
      mesh.receiveShadow = true;
      mesh.name = 'walkConnectorsMerged';
      this.group.add(mesh);
    }
  }

  _flushStairAndRailInstances() {
    if (this.stairStepInstances.length) {
      const stepIM = new THREE.InstancedMesh(this._getFaceCulledBoxGeo('tread6', ['py', 'pz', 'nz']), this._stepMaterial, this.stairStepInstances.length);
      this.stairStepInstances.forEach((it, i) => stepIM.setMatrixAt(i, it.matrix));
      stepIM.instanceMatrix.needsUpdate = true;
      stepIM.receiveShadow = true;
      stepIM.name = 'solidStairStepsInstanced';
      this.group.add(stepIM);
    }
    const railMat = this._getMat('stairRailStone', { color: 0xb5ad9e, roughness: 0.85 });
    if (this.railMatrices.length) {
      const im = new THREE.InstancedMesh(this._getFaceCulledBoxGeo('openBot10', ['py', 'px', 'nx', 'pz', 'nz']), railMat, this.railMatrices.length);
      this.railMatrices.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      im.name = 'stairVerticalStonePostsAndCoping';
      this.group.add(im);
    }
    if (this.stringerMatrices.length) {
      const strMat = this._getMat('stairStringer', { color: 0xb2aa9a, roughness: 0.88 });
      const im = new THREE.InstancedMesh(this._getFaceCulledBoxGeo('openBot10', ['py', 'px', 'nx', 'pz', 'nz']), strMat, this.stringerMatrices.length);
      this.stringerMatrices.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      im.name = 'stairVerticalSolidCheekWalls';
      this.group.add(im);
    }
    if (this.landingSlabMatrices.length) {
      const lmMat = this._getMat('landingSlabMat', { color: 0xd5cdc0, roughness: 0.86 });
      const im = new THREE.InstancedMesh(this._getFaceCulledBoxGeo('openBot10', ['py', 'px', 'nx', 'pz', 'nz']), lmMat, this.landingSlabMatrices.length);
      this.landingSlabMatrices.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      im.name = 'stairTopBottomTransitionSlabs';
      this.group.add(im);
    }
  }

  pointInVestibuleOBB(x, z) {
    for (const v of this.vestibuleBoxes2D) {
      if (Math.abs(x - v.cx) > 4 || Math.abs(z - v.cz) > 4) continue;
      const dx = x - v.cx, dz = z - v.cz;
      const co = Math.cos(v.rot), si = Math.sin(v.rot);
      const u = dx * co - dz * si, w = dx * si + dz * co;
      if (Math.abs(u) <= v.w * 0.5 && Math.abs(w) <= v.d * 0.5) return true;
    }
    return false;
  }

  _buildRetainingAndPerimeterWalls() {
    // 毛石挡墙贴 rubble_stone_wall 贴图（UV 世界比例需独立平面，这里用同色肌理 + 石材配色，控制纹理数）
    const rwMat = this._getMat('rubbleWall', { map: this.sharedTex.rubble, color: 0xd9d3c7, roughness: 0.95 });
    const rwMatrices = [];
    for (const rw of (this.bundle.retainingWalls || [])) {
      const pts = rw.points || [];
      for (let i = 0; i < pts.length - 1; i++) {
        const x0 = pts[i][0], y0 = pts[i][1], z0 = pts[i][2];
        const x1 = pts[i + 1][0], y1 = pts[i + 1][1], z1 = pts[i + 1][2];
        const segL = Math.hypot(x1 - x0, z1 - z0);
        if (segL < 0.5) continue;
        const subN = Math.max(1, Math.ceil(segL / 8));
        for (let k = 0; k < subN; k++) {
          const ta = k / subN, tb = (k + 1) / subN, tm = (ta + tb) * 0.5;
          const ax = x0 + (x1 - x0) * ta, az = z0 + (z1 - z0) * ta;
          const bx = x0 + (x1 - x0) * tb, bz = z0 + (z1 - z0) * tb;
          const cx = x0 + (x1 - x0) * tm, cz = z0 + (z1 - z0) * tm;
          const gA = this.terrain.sampleTerrainMeshY(ax, az), gB = this.terrain.sampleTerrainMeshY(bx, bz);
          const gC = this.terrain.sampleTerrainMeshY(cx, cz);
          const sideX = 3.5*(z1-z0)/segL, sideZ = -3.5*(x1-x0)/segL;
          const left = this.terrain.sampleTerrainMeshY(cx+sideX,cz+sideZ);
          const right = this.terrain.sampleTerrainMeshY(cx-sideX,cz-sideZ);
          const botY = Math.min(gA,gB,gC,left,right)-.65;
          // 横断面只用于判定坡势，避免把 3.5 m 外的山头直接拉成墙顶。
          const reveal = Math.min(.54, .13 + .16 * Math.abs(left-right));
          const topY = (gA+gB)*.5 + reveal;
          this.barriers.push([ax,az,bx,bz,.6]);
          const yaw = Math.atan2(bx - ax, bz - az);
          const cut = new THREE.Matrix4().compose(
            new THREE.Vector3(cx, (topY + botY) * 0.5, cz),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
            new THREE.Vector3(0.56, topY - botY, segL / subN + 0.14)
          );
          cut.elements[9] = (gB-gA)*(1+.14/(segL/subN));
          rwMatrices.push(cut);
        }
      }
    }
    if (this._roadRubbleSkirtMatrices && this._roadRubbleSkirtMatrices.length) {
      for (const rm of this._roadRubbleSkirtMatrices) rwMatrices.push(rm);
    }
    if (rwMatrices.length) {
      const rwIM = new THREE.InstancedMesh(this._getFaceCulledBoxGeo('openBot10', ['py', 'px', 'nx', 'pz', 'nz']), rwMat, rwMatrices.length);
      rwMatrices.forEach((m, i) => rwIM.setMatrixAt(i, m));
      rwIM.instanceMatrix.needsUpdate = true;
      rwIM.receiveShadow = true;
      rwIM.name = 'retainingWallsInstanced';
      this.group.add(rwIM);
    }

    // 校园外圈高大防翻越围墙（2.18m 实体砖墙基 + 压顶 + 顶部 1.15m 深灰铁艺防翻越尖顶栏杆，总高 3.33m！合并柱墩与墙体，零额外 drawCall！）
    const wallMat = this._getMat('perimeterWall', { color: 0xc3bcaa, roughness: 0.88 });
    const capMat = this._getMat('perimeterCap', { color: 0x865244, roughness: 0.8 });
    // 程序化铁艺尖顶防翻越栏杆透明贴图（仅 1 张 256×128 CanvasTexture，0 额外三角面爆炸）
    const fcv = document.createElement('canvas');
    fcv.width = 256; fcv.height = 128;
    const fc = fcv.getContext('2d');
    fc.clearRect(0, 0, 256, 128);
    fc.fillStyle = '#2c333a';
    // 上下双横杆
    fc.fillRect(0, 22, 256, 10);
    fc.fillRect(0, 106, 256, 10);
    // 密集防翻越竖铁栅 + 矛尖头
    for (let x = 8; x < 256; x += 16) {
      fc.fillRect(x, 12, 4, 114);
      fc.beginPath();
      fc.moveTo(x - 2, 14); fc.lineTo(x + 2, 2); fc.lineTo(x + 6, 14);
      fc.closePath(); fc.fill();
    }
    const fenceTex = new THREE.CanvasTexture(fcv);
    fenceTex.colorSpace = THREE.SRGBColorSpace;
    fenceTex.wrapS = THREE.RepeatWrapping; fenceTex.wrapT = THREE.ClampToEdgeWrapping;
    const ironFenceMat = this._getMat('perimeterIronFence', { map: fenceTex, alphaTest: 0.45, roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide });
    const fencePlaneGeo = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI * 0.5);
    const cSite = (this.blueprints && this.blueprints.constructionSite) || null;
    const breachX = cSite && cSite.wallBreachCenter ? cSite.wallBreachCenter[0] : null;
    const breachZ = cSite && cSite.wallBreachCenter ? cSite.wallBreachCenter[1] : null;
    const breachR = cSite && cSite.wallBreachRadiusM ? cSite.wallBreachRadiusM : 0;
    const wallM = [], capM = [], ironM = [];
    for (const wg of (this.bundle.wallsAndGates || [])) {
      const pts = wg.points || [];
      for (let i = 0; i < pts.length - 1; i++) {
        const x0 = pts[i][0], z0 = pts[i][2], x1 = pts[i + 1][0], z1 = pts[i + 1][2];
        const segL = Math.hypot(x1 - x0, z1 - z0);
        if (segL < 0.2) continue;
        const subN = Math.max(1, Math.ceil(segL / 10.5));
        for (let k = 0; k < subN; k++) {
          const t0 = k / subN, t1 = (k + 1) / subN;
          const ax = x0 + (x1 - x0) * t0, az = z0 + (z1 - z0) * t0;
          const bx = x0 + (x1 - x0) * t1, bz = z0 + (z1 - z0) * t1;
          const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
          this.barriers.push([ax,az,bx,bz,.5]);
          const temporary = breachX !== null && Math.hypot(mx - breachX, mz - breachZ) < breachR;
          const ya=this.terrain.sampleTerrainMeshY(ax,az), yb=this.terrain.sampleTerrainMeshY(bx,bz);
          const span=Math.hypot(bx-ax,bz-az), subLen=span+.22;
          const baseH = temporary ? 1.25 : 2.18;
          const top = (ya+yb)*.5 + baseH;
          const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,Math.atan2(bx-ax,bz-az),0));
          const panel=(w,h,at)=>{
            const m=new THREE.Matrix4().compose(new THREE.Vector3(mx,at,mz),q,new THREE.Vector3(w,h,subLen));
            m.elements[9]=(yb-ya)*subLen/span;
            return m;
          };
          (temporary?capM:wallM).push(panel(.34,baseH+1.2,top-(baseH+1.2)*.5));
          capM.push(panel(.46,.16,top+.08));
          if (!temporary) {
            // 上部 1.15m 防翻越深灰铁艺尖顶栏杆（总围墙高度 3.33m，坚固不易翻！）
            const fm = new THREE.Matrix4().compose(new THREE.Vector3(mx, top + 0.16 + 0.575, mz), q, new THREE.Vector3(1, 1.15, subLen));
            fm.elements[9] = (yb - ya) * subLen / span;
            ironM.push(fm);
            if (k === 0 && i % 2 === 0) {
              const pH = 3.36;
              wallM.push(new THREE.Matrix4().compose(new THREE.Vector3(ax, ya + (pH - 1.1) * 0.5, az), q, new THREE.Vector3(.54, pH + 1.1, .54)));
              capM.push(new THREE.Matrix4().compose(new THREE.Vector3(ax, ya + pH + 0.09, az), q, new THREE.Vector3(.64, 0.18, .64)));
            }
          }
        }
      }
    }
    buildDormWalls(this,wallM,capM,ironM);
    for (const [arr, mat, name, geoOverride] of [
      [wallM, wallMat, 'perimeterWallsInstanced', null],
      [capM, capMat, 'perimeterWallCaps', null],
      [ironM, ironFenceMat, 'perimeterIronRailings', fencePlaneGeo],
    ]) {
      if (!arr.length) continue;
      const wGeo = geoOverride || this._getFaceCulledBoxGeo('openBot10', ['py', 'px', 'nx', 'pz', 'nz']);
      const im = new THREE.InstancedMesh(wGeo, mat, arr.length);
      arr.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.name = name;
      this.group.add(im);
    }
  }

  // 兼容占位：4 个蓝顶公交站亭已在 cat==='bus_stop' 建筑分支建设，不再重复堆叠
  _buildBusStops() {}

  _buildTreesAndLamps() {
    const clearZones = (this.kp.doorClearanceZones4m || []).map(z => ({ x: z.x, z: z.z, r: (z.radiusM || 4) + 0.8 }));
    const isClearOfObstacles = (x, z, selfBuffer) => {
      if (this.terrain.pointInOBB(x,z,665,-334,67,42,.568)) return false;
      if (this.terrain.pointInOBB(x,z,625,-310,92,48,.568)) return false;
      if (this.terrain.pointInOBB(x,z,569,-240,108,57,.537)) return false;
      // 保护教学区全套硬质大方砖广场（一教东广场、7/6/4教大庭院、7教西前坪、8教南前坪、双石梯视野）
      if (x>784 && x<833 && z>-282 && z<-154) return false;
      if (x>792 && x<868 && z>-368 && z<-274) return false;
      if (x>765 && x<812 && z>-360 && z<-302) return false;
      if (x>798 && x<936 && z>-406 && z<-388) return false;
      // 保护 585 广场主广场面（保留北侧 z=-138..-118 真实林荫花坛）
      if (x>796 && x<866 && z>-116 && z<-61) return false;
      // 保护晨曦园新增中片连片篮球场与风雨文体馆前坪、东区篮球场通道及全校所有球场围栏外侧 3.8m 净空（杜绝树冠探入铁丝网！）
      if (x>644 && x<694 && z>43 && z<129) return false;
      if (x>598 && x<702 && z>122 && z<142) return false;
      if (this.terrain.allObbs.some(b => b.cat === 'sports_ground' && b.zone === 'campus' && Math.abs(x - b.x) < b.w + b.d &&
        this.terrain.pointInOBB(x, z, b.x, b.z, b.w + 7.6, b.d + 7.6, b.rot || 0))) return false;
      // 保护露天标准游泳池、斜向配楼、泳池—轮滑场间通道与教学南停车场(890,-148.5)不被乱树侵入！
      if (x>874 && x<938 && z>-138 && z<-14) return false;
      if (x>854 && x<926 && z>-164 && z<-134) return false;
      if (x>430 && x<458 && z>24 && z<62) return false;
      if (x>226 && x<260 && z>25 && z<44) return false;
      if (x>572 && x<602 && z>52 && z<88) return false;
      // 保护南坡西侧商业大平台+U型商业楼群+肖坝路北排楼、东侧半山小区+青石坝体、满庭芳门前通路、肖坝车站站前广场、西门北停车场
      if (x>356 && x<536 && z>170 && z<304) return false;
      if (x>542 && x<628 && z>178 && z<272) return false;
      if (this.terrain.pointInOBB(x, z, 581.0, 147.0, 19.0, 36.0, -0.08)) return false;
      if (this.terrain.pointInOBB(x, z, 734.0, 175.5, 31.0, 19.0, -0.05)) return false;
      if (this.terrain.pointInOBB(x, z, 769.0, 208.5, 56.0, 22.0, -0.05)) return false;
      if (x>588 && x<754 && z>300 && z<342) return false;
      if (x>894 && x<986 && z>396 && z<446) return false;
      if (this.terrain.pointInOBB(x, z, -16, -78, 38, 21, -0.49)) return false;
      if (x>183 && x<247 && z>-152 && z<-105) return false;
      if (this.terrain.houseObbs.some(b=>b.zone==='campus' && Math.abs(x-b.x)<b.w+b.d &&
        this.terrain.pointInOBB(x,z,b.x,b.z,b.w+7,b.d+7,b.rot))) return false;
      if (this.terrain.isWater(x, z)) return false;
      if (this.terrain.pointInBuildingOBB(x, z, false)) return false;
      if (this.terrain.pointInOBB(x,z,4,-16,60,57,-.55)) return false;
      if (this.terrain.pointInOBB(x,z,558,131,30,68,-.08)) return false;
      if (this.terrain.pointInOBB(x,z,993,31,52,63,1.155)) return false;
      if (x>665 && x<796 && z>-121 && z<-49) return false;
      // 保护图书馆正面大台阶柱廊广场、青年影院正门广场、围墙拆改施工区、五八五医院与医院上方南校门闸口、南坡斜街商铺不被行道树遮挡
      if (Math.abs(x - 703.5) < 15.0 && z > -68.0 && z < -51.0) return false;
      if (Math.hypot(x - 558.5, z - 102.0) < 17.5) return false;
      if (Math.hypot(x - 541.5, z - 128.0) < 16.0) return false;
      if (z > 218.0 && z < 306.0) {
        const roadXAtZ = 517.0 + (543.8 - 517.0) * ((315.0 - z) / (315.0 - 210.3));
        if (Math.abs(x - roadXAtZ) < 15.5) return false;
      }
      if (this.blueprints && this.blueprints.cinema && Math.abs(x - this.blueprints.cinema.x) < 15.0 && Math.abs(z - this.blueprints.cinema.z) < 16.0) return false;
      if (this.blueprints && this.blueprints.constructionSite && this.blueprints.constructionSite.yardCenter && Math.hypot(x - this.blueprints.constructionSite.yardCenter[0], z - this.blueprints.constructionSite.yardCenter[1]) < 15.0) return false;
      if (this._isNearRoad(x, z, selfBuffer)) return false;
      for (const cz of clearZones) {
        if (Math.hypot(x - cz.x, z - cz.z) < cz.r + 1.2) return false;
      }
      if (this._isOnStairCorridor(x, z, 2.8)) return false;
      return true;
    };

    const treePts = [];
    // 四层高低错落“森林花园大学”乔木密林（精控校外远山杂树，总树量稳控 1,260–1,340 棵并严守 62 万三角面红线）
    const targetBroad = this.quality === 'low' ? 600 : 620;
    const targetSpire = this.quality === 'low' ? 290 : 300;
    let seed = 20261227;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    // 空间哈希网格加速 2,300+ 棵树间距去重（毫秒级完成）
    const cellSz = 7.0;
    const treeGrid = new Map();
    const hasNearTree = (x, z, minD) => {
      const cx = Math.floor(x / cellSz), cz = Math.floor(z / cellSz);
      const rC = Math.ceil(minD / cellSz);
      for (let ix = cx - rC; ix <= cx + rC; ix++) {
        for (let iz = cz - rC; iz <= cz + rC; iz++) {
          const arr = treeGrid.get(ix + ',' + iz);
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const p = arr[k];
            if ((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < minD * minD) return true;
          }
        }
      }
      return false;
    };
    const pushTree = (pt) => {
      treePts.push(pt);
      const k = Math.floor(pt.x / cellSz) + ',' + Math.floor(pt.z / cellSz);
      if (!treeGrid.has(k)) treeGrid.set(k, []);
      treeGrid.get(k).push(pt);
    };

    // 1) 主次干道浓密行道树（仅沿主干道两侧退让种植，园区支路与步行广场不密插夹道乔木，确保道路通透不遮盖路面）
    for (const r of this.bundle.roads) {
      if (r.style === 'branch' || r.style === 'plaza' || r.id === 'road_campus_teach_axis') continue;
      const pts = r.points;
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
      const total = cum[cum.length - 1];
      const sampleAt = (s) => {
        let j = 0;
        while (j < cum.length - 2 && cum[j + 1] < s) j++;
        const sl = (cum[j + 1] - cum[j]) || 1;
        const t = clamp((s - cum[j]) / sl, 0, 1);
        const bx = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, bz = pts[j][2] + (pts[j + 1][2] - pts[j][2]) * t;
        const nx = -(pts[j + 1][2] - pts[j][2]) / sl, nz = (pts[j + 1][0] - pts[j][0]) / sl;
        return { x: bx, z: bz, nx, nz };
      };
      const avenue = !r.id.startsWith('road_ext');
      // 两端沿主路保持相同树距，手机端远景和支路仍用简化密度。
      const spacing = avenue ? 11.8 : (this.quality === 'low' ? 23 : 22);
      for (let s = 10; s < total - 6; s += spacing) {
        const sp = sampleAt(s);
        for (const side of [-1, 1]) {
          // 统一保持 ≥4.4m 路缘净空与适中树冠，杜绝树冠向路心合拢形成“路上长树”观感
          const off = r.w * 0.5 + 4.4 + rand() * 1.2;
          const tx = sp.x + sp.nx * side * off, tz = sp.z + sp.nz * side * off;
          if (isClearOfObstacles(tx, tz, 3.2) && !hasNearTree(tx, tz, 7.6)) {
            const nearLake = Math.abs(tx - 240) < 170 && tz < -25 && tz > -265;
            const flowerKind = nearLake ? (rand() < 0.42 ? 1 : (rand() < 0.25 ? 2 : 0)) : (rand() < 0.14 ? 2 : (rand() < 0.08 ? 1 : 0));
            pushTree({
              x: tx, z: tz,
              scale: 1.02 + rand() * 0.30,
              hMult: 1.02 + rand() * 0.42,
              cherry: flowerKind,
              kind: 'broad',
              whitewash: avenue,
              inCampus: avenue,
            });
          }
        }
      }
    }

    // 2) 文心岛（沫若湖独立湖心岛）＋ 沫若湖环湖浓荫密林 ＋ 北侧城市绿心公园高大林海（12–19m 高耸乔木）
    const forestZones = [
      // 文心岛高大浓荫密林（精准覆盖新独立环水文心岛 X=320..486, Z=-250..-112）
      { x0: 320, x1: 486, z0: -250, z1: -112, minD: 6.4, count: this.quality === 'low' ? 105 : 138, spireRatio: 0.22, scaleBase: 1.40, hBase: 1.48, inCampus: true },
      // 北侧绿心公园山脊遮天林海
      { x0: -90, x1: 980, z0: -480, z1: -230, minD: 14.5, count: this.quality === 'low' ? 70 : 75, spireRatio: 0.27, scaleBase: 1.56, hBase: 1.60, inCampus: false },
      // 校园东西山坡与建筑间葱郁林带（消除裸地干枯感）
      { x0: -95, x1: 1030, z0: -245, z1: 260, minD: 10.6, count: this.quality === 'low' ? 195 : 210, spireRatio: 0.18, scaleBase: 1.20, hBase: 1.26, inCampus: true },
      // 南坡山脚与西校门外围绿带
      { x0: -115, x1: 980, z0: 230, z1: 410, minD: 15.0, count: this.quality === 'low' ? 28 : 30, spireRatio: 0.28, scaleBase: 1.08, hBase: 1.16, inCampus: false },
    ];
    for (const fz of forestZones) {
      // 校外街区(除北山绿心公园外)适度稀疏杂树，突出校内“森林花园大学”浓荫层次
      const campusPolyT = Array.isArray(this.bundle.campusBoundary2D) ? this.bundle.campusBoundary2D : [];
      let added = 0, tries = 0;
      while (added < fz.count && tries < fz.count * 12) {
        tries++;
        const x = fz.x0 + rand() * (fz.x1 - fz.x0);
        const z = fz.z0 + rand() * (fz.z1 - fz.z0);
        // 保护西校门卧石与前广场视野开阔
        if (Math.hypot(x-4,z+16)<30) continue;
        if (campusPolyT.length >= 3 && z > -250 && !this.terrain.pointInPoly(x, z, campusPolyT) && rand() < 0.72) continue;
        if (!isClearOfObstacles(x, z, 3.0)) continue;
        if (hasNearTree(x, z, fz.minD)) continue;
        const isSpire = rand() < fz.spireRatio;
        const flowerKind = !isSpire ? (rand() < 0.14 ? 2 : (rand() < 0.10 ? 1 : 0)) : 0;
        pushTree({
          x, z,
          scale: fz.scaleBase * (0.78 + rand() * 0.58),
          hMult: fz.hBase * (0.82 + rand() * 0.52),
          cherry: flowerKind,
          kind: isSpire ? 'spire' : 'broad',
          inCampus: fz.inCampus,
        });
        added++;
      }
    }

    // 北坡沿等高带成片，林缘用不规则树群过渡，避开道路和建筑（精控远山杂树面数，确保双端稳守 62 万三角面红线）
    const ridgeLimit = this.quality==='low' ? 24 : 24;
    let ridge=0;
    for(let i=0; i<2800 && ridge<ridgeLimit; i++){
      const x=-78+1150*rand(), z=-612+250*rand();
      const boundary=-424+32*Math.sin(x*.022)+24*Math.cos(x*.048);
      if(z>boundary || hasNearTree(x,z,8.3) || !isClearOfObstacles(x,z,3.2))continue;
      pushTree({x,z,scale:1.55+rand()*.79,hMult:1.17+rand()*.42,cherry:0,
        kind:rand()<.24?'spire':'broad'});
      ridge++;
    }

    // 兜底补齐阔叶与高耸乔木目标数
    let guard = 0;
    const totalTarget = targetBroad + targetSpire + ridge;
    while (treePts.length < totalTarget && guard < totalTarget * 6) {
      guard++;
      const x = -100 + rand() * 1140;
      const z = -470 + rand() * 860;
      if (Math.hypot(x - (-85), z - 0) < 38) continue;
      if (!isClearOfObstacles(x, z, 3.4)) continue;
      if (hasNearTree(x, z, 8.2)) continue;
      const isSpire = rand() < 0.38;
      pushTree({
        x, z,
        scale: 1.0 + rand() * 0.65,
        hMult: 1.05 + rand() * 0.55,
        cherry: !isSpire && rand() < 0.15 ? 2 : 0,
        kind: isSpire ? 'spire' : 'broad',
      });
    }

    // 教学楼前与585广场北侧标志性「金黄银杏大道」（严格校验 0 进石梯、0 进建筑/屋顶、0 占道！）
    const ginkgoPts = [
      [791, -172], [791, -186], [791, -200], [791, -228], [791, -242], [791, -256], [791, -270],
      [810, -172], [810, -186], [810, -230], [810, -244], [810, -258], [810, -272],
      [810, -124], [822, -124], [834, -124], [846, -124], [856, -124],
      [816, -131], [828, -131], [840, -131], [852, -131],
      [673, -55], [685, -55], [728, -55], [740, -55], [752, -55],
    ];
    for (const [gx, gz] of ginkgoPts) {
      if (this.terrain.isWater(gx, gz) || this.terrain.pointInBuildingOBB(gx, gz, false) || this._isNearRoad(gx, gz, 2.5) || hasNearTree(gx, gz, 5.2)) continue;
      if (this._isOnStairCorridor && this._isOnStairCorridor(gx, gz)) continue;
      if (this.terrain.houseObbs.some(b => Math.abs(gx - b.x) < b.w + b.d && this.terrain.pointInOBB(gx, gz, b.x, b.z, b.w + 5.2, b.d + 5.2, b.rot || 0))) continue;
      pushTree({ x: gx, z: gz, scale: 1.05 + 0.12 * Math.sin(gx + gz), hMult: 1.24, kind: 'broad', cherry: 0, ginkgo: true, whitewash: true, inCampus: true });
    }
    // 两侧开阔地补小乔木（已移除侵入主运动场西侧晨曦东路与教学广场的过近点位）
    const verge = [
      [570, 143], [571, 155], [571, 167], [568, 118], [531, 142], [531, 152],
    ];
    for(const [x,z] of verge){
      if(this.terrain.isWater(x,z)||this.terrain.pointInBuildingOBB(x,z,false)
        ||this._isNearRoad(x,z,2.8)||this.blocksWalk(x,z)||hasNearTree(x,z,5.6)
        ||this._isOnStairCorridor(x,z,2.8)
        ||clearZones.some(c=>Math.hypot(c.x-x,c.z-z)<c.r+1.25))continue;
      pushTree({x,z,scale:1.02+.12*Math.sin(x+z),hMult:1.12,kind:'broad',cherry:0});
    }
    // 以坡地绿带与近湖两翼为主补植，严守不侵入庭院、广场与道路
    const groves=[[82,272,-45,103,32],[268,467,-32,159,54],[458,776,-44,142,28],
      [85,262,-268,-65,38],[360,493,-226,-77,38]];
    for(const [x0,x1,z0,z1,quota] of groves){
      let count=0;
      const limit=this.quality==='low'?Math.round(quota*.52):Math.round(quota*.62);
      for(let k=0;k<quota*12 && count<limit;k++){
        const x=x0+rand()*(x1-x0),z=z0+rand()*(z1-z0);
        if(!this.terrain.pointInPoly(x,z,this.bundle.campusBoundary2D) ||
           hasNearTree(x,z,6.8) || !isClearOfObstacles(x,z,4.2) || this.blocksWalk(x,z))continue;
        if(this.terrain.houseObbs.some(b=>this.terrain.pointInOBB(x,z,b.x,b.z,b.w+10,b.d+10,b.rot)))continue;
        pushTree({x,z,scale:1.02+rand()*.32,hMult:1.12+rand()*.38,
          cherry:rand()<.19?1:0,kind:rand()<.13?'spire':'broad'});
        count++;
      }
    }
    // 迎新坡脚行道小乔木：避开南坡西侧大平台(z=192..262)、东侧进小区路口(z=248..264)及所有石梯走廊（防树长在台阶上！）
    for(let j=0;j<7;j++){
      const z=249-6.6*j;
      for(const offset of [8.6]){
        const x=535+(250-z)*.222+offset;
        const tz=z+offset*.22;
        if(hasNearTree(x,tz,5.6)||this._isNearRoad(x,tz,3.6)||this.terrain.isWater(x,tz)||
           this.terrain.pointInBuildingOBB(x,tz,false)||this.blocksWalk(x,tz)||
           this._isOnStairCorridor(x,tz,3.2))continue;
        pushTree({x,z:tz,scale:.88+.08*Math.sin(j+offset),hMult:1.15,cherry:0,kind:'broad'});
      }
    }
    // 终检清扫：严守全校所有室外石梯走廊及上下出入口零树木侵入
    for (let ti = treePts.length - 1; ti >= 0; ti--) {
      if (this._isOnStairCorridor(treePts[ti].x, treePts[ti].z, 2.6)) treePts.splice(ti, 1);
    }
    // 树干下埋地面下 0.70m（按精确渲染地面与道路高），同步写回 tp.y 彻底杜绝树冠 NaN
    // P0223、P0237、P0150：门前保持开阔，侧院按树种和距墙净距控制冠幅。
    // 以楼体局部坐标求距离，斜向宿舍同样处理。四季与树干共用调整结果。
    const zones=this.terrain.houseObbs.filter(b=>b.zone==='campus'&&b.h>5);
    const allFences=this.dormWalls.concat(this.slopeWalls);
    const dists=(x,z)=>allFences.some(w=>{
      const dx=w.bx-w.ax,dz=w.bz-w.az;
      if(Math.abs(x-w.ax)>Math.abs(dx)+1)return false;
      const t=clamp(((x-w.ax)*dx+(z-w.az)*dz)/(dx*dx+dz*dz),0,1);
      return Math.hypot(x-w.ax-t*dx,z-w.az-t*dz)<.87;
    });
    this.greenAudit={moved:0,pruned:0,courtyard:0,entrance:0,conflicts:0};
    for(const tp of treePts){
      if(dists(tp.x,tp.z)){
        for(let j=0;j<72;j++){
          const a=j*2.4,d=1.55+1.15*Math.floor(j/12),x=tp.x+Math.cos(a)*d,z=tp.z+Math.sin(a)*d;
          if(!dists(x,z)&&isClearOfObstacles(x,z,2.55)&&!this.blocksWalk(x,z)&&
             !treePts.some(o=>o!==tp&&Math.hypot(x-o.x,z-o.z)<4.2)){
            tp.x=x;tp.z=z;this.greenAudit.moved++;break;
          }
        }
        if(dists(tp.x,tp.z))this.greenAudit.conflicts++;
      }
      let min=Infinity,closest;
      for(const b of zones){
        const dx=tp.x-b.x,dz=tp.z-b.z;
        if(Math.max(Math.abs(dx),Math.abs(dz))>Math.max(b.w,b.d)+48)continue;
        const c=Math.cos(b.rot||0),s=Math.sin(b.rot||0);
        const gap=Math.hypot(Math.max(0,Math.abs(dx*c-dz*s)-b.w/2),Math.max(0,Math.abs(dx*s+dz*c)-b.d/2));
        if(gap<min){min=gap;closest=b}
      }
      if(!closest)continue;
      const entrance=this.kp.doorVestibuleCapsV2.some(p=>Math.abs(tp.x-p.x)<11 && Math.hypot(tp.x-p.x,tp.z-p.z)<10.5);
      const court=closest.cat==='dormitory'&&min<40;
      if(!entrance&&!court&&min>15)continue;
      const variation=.5+.5*Math.sin(tp.x*3.7+tp.z*1.3);
      const H=entrance?5.4+variation*1.7:Math.min(closest.h*.68+1,7.5+min*.16+variation*2.4);
      const rise=clamp(tp.hMult||1,1,1.36);
      const factor=tp.kind==='spire'?9.4*rise:4.47*rise+3.65;
      const prior=tp.scale;
      tp.scale=Math.min(tp.scale,H/factor,Math.max(.62,(min-.42)/3.6));
      if(tp.scale<prior||tp.hMult>rise)this.greenAudit.pruned++;
      if(court)this.greenAudit.courtyard++;
      if(entrance)this.greenAudit.entrance++;
      tp.hMult=rise;
    }
    this.treePositions = treePts.map(tp => {
      const gy = this.terrain.sampleTerrainMeshY(tp.x, tp.z);
      tp.y = gy;
      return { x: tp.x, z: tp.z, y: gy, scale: tp.scale, hMult: tp.hMult || 1.0, cherry: tp.cherry, ginkgo: !!tp.ginkgo, whitewash: !!tp.whitewash, inCampus: !!tp.inCampus, kind: tp.kind || 'broad' };
    });
    // 升级川南校园真实树干系统（0 新增纹理）：
    // 1) 主干道/问学路/银杏大道：下段刷白防虫 + Y 形三叉主枝分叉树干（投射阴影）+ 规整浅灰花岗岩树池石框；
    // 2) 校内坡地/文心岛大树：原木 Y 形三叉分叉树干（投射阴影）；
    // 3) 校外远山配景林：5 边锥形轻量化树干省面。
    const whitewashedPts = [], campusBranchedPts = [], farSimplePts = [];
    const campusPolyRef = Array.isArray(this.bundle.campusBoundary2D) ? this.bundle.campusBoundary2D : [];
    for (const tp of treePts) {
      if (tp.whitewash && tp.kind !== 'spire') whitewashedPts.push(tp);
      else if ((tp.inCampus || (campusPolyRef.length >= 3 && this.terrain.pointInPoly(tp.x, tp.z, campusPolyRef))) && tp.kind !== 'spire') campusBranchedPts.push(tp);
      else farSimplePts.push(tp);
    }
    const trunkVCM = this._getMat('treeTrunkBranchedVC', { color: 0xffffff, vertexColors: true, roughness: 0.93 });
    const trunkSimpleMat = this._getMat('treeTrunk', { color: 0x67503e, roughness: 0.94 });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3();
    const axisY = new THREE.Vector3(0, 1, 0);

    if (whitewashedPts.length) {
      const geoWW = branchedTrunkGeometry(true);
      const imWW = new THREE.InstancedMesh(geoWW, trunkVCM, whitewashedPts.length);
      const pitMat = this._getMat('treePitCurb', { color: 0xbcb6aa, roughness: 0.88 });
      const pitBoxes = [];
      whitewashedPts.forEach((tp, i) => {
        const hm = tp.hMult || 1.0;
        const trunkH = 4.65 * tp.scale * hm;
        p3.set(tp.x, tp.y - 0.55, tp.z);
        s3.set(0.46 * tp.scale, trunkH + 0.55, 0.46 * tp.scale);
        q.setFromAxisAngle(axisY, (i * 2.399) % (Math.PI * 2));
        m4.compose(p3, q, s3);
        imWW.setMatrixAt(i, m4);
        // 仅在校园核心主干道平缓路段放低矮石砌树池底座，兼顾近景细节与低面数
        const g1 = this.terrain.sampleTerrainMeshY(tp.x + 0.9, tp.z);
        const g2 = this.terrain.sampleTerrainMeshY(tp.x - 0.9, tp.z);
        if (pitBoxes.length < 180 && tp.x > 10 && tp.x < 910 && tp.z > -320 && tp.z < 160 && Math.abs(g1 - g2) < 0.24 && !this._isNearRoad(tp.x, tp.z, 1.5)) {
          pitBoxes.push([tp.x, Math.min(tp.y, g1, g2) - 0.05, tp.z, 1.68 * Math.min(1.18, tp.scale)]);
        }
      });
      imWW.instanceMatrix.needsUpdate = true;
      imWW.castShadow = true;
      imWW.receiveShadow = true;
      imWW.name = 'treeTrunksWhitewashedInstanced';
      this.group.add(imWW);

      if (pitBoxes.length) {
        const pitGeo = this._getFaceCulledBoxGeo('treePitNoBottom', ['py', 'px', 'nx', 'pz', 'nz']);
        const pitIM = new THREE.InstancedMesh(pitGeo, pitMat, pitBoxes.length);
        pitBoxes.forEach(([px, py, pz, pw], i) => {
          p3.set(px, py + 0.12, pz);
          s3.set(pw, 0.36, pw);
          m4.compose(p3, q.identity(), s3);
          pitIM.setMatrixAt(i, m4);
        });
        pitIM.instanceMatrix.needsUpdate = true;
        pitIM.receiveShadow = true;
        pitIM.name = 'treePitCurbsInstanced';
        this.group.add(pitIM);
      }
    }

    if (campusBranchedPts.length) {
      const geoBr = branchedTrunkGeometry(false);
      const imBr = new THREE.InstancedMesh(geoBr, trunkVCM, campusBranchedPts.length);
      campusBranchedPts.forEach((tp, i) => {
        const hm = tp.hMult || 1.0;
        const trunkH = 4.55 * tp.scale * hm;
        p3.set(tp.x, tp.y - 0.55, tp.z);
        s3.set(0.45 * tp.scale, trunkH + 0.55, 0.45 * tp.scale);
        q.setFromAxisAngle(axisY, (i * 2.13 + 0.5) % (Math.PI * 2));
        m4.compose(p3, q, s3);
        imBr.setMatrixAt(i, m4);
      });
      imBr.instanceMatrix.needsUpdate = true;
      imBr.castShadow = true;
      imBr.receiveShadow = true;
      imBr.name = 'treeTrunksCampusBranchedInstanced';
      this.group.add(imBr);
    }

    if (farSimplePts.length) {
      const trunkIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(.36,.60,1,4,1,true), trunkSimpleMat, farSimplePts.length);
      farSimplePts.forEach((tp, i) => {
        const gy = tp.y;
        const hm = tp.hMult || 1.0;
        const trunkH = (tp.kind === 'spire' ? 5.2 : 4.3) * tp.scale * hm;
        p3.set(tp.x, gy + trunkH * 0.5 - 0.35, tp.z);
        s3.set(0.43 * tp.scale, trunkH + 0.75, 0.43 * tp.scale);
        q.setFromAxisAngle(axisY, i * 2.4);
        m4.compose(p3, q, s3);
        trunkIM.setMatrixAt(i, m4);
      });
      trunkIM.instanceMatrix.needsUpdate = true;
      trunkIM.castShadow = false;
      trunkIM.name = 'treeTrunksInstanced';
      this.group.add(trunkIM);
    }

    const broadPts = treePts.filter(t => t.kind !== 'spire');
    const spirePts = treePts.filter(t => t.kind === 'spire');
    const crownGeo = crownGeometry(false), spireGeo = crownGeometry(true);
    const leaves = this.leaves = leafTexture();
    const canopyMid=new THREE.Color('#678c61');
    this.crownGeo=crownGeo;
    const palette = {
      spring: ['#5da24c', '#43893d', '#7ab559', '#f2a4be', '#f5c0d2', '#35773b'],
      summer: ['#3e6e50', '#547b45', '#688d4b', '#76924f', '#c9808f', '#356450'], // 盛夏深翠浓荫＋川南黄葛深绿＋亮粉紫薇点缀
      autumn: ['#cf8125', '#bc4824', '#dea032', '#407839', '#cc6624', '#a83820'],
      winter: ['#665f54', '#746c60', '#5b544a', '#35583a', '#6d6559', '#2e4e33'], // 冬日常青香樟穿插落叶枯枝
    };
    const seasonKeys = Object.keys(palette);
    for (const season of seasonKeys) {
      const grp = new THREE.Group();
      grp.name = 'canopySet_' + season;
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, vertexColors:true, map:leaves, alphaTest:.32, side:THREE.DoubleSide });
      const col = new THREE.Color();
      const arr = palette[season];

      if (broadPts.length) {
        const imB = new THREE.InstancedMesh(crownGeo, mat, broadPts.length);
        broadPts.forEach((tp, i) => {
          const hm = tp.hMult || 1.0;
          // 打破树木高度与冠幅雷同感：按位置稳定哈希给出更自然的冠幅宽窄、高矮与微倾变化
          const hRnd = Math.abs(Math.sin(tp.x * 12.9898 + tp.z * 78.233)) % 1;
          const rad = (2.88 + 0.56 * hRnd + 0.24 * Math.sin(i * 3.2)) * tp.scale;
          const yLift = (season === 'winter' ? 4.02 : 4.38) * hm;
          const gy = Number.isFinite(tp.y) ? tp.y : this.renderGroundY(tp.x, tp.z);
          p3.set(tp.x, gy + yLift * tp.scale, tp.z);
          s3.set(rad, rad * (0.76 + (i % 5) * 0.08 + hRnd * 0.14), rad * (0.80 + (i % 7) * 0.048));
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 1.618 + hRnd * 2.4) % (Math.PI * 2));
          m4.compose(p3, q, s3);
          imB.setMatrixAt(i, m4);
          if (tp.ginkgo) {
            // 教学楼前与585广场银杏大道：秋日满树灿金黄，盛夏清亮明翠绿带微金，春日嫩黄绿！
            col.set(season === 'autumn' ? (i % 2 === 0 ? '#f6c424' : '#ea9e16') : season === 'summer' ? (i % 3 === 0 ? '#d8ba42' : '#8fb64c') : season === 'spring' ? '#9ed458' : '#7a705e');
          } else {
            let pickIdx = Math.abs(Math.floor(2*Math.sin(tp.x*.05)+2*Math.cos(tp.z*.09)+.67*(i%4)))%4;
            if (season === 'spring' && tp.cherry === 1) pickIdx = (i % 2) + 3;
            else if (season === 'summer' && tp.cherry === 2 && i%9===0) pickIdx = 4; // 盛夏紫薇/繁花树
            else if (season === 'winter' && i % 5 === 0) pickIdx = 3; // 常青香樟
            col.set(arr[pickIdx % arr.length]);
            if (season==='summer' && pickIdx!==4) col.lerp(canopyMid,.16);
          }
          imB.setColorAt(i, col);
        });
        imB.instanceMatrix.needsUpdate = true;
        if (imB.instanceColor) imB.instanceColor.needsUpdate = true;
        imB.castShadow = true;
        imB.receiveShadow = true;
        imB.name = 'canopyBroad_' + season;
        imB.userData.isCanopyForSeason = season;
        grp.add(imB);
      }

      if (spirePts.length) {
        const imS = new THREE.InstancedMesh(spireGeo, mat, spirePts.length);
        spirePts.forEach((tp, i) => {
          const hm = tp.hMult || 1.0;
          const rad = 2.68 * tp.scale;
          const crownH = (5.2+.77*Math.sin(i*3.2)) * tp.scale * hm;
          const gy = Number.isFinite(tp.y) ? tp.y : this.renderGroundY(tp.x, tp.z);
          p3.set(tp.x, gy + 3.2 * tp.scale * hm, tp.z);
          s3.set(rad, crownH, rad);
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 2.13) % (Math.PI * 2));
          m4.compose(p3, q, s3);
          imS.setMatrixAt(i, m4);
          const pickIdx = season === 'summer' ? (i % 2 === 0 ? 0 : 5) : (season === 'autumn' ? (i % 3 === 0 ? 0 : 3) : (season === 'winter' ? 3 : 1));
          col.set(arr[pickIdx % arr.length]);
          if (season==='summer' && pickIdx!==4) col.lerp(canopyMid,.16);
          imS.setColorAt(i, col);
        });
        imS.instanceMatrix.needsUpdate = true;
        if (imS.instanceColor) imS.instanceColor.needsUpdate = true;
        imS.castShadow = true;
        imS.receiveShadow = true;
        imS.name = 'canopySpire_' + season;
        imS.userData.isCanopyForSeason = season;
        grp.add(imS);
      }

      grp.visible = (season === 'summer');
      this.group.add(grp);
      this.canopySets[season] = grp;
    }

    // 路灯（避开道路中线、房建 OBB、门前 4m 净空、门斗台阶与大台阶区域、施工区，下埋地面下 0.85m）
    const cSiteRef = (this.blueprints && this.blueprints.constructionSite) || null;
    const isNearStairOrVestibule = (lx, lz) => {
      for (const s of (this.stairStepsAudit || [])) {
        if (Math.abs(lx - s.cx) < (s.w || 4) * 0.5 + 2.2 && Math.abs(lz - s.cz) < (s.depth || 2) * 0.5 + 2.2) return true;
      }
      for (const s of (this.landingSlabsAudit || [])) {
        if (Math.abs(lx - s.cx) < (s.w || 4) * 0.5 + 2.2 && Math.abs(lz - s.cz) < (s.depth || 2) * 0.5 + 2.2) return true;
      }
      // 图书馆正面大台阶与五八五医院/南校门卡口专属净空保护（防任何路灯落在大台阶或医院招牌正前方）
      if (Math.abs(lx - 703.5) < 7.5 && lz > -65.5 && lz < -53.0) return true;
      if (Math.hypot(lx - 549.0, lz - 128.0) < 9.5 || Math.hypot(lx - 558.5, lz - 102.0) < 10.5) return true;
      if (cSiteRef && cSiteRef.yardCenter && Math.hypot(lx - cSiteRef.yardCenter[0], lz - cSiteRef.yardCenter[1]) < 12) return true;
      return false;
    };
    const lampPts = [];
    for (const r of this.bundle.roads) {
      if (r.style === 'branch' || r.style === 'plaza') continue;
      const pts = r.points;
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
      const total = cum[cum.length - 1];
      let idxK = 0;
      for (let s = 16; s < total - 6; s += 34, idxK++) {
        let j = 0;
        while (j < cum.length - 2 && cum[j + 1] < s) j++;
        const sl = (cum[j + 1] - cum[j]) || 1;
        const t = clamp((s - cum[j]) / sl, 0, 1);
        const bx = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, bz = pts[j][2] + (pts[j + 1][2] - pts[j][2]) * t;
        const nx = -(pts[j + 1][2] - pts[j][2]) / sl, nz = (pts[j + 1][0] - pts[j][0]) / sl;
        const side = (idxK % 2 === 0) ? 1 : -1;
        const off = r.id === 'road_campus_lishi' ? (bz > 35 ? 7.15 : (r.w * 0.5 + 2.15)) : (r.w * 0.5 + 1.15);
        const lx = bx + nx * side * off, lz = bz + nz * side * off;
        if (this.terrain.isWater(lx, lz)) continue;
        if (this.terrain.pointInBuildingOBB(lx, lz, true)) continue;
        if (this._isNearRoad(lx, lz, 0.35)) continue;
        if (isNearStairOrVestibule(lx, lz)||dists(lx,lz)) continue;
        let nearDoor = false;
        for (const cz of clearZones) if (Math.hypot(lx - cz.x, lz - cz.z) < cz.r + 0.5) { nearDoor = true; break; }
        if (nearDoor) continue;
        if (lampPts.some(p => Math.hypot(p.x - lx, p.z - lz) < 14)) continue;
        lampPts.push({ x: lx, z: lz });
      }
    }
    this.lampPositions = lampPts;
    const poleMat = this._getMat('lampPole', { color: 0x4a5054, roughness: 0.5, metalness: 0.4 });
    const poleIM = new THREE.InstancedMesh(this._getTrunkGeo(), poleMat, lampPts.length);
    const headIM = new THREE.InstancedMesh(this.geoPool.unitBox, this._getMat('lampHead', { color: 0xfff1c9, emissive: 0xffd980, emissiveIntensity: 0.35 }), lampPts.length);
    lampPts.forEach((lp, i) => {
      const g = this.renderGroundY(lp.x, lp.z);
      lp.y = g;
      // 杆中心 lp.y + 2.5，高 6.7 → 底端 lp.y-0.85 深埋，顶端 lp.y+5.85 接灯头
      p3.set(lp.x, g + 2.5, lp.z); s3.set(0.15, 6.7, 0.15);
      m4.compose(p3, q.identity(), s3); poleIM.setMatrixAt(i, m4);
      p3.set(lp.x, g + 5.92, lp.z); s3.set(0.52, 0.24, 0.86);
      m4.compose(p3, q.identity(), s3); headIM.setMatrixAt(i, m4);
    });
    poleIM.instanceMatrix.needsUpdate = true; headIM.instanceMatrix.needsUpdate = true;
    poleIM.name = 'streetLampPoles'; headIM.name = 'streetLampHeads';
    this.group.add(poleIM); this.group.add(headIM);
  }

  _getFaceCulledBoxGeo(key, dirs, scaleArr) {
    this._fcBoxGeos = this._fcBoxGeos || new Map();
    if (this._fcBoxGeos.has(key)) return this._fcBoxGeos.get(key);
    const src = new THREE.BoxGeometry(1, 1, 1);
    const p = src.attributes.position, n = src.attributes.normal, uv = src.attributes.uv, idx = src.index;
    const pos = [], norm = [], uvs = [];
    for (let t = 0; t < idx.count; t += 3) {
      const i0 = idx.getX(t);
      const nx = n.getX(i0), ny = n.getY(i0), nz = n.getZ(i0);
      let tag = '';
      if (ny > 0.5) tag = 'py'; else if (ny < -0.5) tag = 'ny';
      else if (nx > 0.5) tag = 'px'; else if (nx < -0.5) tag = 'nx';
      else if (nz > 0.5) tag = 'pz'; else tag = 'nz';
      if (!dirs.includes(tag)) continue;
      for (const k of [0, 1, 2]) {
        const vi = idx.getX(t + k);
        pos.push(p.getX(vi), p.getY(vi), p.getZ(vi));
        norm.push(nx, ny, nz);
        uvs.push(uv.getX(vi), uv.getY(vi));
      }
    }
    src.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    if (scaleArr) geo.scale(scaleArr[0], scaleArr[1], scaleArr[2]);
    this._fcBoxGeos.set(key, geo);
    return geo;
  }

  _getTrunkGeo() {
    if (!this._trunkGeoCache) this._trunkGeoCache = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1, true);
    return this._trunkGeoCache;
  }

  _buildStoryRouteLines() {
    const prevVis = {};
    for (const [k, rg] of Object.entries(this.routeGroups || {})) {
      if (rg && rg.group) { prevVis[k] = !!rg.group.visible; this.group.remove(rg.group); }
    }
    this.routeGroups = {};
    this.goldRouteAudit = [];
    const srcRoutes = (this.storyRoutesData && this.storyRoutesData.routes) || [];
    const goldMat = new THREE.MeshBasicMaterial({ color: 0xe8a012, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff0a8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 });
    for (const r of srcRoutes) {
      const rawPts = r.points || r.path || [];
      if (rawPts.length < 2) continue;
      // 抽稀到 ≤5m 间距计算精确 surfaceY，避免 2238 点造成大量面片
      const pts = [];
      let lastX = rawPts[0][0], lastZ = rawPts[0][2];
      pts.push([lastX, lastZ]);
      for (let i = 1; i < rawPts.length; i++) {
        const x = rawPts[i][0], z = rawPts[i][2];
        if (Math.hypot(x - lastX, z - lastZ) >= 3.6 || i === rawPts.length - 1) {
          pts.push([x, z]); lastX = x; lastZ = z;
        }
      }
      const posGold = [], posCore = [];
      let minH = Infinity, maxH = -Infinity, obbHits = 0, waterHits = 0;
      const pushSeg = (arr, p0, p1, w, liftExtra = 0) => {
        const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
        const l = Math.hypot(dx, dz) || 1;
        const nx = -dz / l * w * 0.5, nz = dx / l * w * 0.5;
        const ax0 = p0[0] + nx, az0 = p0[1] + nz, bx0 = p0[0] - nx, bz0 = p0[1] - nz;
        const cx0 = p1[0] + nx, cz0 = p1[1] + nz, dx0 = p1[0] - nx, dz0 = p1[1] - nz;
        const hAdd = 0.65 + liftExtra;
        const a = [ax0, this.surfaceYAt(ax0, az0) + hAdd, az0];
        const b = [bx0, this.surfaceYAt(bx0, bz0) + hAdd, bz0];
        const c = [cx0, this.surfaceYAt(cx0, cz0) + hAdd, cz0];
        const d = [dx0, this.surfaceYAt(dx0, dz0) + hAdd, dz0];
        arr.push(...a, ...b, ...c, ...b, ...d, ...c);
      };
      for (let i = 0; i < pts.length - 1; i++) {
        const x0 = pts[i][0], z0 = pts[i][1], x1 = pts[i + 1][0], z1 = pts[i + 1][1];
        // 逐 2m 内插精确贴路，确保整段高度在 0.45~0.85m
        const segLen = Math.hypot(x1 - x0, z1 - z0);
        const subN = Math.max(1, Math.ceil(segLen / 2.0));
        for (let k = 0; k < subN; k++) {
          const ta = k / subN, tb = (k + 1) / subN;
          const ax = x0 + (x1 - x0) * ta, az = z0 + (z1 - z0) * ta;
          const bx = x0 + (x1 - x0) * tb, bz = z0 + (z1 - z0) * tb;
          const ay = this.surfaceYAt(ax, az) + 0.65, by = this.surfaceYAt(bx, bz) + 0.65;
          pushSeg(posGold, [ax, az, ay], [bx, bz, by], 2.0);
          pushSeg(posCore, [ax, az, ay], [bx, bz, by], 0.45, 0.015);
          for (const [px, pz, py] of [[ax, az, ay], [bx, bz, by]]) {
            const h = py - this.surfaceYAt(px, pz);
            minH = Math.min(minH, h); maxH = Math.max(maxH, h);
          }
        }
      }
      for (const p of pts) {
        const hb = this.terrain.pointInBuildingOBB(p[0], p[1], true);
        if (hb && hb.cat !== 'gate') obbHits++;
        if (this.terrain.isWater(p[0], p[1])) waterHits++;
      }
      const gGold = new THREE.BufferGeometry();
      gGold.setAttribute('position', new THREE.Float32BufferAttribute(posGold, 3));
      const gCore = new THREE.BufferGeometry();
      gCore.setAttribute('position', new THREE.Float32BufferAttribute(posCore, 3));
      const grp = new THREE.Group();
      grp.name = 'goldRoute_' + r.id;
      const m1 = new THREE.Mesh(gGold, goldMat);
      const m2 = new THREE.Mesh(gCore, coreMat);
      grp.add(m1, m2);
      grp.visible = prevVis[r.id] !== undefined ? prevVis[r.id] : false;
      this.group.add(grp);

      // 导览平滑曲线（相机轨迹高于地面，curve 用 3D 点）
      const curvePts = pts.filter((_, idx) => idx % 3 === 0).map(p => new THREE.Vector3(p[0], this.surfaceYAt(p[0], p[1]) + 1.2, p[1]));
      const curve = new THREE.CatmullRomCurve3(curvePts, false, 'centripetal');
      this.routeGroups[r.id] = { group: grp, curve, name: r.name || r.id };
      this.goldRouteAudit.push({ id: r.id, pointCount: pts.length, minAboveSurfaceM: Number(minH.toFixed(3)), maxAboveSurfaceM: Number(maxH.toFixed(3)), nonExemptOBBHits: obbHits, waterHits });
    }
  }

  _buildSeasonCanopiesAndSnow() {
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf7fafd, roughness: 0.92, metalness: 0.0 });
    const snowRoot = new THREE.Group();
    snowRoot.name = 'winterSnowOverlayGroup';
    snowRoot.userData.isSnowRoot = true;
    snowRoot.visible = false;
    this.group.add(snowRoot);
    this.snowRoot = snowRoot;

    const boxItems = this.snowItems.filter(it => it.type === 'box');
    const prismItems = this.snowItems.filter(it => it.type === 'prism');
    if (boxItems.length) {
      const im = new THREE.InstancedMesh(this.geoPool.unitBox, snowMat, boxItems.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      boxItems.forEach((it, i) => {
        e.set(0, it.rotY || 0, 0); q.setFromEuler(e);
        m4.compose(new THREE.Vector3(it.wx, it.wy, it.wz), q, new THREE.Vector3(it.sx, it.sy, it.sz));
        im.setMatrixAt(i, m4);
      });
      im.instanceMatrix.needsUpdate = true;
      im.userData.isSnow = true;
      im.name = 'roofAndFlatSnowIM';
      snowRoot.add(im);
    }
    if (prismItems.length) {
      const im = new THREE.InstancedMesh(this.geoPool.roofPrism, snowMat, prismItems.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      prismItems.forEach((it, i) => {
        e.set(0, it.rotY || 0, 0); q.setFromEuler(e);
        m4.compose(new THREE.Vector3(it.wx, it.wy, it.wz), q, new THREE.Vector3(it.sx, it.sy, it.sz));
        im.setMatrixAt(i, m4);
      });
      im.instanceMatrix.needsUpdate = true;
      im.userData.isSnow = true;
      im.name = 'gableRoofSnowPrismIM';
      snowRoot.add(im);
    }
    // 冬季冠顶积雪直接附着在向上的叶面，避免独立雪帽悬空。
    const low=this.quality==='low';
    this.snowParticles=this._makePrecipGroup('snow',low?500:1100,0xf6faff,.085);
    this.snowParticles.userData.isSnow=true;
    this.snowParticles.visible=true;
    snowRoot.add(this.snowParticles);
    this.rainGroup=this._makePrecipGroup('rain',low?850:1800,0xc7dbf0);
    this.petalGroup=this._makePrecipGroup('petal',low?200:400,0xffbace,.13);
    this.autumnLeafGroup=this._makePrecipGroup('autumnLeaf',low?200:420,0xe8a634,.15);
    this.group.add(this.rainGroup,this.petalGroup,this.autumnLeafGroup);
  }

  _makePrecipGroup(kind, count, color, size) {
    const rain=kind==='rain', stride=rain?6:3;
    const arr=new Float32Array(count*stride);
    for(let i=0;i<arr.length;i+=stride){
      arr[i]=(Math.random()-.5)*90;
      arr[i+1]=(Math.random()-.5)*46;
      arr[i+2]=(Math.random()-.5)*90;
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(arr,3).setUsage(THREE.DynamicDrawUsage));
    const opt={color,transparent:true,depthWrite:false,toneMapped:false};
    const p=rain ? new THREE.LineSegments(g,new THREE.LineBasicMaterial({...opt,opacity:.33}))
      : new THREE.Points(g,new THREE.PointsMaterial({...opt,size,opacity:.82}));
    p.frustumCulled=false;
    p.name=kind+'Particles';
    p.visible=false;
    return p;
  }

  setWeather(w) {
    const activeCanopy = (w === 'storm') ? 'summer' : w;
    for (const s of ['spring', 'summer', 'autumn', 'winter']) {
      if (this.canopySets[s]) this.canopySets[s].visible = (s === activeCanopy);
    }
    if (this.snowRoot) this.snowRoot.visible = (w === 'winter');
    if (this.rainGroup) this.rainGroup.visible = (w === 'storm');
    if (this.petalGroup) this.petalGroup.visible = (w === 'spring');
    if (this.autumnLeafGroup) this.autumnLeafGroup.visible = (w === 'autumn');
    this.currentWeather = w;
  }

  updateWeatherParticles(dt, eye) {
    const rain=this.currentWeather==='storm', snow=this.currentWeather==='winter', autumn=this.currentWeather==='autumn';
    const p=rain?this.rainGroup:snow?this.snowParticles:autumn?this.autumnLeafGroup:this.currentWeather==='spring'?this.petalGroup:null;
    if(!p)return;
    // 粒子以世界坐标运动，视点变化时仅循环移入视野边缘，俯瞰时淡出。
    const fade=1-THREE.MathUtils.smoothstep(eye.y,55,140);
    p.material.opacity=fade*(rain ? .35 : .85);
    if(fade===0)return;
    const attr=p.geometry.attributes.position, a=attr.array;
    const wrap=(v,c,n)=>v-n*Math.round((v-c)/n);
    for(let i=0;i<a.length;i+=rain?6:3){
      const x=a[i]=wrap(a[i]+dt*(rain?4.3:snow ? .72 : autumn ? 1.48 : 1.12),eye.x,90);
      const y=a[i+1]=wrap(a[i+1]-dt*(rain?22:snow?1.6:autumn?1.35:1.08),eye.y,46);
      const z=a[i+2]=wrap(a[i+2]+(rain?0:(autumn?.92:.57)*Math.sin(y+i)*dt),eye.z,90);
      if(rain){
        const len=Math.min(.72,.026*Math.hypot(x-eye.x,y-eye.y,z-eye.z));
        a[i+3]=x-len*.195; a[i+4]=y+len; a[i+5]=z;
      }
    }
    attr.needsUpdate=true;
  }

  // 年代外观联动（2011–2014 昔日母校 / 2026 今貌）：S04 蓝色轮滑场显隐、看台座椅配色与建筑立面暖色
  setEraVisual(eraYear) {
    const is2014 = String(eraYear) === '2014';
    this.era = is2014 ? '2014' : '2026';
    if (this.s04Group) this.s04Group.visible = !is2014;
    if (this.s04Era2014Group) this.s04Era2014Group.visible = is2014;
    const warmTarget = new THREE.Color('#d8b48a');
    for (const m of this.eraTintMaterials) {
      m.color.set(m.userData.baseColorHex);
      if (is2014) m.color.lerp(warmTarget, 0.3);
    }
    if (this.mainStandSeatIM) {
      const colors = (this.blueprints.sports && this.blueprints.sports.standSeatColors2026) || ['#D94F3D', '#F2B33D', '#3E8BC2', '#4BA86E'];
      const col2014 = new THREE.Color((this.blueprints.sports && this.blueprints.sports.standSeatColor2014) || '#B8A88E');
      const tmp = new THREE.Color();
      for (let i = 0; i < this.mainStandSeatIM.count; i++) {
        if (is2014) tmp.copy(col2014);
        else tmp.set(colors[this.mainStandSeatIM.userData.zones[i] % colors.length]);
        this.mainStandSeatIM.setColorAt(i, tmp);
      }
      if (this.mainStandSeatIM.instanceColor) this.mainStandSeatIM.instanceColor.needsUpdate = true;
    }
    return {
      era: this.era,
      s04BlueRinkVisible: !!(this.s04Group && this.s04Group.visible),
      s04GrassVisible: !!(this.s04Era2014Group && this.s04Era2014Group.visible),
    };
  }

  auditTreesAndLamps() {
    const clearZones = (this.kp.doorClearanceZones4m || []).map(z => ({ x: z.x, z: z.z, r: (z.radiusM || 4) }));
    const checkOne = (x, z) => {
      if (this.terrain.pointInBuildingOBB(x, z, true)) return true;
      for (const seg of this.roadSegments2D) {
        const dx = seg.x1 - seg.x0, dz = seg.z1 - seg.z0;
        const l2 = dx * dx + dz * dz || 1;
        const t = clamp(((x - seg.x0) * dx + (z - seg.z0) * dz) / l2, 0, 1);
        if (Math.hypot(x - (seg.x0 + t * dx), z - (seg.z0 + t * dz)) < seg.halfW + 0.15) return true;
      }
      for (const cz of clearZones) {
        if (Math.hypot(x - cz.x, z - cz.z) < cz.r) return true;
      }
      return false;
    };
    let treeViolations = 0, lampViolations = 0;
    for (const t of this.treePositions) if (checkOne(t.x, t.z)) treeViolations++;
    for (const l of this.lampPositions) if (checkOne(l.x, l.z)) lampViolations++;
    return { treeViolations, lampViolations, totalViolations: treeViolations + lampViolations, treeCount: this.treePositions.length, lampCount: this.lampPositions.length };
  }

  auditTreeCanopies() {
    let checked = 0, nanCount = 0, minY = Infinity, maxY = -Infinity;
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (const season of ['spring', 'summer', 'autumn', 'winter']) {
      const grp = this.canopySets[season];
      if (!grp || !grp.children.length) continue;
      for (const im of grp.children) {
        if (!im.isInstancedMesh) continue;
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, m);
          m.decompose(p, q, s);
          checked++;
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) nanCount++;
          else { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
        }
      }
    }
    return {
      treeCount: this.treePositions.length,
      checkedMatrices: checked,
      nanCount,
      minY: Number((minY === Infinity ? 0 : minY).toFixed(2)),
      maxY: Number((maxY === -Infinity ? 0 : maxY).toFixed(2)),
      passed: this.treePositions.length >= 1200 && checked === this.treePositions.length * 4 && nanCount === 0,
    };
  }

  auditBuildingPads() {
    let floating = 0, buried = 0, maxAbsDiff = 0;
    let meshCoreCutCount = 0, meshMaxCoreCutM = 0, meshFloatingBelowSkirtCount = 0;
    const fails = [], meshCutFails = [];
    for (const b of this.bundle.buildings) {
      const hw = b.w * 0.5, hd = b.d * 0.5;
      const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
      const co = Math.cos(b.rot || 0), si = Math.sin(b.rot || 0);
      const padTopRef = (b._renderTopY !== undefined ? b._renderTopY : b.baseRelY);
      const diffs = [];
      for (const [u, v] of corners) {
        const wx = b.x + u * co + v * si;
        const wz = b.z - u * si + v * co;
        const gy = this.terrain.sampleOfficialY(wx, wz);
        diffs.push(padTopRef - gy);
      }
      const maxDiff = Math.max(...diffs.map(Math.abs));
      maxAbsDiff = Math.max(maxAbsDiff, maxDiff);
      if (diffs.some(d => d > 0.05)) { floating++; fails.push({ id: b.id, type: 'floating', diffs }); }
      if (diffs.some(d => d < -0.05)) { buried++; fails.push({ id: b.id, type: 'buried', diffs }); }

      // v9.6 新增硬断言：直接核查实际 10m 渲染地形网格在非豁免实体楼 70% 楼心内切入高度 & 建筑裙边底悬空
      if (!EXEMPT_CATS.has(b.cat) && b.cat !== 'gate' && b.cat !== 'monument') {
        let coreCut = -Infinity, minEdgeMesh = Infinity;
        for (let iu = -2; iu <= 2; iu++) {
          for (let iv = -2; iv <= 2; iv++) {
            const u7 = (iu / 2) * hw * 0.7, v7 = (iv / 2) * hd * 0.7;
            const my7 = this.terrain.sampleTerrainMeshY(b.x + u7 * co + v7 * si, b.z - u7 * si + v7 * co);
            if (my7 - padTopRef > coreCut) coreCut = my7 - padTopRef;
          }
        }
        for (const [u, v] of corners) {
          const myE = this.terrain.sampleTerrainMeshY(b.x + u * co + v * si, b.z - u * si + v * co);
          if (myE < minEdgeMesh) minEdgeMesh = myE;
        }
        if (coreCut > meshMaxCoreCutM) meshMaxCoreCutM = coreCut;
        if (coreCut > 0.50) {
          meshCoreCutCount++;
          meshCutFails.push({ id: b.id, coreCutM: Number(coreCut.toFixed(3)) });
        }
        const skirtDrop = b._skirtDrop || Math.max(1.2, (b.foundationDropM || 0.8) + 0.6);
        if ((padTopRef - skirtDrop) - minEdgeMesh > 0.08) meshFloatingBelowSkirtCount++;
      }
    }
    const minDrop = Math.min(...this.bundle.buildings.map(b => b.foundationDropM || 0));
    return {
      totalBuildings: this.bundle.buildings.length,
      fourCornerFloatingCount: floating,
      fourCornerBuriedCount: buried,
      maxCornerAbsDiffM: Number(maxAbsDiff.toFixed(5)),
      minFoundationDropM: minDrop,
      meshCoreCutCount,
      meshMaxCoreCutM: Number(meshMaxCoreCutM.toFixed(3)),
      meshFloatingBelowSkirtCount,
      meshCutFails: meshCutFails.slice(0, 6),
      fails: fails.slice(0, 5),
    };
  }

  // 台阶下扎与活埋自检：基于最终渲染表面（地形渲染三角面 + 道路面），并验证下扎 ≥0.22m 与侧护墙零俯仰斜杆
  _footprintMinMaxG(cx, cz, w, depth, rot, nSub = 4) {
    const co = Math.cos(rot || 0), si = Math.sin(rot || 0);
    let minG = Infinity, maxG = -Infinity;
    for (let i = 0; i <= nSub; i++) {
      const u = -w * 0.5 + (w * i) / nSub;
      for (let j = 0; j <= nSub; j++) {
        const v = -depth * 0.5 + (depth * j) / nSub;
        const wx = cx + u * co + v * si, wz = cz - u * si + v * co;
        const g = this.renderGroundY(wx, wz);
        if (g < minG) minG = g;
        if (g > maxG) maxG = g;
      }
    }
    return { minG, maxG, gC: this.renderGroundY(cx, cz) };
  }

  auditStairSteps() {
    let floating = 0, buriedTop = 0, notEmbedded022 = 0;
    let minEmbed = Infinity, minAboveCenter = Infinity;
    const fails = [];
    // 拱桥桥面板由桥台与拱肋支承（非落地踏步），单列计数；台阶踏步、过渡石板、桥端垫石逐一验证下扎 ≥0.22m
    const stairItems = this.stairStepsAudit.filter(s => s.kind !== 'lake_bridge_deck');
    const bridgeDeckCount = this.stairStepsAudit.length - stairItems.length;
    for (const s of stairItems) {
      const co = Math.cos(s.rot), si = Math.sin(s.rot);
      const hw = s.w * 0.5, hd = s.depth * 0.5;
      const minG = this._footprintMinMaxG(s.cx, s.cz, s.w, s.depth, s.rot, 6).minG;
      const gC = this.renderGroundY(s.cx, s.cz);
      const embedDepth = minG - s.botY;
      minEmbed = Math.min(minEmbed, embedDepth);
      minAboveCenter = Math.min(minAboveCenter, s.topY - gC);
      if (s.botY > minG + 0.001) floating++;
      if (embedDepth < 0.22) notEmbedded022++;
      if (s.topY <= gC + 0.01) buriedTop++;
      if (embedDepth < 0.22 || s.topY <= gC + 0.01) {
        if (fails.length < 6) fails.push({ kind: s.kind, cx: Number(s.cx.toFixed(1)), cz: Number(s.cz.toFixed(1)), embedDepth: Number(embedDepth.toFixed(3)), topAboveCenter: Number((s.topY - gC).toFixed(3)) });
      }
    }
    // 斜杆检测：检查侧护墙与栏杆矩阵四元数的 X/Z 分量（竖直放置 Euler(0,yaw,0) 的 x,z 严格为 0）
    let slopedRailCount = 0;
    const allRailM = this.railMatrices.concat(this.stringerMatrices);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (const m of allRailM) {
      m.decompose(p, q, sc);
      if (Math.abs(q.x) > 1e-3 || Math.abs(q.z) > 1e-3) slopedRailCount++;
    }
    let cheekEmbedFail = 0;
    for (const c of this.cheekWallsAudit) {
      const gMin = this._footprintMinMaxG(c.cx, c.cz, c.w || 0.32, c.depth || 1, c.rot || 0, 6).minG;
      if (c.botY > gMin - 0.2) cheekEmbedFail++;
    }
    return {
      stepCount: stairItems.length,
      bridgeDeckSegmentCountExcludedFromGroundStairAudit: bridgeDeckCount,
      floatingSteps: floating,
      fullyBuriedTreads: buriedTop,
      notEmbedded022Count: notEmbedded022,
      minEmbedDepthM: Number((minEmbed === Infinity ? 0 : minEmbed).toFixed(4)),
      minTopAboveCenterM: Number((minAboveCenter === Infinity ? 0 : minAboveCenter).toFixed(4)),
      cheekWallsCount: this.cheekWallsAudit.length,
      cheekWallEmbedFailCount: cheekEmbedFail,
      landingSlabCount: this.landingSlabsAudit.length,
      slopedRailCount,
      fails,
    };
  }
}

function lerpNum(a, b, t) { return a + (b - a) * t; }

function mergeNonIndexedGeometries(geos) {
  const pos = [], uv = [];
  for (const g of geos) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
    if (g.attributes.uv) {
      const u = g.attributes.uv;
      for (let i = 0; i < u.count; i++) uv.push(u.getX(i), u.getY(i));
    } else {
      for (let i = 0; i < p.count; i++) uv.push(0, 0);
    }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.computeVertexNormals();
  return out;
}
