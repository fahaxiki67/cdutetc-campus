// Only edit render heights. The source DEM and survey/annotation coordinates stay intact.
// A point is supported by exactly three grid vertices. Project positive penetrations
// onto those vertices with barycentric weights. Lowering cannot undo a previous cut.
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function smoothstep01(t) { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); }

export function lowerAt(t, x, z, limit) {
  const a = (x - t.renderMinX) / t.renderStepX, b = (z - t.renderMinZ) / t.renderStepZ;
  const i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, n = t.renderNZ;
  if (i < 0 || i >= t.renderNX - 1 || j < 0 || j >= n - 1) return;
  const k = i * n + j, H = t.meshVertY;
  const left = u + v <= 1, ia = left ? k : k + n + 1, ib = k + n, ic = k + 1;
  const wa = left ? 1 - u - v : u + v - 1, wb = left ? u : 1 - v, wc = left ? v : 1 - u;
  const over = wa * H[ia] + wb * H[ib] + wc * H[ic] - limit;
  if (over < .0001) return;
  const scale = over / (wa * wa + wb * wb + wc * wc);
  H[ia] -= scale * wa; H[ib] -= scale * wb; H[ic] -= scale * wc;
}

// 防翘翘板过砍的软削坡：优先削高于 limit 的上坡顶，绝不把原本已贴齐路面的路侧顶点压成 3~5m 深沟
function lowerSoftAt(t, x, z, limit, floorY, lockVerts = null) {
  const a = (x - t.renderMinX) / t.renderStepX, b = (z - t.renderMinZ) / t.renderStepZ;
  const i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, n = t.renderNZ;
  if (i < 0 || i >= t.renderNX - 1 || j < 0 || j >= n - 1) return;
  const k = i * n + j, H = t.meshVertY;
  const left = u + v <= 1, ia = left ? k : k + n + 1, ib = k + n, ic = k + 1;
  const wa = left ? 1 - u - v : u + v - 1, wb = left ? u : 1 - v, wc = left ? v : 1 - u;
  const over = wa * H[ia] + wb * H[ib] + wc * H[ic] - limit;
  if (over < .0001) return;
  const idxs = [ia, ib, ic], ws = [wa, wb, wc];
  // 计算每个顶点允许下压的可削余量，只对高于 floorY 且未被锁定的顶点分配下压量
  let denom = 0;
  const caps = [0, 0, 0];
  for (let m = 0; m < 3; m++) {
    const id = idxs[m];
    if (lockVerts && lockVerts[id]) continue;
    const avail = Math.max(0, H[id] - floorY);
    if (avail > 1e-4) {
      caps[m] = avail;
      denom += ws[m] * ws[m];
    }
  }
  if (denom < 1e-6) return;
  let rem = over;
  for (let it = 0; it < 2 && rem > 1e-4; it++) {
    let d2 = 0;
    for (let m = 0; m < 3; m++) if (caps[m] > 1e-4) d2 += ws[m] * ws[m];
    if (d2 < 1e-6) break;
    const sc = rem / d2;
    let reduced = 0;
    for (let m = 0; m < 3; m++) {
      if (caps[m] <= 1e-4) continue;
      const drop = Math.min(caps[m], sc * ws[m]);
      H[idxs[m]] -= drop;
      caps[m] -= drop;
      reduced += drop * ws[m];
    }
    rem -= reduced;
  }
}

export function seatPads(t, doors) {
  function footprint(x, z, w, d, y, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const cut = (u, v) => lowerAt(t, x + c * u + s * v, z - s * u + c * v, y);
    const n = Math.ceil(w / .35), m = Math.ceil(d / .35);
    for (let i = 0; i <= n; i++) { const u = w * (i / n - .5); cut(u, -d / 2); cut(u, d / 2); }
    for (let j = 0; j <= m; j++) { const v = d * (j / m - .5); cut(-w / 2, v); cut(w / 2, v); }
    const R = Math.hypot(w, d) * .5;
    for (let a = Math.ceil((x - R - t.renderMinX) / t.renderStepX); a <= (x + R - t.renderMinX) / t.renderStepX; a++)
      for (let b = Math.ceil((z - R - t.renderMinZ) / t.renderStepZ); b <= (z + R - t.renderMinZ) / t.renderStepZ; b++) {
        const X = t.renderMinX + a * t.renderStepX, Z = t.renderMinZ + b * t.renderStepZ;
        if (t.pointInOBB(X, Z, x, z, w, d, yaw)) lowerAt(t, X, Z, y);
      }
  }
  for (const b of t.houseObbs) if (Number.isFinite(b.baseRelY)) footprint(b.x, b.z, b.w + .32, b.d + .32, b.baseRelY - .028, b.rot || 0);
  for (const p of doors) {
    const a = (t.bundle.buildings.find(b => b.id === p.bid)?.rot || 0) + (p.outYawLocal || 0);
    footprint(p.x + Math.sin(a) * 1.2, p.z + Math.cos(a) * 1.2, p.bid === 'bld_lib' ? 10.45 : 4.25, 7.4, p.padRelY - .32, a);
  }
}

function distToOBB(x, z, cx, cz, w, d, rot) {
  const dx = x - cx, dz = z - cz;
  const co = Math.cos(rot || 0), si = Math.sin(rot || 0);
  const u = dx * co - dz * si, v = dx * si + dz * co;
  const ox = Math.max(0, Math.abs(u) - w * 0.5);
  const oz = Math.max(0, Math.abs(v) - d * 0.5);
  return Math.hypot(ox, oz);
}

function computeArcS(rows) {
  const s = new Float64Array(rows.length);
  for (let i = 1; i < rows.length; i++) {
    s[i] = s[i - 1] + Math.hypot(rows[i][1].x - rows[i - 1][1].x, rows[i][1].z - rows[i - 1][1].z);
  }
  return s;
}

