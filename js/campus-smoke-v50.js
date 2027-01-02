// 成理工程 · 宿舍阳台「晴晾雨收」校园烟火气微景模块（v50）
// 严格 +0 新增 WebGL 纹理、仅 1 个共享 InstancedMesh（1 DrawCall，≤ 840 三角面，远低于 620k 预算红线）；
// 自动从 bundle.buildings 筛选校内四大宿舍园（半亩园/晨曦园/芳林园/万景园），沿建筑阳台外立面整齐挂置蓝白/彩衣；
// 晴/春/秋可见，雷雨/冬雪 100% 自动收起，切回晴天 100% 恢复。
import * as THREE from 'three';

const SHIRT_COLORS = [0xe8f1fa, 0x3b6ea5, 0xf6f2e8, 0xd86b52, 0x6ba292, 0xf2c96d, 0x5c7ea8];

function seededRand(seed = 500222) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function buildDormLaundryV50({ worldRoot, bundle, campus, quality = 'high' }) {
  const group = new THREE.Group();
  group.name = 'cdutetcDormLaundryV50';
  worldRoot.add(group);

  const rand = seededRand(500222);
  const blds = Array.isArray(bundle?.buildings) ? bundle.buildings : [];
  const dorms = blds.filter((b) => {
    const id = String(b.id || '');
    const cat = String(b.category || b.cat || '');
    return (
      id.startsWith('bld_bmy_') ||
      id.startsWith('bld_cxy_') ||
      id.startsWith('bld_fl_') ||
      id.startsWith('bld_wj_') ||
      cat === 'dorm'
    ) && !id.includes('canteen') && Number(b.w) > 8 && Number(b.d) > 6;
  });

  // 仅取代表性宿舍楼，每栋每层稀疏挂置，总计 ~120–180 件（仅 240–360 三角面，1 DrawCall）
  const maxDorms = quality === 'low' ? 14 : 22;
  const entries = [];
  for (let i = 0; i < Math.min(dorms.length, maxDorms); i++) {
    const b = dorms[i];
    const cx = Number(b.x) || 0;
    const cz = Number(b.z) || 0;
    const w = Number(b.w) || 20;
    const d = Number(b.d) || 10;
    const h = Number(b.h) || 18;
    const rot = Number(b.rot || b.rotation || 0);
    const baseY = Number.isFinite(Number(b.baseRelY))
      ? Number(b.baseRelY)
      : (campus && typeof campus.renderGroundY === 'function' ? campus.renderGroundY(cx, cz) : 0);

    const floors = Math.min(5, Math.max(2, Math.floor((h - 3.2) / 3.2)));
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const halfD = d * 0.5 + 0.18; // 紧贴阳台外沿，不穿墙不悬空
    const countAlong = Math.max(2, Math.min(4, Math.floor(w / 9)));

    for (let fl = 1; fl <= floors; fl++) {
      if (rand() < 0.42) continue;
      const ly = baseY + 3.0 + fl * 3.1;
      for (let k = 0; k < countAlong; k++) {
        if (rand() < 0.35) continue;
        const lx = -w * 0.36 + (countAlong > 1 ? (k / (countAlong - 1)) * w * 0.72 : 0) + (rand() - 0.5) * 0.8;
        const lz = halfD;
        const wx = cx + lx * cosR + lz * sinR;
        const wz = cz - lx * sinR + lz * cosR;
        entries.push({
          x: wx,
          y: ly,
          z: wz,
          ry: rot,
          sx: 0.44 + rand() * 0.16,
          sy: 0.62 + rand() * 0.22,
          color: SHIRT_COLORS[Math.floor(rand() * SHIRT_COLORS.length)],
        });
      }
    }
  }

  // 使用双面单面片（每件仅 2 三角面），150 件总计仅 300 三角面，严格 0 新增纹理！
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  let im = null;
  if (entries.length > 0) {
    im = new THREE.InstancedMesh(geo, mat, entries.length);
    im.name = 'dormLaundryShirtsV50';
    im.castShadow = false;
    im.receiveShadow = false;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const eu = new THREE.Euler();
    const col = new THREE.Color();
    for (let i = 0; i < entries.length; i++) {
      const it = entries[i];
      p.set(it.x, it.y, it.z);
      eu.set(0, it.ry, 0);
      q.setFromEuler(eu);
      sc.set(it.sx, it.sy, 1);
      m4.compose(p, q, sc);
      im.setMatrixAt(i, m4);
      col.setHex(it.color);
      im.setColorAt(i, col);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
  }

  let laundryVisible = true;
  function updateWeather(weather, camY = 50) {
    const dry = weather !== 'storm' && weather !== 'winter';
    laundryVisible = dry;
    // 高空 > 180m 自动裁剪保持高空总览面数轻盈
    group.visible = dry && camY <= 180;
  }

  return {
    group,
    updateWeather,
    getAudit: () => ({
      dormCount: Math.min(dorms.length, maxDorms),
      shirtCount: entries.length,
      triangles: entries.length * 2,
      extraTextures: 0,
      laundryVisible,
      groupVisible: group.visible,
    }),
  };
}
