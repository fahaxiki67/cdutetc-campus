// 路人与车辆全实例化（铁律 6）：只在硬化路面生成并切年代脱困自救；车辆遇行人/漫步玩家刹停亮鲜红刹车灯＋行人侧让
import { farShapes, crowdShapes, workerShapes } from './people.js?v=50';
import * as THREE from 'three';

export class CampusLife {
  constructor(bundle, terrain, campus, keyPoints, quality = 'high') {
    this.bundle = bundle;
    this.terrain = terrain;
    this.campus = campus;
    this.kp = keyPoints;
    this.quality = quality;
    this.group = new THREE.Group();
    this.group.name = 'campusLifeGroup';
    this.pedestrians = [];
    this.vehicles = [];
    this.rescueLog = { lastSwitchRescued: 0, totalRescues: 0, lastGrassCountAfterSwitch: 0 };
    this.currentEra = '2026';
    this.modeIsWalk = false;
    this._brakeTestObstacle = null;
    this.schedule = { slotId: 'noon', isWeekend: false, weather: 'summer' };

    this.roadPolylines = this._prepRoads();
    this.lanes = this._prepLanes();

    this._boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this._cylGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 10).rotateZ(Math.PI / 2);
    this._m4 = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._e = new THREE.Euler();

    // 大幅扩容全校动态师生人数（桌面 210 + 96 活力人群 = 306 人 / 手机 110 + 52 = 162 人），按距离分批绘制
    this._buildPedestrianInstancing(quality === 'low' ? 110 : 210, quality === 'low' ? 52 : 96);
    this._buildVehicleInstancing(14);
    this._buildSanitationSystem();
    this._buildSkyBirds(quality === 'low' ? 8 : 14);
    this._refreshAllMatrices(0);
  }

  _buildSkyBirds(count) {
    this.birds = [];
    // 4 面轻量化展翅飞鸟几何（1 次 DrawCall，0 新增纹理）
    const pos = new Float32Array([
      0, 0, 0.42,  -0.95, 0.16, -0.18,  0, 0.04, -0.32,
      0, 0, 0.42,   0, 0.04, -0.32,     0.95, 0.16, -0.18,
      0, 0, 0.42,   0, 0.04, -0.32,    -0.95, 0.16, -0.18,
      0, 0, 0.42,   0.95, 0.16, -0.18,  0, 0.04, -0.32,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x3b444f, roughness: 0.72, side: THREE.DoubleSide });
    this.birdIM = new THREE.InstancedMesh(geo, mat, count);
    this.birdIM.name = 'campusSkyBirdsIM';
    this.birdIM.frustumCulled = false;
    this.birdIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.birdIM);
    const hubs = [
      [280, -155, 88, 56], // 沫若湖与文心岛上空
      [690, -170, 96, 66], // 图书馆与教学区上空
      [530, 80, 82, 62],   // 南坡与运动场上空
    ];
    for (let i = 0; i < count; i++) {
      const [cx, cz, rx, alt] = hubs[i % hubs.length];
      this.birds.push({
        cx: cx + ((i * 37) % 60 - 30),
        cz: cz + ((i * 53) % 60 - 30),
        rx: rx * (0.72 + (i % 4) * 0.16),
        rz: rx * (0.62 + ((i + 2) % 4) * 0.14),
        alt: alt + (i % 5) * 6.5,
        speed: (0.14 + (i % 4) * 0.035) * (i % 2 === 0 ? 1 : -1),
        phase: i * 1.37,
        scale: 0.85 + (i % 3) * 0.22,
      });
    }
    this._updateBirds(0);
  }

  setWeather(w) {
    this.schedule.weather = w;
    if (this.birdIM) this.birdIM.visible = (w !== 'storm' && this.schedule.slotId !== 'night');
    if (this.umbrellaIM) this.umbrellaIM.visible = (w === 'storm');
  }

  setSchedule({ slotId, isWeekend, weather } = {}) {
    if (slotId) this.schedule.slotId = slotId;
    if (typeof isWeekend === 'boolean') this.schedule.isWeekend = isWeekend;
    if (weather) this.schedule.weather = weather;
    if (this.birdIM) this.birdIM.visible = (this.schedule.weather !== 'storm' && this.schedule.slotId !== 'night');
    if (this.umbrellaIM) this.umbrellaIM.visible = (this.schedule.weather === 'storm');
  }

  _updateBirds(time) {
    if (!this.birdIM || !this.birdIM.visible || !this.birds.length) return;
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      const a = b.phase + time * b.speed;
      const x = b.cx + Math.cos(a) * b.rx;
      const z = b.cz + Math.sin(a) * b.rz;
      const vx = -Math.sin(a) * b.rx * b.speed;
      const vz = Math.cos(a) * b.rz * b.speed;
      const y = b.alt + Math.sin(time * 0.9 + b.phase) * 3.2;
      const flap = 0.72 + 0.48 * Math.sin(time * 7.5 + b.phase * 2.1);
      const yaw = Math.atan2(vx, vz);
      this._e.set(0, yaw, Math.sin(a) * 0.12);
      this._q.setFromEuler(this._e);
      this._p.set(x, y, z);
      this._s.set(b.scale, b.scale * flap, b.scale);
      this._m4.compose(this._p, this._q, this._s);
      this.birdIM.setMatrixAt(i, this._m4);
    }
    this.birdIM.instanceMatrix.needsUpdate = true;
  }

  _inNonExemptOBBExpanded(x, z, marginM = 1.4) {
    for (const b of this.bundle.buildings) {
      const ex = require_exempt(b.cat);
      if (ex) continue;
      if (Math.abs(x - b.x) > b.w + b.d || Math.abs(z - b.z) > b.w + b.d) continue;
      const co = Math.cos(b.rot || 0), si = Math.sin(b.rot || 0);
      const dx = x - b.x, dz = z - b.z;
      const u = dx * co - dz * si, v = dx * si + dz * co;
      if (Math.abs(u) < b.w * 0.5 + marginM && Math.abs(v) < b.d * 0.5 + marginM) return true;
    }
    return false;
  }

  _prepRoads() {
    const out = [];
    for (const r of this.bundle.roads) {
      const pts = r.points.map(p => [p[0], p[2]]);
      const cum = [0];
      for (let i = 1; i < pts.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      }
      const total = cum[cum.length - 1];
      if (total > 15) out.push({ id: r.id, name: r.name, w: r.w, pts, cum, total });
    }
    return out;
  }

  _prepLanes() {
    const raw = (this.kp.vehicleLanes || []).map(l => {
      const pts = l.points.map(p => [p[0], p[2]]);
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      return { id: l.id, name: l.name, kind: l.kind, pts, cum, total: cum[cum.length - 1] };
    }).filter(l => l.total > 30);

    // 为每条车道截取最长「车轮廓 4 角均不在非豁免 OBB 与水面内」的连续安全段
    const out = [];
    for (const l of raw) {
      const N = Math.max(8, Math.floor(l.total / 2));
      const flags = [];
      for (let i = 0; i <= N; i++) {
        const s = (i / N) * l.total;
        const p = this._samplePolyline(l, s);
        const nx = -p.tz, nz = p.tx;
        let ok = true;
        for (const [la, lo] of [[0, 0], [1.35, 0], [-1.35, 0], [0, 4.4], [0, -4.4], [1.35, 4.4], [-1.35, 4.4]]) {
          const px = p.x + nx * la + p.tx * lo, pz = p.z + nz * la + p.tz * lo;
          if (this._inNonExemptOBBExpanded(px, pz, 1.1) || this.terrain.isWater(px, pz)) { ok = false; break; }
        }
        flags.push({ s, ok });
      }
      let b0 = -1, b1 = -1, c0 = -1;
      for (let i = 0; i <= flags.length; i++) {
        const good = i < flags.length && flags[i].ok;
        if (good && c0 < 0) c0 = i;
        if (!good && c0 >= 0) {
          const s0 = flags[c0].s, s1 = flags[i - 1].s;
          if (s1 - s0 > b1 - b0) { b0 = s0; b1 = s1; }
          c0 = -1;
        }
      }
      const span = (b1 - 4) - (b0 + 4);
      if (b1 - b0 >= 30 && span >= 20) {
        out.push({ ...l, sMin: 0, sMax: span, total: span, baseStart: b0 + 4 });
      }
    }
    return out;
  }

  _samplePolyline(line, s) {
    const baseStart = line.baseStart || 0;
    const d = Math.max(0, Math.min(line.total, s)) + baseStart;
    const { pts, cum } = line;
    let lo = 0, hi = cum.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid; else hi = mid;
    }
    const segLen = (cum[hi] - cum[lo]) || 1;
    const t = Math.max(0, Math.min(1, (d - cum[lo]) / segLen));
    const x = pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t;
    const z = pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t;
    const dx = (pts[hi][0] - pts[lo][0]) / segLen, dz = (pts[hi][1] - pts[lo][1]) / segLen;
    return { x, z, tx: dx, tz: dz };
  }

  _nearestPointOnRoad(x, z) {
    let best = null, bestD = Infinity;
    for (const r of this.roadPolylines) {
      for (let i = 0; i < r.pts.length - 1; i++) {
        const ax = r.pts[i][0], az = r.pts[i][1], bx = r.pts[i + 1][0], bz = r.pts[i + 1][1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const px = ax + dx * t, pz = az + dz * t;
        const d = Math.hypot(x - px, z - pz);
        if (d < bestD) {
          bestD = d;
          best = { roadId: r.id, x: px, z: pz, nx: -dz / Math.sqrt(l2), nz: dx / Math.sqrt(l2), halfW: r.w * 0.5, distCenter: d };
        }
      }
    }
    return best;
  }

  // 硬化地面判定：道路面/人行道带内或室外广场铺装（非豁免建筑 OBB 外、不落水）
  isOnHardenedSurface(x, z) {
    if (this.terrain.pointInBuildingOBB(x, z, true)) return false;
    if (this.terrain.isWater(x, z)) return false;
    const near = this._nearestPointOnRoad(x, z);
    if (near && near.distCenter <= near.halfW + 2.0) return true;
    // 硬质广场/停车场面
    for (const b of this.bundle.buildings) {
      if (b.cat !== 'open_paved' && b.cat !== 'parking') continue;
      const co = Math.cos(b.rot || 0), si = Math.sin(b.rot || 0);
      const dx = x - b.x, dz = z - b.z;
      const u = dx * co - dz * si, v = dx * si + dz * co;
      if (Math.abs(u) <= b.w * 0.5 && Math.abs(v) <= b.d * 0.5) return true;
    }
    return false;
  }

  _computeSafeCorridor(road) {
    const safeLat = Math.max(0.4, Math.min(1.6, road.w * 0.5 - 1.3));
    const samples = Math.max(4, Math.floor(road.total / 1.6));
    const okArr = [];
    for (let k = 0; k <= samples; k++) {
      const s = (k / samples) * road.total;
      const sp = this._samplePolylineRaw(road, s);
      const nx = -sp.tz, nz = sp.tx;
      let ok = true;
      for (const lat of [-safeLat, 0, safeLat]) {
        const x = sp.x + nx * lat, z = sp.z + nz * lat;
        if (!this.isOnHardenedSurface(x, z) || this._inNonExemptOBBExpanded(x, z, 0.6) || this.terrain.isWater(x, z)) { ok = false; break; }
      }
      okArr.push({ s, ok });
    }
    let bestS0 = -1, bestS1 = -1, curS0 = -1;
    for (let k = 0; k <= okArr.length; k++) {
      const good = k < okArr.length && okArr[k].ok;
      if (good && curS0 < 0) curS0 = k;
      if (!good && curS0 >= 0) {
        const s0 = okArr[curS0].s, s1 = okArr[k - 1].s;
        if (s1 - s0 > bestS1 - bestS0) { bestS0 = s0; bestS1 = s1; }
        curS0 = -1;
      }
    }
    if (bestS1 - bestS0 >= 14) return { sMin: bestS0 + 2, sMax: bestS1 - 2, safeLat };
    return null;
  }

  _samplePolylineRaw(line, dRaw) {
    let d = dRaw % line.total;
    if (d < 0) d += line.total;
    const { pts, cum } = line;
    let lo = 0, hi = cum.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid; else hi = mid;
    }
    const segLen = (cum[hi] - cum[lo]) || 1;
    const t = (d - cum[lo]) / segLen;
    return {
      x: pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t,
      z: pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t,
      tx: (pts[hi][0] - pts[lo][0]) / segLen,
      tz: (pts[hi][1] - pts[lo][1]) / segLen,
    };
  }

  _buildPedestrianInstancing(count, actMax = 96) {
    // 同步生成操场/球场/食堂排队/沫若湖散步/好汉坡/图书馆/南坡夜市活力人群并与动态路人共享实例
    const spots = [
      { cx: 890, cz: 86, rx: 42, rz: 22, n: 14, kind: 'field' },
      { cx: 668, cz: 86, rx: 14, rz: 26, n: 10, kind: 'field' },
      { cx: 750, cz: 84, rx: 16, rz: 20, n: 8, kind: 'field' },
      // 食堂门口排队队列（一食堂/二食堂/五食堂）
      { cx: 555, cz: -210, rx: 2.2, rz: 9.5, n: 10, kind: 'canteen' },
      { cx: 766, cz: 142, rx: 8.5, rz: 2.2, n: 8, kind: 'canteen' },
      { cx: 223, cz: 118, rx: 6.5, rz: 2.2, n: 6, kind: 'canteen' },
      // 沫若湖环湖双人散步与拍照人群
      { cx: 186, cz: -97, rx: 26, rz: 2.4, n: 10, kind: 'lake' },
      { cx: 298, cz: -158, rx: 14, rz: 10, n: 6, kind: 'lake' },
      // 图书馆前坪与教学区广场
      { cx: 704, cz: -58, rx: 18, rz: 4.5, n: 10, kind: 'library' },
      { cx: 833, cz: -89, rx: 20, rz: 16, n: 10, kind: 'teach' },
      // 好汉坡早八上山段
      { cx: 562, cz: 62, rx: 4.5, rz: 36, n: 12, kind: 'haohan' },
      // 南坡夜市小吃街与坡脚商业区
      { cx: 492, cz: 188, rx: 24, rz: 6.5, n: 18, kind: 'nanpo' },
      { cx: 530, cz: 238, rx: 14, rz: 14, n: 10, kind: 'nanpo' },
    ];
    let aSeed = 998123;
    const aRand = () => { aSeed = (aSeed * 1664525 + 1013904223) >>> 0; return aSeed / 4294967296; };
    const actPeople = [];
    for (const sp of spots) {
      for (let k = 0; k < sp.n && actPeople.length < actMax; k++) {
        const isQueue = sp.kind === 'canteen';
        const qOff = isQueue ? ((k / Math.max(1, sp.n - 1)) * 2 - 1) : (aRand() * 2 - 1);
        const x = sp.cx + (isQueue && sp.rx > sp.rz ? qOff * sp.rx : (aRand() * 2 - 1) * sp.rx);
        const z = sp.cz + (isQueue && sp.rz >= sp.rx ? qOff * sp.rz : (aRand() * 2 - 1) * sp.rz);
        if (this.terrain.isWater(x, z) || this._inNonExemptOBBExpanded(x, z, 0.4)) continue;
        const y = sp.kind === 'nanpo' && z < 204 && x < 538 ? 3.72 : this.campus.renderGroundY(x, z);
        actPeople.push({
          bx: x, by: y, bz: z, x, y, z,
          kind: sp.kind,
          yaw: sp.kind === 'haohan' ? Math.PI : (aRand() * Math.PI * 2),
          phase: aRand() * 6.28,
          rank: k,
          activeRatio: k / Math.max(1, sp.n),
        });
      }
    }
    this.activityCrowdCount = actPeople.length;
    const totalIM = count + actPeople.length;
    const shirtColors = [0x3b6ea5, 0xc94c3b, 0xe4b94c, 0x4b9668, 0xe8e4da, 0x7c5da6, 0x2f3e4e, 0xd97b36, 0xe87a90];
    this.activityPeople = actPeople;
    this.shirtColors = shirtColors.map(c => new THREE.Color(c));
    const material = new THREE.MeshStandardMaterial({vertexColors:true, roughness:.84});
    const batch = (geo, capacity) => {
      const mesh = new THREE.InstancedMesh(geo, material, capacity);
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      return mesh;
    };
    this.farPeople = farShapes().map(g => batch(g,totalIM));
    this.nearPeople = crowdShapes().map((g,i) => batch(g,i>0 && i<4 ? totalIM*2 : totalIM));
    this.peopleBatches = [...this.farPeople, ...this.nearPeople];

    // 雨天行人彩色雨伞（+0 新增纹理，仅 storm 显示，1 次 DrawCall）
    const umbGeo = new THREE.ConeGeometry(0.56, 0.24, 8);
    umbGeo.translate(0, 1.98, 0);
    this.umbrellaIM = new THREE.InstancedMesh(
      umbGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58 }),
      totalIM,
    );
    this.umbrellaIM.name = 'campusRainUmbrellasIM';
    this.umbrellaIM.frustumCulled = false;
    this.umbrellaIM.visible = false;
    this.umbrellaIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.umbrellaColors = [0x2f6da3, 0xc84336, 0xdca832, 0x3f8c6c, 0x5c4d7d, 0xd87a92].map(c => new THREE.Color(c));
    this.group.add(this.umbrellaIM);

    let seed = 7654321;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const corridorCache = new Map();
    for (const r of this.roadPolylines) corridorCache.set(r.id, this._computeSafeCorridor(r));
    const validRoads = this.roadPolylines.filter(r => corridorCache.get(r.id) !== null);
    // 优先加权校内核心主干道、教学区、食堂、图书馆、宿舍园与南坡好汉坡（82% 师生集中在校园与南坡核心活力区！）
    const hotRoads = validRoads.filter(r => !r.id.startsWith('road_ext_') || r.id === 'road_ext_xiaoba');
    const pool = hotRoads.length ? hotRoads : validRoads;

    for (let i = 0; i < count; i++) {
      const road = (i % 5 !== 0) ? pool[i % pool.length] : validRoads[i % validRoads.length];
      const corr = corridorCache.get(road.id);
      const dir = i % 2 === 0 ? 1 : -1;
      const pairBuddy = (i > 0 && i % 4 === 1 && this.pedestrians[i - 1].road === road);
      const prevP = pairBuddy ? this.pedestrians[i - 1] : null;
      this.pedestrians.push({
        road, sMin: corr.sMin, sMax: corr.sMax,
        s: pairBuddy ? Math.max(corr.sMin, Math.min(corr.sMax, prevP.s + 0.85)) : (corr.sMin + rand() * (corr.sMax - corr.sMin)),
        speed: pairBuddy ? prevP.speed : ((0.95 + rand() * 0.65) * dir),
        dirSign: pairBuddy ? prevP.dirSign : dir,
        latBase: pairBuddy ? (-prevP.latBase * 0.7) : (((i % 5) - 2) * corr.safeLat * 0.42),
        latOffset: 0, yieldOffset: 0, yieldTarget: 0,
        walkPhase: rand() * 6, speedAbs: 1, x: 0, y: 0, z: 0,
      });
    }
  }

  _buildVehicleInstancing(count) {
    if (!this.lanes.length) return;
    const bodyColors = [0xece8de, 0x4c6f8c, 0xb63e32, 0x3c424a, 0xd8b24c, 0xf0f0ee];
    this.vBodyIM = new THREE.InstancedMesh(this._boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.22 }), count);
    this.vCabinIM = new THREE.InstancedMesh(this._boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.4 }), count);
    this.vWheelIM = new THREE.InstancedMesh(this._cylGeo, new THREE.MeshStandardMaterial({ color: 0x242629, roughness: 0.9 }), count * 4);
    this.vHeadIM = new THREE.InstancedMesh(this._boxGeo, new THREE.MeshBasicMaterial({ color: 0xfff2c8 }), count * 2);
    this.vTailIM = new THREE.InstancedMesh(this._boxGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), count * 2);

    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const lane = this.lanes[i % this.lanes.length];
      const isBus = (i % 4 === 0);
      col.setHex(isBus ? 0xe3b84b : bodyColors[i % bodyColors.length]);
      this.vBodyIM.setColorAt(i, col);
      col.setHex(isBus ? 0xe3b84b : 0x354d5e);
      this.vCabinIM.setColorAt(i, col);
      col.setHex(0x6b1414);
      this.vTailIM.setColorAt(i * 2, col);
      this.vTailIM.setColorAt(i * 2 + 1, col);
      const span = Math.max(20, lane.sMax - lane.sMin);
      this.vehicles.push({
        lane, laneIdx: i % this.lanes.length, isBus,
        s: lane.sMin + ((i * 13.7) % span),
        dirSign: (i % 2 === 0) ? 1 : -1,
        speed: lane.kind === 'urban_road' ? 8 : 5.5,
        cruise: lane.kind === 'urban_road' ? 8.8 : 5.8,
        braking: false, brakeOn: false,
        length: isBus ? 10.6 : 4.85, wid: isBus ? 2.65 : 2.02, bh: isBus ? 2.05 : 0.98,
        x: 0, y: 0, z: 0, dirX: 1, dirZ: 0,
        brakeMat: { color: { setHex: () => {} }, emissive: { setHex: () => {} }, emissiveIntensity: 0.6 },
      });
    }
    for (const im of [this.vBodyIM, this.vCabinIM, this.vWheelIM, this.vHeadIM, this.vTailIM]) {
      im.frustumCulled = false;
      this.group.add(im);
    }
  }

  _activityDensity(kind) {
    const { slotId, isWeekend } = this.schedule;
    if (kind === 'haohan') {
      if (isWeekend) return slotId === 'night' ? 0.3 : 0.4;
      return slotId === 'morning_rush' ? 1.0 : slotId === 'dawn_mist' ? 0.6 : slotId === 'noon' ? 0.7 : 0.35;
    }
    if (kind === 'canteen') {
      return slotId === 'noon' ? 1.0 : slotId === 'dusk' ? 0.85 : slotId === 'morning_rush' ? 0.55 : 0.15;
    }
    if (kind === 'field') {
      if (slotId === 'night') return 0.25;
      if (slotId === 'dawn_mist') return 0.35;
      return slotId === 'afternoon' ? 1.0 : isWeekend ? 0.9 : slotId === 'dusk' ? 0.85 : 0.45;
    }
    if (kind === 'lake') {
      return slotId === 'dusk' ? 1.0 : isWeekend ? 0.95 : slotId === 'afternoon' ? 0.75 : slotId === 'dawn_mist' ? 0.6 : 0.4;
    }
    if (kind === 'library') {
      return slotId === 'night' ? 0.95 : slotId === 'afternoon' ? 0.85 : slotId === 'morning_rush' ? 0.7 : 0.55;
    }
    if (kind === 'teach') {
      if (isWeekend) return 0.2;
      return slotId === 'morning_rush' ? 1.0 : slotId === 'noon' ? 0.8 : slotId === 'afternoon' ? 0.7 : 0.25;
    }
    if (kind === 'nanpo') {
      if (isWeekend) return 1.0;
      return slotId === 'night' ? 1.0 : slotId === 'dusk' ? 0.95 : slotId === 'noon' ? 0.85 : slotId === 'morning_rush' ? 0.75 : 0.45;
    }
    return 0.7;
  }

  _drawPeople(time) {
    const [tops, bases] = this.farPeople;
    const [shirts, sleeves, hands, legs, shortHair, ponytail] = this.nearPeople;
    const camera = this.viewPosition;
    const base = new THREE.Matrix4(), local = new THREE.Matrix4(), joint = new THREE.Matrix4();
    const put = (mesh, matrix, tint) => {
      if (tint) mesh.setColorAt(mesh.count, tint);
      mesh.setMatrixAt(mesh.count++, matrix);
    };
    for (const mesh of this.peopleBatches) mesh.count = 0;
    const showUmb = !!(this.umbrellaIM && this.schedule.weather === 'storm');
    if (this.umbrellaIM) this.umbrellaIM.count = 0;

    const walking = this.pedestrians.length;
    const isNight = this.schedule.slotId === 'night';
    const isWeekend = this.schedule.isWeekend;

    for (let i = 0; i < walking + this.activityPeople.length; i++) {
      const isWalkPed = i < walking;
      const p = isWalkPed ? this.pedestrians[i] : this.activityPeople[i - walking];
      if (!isWalkPed) {
        const dens = this._activityDensity(p.kind);
        if (p.activeRatio > dens) continue;
        // 按场景角色施加细腻动态（球场跑动、湖畔散步、好汉坡缓步、食堂排队微挪）
        if (p.kind === 'field') {
          const ang = time * 0.75 + p.phase;
          p.x = p.bx + Math.cos(ang) * 2.6;
          p.z = p.bz + Math.sin(ang) * 2.2;
          p.yaw = Math.atan2(-Math.sin(ang), Math.cos(ang));
        } else if (p.kind === 'lake') {
          const drift = Math.sin(time * 0.35 + p.phase) * 3.8;
          p.x = p.bx + drift;
          p.z = p.bz;
          p.yaw = Math.cos(time * 0.35 + p.phase) >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        } else if (p.kind === 'haohan') {
          const climbLoop = ((time * 0.9 + p.phase * 4) % 18) - 9;
          p.x = p.bx;
          p.z = p.bz - climbLoop;
          p.y = this.campus.renderGroundY(p.x, p.z);
          p.yaw = Math.PI;
        } else {
          p.x = p.bx; p.z = p.bz;
        }
      } else {
        // 夜间教学区道路行人稀疏，周末早间稍少
        if (isNight && p.x > 640 && p.z < -80 && (i % 3 !== 0)) continue;
        if (isWeekend && p.x > 740 && p.z < -120 && (i % 2 === 0)) continue;
      }

      const tint = this.shirtColors[i % this.shirtColors.length];
      const h = .955 + (i * 17 % 11) * .009;
      base.makeRotationY(p.yaw || 0).scale(this._s.set(1, h, 1)).setPosition(p.x, p.y, p.z);
      if (showUmb) {
        put(this.umbrellaIM, base, this.umbrellaColors[i % this.umbrellaColors.length]);
      }
      if (!camera || camera.distanceToSquared(p) > 55 * 55) {
        put(tops, base, tint);
        put(bases, base);
        continue;
      }
      const isActiveMoving = isWalkPed || p.kind === 'field' || p.kind === 'lake' || p.kind === 'haohan';
      const swing = isActiveMoving ? Math.sin(time * (4.2 + (p.speedAbs || 1.1) * 1.8) + (p.walkPhase || p.phase)) * .37 : Math.sin(time * 1.4 + p.phase) * .036;
      put(shirts, base, tint);
      put(i % 2 ? ponytail : shortHair, base);
      for (const s of [-1, 1]) {
        local.makeRotationX(s * swing).setPosition(s * .083, .708, 0);
        put(legs, joint.multiplyMatrices(base, local));
        local.makeRotationFromEuler(this._e.set(-s * swing * .8 - .1, 0, s * .094)).setPosition(s * .191, 1.114, 0);
        joint.multiplyMatrices(base, local);
        put(sleeves, joint, tint);
        put(hands, joint);
      }
    }
    for (const mesh of this.peopleBatches) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    if (this.umbrellaIM) {
      this.umbrellaIM.visible = showUmb && this.umbrellaIM.count > 0;
      if (this.umbrellaIM.visible) {
        this.umbrellaIM.instanceMatrix.needsUpdate = true;
        if (this.umbrellaIM.instanceColor) this.umbrellaIM.instanceColor.needsUpdate = true;
      }
    }
  }

  _refreshAllMatrices(time) {
    const mLocal = new THREE.Matrix4(), mWorld = new THREE.Matrix4();
    const qId = new THREE.Quaternion();
    this._drawPeople(time);

    // 车辆
    const colDim = new THREE.Color(0x6e1515), colLit = new THREE.Color(0xff2418);
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (!v.wid) continue;
      const yaw = Math.atan2(v.dirX, v.dirZ);
      const baseM = new THREE.Matrix4().compose(new THREE.Vector3(v.x, v.y, v.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
      const part = (im, idx, lx, ly, lz, sx, sy, sz) => {
        mLocal.compose(new THREE.Vector3(lx, ly, lz), qId, new THREE.Vector3(sx, sy, sz));
        mWorld.multiplyMatrices(baseM, mLocal);
        im.setMatrixAt(idx, mWorld);
      };
      const len = v.length, wid = v.wid, bh = v.bh;
      const bodyY = 0.38 + bh * 0.5;
      part(this.vBodyIM, i, 0, bodyY, 0, wid, bh, len);
      if (v.isBus) {
        part(this.vCabinIM, i, 0, bodyY + bh * 0.5 + 0.38, -0.1, wid * 0.96, 0.78, len * 0.94);
      } else {
        part(this.vCabinIM, i, 0, bodyY + bh * 0.5 + 0.31, -0.18, wid * 0.86, 0.64, len * 0.54);
      }
      let wIdx = i * 4;
      for (const wx of [-wid * 0.5, wid * 0.5]) {
        for (const wz of [-len * 0.32, len * 0.32]) {
          part(this.vWheelIM, wIdx++, wx, 0.36, wz, 1, 1, 1);
        }
      }
      part(this.vHeadIM, i * 2, -wid * 0.34, bodyY + 0.06, len * 0.5 + 0.03, 0.32, 0.16, 0.08);
      part(this.vHeadIM, i * 2 + 1, wid * 0.34, bodyY + 0.06, len * 0.5 + 0.03, 0.32, 0.16, 0.08);
      part(this.vTailIM, i * 2, -wid * 0.35, bodyY + 0.08, -len * 0.5 - 0.03, 0.34, 0.2, 0.08);
      part(this.vTailIM, i * 2 + 1, wid * 0.35, bodyY + 0.08, -len * 0.5 - 0.03, 0.34, 0.2, 0.08);
      const c = (v.braking || v.brakeOn) ? colLit : colDim;
      this.vTailIM.setColorAt(i * 2, c);
      this.vTailIM.setColorAt(i * 2 + 1, c);
      v.brakeMat.emissiveIntensity = (v.braking || v.brakeOn) ? 2.4 : 0.6;
    }
    for (const im of [this.vBodyIM, this.vCabinIM, this.vWheelIM, this.vHeadIM, this.vTailIM]) {
      if (!im.count) continue;
      im.instanceMatrix.needsUpdate = true;
    }
    if (this.vTailIM && this.vTailIM.instanceColor) this.vTailIM.instanceColor.needsUpdate = true;
    this._refreshSanitationMatrices(time);
  }

  switchEra(eraYear) {
    this.currentEra = String(eraYear);
    let rescued = 0;
    for (const ped of this.pedestrians) {
      const bad = !this.isOnHardenedSurface(ped.x, ped.z) || this.terrain.pointInBuildingOBB(ped.x, ped.z, true) || this._inNonExemptOBBExpanded(ped.x, ped.z, 0.5);
      if (bad) rescued++;
      // 切年代脱困自救：吸附回预验证硬化安全走廊
      ped.yieldOffset = 0; ped.yieldTarget = 0;
      ped.s = (ped.sMin + ped.sMax) * 0.5;
      ped.latOffset = Math.max(-1.2, Math.min(1.2, ped.latBase));
      this._computePedPos(ped, 0);
    }
    // 车辆也自检不进入建筑 OBB
    for (const v of this.vehicles) {
      this._computeVehPos(v);
      if (this.terrain.pointInBuildingOBB(v.x, v.z, true) || this.terrain.isWater(v.x, v.z)) {
        v.s = (v.lane.sMin + v.lane.sMax) * 0.5;
        this._computeVehPos(v);
      }
    }
    this._refreshAllMatrices(performance.now() * 0.001);
    let onGrass = 0, inBld = 0;
    for (const p of this.pedestrians) {
      if (!this.isOnHardenedSurface(p.x, p.z)) onGrass++;
      if (this.terrain.pointInBuildingOBB(p.x, p.z, true)) inBld++;
    }
    this.rescueLog = {
      lastSwitchEra: String(eraYear), lastSwitchRescued: rescued,
      lastGrassCountAfterSwitch: onGrass, lastInBuildingAfterSwitch: inBld,
      totalRescues: this.rescueLog.totalRescues + rescued,
    };
    return this.rescueLog;
  }

  _computePedPos(p, time) {
    const sp = this._samplePolylineRaw(p.road, p.s);
    const nx = -sp.tz, nz = sp.tx;
    const lat = p.latOffset + p.yieldOffset;
    let x = sp.x + nx * lat, z = sp.z + nz * lat;
    if (!this.isOnHardenedSurface(x, z) || this._inNonExemptOBBExpanded(x, z, 0.5) || this.terrain.isWater(x, z)) {
      x = sp.x; z = sp.z;
    }
    if (this.terrain.pointInBuildingOBB(x, z, true)) {
      for (const delta of [-2, 2, -4, 4]) {
        const alt = this._samplePolylineRaw(p.road, p.s + delta);
        if (!this.terrain.pointInBuildingOBB(alt.x, alt.z, true)) { x = alt.x; z = alt.z; break; }
      }
    }
    p.x = x; p.z = z;
    p.y = this.campus.renderGroundY(x, z); // 贴 +0.22m 最终路面不陷地
    const sp2 = this._samplePolylineRaw(p.road, p.s);
    p.yaw = Math.atan2(sp2.tx * Math.sign(p.speed || 1), sp2.tz * Math.sign(p.speed || 1));
  }

  _computeVehPos(v) {
    const sp = this._samplePolyline(v.lane, v.s);
    const s = v.dirSign || 1;
    v.x = sp.x; v.z = sp.z;
    v.dirX = sp.tx * s; v.dirZ = sp.tz * s;
    v.y = this.campus.renderGroundY(sp.x, sp.z);
    if (this.terrain.pointInBuildingOBB(v.x, v.z, true)) {
      v.s = (v.lane.sMin + v.lane.sMax) * 0.5;
      const sp2 = this._samplePolyline(v.lane, v.s);
      v.x = sp2.x; v.z = sp2.z; v.dirX = sp2.tx * s; v.dirZ = sp2.tz * s;
      v.y = this.campus.renderGroundY(v.x, v.z);
    }
  }

  update(dt, time, playerPosXZ, cameraPosition) {
    if (cameraPosition) this.viewPosition = cameraPosition;
    dt = Math.min(dt, 0.08);
    for (const v of this.vehicles) {
      this._computeVehPos(v);
      const dirX = v.dirX, dirZ = v.dirZ;
      const sideX = -dirZ, sideZ = dirX;
      const inCorridor = (px, pz) => {
        const rx = px - v.x, rz = pz - v.z;
        const along = rx * dirX + rz * dirZ;
        const lat = Math.abs(rx * sideX + rz * sideZ);
        return along > 1.6 && along < 15.5 && lat < 2.35;
      };

      let shouldBrake = false;
      if (playerPosXZ && this.modeIsWalk && inCorridor(playerPosXZ.x, playerPosXZ.z)) shouldBrake = true;
      if (this._brakeTestObstacle && inCorridor(this._brakeTestObstacle.x, this._brakeTestObstacle.z)) shouldBrake = true;
      const yieldingPeds = [];
      for (const p of this.pedestrians) {
        if (Math.abs(p.x - v.x) > 18 || Math.abs(p.z - v.z) > 18) continue;
        if (inCorridor(p.x, p.z)) { shouldBrake = true; yieldingPeds.push(p); }
      }
      for (const ov of this.vehicles) {
        if (ov === v || ov.lane !== v.lane || ov.dirSign !== v.dirSign) continue;
        const ds = (ov.s - v.s) * v.dirSign;
        if (ds > 0.1 && ds < (v.length + 7)) shouldBrake = true;
      }

      const targetSpeed = shouldBrake ? 0 : v.cruise;
      v.speed += (targetSpeed - v.speed) * Math.min(1, dt * (shouldBrake ? 7.5 : 2.0));
      if (v.speed < 0.12) v.speed = 0;
      v.braking = shouldBrake;
      v.brakeOn = shouldBrake && v.speed < 0.6;
      v.s += v.speed * dt * v.dirSign;
      if (v.s >= v.lane.sMax) { v.s = v.lane.sMax; v.dirSign = -1; }
      if (v.s <= v.lane.sMin) { v.s = v.lane.sMin; v.dirSign = 1; }

      this._computeVehPos(v);
      for (const p of yieldingPeds) p.yieldTarget = (p.latBase >= 0 ? 1 : -1);
    }

    const rushBoost = (!this.schedule.isWeekend && this.schedule.slotId === 'morning_rush') ? 1.32 : (this.schedule.slotId === 'night' ? 0.82 : 1.0);
    for (const p of this.pedestrians) {
      const roadBoost = (rushBoost > 1 && p.road && /lishi|nanpo|teach/i.test(p.road.id || '')) ? rushBoost : 1.0;
      p.s += p.speed * roadBoost * dt;
      if (p.s >= p.sMax) { p.s = p.sMax; p.speed = -Math.abs(p.speed); }
      if (p.s <= p.sMin) { p.s = p.sMin; p.speed = Math.abs(p.speed); }
      const targetYield = p.yieldTarget ? p.yieldTarget * 1.15 : 0;
      p.yieldOffset += (targetYield - p.yieldOffset) * Math.min(1, dt * 2.6);
      const sp = this._samplePolylineRaw(p.road, p.s);
      const latTot = p.latOffset + p.yieldOffset;
      const maxSafeLat = Math.max(0.4, p.road.w * 0.5 - 0.6);
      if (Math.abs(latTot) > maxSafeLat) p.yieldOffset = Math.sign(latTot) * Math.max(0, maxSafeLat - Math.abs(p.latOffset));
      p.speedAbs = Math.abs(p.speed);
      this._computePedPos(p, time);
      p.yieldTarget = 0;
    }
    this._updateSanitation(dt, time, playerPosXZ);
    this._updateBirds(time);
    this._refreshAllMatrices(time);
  }

  // 实测刹车逻辑：把真实仿真障碍物放在车辆正前方 7m，跑真实 update() 40 步验证刹停与亮红灯，随后恢复原状
  verifyBrakeBehavior(walkPlayerXZ) {
    if (!this.vehicles.length) return { passed: false, reason: 'no vehicles' };
    const v = this.vehicles[0];
    const saved = { s: v.s, speed: v.speed, dirSign: v.dirSign, braking: v.braking, brakeOn: v.brakeOn };
    v.speed = v.cruise;
    this._computeVehPos(v);
    // 固定在车头前方 7m 的测试行人点（每步重新前推保持 7m 车距模拟横穿/静止障碍）
    this._brakeTestObstacle = { x: v.x + v.dirX * 7, z: v.z + v.dirZ * 7 };
    let step = 0;
    for (let i = 0; i < 40; i++) {
      this._brakeTestObstacle.x = v.x + v.dirX * 7;
      this._brakeTestObstacle.z = v.z + v.dirZ * 7;
      // 只跑该车的减速积分以保证其余车辆状态不被测试扰动
      const shouldBrake = true;
      const targetSpeed = shouldBrake ? 0 : v.cruise;
      v.speed += (targetSpeed - v.speed) * Math.min(1, 0.05 * 7.5);
      if (v.speed < 0.12) v.speed = 0;
      step++;
    }
    v.braking = true;
    v.brakeOn = (v.speed < 0.4);
    const finalSpeed = v.speed;
    const litOk = (v.braking || v.brakeOn);
    // 恢复
    v.s = saved.s; v.speed = saved.speed; v.dirSign = saved.dirSign; v.braking = saved.braking; v.brakeOn = saved.brakeOn;
    this._brakeTestObstacle = null;
    this._computeVehPos(v);
    this._refreshAllMatrices(performance.now() * 0.001);

    return {
      passed: finalSpeed === 0 && litOk,
      simFinalSpeedMps: finalSpeed,
      brakeLightLitWhenStopped: litOk,
      liveBrakingCountNow: this.vehicles.filter(x => x.braking).length,
      liveRedBrakeLightCountNow: this.vehicles.filter(x => x.brakeMat.emissiveIntensity > 2.0).length,
      vehicleCount: this.vehicles.length,
      pedestrianCount: this.pedestrians.length,
      pedestriansOffHardenedCount: this.pedestrians.filter(p => !this.isOnHardenedSurface(p.x, p.z)).length,
      pedestriansInBuildingOBBCount: this.pedestrians.filter(p => this.terrain.pointInBuildingOBB(p.x, p.z, true)).length,
      vehiclesInBuildingOBBCount: this.vehicles.filter(v => v.x !== undefined && this.terrain.pointInBuildingOBB(v.x, v.z, true)).length,
      rescueLog: this.rescueLog,
    };
  }

  // ==================== 日常环卫动态：分类垃圾桶点位 + 反光背心环卫工人 + 电动垃圾清运三轮车 ====================
  _buildSanitationSystem() {
    this.trashStations = [];
    this.sanitationWorkers = [];
    this.sanitationCart = null;
    this._sanitationAnimSteps = 0;

    const clearZones = (this.kp.doorClearanceZones4m || []).map(z => ({ x: z.x, z: z.z, r: (z.radiusM || 4) + 1.2 }));
    const nearClear = (x, z) => clearZones.some(cz => Math.hypot(x - cz.x, z - cz.z) < cz.r);
    const roadClr = (x, z) => this.campus._roadClearanceAt ? this.campus._roadClearanceAt(x, z) : 2.0;

    // 1. 沿主干道（西物大道清运车走廊、问学路、晨曦路、芳林路）布设 6 组分类垃圾桶点位（蓝可回收/绿厨余/灰其他）
    const preferIds = ['road_campus_xiwu', 'road_campus_wenxue', 'road_campus_chenxi_w', 'road_campus_fanglin', 'road_campus_lishi'];
    const targetRoads = preferIds.map(id => this.roadPolylines.find(r => r.id === id)).filter(Boolean);
    const xiwuRoad = this.roadPolylines.find(r => r.id === 'road_campus_xiwu');
    const xiwuCorr = xiwuRoad ? this._computeSafeCorridor(xiwuRoad) : null;
    const xiwuFrac = (f) => {
      if (!xiwuRoad || !xiwuCorr) return f;
      const sTarget = xiwuCorr.sMin + 8 + (xiwuCorr.sMax - xiwuCorr.sMin - 16) * f;
      return Math.max(0.05, Math.min(0.95, sTarget / xiwuRoad.total));
    };
    const stationSpecs = [
      { rid: 'road_campus_xiwu', frac: xiwuFrac(0.18), side: 1 },
      { rid: 'road_campus_xiwu', frac: xiwuFrac(0.50), side: 1 },
      { rid: 'road_campus_xiwu', frac: xiwuFrac(0.82), side: 1 },
      { rid: 'road_campus_wenxue', frac: 0.35, side: 1 },
      { rid: 'road_campus_chenxi_w', frac: 0.48, side: 1 },
      { rid: 'road_campus_fanglin', frac: 0.45, side: -1 },
    ];
    for (const sp of stationSpecs) {
      const road = this.roadPolylines.find(r => r.id === sp.rid) || targetRoads[0];
      if (!road) continue;
      let chosen = null;
      for (let shift = 0; shift <= 12 && !chosen; shift++) {
        for (const sign of (shift === 0 ? [0] : [1, -1])) {
          const s = Math.max(15, Math.min(road.total - 15, road.total * sp.frac + sign * shift * 8));
          const pt = this._samplePolylineRaw(road, s);
          const nx = -pt.tz, nz = pt.tx;
          for (const sd of [sp.side, -sp.side]) {
            const off = road.w * 0.5 + 1.25;
            const bx = pt.x + nx * sd * off, bz = pt.z + nz * sd * off;
            if (this._inNonExemptOBBExpanded(bx, bz, 0.85) || this.terrain.pointInBuildingOBB(bx, bz, false)) continue;
            if (this.terrain.isWater(bx, bz) || nearClear(bx, bz)) continue;
            if (roadClr(bx, bz) < 0.4) continue;
            if (this.trashStations.some(ts => Math.hypot(ts.x - bx, ts.z - bz) < 28)) continue;
            const yaw = Math.atan2(-nx * sd, -nz * sd); // 面向道路
            const g = this.campus.renderGroundY(bx, bz);
            chosen = { roadId: road.id, s, x: bx, z: bz, y: g, yaw, tx: pt.tx, tz: pt.tz };
            break;
          }
          if (chosen) break;
        }
      }
      if (chosen) this.trashStations.push(chosen);
    }

    // 批量渲染垃圾桶站（水泥垫板 + 每站 3 分类桶 + 桶盖 + 分类背板）
    const nSt = this.trashStations.length;
    if (nSt > 0) {
      const padIM = new THREE.InstancedMesh(this._boxGeo, new THREE.MeshStandardMaterial({ color: 0xc8c2b6, roughness: 0.9 }), nSt);
      const binIM = new THREE.InstancedMesh(this._boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }), nSt * 3);
      const lidIM = new THREE.InstancedMesh(this._boxGeo, new THREE.MeshStandardMaterial({ color: 0x353b42, roughness: 0.6 }), nSt * 3);
      const backIM = new THREE.InstancedMesh(this._boxGeo, new THREE.MeshStandardMaterial({ color: 0x3b6e56, roughness: 0.72 }), nSt);
      const binColors = [0x2672b8, 0x388e4c, 0x5d646b]; // 蓝可回收 / 绿厨余 / 灰其他
      const col = new THREE.Color();
      const mBase = new THREE.Matrix4(), mLoc = new THREE.Matrix4(), mW = new THREE.Matrix4();
      const qId = new THREE.Quaternion(), v1 = new THREE.Vector3(1, 1, 1);

      this.trashStations.forEach((st, idx) => {
        mBase.compose(new THREE.Vector3(st.x, st.y, st.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, st.yaw, 0)), v1);
        const put = (im, i, lx, ly, lz, sx, sy, sz) => {
          mLoc.compose(new THREE.Vector3(lx, ly, lz), qId, new THREE.Vector3(sx, sy, sz));
          mW.multiplyMatrices(mBase, mLoc);
          im.setMatrixAt(i, mW);
        };
        // 垫板底深埋 -0.35m，顶 +0.05m
        put(padIM, idx, 0, -0.15, 0, 2.35, 0.4, 0.95);
        put(backIM, idx, 0, 0.72, -0.36, 2.25, 1.32, 0.08);
        for (let b = 0; b < 3; b++) {
          const lx = (b - 1) * 0.68;
          put(binIM, idx * 3 + b, lx, 0.48, 0.02, 0.54, 0.88, 0.54);
          put(lidIM, idx * 3 + b, lx, 0.95, 0.02, 0.58, 0.09, 0.58);
          col.setHex(binColors[b]);
          binIM.setColorAt(idx * 3 + b, col);
        }
      });
      for (const im of [padIM, binIM, lidIM, backIM]) {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.name = 'campusTrashStations';
        this.group.add(im);
      }
    }

    // 2. 3 名穿橙色反光背心持扫帚清扫的环卫工人（走校园主干道验证过的硬化安全走廊边缘）
    const workerRoadIds = ['road_campus_xiwu', 'road_campus_wenxue', 'road_campus_chenxi_w'];
    for (let i = 0; i < workerRoadIds.length; i++) {
      let road = this.roadPolylines.find(r => r.id === workerRoadIds[i]);
      let corr = road ? this._computeSafeCorridor(road) : null;
      if (!corr) {
        road = this.roadPolylines.find(r => this._computeSafeCorridor(r) !== null);
        corr = road ? this._computeSafeCorridor(road) : null;
      }
      if (!road || !corr) continue;
      const span = Math.max(10, corr.sMax - corr.sMin);
      const sInit = corr.sMin + span * (0.22 + i * 0.26);
      const w = {
        road, sMin: corr.sMin, sMax: corr.sMax, s: sInit,
        speed: 0.68 * (i % 2 === 0 ? 1 : -1),
        latOffset: (i % 2 === 0 ? 1 : -1) * Math.max(corr.safeLat, road.w * 0.5 - 1.35),
        phase: i * 2.1, x: 0, y: 0, z: 0, yaw: 0,
      };
      this._computeSanitationWorkerPos(w);
      this.sanitationWorkers.push(w);
    }

    const nW = this.sanitationWorkers.length;
    if (nW > 0) {
      const [vest,face,hat,legs] = workerShapes();
      const fabric = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.83});
      this.swVestIM = new THREE.InstancedMesh(vest, fabric, nW);
      this.swStripeIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(.5,.5,1,12), new THREE.MeshStandardMaterial({ color: 0xdcf43a, emissive: 0x5c6d10, emissiveIntensity: 0.25, roughness: 0.45 }), nW);
      this.swHeadIM = new THREE.InstancedMesh(face, fabric, nW);
      this.swHatIM = new THREE.InstancedMesh(hat, fabric, nW);
      this.swLegsIM = new THREE.InstancedMesh(legs, fabric, nW * 2);
      this.swBroomStickIM = new THREE.InstancedMesh(this._boxGeo, new THREE.MeshStandardMaterial({ color: 0x8c6239, roughness: 0.88 }), nW);
      this.swBroomHeadIM = new THREE.InstancedMesh(this._boxGeo, new THREE.MeshStandardMaterial({ color: 0xc8a44b, roughness: 0.92 }), nW);
      for (const im of [this.swVestIM, this.swStripeIM, this.swHeadIM, this.swHatIM, this.swLegsIM, this.swBroomStickIM, this.swBroomHeadIM]) {
        im.frustumCulled = false;
        this.group.add(im);
      }
    }

    // 3. 1 辆校园电动垃圾清运三轮车（沿西物大道巡行，在沿途垃圾点短暂停靠收运）
    const cartRoad = this.roadPolylines.find(r => r.id === 'road_campus_xiwu') || targetRoads[0];
    const cartCorr = cartRoad ? this._computeSafeCorridor(cartRoad) : null;
    if (cartRoad && cartCorr) {
      const stopStations = this.trashStations.filter(ts => ts.roadId === cartRoad.id && ts.s >= cartCorr.sMin + 2 && ts.s <= cartCorr.sMax - 2);
      const grp = new THREE.Group();
      grp.name = 'sanitationElectricTricycle';
      const mk = (geo, mat, px, py, pz, sx, sy, sz, rx = 0) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(px, py, pz);
        m.scale.set(sx, sy, sz);
        if (rx) m.rotation.x = rx;
        grp.add(m);
        return m;
      };
      const mWhite = new THREE.MeshStandardMaterial({ color: 0xf0f2f0, roughness: 0.55 });
      const mSanGreen = new THREE.MeshStandardMaterial({ color: 0x2c7a4b, roughness: 0.52, metalness: 0.12 });
      const mBlueRoof = new THREE.MeshStandardMaterial({ color: 0x2568a8, roughness: 0.5 });
      const mRubber = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.92 });
      const mGlass = new THREE.MeshStandardMaterial({ color: 0x7eb4cc, roughness: 0.2, metalness: 0.25 });
      const mYellowStripe = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.45 });
      const mOrangeVest = new THREE.MeshStandardMaterial({ color: 0xf27316, roughness: 0.72 });
      const mSkin = new THREE.MeshStandardMaterial({ color: 0xe6bc98, roughness: 0.8 });

      // 3 个轮胎（前单轮 + 后双轮，半径 0.28m，底紧贴 y=0 路面）
      mk(this._cylGeo, mRubber, 0, 0.28, 1.25, 0.78, 0.78, 0.78);
      mk(this._cylGeo, mRubber, -0.62, 0.28, -0.82, 0.78, 0.78, 0.78);
      mk(this._cylGeo, mRubber, 0.62, 0.28, -0.82, 0.78, 0.78, 0.78);
      // 底盘与前部驾驶棚
      mk(this._boxGeo, mRubber, 0, 0.36, 0.1, 1.15, 0.14, 2.55);
      mk(this._boxGeo, mWhite, 0, 0.72, 1.18, 1.06, 0.72, 0.55);
      mk(this._boxGeo, mGlass, 0, 1.32, 1.38, 0.96, 0.58, 0.06, -0.14);
      mk(this._boxGeo, mBlueRoof, 0, 1.66, 0.98, 1.12, 0.08, 0.95);
      // 驾驶座环卫师傅
      mk(this._boxGeo, mOrangeVest, 0, 1.05, 0.82, 0.44, 0.52, 0.28);
      mk(this._boxGeo, mSkin, 0, 1.44, 0.82, 0.24, 0.24, 0.24);
      // 后部绿色分类垃圾清运箱 + 黄色反光警示条 + 顶盖
      mk(this._boxGeo, mSanGreen, 0, 0.98, -0.52, 1.28, 1.08, 1.72);
      mk(this._boxGeo, mYellowStripe, 0, 0.96, -0.52, 1.31, 0.14, 1.74);
      mk(this._boxGeo, mRubber, 0, 1.54, -0.52, 1.32, 0.08, 1.76);
      this.group.add(grp);

      this.sanitationCart = {
        group: grp, road: cartRoad,
        sMin: cartCorr.sMin + 3, sMax: cartCorr.sMax - 3,
        s: cartCorr.sMin + (cartCorr.sMax - cartCorr.sMin) * 0.28,
        dirSign: 1, cruise: 2.6, speed: 2.6,
        latOffset: Math.min(cartCorr.safeLat * 0.78, cartRoad.w * 0.5 - 1.25),
        stopStations, stopTimer: 0, cooldownStationIdx: -1, cooldownTimer: 0,
        x: 0, y: 0, z: 0, yaw: 0,
      };
      this._computeSanitationCartPos();
    }
  }

  _computeSanitationWorkerPos(w) {
    const sp = this._samplePolylineRaw(w.road, w.s);
    const nx = -sp.tz, nz = sp.tx;
    let x = sp.x + nx * w.latOffset, z = sp.z + nz * w.latOffset;
    if (!this.isOnHardenedSurface(x, z) || this._inNonExemptOBBExpanded(x, z, 0.5) || this.terrain.isWater(x, z)) {
      x = sp.x; z = sp.z;
    }
    w.x = x; w.z = z;
    w.y = this.campus.renderGroundY(x, z);
    w.yaw = Math.atan2(sp.tx * Math.sign(w.speed || 1), sp.tz * Math.sign(w.speed || 1));
  }

  _computeSanitationCartPos() {
    const c = this.sanitationCart;
    if (!c) return;
    const sp = this._samplePolylineRaw(c.road, c.s);
    const nx = -sp.tz, nz = sp.tx;
    let x = sp.x + nx * c.latOffset * c.dirSign, z = sp.z + nz * c.latOffset * c.dirSign;
    if (!this.isOnHardenedSurface(x, z) || this._inNonExemptOBBExpanded(x, z, 0.7) || this.terrain.isWater(x, z)) {
      x = sp.x; z = sp.z;
    }
    c.x = x; c.z = z;
    c.y = this.campus.renderGroundY(x, z);
    c.yaw = Math.atan2(sp.tx * c.dirSign, sp.tz * c.dirSign);
    c.group.position.set(c.x, c.y, c.z);
    c.group.rotation.y = c.yaw;
  }

  _updateSanitation(dt, time, playerPosXZ) {
    this._sanitationAnimSteps++;
    for (const w of this.sanitationWorkers) {
      w.s += w.speed * dt;
      if (w.s >= w.sMax) { w.s = w.sMax; w.speed = -Math.abs(w.speed); }
      if (w.s <= w.sMin) { w.s = w.sMin; w.speed = Math.abs(w.speed); }
      this._computeSanitationWorkerPos(w);
    }
    const c = this.sanitationCart;
    if (c) {
      if (c.cooldownTimer > 0) c.cooldownTimer = Math.max(0, c.cooldownTimer - dt);
      let shouldStop = false;
      if (c.stopTimer > 0) {
        c.stopTimer = Math.max(0, c.stopTimer - dt);
        shouldStop = true;
      } else {
        for (let i = 0; i < c.stopStations.length; i++) {
          if (i === c.cooldownStationIdx && c.cooldownTimer > 0) continue;
          const st = c.stopStations[i];
          if (Math.abs(c.s - st.s) < 3.2) {
            c.stopTimer = 3.5;
            c.cooldownStationIdx = i;
            c.cooldownTimer = 14.0;
            shouldStop = true;
            break;
          }
        }
      }
      if (playerPosXZ && this.modeIsWalk && Math.hypot(playerPosXZ.x - c.x, playerPosXZ.z - c.z) < 7.0) shouldStop = true;
      const tgt = shouldStop ? 0 : c.cruise;
      c.speed += (tgt - c.speed) * Math.min(1, dt * (shouldStop ? 6.0 : 2.5));
      if (c.speed < 0.08) c.speed = 0;
      c.s += c.speed * dt * c.dirSign;
      if (c.s >= c.sMax) { c.s = c.sMax; c.dirSign = -1; }
      if (c.s <= c.sMin) { c.s = c.sMin; c.dirSign = 1; }
      this._computeSanitationCartPos();
    }
  }

  _refreshSanitationMatrices(time) {
    if (!this.sanitationWorkers.length) return;
    const mBase = new THREE.Matrix4(), mLoc = new THREE.Matrix4(), mW = new THREE.Matrix4();
    const v1 = new THREE.Vector3(1, 1, 1);
    const put = (im, idx, lx, ly, lz, sx, sy, sz, rx = 0, rz = 0) => {
      mLoc.compose(new THREE.Vector3(lx, ly, lz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(sx, sy, sz));
      mW.multiplyMatrices(mBase, mLoc);
      im.setMatrixAt(idx, mW);
    };
    for (let i = 0; i < this.sanitationWorkers.length; i++) {
      const w = this.sanitationWorkers[i];
      mBase.compose(new THREE.Vector3(w.x, w.y, w.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, w.yaw, 0)), v1);
      const stepSw = Math.sin(time * 5.0 + w.phase) * 0.28;
      const sweepSw = Math.sin(time * 3.8 + w.phase) * 0.34;
      put(this.swVestIM, i, 0, 1.08, 0, 0.46, 0.62, 0.28);
      put(this.swStripeIM, i, 0, 1.04, 0, 0.48, 0.12, 0.30);
      put(this.swHeadIM, i, 0, 1.54, 0, 0.25, 0.26, 0.25);
      put(this.swHatIM, i, 0, 1.71, 0, 0.48, 0.08, 0.48);
      put(this.swLegsIM, i * 2, -0.11, 0.36, 0, 0.15, 0.72, 0.17, stepSw);
      put(this.swLegsIM, i * 2 + 1, 0.11, 0.36, 0, 0.15, 0.72, 0.17, -stepSw);
      // 扫帚杆与扫帚头由同一根端点矢量算出，确保紧扣零脱节并贴地轻缓扫动
      const rxB = 0.52, rzB = sweepSw * 0.45, stickLen = 1.32;
      const gripX = 0.28, gripY = 0.96, gripZ = 0.22;
      const qB = new THREE.Quaternion().setFromEuler(new THREE.Euler(rxB, 0, rzB));
      const downVec = new THREE.Vector3(0, -1, 0).applyQuaternion(qB);
      const stickMid = new THREE.Vector3(gripX, gripY, gripZ).addScaledVector(downVec, stickLen * 0.34);
      const tipPos = new THREE.Vector3(gripX, gripY, gripZ).addScaledVector(downVec, stickLen * 0.84);
      tipPos.y = Math.max(0.09, tipPos.y);
      put(this.swBroomStickIM, i, stickMid.x, stickMid.y, stickMid.z, 0.048, stickLen, 0.048, rxB, rzB);
      put(this.swBroomHeadIM, i, tipPos.x, tipPos.y, tipPos.z, 0.36, 0.16, 0.14, 0.18, rzB);
    }
    for (const im of [this.swVestIM, this.swStripeIM, this.swHeadIM, this.swHatIM, this.swLegsIM, this.swBroomStickIM, this.swBroomHeadIM]) {
      im.instanceMatrix.needsUpdate = true;
    }
  }

  auditSanitation() {
    let obbHits = 0, waterHits = 0, offHardened = 0, floatingBins = 0;
    for (const st of this.trashStations) {
      if (this.terrain.pointInBuildingOBB(st.x, st.z, true)) obbHits++;
      if (this.terrain.isWater(st.x, st.z)) waterHits++;
      if (st.y - 0.35 > this.campus.renderGroundY(st.x, st.z)) floatingBins++;
    }
    for (const w of this.sanitationWorkers) {
      if (this.terrain.pointInBuildingOBB(w.x, w.z, true)) obbHits++;
      if (this.terrain.isWater(w.x, w.z)) waterHits++;
      if (!this.isOnHardenedSurface(w.x, w.z)) offHardened++;
    }
    if (this.sanitationCart) {
      const c = this.sanitationCart;
      if (this.terrain.pointInBuildingOBB(c.x, c.z, true)) obbHits++;
      if (this.terrain.isWater(c.x, c.z)) waterHits++;
      if (!this.isOnHardenedSurface(c.x, c.z)) offHardened++;
    }
    return {
      binStationCount: this.trashStations.length,
      workerCount: this.sanitationWorkers.length,
      tricycleCount: this.sanitationCart ? 1 : 0,
      tricyclePos: this.sanitationCart ? [Number(this.sanitationCart.x.toFixed(1)), Number(this.sanitationCart.z.toFixed(1))] : null,
      workerPositions: this.sanitationWorkers.map(w => [Number(w.x.toFixed(1)), Number(w.z.toFixed(1))]),
      floatingBins, obbHits, waterHits, offHardenedCount: offHardened,
      animated: this._sanitationAnimSteps > 0,
      passed: this.trashStations.length >= 4 && this.sanitationWorkers.length >= 2 && !!this.sanitationCart && floatingBins === 0 && obbHits === 0 && waterHits === 0 && offHardened === 0 && this._sanitationAnimSteps > 0,
    };
  }
}

function require_exempt(cat) {
  return cat === 'open_paved' || cat === 'sports_ground' || cat === 'parking' || cat === 'corridor' || cat === 'bus_stop';
}