// 贴地纵坡限幅松弛：支持固定点权重（mobility=0 严格锁定）与贴坡削高偏好（优先削山脊而非把谷底抬飞成高架）
function clampLongitudinalY(s, yArr, maxGrade, rawY = null, mobility = null, maxIter = 120) {
  const n = yArr.length;
  if (n < 2) return;
  for (let it = 0; it < maxIter; it++) {
    let maxEx = 0;
    const fwd = (it & 1) === 0;
    for (let step = 0; step < n - 1; step++) {
      const i = fwd ? step : (n - 2 - step);
      const ds = Math.max(0.05, s[i + 1] - s[i]);
      const dy = yArr[i + 1] - yArr[i];
      const lim = maxGrade * ds;
      if (Math.abs(dy) > lim) {
        const ex = dy - Math.sign(dy) * lim;
        if (Math.abs(ex) > maxEx) maxEx = Math.abs(ex);
        let m0 = mobility ? mobility[i] : 1.0;
        let m1 = mobility ? mobility[i + 1] : 1.0;
        if (m0 + m1 < 1e-6) continue;
        // 贴坡削高偏好：高点若高于地面或可适度削坡（不深于原地形 -2.0m），优先压低高点减少低谷高架悬空
        if (rawY) {
          const hi = dy > 0 ? (i + 1) : i;
          const lo = dy > 0 ? i : (i + 1);
          if (yArr[hi] > rawY[hi] - 1.8 && yArr[lo] > rawY[lo] - 0.1) {
            if (hi === i + 1) { m1 *= 1.9; m0 *= 0.65; }
            else { m0 *= 1.9; m1 *= 0.65; }
          }
        }
        const sumM = m0 + m1;
        yArr[i] += ex * (m0 / sumM);
        yArr[i + 1] -= ex * (m1 / sumM);
      }
    }
    if (maxEx < 1e-4) break;
  }
}

export function smoothRows(rows, opts = {}) {
  if (!rows || rows.length < 2) return;
  // 南坡礼士路沿用既有样板平滑参数，保证零退化
  if (opts.legacyLishi) {
    const axis = rows.map(([a, m, b]) => ({ x: m.x, z: m.z, y: (a.y + 2 * m.y + b.y) / 4 }));
    for (let i = 0; i < rows.length; i++) {
      const [a, m, b] = rows[i], p = axis[i]; let sum = 0, weight = 0;
      for (let j = Math.max(0, i - 8); j <= Math.min(rows.length - 1, i + 8); j++) {
        const q = axis[j], w = Math.max(0, 1 - Math.hypot(q.x - p.x, q.z - p.z) / 7);
        sum += w * q.y; weight += w;
      }
      const y = sum / weight;
      const bank = Math.min(.12, Math.hypot(a.x - b.x, a.z - b.z) * .012);
      const slope = Math.max(-bank, Math.min(bank, (b.y - a.y) / 2));
      a.y = y - slope; b.y = y + slope; m.y = y + .012;
    }
    return;
  }
  const n = rows.length;
  const s = computeArcS(rows);
  const winR = opts.winR || 11;
  const maxGrade = opts.maxGrade || 0.135;
  const maxCross = opts.maxCross || 0.038;
  const axisY = new Float64Array(n);
  const rawSlope = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const [a, m, b] = rows[i];
    axisY[i] = (a.y + 2 * m.y + b.y) * 0.25;
    rawSlope[i] = (b.y - a.y) * 0.5;
  }
  const smoothY = new Float64Array(n);
  const smoothSlope = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const si = s[i];
    let ySum = 0, sSum = 0, wSum = 0;
    for (let j = i; j >= 0 && si - s[j] < winR; j--) {
      const w = 1 - (si - s[j]) / winR;
      ySum += w * axisY[j]; sSum += w * rawSlope[j]; wSum += w;
    }
    for (let j = i + 1; j < n && s[j] - si < winR; j++) {
      const w = 1 - (s[j] - si) / winR;
      ySum += w * axisY[j]; sSum += w * rawSlope[j]; wSum += w;
    }
    smoothY[i] = ySum / (wSum || 1);
    smoothSlope[i] = sSum / (wSum || 1);
  }
  clampLongitudinalY(s, smoothY, maxGrade, axisY, null, 120);
  for (let i = 0; i < n; i++) {
    const [a, m, b] = rows[i];
    const width = Math.hypot(a.x - b.x, a.z - b.z);
    const bank = Math.min(0.22, width * 0.5 * maxCross);
    const sl = clamp(smoothSlope[i], -bank, bank);
    const y = smoothY[i];
    a.y = y - sl;
    b.y = y + sl;
    m.y = y + 0.008;
  }
}

function sampleRoadCenterY(entry, sTarget) {
  const { rows, s } = entry;
  const n = rows.length;
  if (sTarget <= s[0]) return rows[0][1].y;
  if (sTarget >= s[n - 1]) return rows[n - 1][1].y;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid] <= sTarget) lo = mid; else hi = mid;
  }
  const span = (s[hi] - s[lo]) || 1;
  const t = clamp((sTarget - s[lo]) / span, 0, 1);
  return rows[lo][1].y + (rows[hi][1].y - rows[lo][1].y) * t;
}

function applyGradeClampToEntry(entry, maxGrade, mobility = null) {
  if (entry.locked) return;
  const { rows, s } = entry;
  const n = rows.length;
  if (n < 2) return;
  const cy = new Float64Array(n);
  const dL = new Float64Array(n);
  const dR = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    cy[i] = rows[i][1].y;
    dL[i] = rows[i][0].y - cy[i];
    dR[i] = rows[i][2].y - cy[i];
  }
  clampLongitudinalY(s, cy, maxGrade, entry.rawY && entry.rawY.length === n ? entry.rawY : null, mobility, 120);
  for (let i = 0; i < n; i++) {
    rows[i][1].y = cy[i];
    rows[i][0].y = cy[i] + dL[i];
    rows[i][2].y = cy[i] + dR[i];
  }
}

function addTriToBuckets(buckets, a, b, c, cell = 16) {
  const t = {
    ax: a.x, ay: a.y, az: a.z,
    bx: b.x, by: b.y, bz: b.z,
    cx: c.x, cy: c.y, cz: c.z,
    minX: Math.min(a.x, b.x, c.x) - 0.08, maxX: Math.max(a.x, b.x, c.x) + 0.08,
    minZ: Math.min(a.z, b.z, c.z) - 0.08, maxZ: Math.max(a.z, b.z, c.z) + 0.08,
  };
  const x0 = Math.floor(t.minX / cell), x1 = Math.floor(t.maxX / cell);
  const z0 = Math.floor(t.minZ / cell), z1 = Math.floor(t.maxZ / cell);
  for (let gx = x0; gx <= x1; gx++) {
    for (let gz = z0; gz <= z1; gz++) {
      const k = gx + ',' + gz;
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(t);
    }
  }
}

function queryBucketsMaxY(buckets, x, z, cell = 16, eps = 0.005) {
  const arr = buckets.get(Math.floor(x / cell) + ',' + Math.floor(z / cell));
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
    if (l1 >= -eps && l2 >= -eps && l3 >= -eps) {
      const y = l1 * t.ay + l2 * t.by + l3 * t.cy;
      if (best === null || y > best) best = y;
    }
  }
  return best;
}

