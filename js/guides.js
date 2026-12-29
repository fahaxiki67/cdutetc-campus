// 10 位校园楼前向导 + RPG 寻访彩蛋任务系统（转身挥手、头顶状态标、60s 防骚扰冷却、3D 金线指引与全校通限定印章）
import * as THREE from 'three';
import { cleanText } from './text_utils.js?v=19';

const STORAGE_KEY = 'cdutetc_visited_guides_v4';
const COOLDOWN_MS = 60000;
export const MASTER_SEAL_ID = 'stamp_all_guides';
export const MASTER_SEAL_TITLE = '成理工程全校通';

// 3 处新增核心地标向导（与原有 7 处共同构成 10 位校园向导）
export const EXTRA_GUIDE_SPOTS = [
  {
    id: 'npc_west_gate',
    name: '西校门迎宾学长',
    text: '“欢迎回到肖坝路 222 号！从西校门走进来，切到 2014 年还能重温当年校门横幅与青葱岁月。”',
    pinnedClean: true,
    linkedBuildingId: 'bld_gate_west_main',
    x: 11,
    z: -42,
    facingRad: 0.35,
  },
  {
    id: 'npc_t1',
    name: '第一教学楼辅导员',
    text: '“爬完好汉坡气喘吁吁赶早八的日子还记得吗？阶梯教室黑板前的粉笔字还没擦，进去坐一会儿吧。”',
    pinnedClean: true,
    linkedBuildingId: 'bld_t1',
    x: 794,
    z: -211,
    facingRad: -0.55,
  },
  {
    id: 'npc_cinema',
    name: '青年影院放映员',
    text: '“迎新晚会和周末电影都在图书馆东侧这栋礼堂里！推门进去看看熟悉的绛红座椅吧。”',
    pinnedClean: true,
    linkedBuildingId: 'bld_cinema',
    x: 774.2,
    z: -67.5,
    facingRad: 0.15,
  },
];

// 10 位向导形象、顺序与专属彩蛋配置
export const GUIDE_PROFILES = {
  npc_west_gate: {
    order: 1, spotLabel: '西校门广场',
    shirt: 0x2e5b88, pants: 0x2c3645, hair: 0x201a17, accent: 0xd9a74a, accessory: 'backpack',
    egg: { label: '🕰 切 2014 昔日校门', type: 'era', target: '2014' },
  },
  npc_lib: {
    order: 2, spotLabel: '图书馆前广场',
    shirt: 0x8f5b3c, pants: 0x383d46, hair: 0x261f1b, accent: 0xf0e4cf, accessory: 'book',
    egg: { label: '📖 步入图书馆阅览室', type: 'interior', target: 'int_library' },
  },
  npc_cinema: {
    order: 3, spotLabel: '理工青年影院',
    shirt: 0x9b312a, pants: 0x252830, hair: 0x1e1a18, accent: 0xe8c474, accessory: 'badge',
    egg: { label: '🎬 步入青年影院礼堂', type: 'interior', target: 'int_auditorium' },
  },
  npc_t1: {
    order: 4, spotLabel: '第一教学楼前',
    shirt: 0x354b66, pants: 0x272e3a, hair: 0x1f1b19, accent: 0x5d3d24, accessory: 'briefcase',
    egg: { label: '🏫 步入一教阶梯教室', type: 'interior', target: 'int_classroom' },
  },
  npc_museum: {
    order: 5, spotLabel: '核聚变博物馆前',
    shirt: 0x455a64, pants: 0x2b333a, hair: 0x231e1b, accent: 0xe67e22, accessory: 'badge',
    egg: { label: '⚛️ 步入核聚变展厅', type: 'interior', target: 'int_museum_hl1' },
  },
  npc_canteen: {
    order: 6, spotLabel: '第二食堂门口',
    shirt: 0x5c96be, pants: 0x313a45, hair: 0x241e1a, accent: 0xf7f5f0, accessory: 'apron',
    egg: { label: '🍜 步入第二食堂大厅', type: 'interior', target: 'int_canteen' },
  },
  npc_suguan: {
    order: 7, spotLabel: '半亩园宿舍区',
    shirt: 0xb84a45, pants: 0x373c44, hair: 0x2c2521, accent: 0xe8d5b5, accessory: 'longhair',
    egg: { label: '🛏 步入半亩园寝室', type: 'interior', target: 'int_dorm' },
  },
  npc_track: {
    order: 8, spotLabel: '山顶主运动场',
    shirt: 0x2c8c7c, pants: 0x2b3440, hair: 0x1f1a18, accent: 0xf1c40f, accessory: 'cap',
    egg: { label: '🏟 切 2014 看老操场', type: 'era', target: '2014' },
  },
  npc_nanpo: {
    order: 9, spotLabel: '南坡路口街口',
    shirt: 0xd97a38, pants: 0x3b3835, hair: 0x2b231e, accent: 0xf5ecd8, accessory: 'apron',
    egg: { label: '🏮 翻看南坡老照片', type: 'galleryFilter', target: 'south' },
  },
  npc_station: {
    order: 10, spotLabel: '肖坝旅游车站',
    shirt: 0x4e79a7, pants: 0x28313d, hair: 0x1e1a18, accent: 0x223042, accessory: 'cap',
    egg: { label: '⇄ 查看今昔对照', type: 'panel', target: 'compare' },
  },
};

