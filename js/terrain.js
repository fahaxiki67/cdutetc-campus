// 平场高密 DEM 地形（渲染网格绑定非豁免 pad 水平面、2.5m 缓冲裙边与门斗 6m 高程柔和压平）
import * as THREE from 'three';

export const EXEMPT_CATS = new Set(['open_paved', 'sports_ground', 'parking', 'corridor', 'bus_stop']);

function smoothstep01(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export class GradedTerrain {
  constructor(gradedObj, bundle, doorPads = []) {
    this.g = gradedObj;
    this.bundle = bundle;
    this.baseElevationM = gradedObj.baseElevationM;
    this.minX = gradedObj.minX;
    this.maxX = gradedObj.maxX;
    this.minZ = gradedObj.minZ;
    this.maxZ = gradedObj.maxZ;
    this.stepM = gradedObj.stepM;
    this.nx = gradedObj.nx;
    this.nz = gradedObj.nz;
    this.elev = gradedObj.elevations;
    this.waterBodies = gradedObj.waterBodies || [];
    this.pads = gradedObj.pads || [];
    this.houseObbs = bundle.buildings.filter(b => !EXEMPT_CATS.has(b.cat));
    this.allObbs = bundle.buildings;
    this.doorPads = (doorPads || []).map(d => ({ x: d.x, z: d.z, padRelY: d.padRelY }));

    this.padBuckets = new Map();
    this.nonExPadBuckets = new Map();
    this.bidToCat = new Map(bundle.buildings.map(b => [b.id, b.cat]));
    for (const p of this.pads) {
      const r = Math.hypot(p.w, p.d) * 0.5 + 3.5;
      const bx0 = Math.floor((p.x - r) / 50), bx1 = Math.floor((p.x + r) / 50);
      const bz0 = Math.floor((p.z - r) / 50), bz1 = Math.floor((p.z + r) / 50);
      const ex = this._isExemptPad(p);
      for (let bx = bx0; bx <= bx1; bx++) {
        for (let bz = bz0; bz <= bz1; bz++) {
          const k = bx + ',' + bz;
          if (!this.padBuckets.has(k)) this.padBuckets.set(k, []);
          this.padBuckets.get(k).push(p);
          if (!ex) {
            if (!this.nonExPadBuckets.has(k)) this.nonExPadBuckets.set(k, []);
            this.nonExPadBuckets.get(k).push(p);
          }
        }
      }
    }
    this.doorPadBuckets = new Map();
    for (const dp of this.doorPads) {
      const bx0 = Math.floor((dp.x - 12) / 20), bx1 = Math.floor((dp.x + 12) / 20);
      const bz0 = Math.floor((dp.z - 12) / 20), bz1 = Math.floor((dp.z + 12) / 20);
      for (let bx = bx0; bx <= bx1; bx++) {
        for (let bz = bz0; bz <= bz1; bz++) {
          const k = bx + ',' + bz;
          if (!this.doorPadBuckets.has(k)) this.doorPadBuckets.set(k, []);
          this.doorPadBuckets.get(k).push(dp);
        }
      }
    }
    // 预计算非大渡河多边形包围盒加速岸线判断
    this._lakeWaterList = this.waterBodies.filter(wb => wb.id !== 'water_dadu_river' && Array.isArray(wb.polygonXZ) && wb.polygonXZ.length >= 3)
      .map(wb => {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const q of wb.polygonXZ) {
          if (q[0] < minX) minX = q[0]; if (q[0] > maxX) maxX = q[0];
          if (q[1] < minZ) minZ = q[1]; if (q[1] > maxZ) maxZ = q[1];
        }
        return { wb, minX: minX - 9, maxX: maxX + 9, minZ: minZ - 9, maxZ: maxZ + 9 };
      });

    this.group = new THREE.Group();
    this.group.name = 'gradedTerrainGroup';
    this.waterMeshes = [];
    this._buildTerrainMesh();
    this._buildWaterBodies();
  }

  // 与阶段 A 离线采样器同优先级（保持不变，确保 pad 四角精确等于 padRelY）
  sampleOfficialY(x, z) {
    const k = Math.floor(x / 50) + ',' + Math.floor(z / 50);
    const cand = this.padBuckets.get(k);
    if (cand) {
      let best = null, bestScore = Infinity;
      for (const p of cand) {
        if (this.pointInOBB(x, z, p.x, p.z, p.w, p.d, p.rot || 0)) {
          const isEx = this._isExemptPad(p) ? 1 : 0;
          const dCenter = Math.hypot(x - p.x, z - p.z);
          const score = isEx * 1e7 - p.padRelY * 100 + dCenter * 0.001;
          if (score < bestScore) { bestScore = score; best = p; }
        }
      }
      if (best) return best.padRelY;
    }
    for (const wb of this.waterBodies) {
      if (this.pointInPoly(x, z, wb.polygonXZ || [])) return wb.waterRelY;
    }
    return this.sampleGridY(x, z);
  }

  _isExemptPad(p) {
    const cat = (this.bidToCat && this.bidToCat.get(p.id)) || p.category;
    return EXEMPT_CATS.has(cat) || p.id === 'bld_corridor_lib_west';
  }

  // 门斗中心 6m 内道路/地形柔和贴合：4.2m 内核区不高于 padRelY-0.26（远低于门槛 +0.04），4.2–8.5m 平滑过渡
  applyDoorApron(x, z, y) {
    const k = Math.floor(x / 20) + ',' + Math.floor(z / 20);
    const cand = this.doorPadBuckets.get(k);
    if (!cand) return y;
    let out = y;
    for (const dp of cand) {
      const dx = x - dp.x, dz = z - dp.z;
      if (Math.abs(dx) > 8.5 || Math.abs(dz) > 8.5) continue;
      const d = Math.hypot(dx, dz);
      if (d < 8.5) {
        const s = smoothstep01((d - 4.2) / 4.3);
        const target = Math.min(out, dp.padRelY - 0.26);
        out = target + (out - target) * s;
      }
    }
    return out;
  }

  // 非豁免 pad 水平面 + 外扩 2.5m 平滑过渡裙边（仅作用于渲染网格与路面贴合，不改变 sampleOfficialY）
  computeMeshSurfaceY(x, z, baseY) {
    let y = baseY;
    const k = Math.floor(x / 50) + ',' + Math.floor(z / 50);
    const cand = this.padBuckets.get(k);
    if (cand) {
      let bestIn = null, bestScore = Infinity;
      for (const p of cand) {
        if (this.pointInOBB(x, z, p.x, p.z, p.w, p.d, p.rot || 0)) {
          const score = (this._isExemptPad(p) ? 1e7 : 0) - p.padRelY * 100 + Math.hypot(x - p.x, z - p.z) * 0.001;
          if (score < bestScore) { bestScore = score; bestIn = p; }
        }
      }
      if (bestIn) y = bestIn.padRelY;
    }
    const ncand = this.nonExPadBuckets.get(k);
    if (ncand && y === baseY) {
      let nearP = null, nearD = Infinity;
      for (const p of ncand) {
        const dx = x - p.x, dz = z - p.z;
        const co = Math.cos(p.rot || 0), si = Math.sin(p.rot || 0);
        const u = dx * co - dz * si, v = dx * si + dz * co;
        const ox = Math.max(0, Math.abs(u) - p.w * 0.5), oz = Math.max(0, Math.abs(v) - p.d * 0.5);
        const dOut = Math.hypot(ox, oz);
        if (dOut <= 2.5 && dOut < nearD) { nearD = dOut; nearP = p; }
      }
      if (nearP) {
        const s = smoothstep01(nearD / 2.5);
        y = nearP.padRelY * (1 - s) + y * s;
      }
    }
    y = this.applyDoorApron(x, z, y);
    return y;
  }

  distToPolyEdge(x, z, poly) {
    let minD = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const ax = poly[j][0], az = poly[j][1], bx = poly[i][0], bz = poly[i][1];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(x - (ax + t * dx), z - (az + t * dz));
      if (d < minD) minD = d;
    }
    return minD;
  }

  sampleGridY(x, z) {
    const fx = Math.min(Math.max((x - this.minX) / this.stepM, 0), this.nx - 1.000001);
    const fz = Math.min(Math.max((z - this.minZ) / this.stepM, 0), this.nz - 1.000001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const nx = this.nx, nz = this.nz, E = this.elev;
    const a = E[i * nz + j], b = E[(i + 1) * nz + j];
    const c = E[i * nz + j + 1], d = E[(i + 1) * nz + j + 1];
    return a * (1 - tx) * (1 - tz) + b * tx * (1 - tz) + c * (1 - tx) * tz + d * tx * tz;
  }

  sampleGroundY(x, z) {
    return this.sampleOfficialY(x, z);
  }

  isWater(x, z) {
    if (this._waterQuadCells && this.isWaterQuadMesh(x, z)) return true;
    for (const wb of this.waterBodies) {
      if (this.pointInPoly(x, z, wb.polygonXZ || [])) return true;
    }
    return false;
  }

  pointInOBB(x, z, cx, cz, w, d, rot) {
    const dx = x - cx, dz = z - cz;
    const co = Math.cos(rot), si = Math.sin(rot);
    const u = dx * co - dz * si, v = dx * si + dz * co;
    return Math.abs(u) <= w * 0.5 + 1e-4 && Math.abs(v) <= d * 0.5 + 1e-4;
  }

  pointInBuildingOBB(x, z, nonExemptOnly = true) {
    const list = nonExemptOnly ? this.houseObbs : this.allObbs;
    for (const b of list) {
      if (Math.abs(x - b.x) > Math.max(b.w, b.d)) continue;
      if (this.pointInOBB(x, z, b.x, b.z, b.w, b.d, b.rot || 0)) return b;
    }
    return null;
  }

  pointInPoly(x, z, poly) {
    let inside = false;
    const n = poly.length;
    if (!n) return false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = poly[i][0], zi = poly[i][1];
      const xj = poly[j][0], zj = poly[j][1];
      const intersect = ((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  _buildTerrainMesh() {
    // 渲染网格采用 10m 规则网格（对 5m 原网格隔点取样，端点精确对齐），配合非豁免 pad 水平面与缓冲裙边保证场地平整
    const stride = 2;
    const xs = [];
    for (let i = 0; i < this.nx - 1; i += stride) xs.push(i);
    if (xs[xs.length - 1] !== this.nx - 1) xs.push(this.nx - 1);
    const zs = [];
    for (let j = 0; j < this.nz - 1; j += stride) zs.push(j);
    if (zs[zs.length - 1] !== this.nz - 1) zs.push(this.nz - 1);

    const rnx = xs.length, rnz = zs.length;
    this.renderNX = rnx;
    this.renderNZ = rnz;
    this.renderStepX = (xs[rnx - 1] - xs[0]) * this.stepM / (rnx - 1);
    this.renderStepZ = (zs[rnz - 1] - zs[0]) * this.stepM / (rnz - 1);
    this.renderMinX = this.minX + xs[0] * this.stepM;
    this.renderMinZ = this.minZ + zs[0] * this.stepM;

    const positions = new Float32Array(rnx * rnz * 3);
    const uvs = new Float32Array(rnx * rnz * 2);
    const colors = new Float32Array(rnx * rnz * 3);
    this.meshVertY = new Float32Array(rnx * rnz);

    // 乐山湿润多雨的明润鲜翠草坡色阶（校内）vs 低调柔暖灰城市背景底色（校外周边街区，保留北山绿心公园翠绿）
    const cLow = new THREE.Color('#95cf72');
    const cMid = new THREE.Color('#77be5a');
    const cHigh = new THREE.Color('#5ba647');
    const cFlat = new THREE.Color('#e2dfd2');
    const cBank = new THREE.Color('#86b064');
    const cWaterBed = new THREE.Color('#427c74');
    const cOutsideUrban = new THREE.Color('#c8c5bc');
    const cOutsideUrbanDark = new THREE.Color('#b6b4ab');
    const campusPoly = Array.isArray(this.bundle.campusBoundary2D) ? this.bundle.campusBoundary2D : [];
    const tmp = new THREE.Color();

    for (let ri = 0; ri < rnx; ri++) {
      for (let rj = 0; rj < rnz; rj++) {
        const i = xs[ri], j = zs[rj];
        const x = this.minX + i * this.stepM;
        const z = this.minZ + j * this.stepM;
        let y = this.computeMeshSurfaceY(x, z, this.elev[i * this.nz + j]);
        let isLakePoly = false;
        for (const lw of this._lakeWaterList) {
          if (x < lw.minX || x > lw.maxX || z < lw.minZ || z > lw.maxZ) continue;
          if (this.pointInPoly(x, z, lw.wb.polygonXZ)) { isLakePoly = true; break; }
          if (this._nearAnyPadExact(x, z)) continue;
          const dOut = this.distToPolyEdge(x, z, lw.wb.polygonXZ);
          if (dOut < 7.5) {
            const shoreY = lw.wb.waterRelY - 0.45 + dOut * 0.14;
            // 门斗压平后若仍受湖岸控制取低值确保不穿水
            y = Math.min(y, shoreY);
          }
        }
        const idx = ri * rnz + rj;
        this.meshVertY[idx] = y;
        positions[idx * 3] = x;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = z;
        uvs[idx * 2] = (x - this.minX) / (this.maxX - this.minX);
        uvs[idx * 2 + 1] = (z - this.minZ) / (this.maxZ - this.minZ);

        const t = Math.min(Math.max((y + 5) / 42, 0), 1);
        tmp.copy(cLow).lerp(cMid, Math.min(t * 1.4, 1));
        if (t > 0.6) tmp.lerp(cHigh, (t - 0.6) * 1.8);
        if (this.sampleOfficialY(x, z) !== this.sampleGridY(x, z) || this._nearNonExPad(x, z)) tmp.lerp(cFlat, 0.35);
        // 校外城市街区自然退为柔和暖灰底色（保留北侧城市绿心山林青翠与大渡河江水），一眼区分校内与校外
        const inCampus = campusPoly.length >= 3 ? this.pointInPoly(x, z, campusPoly) : true;
        const isNorthPark = (z < -265 && x > -40);
        if (!inCampus && !isNorthPark && !isLakePoly) {
          const dEdge = this.distToPolyEdge(x, z, campusPoly);
          const urbanW = Math.min(1.0, Math.max(0.28, (dEdge + 4.0) / 18.0));
          const uTone = tmp.clone().copy(cOutsideUrban).lerp(cOutsideUrbanDark, Math.min(1, Math.max(0, (z - 120) / 480)));
          tmp.lerp(uTone, urbanW * 0.86);
        }
        if (isLakePoly) tmp.copy(cWaterBed);
        else if (this._nearLakeBank(x, z, 6.0)) tmp.lerp(cBank, 0.45);
        const n = Math.sin(x * 0.37 + z * 0.23) * Math.cos(z * 0.41 - x * 0.19) * 0.02;
        colors[idx * 3] = tmp.r + n;
        colors[idx * 3 + 1] = tmp.g + n;
        colors[idx * 3 + 2] = tmp.b + n;
      }
    }

    const indices = [];
    for (let i = 0; i < rnx - 1; i++) {
      for (let j = 0; j < rnz - 1; j++) {
        const a = i * rnz + j;
        const b = (i + 1) * rnz + j;
        const c = i * rnz + (j + 1);
        const d = (i + 1) * rnz + (j + 1);
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    // 草地无缝贴图（平铺比例直接在 UV 上乘，共享一张纹理）
    const uvScaleX = (this.maxX - this.minX) / 25.0, uvScaleZ = (this.maxZ - this.minZ) / 25.0;
    for (let k = 0; k < uvs.length; k += 2) {
      uvs[k] *= uvScaleX;
      uvs[k + 1] *= uvScaleZ;
    }
    geo.attributes.uv.needsUpdate = true;

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.95, metalness: 0.0, flatShading: false,
    });
    const texUrl = (window.__V2A_BASE || new URL('./assets/web_ready_assets/v2_polish/', location.href).href) + 'textures/grass_meadow.webp?v=7';
    new THREE.TextureLoader().load(texUrl, (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      mat.map = tex;
      mat.needsUpdate = true;
    });
    this.terrainMat = mat;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'gradedTerrainRenderMesh';
    this.mesh.receiveShadow = true;
    this.group.add(this.mesh);
  }

  _nearAnyPadExact(x, z) {
    const k = Math.floor(x / 50) + ',' + Math.floor(z / 50);
    const cand = this.padBuckets.get(k);
    if (!cand) return false;
    for (const p of cand) {
      if (this.pointInOBB(x, z, p.x, p.z, p.w, p.d, p.rot || 0)) return true;
    }
    return false;
  }

  _nearNonExPad(x, z) {
    const k = Math.floor(x / 50) + ',' + Math.floor(z / 50);
    const cand = this.nonExPadBuckets.get(k);
    if (!cand) return false;
    for (const p of cand) {
      if (this.pointInOBB(x, z, p.x, p.z, p.w, p.d, p.rot || 0)) return true;
    }
    return false;
  }

  _nearLakeBank(x, z, radiusM) {
    for (const lw of this._lakeWaterList) {
      if (x < lw.minX || x > lw.maxX || z < lw.minZ || z > lw.maxZ) continue;
      if (this.distToPolyEdge(x, z, lw.wb.polygonXZ) < radiusM) return true;
    }
    return false;
  }

  // 精确按渲染网格三角形重心插值返回可视化地面高程（与 sampleGridY 分离，供贴地构件与自检精确对齐）
  sampleTerrainMeshY(x, z) {
    const rnx = this.renderNX, rnz = this.renderNZ;
    if (!rnx || !rnz) return this.sampleGridY(x, z);
    const fx = Math.min(Math.max((x - this.renderMinX) / this.renderStepX, 0), rnx - 1.000001);
    const fz = Math.min(Math.max((z - this.renderMinZ) / this.renderStepZ, 0), rnz - 1.000001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const V = this.meshVertY;
    const a = V[i * rnz + j], b = V[(i + 1) * rnz + j];
    const c = V[i * rnz + (j + 1)], d = V[(i + 1) * rnz + (j + 1)];
    if (tx + tz <= 1.0) {
      return a + tx * (b - a) + tz * (c - a);
    }
    return b + (1 - tx) * (c - b) + (tx + tz - 1) * (d - b);
  }

  sampleVisualSurfaceY(x, z) {
    const meshY = this.sampleTerrainMeshY(x, z);
    const offY = this.sampleOfficialY(x, z);
    return Math.max(meshY, offY);
  }

  _buildWaterBodies() {
    // 碧翠透亮带微光反射的沫若湖与大渡河水面材质（物理菲涅尔高光感）
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x26898c,
      emissive: 0x0b363a,
      emissiveIntensity: 0.24,
      roughness: 0.14,
      metalness: 0.34,
      transparent: false,
      side: THREE.DoubleSide,
    });
    this.waterMat = waterMat;
    const bankMat = new THREE.MeshStandardMaterial({ color: 0xbcb7aa, roughness: 0.86 });
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    this._waterQuadCells = new Set();

    // 1) 大渡河：严格恒定 waterRelY + 0.12 水平面（原 polygon 完整保留）
    for (const wb of this.waterBodies) {
      if (wb.id !== 'water_dadu_river') continue;
      const shape = new THREE.Shape();
      wb.polygonXZ.forEach(([x, z], i) => { if (i === 0) shape.moveTo(x, z); else shape.lineTo(x, z); });
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(Math.PI / 2);
      const mesh = new THREE.Mesh(geo, waterMat);
      mesh.position.y = wb.waterRelY + 0.12;
      mesh.name = 'water_' + wb.id;
      this.group.add(mesh);
      this.waterMeshes.push(mesh);
    }

    // 2) 沫若湖及其它非大渡河水体：按 waterRelY 分组做 3m 网格泛洪，
    //    每个可见水面点 Y 严格恒等于 waterRelY + 0.12（零歪斜），
    //    仅在地形渲染网格低于水位的连通水域生成水面 → 自然湖岸线，无山坡悬空青板、无垂直水边断层。
    const groups = new Map();
    for (const wb of this.waterBodies) {
      if (wb.id === 'water_dadu_river' || !Array.isArray(wb.polygonXZ) || wb.polygonXZ.length < 3) continue;
      const key = Number(wb.waterRelY).toFixed(2);
      if (!groups.has(key)) groups.set(key, { waterRelY: wb.waterRelY, polys: [] });
      groups.get(key).polys.push(wb.polygonXZ);
    }
    const CELL = 3.0;
    const tmpMat = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3();
    for (const [gk, grp] of groups) {
      const WY = grp.waterRelY + 0.12;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const poly of grp.polys) {
        for (const [x, z] of poly) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
        }
      }
      const padOut = 6.0;
      minX = Math.floor((minX - padOut) / CELL) * CELL;
      maxX = Math.ceil((maxX + padOut) / CELL) * CELL;
      minZ = Math.floor((minZ - padOut) / CELL) * CELL;
      maxZ = Math.ceil((maxZ + padOut) / CELL) * CELL;
      const nx = Math.round((maxX - minX) / CELL) + 1, nz = Math.round((maxZ - minZ) / CELL) + 1;
      const inPoly = new Uint8Array(nx * nz);
      const wetG = new Uint8Array(nx * nz);
      const gyArr = new Float32Array(nx * nz);
      const flood = new Uint8Array(nx * nz);
      for (let i = 0; i < nx; i++) {
        const x = minX + i * CELL;
        for (let j = 0; j < nz; j++) {
          const z = minZ + j * CELL;
          const idx = i * nz + j;
          let inside = false;
          for (const poly of grp.polys) { if (this.pointInPoly(x, z, poly)) { inside = true; break; } }
          inPoly[idx] = inside ? 1 : 0;
          const g = this.sampleTerrainMeshY(x, z);
          gyArr[idx] = g;
          if (g < WY) wetG[idx] = 1;
        }
      }
      // 种子：原多边形内明显位于水面以下的湿节点；向相邻湿节点泛洪，但外部扩张最多 1 圈网格（≤3m，仍在 4m 边界缓冲内）
      const queue = [];
      for (let i = 1; i < nx - 1; i++) {
        for (let j = 1; j < nz - 1; j++) {
          const idx = i * nz + j;
          if (inPoly[idx] && wetG[idx] && gyArr[idx] < WY - 0.12) { flood[idx] = 1; queue.push(i, j); }
        }
      }
      let qh = 0;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      while (qh < queue.length) {
        const ci = queue[qh++], cj = queue[qh++];
        for (const [di, dj] of dirs) {
          const ni = ci + di, nj = cj + dj;
          if (ni < 1 || ni >= nx - 1 || nj < 1 || nj >= nz - 1) continue;
          const nidx = ni * nz + nj;
          if (flood[nidx] || !wetG[nidx]) continue;
          // 泛洪仅限原多边形或紧贴原多边形边界的湿单元（不漫出原始水域轮廓过远）
          if (!inPoly[nidx]) {
            const px = minX + ni * CELL, pz = minZ + nj * CELL;
            let nearPoly = false;
            for (const poly of grp.polys) { if (this.distToPolyEdge(px, pz, poly) <= CELL * 1.05) { nearPoly = true; break; } }
            if (!nearPoly) continue;
          }
          flood[nidx] = 1;
          queue.push(ni, nj);
        }
      }
      // 生成严格水平的水面网格三角形（只保留四角均为泛洪湿节点的格，外轮廓由地形水位自然裁剪）
      const pos = [];
      for (let i = 0; i < nx - 1; i++) {
        for (let j = 0; j < nz - 1; j++) {
          const a = i * nz + j, b = (i + 1) * nz + j, c = i * nz + (j + 1), d = (i + 1) * nz + (j + 1);
          if (!(flood[a] && flood[b] && flood[c] && flood[d])) continue;
          const x0 = minX + i * CELL, x1 = x0 + CELL, z0 = minZ + j * CELL, z1 = z0 + CELL;
          pos.push(x0, WY, z0, x0, WY, z1, x1, WY, z0);
          pos.push(x0, WY, z1, x1, WY, z1, x1, WY, z0);
          this._waterQuadCells.add(Math.round(x0 / CELL) + ',' + Math.round(z0 / CELL));
        }
      }
      if (pos.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, waterMat);
        mesh.name = 'water_mohuo_group_' + gk;
        mesh.userData.waterRelY = grp.waterRelY;
        this.group.add(mesh);
        this.waterMeshes.push(mesh);
      }
      // 驳岸石坎：仅沿「水格与非水格交界」布置低矮嵌入式石坎（顶面仅高出水面 4cm，底部深埋水下 0.55m），绝不围悬空水泥框
      const bankM = [];
      for (let i = 0; i < nx - 1; i++) {
        for (let j = 0; j < nz - 1; j++) {
          const a = i * nz + j, b = (i + 1) * nz + j, c = i * nz + (j + 1), d = (i + 1) * nz + (j + 1);
          if (!(flood[a] && flood[b] && flood[c] && flood[d])) continue;
          const x0 = minX + i * CELL, x1 = x0 + CELL, z0 = minZ + j * CELL, z1 = z0 + CELL;
          const edges = [
            [!flood[i * nz + Math.max(0, j - 1)] || j === 0, (x0 + x1) * 0.5, z0, 0, true],
            [i + 2 >= nx || !flood[(i + 1) * nz + j], x1, (z0 + z1) * 0.5, Math.PI * 0.5, true],
            [j + 2 >= nz || !flood[i * nz + (j + 1)], (x0 + x1) * 0.5, z1, 0, true],
            [i === 0 || !flood[(i - 1) * nz + j], x0, (z0 + z1) * 0.5, Math.PI * 0.5, true],
          ];
          for (const [need, cx, cz, ry] of edges) {
            if (!need) continue;
            const topY = WY + 0.035, botY = WY - 0.55;
            tmpQ.setFromEuler(new THREE.Euler(0, ry, 0));
            tmpP.set(cx, (topY + botY) * 0.5, cz);
            tmpS.set(0.32, topY - botY, CELL + 0.08);
            tmpMat.compose(tmpP, tmpQ, tmpS);
            bankM.push(tmpMat.clone());
          }
        }
      }
      if (bankM.length) {
        const bm = new THREE.InstancedMesh(unitBox, bankMat, bankM.length);
        bankM.forEach((m, k) => bm.setMatrixAt(k, m));
        bm.instanceMatrix.needsUpdate = true;
        bm.name = 'lakeBankCurbs_' + gk;
        this.group.add(bm);
      }
    }
  }

  pruneWaterWithRoads(roadClearanceFn, minComponentCells = 50) {
    const CELL = 3.0;
    let bankMat = null;
    for (const ch of [...this.group.children]) {
      if (ch.name && ch.name.startsWith('lakeBankCurbs_')) {
        if (!bankMat) bankMat = ch.material;
        if (ch.parent) ch.parent.remove(ch);
      }
    }
    if (!bankMat) bankMat = new THREE.MeshLambertMaterial({ color: 0xd8d2c4 });
    this._waterQuadCells.clear();
    const stats = { beforeQuads: 0, afterQuads: 0, removedRoadOrBuildingQuads: 0, removedSmallComponentQuads: 0, bankSegmentsAfter: 0 };
    const tmpMat = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3();
    const rcSafe = (px, pz) => {
      if (typeof roadClearanceFn !== 'function') return 10;
      const v = roadClearanceFn(px, pz);
      return (v === null || v === undefined || Number.isNaN(v)) ? 10 : v;
    };
    for (const mesh of this.waterMeshes) {
      if (!mesh.name || !mesh.name.startsWith('water_mohuo_group_')) continue;
      const p = mesh.geometry.attributes.position;
      const cellMap = new Map();
      for (let i = 0; i + 5 < p.count; i += 6) {
        stats.beforeQuads++;
        const x0 = p.getX(i), z0 = p.getZ(i), WY = p.getY(i);
        const x1 = x0 + CELL, z1 = z0 + CELL, cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
        const rcs = [rcSafe(x0, z0), rcSafe(x1, z0), rcSafe(x0, z1), rcSafe(x1, z1), rcSafe(cx, cz)];
        const obbHit = !!this.pointInBuildingOBB(cx, cz, false);
        if (obbHit || Math.min(...rcs) < 0.45) { stats.removedRoadOrBuildingQuads++; continue; }
        const gx = Math.round(x0 / CELL), gz = Math.round(z0 / CELL);
        const arr = [];
        for (let k = 0; k < 18; k++) arr.push(p.array[i * 3 + k]);
        cellMap.set(gx + ',' + gz, { gx, gz, x0, z0, cx, cz, WY, arr });
      }
      // 连通域规模过滤：剔除零散细条水面（保留真实湖湾水体）
      const visited = new Set();
      const keepSet = new Set(cellMap.keys());
      for (const startKey of cellMap.keys()) {
        if (visited.has(startKey)) continue;
        const comp = [], q = [startKey];
        visited.add(startKey);
        while (q.length) {
          const ck = q.pop();
          comp.push(ck);
          const c = cellMap.get(ck);
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nk = (c.gx + dx) + ',' + (c.gz + dz);
            if (cellMap.has(nk) && !visited.has(nk)) { visited.add(nk); q.push(nk); }
          }
        }
        if (comp.length < minComponentCells) {
          for (const ck of comp) keepSet.delete(ck);
          stats.removedSmallComponentQuads += comp.length;
        }
      }
      const kept = [];
      for (const [ck, c] of cellMap) if (keepSet.has(ck)) kept.push(c);
      const pos = [];
      for (const c of kept) { pos.push(...c.arr); }
      stats.afterQuads += kept.length;
      mesh.geometry.dispose();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      mesh.geometry = geo;
      mesh.userData.renderedQuads = kept.length;
      for (const c of kept) this._waterQuadCells.add(c.gx + ',' + c.gz);

      // 只沿最终保留水格与非水格交界且不占道路的边重建低矮嵌入式石坎（长轴严格顺岸，连续共线并段去零散短钉）
      const bankM = [];
      const hLines = new Map(), vLines = new Map();
      const addLineEdge = (mapObj, lineKey, idx, fixedCoord, WY, midX, midZ) => {
        if (rcSafe(midX, midZ) < 0.25) return;
        if (!mapObj.has(lineKey)) mapObj.set(lineKey, { fixedCoord, cells: new Map() });
        mapObj.get(lineKey).cells.set(idx, WY);
      };
      for (const c of kept) {
        const { x0, z0, WY } = c, x1 = x0 + CELL, z1 = z0 + CELL;
        const gx = Math.round(x0 / CELL), gz = Math.round(z0 / CELL);
        if (!keepSet.has(gx + ',' + (gz - 1))) addLineEdge(hLines, 'z_' + z0.toFixed(2), gx, z0, WY, x0 + CELL * 0.5, z0);
        if (!keepSet.has(gx + ',' + (gz + 1))) addLineEdge(hLines, 'z_' + z1.toFixed(2), gx, z1, WY, x0 + CELL * 0.5, z1);
        if (!keepSet.has((gx - 1) + ',' + gz)) addLineEdge(vLines, 'x_' + x0.toFixed(2), gz, x0, WY, x0, z0 + CELL * 0.5);
        if (!keepSet.has((gx + 1) + ',' + gz)) addLineEdge(vLines, 'x_' + x1.toFixed(2), gz, x1, WY, x1, z0 + CELL * 0.5);
      }
      tmpQ.setFromEuler(new THREE.Euler(0, 0, 0));
      const emitRuns = (mapObj, alongX) => {
        for (const info of mapObj.values()) {
          const idxs = Array.from(info.cells.keys()).sort((a, b) => a - b);
          let run = [];
          const flush = () => {
            if (run.length >= 2) {
              const startIdx = run[0], count = run.length;
              const lenM = count * CELL + 0.12;
              const startCoord = startIdx * CELL;
              const centerAlong = startCoord + count * CELL * 0.5;
              const avgWY = run.reduce((acc, ii) => acc + info.cells.get(ii), 0) / count;
              const topY = avgWY + 0.03, botY = avgWY - 0.55;
              tmpP.set(alongX ? centerAlong : info.fixedCoord, (topY + botY) * 0.5, alongX ? info.fixedCoord : centerAlong);
              if (alongX) tmpS.set(lenM, topY - botY, 0.34);
              else tmpS.set(0.34, topY - botY, lenM);
              tmpMat.compose(tmpP, tmpQ, tmpS);
              bankM.push(tmpMat.clone());
            }
            run = [];
          };
          for (const ii of idxs) {
            if (run.length && ii !== run[run.length - 1] + 1) flush();
            run.push(ii);
          }
          if (run.length) flush();
        }
      };
      emitRuns(hLines, true);
      emitRuns(vLines, false);
      stats.bankSegmentsAfter += bankM.length;
      if (bankM.length) {
        const bm = new THREE.InstancedMesh(mesh.geometry.attributes.position ? this._bankBoxGeo || (this._bankBoxGeo = new THREE.BoxGeometry(1, 1, 1)) : null, bankMat, bankM.length);
        bankM.forEach((m, k) => bm.setMatrixAt(k, m));
        bm.instanceMatrix.needsUpdate = true;
        bm.name = 'lakeBankCurbs_' + mesh.name.replace('water_mohuo_group_', '');
        this.group.add(bm);
      }
    }
    this.waterPruneStats = stats;
    return stats;
  }

  isWaterQuadMesh(x, z) {
    // 水面网格离散化查询（兼容四邻插值边界）
    const CELL = 3.0;
    const gi = Math.floor(x / CELL), gj = Math.floor(z / CELL);
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        // 网格节点偏移为 3m 整数倍（minX/minZ 已对齐 CELL），直接查本格与相邻格
        if (this._waterQuadCells.has((gi + di) + ',' + (gj + dj))) {
          const x0 = (gi + di) * CELL, z0 = (gj + dj) * CELL;
          if (x >= x0 && x <= x0 + CELL && z >= z0 && z <= z0 + CELL) return true;
        }
      }
    }
    return false;
  }

  buildRibbonMesh(points3, widthM, mat, liftM = 0.08, skirtM = 1.2) {
    const pts = [];
    for (const p of points3) {
      const x = p[0], z = p.length === 3 ? p[2] : p[1];
      pts.push(new THREE.Vector3(x, 0, z));
    }
    if (pts.length < 2) return null;
    const clean = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      if (clean[clean.length - 1].distanceTo(pts[i]) > 1.2 || i === pts.length - 1) clean.push(pts[i]);
    }
    if (clean.length < 2) return null;
    const posArr = [], uvArr = [], idxArr = [];
    const half = widthM * 0.5;
    const L = [], R = [];
    for (let i = 0; i < clean.length; i++) {
      const prev = clean[Math.max(0, i - 1)], next = clean[Math.min(clean.length - 1, i + 1)];
      let tx = next.x - prev.x, tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const lx = clean[i].x - tz * half, lz = clean[i].z + tx * half;
      const rx = clean[i].x + tz * half, rz = clean[i].z - tx * half;
      const ly = Math.max(this.sampleTerrainMeshY(lx, lz), this.sampleOfficialY(lx, lz)) + liftM;
      const ry = Math.max(this.sampleTerrainMeshY(rx, rz), this.sampleOfficialY(rx, rz)) + liftM;
      L.push(new THREE.Vector3(lx, ly, lz));
      R.push(new THREE.Vector3(rx, ry, rz));
    }
    // 非索引式拼接含顶面与两侧裙边（顶点少、一次生成）
    const pushTri = (a, b, c) => {
      posArr.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      uvArr.push(a.x * 0.25, a.z * 0.25, b.x * 0.25, b.z * 0.25, c.x * 0.25, c.z * 0.25);
    };
    const down = v => new THREE.Vector3(v.x, v.y - skirtM, v.z);
    for (let i = 0; i < L.length - 1; i++) {
      const l0 = L[i], r0 = R[i], l1 = L[i + 1], r1 = R[i + 1];
      pushTri(l0, r0, l1); pushTri(l1, r0, r1);
      const l0d = down(l0), l1d = down(l1);
      pushTri(l0, l1, l0d); pushTri(l0d, l1, l1d);
      const r0d = down(r0), r1d = down(r1);
      pushTri(r0, r0d, r1); pushTri(r0d, r1d, r1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  update(t) {
    if (this.waterMat) {
      this.waterMat.roughness = 0.13 + 0.03 * Math.sin(t * 0.85);
      this.waterMat.emissiveIntensity = 0.22 + 0.04 * Math.sin(t * 1.15);
    }
  }
}