// 两阶段全校路网路口高程统一解算器 + 纵坡限幅平滑 + 路口加密逐顶点精确锁死
export function solveRoadNetwork(entries) {
  const N = entries.length;
  for (const e of entries) {
    e.s = computeArcS(e.rows);
    e.totalL = e.s[e.s.length - 1] || 1;
    e.rawY = new Float64Array(e.rows.length);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < e.rows.length; k++) {
      const c = e.rows[k][1];
      e.rawY[k] = c.y;
      if (c.x < minX) minX = c.x; if (c.x > maxX) maxX = c.x;
      if (c.z < minZ) minZ = c.z; if (c.z > maxZ) maxZ = c.z;
    }
    e.bbox = { minX, maxX, minZ, maxZ };
    e.juncS = [];
  }

  // 1) 自动扫描全校任意两条道路之间的接驳口、交叉口与近距贴邻口
  const closestOnRoad = (x, z, target) => {
    const rows = target.rows, ts = target.s;
    let bestD = Infinity, bestS = 0;
    for (let k = 0; k < rows.length - 1; k++) {
      const a = rows[k][1], b = rows[k + 1][1];
      const vx = b.x - a.x, vz = b.z - a.z, l2 = vx * vx + vz * vz;
      const t = l2 < 1e-8 ? 0 : clamp(((x - a.x) * vx + (z - a.z) * vz) / l2, 0, 1);
      const d = Math.hypot(x - (a.x + t * vx), z - (a.z + t * vz));
      if (d < bestD) { bestD = d; bestS = ts[k] + t * (ts[k + 1] - ts[k]); }
    }
    return { d: bestD, s: bestS };
  };

  const junctions = [];
  for (let i = 0; i < N; i++) {
    const A = entries[i];
    for (let j = i + 1; j < N; j++) {
      const B = entries[j];
      const thresh = (A.w + B.w) * 0.5 + 3.6;
      if (A.bbox.maxX + thresh < B.bbox.minX || B.bbox.maxX + thresh < A.bbox.minX ||
          A.bbox.maxZ + thresh < B.bbox.minZ || B.bbox.maxZ + thresh < A.bbox.minZ) continue;

      const rawHits = [];
      let inRun = false, runBest = null, runStartS = 0;
      for (let ka = 0; ka < A.rows.length; ka++) {
        const c = A.rows[ka][1];
        const hit = closestOnRoad(c.x, c.z, B);
        if (hit.d <= thresh) {
          if (!inRun) {
            runBest = { sA: A.s[ka], sB: hit.s, d: hit.d, x: c.x, z: c.z };
            runStartS = A.s[ka];
            inRun = true;
          } else {
            if (hit.d < runBest.d) runBest = { sA: A.s[ka], sB: hit.s, d: hit.d, x: c.x, z: c.z };
            // 两条路长距离平行贴邻时每 12m 分段输出一个共识节点，避免后段脱节
            if (A.s[ka] - runStartS >= 12.0) {
              rawHits.push(runBest);
              runBest = { sA: A.s[ka], sB: hit.s, d: hit.d, x: c.x, z: c.z };
              runStartS = A.s[ka];
            }
          }
        } else if (inRun) {
          rawHits.push(runBest);
          inRun = false; runBest = null;
        }
      }
      if (inRun && runBest) rawHits.push(runBest);

      for (const kb of [0, B.rows.length - 1]) {
        const c = B.rows[kb][1];
        const hit = closestOnRoad(c.x, c.z, A);
        if (hit.d <= thresh) rawHits.push({ sA: hit.s, sB: B.s[kb], d: hit.d, x: c.x, z: c.z });
      }
      if (!rawHits.length) continue;

      rawHits.sort((u, v) => u.d - v.d);
      const kept = [];
      for (const h of rawHits) {
        if (kept.every(k => Math.hypot(k.x - h.x, k.z - h.z) > 12)) kept.push(h);
      }
      for (const h of kept) {
        const coreR = (A.w + B.w) * 0.5 + 1.0;
        junctions.push({ idxA: i, idxB: j, sA: h.sA, sB: h.sB, coreR, d: h.d });
        A.juncS.push({ s: h.sA, r: coreR + 10, core: coreR * 0.55 });
        B.juncS.push({ s: h.sB, r: coreR + 10, core: coreR * 0.55 });
      }
    }
  }

  // 预计算路口锚定移动度（路口核内降低移动度，把纵坡过渡向外扩散而不拉脱路口）
  const juncMob = entries.map(e => {
    const mob = new Float64Array(e.rows.length);
    for (let k = 0; k < e.rows.length; k++) {
      let near = false;
      for (const js of e.juncS) {
        if (Math.abs(e.s[k] - js.s) <= js.r - 8) { near = true; break; }
      }
      mob[k] = near ? 0.22 : 1.0;
    }
    return mob;
  });

  // 2) 迭代 12 轮「路口加权高程共识拉平 + 顺坡过渡 + 贴坡纵坡限幅」
  const corrSum = entries.map(e => new Float64Array(e.rows.length));
  const corrW = entries.map(e => new Float64Array(e.rows.length));
  const ROUNDS = 12;
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = 0; i < N; i++) { corrSum[i].fill(0); corrW[i].fill(0); }

    for (const J of junctions) {
      const A = entries[J.idxA], B = entries[J.idxB];
      const yA = sampleRoadCenterY(A, J.sA);
      const yB = sampleRoadCenterY(B, J.sB);
      let wA, wB;
      if (A.locked && !B.locked) { wA = 1; wB = 0; }
      else if (B.locked && !A.locked) { wA = 0; wB = 1; }
      else if (A.locked && B.locked) continue;
      else {
        const pA = A.priority * A.priority, pB = B.priority * B.priority;
        wA = pA / (pA + pB); wB = 1 - wA;
      }
      const yTarget = wA * yA + wB * yB;

      const accum = (idx, sCenter, delta) => {
        const R = entries[idx];
        if (R.locked || Math.abs(delta) < 1e-4) return;
        const blendLen = clamp(Math.abs(delta) / 0.075, 16, 42);
        const core = Math.min(J.coreR, R.totalL * 0.45);
        const rs = R.s;
        for (let k = 0; k < R.rows.length; k++) {
          const ds = Math.abs(rs[k] - sCenter);
          if (ds > core + blendLen) continue;
          const u = ds <= core ? 1.0 : (1.0 - smoothstep01((ds - core) / blendLen));
          corrSum[idx][k] += delta * u;
          corrW[idx][k] += u;
        }
      };
      accum(J.idxA, J.sA, yTarget - yA);
      accum(J.idxB, J.sB, yTarget - yB);
    }

    for (let i = 0; i < N; i++) {
      const R = entries[i];
      if (R.locked) continue;
      for (let k = 0; k < R.rows.length; k++) {
        if (corrW[i][k] < 1e-6) continue;
        const dy = corrSum[i][k] / Math.max(1.0, corrW[i][k]);
        R.rows[k][0].y += dy;
        R.rows[k][1].y += dy;
        R.rows[k][2].y += dy;
      }
      applyGradeClampToEntry(R, R.maxGrade, juncMob[i]);
    }
  }

  // 2.5) 路口核与急弯处放平横坡，并对 90° 急弯局部纵坡拉平（防止宽路面内角折返自叠造成 0.1~0.2m 假错台与突跳）
  for (const R of entries) {
    if (R.locked) continue;
    const rows = R.rows;
    const n = rows.length;
    const cornerFlats = [];
    for (let k = 0; k < n; k++) {
      let flatW = 0;
      for (const js of R.juncS) {
        const ds = Math.abs(R.s[k] - js.s);
        if (ds < js.r) flatW = Math.max(flatW, 1 - smoothstep01(Math.max(0, ds - (js.r - 6)) / 6));
      }
      if (k > 0 && k < n - 1) {
        const v0x = rows[k][1].x - rows[k - 1][1].x, v0z = rows[k][1].z - rows[k - 1][1].z;
        const v1x = rows[k + 1][1].x - rows[k][1].x, v1z = rows[k + 1][1].z - rows[k][1].z;
        const l0 = Math.hypot(v0x, v0z) || 1, l1 = Math.hypot(v1x, v1z) || 1;
        const dot = (v0x * v1x + v0z * v1z) / (l0 * l1);
        if (dot < 0.88) flatW = Math.max(flatW, smoothstep01((0.88 - dot) / 0.25));
        if (dot < 0.78) cornerFlats.push({ s: R.s[k], y: rows[k][1].y, r: Math.max(2.6, R.w * 0.65) });
      }
      if (flatW > 0.01) {
        const cy = rows[k][1].y;
        const dL = (rows[k][0].y - cy) * (1 - flatW);
        const dR = (rows[k][2].y - cy) * (1 - flatW);
        rows[k][0].y = cy + dL;
        rows[k][2].y = cy + dR;
      }
    }
    for (const cf of cornerFlats) {
      for (let k = 0; k < n; k++) {
        const ds = Math.abs(R.s[k] - cf.s);
        if (ds >= cf.r + 6.0) continue;
        const w = ds <= cf.r ? 1.0 : (1 - smoothstep01((ds - cf.r) / 6.0));
        const dy = (cf.y - rows[k][1].y) * w;
        rows[k][0].y += dy; rows[k][1].y += dy; rows[k][2].y += dy;
      }
    }
    if (cornerFlats.length) applyGradeClampToEntry(R, R.maxGrade);
  }

  // 3) 确定性优先级「直段预抽稀 -> 路口边界局部细分 -> 逐顶点精确锁死 -> 路口颈部缓坡 + 纵坡限幅 -> 登记同构三角桶」
  // 注意：抽稀在登记 seniorBuckets 之前完成，保证高级路三角面与最终渲染网格 100% 同构，杜绝抽稀后漂移错台！
  const order = entries.slice().sort((a, b) =>
    (a.locked !== b.locked ? (a.locked ? -1 : 1) : 0) ||
    (b.priority - a.priority) ||
    (a.priority < 0.5 ? (b.totalL - a.totalL) : (b.w - a.w)) ||
    (b.w - a.w) ||
    (b.totalL - a.totalL) ||
    (a.rIdx - b.rIdx)
  );
  const seniorBuckets = new Map();
  for (const R of order) {
    // 3.0) 在不碰路口核心区的前提下先做直段抽稀控三角面（礼士路完整保留；严控弦高误差防宽干道接驳错台）
    if (R.bucketKey !== 'lishi') {
      const isExt = R.id.startsWith('road_ext_');
      const maxLen = isExt ? 18.5 : 13.0;
      const tol = isExt ? 0.040 : 0.031;
      const passes = isExt ? 3 : 2;
      const keepJ = new Uint8Array(R.rows.length);
      for (let k = 0; k < R.rows.length; k++) {
        if (R.bucketKey === 'xiaoba' && ((R.rows[k][1].x >= 490 && R.rows[k][1].x <= 550) || (R.rows[k][1].x >= -105 && R.rows[k][1].x <= -75 && R.rows[k][1].z >= -38 && R.rows[k][1].z <= -12))) { keepJ[k] = 1; continue; }
        for (const js of R.juncS) {
          if (Math.abs(R.s[k] - js.s) <= js.r) { keepJ[k] = 1; break; }
        }
      }
      for (let pass = 0; pass < passes; pass++) {
        for (let i = R.rows.length - 2; i > 0; i -= 2) {
          if (keepJ[i] || keepJ[i - 1] || keepJ[i + 1]) continue;
          const a = R.rows[i - 1], m = R.rows[i], b = R.rows[i + 1], L = a[1].distanceTo(b[1]);
          if (L < .01 || L > maxLen) continue;
          const u = a[1].distanceTo(m[1]) / L;
          if (m.every((p, j) => p.distanceTo(a[j].clone().lerp(b[j], u)) < tol)) {
            R.rows.splice(i, 1);
            keepJ.copyWithin(i, i + 1);
          }
        }
      }
      R.s = computeArcS(R.rows);
    }

    if (!R.locked) {
      // 3a) 对跨高级路边界、半跨边缘或大干道交叉区内长段局部细分
      const hitMaskRow = (row) => (
        (queryBucketsMaxY(seniorBuckets, row[0].x, row[0].z) !== null ? 1 : 0) |
        (queryBucketsMaxY(seniorBuckets, row[1].x, row[1].z) !== null ? 2 : 0) |
        (queryBucketsMaxY(seniorBuckets, row[2].x, row[2].z) !== null ? 4 : 0)
      );
      const denseRows = [R.rows[0]];
      let prevMask = hitMaskRow(R.rows[0]);
      for (let k = 0; k < R.rows.length - 1; k++) {
        const r0 = R.rows[k], r1 = R.rows[k + 1];
        const curMask = hitMaskRow(r1);
        const segL = r0[1].distanceTo(r1[1]);
        let needSub = (prevMask !== curMask);
        if (!needSub && prevMask > 0 && curMask > 0 && segL > 2.2) needSub = true;
        if (!needSub && segL > 1.8) {
          const midRow = [r0[0].clone().lerp(r1[0], 0.5), r0[1].clone().lerp(r1[1], 0.5), r0[2].clone().lerp(r1[2], 0.5)];
          if (hitMaskRow(midRow) !== prevMask) needSub = true;
        }
        if (needSub && segL > 1.2) {
          const targetStep = (prevMask !== curMask) ? 1.0 : 1.5;
          const sub = Math.min(8, Math.ceil(segL / targetStep));
          for (let m = 1; m < sub; m++) {
            const t = m / sub;
            denseRows.push([
              r0[0].clone().lerp(r1[0], t),
              r0[1].clone().lerp(r1[1], t),
              r0[2].clone().lerp(r1[2], t),
            ]);
          }
        }
        denseRows.push(r1);
        prevMask = curMask;
      }
      R.rows = denseRows;
      R.s = computeArcS(R.rows);

      // 3b) 逐顶点查询高级路顶面并精确锁至 ySenior - 0.008m（宽路贴近 locked 路端头时 0.25m 擦边兜底）
      const querySeniorSnap = (vx, vz) => {
        const direct = queryBucketsMaxY(seniorBuckets, vx, vz);
        if (direct !== null) return direct;
        if (R.id === 'road_campus_xiwu' && vx > 555 && vx < 572 && vz > -56 && vz < -44) {
          return queryBucketsMaxY(seniorBuckets, vx, vz + 0.35)
            ?? queryBucketsMaxY(seniorBuckets, vx - 0.35, vz + 0.35)
            ?? queryBucketsMaxY(seniorBuckets, vx, vz - 0.35);
        }
        return null;
      };
      const n = R.rows.length;
      const pinSum = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
      const pinHit = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
      const rowHit = new Uint8Array(n);
      const rowAvgD = new Float64Array(n);
      let anyPinned = false;
      for (let k = 0; k < n; k++) {
        let sAvg = 0, cnt = 0;
        for (let c = 0; c < 3; c++) {
          const v = R.rows[k][c];
          const sy = querySeniorSnap(v.x, v.z);
          if (sy !== null) {
            const d = (sy - 0.008) - v.y;
            pinSum[c][k] = d;
            pinHit[c][k] = 1;
            sAvg += d; cnt++;
          }
        }
        if (cnt > 0) {
          rowHit[k] = 1;
          anyPinned = true;
          sAvg /= cnt;
          rowAvgD[k] = sAvg;
          for (let c = 0; c < 3; c++) if (!pinHit[c][k]) pinSum[c][k] = sAvg;
        }
      }

      if (anyPinned) {
        // 3c) 非重叠区按「最近锁定断面」单调平滑衰减
        const leftPin = new Int32Array(n).fill(-1);
        const rightPin = new Int32Array(n).fill(-1);
        let lp = -1;
        for (let k = 0; k < n; k++) { if (rowHit[k]) lp = k; leftPin[k] = lp; }
        let rp = -1;
        for (let k = n - 1; k >= 0; k--) { if (rowHit[k]) rp = k; rightPin[k] = rp; }

        for (let k = 0; k < n; k++) {
          if (rowHit[k]) {
            for (let c = 0; c < 3; c++) R.rows[k][c].y += pinSum[c][k];
          } else {
            let num = 0, den = 0;
            const li = leftPin[k];
            if (li >= 0) {
              const ds = R.s[k] - R.s[li];
              const decay = clamp(Math.abs(rowAvgD[li]) / 0.06, 12, 28);
              if (ds < decay) {
                const u = 1 - smoothstep01(ds / decay);
                num += rowAvgD[li] * u; den += u;
              }
            }
            const ri = rightPin[k];
            if (ri >= 0) {
              const ds = R.s[ri] - R.s[k];
              const decay = clamp(Math.abs(rowAvgD[ri]) / 0.06, 12, 28);
              if (ds < decay) {
                const u = 1 - smoothstep01(ds / decay);
                num += rowAvgD[ri] * u; den += u;
              }
            }
            if (den > 1e-6) {
              const dy = num / Math.max(1.0, den);
              for (let c = 0; c < 3; c++) R.rows[k][c].y += dy;
            }
          }
        }

        // 3d) 仅锁定中心线踩入高级路的断面做强收敛纵坡限幅，再对确实落入高级路内的顶点精准贴死 ySenior - 0.008m
        const postMob = new Float64Array(n);
        for (let k = 0; k < n; k++) postMob[k] = pinHit[1][k] ? 0.0 : 1.0;
        const cy = new Float64Array(n), dL = new Float64Array(n), dR = new Float64Array(n);
        for (let k = 0; k < n; k++) {
          cy[k] = R.rows[k][1].y;
          dL[k] = clamp(R.rows[k][0].y - cy[k], -0.15, 0.15);
          dR[k] = clamp(R.rows[k][2].y - cy[k], -0.15, 0.15);
        }
        clampLongitudinalY(R.s, cy, R.maxGrade * 0.94, null, postMob, 280);
        for (let k = 0; k < n; k++) {
          if (!pinHit[1][k]) {
            R.rows[k][1].y = cy[k];
            R.rows[k][0].y = cy[k] + dL[k];
            R.rows[k][2].y = cy[k] + dR[k];
          }
          for (let c = 0; c < 3; c++) {
            const v = R.rows[k][c];
            const sy = querySeniorSnap(v.x, v.z);
            if (sy !== null) v.y = sy - 0.008;
          }
        }
      }
    }
    R.keepDense = null;

    // 将当前已定型道路顶面登记进高级路查询桶
    const rows = R.rows;
    for (let k = 0; k < rows.length - 1; k++) {
      const r0 = rows[k], r1 = rows[k + 1];
      if (R.bucketKey === 'lishi' && Math.max(r0[1].z, r1[1].z) > 307.45) continue;
      for (let c = 0; c < 2; c++) {
        addTriToBuckets(seniorBuckets, r0[c], r0[c + 1], r1[c]);
        addTriToBuckets(seniorBuckets, r0[c + 1], r1[c + 1], r1[c]);
      }
    }
  }
}