function makeBadgeAtlas() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  const slots = [
    { ch: '!', bg: '#d98218', ring: '#fff3d6', fg: '#ffffff' },
    { ch: '★', bg: '#c0392b', ring: '#ffe7b3', fg: '#fff6d6' },
    { ch: '✓', bg: '#2e8b57', ring: '#e4f9ec', fg: '#ffffff' },
  ];
  slots.forEach((s, idx) => {
    const cx = idx * 64 + 32, cy = 32;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = s.bg;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = s.ring;
    ctx.stroke();
    ctx.fillStyle = s.fg;
    ctx.font = 'bold 34px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.ch, cx, cy + 2);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function makeSlicedPlane(slotIdx) {
  const geo = new THREE.PlaneGeometry(0.74, 0.74);
  const uv = geo.attributes.uv;
  const u0 = (slotIdx * 64) / 256;
  const u1 = ((slotIdx + 1) * 64) / 256;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    uv.setX(i, u0 + u * (u1 - u0));
  }
  uv.needsUpdate = true;
  return geo;
}

export class GuideNPCSystem {
  constructor(kp, groundAt, callbacks = {}) {
    this.kp = kp;
    this.groundAt = groundAt;
    this.cb = callbacks;
    this.group = new THREE.Group();
    this.group.name = 'guideNPCSystemGroup';

    this.visited = this._loadVisited();
    this.cooldowns = new Map();
    this.activeGuideId = null;
    this.dismissedId = null;
    this.guides = [];
    this.guideLineGroup = new THREE.Group();
    this.guideLineGroup.name = 'npcGuidanceRibbonGroup';
    this.guideLineGroup.visible = false;
    this.guideTargetId = null;
    this.group.add(this.guideLineGroup);

    // 共享低模几何体与 1 张状态徽标图集（严控三角面与纹理预算）
    this._box = new THREE.BoxGeometry(1, 1, 1);
    this._headGeo = new THREE.SphereGeometry(0.175, 8, 6);
    this._ringGeo = new THREE.RingGeometry(0.86, 1.04, 16).rotateX(-Math.PI / 2);
    this._badgeTex = makeBadgeAtlas();
    this._badgeMat = new THREE.MeshBasicMaterial({ map: this._badgeTex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this._badgeGeos = [makeSlicedPlane(0), makeSlicedPlane(1), makeSlicedPlane(2)];
    this._matCache = new Map();

    this._buildAllGuides();
    this._syncBadgeCountUI();
  }

  _mat(hex, rough = 0.8) {
    const k = hex + '_' + rough;
    if (!this._matCache.has(k)) {
      this._matCache.set(k, new THREE.MeshStandardMaterial({ color: hex, roughness: rough }));
    }
    return this._matCache.get(k);
  }

  _loadVisited() {
    const set = new Set();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) arr.forEach(id => set.add(String(id)));
      }
    } catch (_) {}
    return set;
  }

  _saveVisited() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(this.visited)));
    } catch (_) {}
  }

  _boxPart(sx, sy, sz, hex, rough = 0.82) {
    const m = new THREE.Mesh(this._box, this._mat(hex, rough));
    m.scale.set(sx, sy, sz);
    return m;
  }

  _buildAllGuides() {
    // 按顺序整理向导数组
    const sorted = [...(this.kp.npcs || [])].sort((a, b) => {
      const oa = (GUIDE_PROFILES[a.id] && GUIDE_PROFILES[a.id].order) || 99;
      const ob = (GUIDE_PROFILES[b.id] && GUIDE_PROFILES[b.id].order) || 99;
      return oa - ob;
    });
    this.kp.npcs = sorted;

    const ringUnvisitedMat = new THREE.MeshBasicMaterial({ color: 0xd98218, side: THREE.DoubleSide, transparent: true, opacity: 0.78 });
    const ringVisitedMat = new THREE.MeshBasicMaterial({ color: 0x2e8b57, side: THREE.DoubleSide, transparent: true, opacity: 0.72 });
    this._ringUnvisitedMat = ringUnvisitedMat;
    this._ringVisitedMat = ringVisitedMat;

    for (const n of this.kp.npcs) {
      const prof = GUIDE_PROFILES[n.id] || {
        order: 99, spotLabel: '校园节点',
        shirt: 0x3b6796, pants: 0x33465e, hair: 0x221d1a, accent: 0xe2a83b, accessory: 'badge',
        egg: null,
      };
      const g = this.groundAt(n.x, n.z);
      n.y = g;
      n.spotLabel = prof.spotLabel;
      n.egg = prof.egg;

      const root = new THREE.Group();
      root.position.set(n.x, g, n.z);

      const bodyPivot = new THREE.Group();
      const baseYaw = n.facingRad || 0;
      bodyPivot.rotation.y = baseYaw;
      bodyPivot.scale.set(0.84, 0.90, 0.84);
      root.add(bodyPivot);

      // 双腿底端下扎地面 -0.06m（g + 0.35 - 0.41 = g - 0.06），零悬空
      const legL = this._boxPart(0.15, 0.82, 0.17, prof.pants, 0.88);
      legL.position.set(-0.11, 0.35, 0);
      const legR = this._boxPart(0.15, 0.82, 0.17, prof.pants, 0.88);
      legR.position.set(0.11, 0.35, 0);
      bodyPivot.add(legL, legR);

      // 躯干
      const torso = this._boxPart(0.46, 0.62, 0.26, prof.shirt, 0.78);
      torso.position.set(0, 1.07, 0);
      bodyPivot.add(torso);

      // 特色服饰配件（零纹理）
      if (prof.accessory === 'apron') {
        const apron = this._boxPart(0.38, 0.64, 0.28, prof.accent, 0.84);
        apron.position.set(0, 0.92, 0.01);
        bodyPivot.add(apron);
      } else if (prof.accessory === 'backpack') {
        const bag = this._boxPart(0.32, 0.42, 0.15, prof.accent, 0.85);
        bag.position.set(0, 1.08, -0.18);
        bodyPivot.add(bag);
      } else if (prof.accessory === 'book') {
        const book = this._boxPart(0.24, 0.07, 0.18, prof.accent, 0.8);
        book.position.set(-0.24, 0.96, 0.16);
        bodyPivot.add(book);
      } else if (prof.accessory === 'badge') {
        const stripe = this._boxPart(0.14, 0.36, 0.275, prof.accent, 0.72);
        stripe.position.set(0, 1.08, 0.005);
        bodyPivot.add(stripe);
      }

      // 左臂
      const armL = this._boxPart(0.13, 0.54, 0.14, prof.shirt, 0.8);
      armL.position.set(-0.30, 1.07, 0);
      bodyPivot.add(armL);

      // 右臂（带肩枢轴，走近时优雅抬手挥手）
      const armRPivot = new THREE.Group();
      armRPivot.position.set(0.30, 1.32, 0);
      const armR = this._boxPart(0.13, 0.54, 0.14, prof.shirt, 0.8);
      armR.position.set(0, -0.25, 0);
      const handR = this._boxPart(0.11, 0.11, 0.11, 0xf0c8a0, 0.82);
      handR.position.set(0, -0.54, 0);
      armRPivot.add(armR, handR);
      if (prof.accessory === 'briefcase') {
        const bc = this._boxPart(0.08, 0.25, 0.34, prof.accent, 0.65);
        bc.position.set(0.05, -0.65, 0);
        armRPivot.add(bc);
      }
      bodyPivot.add(armRPivot);

      // 头部 + 发型/帽子
      const head = new THREE.Mesh(this._headGeo, this._mat(0xf0c8a0, 0.8));
      head.position.set(0, 1.56, 0);
      bodyPivot.add(head);

      const hair = this._boxPart(0.34, 0.14, 0.34, prof.hair, 0.85);
      hair.position.set(0, 1.67, -0.01);
      bodyPivot.add(hair);

      if (prof.accessory === 'cap') {
        const brim = this._boxPart(0.34, 0.05, 0.22, prof.accent, 0.8);
        brim.position.set(0, 1.66, 0.18);
        bodyPivot.add(brim);
      } else if (prof.accessory === 'longhair') {
        const lh = this._boxPart(0.34, 0.34, 0.14, prof.hair, 0.85);
        lh.position.set(0, 1.47, -0.12);
        bodyPivot.add(lh);
      }

      // 脚底微光环
      const isVis = this.visited.has(n.id);
      const ring = new THREE.Mesh(this._ringGeo, isVis ? ringVisitedMat : ringUnvisitedMat);
      ring.position.set(0, 0.03, 0);
      root.add(ring);

      // 头顶悬浮状态标（0=! 1=★ 2=✓）
      const badge = new THREE.Mesh(this._badgeGeos[isVis ? 2 : 0], this._badgeMat);
      badge.position.set(0, 2.38, 0);
      root.add(badge);

      this.group.add(root);
      this.guides.push({
        data: n,
        profile: prof,
        root,
        bodyPivot,
        armRPivot,
        ring,
        badge,
        badgeState: isVis ? 2 : 0,
        baseYaw,
        curYaw: baseYaw,
        waving: false,
      });
    }
  }

  refreshPositions() {
    for (const gd of this.guides) {
      const g = this.groundAt(gd.data.x, gd.data.z);
      gd.data.y = g;
      gd.root.position.set(gd.data.x, g, gd.data.z);
    }
  }

  _setBadgeSlot(gd, slot) {
    if (gd.badgeState === slot) return;
    gd.badgeState = slot;
    gd.badge.geometry = this._badgeGeos[slot];
  }

  _syncBadgeCountUI() {
    const el = document.getElementById('questCountBadge');
    if (el) el.textContent = `${this.visited.size}/${this.guides.length}`;
  }

  isMasterUnlocked() {
    return this.guides.length > 0 && this.visited.size >= this.guides.length;
  }

  markVisited(guideId, silent = false) {
    if (!this.guides.some(g => g.data.id === guideId)) return false;
    const isNew = !this.visited.has(guideId);
    if (isNew) {
      this.visited.add(guideId);
      this._saveVisited();
      const gd = this.guides.find(g => g.data.id === guideId);
      if (gd) {
        gd.ring.material = this._ringVisitedMat;
        this._setBadgeSlot(gd, 2);
      }
      this._syncBadgeCountUI();
      if (this.guideTargetId === guideId) this.clearGuidanceLine();
      if (this.isMasterUnlocked() && !silent && this.cb.onMasterUnlocked) {
        this.cb.onMasterUnlocked();
      }
    }
    return isNew;
  }

  getNextUnvisited(excludeId = null) {
    const next = this.guides.find(g => !this.visited.has(g.data.id) && g.data.id !== excludeId);
    if (next) return next;
    // 全集齐时循环推荐下一站重温
    const idx = this.guides.findIndex(g => g.data.id === excludeId);
    return this.guides[(idx + 1 + this.guides.length) % this.guides.length] || null;
  }

  clearGuidanceLine() {
    while (this.guideLineGroup.children.length) {
      const ch = this.guideLineGroup.children[0];
      this.guideLineGroup.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
    }
    this.guideLineGroup.visible = false;
    this.guideTargetId = null;
  }

  showGuidanceTo(targetId, fromXZ) {
    this.clearGuidanceLine();
    const target = this.guides.find(g => g.data.id === targetId) || this.getNextUnvisited(null);
    if (!target) return null;
    this.guideTargetId = target.data.id;

    const sx = fromXZ ? fromXZ.x : target.data.x;
    const sz = fromXZ ? fromXZ.z : target.data.z;
    const tx = target.data.x, tz = target.data.z;
    const dist = Math.hypot(tx - sx, tz - sz);
    const steps = Math.max(12, Math.min(48, Math.ceil(dist / 12)));
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = sx + (tx - sx) * u;
      const z = sz + (tz - sz) * u;
      const gy = this.groundAt(x, z);
      // 柔和贴坡金色流光带（悬高 +0.48m，绝不入地）
      pts.push(new THREE.Vector3(x, gy + 0.48, z));
    }

    // 扁平双面金色指引光带（低面数 ~96 三角面，零纹理）
    const hw = 0.36;
    const pos = [];
    const idx = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      let dx = next.x - prev.x, dz = next.z - prev.z;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl; dz /= dl;
      const nx = -dz * hw, nz = dx * hw;
      pos.push(pts[i].x - nx, pts[i].y, pts[i].z - nz);
      pos.push(pts[i].x + nx, pts[i].y, pts[i].z + nz);
      if (i < pts.length - 1) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    if (!this._guideLineMat) {
      this._guideLineMat = new THREE.MeshBasicMaterial({
        color: 0xf5b942, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false,
      });
    }
    const ribbon = new THREE.Mesh(geo, this._guideLineMat);
    this.guideLineGroup.add(ribbon);

    // 终点醒目金色光柱环
    const beaconGeo = new THREE.RingGeometry(1.15, 1.55, 24).rotateX(-Math.PI / 2);
    const beacon = new THREE.Mesh(beaconGeo, this._guideLineMat);
    beacon.position.set(tx, this.groundAt(tx, tz) + 0.14, tz);
    this.guideLineGroup.add(beacon);
    this.guideLineGroup.visible = true;
    return target;
  }

  renderDialogCard(bubbleEl, gd, fromXZ) {
    if (!bubbleEl || !gd) return;
    const n = gd.data;
    const isVis = this.visited.has(n.id);
    const nextGd = this.getNextUnvisited(n.id);
    const eggBtn = n.egg
      ? `<button type="button" class="npc-act-btn primary" data-npc-act="egg">${escapeSimple(n.egg.label)}</button>`
      : '';
    const nextBtn = nextGd
      ? `<button type="button" class="npc-act-btn" data-npc-act="guideNext">✨ 金线指引下一位（${escapeSimple(nextGd.profile.spotLabel)}）</button>`
      : '';

    bubbleEl.innerHTML = `
      <div class="npc-card-head">
        <span class="npc-tag">${isVis ? '✓ 已寻访' : '★ 校园向导'} · ${this.visited.size}/${this.guides.length}</span>
        <span class="npc-spot">${escapeSimple(gd.profile.spotLabel || '')}</span>
        <button type="button" class="npc-close-x" data-npc-act="close" aria-label="收起对话">✕</button>
      </div>
      <div class="npc-name">${escapeSimple(cleanText(n.name))}</div>
      <div class="npc-quote">${escapeSimple(cleanText(n.text || n.desc || ''))}</div>
      <div class="npc-actions">${eggBtn}${nextBtn}</div>
    `;
    bubbleEl.classList.remove('hidden');
    bubbleEl.style.transform = 'none';
    const bw = Math.min(bubbleEl.offsetWidth || 360, window.innerWidth - 20);
    const bh = bubbleEl.offsetHeight || 140;
    bubbleEl.style.left = Math.round(Math.max(10, Math.min(window.innerWidth - bw - 10, (window.innerWidth - bw) * 0.5))) + 'px';
    const st = document.getElementById('stage');
    const topBase = st ? Math.round(st.getBoundingClientRect().top + 58) : 168;
    bubbleEl.style.top = Math.round(Math.max(76, Math.min(window.innerHeight - bh - 92, topBase))) + 'px';

    bubbleEl.querySelectorAll('[data-npc-act]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const act = btn.dataset.npcAct;
        if (act === 'close') {
          this.dismissedId = n.id;
          this.cooldowns.set(n.id, Date.now());
          bubbleEl.classList.add('hidden');
          this.activeGuideId = null;
        } else if (act === 'egg' && n.egg && this.cb.onTriggerEgg) {
          this.cooldowns.set(n.id, Date.now());
          bubbleEl.classList.add('hidden');
          this.cb.onTriggerEgg(n.egg, n);
        } else if (act === 'guideNext' && nextGd) {
          this.showGuidanceTo(nextGd.data.id, fromXZ || { x: n.x, z: n.z });
          if (this.cb.onStatusHint) {
            this.cb.onStatusHint(`金色指引线已点亮：前往「${nextGd.profile.spotLabel}」拜访 ${nextGd.data.name}`);
          }
          bubbleEl.classList.add('hidden');
          this.cooldowns.set(n.id, Date.now());
        }
      });
    });
  }

  openGuideImmediately(guideId, bubbleEl, fromXZ) {
    const gd = this.guides.find(g => g.data.id === guideId);
    if (!gd) return false;
    this.cooldowns.delete(guideId);
    this.dismissedId = null;
    this._manualOpenUntil = Date.now() + 12000;
    this.markVisited(guideId);
    this.activeGuideId = guideId;
    this.renderDialogCard(bubbleEl, gd, fromXZ);
    return true;
  }

  update(camera, dt, elapsed, walkPos, inWalk, bubbleEl, hasBlockingOverlay) {
    // 1. 头顶状态标轻浮 + 朝向相机；走近自动转身挥手
    const px = walkPos ? walkPos.x : 0;
    const pz = walkPos ? walkPos.z : 0;

    let nearest = null;
    let nearestDist = Infinity;

    for (let i = 0; i < this.guides.length; i++) {
      const gd = this.guides[i];
      const d = inWalk ? Math.hypot(px - gd.data.x, pz - gd.data.z) : Infinity;

      // 悬浮轻标
      gd.badge.position.y = 2.02 + Math.sin(elapsed * 2.6 + i * 0.7) * 0.06;
      gd.badge.scale.setScalar(0.66);
      if (camera) gd.badge.lookAt(camera.position);

      const isVis = this.visited.has(gd.data.id);
      if (d <= 10.5) {
        gd.waving = true;
        if (!isVis) this._setBadgeSlot(gd, 1);
        const targetYaw = Math.atan2(px - gd.data.x, pz - gd.data.z);
        let diff = targetYaw - gd.curYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        gd.curYaw += diff * Math.min(1, dt * 6);
        gd.bodyPivot.rotation.y = gd.curYaw;
        // 优雅抬手挥动
        gd.armRPivot.rotation.z = 2.45 + Math.sin(elapsed * 7.2 + i) * 0.34;
        gd.armRPivot.rotation.x = 0.25;
      } else {
        gd.waving = false;
        this._setBadgeSlot(gd, isVis ? 2 : 0);
        let diff = gd.baseYaw - gd.curYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        gd.curYaw += diff * Math.min(1, dt * 3);
        gd.bodyPivot.rotation.y = gd.curYaw;
        gd.armRPivot.rotation.z *= Math.max(0, 1 - dt * 8);
        gd.armRPivot.rotation.x *= Math.max(0, 1 - dt * 8);
      }

      if (d < nearestDist) {
        nearestDist = d;
        nearest = gd;
      }
    }

    // 3D 金线柔和呼吸
    if (this._guideLineMat && this.guideLineGroup.visible) {
      this._guideLineMat.opacity = 0.68 + Math.sin(elapsed * 4.0) * 0.22;
    }

    // 2. 漫步近距自动弹出暖纸轻卡片（60s 防骚扰冷却、走远淡出）
    if (!bubbleEl) return;
    if (!inWalk || hasBlockingOverlay) {
      if (!bubbleEl.classList.contains('hidden')) bubbleEl.classList.add('hidden');
      return;
    }

    if (this.activeGuideId) {
      const act = this.guides.find(g => g.data.id === this.activeGuideId);
      const actD = act ? Math.hypot(px - act.data.x, pz - act.data.z) : Infinity;
      const manualGrace = Date.now() < (this._manualOpenUntil || 0);
      if (actD > (manualGrace ? 28.0 : 13.5)) {
        bubbleEl.classList.add('hidden');
        this.activeGuideId = null;
      }
    }

    if (nearest && nearestDist <= 7.6) {
      const id = nearest.data.id;
      const lastT = this.cooldowns.get(id) || 0;
      const inCooldown = (Date.now() - lastT) < COOLDOWN_MS;
      if (this.activeGuideId !== id && !inCooldown && this.dismissedId !== id) {
        this.markVisited(id);
        this.activeGuideId = id;
        this.cooldowns.set(id, Date.now());
        this.renderDialogCard(bubbleEl, nearest, walkPos);
      }
    } else if (!nearest || nearestDist > 9.0) {
      this.dismissedId = null;
    }
  }

  audit() {
    let wavingCount = 0;
    let floatingCount = 0;
    for (const gd of this.guides) {
      if (gd.waving) wavingCount++;
      const gNow = this.groundAt(gd.data.x, gd.data.z);
      if (Math.abs(gd.root.position.y - gNow) > 0.04) floatingCount++;
    }
    return {
      totalGuides: this.guides.length,
      visitedCount: this.visited.size,
      masterUnlocked: this.isMasterUnlocked(),
      wavingCount,
      floatingCount,
      guidanceLineVisible: this.guideLineGroup.visible,
      passed: this.guides.length === 10 && floatingCount === 0,
    };
  }
}

function escapeSimple(s) {
  return String(s || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
