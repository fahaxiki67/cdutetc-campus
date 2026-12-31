// 6 处可步入 1:1 室内空间：实例化合批 + 专属贴图追踪全量释放（退出纹理数精确回基线）+ 宿舍 2014/2026 切换
import * as THREE from 'three';

const TEX_BASE = () => (window.__V2A_BASE || new URL('./assets/web_ready_assets/v2_polish/', location.href).href) + 'textures/';

export class InteriorManager {
  constructor(bundle, baseRoot, terrain, renderer, opts = {}) {
    this.bundle = bundle;
    this.baseRoot = baseRoot;
    this.terrain = terrain;
    this.renderer = renderer;
    this.cleanCopy = opts.cleanCopy || null;
    this.unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
    this.unitPlane = new THREE.PlaneGeometry(1, 1);
    this.loader = new THREE.TextureLoader();

    this.root = null;
    this.current = null;
    this.dormEra = '2026';
    this.walkPos = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.keys = new Set();
    this.autoTour = false;
    this.tourT = 0;
    this.stepTops = [];
    this.wallColliders = [];

    this.ownedTextures = [];
    this.ownedMaterials = [];
    this._roomMats = new Map();
    this.texturesReadyPromise = Promise.resolve();
    this.texturesReadyFlag = false;

    window.addEventListener('keydown', e => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    this._bindDrag();
  }

  _bindDrag() {
    const cv = this.renderer.domElement;
    let dragging = false, lx = 0, ly = 0;
    cv.addEventListener('pointerdown', e => {
      if (!this.current) return;
      dragging = true; lx = e.clientX; ly = e.clientY;
      this.autoTour = false;
    });
    cv.addEventListener('pointermove', e => {
      if (!dragging || !this.current) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      this.yaw -= dx * 0.0042;
      this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - dy * 0.0042));
    });
    window.addEventListener('pointerup', () => { dragging = false; });
  }

  getPhotoFn(photoId) {
    const p = this.bundle.photos.find(x => x.id === photoId);
    return p ? p.fn : null;
  }

  _ob() {
    const raw = (this.current && this.current.outerBounds) || {};
    return {
      minX: raw.xMin !== undefined ? raw.xMin : (raw.minX !== undefined ? raw.minX : -10),
      maxX: raw.xMax !== undefined ? raw.xMax : (raw.maxX !== undefined ? raw.maxX : 10),
      minZ: raw.zMin !== undefined ? raw.zMin : (raw.minZ !== undefined ? raw.minZ : -10),
      maxZ: raw.zMax !== undefined ? raw.zMax : (raw.maxZ !== undefined ? raw.maxZ : 10),
    };
  }

  _mat(key, params, isBasic = false) {
    if (this._roomMats.has(key)) return this._roomMats.get(key);
    const m = isBasic ? new THREE.MeshBasicMaterial(params) : new THREE.MeshStandardMaterial(params);
    this._roomMats.set(key, m);
    this.ownedMaterials.push(m);
    return m;
  }

  _loadTex(fileOrUrl, rootAtStart, repeatX = 1, repeatY = 1) {
    const url = fileOrUrl.startsWith('http') || fileOrUrl.startsWith('..') || fileOrUrl.startsWith('/')
      ? fileOrUrl
      : TEX_BASE() + fileOrUrl;
    const full = url + (url.includes('?') ? '&' : '?') + 'v=9';
    this._pendingLoads = (this._pendingLoads || 0) + 1;
    const tex = this.loader.load(full, (t) => {
      if (this.root !== rootAtStart) return; // 已退出则 dispose 已释放，切勿再触发重传
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      if (t.repeat.x !== repeatX || t.repeat.y !== repeatY) { t.repeat.set(repeatX, repeatY); t.needsUpdate = true; }
      this._noteLoadDone(rootAtStart);
    }, undefined, () => {
      this._noteLoadDone(rootAtStart);
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(repeatX, repeatY);
    this.ownedTextures.push(tex);
    return tex;
  }

  _noteLoadDone(rootAtStart) {
    this._pendingLoads = Math.max(0, (this._pendingLoads || 1) - 1);
    if (this._pendingLoads === 0 && this.root === rootAtStart && this._texReadyResolve) {
      setTimeout(() => {
        if (this.root !== rootAtStart || !this._texReadyResolve) return;
        const r = this._texReadyResolve;
        this._texReadyResolve = null;
        this.texturesReadyFlag = true;
        r(true);
      }, 180);
    }
  }

  _makeCanvasTexture(w, h, drawFn) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    drawFn(ctx, w, h, null);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.ownedTextures.push(tex);
    return { tex, cv, drawFn };
  }

  // 黑板粉笔板书贴图：宽画幅自然比例，嵌入 chalkboard_lesson 原图 + 右侧几何板书
  _makeChalkboardTexture(rootAtStart) {
    const draw = (ctx, w, h, img) => {
      ctx.fillStyle = '#23523D';
      ctx.fillRect(0, 0, w, h);
      // 板面擦痕与木边框感
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.015)' : 'rgba(0,0,0,0.03)';
        ctx.fillRect((i * 97) % w, (i * 53) % h, 60 + (i % 40), 3);
      }
      if (img) {
        // 左栏完整嵌入原始黑板贴图（等比微幅适配，不拉伸文字）
        ctx.drawImage(img, 14, 10, 502, 500);
      } else {
        ctx.fillStyle = '#EAF6EE';
        ctx.font = 'bold 36px sans-serif';
        ctx.fillText('第三章 定积分的应用', 34, 66);
      }
      // 右半幅补充手写粉笔板书（自然横向排版）
      ctx.strokeStyle = 'rgba(240,248,240,0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(548, 24); ctx.lineTo(548, h - 24); ctx.stroke();
      ctx.fillStyle = '#F3FAF4';
      ctx.font = 'bold 38px "PingFang SC", "Hiragino Sans GB", sans-serif';
      ctx.fillText('定积分的几何意义', 578, 64);
      ctx.font = '29px "PingFang SC", "Hiragino Sans GB", sans-serif';
      ctx.fillStyle = '#DCEEE2';
      ctx.fillText('∫[a,b] f(x) dx = lim Σ f(ξᵢ) Δxᵢ', 578, 120);
      ctx.fillText('牛顿—莱布尼茨公式：∫[a,b] f(x) dx = F(b) − F(a)', 578, 168);

      // 右下直角坐标系与抛物线 y = x²、直线 y = x 围成面积
      const ox = 880, oy = 432, sc = 62;
      ctx.strokeStyle = '#EAF6EE'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(ox - 130, oy); ctx.lineTo(ox + 190, oy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ox, oy + 36); ctx.lineTo(ox, oy - 178); ctx.stroke();
      ctx.font = '24px sans-serif'; ctx.fillStyle = '#EAF6EE';
      ctx.fillText('x', ox + 196, oy + 8); ctx.fillText('y', ox - 10, oy - 184);
      // 抛物线 y = x^2 (sc/38)
      ctx.strokeStyle = '#FFD98A'; ctx.lineWidth = 4;
      ctx.beginPath();
      for (let px = -1.2; px <= 1.62; px += 0.04) {
        const sx = ox + px * 78, sy = oy - px * px * 78;
        if (px === -1.2) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
      // 直线 y = x
      ctx.strokeStyle = '#B7E8FF'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(ox - 1.2 * 78, oy + 1.2 * 78); ctx.lineTo(ox + 1.6 * 78, oy - 1.6 * 78); ctx.stroke();
      ctx.fillStyle = '#B7E8FF'; ctx.font = '22px sans-serif';
      ctx.fillText('y = x', ox + 112, oy - 100);
      ctx.fillStyle = '#FFD98A'; ctx.fillText('y = x²', ox - 95, oy - 128);

      ctx.fillStyle = '#F3FAF4';
      ctx.font = '27px "PingFang SC", "Hiragino Sans GB", sans-serif';
      ctx.fillText('例：求由 y = x² 与 y = x 所围图形的面积', 1135, 244);
      ctx.fillText('解：交点 x = 0, 1', 1135, 292);
      ctx.fillText('A = ∫₀¹ (x − x²) dx', 1135, 342);
      ctx.fillStyle = '#FFD98A';
      ctx.font = 'bold 30px "PingFang SC", "Hiragino Sans GB", sans-serif';
      ctx.fillText('= [x²/2 − x³/3]₀¹ = 1/6', 1135, 396);
      ctx.font = '22px "PingFang SC", sans-serif';
      ctx.fillStyle = '#DCEEE2';
      ctx.fillText('课后思考：旋转体体积 V = π∫[f(x)]² dx', 578, 486);
      // 底部粉笔槽
      ctx.fillStyle = '#B9B2A4';
      ctx.fillRect(0, h - 10, w, 10);
    };
    const ct = this._makeCanvasTexture(1920, 520, draw);
    // 异步把 chalkboard_lesson 原图绘入左栏并刷新同一 CanvasTexture（无额外 GPU 纹理分配）
    const img = new Image();
    img.onload = () => {
      if (this.root !== rootAtStart) return;
      draw(ct.cv.getContext('2d'), ct.cv.width, ct.cv.height, img);
      ct.tex.needsUpdate = true;
    };
    img.src = TEX_BASE() + 'chalkboard_lesson.webp?v=35';
    return ct.tex;
  }

  // 图书馆两层书脊贴图（512×1024 适配 0.94×2.0 书架立面自然比例）
  _makeBookshelfSpinesTexture() {
    const draw = (ctx, w, h, img) => {
      ctx.fillStyle = '#7A5435';
      ctx.fillRect(0, 0, w, h);
      if (img) {
        ctx.drawImage(img, 0, 0, w, h * 0.5 - 8);
        ctx.drawImage(img, 0, h * 0.5 + 8, w, h * 0.5 - 8);
      }
      ctx.fillStyle = '#6E4B2E';
      ctx.fillRect(0, h * 0.5 - 8, w, 16);
      ctx.fillStyle = '#8B5E3B';
      ctx.fillRect(0, 0, w, 8); ctx.fillRect(0, h - 8, w, 8);
    };
    const ct = this._makeCanvasTexture(512, 1024, draw);
    const img = new Image();
    img.onload = () => {
      if (!this.ownedTextures.includes(ct.tex)) return;
      draw(ct.cv.getContext('2d'), ct.cv.width, ct.cv.height, img);
      ct.tex.needsUpdate = true;
    };
    img.src = TEX_BASE() + 'bookshelf_spines.webp?v=35';
    return ct.tex;
  }

  enter(interiorId, dormEra = '2026') {
    this.dispose();
    const space = this.bundle.interiors3D.find(s => s.id === interiorId);
    if (!space) return false;
    this.current = space;
    this.dormEra = dormEra;

    let furniture = space.furniture || [];
    let photoFrames = space.photoFrames || [];
    let stairs = space.stairs || [];
    let fixtures = space.fixtures || [];
    let walkTargets = space.walkTargets || [];
    if (interiorId === 'int_dorm' && dormEra === '2014' && space.eraVariants && space.eraVariants['2014']) {
      const ev = space.eraVariants['2014'];
      if (ev.furniture) furniture = ev.furniture;
      if (ev.photoFrames) photoFrames = ev.photoFrames;
      if (ev.stairs) stairs = ev.stairs;
      if (ev.fixturesExcludeKinds) fixtures = fixtures.filter(f => !ev.fixturesExcludeKinds.includes(f.kind));
      if (ev.walkTargets) walkTargets = ev.walkTargets;
    }

    const root = new THREE.Group();
    root.name = 'interior_' + interiorId + '_' + dormEra;
    this.root = root;
    this.baseRoot.visible = false;
    this._pendingLoads = 0;
    this.texturesReadyFlag = false;
    this.texturesReadyPromise = new Promise(resolve => { this._texReadyResolve = resolve; });

    // 灯光
    root.add(new THREE.AmbientLight(0xffffff, 0.95));
    const dir = new THREE.DirectionalLight(0xfff5e6, 1.2);
    dir.position.set(8, 20, 12);
    const dir2 = new THREE.DirectionalLight(0xeef4ff, 0.55);
    dir2.position.set(-12, 14, 26);
    const hemi = new THREE.HemisphereLight(0xfffaf2, 0x9d9586, 0.65);
    root.add(dir, dir2, hemi);

    // 本房间专属贴图与材质
    const terrazzoTex = this._loadTex('terrazzo_floor.webp', root, 5, 6);
    const floorMat = this._mat('floorTerrazzo', { map: terrazzoTex, color: 0xffffff, roughness: 0.78, metalness: 0.04 });
    const woodTex = this._loadTex('wood_desk.webp', root, 1, 1);
    const woodMat = this._mat('woodDeskTop', { map: woodTex, color: 0xffffff, roughness: 0.62, metalness: 0.03 });
    const woodDarkMat = this._mat('woodCarcass', { color: 0x7d5638, roughness: 0.78 });
    const steelMat = this._mat('steelDark', { color: 0x4e5862, roughness: 0.45, metalness: 0.5 });
    const glassBlueMat = this._mat('windowBlueGlass', { color: 0x86cdf0, transparent: true, opacity: 0.3, roughness: 0.08, metalness: 0.18, depthWrite: false });
    const railGlassMat = this._mat('railGlass', { color: 0x5ecfc0, transparent: true, opacity: 0.24, roughness: 0.12, metalness: 0.05, depthWrite: false, side: THREE.DoubleSide });
    const windowFrameMat = this._mat('winFrameAlum', { color: 0xcfd6dc, roughness: 0.4, metalness: 0.45 });

    // 实例化桶收集
    const buckets = new Map();
    const pushBox = (mat, cx, cy, cz, sx, sy, sz, rotY = 0, pitch = 0) => {
      let b = buckets.get(mat.uuid);
      if (!b) { b = { mat, geo: this.unitBox, matrices: [] }; buckets.set(mat.uuid, b); }
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(cx, cy, cz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, rotY || 0, 0)),
        new THREE.Vector3(sx, sy, sz)
      );
      b.matrices.push(m);
    };
    const pushCyl = (mat, cx, cy, cz, sx, sy, sz) => {
      const key = mat.uuid + '_cyl';
      let b = buckets.get(key);
      if (!b) { b = { mat, geo: this.unitCyl, matrices: [] }; buckets.set(key, b); }
      b.matrices.push(new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz)));
    };
    // 平面（带旋转朝向，宽 w 高 h，中心 x,y,z）
    const planeBuckets = new Map();
    const pushPlane = (mat, w, h, cx, cy, cz, rotY = 0) => {
      let b = planeBuckets.get(mat.uuid);
      if (!b) { b = { mat, matrices: [] }; planeBuckets.set(mat.uuid, b); }
      b.matrices.push(new THREE.Matrix4().compose(
        new THREE.Vector3(cx, cy, cz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
        new THREE.Vector3(w, h, 1)
      ));
    };

    const palette = this.bundle.interiorsPalette || [];
    const colorMatCache = new Map();
    const matForColor = (hex, emissive = false) => {
      const k = String(hex) + (emissive ? '_e' : '');
      if (!colorMatCache.has(k)) {
        colorMatCache.set(k, this._mat('c_' + k, {
          color: hex,
          roughness: emissive ? 0.45 : 0.85,
          metalness: 0.03,
          emissive: emissive ? hex : 0x000000,
          emissiveIntensity: emissive ? 0.28 : 0,
        }));
      }
      return colorMatCache.get(k);
    };

    // 特殊构件贴图材质
    let chalkMat = null, spineMat = null, menuMat = null;
    if (interiorId === 'int_classroom') {
      const ct = this._makeChalkboardTexture(root);
      chalkMat = this._mat('chalkBoardFace', { map: ct, roughness: 0.88, emissive: 0xffffff, emissiveMap: ct, emissiveIntensity: 0.64 });
    }
    if (interiorId === 'int_library') {
      const spTex = this._makeBookshelfSpinesTexture();
      spineMat = this._mat('bookSpinesFace', { map: spTex, roughness: 0.8, emissive: 0xffffff, emissiveMap: spTex, emissiveIntensity: 0.50 });
    }
    if (interiorId === 'int_canteen') {
      const mTex = this._loadTex('canteen_lightbox_menu.webp', root, 1, 1);
      menuMat = this._mat('canteenMenuFace', { map: mTex, roughness: 0.4, emissive: 0xffffff, emissiveMap: mTex, emissiveIntensity: 0.64 });
    }

    const wallCreamMat = this._mat('wallWarmCream', { color: 0xf3efe6, roughness: 0.9 });
    const ceilMat = this._mat('ceilingClean', { color: 0xf8f7f4, roughness: 0.92 });

    const renderItem = (it, arrType) => {
      if (!it || !Array.isArray(it.p) || !Array.isArray(it.s)) return;
      const [x, y, z] = it.p, [sx, sy, sz] = it.s;
      const isCyl = it.shape === 'cylinder';
      const topY = it.topY !== undefined ? it.topY : (y + sy * 0.5);

      if (arrType === 'walls') {
        if (it.kind === 'floor_slab') {
          pushBox(floorMat, x, y, z, sx, sy, sz, it.rotY || 0);
        } else if (it.kind === 'ceiling_slab') {
          pushBox(ceilMat, x, y, z, sx, sy, sz, it.rotY || 0);
        } else {
          pushBox(wallCreamMat, x, y, z, sx, sy, sz, it.rotY || 0);
        }
        if (it.kind !== 'floor_slab' && it.kind !== 'ceiling_slab' && sy > 1.4 && Math.abs(y) < 3.6) {
          this.wallColliders.push({ cx: x, cz: z, sx, sz, rotY: it.rotY || 0 });
        }
        return;
      }

      if (arrType === 'windows') {
        // 蓝玻璃 + 金属窗框十字棂（不遮挡采光）
        const m = glassBlueMat;
        const g = new THREE.Mesh(isCyl ? this.unitCyl : this.unitBox, m);
        g.position.set(x, y, z); g.scale.set(sx, sy, sz);
        if (it.rotY) g.rotation.y = it.rotY;
        root.add(g);
        // 十字窗框棂条（厚度略大于玻璃确保在玻璃外沿显示）
        if (sx > sz) {
          pushBox(windowFrameMat, x, y, z, 0.05, sy, sz + 0.04);
          pushBox(windowFrameMat, x, y, z, sx, 0.05, sz + 0.04);
          pushBox(windowFrameMat, x - sx * 0.5, y, z, 0.05, sy, sz + 0.04);
          pushBox(windowFrameMat, x + sx * 0.5, y, z, 0.05, sy, sz + 0.04);
        } else {
          pushBox(windowFrameMat, x, y, z, sx + 0.04, sy, 0.05);
          pushBox(windowFrameMat, x, y, z, sx + 0.04, 0.05, sz);
          pushBox(windowFrameMat, x, y, z - sz * 0.5, sx + 0.04, sy, 0.05);
          pushBox(windowFrameMat, x, y, z + sz * 0.5, sx + 0.04, sy, 0.05);
        }
        return;
      }

      if (arrType === 'stairs') {
        pushBox(matForColor(palette[it.c] || '#D8D2C4'), x, y, z, sx, sy, sz, it.rotY || 0);
        if (it.walkable || sy <= 0.3) this.stepTops.push({ cx: x, cz: z, sx, sz, topY });
        return;
      }

      // ===== 特殊空间精细构件 =====
      if (interiorId === 'int_classroom') {
        // 黑板：木框 + 粉笔板书贴图（面朝学生 -Z 方向，rotation.y = π）
        if (arrType === 'furniture' && Math.abs(sx - 4.8) < 0.2 && Math.abs(sy - 1.25) < 0.1 && z > 8.5) {
          pushBox(woodDarkMat, x, y, z, sx + 0.14, sy + 0.14, 0.07);
          pushPlane(chalkMat, sx, sy, x, y, z - 0.042, Math.PI);
          return;
        }
        // 投影幕收起至黑板上方天花处，避免遮挡粉笔字
        if (arrType === 'furniture' && z > 8.6 && sz < 0.05 && sy > 0.9 && sx > 1.8) {
          pushBox(this._mat('screenRoll', { color: 0xdde2e7, roughness: 0.5, metalness: 0.2 }), x, 3.46, 8.72, sx, 0.16, 0.12);
          pushBox(steelMat, x, 3.56, 8.72, sx + 0.1, 0.05, 0.14);
          return;
        }
        if (arrType === 'furniture' && z > 8.6 && sz < 0.1 && sy < 0.15 && sx > 2.0 && y < 2.7) {
          return; // 旧幕布底杆移除（已随幕布收起）
        }
        // 24 张木课桌（桌面木纹 + 钢架桌腿与抽屉盒，消除实心方墩感）与讲台
        if (arrType === 'furniture' && Math.abs(sy - 0.74) < 0.04 && sx < 0.8) {
          pushBox(woodMat, x, y + sy * 0.5 - 0.025, z, sx, 0.05, sz, it.rotY || 0);
          pushBox(woodDarkMat, x, y + sy * 0.5 - 0.14, z, sx - 0.06, 0.16, sz - 0.06, it.rotY || 0);
          for (const lx of [-sx * 0.44, sx * 0.44]) {
            for (const lz of [-sz * 0.4, sz * 0.4]) {
              pushBox(steelMat, x + lx, y - 0.04, z + lz, 0.04, sy - 0.08, 0.04);
            }
          }
          return;
        }
        if (arrType === 'furniture' && Math.abs(sx - 1.5) < 0.05 && Math.abs(sy - 0.95) < 0.05) {
          pushBox(woodMat, x, y, z, sx, sy, sz, it.rotY || 0);
          return;
        }
        // 课椅木座背（独立座板 + 靠背 + 细钢腿，对照 P0211）
        if (arrType === 'furniture' && Math.abs(sx - 0.45) < 0.04 && Math.abs(sy - 0.82) < 0.05) {
          const chWood = this._mat('chairWood', { color: 0xb58352, roughness: 0.65 });
          const floorY = y - sy * 0.5;
          pushBox(chWood, x, floorY + 0.44, z, sx, 0.045, sz * 0.88, it.rotY || 0);
          pushBox(chWood, x, floorY + 0.70, z - sz * 0.4, sx, 0.24, 0.04, it.rotY || 0);
          for (const lx of [-sx * 0.42, sx * 0.42]) {
            pushBox(steelMat, x + lx, floorY + 0.22, z + sz * 0.36, 0.03, 0.44, 0.03);
            pushBox(steelMat, x + lx, floorY + 0.38, z - sz * 0.4, 0.03, 0.76, 0.03);
          }
          return;
        }
      }

      if (interiorId === 'int_library') {
        // 书架（c=7, s≈0.6×2.0×0.94）：木书架芯 + 两侧彩色书脊平面
        if (arrType === 'furniture' && Math.abs(sx - 0.6) < 0.05 && Math.abs(sy - 2.0) < 0.08 && Math.abs(sz - 0.94) < 0.08) {
          pushBox(woodDarkMat, x, y, z, 0.5, sy, sz - 0.04);
          pushBox(woodDarkMat, x, y + sy * 0.5 - 0.015, z, 0.62, 0.05, sz + 0.02);
          pushBox(woodDarkMat, x, y - sy * 0.5 + 0.03, z, 0.62, 0.06, sz + 0.02);
          pushPlane(spineMat, sz - 0.06, sy - 0.1, x - 0.258, y, z, -Math.PI * 0.5);
          pushPlane(spineMat, sz - 0.06, sy - 0.1, x + 0.258, y, z, Math.PI * 0.5);
          return;
        }
        // 8 张阅览桌：桌面木纹理 + 桌上 #1E6B4F 绿罩黄铜台灯
        if (arrType === 'furniture' && Math.abs(sx - 1.2) < 0.05 && Math.abs(sy - 0.76) < 0.05 && Math.abs(sz - 2.4) < 0.08) {
          pushBox(woodMat, x, y, z, sx, sy, sz, it.rotY || 0);
          const tableTop = y + sy * 0.5;
          const brassMat = this._mat('lampBrass', { color: 0xc9a24a, roughness: 0.32, metalness: 0.72 });
          const greenShadeMat = this._mat('lampGreenShade', { color: 0x1e6b4f, roughness: 0.34, metalness: 0.15 });
          const bulbGlowMat = this._mat('lampWarmGlow', { color: 0xfff1c2, emissive: 0xffe39c, emissiveIntensity: 0.85, roughness: 0.5 });
          pushCyl(brassMat, x, tableTop + 0.02, z, 0.22, 0.04, 0.22);
          pushCyl(brassMat, x, tableTop + 0.2, z, 0.04, 0.34, 0.04);
          pushBox(greenShadeMat, x, tableTop + 0.38, z, 0.42, 0.14, 0.28);
          pushBox(greenShadeMat, x, tableTop + 0.455, z, 0.32, 0.03, 0.2);
          pushBox(bulbGlowMat, x, tableTop + 0.31, z, 0.34, 0.015, 0.2);
          return;
        }
        // 阅览座椅暖木色
        if (arrType === 'furniture' && Math.abs(sx - 0.42) < 0.04 && Math.abs(sy - 0.82) < 0.04) {
          pushBox(this._mat('libChairWood', { color: 0x8c5e3b, roughness: 0.7 }), x, y, z, sx, sy, sz);
          return;
        }
      }

      if (interiorId === 'int_canteen') {
        // 8 个明档菜单灯箱：方幅菜单贴图完整显示「学生二食堂·今日明档」与菜品价格
        if (arrType === 'fixtures' && (it.c === 25 || it.c === 43) && Math.abs(sy - 0.55) < 0.06 && Math.abs(sz - 0.14) < 0.04 && z > 29) {
          const ly = 2.32;
          pushBox(this._mat('lightboxFrameRed', { color: 0xb93628, roughness: 0.5 }), x, ly, z, 1.66, 1.66, 0.13);
          pushBox(this._mat('lightboxBoxCream', { color: 0xfff8e8, roughness: 0.5 }), x, ly, z, 1.56, 1.56, 0.145);
          pushPlane(menuMat, 1.48, 1.48, x, ly, z - 0.079, Math.PI); // 面朝 -Z 大厅顾客
          // 吊杆从灯箱顶延伸至天花板
          pushBox(steelMat, x, (ly + 0.83 + 4.5) * 0.5, z, 0.05, 4.5 - (ly + 0.83), 0.05);
          return;
        }
        // 原短吊杆跳过（已在灯箱内新建整根吊杆）
        if (arrType === 'fixtures' && Math.abs(sx - 0.06) < 0.02 && Math.abs(sy - 1.45) < 0.08 && z > 29) return;
        // 售卖柜台不锈钢材质
        if (arrType === 'furniture' && Math.abs(sx - 10.4) < 0.2 && Math.abs(sy - 0.92) < 0.06) {
          pushBox(this._mat('counterSteel', { color: 0xd2d8de, roughness: 0.32, metalness: 0.62 }), x, y, z, sx, sy, sz);
          return;
        }
        if (arrType === 'furniture' && Math.abs(sx - 10.4) < 0.2 && Math.abs(sy - 0.06) < 0.03) {
          pushBox(this._mat('counterTopStone', { color: 0xebe6dc, roughness: 0.45 }), x, y, z, sx, sy, sz);
          return;
        }
        // 餐桌木纹台面
        if (arrType === 'furniture' && sy > 0.72 && sy < 0.85 && sx > 1.0 && sz > 0.6) {
          pushBox(woodMat, x, y, z, sx, sy, sz, it.rotY || 0);
          return;
        }
      }

      if (interiorId === 'int_dorm') {
        // 木纹书桌
        if (arrType === 'furniture' && ((Math.abs(sx - 0.68) < 0.06 && Math.abs(sy - 0.76) < 0.08 && sz > 1.4) || (Math.abs(sx - 0.8) < 0.05 && Math.abs(sy - 0.74) < 0.05))) {
          pushBox(woodMat, x, y, z, sx, sy, sz);
        }
      }

      if (interiorId === 'int_auditorium') {
        // v43: 精修青年影院座椅（彻底消除方块积木感，对照 GM068 改为酒红软包座垫 + 倾角高靠背 + 深胡桃木扶手 + 黑色金属脚架）
        if (arrType === 'furniture' && it.c === 20 && sy < 0.5) {
          const seatVelvet = this._mat('audSeatRed', { color: 0x8f2222, roughness: 0.78 });
          const legDark = this._mat('audSeatLeg', { color: 0x262426, roughness: 0.42, metalness: 0.55 });
          pushBox(seatVelvet, x, y + sy * 0.25, z, sx * 0.9, 0.12, sz * 0.86);
          pushBox(legDark, x - sx * 0.44, y - sy * 0.15, z, 0.05, sy * 0.9, 0.18);
          pushBox(legDark, x + sx * 0.44, y - sy * 0.15, z, 0.05, sy * 0.9, 0.18);
          return;
        }
        if (arrType === 'furniture' && it.c === 20 && sy > 0.8 && sz < 0.12) {
          const backVelvet = this._mat('audSeatRed2', { color: 0x7c1c1e, roughness: 0.82 });
          const trimGold = this._mat('audSeatBackTrim', { color: 0x523424, roughness: 0.65 });
          pushBox(backVelvet, x, y + 0.04, z, sx * 0.88, sy * 0.72, 0.08);
          pushBox(trimGold, x, y + 0.04, z - 0.045, sx * 0.90, sy * 0.74, 0.025);
          // 两侧深木色扶手
          pushBox(woodDarkMat, x - sx * 0.48, y - sy * 0.14, z + 0.22, 0.06, 0.06, 0.40);
          pushBox(woodDarkMat, x + sx * 0.48, y - sy * 0.14, z + 0.22, 0.06, 0.06, 0.40);
          return;
        }
        // 把原底座整块土黄台阶拆减视觉笨重感为深暖棕影院阶梯地毯
        if (arrType === 'furniture' && it.c !== 20 && sy > 0.4 && sy < 1.1 && sx > 3.0) {
          pushBox(this._mat('audStepCarpet', { color: 0x5d4537, roughness: 0.92 }), x, y, z, sx, sy, sz);
          return;
        }
      }

      // 通用材质映射
      const isGlassRail = (Math.min(sx, sy, sz) <= 0.16 && String(palette[it.c] || '').toUpperCase() === '#48C9B0');
      if (isGlassRail) {
        pushBox(railGlassMat, x, y, z, sx, sy, sz, it.rotY || 0);
        return;
      }
      const isEmit = arrType === 'fixtures' && (sy < 0.3 || it.c === 14 || it.c === 1);
      if (isCyl) pushCyl(matForColor(palette[it.c] || '#d8d2c4'), x, y, z, sx, sy, sz);
      else pushBox(matForColor(palette[it.c] || '#d8d2c4', isEmit), x, y, z, sx, sy, sz, it.rotY || 0);

      if (it.kind === 'floor_slab' && it.p[1] > 1.5) {
        this.stepTops.push({ cx: x, cz: z, sx, sz, topY });
      }
    };

    (space.walls || []).forEach(it => renderItem(it, 'walls'));
    (space.windows || []).forEach(it => renderItem(it, 'windows'));
    fixtures.forEach(it => renderItem(it, 'fixtures'));
    furniture.forEach(it => renderItem(it, 'furniture'));
    stairs.forEach(it => renderItem(it, 'stairs'));

    // 二层平台可踩补登（floor_slab p[1]>1.5 在 walls 分支跳过，这里补）
    for (const it of (space.walls || [])) {
      if (it.kind === 'floor_slab' && it.p[1] > 1.5) {
        this.stepTops.push({ cx: it.p[0], cz: it.p[2], sx: it.s[0], sz: it.s[2], topY: it.p[1] + it.s[1] * 0.5 });
      }
    }

    // ===== 窗外青山天空背景面（透过蓝玻璃看到山与云） =====
    const wins = space.windows || [];
    if (wins.length) {
      const skyTex = this._loadTex('mountain_sky_view.webp', root, 1, 1);
      skyTex.wrapS = THREE.ClampToEdgeWrapping; skyTex.wrapT = THREE.ClampToEdgeWrapping;
      const skyMat = this._mat('outdoorMountainSky', { map: skyTex, side: THREE.DoubleSide });
      const xs = wins.map(w => w.p[0]), zs = wins.map(w => w.p[2]);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
      const wallsToAdd = new Set();
      for (const w of wins) {
        const [x, y, z] = w.p, [sx] = w.s;
        if (w.s[2] <= 0.12) {
          const side = z < (minZ + maxZ) * 0.5 ? 'z-' : 'z+';
          if (wallsToAdd.has(side)) continue;
          wallsToAdd.add(side);
          pushPlane(skyMat, 22, 9.5, (minX + maxX) * 0.5, 3.4, side === 'z-' ? minZ - 1.4 : maxZ + 1.4, side === 'z-' ? 0 : Math.PI);
        } else if (w.s[0] <= 0.12) {
          const side = x < (minX + maxX) * 0.5 ? 'x-' : 'x+';
          if (wallsToAdd.has(side)) continue;
          wallsToAdd.add(side);
          pushPlane(skyMat, 22, 9.5, side === 'x-' ? minX - 1.4 : maxX + 1.4, 3.4, (minZ + maxZ) * 0.5, side === 'x-' ? Math.PI * 0.5 : -Math.PI * 0.5);
        }
      }
    }

    // ===== 宿舍上下铺护栏与爬梯（靠床外侧与床端，绝不占用中央走廊） =====
    if (interiorId === 'int_dorm') {
      const railMat = this._mat('dormRailSteel', { color: 0xc4cbd2, roughness: 0.35, metalness: 0.6 });
      // 上铺床垫近似（y 在 1.3~1.95 间、厚 0.08~0.15 的长板）
      const uppers = furniture.filter(it => it.s && it.s[1] >= 0.07 && it.s[1] <= 0.18 && it.s[2] > 1.4 && it.p[1] > 1.25 && it.p[1] < 2.0);
      for (const m of uppers) {
        const [x, y, z] = m.p, [sx, sy, sz] = m.s;
        const outerSign = x >= 0 ? 1 : -1;
        const rx = x + outerSign * (sx * 0.5 + 0.02);
        // 外侧护栏：两根横杆 + 两端竖杆（高度高出床面 0.32m）
        pushBox(railMat, rx, y + 0.26, z, 0.04, 0.04, sz * 0.86);
        pushBox(railMat, rx, y + 0.40, z, 0.04, 0.04, sz * 0.86);
        for (const dz of [-sz * 0.41, sz * 0.41]) {
          pushBox(railMat, rx, y + 0.2, z + dz, 0.04, 0.42, 0.04);
        }
        // 床尾爬梯（放在床身 z 末端外侧，横向位置仍在床宽内，不占中央走道）
        const lz = z + sz * 0.5 + 0.05;
        for (const dx of [-0.16, 0.16]) {
          pushBox(railMat, x + dx, y * 0.5 + 0.2, lz, 0.035, y + 0.4, 0.035);
        }
        for (let r = 0; r < 5; r++) {
          pushBox(railMat, x, 0.32 + r * (y / 4.6), lz, 0.34, 0.03, 0.035);
        }
      }
    }

    // ===== 礼堂红色舞台幕布 + LED 舞台大屏 + 侧墙竖条木吸声板 + 过道暖光灯带（对照 GM068 精修） =====
    if (interiorId === 'int_auditorium') {
      const curtainMat = this._mat('stageCurtainRed', { color: 0x8c221c, roughness: 0.88 });
      for (let i = -14; i <= 14; i++) {
        pushCyl(curtainMat, i * 0.85, 5.2, 39.35, 0.78, 7.6, 0.35);
      }
      pushBox(woodDarkMat, 0, 1.03, 36.0, 12.0, 0.06, 6.0); // 舞台木地板台缘
      // 两侧暖木竖条吸声板与上部灯槽（对照 GM068 影院侧墙声学木格栅）
      const mAcousticWood = this._mat('audAcousticWood', { color: 0xa98560, roughness: 0.76 });
      const mAcousticBand = this._mat('audAcousticBand', { color: 0xdcccb6, roughness: 0.82 });
      const mAisleGlow = this._mat('audAisleGlow', { color: 0xffe4a8, emissive: 0xffc864, emissiveIntensity: 0.9, roughness: 0.35 });
      for (const sideX of [-11.8, 11.8]) {
        for (let az = 5.5; az <= 35.5; az += 2.6) {
          pushBox(mAcousticWood, sideX, 3.2, az, 0.16, 4.4, 1.9);
          pushBox(mAcousticBand, sideX, 6.1, az, 0.14, 1.5, 2.4);
        }
      }
      // 中央过道暖黄地脚灯条与吊顶筒灯阵列
      for (let az = 7.0; az <= 32.0; az += 2.5) {
        pushBox(mAisleGlow, -1.35, 0.08, az, 0.08, 0.04, 1.2);
        pushBox(mAisleGlow, 1.35, 0.08, az, 0.08, 0.04, 1.2);
      }
      for (const lx of [-6.0, 0, 6.0]) {
        for (let lz = 8.0; lz <= 34.0; lz += 5.2) {
          pushBox(mAisleGlow, lx, 7.65, lz, 0.65, 0.08, 0.65);
        }
      }
      const ledCv = this._makeCanvasTexture(1280, 512, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#7E1E18'); g.addColorStop(0.5, '#A62C22'); g.addColorStop(1, '#6B1915');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(244,207,115,0.65)'; ctx.lineWidth = 6;
        ctx.strokeRect(22, 22, w - 44, h - 44);
        ctx.fillStyle = '#F9D987';
        ctx.font = 'bold 74px "PingFang SC", "Songti SC", serif';
        ctx.textAlign = 'center';
        ctx.fillText('理工青年影院', w / 2, h * 0.46);
        ctx.font = '36px "PingFang SC", sans-serif';
        ctx.fillStyle = '#FCEBC4';
        ctx.fillText('乐山肖坝路 222 号 · 校友青春记忆', w / 2, h * 0.68);
      });
      const ledMat = this._mat('stageLedScreen', { map: ledCv.tex });
      pushPlane(ledMat, 11.2, 4.4, 0, 3.2, 38.27, Math.PI); // 面朝 -Z 观众席
    }

    // ===== 教室吊装日光灯管、粉笔槽与教室班训（对照 P0206 / P0211） =====
    if (interiorId === 'int_classroom') {
      const tubeGlow = this._mat('classFluorescentGlow', { color: 0xf8fbff, emissive: 0xeef6ff, emissiveIntensity: 0.95, roughness: 0.3 });
      for (const lx of [-2.4, 0, 2.4]) {
        for (const lz of [2.2, 4.4, 6.6]) {
          pushBox(tubeGlow, lx, 3.32, lz, 1.35, 0.06, 0.14);
          pushBox(steelMat, lx - 0.5, 3.55, lz, 0.025, 0.45, 0.025);
          pushBox(steelMat, lx + 0.5, 3.55, lz, 0.025, 0.45, 0.025);
        }
      }
      // 黑板粉笔槽与黑板擦
      pushBox(woodDarkMat, 0, 1.05, 8.70, 4.9, 0.06, 0.14);
      pushBox(this._mat('chalkEraser', { color: 0x3b6e4c, roughness: 0.85 }), 1.2, 1.11, 8.68, 0.18, 0.06, 0.07);
    }

    // ===== 图书馆阅览区暖光条灯与窗口窗帘（对照 P0229 / GM039） =====
    if (interiorId === 'int_library') {
      const libGlow = this._mat('libCeilingGlow', { color: 0xfff5dc, emissive: 0xffe4aa, emissiveIntensity: 0.85, roughness: 0.4 });
      const curtainBlue = this._mat('libCurtainMat', { color: 0x3a4d62, roughness: 0.88 });
      for (const lx of [-6.0, -2.0, 2.0, 6.0]) {
        for (const lz of [14.0, 20.0, 26.0, 32.0]) {
          pushBox(libGlow, lx, 3.72, lz, 0.22, 0.08, 3.2);
        }
      }
      for (const lz of [13.5, 21.5, 29.5]) {
        pushBox(curtainBlue, -9.65, 2.1, lz, 0.14, 3.2, 0.85);
        pushBox(curtainBlue, 9.65, 2.1, lz, 0.14, 3.2, 0.85);
      }
    }

    // ===== 核聚变博物馆蓝色序厅圆柱、红框展板墙与白色工业桁架（对照 P0262 与 13726920/13726921） =====
    if (interiorId === 'int_museum_hl1') {
      const mBlueDrum = this._mat('musLobbyBlueDrum', { color: 0x164a96, roughness: 0.42 });
      const mRedFrame = this._mat('musBoardRedFrame', { color: 0xb62b24, roughness: 0.55 });
      const mBoardFace = this._mat('musBoardFace', { color: 0xf6f1e6, roughness: 0.72 });
      const mCoilBlue = this._mat('hl1CoilBlue', { color: 0x1e5ca8, roughness: 0.35, metalness: 0.45 });
      const mCoilGreen = this._mat('hl1CoilGreen', { color: 0x1e8a58, roughness: 0.38, metalness: 0.35 });
      const mTruss = this._mat('musRoofTruss', { color: 0xe6e8ec, roughness: 0.55, metalness: 0.22 });
      // 侧墙连续红框展板带（对照 13726921 环形红框展陈墙）
      for (const sxW of [-13.4, 13.4]) {
        for (let mz = 7.0; mz <= 29.0; mz += 4.2) {
          pushBox(mRedFrame, sxW, 2.15, mz, 0.16, 1.85, 3.1);
          pushBox(mBoardFace, sxW + (sxW < 0 ? 0.09 : -0.09), 2.15, mz, 0.04, 1.66, 2.9);
        }
      }
      // 顶部工业钢桁架与 HL-1 上方标志性蓝/绿冷却环管
      for (let tz = 6.0; tz <= 30.0; tz += 6.0) {
        pushBox(mTruss, 0, 7.6, tz, 26.8, 0.34, 0.28);
      }
      pushCyl(mCoilBlue, 0, 5.1, 20.0, 5.6, 0.42, 5.6);
      pushCyl(mCoilGreen, 0, 4.4, 20.0, 4.8, 0.36, 4.8);
      pushCyl(mBlueDrum, -7.8, 1.85, 6.2, 2.4, 3.6, 2.4);
    }

    // ===== 学生食堂暖光档口招牌长廊、顶部暖灯带与前景原木长桌凳（对照 P0233 / P0221） =====
    if (interiorId === 'int_canteen') {
      const mWarmFascia = this._mat('canteenWarmFascia', { color: 0x8f2d22, roughness: 0.55 });
      const mWarmLight = this._mat('canteenWarmStrip', { color: 0xfff0c4, emissive: 0xffd578, emissiveIntensity: 0.9, roughness: 0.3 });
      const mWarmOak = this._mat('canteenWarmOak', { color: 0xc58c48, roughness: 0.62 });
      const mBenchLeg = this._mat('canteenBenchSteel', { color: 0x454a50, roughness: 0.45, metalness: 0.5 });
      // 明档上方连续红金檐眉 + 暖黄下照灯槽
      pushBox(mWarmFascia, 0, 3.45, 29.4, 22.0, 0.68, 0.42);
      pushBox(mWarmLight, 0, 3.06, 29.2, 21.6, 0.08, 0.26);
      // 吊顶暖色格栅灯带
      for (const cxL of [-7.5, -2.5, 2.5, 7.5]) {
        for (const czL of [14.0, 19.5, 25.0]) {
          pushBox(mWarmLight, cxL, 4.18, czL, 1.8, 0.08, 0.22);
        }
      }
      // 补齐入口视域前景 2 排原木长餐桌与长凳（对照 P0233 暖黄长餐桌大厅，避开主通道）
      for (const tx of [-7.2, -2.4, 2.6, 7.4]) {
        for (const tz of [17.2, 20.4]) {
          pushBox(mWarmOak, tx, 0.74, tz, 2.8, 0.06, 0.86);
          pushBox(mWarmOak, tx, 0.44, tz - 0.62, 2.7, 0.05, 0.32);
          pushBox(mWarmOak, tx, 0.44, tz + 0.62, 2.7, 0.05, 0.32);
          for (const dxL of [-1.1, 1.1]) {
            pushBox(mBenchLeg, tx + dxL, 0.36, tz, 0.06, 0.72, 1.45);
          }
        }
      }
    }

    // ===== 宿舍柜门细节、桌下空间书架与枕被暖色层次（对照 P0238 / P0062，示意布局） =====
    if (interiorId === 'int_dorm') {
      const mWardrobeDoor = this._mat('dormWardrobeDoor', { color: 0xe6dcc8, roughness: 0.72 });
      const mPillow = this._mat('dormPillow', { color: 0xf4efe6, roughness: 0.88 });
      const mQuilt = this._mat('dormQuilt', { color: 0x6b94b8, roughness: 0.86 });
      const mCurtain = this._mat('dormCurtain', { color: 0xd9cdb8, roughness: 0.88 });
      for (const sideX of [-1.58, 1.58]) {
        for (const bz of [1.8, 4.1]) {
          pushBox(mWardrobeDoor, sideX * 0.92, 0.92, bz - 0.95, 0.56, 1.65, 0.06);
          pushBox(steelMat, sideX * 0.78, 0.95, bz - 0.91, 0.03, 0.22, 0.04);
          pushBox(mPillow, sideX, 1.72, bz - 0.52, 0.42, 0.14, 0.32);
          pushBox(mQuilt, sideX, 1.69, bz + 0.22, 0.74, 0.12, 1.05);
        }
      }
      // 阳台窗两侧米色窗帘
      pushBox(mCurtain, -1.55, 1.85, 5.85, 0.45, 2.6, 0.08);
      pushBox(mCurtain, 1.55, 1.85, 5.85, 0.45, 2.6, 0.08);
    }

    // 图书馆门厅挑高封板（沿用 v1 几何，材质走本地缓存）
    if (interiorId === 'int_library') {
      const caps = [
        { p: [0, 6.7, 9.0], s: [20.2, 4.9, 0.32] },
        { p: [-10.0, 6.7, 4.5], s: [0.3, 4.9, 9.0] },
        { p: [10.0, 6.7, 4.5], s: [0.3, 4.9, 9.0] },
        { p: [0, 6.7, 0.02], s: [20.2, 4.9, 0.32] },
      ];
      for (const cdef of caps) pushBox(ceilMat, cdef.p[0], cdef.p[1], cdef.p[2], cdef.s[0], cdef.s[1], cdef.s[2]);
    }

    // 实证照片框：照片纹理进入 ownedTextures，退出统一 dispose
    const photoBase = window.__PHOTO_BASE || (this.bundle.meta ? '' : '');
    const pb = window.__PHOTO_BASE || new URL('./assets/photos/', location.href).href;
    const frameMat = matForColor('#6e4f35');
    for (const pf of photoFrames) {
      if (!pf || !pf.p || !pf.s) continue;
      pushBox(frameMat, pf.p[0], pf.p[1], pf.p[2], pf.s[0] + 0.12, pf.s[1] + 0.12, pf.s[2] || 0.06, pf.rotY || 0);
      const indexedPhoto = this.photoIndex ? this.photoIndex.getById(pf.photoId) : null;
      const press = !indexedPhoto && (this.galleryEvidence || []).find(p=>p.id===pf.photoId);
      const fn = indexedPhoto ? indexedPhoto.fn : (press ? press.fn : this.getPhotoFn(pf.photoId));
      const texUrl = indexedPhoto ? indexedPhoto.fullUrl : (fn ? ((press ? window.__GOLDMINE_PHOTO_BASE : pb) + encodeURIComponent(fn)) : null);
      if (texUrl) {
        const tex = this._loadTex(texUrl, root, 1, 1);
        tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
        const pm = this._mat('photo_' + (fn || pf.photoId), { map: tex }, true);
        // 照片框法线朝房间内：rotY 为正时 (sin, cos)，但若照片在 +Z 前墙 rotY=0 需面朝 -Z，做中心点朝向判断
        const dxC = (this._obCenterX(space) - pf.p[0]), dzC = (4.0 - pf.p[2]);
        let nX = Math.sin(pf.rotY || 0), nZ = Math.cos(pf.rotY || 0);
        if (dxC * nX + dzC * nZ < 0 && Math.abs(nX) + Math.abs(nZ) > 0.01) {
          // 薄框：若主要尺寸沿 X 则法线取 -nZ 朝向房间中心
          if (Math.abs(dzC) > 0.5 && pf.s[2] < 0.2) { nX = 0; nZ = pf.p[2] > 4.0 ? -1 : 1; }
        }
        const off = (pf.s[2] || 0.06) * 0.5 + 0.014;
        pushPlane(pm, Math.max(0.2, pf.s[0] - 0.06), Math.max(0.2, pf.s[1] - 0.06), pf.p[0] + nX * off, pf.p[1], pf.p[2] + nZ * off, Math.atan2(nX, nZ));
      }
    }

    // 所有实例化桶落地（每材质 1 个 InstancedMesh）
    for (const b of buckets.values()) {
      if (!b.matrices.length) continue;
      const im = new THREE.InstancedMesh(b.geo, b.mat, b.matrices.length);
      b.matrices.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      root.add(im);
    }
    for (const b of planeBuckets.values()) {
      if (!b.matrices.length) continue;
      const im = new THREE.InstancedMesh(this.unitPlane, b.mat, b.matrices.length);
      b.matrices.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      root.add(im);
    }

    // 室内灯光组是独立子节点，随 root 一并从 baseRoot.parent 移除（确保不影响室外光照）
    this.baseRoot.parent.add(root);

    const PRESETS = {
      int_classroom: { pos: [0.0, 1.66, 0.72], target: [0.0, 1.48, 8.85], fov: 40 },
      int_museum_hl1: { pos: [0, 1.85, 4.0], target: [0, 3.0, 20.0], fov: 66 },
      int_library: { pos: [1.6, 1.80, 33.0], target: [-4.1, 1.15, 25.2], fov: 56 },
      int_canteen: { pos: [-4.6, 1.72, 23.6], target: [-4.6, 2.05, 30.2], fov: 54 },
      int_dorm: { pos: [0.0, 1.66, 0.6], target: [0.0, 1.35, 5.0], fov: 66 },
      int_auditorium: { pos: [0, 2.2, 9.0], target: [0, 3.2, 39.0], fov: 64 },
    };
    const preset = PRESETS[interiorId];
    this._obCache = this._ob();
    this.presetFov = (preset && preset.fov) ? preset.fov : 66;
    if (preset && preset.target) {
      this.walkPos.set(preset.pos[0], preset.pos[1], preset.pos[2]);
      const dx = preset.target[0] - preset.pos[0];
      const dy = preset.target[1] - preset.pos[1];
      const dz = preset.target[2] - preset.pos[2];
      this.yaw = Math.atan2(-dx, -dz);
      this.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    } else {
      const ob = this._obCache;
      this.walkPos.set(0, 1.62, ob.minZ + 2.0);
      this.yaw = Math.PI; this.pitch = 0.05;
    }
    this.autoTour = false;
    this.tourT = 0;
    this._applyCam();
    // 保底 3.5s 超时放行（即使个别资源极慢也不卡死自检），正常本地贴图 ~150ms 内全部完成
    setTimeout(() => {
      if (this.root === root && this._texReadyResolve) {
        const r = this._texReadyResolve; this._texReadyResolve = null;
        this.texturesReadyFlag = true; r(true);
      }
    }, 3500);
    return true;
  }

  _obCenterX(space) {
    const ob = this._ob();
    return (ob.minX + ob.maxX) * 0.5;
  }

  exit() {
    this.dispose();
  }

  dispose() {
    if (this._texReadyResolve) {
      const r = this._texReadyResolve;
      this._texReadyResolve = null;
      r(false);
    }
    if (this.root) {
      this.root.traverse(obj => {
        if (obj.isInstancedMesh && typeof obj.dispose === 'function') obj.dispose();
      });
      if (this.root.parent) this.root.parent.remove(this.root);
    }
    for (const m of this.ownedMaterials) {
      if (m) m.dispose();
    }
    for (const t of this.ownedTextures) {
      if (t) t.dispose();
    }
    this.ownedMaterials = [];
    this.ownedTextures = [];
    this._roomMats = new Map();
    this.root = null;
    this.current = null;
    this.stepTops = [];
    this.wallColliders = [];
    this.baseRoot.visible = true;
  }

  _applyCam() {
    window.__activeCamera.position.copy(this.walkPos);
    window.__activeCamera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  update(dt, joy=null) {
    if (!this.current) return;
    dt = Math.min(dt, 0.08);
    if (this.autoTour) {
      this.tourT += dt * 0.12;
      const ob = this._ob();
      const cx = (ob.minX + ob.maxX) * 0.5, cz = (ob.minZ + ob.maxZ) * 0.5;
      const rx = Math.max(1.2, (ob.maxX - ob.minX) * 0.22);
      const rz = Math.max(1.2, (ob.maxZ - ob.minZ) * 0.2);
      const nx = cx + Math.cos(this.tourT * Math.PI * 2) * rx;
      const nz = cz + Math.sin(this.tourT * Math.PI * 2) * rz;
      if (!this._hitsWall(nx, nz)) { this.walkPos.x = nx; this.walkPos.z = nz; }
      const targetYaw = Math.atan2(-(cx - this.walkPos.x), -(cz - this.walkPos.z));
      this.yaw += (targetYaw - this.yaw) * Math.min(1, dt * 3);
      this.pitch += (0.06 - this.pitch) * Math.min(1, dt * 3);
      this.walkPos.y = 1.62;
      this._applyCam();
      return;
    }

    let fwd = -(joy?.y||0), st = joy?.x||0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) st += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) st -= 1;
    if (fwd || st) {
      const sp = (joy ? (this.keys.has('ShiftLeft')?7:4.55) : 3.2) * dt;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      let mx = fx * fwd + rx * st, mz = fz * fwd + rz * st;
      const ml = Math.hypot(mx, mz) || 1;
      mx = mx / ml * sp; mz = mz / ml * sp;
      if (!this._hitsWall(this.walkPos.x + mx, this.walkPos.z)) this.walkPos.x += mx;
      if (!this._hitsWall(this.walkPos.x, this.walkPos.z + mz)) this.walkPos.z += mz;
    }
    let surf = 0;
    for (const stp of this.stepTops) {
      if (Math.abs(this.walkPos.x - stp.cx) <= stp.sx * 0.5 + 0.15 && Math.abs(this.walkPos.z - stp.cz) <= stp.sz * 0.5 + 0.15) {
        if (stp.topY > surf && stp.topY < this.walkPos.y - 0.6) surf = stp.topY;
      }
    }
    const targetY = surf + 1.62;
    this.walkPos.y += (targetY - this.walkPos.y) * Math.min(1, dt * 10);
    this._applyCam();
  }

  _hitsWall(x, z) {
    const ob = this._ob();
    const padX = 0.32;
    if(this.slideExit && (z<.46 || z>38.53 || Math.abs(x)>(z<9?5.53:9.53)))return true;
    if (x < (ob.minX ?? -10) - 2.5 || x > (ob.maxX ?? 10) + 2.5 || z < (ob.minZ ?? -10) - 3.5 || z > (ob.maxZ ?? 10) + 2.5) return true;
    for (const w of this.wallColliders) {
      const dx = x - w.cx, dz = z - w.cz;
      const c = Math.cos(w.rotY), s = Math.sin(w.rotY);
      const u = dx * c - dz * s, v = dx * s + dz * c;
      if (Math.abs(u) < w.sx * 0.5 + padX && Math.abs(v) < w.sz * 0.5 + padX) return true;
    }
    return false;
  }
}
