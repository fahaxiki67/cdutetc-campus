// 成理工程 · 五大核心区域高精度写实细节 & 南坡烟火气 & 乐山晨雾 & 夜间动态灯光（v46）
// 严格遵守 +0 新增 WebGL 纹理红线：全量 InstancedMesh 合批 + 共享材质 + 轻量数学 Shader。
import * as THREE from 'three';

function makeSeededRand(seedInit = 20270102) {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function addInstanceMatrices(group, geo, mat, entries, name, castShadow = false) {
  if (!entries.length) return null;
  const im = new THREE.InstancedMesh(geo, mat, entries.length);
  im.name = name;
  im.castShadow = castShadow;
  im.receiveShadow = true;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const e = new THREE.Euler();
  const col = new THREE.Color();
  let hasColor = false;
  for (let i = 0; i < entries.length; i++) {
    const it = entries[i];
    p.set(it.x, it.y, it.z);
    e.set(it.rx || 0, it.ry || 0, it.rz || 0);
    q.setFromEuler(e);
    sc.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
    m4.compose(p, q, sc);
    im.setMatrixAt(i, m4);
    if (it.color !== undefined && it.color !== null) {
      col.setHex(it.color);
      im.setColorAt(i, col);
      hasColor = true;
    }
  }
  im.instanceMatrix.needsUpdate = true;
  if (hasColor && im.instanceColor) im.instanceColor.needsUpdate = true;
  group.add(im);
  return im;
}

export function buildCampusRealismDetails({ worldRoot, bundle, terrain, campus, quality = 'high' }) {
  const isLow = quality === 'low';
  const root = new THREE.Group();
  root.name = 'campusRealismV46Group';
  worldRoot.add(root);

  const rand = makeSeededRand(460222);
  const groundY = (x, z) => (campus && typeof campus.renderGroundY === 'function'
    ? campus.renderGroundY(x, z)
    : terrain.sampleOfficialY(x, z));

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
  const discGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.06, 6);
  const rockGeo = new THREE.OctahedronGeometry(0.75, 0);

  // ---------------------------------------------------------------
  // 1. 路面井盖、排水沟雨水篦子、路面修补斑驳与西校门阻车石（五大区优先）
  // ---------------------------------------------------------------
  const manholes = [];
  const drains = [];
  const roadPatches = [];
  const bollards = [];

  // 西校门广场周边：阻车石 + 雨水篦子 + 夜间地埋投光灯
  const westLights = [];
  for (let i = -3; i <= 3; i++) {
    const bx = 2.5 + i * 4.4;
    const bz = -18.5;
    if (!terrain.isWater(bx, bz)) {
      const y = groundY(bx, bz);
      bollards.push({ x: bx, y: y + 0.34, z: bz, sx: 0.38, sy: 0.68, sz: 0.38, color: 0xbcb6aa });
    }
  }
  for (const [lx, lz] of [[0, -29], [8, -29], [16, -29], [24, -29], [-6, -24], [30, -24]]) {
    const y = groundY(lx, lz);
    westLights.push({ x: lx, y: y + 0.07, z: lz, sx: 0.55, sy: 0.1, sz: 0.55, color: 0xffd28a });
  }
  for (const [dx, dz, rot] of [
    [-22, -22, 0.12], [18, -14, 0.12], [44, -26, 0.15],
    [553, 210, 0.04], [563, 170, 0.04], [553, 132, 0.04], [563, 86, 0.05],
    [560, 20, 0.06], [570, -35, 0.08], [685, -56, 0], [722, -56, 0],
    [762, -165, 0.05], [762, -220, 0.05], [218, -96, 0.08], [176, -96, 0.08],
  ]) {
    if (terrain.isWater(dx, dz)) continue;
    const y = groundY(dx, dz);
    drains.push({ x: dx, y: y + 0.03, z: dz, ry: rot, sx: 0.72, sy: 0.06, sz: 0.42, color: 0x3b4046 });
  }

  // 沿核心道路每隔一段放置铸铁圆形井盖与沥青修补斑驳块
  const focusRoadIds = new Set([
    'road_campus_lishi', 'road_campus_west_main', 'road_campus_wenxue',
    'road_campus_lake', 'road_campus_north', 'road_campus_teach',
  ]);
  const roads = (bundle && bundle.roads) ? bundle.roads : [];
  for (const r of roads) {
    if (!r.points || r.points.length < 2) continue;
    const isFocus = focusRoadIds.has(r.id) || /lishi|nanpo|lake|west|wenxue|teach/i.test(r.id || '');
    if (isLow && !isFocus) continue;
    const step = isFocus ? (isLow ? 42 : 28) : 110;
    let acc = 10;
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1], b = r.points[i];
      const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (seg < 0.5) continue;
      const tx = (b[0] - a[0]) / seg, tz = (b[2] - a[2]) / seg;
      const nx = -tz, nz = tx;
      let d = acc;
      while (d < seg) {
        const u = d / seg;
        const px = a[0] + (b[0] - a[0]) * u;
        const pz = a[2] + (b[2] - a[2]) * u;
        const lat = ((manholes.length % 2 === 0 ? 1 : -1) * Math.min(1.6, (r.w || 6) * 0.28));
        const mx = px + nx * lat, mz = pz + nz * lat;
        if (!terrain.isWater(mx, mz) && !terrain.pointInBuildingOBB(mx, mz, true)) {
          const y = groundY(mx, mz);
          manholes.push({ x: mx, y: y + 0.035, z: mz, sx: 0.78, sy: 1.0, sz: 0.78, color: 0x35393f });
          if (isFocus && rand() < 0.55) {
            const rx = px - nx * lat * 0.5, rz = pz - nz * lat * 0.5;
            const ry = groundY(rx, rz);
            roadPatches.push({
              x: rx, y: ry + 0.02, z: rz,
              ry: Math.atan2(tx, tz) + (rand() - 0.5) * 0.2,
              sx: 1.4 + rand() * 1.8, sy: 0.03, sz: 1.8 + rand() * 2.4,
              color: rand() > 0.5 ? 0x4b4e54 : 0x62605b,
            });
          }
        }
        d += step;
      }
      acc = d - seg;
    }
  }

  addInstanceMatrices(root, discGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.42 }), manholes, 'v46ManholesIM');
  addInstanceMatrices(root, boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.48 }), drains, 'v46RoadDrainsIM');
  addInstanceMatrices(root, boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.02 }), roadPatches, 'v46RoadPatchesIM');
  addInstanceMatrices(root, cylGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), bollards, 'v46WestGateBollardsIM', !isLow);

  // ---------------------------------------------------------------
  // 2. 好汉坡标志性陡坡石阶、双侧扶手栏杆、青苔护坡石壁与坡中歇脚路标
  // ---------------------------------------------------------------
  const haohanSteps = [];
  const haohanRails = [];
  const haohanPosts = [];
  // 沿礼士路东侧上山坡段布置连续好汉坡登山石梯（避开主车道净空，贴着东侧步台）
  const hhSegs = [
    [[565.5, 168], [567.0, 128]],
    [[568.2, 86], [571.0, 32]],
    [[571.2, 24], [574.0, -34]],
  ];
  for (const [p0, p1] of hhSegs) {
    const dist = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const nSteps = Math.max(12, Math.floor(dist / 0.85));
    const yaw = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
    const nx = Math.cos(yaw), nz = -Math.sin(yaw);
    for (let i = 0; i <= nSteps; i++) {
      const u = i / nSteps;
      const sx = p0[0] + (p1[0] - p0[0]) * u;
      const sz = p0[1] + (p1[1] - p0[1]) * u;
      if (terrain.pointInBuildingOBB(sx, sz, true) || terrain.isWater(sx, sz)) continue;
      const y = groundY(sx, sz);
      // 磨损青石阶梯
      haohanSteps.push({
        x: sx, y: y + 0.08, z: sz, ry: yaw,
        sx: 2.35, sy: 0.22, sz: 0.78,
        color: i % 3 === 0 ? 0x8f8a80 : 0x9c968a,
      });
      if (i % 5 === 0) {
        for (const side of [-1.12, 1.12]) {
          haohanPosts.push({
            x: sx + nx * side, y: y + 0.54, z: sz + nz * side,
            sx: 0.09, sy: 0.96, sz: 0.09, color: 0x5c646a,
          });
        }
      }
      if (i < nSteps && i % 2 === 0) {
        const u2 = Math.min(1, (i + 2) / nSteps);
        const sx2 = p0[0] + (p1[0] - p0[0]) * u2;
        const sz2 = p0[1] + (p1[1] - p0[1]) * u2;
        const y2 = groundY(sx2, sz2);
        const mx = (sx + sx2) * 0.5, mz = (sz + sz2) * 0.5, my = (y + y2) * 0.5;
        const slen = Math.hypot(sx2 - sx, y2 - y, sz2 - sz);
        const pitch = -Math.atan2(y2 - y, Math.hypot(sx2 - sx, sz2 - sz));
        for (const side of [-1.12, 1.12]) {
          haohanRails.push({
            x: mx + nx * side, y: my + 0.96, z: mz + nz * side,
            rx: pitch, ry: yaw,
            sx: 0.06, sy: 0.06, sz: slen + 0.1, color: 0x70787e,
          });
        }
      }
    }
  }
  // 坡中歇脚台石凳 + 导视碑柱（指向一教）
  for (const [bx, bz, rot] of [[573.8, 28, 1.55], [576.2, -38, 1.52]]) {
    const y = groundY(bx, bz);
    haohanSteps.push({ x: bx, y: y + 0.25, z: bz, ry: rot, sx: 1.8, sy: 0.48, sz: 0.52, color: 0x8d8376 });
    haohanPosts.push({ x: bx + 0.6, y: y + 1.05, z: bz - 1.2, ry: rot, sx: 0.45, sy: 2.1, sz: 0.18, color: 0x7d3a2c });
  }
  addInstanceMatrices(root, boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), haohanSteps, 'v46HaohanStepsIM');
  addInstanceMatrices(root, boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.35 }), haohanPosts, 'v46HaohanPostsIM');
  addInstanceMatrices(root, boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.4 }), haohanRails, 'v46HaohanRailsIM');

  // ---------------------------------------------------------------
  // 3. 山坡裸露红砂岩/青灰岩石块、湿润青苔与树下静态落叶堆
  // ---------------------------------------------------------------
  const rocks = [];
  const mosses = [];
  const leafPiles = [];
  const rockAnchors = [
    // 好汉坡东侧坡壁
    [575, 155, 8], [578, 118, 9], [577, 62, 10], [580, 5, 10], [582, -45, 9],
    // 南坡挡土墙脚
    [452, 185, 6], [538, 178, 6], [520, 212, 5],
    // 沫若湖驳岸与文心岛边坡
    [168, -110, 6], [238, -148, 8], [312, -168, 7], [260, -198, 6],
    // 图书馆北坡与西校门边坡
    [668, -62, 6], [735, -60, 6], [-22, -48, 5], [46, -48, 5],
  ];
  const rockScaleLimit = isLow ? 0.55 : 1.0;
  for (const [ax, az, cnt] of rockAnchors) {
    const n = Math.max(2, Math.round(cnt * rockScaleLimit));
    for (let k = 0; k < n; k++) {
      const rx = ax + (rand() - 0.5) * 16;
      const rz = az + (rand() - 0.5) * 16;
      if (terrain.isWater(rx, rz) || terrain.pointInBuildingOBB(rx, rz, true)) continue;
      const y = groundY(rx, rz);
      const s = 0.45 + rand() * 0.95;
      rocks.push({
        x: rx, y: y + s * 0.25, z: rz,
        rx: rand() * 1.2, ry: rand() * 6.28, rz: rand() * 1.2,
        sx: s * (1.1 + rand() * 0.6), sy: s * (0.55 + rand() * 0.4), sz: s * (0.9 + rand() * 0.5),
        color: rand() > 0.45 ? 0x8d6c58 : 0x737673, // 乐山红砂岩 + 青灰岩
      });
      if (rand() < 0.72) {
        mosses.push({
          x: rx + (rand() - 0.5) * 0.5, y: y + s * 0.48, z: rz + (rand() - 0.5) * 0.5,
          ry: rand() * 6.28,
          sx: s * 0.85, sy: 0.14, sz: s * 0.72,
          color: rand() > 0.5 ? 0x456b38 : 0x567a42,
        });
      }
      if (rand() < 0.6) {
        leafPiles.push({
          x: rx + (rand() - 0.5) * 3.5, y: y + 0.03, z: rz + (rand() - 0.5) * 3.5,
          ry: rand() * 6.28,
          sx: 1.1 + rand() * 1.6, sy: 0.06, sz: 1.0 + rand() * 1.4,
          color: rand() > 0.4 ? 0xb58643 : 0x996d34,
        });
      }
    }
  }
  addInstanceMatrices(root, rockGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, flatShading: true }), rocks, 'v46SlopeRocksIM');
  addInstanceMatrices(root, discGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96 }), mosses, 'v46RockMossIM');
  const leafPileIM = addInstanceMatrices(root, discGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }), leafPiles, 'v46FallenLeavesIM');

  // ---------------------------------------------------------------
  // 4. 建筑写实生活细节：空调外机、宿舍阳台晾晒衣物、老图书馆自行车排与夜间自习/宿舍暖灯
  // ---------------------------------------------------------------
  const acUnits = [];
  const clothes = [];
  const nightWindows = [];
  const buildings = (bundle && bundle.buildings) ? bundle.buildings : [];

  for (const b of buildings) {
    const isDorm = b.cat === 'dormitory' || /bmy|cxy|fl_|wjy/i.test(b.id || '');
    const isTeach = b.cat === 'teaching' || b.cat === 'teaching_lab';
    const isComm = b.cat === 'commercial' || /np_p_/i.test(b.id || '');
    const isLib = b.id === 'bld_lib' || b.id === 'bld_cinema';
    if (!isDorm && !isTeach && !isComm && !isLib) continue;

    const w = b.w || 18, d = b.d || 12, h = b.h || 12;
    const rot = b.rot || 0;
    const co = Math.cos(rot), si = Math.sin(rot);
    const by = groundY(b.x, b.z);
    const floors = Math.max(1, Math.min(6, Math.floor((h - 1.5) / 3.1)));
    const span = Math.max(w, d);
    const useLongX = w >= d;
    const stepX = isLow ? 10.5 : 6.8;
    const cols = Math.max(1, Math.min(isLow ? 4 : 7, Math.floor((span - 3) / stepX)));

    for (let fl = 0; fl < floors; fl++) {
      const ly = by + 2.4 + fl * 3.1;
      for (let c = 0; c < cols; c++) {
        const offsetAlong = -span * 0.42 + ((c + 0.5) / cols) * span * 0.84;
        const sideSign = (fl + c) % 2 === 0 ? 1 : -1;
        const halfDepth = (useLongX ? d : w) * 0.5 + 0.34;
        const lxLocal = useLongX ? offsetAlong : sideSign * halfDepth;
        const lzLocal = useLongX ? sideSign * halfDepth : offsetAlong;
        const wx = b.x + lxLocal * co + lzLocal * si;
        const wz = b.z - lxLocal * si + lzLocal * co;
        const faceYaw = useLongX ? (sideSign > 0 ? rot : rot + Math.PI) : (sideSign > 0 ? rot + Math.PI / 2 : rot - Math.PI / 2);

        // 空调外机（宿舍/商铺/教学楼）
        if ((isDorm || isComm || (isTeach && fl > 0)) && rand() < (isDorm ? 0.58 : 0.36)) {
          acUnits.push({
            x: wx, y: ly, z: wz, ry: faceYaw,
            sx: 0.86, sy: 0.58, sz: 0.36,
            color: rand() > 0.3 ? 0xdad6cd : 0xc8c3b8,
          });
        }
        // 宿舍阳台晾晒衣物（浅蓝校服、白T、米黄外套等生活色彩）
        if (isDorm && rand() < 0.42) {
          const clothColors = [0x4c78a8, 0xf0ede5, 0xd46a5e, 0xe8c468, 0x628c72, 0x9aa8b8];
          clothes.push({
            x: wx + (rand() - 0.5) * 0.6, y: ly + 0.62, z: wz + (rand() - 0.5) * 0.6,
            ry: faceYaw,
            sx: 0.65 + rand() * 0.45, sy: 0.78, sz: 0.12,
            color: clothColors[Math.floor(rand() * clothColors.length)],
          });
        }
        // 夜间图书馆/宿舍/商铺暖光窗口片（白天隐藏，傍晚/夜间逐户亮灯！）
        if ((isLib || isDorm || isComm) && rand() < (isLib ? 0.82 : isComm ? 0.68 : 0.52)) {
          nightWindows.push({
            x: wx, y: ly + 0.35, z: wz, ry: faceYaw,
            sx: isLib ? 2.8 : 1.45, sy: isLib ? 1.85 : 1.15, sz: 0.12,
            color: isLib ? 0xffe4a8 : isComm ? 0xffc670 : (rand() > 0.35 ? 0xffd996 : 0xe4f0ff),
          });
        }
      }
    }
  }

  // 老图书馆门口成排老式自行车（2014 年代特征，2026 也留少量）
  const bikes = [];
  for (let i = 0; i < (isLow ? 8 : 14); i++) {
    const bx = 744.5 + (i % 7) * 1.45;
    const bz = -72.5 - Math.floor(i / 7) * 2.2;
    const y = groundY(bx, bz);
    bikes.push({ x: bx, y: y + 0.52, z: bz, ry: 0.18 + (i % 3) * 0.08, sx: 0.28, sy: 0.86, sz: 1.55, color: i % 3 === 0 ? 0x2f4d6b : i % 3 === 1 ? 0x9c3d34 : 0x4b5258 });
  }
  addInstanceMatrices(root, boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.22 }), acUnits, 'v46AcUnitsIM');
  addInstanceMatrices(root, boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }), clothes, 'v46DormClothesIM');
  addInstanceMatrices(root, boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.45 }), bikes, 'v46OldLibBikesIM');

  const nightWinMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.0, depthWrite: false,
  });
  const nightWinIM = addInstanceMatrices(root, boxGeo, nightWinMat, nightWindows, 'v46NightWarmWindowsIM');
  if (nightWinIM) nightWinIM.visible = false;

  const westLightMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.0, depthWrite: false });
  const westLightIM = addInstanceMatrices(root, discGeo, westLightMat, westLights, 'v46WestGateUplightsIM');
  if (westLightIM) westLightIM.visible = false;

  // ---------------------------------------------------------------
  // 5. 南坡生活圈深度烟火气（遮阳伞、夜宵折叠桌椅、迎新行李箱堆、蒸笼与烧烤上升热气）
  // ---------------------------------------------------------------
  const nanpoLifeGroup = new THREE.Group();
  nanpoLifeGroup.name = 'v46NanpoLifeGroup';
  root.add(nanpoLifeGroup);

  const umbrellas = [];
  const umbrellaPoles = [];
  const suitcases = [];
  const nanpoNeonBars = [];
  const steamAnchors = [];

  // 2014 南坡北平台小吃街 & 礼士路沿街遮阳伞 + 霓虹招幌 + 蒸笼热气源
  for (let i = 0; i < (isLow ? 8 : 14); i++) {
    const ux = 468 + i * 4.5;
    const uz = i % 2 === 0 ? 185.5 : 193.5;
    const y = 3.72;
    umbrellas.push({
      x: ux, y: y + 2.35, z: uz,
      sx: 2.3, sy: 0.32, sz: 2.3,
      color: i % 3 === 0 ? 0xc83e32 : i % 3 === 1 ? 0x2d6da3 : 0xd99b26,
    });
    umbrellaPoles.push({ x: ux, y: y + 1.18, z: uz, sx: 0.08, sy: 2.35, sz: 0.08, color: 0x6b7075 });
    nanpoNeonBars.push({
      x: ux, y: y + 2.72, z: uz + (i % 2 === 0 ? -4.8 : 4.2),
      sx: 2.4, sy: 0.24, sz: 0.14,
      color: i % 3 === 0 ? 0xff7043 : i % 3 === 1 ? 0xffd54f : 0x4fc3f7,
    });
    if (i % 2 === 0) steamAnchors.push({ x: ux, y: y + 1.15, z: uz + (i % 4 === 0 ? -3.2 : 3.2) });
  }
  // 2008/2014 南坡街口迎新拱门旁的新生报到行李箱群（z≈240-252）
  const suitColors = [0xb93c32, 0x2f5a87, 0x3b444f, 0xd4a243, 0x4c7a5f];
  for (let k = 0; k < 10; k++) {
    const sx = 547.5 + (k % 2 === 0 ? -1.8 : 11.2) + (rand() - 0.5) * 1.6;
    const sz = 238 + k * 1.35;
    if (terrain.pointInBuildingOBB(sx, sz, true)) continue;
    const y = groundY(sx, sz);
    suitcases.push({
      x: sx, y: y + 0.38, z: sz, ry: rand() * 3.14,
      sx: 0.46, sy: 0.72, sz: 0.28,
      color: suitColors[k % suitColors.length],
    });
  }
  const coneUmbrellaGeo = new THREE.ConeGeometry(0.68, 1, 8);
  addInstanceMatrices(nanpoLifeGroup, coneUmbrellaGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }), umbrellas, 'v46NanpoUmbrellasIM');
  addInstanceMatrices(nanpoLifeGroup, cylGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.3 }), umbrellaPoles, 'v46NanpoUmbrellaPolesIM');
  const suitcaseIM = addInstanceMatrices(nanpoLifeGroup, boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }), suitcases, 'v46NanpoSuitcasesIM');

  const nanpoNeonMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 });
  const nanpoNeonIM = addInstanceMatrices(nanpoLifeGroup, boxGeo, nanpoNeonMat, nanpoNeonBars, 'v46NanpoNeonIM');

  // 轻量早餐蒸笼 & 烧烤炭火上升热气粒子（1 次 DrawCall，0 纹理）
  const steamCount = steamAnchors.length * (isLow ? 4 : 6);
  const steamData = [];
  const steamGeo = new THREE.IcosahedronGeometry(0.24, 0);
  const steamMat = new THREE.MeshBasicMaterial({ color: 0xf6f0e6, transparent: true, opacity: 0.32, depthWrite: false });
  const steamIM = steamCount > 0 ? new THREE.InstancedMesh(steamGeo, steamMat, steamCount) : null;
  if (steamIM) {
    steamIM.name = 'v46NanpoSteamIM';
    steamIM.frustumCulled = false;
    for (let i = 0; i < steamCount; i++) {
      const a = steamAnchors[i % steamAnchors.length];
      steamData.push({
        ax: a.x + (rand() - 0.5) * 0.6,
        ay: a.y,
        az: a.z + (rand() - 0.5) * 0.6,
        phase: rand(),
        speed: 0.24 + rand() * 0.16,
      });
    }
    nanpoLifeGroup.add(steamIM);
  }

  // ---------------------------------------------------------------
  // 6. 沫若湖跌水溢流坝流动水膜 Shader + 湖畔石凳与暖色草坪灯
  // ---------------------------------------------------------------
  const waterfallUniforms = { uTime: { value: 0 }, uNight: { value: 0 } };
  const wfMat = new THREE.ShaderMaterial({
    uniforms: waterfallUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uNight;
      void main() {
        float flow = fract(vUv.y * 4.0 - uTime * 1.35);
        float streak = 0.5 + 0.5 * sin(vUv.x * 38.0 + sin(vUv.y * 12.0 - uTime * 3.0));
        float foam = smoothstep(0.32, 0.85, flow) * (0.45 + 0.55 * streak);
        float edge = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.88, 1.0, vUv.x));
        vec3 col = mix(vec3(0.76, 0.91, 0.94), vec3(0.98, 0.99, 1.0), foam);
        col *= mix(1.0, 0.52, uNight);
        float alpha = (0.34 + 0.42 * foam) * edge;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  // 斜向跌水溢流坝 (233,-152)->(248,-124)
  const wfLen = Math.hypot(248 - 233, -124 - (-152));
  const wfMesh = new THREE.Mesh(new THREE.PlaneGeometry(wfLen, 2.2), wfMat);
  wfMesh.name = 'v46LakeWaterfallFlow';
  wfMesh.position.set((233 + 248) * 0.5, 12.15, (-152 - 124) * 0.5);
  wfMesh.rotation.order = 'YXZ';
  wfMesh.rotation.y = Math.atan2(248 - 233, -124 - (-152)) + Math.PI / 2;
  wfMesh.rotation.x = -0.58;
  root.add(wfMesh);

  // 沫若湖畔石凳与暖色庭院草坪灯
  const lakeBenches = [];
  const lakeLampGlows = [];
  for (const [lx, lz, rot] of [
    [164, -97.5, 0.05], [186, -97.2, 0.02], [208, -97.0, -0.04],
    [146, -126, 1.2], [285, -142, -0.6], [316, -166, 0.4],
  ]) {
    if (terrain.isWater(lx, lz)) continue;
    const y = groundY(lx, lz);
    lakeBenches.push({ x: lx, y: y + 0.24, z: lz, ry: rot, sx: 1.65, sy: 0.44, sz: 0.48, color: 0x9b9284 });
    lakeLampGlows.push({ x: lx + 1.2, y: y + 0.72, z: lz, sx: 0.22, sy: 0.32, sz: 0.22, color: 0xffd78c });
  }
  addInstanceMatrices(root, boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }), lakeBenches, 'v46LakeBenchesIM');
  const lakeLampMat = new THREE.MeshBasicMaterial({ color: 0xffe09c, transparent: true, opacity: 0.12 });
  const lakeLampIM = addInstanceMatrices(root, cylGeo, lakeLampMat, lakeLampGlows, 'v46LakeLampGlowsIM');

  // ---------------------------------------------------------------
  // 7. 乐山山地清晨低空薄雾层（环绕沫若湖面与南坡低洼山谷，+0 纹理纯数学 Shader）
  // ---------------------------------------------------------------
  const mistUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.0 },
    uColor: { value: new THREE.Color(0xe6eff5) },
  };
  const mistMat = new THREE.ShaderMaterial({
    uniforms: mistUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x),
                   mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), f.x), f.y);
      }
      void main() {
        vec2 c = vUv * 2.0 - 1.0;
        float radial = 1.0 - smoothstep(0.18, 1.0, length(c));
        float n = 0.6 * noise(vUv * 5.0 + vec2(uTime * 0.05, -uTime * 0.02))
                + 0.4 * noise(vUv * 11.0 - vec2(uTime * 0.03, uTime * 0.04));
        float a = radial * smoothstep(0.24, 0.85, n) * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  const mistGroup = new THREE.Group();
  mistGroup.name = 'v46LeshanValleyMist';
  mistGroup.visible = false;
  const mistSpecs = [
    [255, 15.8, -155, 310, 220], // 沫若湖面晨雾
    [515, 8.6, 205, 250, 210],   // 南坡山脚晨雾
    [60, 7.2, -28, 230, 190],    // 西校门低坡薄雾
  ];
  const mistPlaneGeo = new THREE.PlaneGeometry(1, 1);
  for (const [mx, my, mz, mw, md] of mistSpecs) {
    const mesh = new THREE.Mesh(mistPlaneGeo, mistMat);
    mesh.position.set(mx, my, mz);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(mw, md, 1);
    mistGroup.add(mesh);
  }
  root.add(mistGroup);

  // 动态状态控制
  const _m4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  let curEra = '2014';
  let curNight = 0;
  let curWarm = 0;
  let curMist = 0;

  function setEra(era) {
    curEra = String(era) === '2014' ? '2014' : '2026';
    if (suitcaseIM) suitcaseIM.visible = (curEra === '2014');
    if (nanpoNeonIM) nanpoNeonIM.visible = true;
  }

  function setTimeState({ nightFactor = 0, mistFactor = 0, warmLamp = 0, weather = 'summer' } = {}) {
    curNight = nightFactor;
    curWarm = warmLamp;
    curMist = mistFactor;

    waterfallUniforms.uNight.value = curNight;
    if (nightWinIM) {
      nightWinIM.visible = curNight > 0.14;
      nightWinMat.opacity = Math.min(0.88, Math.max(0, (curNight - 0.12) * 1.05));
    }
    if (westLightIM) {
      westLightIM.visible = curWarm > 0.18;
      westLightMat.opacity = Math.min(0.75, curWarm * 0.78);
    }
    if (lakeLampIM) {
      lakeLampMat.opacity = 0.12 + curWarm * 0.85;
    }
    if (nanpoNeonIM) {
      nanpoNeonMat.opacity = 0.28 + curWarm * 0.72;
    }
    if (steamIM) {
      steamMat.opacity = 0.24 + curWarm * 0.24 + (weather === 'winter' ? 0.16 : 0);
    }
    const mistAlpha = Math.min(0.56, curMist * 0.54);
    mistUniforms.uOpacity.value = mistAlpha;
    mistUniforms.uColor.value.setHex(curNight > 0.6 ? 0x263854 : 0xe4eef5);
    mistGroup.visible = mistAlpha > 0.02;
    if (leafPileIM) {
      leafPileIM.visible = (weather !== 'winter');
    }
  }

  function update(dt, elapsed) {
    waterfallUniforms.uTime.value = elapsed;
    if (mistGroup.visible) mistUniforms.uTime.value = elapsed;
    if (steamIM && steamData.length) {
      for (let i = 0; i < steamData.length; i++) {
        const d = steamData[i];
        const t = (d.phase + elapsed * d.speed) % 1;
        const rise = t * 3.1;
        const sway = Math.sin(elapsed * 1.8 + i) * 0.22 * t;
        const sc = (0.35 + t * 0.95) * (1 - t * 0.45);
        _p.set(d.ax + sway, d.ay + rise, d.az + sway * 0.6);
        _s.set(sc, sc * 1.15, sc);
        _m4.compose(_p, _q, _s);
        steamIM.setMatrixAt(i, _m4);
      }
      steamIM.instanceMatrix.needsUpdate = true;
    }
  }

  setEra('2014');
  setTimeState({ nightFactor: 0, mistFactor: 0, warmLamp: 0, weather: 'summer' });

  return {
    group: root,
    setEra,
    setTimeState,
    update,
    getStats: () => ({
      manholes: manholes.length,
      drains: drains.length,
      haohanSteps: haohanSteps.length,
      rocks: rocks.length,
      acUnits: acUnits.length,
      clothes: clothes.length,
      nightWindows: nightWindows.length,
      steamParticles: steamData.length,
    }),
  };
}