// 双向路侧护坡融合 + 石梯走廊基层顺坡削平：
// 1) 下坡侧安全软护坡回填（严守全校 157 栋建筑保护圈、门斗、运动场与水体红线，绝不切楼！）
// 2) 路内压平 + 上坡侧外扩 3.8m 柔和削坡（消除全部单侧埋土成沟）
// 3) 12 处石梯走廊下地形按起止真实地面顺坡削平（根治石梯端部 10m 网格斜切跳坎）
export function finishRoadBed(campus, roadEntries = []) {
  const t = campus.terrain;
  const rnx = t.renderNX, rnz = t.renderNZ;
  const H = t.meshVertY;
  const minX = t.renderMinX, minZ = t.renderMinZ;
  const stepX = t.renderStepX, stepZ = t.renderStepZ;

  // 阶段 A：构建全校地形顶点保护上限 maxSafeY（建筑/门斗/豁免球场/水体/石梯/低标高道路走廊）
  let maxSafeY = null;
  let cutLockVerts = null;
  let roadEdgeBuckets = null;
  const CELL = 24;
  if (roadEntries && roadEntries.length && rnx && rnz) {
    maxSafeY = new Float32Array(rnx * rnz);
    maxSafeY.fill(1e9);
    cutLockVerts = new Uint8Array(rnx * rnz);

    const clampBoxVertices = (cx, cz, radius, fn) => {
      const i0 = Math.max(0, Math.floor((cx - radius - minX) / stepX));
      const i1 = Math.min(rnx - 1, Math.ceil((cx + radius - minX) / stepX));
      const j0 = Math.max(0, Math.floor((cz - radius - minZ) / stepZ));
      const j1 = Math.min(rnz - 1, Math.ceil((cz + radius - minZ) / stepZ));
      for (let i = i0; i <= i1; i++) {
        const vx = minX + i * stepX;
        for (let j = j0; j <= j1; j++) {
          const vz = minZ + j * stepZ;
          const idx = i * rnz + j;
          fn(idx, vx, vz);
        }
      }
    };

    // 1) 非豁免实体建筑保护圈（<=3.8m 禁止抬高；3.8~9.5m 严禁高于 b.baseRelY - 0.08；同时锁住建筑底脚防止下挖悬空）
    for (const b of (t.houseObbs || [])) {
      if (!Number.isFinite(b.baseRelY)) continue;
      const R = Math.hypot(b.w, b.d) * 0.5 + 10.0;
      clampBoxVertices(b.x, b.z, R, (idx, vx, vz) => {
        const dOut = distToOBB(vx, vz, b.x, b.z, b.w, b.d, b.rot || 0);
        if (dOut <= 3.8) {
          if (H[idx] < maxSafeY[idx]) maxSafeY[idx] = H[idx];
          cutLockVerts[idx] = 1;
        } else if (dOut <= 9.6) {
          const lim = Math.max(H[idx], b.baseRelY - 0.08);
          if (lim < maxSafeY[idx]) maxSafeY[idx] = lim;
        }
      });
    }
    // 2) 门斗压平区保护
    for (const dp of (t.doorPads || [])) {
      clampBoxVertices(dp.x, dp.z, 10.5, (idx, vx, vz) => {
        const d = Math.hypot(vx - dp.x, vz - dp.z);
        if (d <= 5.0) {
          if (H[idx] < maxSafeY[idx]) maxSafeY[idx] = H[idx];
          cutLockVerts[idx] = 1;
        } else if (d <= 10.5) {
          const lim = Math.max(H[idx], dp.padRelY - 0.28);
          if (lim < maxSafeY[idx]) maxSafeY[idx] = lim;
        }
      });
    }
    // 3) 豁免场地（球场/跑道/停车场/广场）保护
    for (const p of (t.pads || [])) {
      if (!t._isExemptPad(p) || !Number.isFinite(p.padRelY)) continue;
      const R = Math.hypot(p.w, p.d) * 0.5 + 10.5;
      clampBoxVertices(p.x, p.z, R, (idx, vx, vz) => {
        const dOut = distToOBB(vx, vz, p.x, p.z, p.w, p.d, p.rot || 0);
        if (dOut <= 3.5) cutLockVerts[idx] = 1;
        if (dOut <= 10.5) {
          const lim = Math.max(H[idx], p.padRelY - 0.16);
          if (lim < maxSafeY[idx]) maxSafeY[idx] = lim;
        }
      });
    }
    // 4) 湖泊与大渡河水体及 9m 岸线保护
    for (const wb of (t.waterBodies || [])) {
      const poly = wb.polygonXZ || [];
      if (poly.length < 3) continue;
      let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
      for (const q of poly) {
        if (q[0] < pMinX) pMinX = q[0]; if (q[0] > pMaxX) pMaxX = q[0];
        if (q[1] < pMinZ) pMinZ = q[1]; if (q[1] > pMaxZ) pMaxZ = q[1];
      }
      const i0 = Math.max(0, Math.floor((pMinX - 10 - minX) / stepX));
      const i1 = Math.min(rnx - 1, Math.ceil((pMaxX + 10 - minX) / stepX));
      const j0 = Math.max(0, Math.floor((pMinZ - 10 - minZ) / stepZ));
      const j1 = Math.min(rnz - 1, Math.ceil((pMaxZ + 10 - minZ) / stepZ));
      for (let i = i0; i <= i1; i++) {
        const vx = minX + i * stepX;
        for (let j = j0; j <= j1; j++) {
          const vz = minZ + j * stepZ;
          const idx = i * rnz + j;
          if (t.pointInPoly(vx, vz, poly) || t.distToPolyEdge(vx, vz, poly) <= 9.5) {
            if (H[idx] < maxSafeY[idx]) maxSafeY[idx] = H[idx];
          }
        }
      }
    }
    // 5) 石梯走廊保护
    for (const st of (campus.bundle.stairs || [])) {
      const sx = st.startXZ[0], sz = st.startXZ[1], ex = st.endXZ[0], ez = st.endXZ[1];
      const cx = (sx + ex) * 0.5, cz = (sz + ez) * 0.5;
      const R = Math.hypot(ex - sx, ez - sz) * 0.5 + (st.w || 5) * 0.5 + 8.0;
      clampBoxVertices(cx, cz, R, (idx, vx, vz) => {
        const dx = ex - sx, dz = ez - sz, l2 = dx * dx + dz * dz || 1;
        const u = clamp(((vx - sx) * dx + (vz - sz) * dz) / l2, 0, 1);
        if (Math.hypot(vx - (sx + u * dx), vz - (sz + u * dz)) <= (st.w || 5) * 0.5 + 5.5) {
          if (H[idx] < maxSafeY[idx]) maxSafeY[idx] = H[idx];
        }
      });
    }
    // 6) 低标高道路走廊保护 + 路侧山坡回填段索引
    roadEdgeBuckets = new Map();
    for (const R of roadEntries) {
      const rows = R.rows;
      for (let k = 0; k < rows.length - 1; k++) {
        const r0 = rows[k], r1 = rows[k + 1];
        const minRY = Math.min(r0[0].y, r0[1].y, r0[2].y, r1[0].y, r1[1].y, r1[2].y);
        const halfR = (R.w || 5) * 0.5 + 4.8;
        const cx0 = (r0[1].x + r1[1].x) * 0.5, cz0 = (r0[1].z + r1[1].z) * 0.5;
        const segLen = Math.hypot(r1[1].x - r0[1].x, r1[1].z - r0[1].z);
        clampBoxVertices(cx0, cz0, segLen * 0.5 + halfR + 1.0, (idx, vx, vz) => {
          const dx = r1[1].x - r0[1].x, dz = r1[1].z - r0[1].z, l2 = dx * dx + dz * dz || 1;
          const u = clamp(((vx - r0[1].x) * dx + (vz - r0[1].z) * dz) / l2, 0, 1);
          const d = Math.hypot(vx - (r0[1].x + u * dx), vz - (r0[1].z + u * dz));
          if (d <= halfR) {
            const rY = r0[1].y + (r1[1].y - r0[1].y) * u;
            const lim = Math.min(minRY, rY) - 0.06;
            if (lim < maxSafeY[idx]) maxSafeY[idx] = lim;
          }
        });
      }
      if (R.id === 'road_ext_bridge') continue;
      const isLishi = R.bucketKey === 'lishi';
      const maxReach = isLishi ? 11.5 : 26.0;
      const shoulder = isLishi ? 2.2 : 8.5;
      for (let k = 0; k < rows.length - 1; k++) {
        const r0 = rows[k], r1 = rows[k + 1];
        for (const side of [0, 2]) {
          const a = r0[side], b = r1[side];
          const seg = { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, maxReach, shoulder };
          const x0 = Math.floor((Math.min(a.x, b.x) - maxReach) / CELL);
          const x1 = Math.floor((Math.max(a.x, b.x) + maxReach) / CELL);
          const z0 = Math.floor((Math.min(a.z, b.z) - maxReach) / CELL);
          const z1 = Math.floor((Math.max(a.z, b.z) + maxReach) / CELL);
          for (let gx = x0; gx <= x1; gx++) {
            for (let gz = z0; gz <= z1; gz++) {
              const key = gx + ',' + gz;
              if (!roadEdgeBuckets.has(key)) roadEdgeBuckets.set(key, []);
              roadEdgeBuckets.get(key).push(seg);
            }
          }
        }
      }
    }
  }

  // 阶段 B：路面投影内精确下压地形（优先削上坡高顶，防翘翘板把路侧空地压成深坑）
  const triangles = new Set();
  for (const group of campus._roadTriBuckets.values()) for (const f of group) triangles.add(f);
  for (const p of triangles) {
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8 - i; j++) {
      const k = 8 - i - j, x = (i * p.ax + j * p.bx + k * p.cx) / 8, z = (i * p.az + j * p.bz + k * p.cz) / 8;
      const lim = (i * p.ay + j * p.by + k * p.cy) / 8 - 0.05;
      lowerSoftAt(t, x, z, lim, lim - 0.45, null);
    }
  }

  // 阶段 C：上坡侧外扩柔和削坡（0.6~3.8m），改用 lowerSoftAt 严防 10m 网格翘翘板把路侧压成 3~5m 深坑
  const isProtectedCut = (x, z, buf = 1.45) => {
    if (t.isWater(x, z)) return true;
    for (const b of (t.houseObbs || [])) {
      if (Math.abs(x - b.x) > Math.max(b.w, b.d) + 3 || Math.abs(z - b.z) > Math.max(b.w, b.d) + 3) continue;
      if (distToOBB(x, z, b.x, b.z, b.w, b.d, b.rot || 0) < buf) return true;
    }
    return false;
  };
  if (roadEntries && roadEntries.length) {
    const cutOffsets = [
      { d: 0.6, lift: -0.05 },
      { d: 1.2, lift: -0.05 },
      { d: 1.9, lift: -0.02 },
      { d: 2.8, lift: 0.12 },
      { d: 3.8, lift: 0.34 },
    ];
    for (const R of roadEntries) {
      const rows = R.rows;
      const isLishi = R.bucketKey === 'lishi';
      for (let k = 0; k < rows.length - 1; k++) {
        const r0 = rows[k], r1 = rows[k + 1];
        const segL = Math.hypot(r1[1].x - r0[1].x, r1[1].z - r0[1].z);
        const subN = Math.max(1, Math.ceil(segL / 2.0));
        for (let m = 0; m <= subN; m++) {
          const u = m / subN;
          const cx = r0[1].x + (r1[1].x - r0[1].x) * u;
          const cz = r0[1].z + (r1[1].z - r0[1].z) * u;
          for (const side of [0, 2]) {
            const ex = r0[side].x + (r1[side].x - r0[side].x) * u;
            const ey = r0[side].y + (r1[side].y - r0[side].y) * u;
            const ez = r0[side].z + (r1[side].z - r0[side].z) * u;
            let dx = ex - cx, dz = ez - cz;
            const dl = Math.hypot(dx, dz) || 1;
            dx /= dl; dz /= dl;
            const list = isLishi ? cutOffsets.slice(0, 2) : cutOffsets;
            for (const co of list) {
              const ox = ex + dx * co.d, oz = ez + dz * co.d;
              const buf = co.d <= 1.25 ? 0.25 : 1.25;
              if (isProtectedCut(ox, oz, buf)) continue;
              const lim = ey + (isLishi ? 0.04 : co.lift);
              lowerSoftAt(t, ox, oz, lim, ey - 0.35, cutLockVerts);
            }
          }
        }
      }
    }
  }

  // 阶段 C.5：削坡完成后再做「路侧自然山坡回填 + 2 轮保护型圆润平滑」，让路面两边高凸起直接与自然山坡无缝衔接
  if (roadEdgeBuckets && maxSafeY) {
    const origH = new Float32Array(H);
    const liftedMask = new Uint8Array(rnx * rnz);
    for (let i = 0; i < rnx; i++) {
      const vx = minX + i * stepX;
      const gx = Math.floor(vx / CELL);
      for (let j = 0; j < rnz; j++) {
        const idx = i * rnz + j;
        if (maxSafeY[idx] <= H[idx] + 0.02) continue;
        const vz = minZ + j * stepZ;
        const segs = roadEdgeBuckets.get(gx + ',' + Math.floor(vz / CELL));
        if (!segs) continue;
        let bestTarget = H[idx];
        for (let m = 0; m < segs.length; m++) {
          const s = segs[m];
          const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
          const u = l2 < 1e-8 ? 0 : clamp(((vx - s.ax) * dx + (vz - s.az) * dz) / l2, 0, 1);
          const d = Math.hypot(vx - (s.ax + u * dx), vz - (s.az + u * dz));
          if (d >= s.maxReach) continue;
          const edgeY = s.ay + (s.by - s.ay) * u;
          const drop = edgeY - 0.07 - H[idx];
          if (drop <= 0.05) continue;
          const reach = Math.min(s.maxReach, s.shoulder + clamp(drop * 3.2, 6.5, 17.5));
          if (d >= reach) continue;
          const f = d <= s.shoulder ? 1.0 : (1.0 - smoothstep01((d - s.shoulder) / (reach - s.shoulder)));
          const cand = H[idx] + drop * f;
          if (cand > bestTarget) bestTarget = cand;
        }
        const capped = Math.min(bestTarget, maxSafeY[idx]);
        if (capped > H[idx] + 0.01) {
          H[idx] = capped;
          liftedMask[idx] = 1;
        }
      }
    }
    const tmpH = new Float32Array(H.length);
    for (let pass = 0; pass < 2; pass++) {
      tmpH.set(H);
      for (let i = 1; i < rnx - 1; i++) {
        for (let j = 1; j < rnz - 1; j++) {
          const idx = i * rnz + j;
          if (!liftedMask[idx]) continue;
          const avg = (
            tmpH[idx] * 4 +
            tmpH[(i - 1) * rnz + j] + tmpH[(i + 1) * rnz + j] +
            tmpH[i * rnz + (j - 1)] + tmpH[i * rnz + (j + 1)]
          ) / 8;
          H[idx] = clamp(avg, origH[idx], maxSafeY[idx]);
        }
      }
    }
    // 回填平滑后再对路面正投影内与近缘上坡(0.6~1.2m)做最终防草穿路与防埋土收口（不破坏下坡自然山坡）
    for (const p of triangles) {
      for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6 - i; j++) {
        const k = 6 - i - j, x = (i * p.ax + j * p.bx + k * p.cx) / 6, z = (i * p.az + j * p.bz + k * p.cz) / 6;
        lowerAt(t, x, z, (i * p.ay + j * p.by + k * p.cy) / 6 - 0.05);
      }
    }
    const postCutOffsets = [{ d: 0.6, lift: -0.06 }, { d: 1.2, lift: -0.04 }, { d: 1.8, lift: 0.06 }];
    for (let pass = 0; pass < 2; pass++) {
      for (const R of roadEntries) {
        const rows = R.rows;
        const isLishi = R.bucketKey === 'lishi';
        for (let k = 0; k < rows.length - 1; k++) {
          const r0 = rows[k], r1 = rows[k + 1];
          const segL = Math.hypot(r1[1].x - r0[1].x, r1[1].z - r0[1].z);
          const subN = Math.max(1, Math.ceil(segL / 2.0));
          for (let m = 0; m <= subN; m++) {
            const u = m / subN;
            const cx = r0[1].x + (r1[1].x - r0[1].x) * u;
            const cz = r0[1].z + (r1[1].z - r0[1].z) * u;
            for (const side of [0, 2]) {
              const ex = r0[side].x + (r1[side].x - r0[side].x) * u;
              const ey = r0[side].y + (r1[side].y - r0[side].y) * u;
              const ez = r0[side].z + (r1[side].z - r0[side].z) * u;
              let dx = ex - cx, dz = ez - cz;
              const dl = Math.hypot(dx, dz) || 1;
              dx /= dl; dz /= dl;
              for (const co of postCutOffsets) {
                const ox = ex + dx * co.d, oz = ez + dz * co.d;
                const pBuf = co.d <= 0.65 ? 0.05 : 0.20;
                if (isProtectedCut(ox, oz, pBuf)) continue;
                const lim = ey + (isLishi ? 0.05 : co.lift);
                const curG = t.sampleTerrainMeshY(ox, oz);
                if (curG > lim + 0.01) {
                  lowerSoftAt(t, ox, oz, lim, ey - 0.50, cutLockVerts);
                  if (co.d <= 1.25 && t.sampleTerrainMeshY(ox, oz) > ey + 0.09) {
                    lowerAt(t, ox, oz, ey + 0.04);
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  // 阶段 D：仅对起止端地形相对梯外地面反翘 >0.25m 的石梯局部微削梯口，避免大范围下挖
  for (const st of (campus.bundle.stairs || [])) {
    if (st.id === 'st_gate_steps') continue;
    const sx = st.startXZ[0], sz = st.startXZ[1], ex = st.endXZ[0], ez = st.endXZ[1];
    const dx = ex - sx, dz = ez - sz, L = Math.hypot(dx, dz);
    if (L < 1) continue;
    const ux = dx / L, uz = dz / L, rx = -uz, rz = ux;
    const hw = Math.max(2.5, st.w || 5) * 0.5 + 0.2;
    const yFootOut = campus.renderGroundY(sx - ux * 1.8, sz - uz * 1.8);
    const yFootIn = campus.renderGroundY(sx + ux * 0.4, sz + uz * 0.4);
    if (yFootIn - yFootOut > 0.25) {
      for (let d = 0.0; d <= 2.4; d += 0.6) {
        const cx = sx + ux * d, cz = sz + uz * d;
        const lim = yFootOut + (d / 2.4) * Math.min(0.45, Math.max(0.1, (yFootIn - yFootOut) * 0.5)) - 0.04;
        for (const wf of [-0.8, 0, 0.8]) {
          const px = cx + rx * hw * wf, pz = cz + rz * hw * wf;
          if (!isProtectedCut(px, pz, 1.25) && (!campus._roadClearanceAt || campus._roadClearanceAt(px, pz) >= 0.35)) {
            lowerAt(t, px, pz, lim);
          }
        }
      }
    }
  }

  const g = t.mesh.geometry;
  for (let i = 0; i < H.length; i++) g.attributes.position.setY(i, H[i]);
  g.attributes.position.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
}
