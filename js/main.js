import { installReturnBook } from './return.js?v=50';
import {libraryWalk} from './library-walk.js?v=50';
import {installBuildingLOD} from './building-lod.js?v=50';
// 成理工程 · 时光影集 v43 主入口（统一照片索引 + 无 WebGL 影集优先降级 + 地标与室内精修 + 双向联动与性能优化）
import { finishLandscape, lakeReflection } from './landscape.js?v=50';
import * as THREE from 'three';
import { GradedTerrain, EXEMPT_CATS } from './terrain.js?v=50';
import { CampusBuilder } from './campus.js?v=50';
import { CameraController, isPortraitMobile } from './controls.js?v=50';
import { InteriorManager } from './interiors.js?v=50';
import { CampusLife } from './life.js?v=50';
import { PanoViewer } from './pano.js?v=50';
import { LandmarkManager } from './landmarks.js?v=50';
import { UISystem, escapeHtml } from './ui.js?v=50';
import { PhotoIndex } from './photo-index.js?v=50';
import { cleanText, cleanIntKey, countForbiddenTerms, FORBIDDEN_TERMS } from './text_utils.js?v=50';
import { CampusAtmosphere } from './atmosphere.js?v=50';
import { GuideNPCSystem, EXTRA_GUIDE_SPOTS, MASTER_SEAL_ID, MASTER_SEAL_TITLE } from './guides.js?v=50';
import { WalkAvatar, WALK_ROLES } from './avatar.js?v=50';
import { CampusParkourSystem } from './parkour.js?v=50';
import { createContributeModal, openContributeModal, MODEL_CONTRIBUTE_FORM_URL } from './contribute.js?v=50';
import { CampusMultiplayerSystem, MULTIPLAYER_CONFIG } from './multiplayer.js?v=50';
import { MultiplayerUI } from './multiplayer-ui.js?v=50';
import { buildCampusRealismDetails } from './realism-details.js?v=50';
import { createTimeCycleController } from './time-cycle.js?v=50';
import { createImmersiveRouteGuide } from './route-guide-v2.js?v=50';
import { createArchiveAndNanpoModule } from './archive-nanpo.js?v=50';
import { createAlumniFeaturesModule } from './alumni-features.js?v=50';
import { createCampusSoundscape } from './soundscape.js?v=50';
import { createSnackShopSystem } from './snack-shop.js?v=50';
import { safeGet, safeSet, isStorageAvailable } from './safe-storage.js?v=50';
import { installCdutetcWelcomeCard } from './welcome-card.js?v=50';
import { buildDormLaundryV50 } from './campus-smoke-v50.js?v=50';

const SITE_BASE = new URL('./', location.href).href;
window.__ASSET_BASE = SITE_BASE + 'assets/web_ready_assets/';
window.__PHOTO_BASE = SITE_BASE + 'assets/photos/';
window.__V2_DATA_BASE = window.__ASSET_BASE + 'v2_polish/';
window.__V2A_BASE = window.__V2_DATA_BASE;
window.__GOLDMINE_BASE = SITE_BASE + 'assets/goldmine/';
window.__GOLDMINE_PHOTO_BASE = SITE_BASE + 'assets/photos_goldmine/';
window.__GOLDMINE_THUMB_BASE = SITE_BASE + 'assets/thumbs_goldmine/';
window.__AUDIO_BASE = SITE_BASE + 'audio/';
window.__activeCamera = null;
window.__SCENE_READY = false;
window.__runtimeErrors = window.__runtimeErrors || [];
window.__APP_STATE = window.__APP_STATE || {};

window.addEventListener('error', (e) => {
  if (e && e.target && (e.target.tagName === 'SCRIPT' || e.target.tagName === 'LINK')) {
    window.__runtimeErrors.push({ type: 'resource_load', url: e.target.src || e.target.href });
  } else {
    window.__runtimeErrors.push({ type: 'error', message: String((e && e.message) || e) });
  }
}, true);
window.addEventListener('unhandledrejection', (e) => {
  window.__runtimeErrors.push({ type: 'unhandledrejection', message: String((e && e.reason && (e.reason.stack || e.reason.message)) || (e && e.reason)) });
});

function v2Url(u) {
  const s = String(u);
  return s + (s.includes('?') ? '&' : '?') + 'v=43';
}

async function fetchJSON(u) {
  const res = await fetch(v2Url(u), { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + u);
  return res.json();
}

async function fetchJSONSafe(u, fallback = null) {
  try {
    return await fetchJSON(u);
  } catch (err) {
    window.__runtimeErrors.push({ type: 'optional_data_load', url: String(u), message: String((err && err.message) || err) });
    return fallback;
  }
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function rectsOverlap(a, b, pad = 0) {
  return !(a.r + pad <= b.l || a.l - pad >= b.r || a.b + pad <= b.t || a.t - pad >= b.b);
}

// Canvas 文字逐字测宽折行（中文按字断行，严格限制最大行数）
function wrapCanvasText(ctx, text, maxWidth, maxLines) {
  const s = String(text || '').trim();
  const lines = [];
  let cur = '';
  for (const ch of s) {
    const test = cur + ch;
    if (cur && ctx.measureText(test).width > maxWidth) {
      lines.push(cur);
      cur = ch;
      if (lines.length === maxLines) break;
    } else {
      cur = test;
    }
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  else if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    if (s.length > lines.join('').length) {
      while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '…';
    }
  }
  return lines.length ? lines : [''];
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawImageCover(ctx, img, dx, dy, dw, dh) {
  const iw = img.width || img.naturalWidth || 1, ih = img.height || img.naturalHeight || 1;
  const scale = Math.max(dw / iw, dh / ih);
  const sw = dw / scale, sh = dh / scale;
  const sx = (iw - sw) * 0.5, sy = (ih - sh) * 0.5;
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

async function boot() {
  // ---------------- 阶段 A：优先加载影集、校史、对照与统一索引（零 WebGL 依赖，弱设备立即可看图） ----------------
  const [bundle, cleanCopy, photoErrata, goldmineData, auditOverrides] = await Promise.all([
    fetchJSONSafe(window.__ASSET_BASE + 'campus_web_bundle.json', { photos: [], buildings: [], content: {}, interiors3D: [] }),
    fetchJSONSafe(window.__V2_DATA_BASE + 'alumni_copy_clean.json', {}),
    fetchJSONSafe(window.__V2_DATA_BASE + 'photo_errata.json', {}),
    fetchJSONSafe(window.__GOLDMINE_BASE + 'goldmine_merged.json', { photos: [], verifiedEvents: [] }),
    fetchJSONSafe('./data/photo_audit_overrides.json', {}),
  ]);

  const photoIndex = new PhotoIndex({
    bundle,
    goldmineData,
    photoErrata,
    auditOverrides,
    photoBase: window.__PHOTO_BASE,
    thumbBase: window.__ASSET_BASE + 'thumbs_webp/',
    goldminePhotoBase: window.__GOLDMINE_PHOTO_BASE,
    goldmineThumbBase: window.__GOLDMINE_THUMB_BASE,
    assetVersion: 'v=43',
  });
  photoIndex.syncRuntimeBuildingPhotoIds(bundle);

  const ui = new UISystem({
    bundle,
    photoIndex,
    assetBase: window.__ASSET_BASE,
    cleanCopy,
    photoErrata,
    goldmineData,
    auditOverrides,
  });
  window.__ui = ui;
  window.__PHOTO_INDEX = photoIndex;
  window.__APP_STATE.ui = ui;
  window.__2D_READY = true;

  const galCntElInit = document.querySelector('.main-tab[data-view="gallery"] .tab-cnt');
  if (galCntElInit) galCntElInit.textContent = String(ui.visiblePhotos.length);
  const cmpCntElInit = document.querySelector('.main-tab[data-view="compare"] .tab-cnt');
  if (cmpCntElInit) cmpCntElInit.textContent = String(ui.compareItems.length);

  createContributeModal();
  const bindEarlyContribute = (id) => {
    const el = document.getElementById(id);
    if (el && !el.dataset.earlyBound) {
      el.dataset.earlyBound = '1';
      el.addEventListener('click', () => openContributeModal());
    }
  };
  bindEarlyContribute('btnModelContribute');
  bindEarlyContribute('footerModelContribute');

  // 立即处理 2D 视图与照片深链接（#photo=P0246 / #view=gallery|compare|timeline）
  const apply2DDeepLink = () => {
    const h = String(location.hash || '');
    if (h.startsWith('#photo=')) {
      const pid = decodeURIComponent(h.slice(7).split('&')[0]);
      const p = photoIndex.getById(pid);
      if (p) {
        ui.switchView('gallery');
        ui.openLightbox(p);
      }
    } else if (h === '#view=gallery' || h === '#view=compare' || h === '#view=timeline') {
      ui.switchView(h.slice(6));
    }
  };
  apply2DDeepLink();
  window.addEventListener('hashchange', apply2DDeepLink);
  // 若带 2D/照片/同届深链接，先让出 1 帧渲染 2D 灯箱再初始化重型 3D，确保首帧秒开不阻塞
  if (location.hash.startsWith('#photo=') || location.hash.startsWith('#view=')) {
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  }

  const show3DFallback = (reasonMsg) => {
    window.__3D_UNAVAILABLE = true;
    ui._syncPhotoActions?.();
    window.__3D_ERROR = String(reasonMsg || 'WebGL 不可用');
    const mask = document.getElementById('loadingMask');
    if (mask) {
      mask.classList.remove('hidden');
      mask.style.display = 'flex';
      mask.innerHTML = `<div class="load-card webgl-fallback-card">
        <div class="load-seal">成理</div>
        <div class="load-title">3D 校园暂不可用，影集与校史可正常浏览</div>
        <div class="load-sub">${escapeHtml(cleanText(reasonMsg || '当前设备或浏览器暂未开启 WebGL 图形加速。'))}</div>
        <div class="fallback-actions">
          <button id="btnFallbackGallery" type="button" class="card-btn primary">仅看影集（${ui.visiblePhotos.length} 张）</button>
          <button id="btnFallbackRetry3D" type="button" class="card-btn">重试 3D</button>
        </div>
      </div>`;
      const bGal = document.getElementById('btnFallbackGallery');
      if (bGal) bGal.onclick = () => ui.switchView('gallery');
      const bRetry = document.getElementById('btnFallbackRetry3D');
      if (bRetry) bRetry.onclick = () => location.reload();
    }
  };

  // ---------------- 阶段 B：异步启动 3D 校园引擎（WebGL 或单资源失败不阻塞影集） ----------------
  const stageEl = document.getElementById('stage');
  const getStageSize = () => ({
    w: stageEl.clientWidth || window.innerWidth,
    h: stageEl.clientHeight || window.innerHeight,
  });
  const initSz = getStageSize();
  const canvas = document.getElementById('webgl');
  const mobile = isPortraitMobile();
  const quality = mobile ? 'low' : 'high';
  let renderer;
  let rendererCreateCount = 0;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance',
    });
    rendererCreateCount += 1;
  } catch (err) {
    show3DFallback('当前浏览器未开启 WebGL 或显卡受限（' + String((err && err.message) || err) + '）。您仍可完整浏览时光影集、搜索照片、收藏与查看今昔对照。');
    return;
  }

  // v50 四档动态画质自适应控制器（auto / low / medium / high，严格守住 <=1.5 手机显存红线，低帧降档/高帧回升/手动锁定）
  const QUALITY_KEY = 'cdutetc_quality_mode_v50';
  const qualityCtrl = {
    mode: ['auto', 'low', 'medium', 'high'].includes(safeGet(QUALITY_KEY, 'auto')) ? safeGet(QUALITY_KEY, 'auto') : 'auto',
    tier: 0,
    emaFps: 55,
    lowStreak: 0,
    highStreak: 0,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
    allowLakeRefl: true,
    lakeSkip: 1,
    applyTier(t) {
      this.tier = Math.max(0, Math.min(2, Number(t) || 0));
      const maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (this.tier === 0) {
        this.pixelRatio = maxDpr;
        this.allowLakeRefl = true;
        this.lakeSkip = 1;
      } else if (this.tier === 1) {
        this.pixelRatio = Math.min(maxDpr, 1.25);
        this.allowLakeRefl = true;
        this.lakeSkip = 2;
      } else {
        this.pixelRatio = 1.0;
        this.allowLakeRefl = false;
        this.lakeSkip = 4;
      }
      renderer.setPixelRatio(this.pixelRatio);
    },
    setMode(m) {
      const valid = ['auto', 'low', 'medium', 'high'].includes(m) ? m : 'auto';
      this.mode = valid;
      safeSet(QUALITY_KEY, valid);
      this.lowStreak = 0;
      this.highStreak = 0;
      if (valid === 'high') this.applyTier(0);
      else if (valid === 'medium') this.applyTier(1);
      else if (valid === 'low') this.applyTier(2);
      else this.applyTier(this.tier);
      document.querySelectorAll('#cdutQualityGrid button[data-quality]').forEach((b) => {
        b.classList.toggle('active', b.dataset.quality === valid);
      });
      return this.getState();
    },
    sampleFps(fps) {
      const f = Math.max(1, Math.min(120, Number(fps) || 60));
      this.emaFps = this.emaFps * 0.85 + f * 0.15;
      if (this.mode !== 'auto') return this.getState();
      if (f < 24) {
        this.lowStreak += 1;
        this.highStreak = 0;
        if (this.lowStreak >= 6 && this.tier < 2) {
          this.applyTier(this.tier + 1);
          this.lowStreak = 0;
        }
      } else if (f >= 48) {
        this.highStreak += 1;
        this.lowStreak = 0;
        if (this.highStreak >= 12 && this.tier > 0) {
          this.applyTier(this.tier - 1);
          this.highStreak = 0;
        }
      } else {
        this.lowStreak = Math.max(0, this.lowStreak - 1);
        this.highStreak = Math.max(0, this.highStreak - 1);
      }
      return this.getState();
    },
    getState() {
      return {
        mode: this.mode,
        tier: this.tier,
        pr: Number(this.pixelRatio.toFixed(2)),
        refl: this.allowLakeRefl ? 1 : 0,
        skip: this.lakeSkip,
        emaFps: Math.round(this.emaFps),
      };
    },
  };
  qualityCtrl.setMode(qualityCtrl.mode);
  renderer.setSize(initSz.w, initSz.h, false);
  // 仅静态建筑与树冠投影。初次加载、季节、年代和可见性切换后重绘。
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#67b5ec');
  scene.fog = new THREE.Fog('#c6e3f7', 1080, 2290);

  // 桌面端接入轻量化程序化 PMREM 环境反射（IBL），赋予玻璃幕墙、金属栏杆与 53 栋精模真实通透天光反射；手机端自动跳过保显存
  let iblRenderTarget = null;
  if (!mobile) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(20, 16, 10),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          vertexShader: 'varying vec3 vPos; void main(){ vPos=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
          fragmentShader: 'varying vec3 vPos; void main(){ float h=clamp(normalize(vPos).y, -1.0, 1.0); vec3 g=vec3(0.42,0.44,0.36); vec3 hor=vec3(0.84,0.91,0.97); vec3 zen=vec3(0.32,0.58,0.86); vec3 c=h<0.0?mix(hor,g,clamp(-h*2.5,0.0,1.0)):mix(hor,zen,pow(h,0.65)); gl_FragColor=vec4(c,1.0); }'
        })
      );
      const sunOrb = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff6e2 }));
      sunOrb.position.set(-4, 14, 7);
      envScene.add(skyDome, sunOrb);
      iblRenderTarget = pmrem.fromScene(envScene, 0.04);
      scene.environment = iblRenderTarget.texture;
      if ('environmentIntensity' in scene) scene.environmentIntensity = 0.42;
      skyDome.geometry.dispose(); skyDome.material.dispose();
      sunOrb.geometry.dispose(); sunOrb.material.dispose();
      pmrem.dispose();
    } catch (_) {}
  }

  const camera = new THREE.PerspectiveCamera(42, initSz.w / initSz.h, 0.4, 6000);
  window.__activeCamera = camera;

  // 电影级冷暖三点阳光：压实平光环境亮度、拉开明暗立体反差，让树影与建筑投影清晰立体
  const hemi = new THREE.HemisphereLight(0xdcecff, 0x6e7b63, 0.86);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.74);
  sun.position.set(-220, 460, 395);
  sun.target.position.set(440, 12, -20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  sun.shadow.camera.near = 60;
  sun.shadow.camera.far = 1850;
  sun.shadow.camera.left = -640;
  sun.shadow.camera.right = 640;
  sun.shadow.camera.top = 520;
  sun.shadow.camera.bottom = -520;
  // 正交阴影相机的边界已由默认值扩展至校区，需要同步投影矩阵。
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00017;
  sun.shadow.normalBias = 0.08;
  scene.add(sun);
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xb9d6f8, 0.24);
  fill.position.set(-420, 280, -400);
  scene.add(fill);

  // 天空、层云、太阳和远山
  const atmosphere = new CampusAtmosphere(scene);

  const worldRoot = new THREE.Group();
  worldRoot.name = 'campusWorldRoot';
  scene.add(worldRoot);

  // ---------------- 3D 专属数据并行加载（单项失败独立兜底，绝不拦住影集） ----------------
  const [graded, kpV2, mmMeta, styles, bp, eraDiff, sr] = await Promise.all([
    fetchJSONSafe(window.__ASSET_BASE + 'terrain_dem_graded.json', null),
    fetchJSONSafe(window.__V2_DATA_BASE + 'campus_key_points_v2.json', null),
    fetchJSONSafe(window.__ASSET_BASE + 'minimap/minimap_meta.json', null),
    fetchJSONSafe('./data/building_styles.json', {}),
    fetchJSONSafe(window.__V2_DATA_BASE + 'landmark_blueprints.json', {}),
    fetchJSONSafe(window.__V2_DATA_BASE + 'era_visual_diff.json', { floaters: [], eraByBuildingId: {} }),
    fetchJSONSafe(window.__V2_DATA_BASE + 'story_routes_on_road.json', { routes: [] }),
  ]);

  if (!graded || !kpV2) {
    show3DFallback('地形或校园坐标数据加载失败，请检查网络连接后重试 3D，或先点击「仅看影集」浏览校园照片。');
    return;
  }

  // ---------------- 合并干净前台文案（以 kp_v2 坐标为权威） ----------------
  const cleanNpcMap = new Map((cleanCopy.npcs || []).map(n => [n.id, n]));
  const cleanStampMap = new Map((cleanCopy.stamps || []).map(s => [s.id, s]));
  const kp = { ...kpV2 };
  const baseNpcs = (kpV2.npcs || []).map(n => {
    const c = cleanNpcMap.get(n.id) || {};
    const text = cleanText(c.text || n.text || n.story || n.desc || '同窗岁月，好久不见！');
    return { ...n, name: cleanText(c.name || n.name || '校友'), text, desc: text };
  });
  // 合入 3 处新增核心地标向导（西校门 / 一教 / 青年影院），组成完整 10 位校园向导
  const existingNpcIds = new Set(baseNpcs.map(x => x.id));
  for (const ex of EXTRA_GUIDE_SPOTS) {
    if (!existingNpcIds.has(ex.id)) baseNpcs.push({ ...ex, desc: ex.text });
  }
  kp.npcs = baseNpcs;
  kp.stamps = (kpV2.stamps || []).map(s => {
    const c = cleanStampMap.get(s.id) || {};
    const title = cleanText(c.title || s.title || s.name || s.label || '成理记忆');
    const desc = cleanText(c.desc || s.desc || s.text || '这枚印章镌刻着校园时光。');
    return { ...s, title, name: title, label: title, desc, text: desc };
  });
  kp.interiorTriggers = (kpV2.interiorTriggers || []).map(it => {
    const iid = it.interiorId || it.id;
    const ci = (cleanCopy.interiors || {})[cleanIntKey(iid)] || {};
    const nm = cleanText(ci.shortName || it.name || it.label || '室内空间');
    return { ...it, interiorId: iid, name: nm, label: nm };
  });
  kp.teleportSpots = (kpV2.teleportSpots || []).map(sp => ({ ...sp, name: cleanText(sp.name || sp.title || '精选观景点') }));
  kp.tourStops = (kpV2.tourStops || []).map(st => ({ ...st, name: cleanText(st.name || st.title || '校园一站') }));

  // ---------------- 地形与校园建筑 ----------------
  // 两处靠近台地边缘的门外补齐踏步平台，避免改变其他门的既有平场。
  const ledges = kp.doorVestibuleCapsV2.filter(c=>c.bid==='bld_bmy_es'||c.bid==='bld_track_stand');
  const terrain = new GradedTerrain(graded, bundle, ledges, kp.doorVestibuleCapsV2);
  worldRoot.add(terrain.group);

  const campus = new CampusBuilder(bundle, styles, terrain, kp, quality, {
    cleanCopy, blueprints: bp, storyRoutesData: sr,
  });
  worldRoot.add(campus.group);

  // 互动点高度绑定最终渲染地面（就地更新引用，与 UI/生活模块共享）
  for (const list of [kp.npcs, kp.stamps, kp.interiorTriggers, kp.teleportSpots]) {
    for (const p of (list || [])) {
      if (typeof p.x === 'number' && typeof p.z === 'number') p.y = campus.renderGroundY(p.x, p.z);
    }
  }

  const interiors = new InteriorManager(bundle, worldRoot, terrain, renderer, { cleanCopy });
  interiors.galleryEvidence = goldmineData.photos;
  interiors.photoIndex = photoIndex;
  const life = new CampusLife(bundle, terrain, campus, kp, quality);
  campus.routesOnRoad = sr;
  worldRoot.add(life.group);
  const realismDetails = buildCampusRealismDetails({ worldRoot, bundle, terrain, campus, quality });
  window.__REALISM_DETAILS = realismDetails;
  let timeCycle = null;
  let immersiveRouteGuide = null;
  let archiveNanpo = null;
  let alumniFeatures = null;

  // 按年代动态输出导览站名（2014 模式下第 9 站不提前出现新建轮滑场）
  function getEraTourStopName(stop, era) {
    if (!stop) return '';
    if (stop.id === 'tour_09_rink_sports') {
      return era === '2014' ? '东区球场与老林地片区（2014 旧址）' : '轮滑场与东区运动群';
    }
    return cleanText(stop.name || stop.title || '校园一站');
  }

  // ---------------- 相机与操控 ----------------
  let minimapAutoCollapsedFlag = false;
  const camCtrl = new CameraController(camera, canvas, terrain, campus, kp, {
    onAutoCollapseMinimap: () => {
      minimapAutoCollapsedFlag = true;
      const mm = document.getElementById('minimapBox');
      if (mm) mm.classList.add('collapsed');
    },
    onStatusHint: (txt) => { const el = document.getElementById('stMode'); if (el) el.dataset.hint = cleanText(txt); },
    onTourStopChange: (stop, idx) => {
      window.__lastTourStop = { id: stop.id, idx };
      const counterEl = document.getElementById('tourCounter');
      if (counterEl) counterEl.textContent = String(idx + 1).padStart(2, '0') + '/' + kp.tourStops.length;
      const placeEl = document.getElementById('tourPlace');
      if (placeEl) placeEl.textContent = getEraTourStopName(stop, campus.era);
      syncTourSeasonForStop(idx);
    },
    onTourComplete: () => finishTour(),
  });
  camCtrl.controls.enableDamping = false;
  camCtrl.controls.screenSpacePanning = false;

  terrain.pruneWaterWithRoads((px, pz) => campus._roadClearanceAt(px, pz), 50);

  const landmarks = new LandmarkManager({
    bundle, terrain, campus, kp, blueprint: bp, cleanCopy, eraDiff,
    parentGroup: worldRoot, scene, camera, quality,
  });
  const updateLake=lakeReflection(terrain,mobile,canvas);
  finishLandscape(worldRoot,terrain,campus,landmarks);
  campus._buildStoryRouteLines();
  // 模型/地标点选反查关联照片浮卡（严格使用统一最终 photoIndex）
  function showBuildingPhotoPopover(bid, displayName) {
    if (!bid) return;
    const list = photoIndex.getForBuilding(bid);
    let pop = document.getElementById('bldPhotoPop');
    if (!pop) {
      pop = document.createElement('div');
      pop.id = 'bldPhotoPop';
      pop.className = 'bld-photo-pop hidden';
      document.body.appendChild(pop);
    }
    const nameText = cleanText(displayName || photoIndex.getBuildingName(bid) || '校园地标');
    const thumbsHtml = list.slice(0, 4).map(p => `<button type="button" class="bpp-thumb" data-pid="${escapeHtml(p.id)}" title="${escapeHtml(photoIndex.formatTitle(p))}"><img src="${p.thumbUrl}" alt="${escapeHtml(photoIndex.formatTitle(p))}" loading="lazy"><span>${escapeHtml(photoIndex.formatDateLabel(p))}</span></button>`).join('');
    pop.innerHTML = `<div class="bpp-head"><strong>${escapeHtml(nameText)}</strong><button type="button" class="bpp-close" aria-label="关闭">×</button></div>
      <div class="bpp-meta">${list.length ? `已核关联实拍 ${list.length} 张` : '暂无精确单栋实拍，欢迎通过「补图建校」补充'}</div>
      ${thumbsHtml ? `<div class="bpp-thumbs">${thumbsHtml}</div>` : ''}
      <div class="bpp-actions">
        ${list.length ? `<button type="button" class="card-btn primary bpp-all">查看全部实拍 (${list.length})</button>` : `<button type="button" class="card-btn bpp-contrib">📷 补图建校</button>`}
      </div>`;
    pop.querySelector('.bpp-close').onclick = () => pop.classList.add('hidden');
    pop.querySelectorAll('.bpp-thumb').forEach(btn => {
      btn.onclick = () => {
        const p = photoIndex.getById(btn.dataset.pid);
        if (p) ui.openLightbox(p, list);
      };
    });
    const allBtn = pop.querySelector('.bpp-all');
    if (allBtn) {
      allBtn.onclick = () => {
        pop.classList.add('hidden');
        ui.galleryFilter = 'all';
        ui.showFavOnly = false;
        ui.gallerySearch = nameText.replace(/（.*?）/g, '').trim();
        const inp = document.getElementById('searchInput');
        if (inp) inp.value = ui.gallerySearch;
        ui.switchView('gallery');
      };
    }
    const cBtn = pop.querySelector('.bpp-contrib');
    if (cBtn) cBtn.onclick = () => { pop.classList.add('hidden'); openContributeModal(); };
    pop.classList.remove('hidden');
  }

  landmarks.onLabelClick = (l) => {
    if(l?.id==='mohuo_lake'){
      camCtrl.setPresetView([231,19,-116],[207,14.7,-135],camera.aspect<1?68:48);
      const lakePhotos = photoIndex.getForRegion('moruo_lake');
      if (lakePhotos.length) showBuildingPhotoPopover('bld_pavilion_lake', '沫若湖与文心岛');
      return;
    }
    const targetId = l && (l.targetBuildingId || l.buildingId || l.bid || l.anchorId);
    const b = targetId ? (terrain.allObbs.find(x => x.id === targetId) || (bundle.landmarkFootprints || []).find(x => x.id === targetId)) : null;
    if (!b && l && Number.isFinite(l.x)) {
      const y=campus.renderGroundY(l.x,l.z);
      camCtrl.setPresetView([l.x,y+68,l.z+93],[l.x,y+5,l.z],48);
    }
    if (b) {
      const gy = campus.renderGroundY(b.x, b.z);
      camCtrl.setPresetView([b.x + 62, gy + 54, b.z + 92], [b.x, gy + 12, b.z], 46);
      showBuildingPhotoPopover(b.id, (l && l.text) || b.name);
    }
  };

  camCtrl._buildStairIndex();

  // ---------------- 轻量 3D 互动点位标记（共享几何体 + InstancedMesh 省 draw calls） ----------------
  const markerRoot = new THREE.Group();
  markerRoot.name = 'interactiveMarkers';
  worldRoot.add(markerRoot);
  const sharedGeo = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
    sphere: new THREE.SphereGeometry(0.5, 10, 8),
    ring: new THREE.RingGeometry(0.76, 1.0, 36).rotateX(-Math.PI / 2),
  };
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  function makeInst(geo, mat, count, name) {
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    im.name = name;
    im.count = count;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    markerRoot.add(im);
    return im;
  }
  function setInst(im, i, x, y, z, sx, sy, sz, ry = 0, rx = 0) {
    _e.set(rx, ry, 0);
    _q.setFromEuler(_e);
    _p.set(x, y, z);
    _s.set(sx, sy, sz);
    _m4.compose(_p, _q, _s);
    im.setMatrixAt(i, _m4);
  }
  function groundAt(x, z) {
    const g0 = campus.renderGroundY(x, z);
    const g1 = terrain.sampleTerrainMeshY ? terrain.sampleTerrainMeshY(x, z) : g0;
    return Math.max(g0, g1);
  }

  const stampMat = new THREE.MeshStandardMaterial({ color: 0xbe2b20, roughness: 0.5, metalness: 0.06 });
  const stampKnobMat = new THREE.MeshStandardMaterial({ color: 0xe5b85c, roughness: 0.45, metalness: 0.25 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xe8e0cf, roughness: 0.9 });
  const redRingMat = new THREE.MeshBasicMaterial({ color: 0xd63a2a, side: THREE.DoubleSide, transparent: true, opacity: 0.88 });
  const nStamp = kp.stamps.length;
  const stampBodyIM = makeInst(sharedGeo.box, stampMat, nStamp, 'stampSealBodyIM');
  const stampKnobIM = makeInst(sharedGeo.sphere, stampKnobMat, nStamp, 'stampSealKnobIM');
  const stampBaseIM = makeInst(sharedGeo.cyl, baseMat, nStamp, 'stampBaseIM');
  const stampRingIM = makeInst(sharedGeo.ring, redRingMat, nStamp, 'stampGroundRingIM');

  const trigRingMat = new THREE.MeshBasicMaterial({ color: 0x22b8cf, side: THREE.DoubleSide, transparent: true, opacity: 0.82 });
  const nTrig = kp.interiorTriggers.length;
  const trigRingIM = makeInst(new THREE.RingGeometry(2.35, 2.68, 40).rotateX(-Math.PI / 2), trigRingMat, nTrig, 'interiorTriggerRingIM');
  const trigDotIM = makeInst(sharedGeo.sphere, trigRingMat, nTrig, 'interiorTriggerDotIM');

  // 漫步模式 6 位师生角色替身
  const walkAvatar = new WalkAvatar();
  worldRoot.add(walkAvatar.group);
  camCtrl.setWalkAvatar(walkAvatar);

  // 点位合法化自检与微调（仅修改浏览器运行时对象，V2A 与封库 JSON 均只读不动）
  const sanitizeInteractivePoints = (() => {
    const isBadSpot = (x, z) => {
      if (terrain.pointInBuildingOBB(x, z, false)) return true;
      if (terrain.isWater(x, z)) return true;
      if (campus._roadClearanceAt && campus._roadClearanceAt(x, z) < 0.85) return true; // 不占用车行道，离路缘 ≥0.85m
      // 门斗 2D 包围盒避让
      for (const vo of (campus.vestibuleBoxes2D || [])) {
        if (vo && vo.cx !== undefined) {
          const co = Math.cos(vo.rot || 0), si = Math.sin(vo.rot || 0);
          const dx = x - vo.cx, dz = z - vo.cz;
          const u = dx * co - dz * si, v = dx * si + dz * co;
          if (Math.abs(u) < (vo.w || 4) * 0.5 + 0.55 && Math.abs(v) < (vo.d || 3) * 0.5 + 0.55) return true;
        }
      }
      if (life.isOnHardenedSurface && !life.isOnHardenedSurface(x, z)) return true;
      return false;
    };
    const fixes = [];
    for (const [grp, arr] of [['npcs', kp.npcs], ['stamps', kp.stamps], ['interiorTriggers', kp.interiorTriggers]]) {
      for (const p of arr) {
        if (p.pinnedClean && !terrain.pointInBuildingOBB(p.x, p.z, false) && !terrain.isWater(p.x, p.z)) {
          p.y = groundAt(p.x, p.z);
          continue;
        }
        if (!isBadSpot(p.x, p.z)) { p.y = groundAt(p.x, p.z); continue; }
        const ox = p.x, oz = p.z;
        let found = null;
        for (let r = 2; r <= 40 && !found; r += 1.5) {
          for (let a = 0; a < 24; a++) {
            const ang = (a / 24) * Math.PI * 2;
            const tx = ox + Math.cos(ang) * r, tz = oz + Math.sin(ang) * r;
            if (!isBadSpot(tx, tz)) { found = [tx, tz]; break; }
          }
        }
        if (found) {
          p.x = Number(found[0].toFixed(2)); p.z = Number(found[1].toFixed(2));
          p.sanitizedFrom = { x: Number(ox.toFixed(2)), z: Number(oz.toFixed(2)) };
          fixes.push({ id: p.id, group: grp, from: p.sanitizedFrom, to: { x: p.x, z: p.z } });
        }
        p.y = groundAt(p.x, p.z);
      }
    }
    return fixes;
  })();

  // 10 位校园楼前向导 + RPG 寻访彩蛋任务系统（替代旧静态积木人，走近转身挥手、3D 金线指引与全校通限定印章）
  let guideSystem = null, returnBook = null;
  function refreshInteractiveMarkers() {
    kp.stamps.forEach((s, i) => {
      const g = groundAt(s.x, s.z);
      s.y = g;
      setInst(stampBaseIM, i, s.x, g - 0.08, s.z, 1.5, 0.44, 1.5, s.facingRad || 0); // 底座下扎地面 0.30m
      setInst(stampBodyIM, i, s.x, g + 0.55, s.z, 0.86, 0.96, 0.86, s.facingRad || 0);
      setInst(stampKnobIM, i, s.x, g + 1.18, s.z, 0.52, 0.52, 0.52);
      setInst(stampRingIM, i, s.x, g + 0.022, s.z, 2.5, 1, 2.5);
    });
    if (guideSystem) guideSystem.refreshPositions();
    kp.interiorTriggers.forEach((it, i) => {
      const g = groundAt(it.x, it.z);
      it.y = g;
      setInst(trigRingIM, i, it.x, g + 0.022, it.z, 1, 1, 1);
      setInst(trigDotIM, i, it.x, g + 0.11, it.z, 0.34, 0.34, 0.34);
    });
    for (const im of markerRoot.children) im.instanceMatrix.needsUpdate = true;
  }
  refreshInteractiveMarkers();

  // ---------------- 弹幕/状态同步辅助 ----------------
  function hideDanmuComposer() { /* v5 弹幕已优雅嵌于画布下方外置底栏，无需隐藏 */ }

  // ---------------- 天气与年代联动（电影级冷暖三点光照 + 通透空气雾，消除泛白洗平感） ----------------
  let currentWeather = 'summer';
  let tourManualWeatherOverride = false;
  const WEATHER_LABELS = {
    spring: '🌸 春樱',
    summer: '☀ 盛夏',
    autumn: '🍂 秋叶',
    winter: '❄ 冬雪',
    storm:  '⛈ 雷雨',
  };
  // 10 站自动导览同步轮播两遍完整四季（春樱→盛夏→秋叶→冬雪 × 2），首尾呼应且沫若湖落盛夏荷花镜面、图书馆落金秋银杏
  const TOUR_SEASON_SCHEDULE = [
    'summer', // 01 西校门（默认盛夏浓荫开场）
    'spring', // 02 南坡（第1遍·春樱）
    'summer', // 03 沫若湖与文心岛（第1遍·盛夏荷花与翡翠镜面）
    'autumn', // 04 图书馆中轴（第1遍·金秋落叶）
    'winter', // 05 核聚变博物馆（第1遍·冬雪）
    'spring', // 06 教学区庭院（第2遍·春樱）
    'summer', // 07 二食堂与半亩园（第2遍·盛夏）
    'autumn', // 08 主运动场（第2遍·金秋）
    'winter', // 09 东区运动群（第2遍·冬雪）
    'summer', // 10 肖坝车站全景回望（回归盛夏，衔接自由漫游）
  ];
  function syncTourSeasonForStop(idx) {
    const targetSeason = TOUR_SEASON_SCHEDULE[idx % TOUR_SEASON_SCHEDULE.length] || 'summer';
    if (!tourManualWeatherOverride && targetSeason !== currentWeather) {
      applyWeather(targetSeason);
    }
    const seasonTag = document.getElementById('tourSeasonTag');
    if (seasonTag) seasonTag.textContent = WEATHER_LABELS[currentWeather] || '☀ 盛夏';
  }
  const WEATHER_STYLE = {
    spring: { bg: '#67b3e8', fog: '#c6dff2', sun: '#fff0d2', sunI: 2.58, hemiI: 0.84, envI: 0.44, exp: 1.05 },
    summer: { bg: '#4e9fe0', fog: '#bfd9ee', sun: '#fff1d4', sunI: 2.78, hemiI: 0.80, envI: 0.44, exp: 1.04 },
    autumn: { bg: '#6598c4', fog: '#ebd0b1', sun: '#ffbe70', sunI: 3.35, hemiI: 0.78, envI: 0.48, exp: 1.03 },
    winter: { bg: '#849eb5', fog: '#d3e0ec', sun: '#eaf3ff', sunI: 1.88, hemiI: 0.96, envI: 0.38, exp: 1.02 },
    storm:  { bg: '#344557', fog: '#7c8fa0', sun: '#b5cce6', sunI: 0.68, hemiI: 0.76, envI: 0.22, exp: 0.94 },
  };

  // 漫步态局部高清跟随阴影：漫步时将阴影相机收缩至主角周边 ±78m（清晰度较全校提升 ~8.5 倍），每移动 >8m 按需重绘零帧率负担；退漫步即刻恢复全校静态阴影
  const shadowFollowState = { local: false, cx: 440, cz: -20 };
  function updateShadowFrustum(force = false) {
    const inWalkShadow = (camCtrl && camCtrl.mode === 'walk' && !interiors.current && !panoViewer.active);
    const sunOff = currentWeather === 'autumn' ? [-760, 226, -480] : [-660, 448, 415];
    if (inWalkShadow) {
      const px = camCtrl.walkPos.x, pz = camCtrl.walkPos.z;
      const moved = Math.hypot(px - shadowFollowState.cx, pz - shadowFollowState.cz);
      if (force || !shadowFollowState.local || moved > 8.5) {
        shadowFollowState.local = true;
        shadowFollowState.cx = px; shadowFollowState.cz = pz;
        const r = mobile ? 56 : 78;
        sun.target.position.set(px, camCtrl.walkPos.y || 12, pz);
        sun.position.set(px + sunOff[0] * 0.42, (camCtrl.walkPos.y || 12) + sunOff[1] * 0.42, pz + sunOff[2] * 0.42);
        sun.shadow.camera.left = -r; sun.shadow.camera.right = r;
        sun.shadow.camera.top = r; sun.shadow.camera.bottom = -r;
        sun.shadow.camera.near = 20; sun.shadow.camera.far = 760;
        sun.shadow.camera.updateProjectionMatrix();
        sun.target.updateMatrixWorld();
        renderer.shadowMap.needsUpdate = true;
      }
    } else if (force || shadowFollowState.local) {
      shadowFollowState.local = false;
      shadowFollowState.cx = 440; shadowFollowState.cz = -20;
      sun.target.position.set(440, 12, -20);
      if (currentWeather === 'autumn') sun.position.set(-320, 238, -500);
      else sun.position.set(-120, 560, 395);
      sun.shadow.camera.left = -640; sun.shadow.camera.right = 640;
      sun.shadow.camera.top = 520; sun.shadow.camera.bottom = -520;
      sun.shadow.camera.near = 60; sun.shadow.camera.far = 1850;
      sun.shadow.camera.updateProjectionMatrix();
      sun.target.updateMatrixWorld();
      renderer.shadowMap.needsUpdate = true;
    }
  }

  function applyWeather(w) {
    if (!WEATHER_STYLE[w]) w = 'summer';
    currentWeather = w;
    returnBook?.resetDusk();
    campus.setWeather(w);
    landmarks.setWeather(w);
    if (life && typeof life.setWeather === 'function') life.setWeather(w);
    document.querySelectorAll('#weatherBar .wx-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.weather === w);
    });
    const wxTrigLbl = document.getElementById('weatherTriggerLabel');
    if (wxTrigLbl) wxTrigLbl.textContent = WEATHER_LABELS[w] || '☀ 盛夏';
    const tourSeasonTag = document.getElementById('tourSeasonTag');
    if (tourSeasonTag) tourSeasonTag.textContent = WEATHER_LABELS[w] || '☀ 盛夏';
    const st = WEATHER_STYLE[w];
    scene.background.set(st.bg);
    scene.fog.color.set(st.fog);
    sun.color.set(st.sun);
    sun.intensity = st.sunI;
    if (w==='autumn') sun.position.set(-320,238,-500);
    else sun.position.set(-220,460,395);
    hemi.intensity = st.hemiI;
    hemi.color.set(w==='storm'?'#a8bcd0':w==='autumn'?'#f2d8bc':w==='winter'?'#dae6f2':'#c4defa');
    hemi.groundColor.set(w==='winter'?'#b8c6d4':w==='storm'?'#5c6b78':'#68785d');
    if ('environmentIntensity' in scene && scene.environment) scene.environmentIntensity = st.envI;
    atmosphere.setWeather(w,sun,scene.fog);
    terrain.climate.uMist.value.copy(scene.fog.color);
    terrain.climate.uSeason.value.set(+(w==='spring'),+(w==='autumn'),+(w==='winter'),+(w==='storm'));
    if (terrain.climate.uNight) terrain.climate.uNight.value = 0;
    if (terrain.climate.uSunDir) terrain.climate.uSunDir.value.subVectors(sun.position, sun.target.position).normalize();
    if (terrain.climate.uSunColor) terrain.climate.uSunColor.value.copy(sun.color);
    renderer.toneMappingExposure = st.exp;
    if (timeCycle) timeCycle.reapplyAfterWeather();
    updateShadowFrustum(true);
    return { weather: w, canopyVisible: Object.entries(campus.canopySets).filter(([, g]) => g.visible).map(([k]) => k) };
  }

  function applyEra(yearStr) {
    const era = String(yearStr) === '2014' ? '2014' : '2026';
    const res = campus.setEraVisual(era);
    landmarks.setEra(era);
    if (realismDetails) realismDetails.setEra(era);
    guideSystem?.setEra(era, npcBubbleEl);
    if (era === '2014' && interiorApproachTarget?.interiorId === 'int_auditorium') {
      interiorApproachTarget = null;
      tipEl.classList.add('hidden');
    }
    const lifeRescue = life.switchEra(era);
    const sel = document.getElementById('eraSelect');
    if (sel && sel.value !== era) sel.value = era;
    document.querySelectorAll('.era-btn').forEach(b => b.classList.toggle('active', b.dataset.era === era));
    // 同步当前导览站名（如第 9 站 2014 旧址 vs 2026 轮滑场）
    if (camCtrl && camCtrl.mode === 'tour' && kp.tourStops && kp.tourStops.length) {
      const curStop = kp.tourStops[camCtrl.tourIndex || 0];
      const placeEl = document.getElementById('tourPlace');
      if (curStop && placeEl) placeEl.textContent = getEraTourStopName(curStop, era);
    }
    window.__lastEraSwitchLog = { era, ...res, rescue: lifeRescue };
    if (interiors.current && interiors.current.id === 'int_dorm') {
      enterInterior('int_dorm', era);
    }
    renderer.shadowMap.needsUpdate = true;
    return window.__lastEraSwitchLog;
  }

  // ---------------- 抽屉触发按钮记忆与弹窗定位 ----------------
  let lastTriggerBtn = null;
  const featureGroup = document.querySelector('.feature-group');
  if (featureGroup) {
    featureGroup.addEventListener('click', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('button') : null;
      if (b) lastTriggerBtn = b;
    }, true);
  }

  function clampFixedToViewport(el, margin = 8) {
    if (!el || el.classList.contains('hidden')) return null;
    el.style.left = '0px'; el.style.top = '0px'; el.style.right = 'auto'; el.style.bottom = 'auto';
    el.style.transform = 'none';
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = el.offsetWidth || el.getBoundingClientRect().width;
    const h = el.offsetHeight || el.getBoundingClientRect().height;
    // 高超出视口时限制最大高度，确保四边完整可见
    if (h > vh - margin * 2) {
      el.style.maxHeight = (vh - margin * 2) + 'px';
    }
    const left = Math.round(Math.max(margin, Math.min(vw - w - margin, vw * 0.5 - w * 0.5)));
    const top = Math.round(Math.max(margin, Math.min(vh - Math.min(h, vh - margin * 2) - margin, margin)));
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, insideViewport: r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5 };
  }

  // ---------------- 室内进出与底栏 ----------------
  const modeGroupEl = document.querySelector('.mode-group');
  const indoorIndicatorEl = document.getElementById('indoorModeIndicator');
  const interiorBarEl = document.getElementById('interiorBar');
  const minimapEl = document.getElementById('minimapBox');
  const danmuLayerEl = document.getElementById('danmuLayer');
  const joyPadEl = document.getElementById('joyPad');
  const featureGroupEl = document.querySelector('.feature-group');
  const topRightControlsEl = document.querySelector('.top-right-controls');
  const weatherBarEl = document.getElementById('weatherBar');
  const weatherPickerEl = document.getElementById('weatherPicker');
  const eraGroupEl = document.getElementById('eraGroup');
  const lightboxEl = document.getElementById('lightbox');
  let readWalk=null;
  let savedOutdoorView = null;
  let interiorApproachTarget = null;

  function updateInteriorBarText() {
    if (!interiors.current) return;
    const id = interiors.current.id;
    const ck = cleanIntKey(id);
    const ci = (cleanCopy.interiors || {})[ck] || {};
    const st = (cleanCopy.interiorStatus || {})[ck] || {};
    let title = cleanText(ci.shortName || interiors.current.name || '室内空间');
    if (id === 'int_dorm') title += interiors.dormEra === '2014' ? '（2014 记忆）' : '（2026 今貌）';
    const tEl = document.getElementById('ibTitle');
    if (tEl) tEl.textContent = title;
    const basisRaw = ci.intro || st.base || '空间比例按实景还原';
    const bEl = document.getElementById('ibBasis');
    if (bEl) { bEl.textContent = cleanText(basisRaw); bEl.style.whiteSpace = 'normal'; }
    const dormBtn = document.getElementById('ibDormEraBtn');
    if (dormBtn) {
      dormBtn.classList.toggle('hidden', id !== 'int_dorm');
      dormBtn.textContent = interiors.dormEra === '2014' ? '切至 2026 今貌' : '切至 2014 记忆';
    }
    const tourBtn = document.getElementById('ibTourBtn');
    if (tourBtn) tourBtn.textContent = interiors.autoTour ? '暂停环视' : '自动环视';
  }

  function updateStatusBarText() {
    const stCoord = document.getElementById('stCoord');
    const stElev = document.getElementById('stElev');
    const stHint = document.getElementById('stHint');
    if (interiors.current) {
      const s = interiors.current;
      const ck = cleanIntKey(s.id);
      const ist = (cleanCopy.interiorStatus || {})[ck] || {};
      const wx = interiors.walkPos ? interiors.walkPos.x : 0;
      const wz = interiors.walkPos ? interiors.walkPos.z : 0;
      const wy = interiors.walkPos ? interiors.walkPos.y : 1.6;
      if (stCoord) stCoord.textContent = `室内位置 X ${wx.toFixed(1)} / Z ${wz.toFixed(1)} m`;
      let zone = ist.base || '室内参观区';
      if (s.id === 'int_classroom') {
        if (wx > 3.2 && wz < 2.5 && wy > 1.85 && wy < 3.05) zone = '上二楼楼梯中';
        else if (wy >= 3.05) zone = ist.upper || '二楼后排高台';
      } else if (wy > 1.95 && ist.upper) {
        zone = ist.upper;
      }
      const ch = s.ceilingHeightM ? `净高约 ${Number(s.ceilingHeightM).toFixed(1)} m` : '层高按实景还原';
      if (stElev) stElev.textContent = `${zone} · ${ch}`;
      if (stHint) stHint.textContent = readWalk?.inside?'拖拽环视 · 摇杆或 WASD 移动 · 在正门出馆':'拖拽环视 · 方向键移动 · 下方按钮返回校园';
    } else {
      if (stCoord) stCoord.textContent = `坐标 ${Math.round(camera.position.x)}, ${Math.round(camera.position.z)}`;
      if (stElev) stElev.textContent = `高程 ${terrain.sampleOfficialY(camera.position.x, camera.position.z).toFixed(1)} m`;
      if (stHint) stHint.textContent = camCtrl.mode === 'tour' ? '导览结束后自动进入自由漫游' : camCtrl.mode === 'walk' ? '拖拽环视 · 持续行走逐级提速至 3× · 点步速可锁定' : '左键旋转 · 右键/摇杆平移 · 滚轮缩放';
    }
  }

  const tourDeck = document.getElementById('tourDeck');
  const tourPause = document.getElementById('tourPause');
  const tourFill = document.getElementById('tourFill');
  const modeNotice = document.getElementById('modeNotice');
  const walkNoticeBtn = document.getElementById('walkNoticeBtn');
  let noticeTimer;
  function dismissNotice() {
    clearTimeout(noticeTimer);
    modeNotice.hidden = true;
    if (walkNoticeBtn) walkNoticeBtn.setAttribute('aria-expanded', 'false');
  }
  function openNoticeManual() {
    clearTimeout(noticeTimer);
    modeNotice.hidden = false;
    if (walkNoticeBtn) {
      walkNoticeBtn.classList.remove('has-dot');
      walkNoticeBtn.setAttribute('aria-expanded', 'true');
    }
  }
  function finishTour() {
    if (camCtrl.mode !== 'tour') return;
    switchMode('walk');
    // 绝不自动弹出整张说明卡挡住跑酷视线，仅在感叹号按钮上亮起轻提示微点，点击「!」再展开
    dismissNotice();
    if (walkNoticeBtn) walkNoticeBtn.classList.add('has-dot');
  }
  if (walkNoticeBtn) {
    walkNoticeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (modeNotice.hidden) openNoticeManual();
      else dismissNotice();
    });
  }
  tourPause.addEventListener('click', () => {
    camCtrl.tourPaused = !camCtrl.tourPaused;
    syncModeUI();
  });
  document.getElementById('tourSkip').addEventListener('click', finishTour);
  document.getElementById('modeNoticeClose').addEventListener('click', dismissNotice);
  document.getElementById('keepWalking').addEventListener('click', dismissNotice);
  modeNotice.querySelectorAll('[data-switch]').forEach(btn => {
    btn.addEventListener('click', () => switchMode(btn.dataset.switch));
  });
  document.addEventListener('pointerdown', e => {
    if (!modeNotice.hidden && !modeNotice.contains(e.target) && (!walkNoticeBtn || !walkNoticeBtn.contains(e.target))) dismissNotice();
  }, true);
  document.addEventListener('keydown', e => {
    if (!modeNotice.hidden && /^(Escape|Key[WASDCV]|Arrow.+|Space)$/.test(e.code)) dismissNotice();
  });

  let pureViewActive = false;
  const pureViewBtn = document.getElementById('walkPureViewBtn');
  const pureViewExitBtn = document.getElementById('pureViewExitBtn');
  function setPureView(on) {
    pureViewActive = !!on;
    if (stageEl) stageEl.classList.toggle('pure-view', pureViewActive);
    if (pureViewBtn) {
      pureViewBtn.classList.toggle('active', pureViewActive);
      pureViewBtn.setAttribute('aria-pressed', String(pureViewActive));
    }
    if (pureViewExitBtn) pureViewExitBtn.classList.toggle('hidden', !pureViewActive);
  }
  if (pureViewBtn) pureViewBtn.addEventListener('click', () => setPureView(!pureViewActive));
  if (pureViewExitBtn) pureViewExitBtn.addEventListener('click', () => setPureView(false));
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && pureViewActive) setPureView(false);
  });

  function syncModeUI() {
    const mode = interiors.current ? 'interior' : (panoViewer.active ? 'pano' : camCtrl.mode);
    tourDeck.hidden = mode !== 'tour';
    if (mode === 'tour') {
      const next = camCtrl.tourPaused ? '继续' : '暂停';
      if (tourPause.textContent !== next) tourPause.textContent = next;
    }
    if (mode !== 'walk' && !modeNotice.hidden) dismissNotice();
    if (mode !== 'walk' && pureViewActive) setPureView(false);
    document.querySelectorAll('.mode-btn').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
      b.classList.toggle('active', !interiors.current && b.dataset.mode === mode);
    });
    const stMode = document.getElementById('stMode');
    if (stMode) stMode.textContent = mode === 'interior' ? '🏫 室内漫游' : mode === 'walk' ? '自由漫游' : mode === 'tour' ? '自动导览' : mode === 'pano' ? '全景环视' : '全景';
    if (joyPadEl) {
      const showJoy = (mode === 'overview' || mode === 'walk'||readWalk?.inside) && !panoViewer.active;
      joyPadEl.classList.toggle('hidden', !showJoy);
      const jl = document.getElementById('joyLbl');
      if (jl) jl.textContent = (mode === 'walk'||readWalk?.inside) ? '行走' : '平移';
    }
    if (mode !== 'walk' && camCtrl.orbit) camCtrl.resetWalkOrbit();
    const walkHudEl = document.getElementById('walkHud');
    if (walkHudEl) {
      walkHudEl.classList.toggle('hidden', mode !== 'walk');
    }
    const walkDockEl = document.getElementById('walkDock');
    if (walkDockEl) {
      walkDockEl.classList.toggle('hidden', mode !== 'walk');
    }
    if (danmuLayerEl) {
      danmuLayerEl.style.visibility = (mode === 'walk' || mode === 'interior' || pureViewActive || ui.dmEnabled === false) ? 'hidden' : 'visible';
    }
    const qMini = document.getElementById('walkQuestMiniCnt');
    if (qMini && guideSystem) qMini.textContent = `${guideSystem.visited.size}/${guideSystem.guides.length}`;
    updateShadowFrustum(false);
  }

  function enterInterior(interiorId, dormEra = null) {
    if (interiorId === 'int_auditorium' && campus.era === '2014') applyEra('2026');
    const sp = bundle.interiors3D.find(s => s.id === interiorId);
    if (!sp) return { ok: false, error: 'unknown interiorId' };
    if (!interiors.current) {
      savedOutdoorView = {
        pos: camera.position.toArray(),
        target: camCtrl.controls.target.toArray(),
        fov: camera.fov,
      };
    }
    if (lightboxEl && !lightboxEl.classList.contains('hidden')) ui.closeLightbox();
    ui.closeDrawer();
    hideDanmuComposer();
    closeModal('postcardModal');
    closeModal('aboutModal');
    closeModal('contributeModal');
    closeModal('eraDiffModal');
    closeModal('interiorBasisModal');
    if (parkourSystem) parkourSystem.setVisible(false);
    if (multiplayerUI) multiplayerUI.close();
    if (multiplayerSystem && multiplayerSystem.status !== 'offline') multiplayerSystem.disconnect({ reason: '' });

    const de = dormEra || (interiorId === 'int_dorm' ? (document.getElementById('eraSelect').value || '2026') : '2026');
    interiors.autoTour = false;
    if(readWalk?.inside)readWalk.detach();
    const ok = interiors.enter(interiorId, de);
    camCtrl.mode = 'interior';
    landmarks.update(camera,0,{uiMode:'interior'});
    camCtrl.routeFollow = null;
    camCtrl.controls.enabled = false;
    camera.near = .4;
    camera.fov = interiors.presetFov || 66;
    camera.updateProjectionMatrix();

    if (modeGroupEl) modeGroupEl.style.display = 'none';
    if (featureGroupEl) featureGroupEl.style.display = 'none';
    if (topRightControlsEl) topRightControlsEl.style.display = 'none';
    if (weatherBarEl) weatherBarEl.style.display = 'none';
    if (weatherPickerEl) { weatherPickerEl.classList.remove('open'); weatherPickerEl.style.display = 'none'; }
    if (eraGroupEl) eraGroupEl.style.display = 'none';
    if (indoorIndicatorEl) indoorIndicatorEl.classList.remove('hidden');
    if (interiorBarEl) interiorBarEl.classList.remove('hidden');
    if (minimapEl) minimapEl.classList.add('hidden');
    if (danmuLayerEl) danmuLayerEl.classList.add('hidden');
    if (joyPadEl) joyPadEl.classList.add('hidden');
    const tip = document.getElementById('interiorApproachTip');
    if (tip) tip.classList.add('hidden');
    const bub = document.getElementById('npcBubble');
    if (bub) bub.classList.add('hidden');

    updateInteriorBarText();
    syncModeUI();
    updateStatusBarText();
    window.__enterInteriorPromise = interiors.texturesReadyPromise.then(() => true);
    return { ok: !!ok, interiorId, dormEra: interiors.dormEra, fov: camera.fov };
  }

  function exitInterior() {
    if (!interiors.current) return { ok: false, wasInside: false };
    const fromWalk=readWalk?.detach();
    interiors.exit();
    renderer.shadowMap.needsUpdate = true;
    const s = savedOutdoorView;
    savedOutdoorView = null;

    camCtrl.mode = 'overview';
    camCtrl.routeFollow = null;
    camCtrl.controls.enabled = true;
    if (s) {
      camCtrl.controls.target.set(s.target[0], s.target[1], s.target[2]);
      camera.position.set(s.pos[0], s.pos[1], s.pos[2]);
      camera.fov = s.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(camCtrl.controls.target);
      camCtrl.controls.update();
      camera.position.set(s.pos[0], s.pos[1], s.pos[2]);
      camera.lookAt(camCtrl.controls.target);
    }

    closeModal('interiorBasisModal');
    closeModal('eraDiffModal');
    if (modeGroupEl) modeGroupEl.style.display = '';
    if (featureGroupEl) featureGroupEl.style.display = '';
    if (topRightControlsEl) topRightControlsEl.style.display = '';
    if (weatherBarEl) weatherBarEl.style.display = '';
    if (weatherPickerEl) weatherPickerEl.style.display = '';
    if (eraGroupEl) eraGroupEl.style.display = '';
    if (indoorIndicatorEl) indoorIndicatorEl.classList.add('hidden');
    if (interiorBarEl) interiorBarEl.classList.add('hidden');
    if (!isPortraitMobile()) {
      if (minimapEl) minimapEl.classList.remove('hidden');
    }
    if (danmuLayerEl) danmuLayerEl.classList.remove('hidden');
    syncModeUI();
    updateStatusBarText();
    if(fromWalk)readWalk.outside();
    landmarks.update(camera, 0.016, { uiMode: camCtrl.mode });
    renderer.render(scene, camera);
    return { ok: true, texturesRemaining: renderer.info.memory.textures, baseRootVisible: worldRoot.visible };
  }

  // 24 处年代变迁浮标点击弹窗（统一走 photoIndex 解析，支持 GM 图、缩略图回退与无图纯文字模式）
  function openEraDiffModal(f) {
    if (!f) return false;
    const resolved = photoIndex.resolveEraMarker(f);
    let mask = document.getElementById('eraDiffModal');
    if (!mask) {
      mask = document.createElement('div');
      mask.id = 'eraDiffModal';
      mask.className = 'pc-modal-mask hidden';
      mask.style.zIndex = '5200';
      document.body.appendChild(mask);
    }
    const p = resolved ? resolved.photo : null;
    const cap = p ? photoIndex.formatCaption(p) : '';
    const photoNote = resolved && resolved.photoNote ? resolved.photoNote : '';
    const photoHtml = p
      ? `<div style="margin-top:10px"><img id="eraDiffImg" src="${p.fullUrl}" alt="${escapeHtml(cap)}" style="width:100%;max-height:220px;object-fit:cover;border-radius:10px;display:block;background:#EAE4D8;cursor:pointer" /><div style="font-size:11.5px;color:#5f5546;margin-top:5px">${escapeHtml(cap)}</div>${photoNote ? `<div style="font-size:11px;color:#8a7860;margin-top:2px">${escapeHtml(photoNote)}</div>` : ''}</div>`
      : (photoNote ? `<div style="margin-top:10px;padding:8px 10px;border-radius:8px;background:#F5EFE4;font-size:12px;color:#6d5e4b">📷 ${escapeHtml(photoNote)}</div>` : '');
    mask.innerHTML = `
      <div class="pc-dialog" role="dialog" aria-label="年代变迁对比" style="width:min(640px,92vw);max-height:calc(100dvh - 40px);overflow-y:auto;background:#FCF9F3;border-radius:16px;padding:16px 18px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
          <strong style="font-size:16px;color:#8B4E08">⏳ 2011→2026 变迁 · ${escapeHtml(cleanText((resolved && resolved.title) || f.title || '母校旧貌'))}</strong>
          <button class="pill-btn era-modal-close" type="button">关闭</button>
        </div>
        <div class="info-card" style="margin-bottom:8px;padding:9px 11px;background:#FFF6E8;border-left:4px solid #D98B1E;border-radius:8px">
          <div style="font-weight:700;font-size:13px;color:#9A5B12;margin-bottom:3px">2011–2014 · 昔日母校</div>
          <div style="font-size:13px;line-height:1.6;color:#3d352c">${escapeHtml(cleanText(f.oldText || ''))}</div>
        </div>
        <div class="info-card" style="padding:9px 11px;background:#EEF5EE;border-left:4px solid #4E8D57;border-radius:8px">
          <div style="font-weight:700;font-size:13px;color:#356B3E;margin-bottom:3px">2026 · 今日校园</div>
          <div style="font-size:13px;line-height:1.6;color:#2c362d">${escapeHtml(cleanText(f.newText || ''))}</div>
        </div>
        ${photoHtml}
      </div>`;
    const im = mask.querySelector('#eraDiffImg');
    if (im && p) {
      im.onerror = () => { if (im.src !== p.thumbUrl) { im.onerror = null; im.src = p.thumbUrl; } };
      im.onclick = () => { closeModal('eraDiffModal'); ui.openLightbox(p); };
    }
    mask.querySelector('.era-modal-close').addEventListener('click', () => closeModal('eraDiffModal'));
    mask.addEventListener('click', (e) => { if (e.target === mask) closeModal('eraDiffModal'); }, { once: true });
    mask.classList.remove('hidden');
    return true;
  }

  function openInteriorBasisModal() {
    if (!interiors.current) return false;
    const s = interiors.current;
    const ck = cleanIntKey(s.id);
    const ci = (cleanCopy.interiors || {})[ck] || {};
    const ist = (cleanCopy.interiorStatus || {})[ck] || {};
    const doorW = s.doorOpening && s.doorOpening.clearWidthM ? Number(s.doorOpening.clearWidthM).toFixed(2) : '2.00';
    const ch = s.ceilingHeightM ? Number(s.ceilingHeightM).toFixed(1) : '3.9';
    let mask = document.getElementById('interiorBasisModal');
    if (!mask) {
      mask = document.createElement('div');
      mask.id = 'interiorBasisModal';
      mask.className = 'pc-modal-mask hidden';
      mask.style.zIndex = '5300';
      document.body.appendChild(mask);
    }
    mask.innerHTML = `
      <div class="pc-dialog" role="dialog" aria-label="空间小记" style="width:min(460px,92vw);max-height:calc(100dvh - 40px);overflow-y:auto;background:#FCF9F3;border-radius:16px;padding:16px 18px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <strong style="font-size:15px">ⓘ 空间小记 · 校园还原记忆</strong>
          <button class="pill-btn ib-modal-close" type="button">关闭</button>
        </div>
        <p style="font-size:13px;line-height:1.65;margin:0 0 8px">${escapeHtml(cleanText(ci.note || '这里依着老照片与同窗记忆，为你留下一份推门可入的校园空间氛围。'))}</p>
        <p style="font-size:12px;line-height:1.65;margin:0 0 6px;color:#5a5044">挑高约 ${ch} 米、门廊宽约 ${doorW} 米；走近前区是「${escapeHtml(cleanText(ist.base || '室内前区'))}」，往里则是「${escapeHtml(cleanText(ist.upper || '室内后区'))}」，愿能带你重温当年在肖坝读书时的熟悉画面。</p>
      </div>`;
    mask.querySelector('.ib-modal-close').addEventListener('click', () => closeModal('interiorBasisModal'));
    mask.addEventListener('click', (e) => { if (e.target === mask) closeModal('interiorBasisModal'); }, { once: true });
    mask.classList.remove('hidden');
    return true;
  }
  landmarks.onEraFloaterClick = (f) => openEraDiffModal(f);

  // 供 ui.js 内部「步入室内」按钮直接调用
  window.__enterInterior = (id, de) => enterInterior(id, de);
  window.__exitInterior = () => exitInterior();

  function setInteriorPose(posArr, targetArr, fov = null) {
    if (!interiors.current) return { ok: false };
    interiors.autoTour = false;
    interiors.walkPos.set(posArr[0], posArr[1], posArr[2]);
    const dx = targetArr[0] - posArr[0], dy = targetArr[1] - posArr[1], dz = targetArr[2] - posArr[2];
    interiors.yaw = Math.atan2(-dx, -dz);
    interiors.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    interiors._applyCam();
    if (fov !== null) { camera.fov = fov; camera.updateProjectionMatrix(); }
    renderer.render(scene, camera);
    return { ok: true, yaw: interiors.yaw, pitch: interiors.pitch, fov: camera.fov, pos: camera.position.toArray() };
  }

  // ---------------- 360° 全景封装 ----------------
  const panoViewer = new PanoViewer(renderer, window.__ASSET_BASE);

  async function openPano(panoId = null) {
    if (interiors.current) exitInterior();
    ui.closeDrawer();
    hideDanmuComposer();
    closeModal('postcardModal');
    closeModal('aboutModal');
    closeModal('contributeModal');
    if (parkourSystem) parkourSystem.setVisible(false);
    if (multiplayerUI) multiplayerUI.close();
    if (multiplayerSystem && multiplayerSystem.status !== 'offline') multiplayerSystem.disconnect({ reason: '' });
    if (camCtrl.routeFollow) camCtrl.stopStoryRoute();
    const opening = panoViewer.open(panoId || null);
    window.scrollTo(0, 0);
    camCtrl.mode = 'pano';
    landmarks.update(camera,0,{uiMode:'pano'});
    camCtrl.controls.enabled = false;
    syncModeUI();
    await opening;
    return { active: panoViewer.active, scenes: panoViewer.pack ? panoViewer.pack.scenes.length : 0 };
  }

  window.__APP_STATE.ui = null; // 在 ui 构造后填充
  window.__APP_STATE.switchMode = (m) => switchMode(m);
  window.__openPano = (id) => openPano(id);

  async function testPanoScene(panoId) {
    panoViewer.loadScene(panoId);
    const t0 = performance.now();
    while (!panoViewer.currentTex && performance.now() - t0 < 10000) {
      await sleep(120);
      panoViewer.update(0.05);
      panoViewer.render();
    }
    panoViewer.update(0.05);
    panoViewer.render();
    return {
      id: panoViewer.current && panoViewer.current.id,
      requestedId: panoId,
      loaded: !!panoViewer.currentTex,
      fov: panoViewer.camera.fov,
      title: cleanText(document.getElementById('panoTitle').textContent),
      descForbidden: countForbiddenTerms(document.getElementById('panoUI').textContent),
    };
  }

  // ---------------- 切换模式封装 ----------------
  function switchMode(m) {
    dismissNotice();
    if (m === 'pano') { openPano(); return; }
    if (interiors.current) exitInterior();
    if (camCtrl.routeFollow) camCtrl.stopStoryRoute();
    if (m === 'tour') {
      tourManualWeatherOverride = false;
      // 若从远距高空进入自动导览，先贴近首站西校门中近景平缓滑入，确保开场第一帧即触发精细建模渲染
      if (camera.position.y > 180 && kp.tourStops.length > 0) {
        const s0 = kp.tourStops[0];
        camera.position.set(s0.camPos.x - 28, s0.camPos.y + 14, s0.camPos.z + 28);
        camCtrl.controls.target.set(s0.lookAt.x, s0.lookAt.y, s0.lookAt.z);
        camera.lookAt(camCtrl.controls.target);
      }
    }
    camCtrl.setMode(m);
    if (m === 'overview') {
      camCtrl.controls.screenSpacePanning = false;
    }
    if (parkourSystem) {
      const inWalkNow = (m === 'walk' && !interiors.current && !panoViewer.active);
      parkourSystem.setVisible(inWalkNow && !!returnBook?.coins && !pureViewActive);
      if (inWalkNow && returnBook?.coins && !pureViewActive) parkourSystem.ensureNearby(camCtrl.walkPos, camCtrl.walkYaw);
    }
    if (m !== 'walk') {
      if (multiplayerUI) multiplayerUI.close();
      if (multiplayerSystem && multiplayerSystem.status !== 'offline') multiplayerSystem.disconnect({ reason: '' });
    }
    landmarks.update(camera, 0.016, { uiMode: camCtrl.mode });
    syncModeUI();
  }

  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (camCtrl.routeFollow || btn.dataset.mode !== camCtrl.mode) switchMode(btn.dataset.mode);
    });
  });

  // ---------------- 明信片弹窗（Canvas 900×1200 竖版 3:4） ----------------
  const pcState = {
    imgCache: new Map(),
    currentStampText: cleanCopy.postcardStampDefault || '成理工程纪念章',
    lastLayoutBoxes: null,
    lastMeta: null,
  };

  function selectedStampText() {
    const sSel = document.getElementById('pcStamp');
    const v = sSel ? sSel.value : 'default';
    if (v === MASTER_SEAL_ID) return MASTER_SEAL_TITLE;
    if (v && v !== 'default') {
      const s = (kp.stamps || []).find(x => x.id === v);
      if (s) return cleanText(s.title || s.name || '成理记忆');
    }
    return cleanText(cleanCopy.postcardStampDefault || '成理工程纪念章');
  }

  function createPostcardModal() {
    const mask = document.createElement('div');
    mask.id = 'postcardModal';
    mask.className = 'pc-modal-mask hidden';
    mask.innerHTML = `
      <div class="pc-dialog" role="dialog" aria-label="校友明信片">
        <div class="pc-head">
          <strong>📮 校友明信片 · 寄一张成理记忆</strong>
          <button id="pcCloseBtn" class="pill-btn" type="button">关闭</button>
        </div>
        <div class="pc-body">
          <div class="pc-stage"><canvas id="postcardCanvas" width="900" height="1200"></canvas></div>
          <div class="pc-form">
            <label class="pc-form-row"><span>明信片背景</span><select id="pcTpl"></select></label>
            <label class="pc-form-row"><span>加盖红章</span><select id="pcStamp"></select></label>
            <label class="pc-form-row"><span>落款昵称</span><input id="pcNick" type="text" maxlength="16" value="沫若校友"></label>
            <label class="pc-form-row"><span>入学与届别</span><input id="pcCohort" type="text" list="pcCohortList" maxlength="22" value="2011级 · 2014届"><datalist id="pcCohortList">
              <option value="2011级 · 2014届"></option><option value="2010级 · 2014届"></option><option value="2014级 · 2018届"></option>
              <option value="2015级 · 2018届"></option><option value="2018级 · 2022届"></option><option value="2021级 · 2024届"></option>
            </datalist></label>
            <label class="pc-form-row"><span>校友金句</span><select id="pcQuote"></select></label>
            <p class="pc-hint">已解锁的校园红章会自动出现在「加盖红章」下拉中；未解锁时默认盖「成理工程纪念章」。导出为 900×1200（3:4）PNG。</p>
          </div>
        </div>
        <div class="pc-foot pc-btns">
          <button id="pcExportBtn" class="card-btn primary" type="button">⬇ 导出 3:4 高清明信片</button>
        </div>
      </div>`;
    document.body.appendChild(mask);

    const styleEl = document.createElement('style');
    styleEl.textContent = `
      #postcardModal .pc-dialog { display:flex; flex-direction:column; width:min(760px, 95vw); max-width:95vw; max-height:calc(100vh - 24px); max-height:calc(100dvh - 24px); overflow:hidden; }
      #postcardModal .pc-head { flex-shrink:0; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 14px; }
      #postcardModal .pc-body { display:flex; flex-direction:row; gap:14px; align-items:flex-start; overflow-y:auto; min-height:0; padding:4px 14px 10px; flex:1; }
      #postcardModal .pc-stage { flex-shrink:0; width:236px; }
      #postcardModal #postcardCanvas { width:236px; height:auto; aspect-ratio:3/4; display:block; border-radius:6px; box-shadow:0 3px 14px rgba(0,0,0,0.16); }
      #postcardModal .pc-form { flex:1; min-width:0; display:flex; flex-direction:column; gap:8px; }
      #postcardModal .pc-foot { flex-shrink:0; display:flex; justify-content:center; padding:8px 14px 12px; border-top:1px solid rgba(180,150,100,0.2); }
      #postcardModal #pcExportBtn { width:100%; max-width:360px; cursor:pointer; }
      @media (max-width: 640px) {
        #postcardModal .pc-dialog { width:95vw; max-height:calc(100vh - 20px); max-height:calc(100dvh - 20px); }
        #postcardModal .pc-body { flex-direction:column; align-items:center; padding:2px 10px 8px; gap:10px; }
        #postcardModal .pc-stage, #postcardModal #postcardCanvas { width:166px; }
        #postcardModal .pc-form { width:100%; gap:6px; }
        #postcardModal .pc-form-row { font-size:12px !important; gap:6px !important; }
        #postcardModal .pc-form-row select, #postcardModal .pc-form-row input { min-width:0; font-size:12px; padding:4px 6px; }
        #postcardModal .pc-hint { font-size:11px !important; margin:0 !important; line-height:1.35 !important; }
      }
    `;
    document.head.appendChild(styleEl);

    const tplSel = mask.querySelector('#pcTpl');
    const featured = [];
    const seenB = new Set();
    const featuredIds = (photoErrata.featuredOrder || []).slice(0, 12);
    const pool = featuredIds.map(id => (ui.visiblePhotos || []).find(p => p.id === id)).filter(Boolean);
    for (const p of pool) {
      const key = p.bid || p.id;
      if (seenB.has(key) && featured.length >= 3) continue;
      seenB.add(key);
      featured.push(p);
      if (featured.length >= 6) break;
    }
    for (const p of (featured.length ? featured : (ui.visiblePhotos || []).slice(0, 6))) {
      const opt = document.createElement('option');
      opt.value = p.id;
      const t = cleanText(p.t || '校园实景');
      const yr = p.y ? String(p.y) + '年' : '';
      opt.textContent = (yr && t.startsWith(yr) ? yr + ' · ' + t.slice(yr.length) : t).slice(0, 24);
      tplSel.appendChild(opt);
    }
    const c3d = document.createElement('option');
    c3d.value = 'current3d';
    c3d.textContent = '截取当前 3D 画面';
    tplSel.appendChild(c3d);

    const qSel = mask.querySelector('#pcQuote');
    for (const q of (cleanCopy.postcardQuotes || [])) {
      const opt = document.createElement('option');
      opt.value = cleanText(q);
      opt.textContent = cleanText(q);
      qSel.appendChild(opt);
    }

    function refreshStampOptions(autoPick = false) {
      const sSel = mask.querySelector('#pcStamp');
      const prevVal = sSel.value;
      sSel.innerHTML = '';
      const masterDone = !!(guideSystem && guideSystem.isMasterUnlocked());
      if (masterDone) {
        const mOpt = document.createElement('option');
        mOpt.value = MASTER_SEAL_ID;
        mOpt.textContent = '🏆 限定金边章 · ' + MASTER_SEAL_TITLE;
        sSel.appendChild(mOpt);
      }
      const unlockedIds = Array.from(ui.unlockedStamps || []);
      const unlockedObjs = unlockedIds.map(id => (kp.stamps || []).find(s => s.id === id)).filter(Boolean);
      for (const s of unlockedObjs) {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = '已解锁红章 · ' + cleanText(s.title || s.name || '成理记忆');
        sSel.appendChild(opt);
      }
      const defOpt = document.createElement('option');
      defOpt.value = 'default';
      defOpt.textContent = cleanCopy.postcardStampDefault || '成理工程纪念章';
      sSel.appendChild(defOpt);

      const validVals = (masterDone ? [MASTER_SEAL_ID] : []).concat(unlockedObjs.map(s => s.id)).concat(['default']);
      if (prevVal && validVals.includes(prevVal) && !autoPick) {
        sSel.value = prevVal;
      } else if (masterDone) {
        sSel.value = MASTER_SEAL_ID;
      } else if (unlockedObjs.length) {
        sSel.value = unlockedObjs[0].id;
      } else {
        sSel.value = 'default';
      }
      pcState.currentStampText = selectedStampText();
    }

    mask._refreshStampOptions = refreshStampOptions;

    const redraw = (e) => {
      if (e && e.target && e.target.id === 'pcQuote') pcState.customQuote = '';
      if (e && e.target && e.target.id === 'pcTpl' && e.target.value !== 'current3d') pcState.customCaption = '';
      pcState.drawPromise = drawPostcard();
    };
    for (const id of ['pcTpl', 'pcStamp', 'pcNick', 'pcCohort', 'pcQuote']) {
      mask.querySelector('#' + id).addEventListener('input', redraw);
      mask.querySelector('#' + id).addEventListener('change', redraw);
    }
    mask.querySelector('#pcCloseBtn').addEventListener('click', () => closeModal('postcardModal'));
    mask.addEventListener('click', (e) => { if (e.target === mask) closeModal('postcardModal'); });
    mask.querySelector('#pcExportBtn').addEventListener('click', () => {
      if (pcState.drawPromise) pcState.drawPromise.then(() => exportPostcardPNG());
      else exportPostcardPNG();
    });
    refreshStampOptions(true);
  }

  function loadImgCached(url) {
    if (pcState.imgCache.has(url)) return pcState.imgCache.get(url);
    const pr = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    pcState.imgCache.set(url, pr);
    return pr;
  }

  async function drawPostcard() {
    const mask = document.getElementById('postcardModal');
    if (!mask) return null;
    const canvas = mask.querySelector('#postcardCanvas');
    const ctx = canvas.getContext('2d');
    const W = 900, H = 1200;

    // 纸张底色与细腻纹理、双线边框
    ctx.fillStyle = '#FBF7EE';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      const px = (i * 131) % W, py = (i * 313) % H;
      ctx.fillStyle = i % 2 ? 'rgba(160,130,80,0.025)' : 'rgba(255,255,255,0.35)';
      ctx.fillRect(px, py, 3, 2);
    }
    ctx.strokeStyle = '#C7A052'; ctx.lineWidth = 3;
    ctx.strokeRect(26, 26, W - 52, H - 52);
    ctx.strokeStyle = '#E0CA92'; ctx.lineWidth = 1.2;
    ctx.strokeRect(35, 35, W - 70, H - 70);

    // 顶部校名与邮戳字样（左右测量分离，互不重叠）
    ctx.fillStyle = '#BC261C';
    roundRectPath(ctx, 68, 64, 36, 36, 6);
    ctx.fill();
    ctx.fillStyle = '#FFF6EC';
    ctx.font = 'bold 20px "Songti SC", "STSong", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('校', 86, 83);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7D261B';
    ctx.font = 'bold 29px "Songti SC", "STSong", "PingFang SC", serif';
    ctx.fillText('成都理工大学工程技术学院', 116, 85);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#8B7858';
    ctx.font = '20px "PingFang SC", sans-serif';
    ctx.fillText('校友明信片', W - 68, 84);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // 背景图片：实景照片或当前 3D 实时画面
    const tplVal = mask.querySelector('#pcTpl').value;
    let bgImg = null;
    let captionTxt = '沫若湖畔 · 成理工程 3D 实景';
    const PX = 68, PY = 124, PW = 764, PH = 576;
    if (tplVal === 'current3d') {
      renderer.render(scene, camera);
      bgImg = renderer.domElement;
      captionTxt = pcState.customCaption || '沫若湖畔 · 实时 3D 校园留影';
    } else {
      const p = (ui.visiblePhotos || []).find(x => x.id === tplVal) || (ui.visiblePhotos || [])[0];
      if (p) {
        bgImg = await loadImgCached(p.fullUrl || (window.__PHOTO_BASE + encodeURIComponent(p.fn) + '?v=35'));
        const fullT = cleanText(p.t || '校园实景');
        const yr = p.y ? String(p.y) + '年' : '';
        captionTxt = (yr && fullT.startsWith(yr) ? yr + ' · ' + fullT.slice(yr.length) : fullT);
      }
    }

    // 白色卡纸衬底框
    ctx.save();
    ctx.shadowColor = 'rgba(60,40,20,0.16)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, PX - 8, PY - 8, PW + 16, PH + 42, 4);
    ctx.fill();
    ctx.restore();
    if (bgImg) drawImageCover(ctx, bgImg, PX, PY, PW, PH);
    ctx.fillStyle = '#5C4F3E';
    ctx.font = '19px "PingFang SC", sans-serif';
    ctx.fillText(captionTxt.slice(0, 32), PX + 4, PY + PH + 24);

    // 校友金句区域（独立矩形，最大 3 行，绝不出界）
    const quote = cleanText(pcState.customQuote || mask.querySelector('#pcQuote').value || (cleanCopy.postcardQuotes || [''])[0] || '岁月不老，母校常新。');
    ctx.fillStyle = '#C7A052';
    ctx.font = 'italic bold 54px Georgia, serif';
    ctx.fillText('“', 68, 788);
    ctx.fillStyle = '#3C3328';
    ctx.font = '25px "PingFang SC", "Hiragino Sans GB", sans-serif';
    const quoteLines = wrapCanvasText(ctx, quote, W - 170 - 88, 3);
    const QBOX = { l: 120, r: W - 120, t: 752, b: 948 };
    quoteLines.forEach((ln, i) => {
      ctx.fillText(ln, 124, 806 + i * 40);
    });

    // 落款区与红章邮戳几何分离
    const nickRaw = cleanText(mask.querySelector('#pcNick').value || '').slice(0, 16) || '沫若校友';
    const cohortRaw = cleanText(mask.querySelector('#pcCohort').value || '').slice(0, 22) || '2011级 · 2014届';
    const stampText = selectedStampText();
    pcState.currentStampText = stampText;

    ctx.fillStyle = '#B8A382';
    ctx.fillRect(68, 964, W - 136, 1.5);

    ctx.fillStyle = '#5E513F';
    ctx.font = '20px "PingFang SC", sans-serif';
    ctx.fillText('致亲爱的校友', 72, 1004);
    ctx.fillStyle = '#3A3024';
    ctx.font = 'bold 27px "PingFang SC", sans-serif';
    let nickShown = nickRaw;
    while (ctx.measureText(nickShown).width > 520 && nickShown.length > 1) nickShown = nickShown.slice(0, -1);
    ctx.fillText(nickShown, 72, 1044);

    // 届别胶囊徽标
    ctx.font = '21px "PingFang SC", sans-serif';
    const cohortW = Math.min(520, ctx.measureText(cohortRaw).width + 32);
    roundRectPath(ctx, 72, 1062, cohortW, 38, 19);
    ctx.fillStyle = '#F3E6CD';
    ctx.fill();
    ctx.strokeStyle = '#C8A45C'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#7A4718';
    ctx.textAlign = 'center';
    ctx.fillText(cohortRaw, 72 + cohortW * 0.5, 1088);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#8E7E64';
    ctx.font = '17px "PingFang SC", sans-serif';
    ctx.fillText('岁月不老 · 母校常新 · 沫若湖畔校友留念 · fahaxiki67', 72, 1130);

    // 朱砂印章（右下角；集齐 10 位校园向导解锁金边朱砂「全校通印」）
    const isMasterSeal = (mask.querySelector('#pcStamp').value === MASTER_SEAL_ID);
    const SX = 748, SY = 1068, SS = 118;
    const SEAL_BOX = { l: SX - SS / 2 - 8, r: SX + SS / 2 + 8, t: SY - SS / 2 - 8, b: SY + SS / 2 + 8 };
    ctx.save();
    ctx.translate(SX, SY);
    ctx.rotate(-0.1);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#BC261C';
    roundRectPath(ctx, -SS / 2, -SS / 2, SS, SS, 10);
    ctx.fill();
    if (isMasterSeal) {
      ctx.strokeStyle = '#F6D365';
      ctx.lineWidth = 4.5;
      roundRectPath(ctx, -SS / 2 + 2, -SS / 2 + 2, SS - 4, SS - 4, 9);
      ctx.stroke();
    }
    ctx.strokeStyle = isMasterSeal ? '#FFE79A' : '#FFF2E8';
    ctx.lineWidth = 2;
    ctx.strokeRect(-SS / 2 + 8, -SS / 2 + 8, SS - 16, SS - 16);
    ctx.fillStyle = isMasterSeal ? '#FFF4C8' : '#FFF5EC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let chs = isMasterSeal ? '全校通印' : stampText.replace(/[^一-龥]/g, '');
    if (!chs) chs = '成理工程';
    if (chs.length < 4) chs = chs + (chs.length === 1 ? '校友印' : (chs.length === 2 ? '纪念' : '印'));
    chs = chs.slice(0, 4);
    ctx.font = 'bold 33px "Songti SC", "STSong", "Kaiti SC", serif';
    // 右列上1下2，左列上3下4（传统印章阅读顺序）
    const sealSlots = [[22, -23], [22, 24], [-22, -23], [-22, 24]];
    for (let i = 0; i < 4; i++) {
      ctx.fillText(chs[i], sealSlots[i][0], sealSlots[i][1]);
    }
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // 圆形邮戳（右上照片角，避开人物/主体中心，远离右下印章与正文）
    const PXMK = 770, PYMK = 214, PR = 45;
    const POSTMARK_BOX = { l: PXMK - PR, r: 836, t: PYMK - PR, b: PYMK + PR };
    ctx.save();
    ctx.globalAlpha = 0.86;
    ctx.strokeStyle = '#4B4136';
    ctx.fillStyle = 'rgba(251,248,240,0.84)';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(PXMK, PYMK, PR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(PXMK, PYMK, PR - 7, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#4B4136';
    ctx.font = 'bold 15px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('乐山 · 肖坝', PXMK, PYMK - 5);
    ctx.font = '13px "PingFang SC", sans-serif';
    ctx.fillText('校园留念', PXMK, PYMK + 14);
    // 三条波浪销票线（向左延伸，仅落照片右上角浅色纸面/天空区）
    ctx.strokeStyle = '#5B5044';
    ctx.lineWidth = 1.8;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      const y0 = PYMK - 16 + k * 16;
      for (let xx = PXMK - PR - 70; xx <= PXMK - PR + 4; xx += 3) {
        const yy = y0 + Math.sin((xx - (PXMK - PR - 70)) * 0.11) * 3;
        if (xx === PXMK - PR - 70) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // 几何布局互不重叠自检（邮戳压在照片框上属正常套印，检查与文字/印章/届别不重叠）
    const layoutBoxes = { quoteBox: QBOX, nickBox: { l: 72, r: 72 + 520, t: 1016, b: 1048 }, cohortPill: { l: 72, r: 72 + cohortW, t: 1062, b: 1100 }, redSeal: SEAL_BOX, postmarkTextZone: { l: POSTMARK_BOX.l + 6, r: POSTMARK_BOX.r - 6, t: POSTMARK_BOX.t + 6, b: POSTMARK_BOX.b - 6 } };
    const boxKeys = Object.keys(layoutBoxes);
    const overlaps = [];
    for (let i = 0; i < boxKeys.length; i++) {
      for (let j = i + 1; j < boxKeys.length; j++) {
        if (rectsOverlap(layoutBoxes[boxKeys[i]], layoutBoxes[boxKeys[j]], 2)) overlaps.push([boxKeys[i], boxKeys[j]]);
      }
    }
    // 邮戳波浪线最左端不侵入正文框
    if (PYMK + PR + 22 > QBOX.t) overlaps.push(['postmarkWaveIntoQuoteTop']);
    // 图卡说明行与金句框互不重叠
    const CAP_BOX = { l: PX + 4, r: PX + 500, t: PY + PH + 6, b: PY + PH + 26 };
    if (rectsOverlap(CAP_BOX, QBOX, 2)) overlaps.push(['captionIntoQuote']);

    pcState.lastLayoutBoxes = layoutBoxes;
    pcState.lastMeta = {
      width: W, height: H, aspect: '3:4',
      template: tplVal, stampText, nickname: nickShown, cohort: cohortRaw, quote,
      quoteLines: quoteLines.length, quoteLinesArr: quoteLines,
      stampFromUnlocked: Array.from(ui.unlockedStamps || []).length > 0 && stampText !== (cleanCopy.postcardStampDefault || '成理工程纪念章'),
      unlockedCount: (ui.unlockedStamps || new Set()).size,
      overlaps, layoutNonOverlapping: overlaps.length === 0,
    };
    return pcState.lastMeta;
  }

  function exportPostcardPNG() {
    const canvas = document.getElementById('postcardCanvas');
    if (!canvas) return null;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = '成理工程校友明信片_3x4.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return { bytesApprox: Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4), width: canvas.width, height: canvas.height, dataUrlPrefix: dataUrl.slice(0, 30) };
  }

  async function openPostcard(opts = {}) {
    if (interiors.current) exitInterior();
    if (panoViewer.active) closePanoIfActive();
    hideDanmuComposer();
    ui.closeDrawer();
    closeModal('aboutModal');
    const mask = document.getElementById('postcardModal');
    mask._refreshStampOptions(true);
    if (opts.template) mask.querySelector('#pcTpl').value = opts.template;
    if (opts.nickname) mask.querySelector('#pcNick').value = String(opts.nickname).slice(0, 16);
    if (opts.cohort) mask.querySelector('#pcCohort').value = String(opts.cohort).slice(0, 22);
    pcState.customQuote = opts.customQuote ? cleanText(String(opts.customQuote)).slice(0, 68) : '';
    pcState.customCaption = opts.customCaption ? cleanText(String(opts.customCaption)).slice(0, 32) : '';
    if (opts.customQuote) {
      const qSel = mask.querySelector('#pcQuote');
      let customOpt = qSel.querySelector('option[data-custom="1"]');
      if (!customOpt) {
        customOpt = document.createElement('option');
        customOpt.dataset.custom = '1';
        qSel.prepend(customOpt);
      }
      customOpt.value = pcState.customQuote;
      customOpt.textContent = pcState.customQuote;
      qSel.value = pcState.customQuote;
    } else if (opts.quoteIndex !== undefined) {
      const qSel = mask.querySelector('#pcQuote');
      qSel.selectedIndex = Math.max(0, Math.min(qSel.options.length - 1, Number(opts.quoteIndex) || 0));
    }
    mask.classList.remove('hidden');
    const dialog = mask.querySelector('.pc-dialog');
    const info = drawPostcard();
    pcState.drawPromise = Promise.resolve(info);
    await info;
    // 确认弹窗四边在视口内（居中 fixed，超小屏兜底偏移）
    const vw = window.innerWidth, vh = window.innerHeight;
    let r = dialog.getBoundingClientRect();
    if (r.left < 4 || r.right > vw - 4 || r.top < 4 || r.bottom > vh - 4) {
      dialog.style.position = 'fixed';
      dialog.style.margin = '0';
      const w = Math.min(dialog.offsetWidth, vw - 16);
      dialog.style.width = w + 'px';
      const h = dialog.offsetHeight;
      dialog.style.left = Math.max(8, Math.round((vw - w) / 2)) + 'px';
      dialog.style.top = Math.max(8, Math.round(Math.min((vh - h) / 2, vh - h - 8))) + 'px';
      r = dialog.getBoundingClientRect();
    }
    return {
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      insideViewport: r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5,
      meta: pcState.lastMeta,
    };
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) {
      el.classList.add('hidden');
      if (id === 'eraDiffModal') el.innerHTML = '';
    }
  }
  function closePanoIfActive() {
    if (panoViewer.active) panoViewer.close();
  }

  // ---------------- 导览说明弹窗 ----------------
  function createAboutModal() {
    const mask = document.createElement('div');
    mask.id = 'aboutModal';
    mask.className = 'pc-modal-mask hidden';
    const motto = cleanCopy.motto || {};
    const items = [
      ['全景俯瞰', '左键拖拽旋转 · 右键或左下磨砂小摇杆或方向键水平平移 · 滚轮缩放，一键归位看遍森林山地校园与明黄教学楼。'],
      ['自动导览', '10 处校园经典风景点平滑舒缓巡游，随时可拖动画面或切换模式接管。'],
      ['返校手记','走到南坡、老图书馆等地，点画面下方的地名翻看实拍，写一张明信片。纪念树、菜园、信件仅存在当前浏览器，不联网同步。清除网站数据会一并删除。童年伙伴、山顶菜园和毕业黄昏为想象场景。'],
      ['🚶 南坡上山漫步', '默认从南坡下南门口出发，沿礼士路与好汉坡走上山！点「男」「女」和角色名选择 6 位师生（C 键轮换）。站定后拖动画面看各个角度，或点「绕一圈」自动环视，点「停在这」可暂停，再点「归位」返回。持续走 1.5 秒由散步转正常，4 秒后达到 3 倍速，点摇杆上方的步速可锁档。点「返校」重温旧照、写信、种菜、看毕业黄昏，也可以在「偏好」里重新开启跑酷。顶栏点「🌐 同屏」可与此刻同游校园的校友实时同屏漫步、挥手互动或传送同行；V 键切换肩后或第一视角，走近 6 处真室内门洞按 E 或点击提示即可推门参观。'],
      ['🎒 10 位楼前向导彩蛋', '西校门、图书馆、青年影院、一教、核聚变博物馆、二食堂、半亩园、操场、南坡早点铺、肖坝车站 10 位向导等你拜访，走近自动转身挥手、点亮金色指引线并触发专属彩蛋，集齐解锁限定「成理工程全校通」金边明信片印章。'],
      ['五态四季与沫若湖荷花', '默认盛夏浓荫，沫若湖荷叶田田、粉白荷花盛开，春樱、秋叶、冬雪、雷雨一键切换。'],
      ['2014 ↔ 2026 双年代', '一键重温 2011–2014 昔日母校记忆与 2026 今日母校新貌，宿舍内还可切换 2014 铁架上下铺与 2026 上床下桌。'],
      ['时光影集、今昔对照与校史', '宽屏画册收录 313 张零重复校园实拍（含 2000–2009 老时光与南坡记忆专题、支持关键词搜索与收藏）、12 组今昔对照（含同机位滑块与双图对照）与 1965–2026 校史编年。'],
      ['工程小工地与环卫日常', '西南围墙设有修缮拆改小工地与轻缓作业挖掘机，校园主道有环卫师傅清扫与电动清运三轮车巡行保洁。'],
    ];
    const itemHtml = items.map(([t, d]) => `<div class="info-card" style="margin-bottom:8px;padding:8px 10px"><h3 style="margin:0 0 4px;font-size:13px">${escapeHtml(t)}</h3><p style="margin:0;font-size:12px;line-height:1.5">${escapeHtml(d)}</p></div>`).join('');
    mask.innerHTML = `
      <div class="pc-dialog" role="dialog" aria-label="导览说明与免责声明" style="display:flex;flex-direction:column;width:min(650px,94vw);max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:hidden">
        <div class="pc-head" style="flex-shrink:0;display:flex;justify-content:space-between;align-items:center;padding:10px 14px">
          <strong>ⓘ 公益免责声明与校园导览 · ${escapeHtml(cleanText(motto.title || '成理工程时光影集'))}</strong>
          <button id="aboutCloseBtn" class="pill-btn" type="button">关闭</button>
        </div>
        <div class="pc-body" style="flex-direction:column;display:block;overflow-y:auto;min-height:0;padding:8px 14px 14px">
          <div id="aboutDisclaimerCard" class="disclaimer-card">
            <h3>⚖️ 公益免责声明 · 严禁商用 · 联系站长</h3>
            <ul>
              <li><strong>非官网与严禁商用：</strong>本站由校友 <strong>fahaxiki67</strong> 自发公益制作，仅用于成都理工大学工程技术学院师生及校友怀念母校、回顾校园风貌与非营利学习交流，<strong>非学校官方网站</strong>，不收取任何费用；<strong>严禁任何个人、自媒体或商业机构将本站代码、3D 校园画面、实景图片、文字及音视频用于商业用途、付费传播或盈利活动</strong>。</li>
              <li><strong>公众号图文、3D 建模参考与音乐版权：</strong>站内校园实景照片、历史影像，以及 3D 校园建筑外观、空间布局、航拍视角与校园地图等建模参考素材，部分整理自成都理工大学工程技术学院官方微信公众号及公开资料；背景音乐《起风了》《把回忆拼好给你》及全部图文、摄影、设计素材版权均归校方与原作者/权利人所有。3D 校园与室内模型系基于公开资料所做的公益示意与艺术还原，不作为官方测绘、档案或权威依据。</li>
              <li><strong>侵权与异议速删：</strong>如站内任何图文、3D 建模参考或音频涉及版权、肖像权、个人隐私或展示不当之处，请联系站长，核实后将第一时间配合修改或删除下架。</li>
            </ul>
            <div class="disclaimer-actions">
              <a class="card-btn primary" href="https://github.com/fahaxiki67/cdutetc-campus/issues/new" target="_blank" rel="noopener noreferrer">📮 联系站长（GitHub 反馈 / 侵权下架）</a>
              <a class="card-btn" href="https://github.com/fahaxiki67/cdutetc-campus/issues" target="_blank" rel="noopener noreferrer">查看反馈记录</a>
            </div>
          </div>
          <div class="info-card" style="margin-bottom:8px;padding:10px 12px;background:#fff7e8;border-color:#d8b36a">
            <h3 style="margin:0 0 4px;font-size:13px;color:#8a4310">📷 共建 3D 校园 · 校友实景补图</h3>
            <p style="margin:0 0 7px;font-size:12px;line-height:1.55;color:#4a3d2e">手里有教学楼侧面、宿舍院落、食堂门头或昔日校园清晰实拍？欢迎点下方按钮选定位置后上传原图，帮我们把母校 3D 模型修得更像。</p>
            <button id="aboutContributeBtn" type="button" class="card-btn primary" style="margin:0">📷 打开补图建校窗口</button>
          </div>
          ${itemHtml}
          <p style="font-size:11px;color:#7b6f5d;line-height:1.65;margin:8px 2px 2px">${escapeHtml(cleanText(motto.motto || ''))} ${escapeHtml(cleanText(motto.schoolSongNote || ''))}</p>
        </div>
      </div>`;
    document.body.appendChild(mask);
    mask.querySelector('#aboutCloseBtn').addEventListener('click', () => closeModal('aboutModal'));
    const aboutContribBtn = mask.querySelector('#aboutContributeBtn');
    if (aboutContribBtn) {
      aboutContribBtn.addEventListener('click', () => {
        closeModal('aboutModal');
        openContributeModal();
      });
    }
    mask.addEventListener('click', (e) => { if (e.target === mask) closeModal('aboutModal'); });
  }

  function openAboutModal(opts = {}) {
    closeModal('postcardModal');
    closeModal('contributeModal');
    hideDanmuComposer();
    const mask = document.getElementById('aboutModal');
    mask.classList.remove('hidden');
    const bodyEl = mask.querySelector('.pc-body');
    if (bodyEl) bodyEl.scrollTop = 0;
    const discCard = mask.querySelector('#aboutDisclaimerCard');
    if (discCard) {
      discCard.classList.toggle('highlight', !!opts.focusDisclaimer);
    }
    const d = mask.querySelector('.pc-dialog');
    const r = d.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    return { rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, insideViewport: r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5 };
  }


  // 接近室内提示、上下文丢失提示、NPC 气泡均挂到 document.body（fixed 高 z-index）
  const tipEl = document.createElement('button');
  tipEl.id = 'interiorApproachTip';
  tipEl.className = 'hidden';
  tipEl.type = 'button';
  document.body.appendChild(tipEl);
  tipEl.addEventListener('click', () => { if (interiorApproachTarget) enterInterior(interiorApproachTarget.interiorId); });

  const ctxToast = document.createElement('div');
  ctxToast.id = 'contextLostToast';
  ctxToast.className = 'hidden';
  ctxToast.textContent = '3D 画面暂时中断，正在为您恢复校园场景…';
  document.body.appendChild(ctxToast);

  const npcBubbleEl = document.getElementById('npcBubble') || document.createElement('div');
  npcBubbleEl.id = 'npcBubble';
  npcBubbleEl.className = 'npc-bubble hidden';
  npcBubbleEl.style.position = 'fixed';
  npcBubbleEl.style.zIndex = '2750';
  if (npcBubbleEl.parentElement !== document.body) document.body.appendChild(npcBubbleEl);

  // ---------------- 跑酷金币与趣味图鉴系统（仅漫步态显示，非漫步态严格隐藏） ----------------
  const pkToastEl = document.createElement('div');
  pkToastEl.id = 'parkourToast';
  pkToastEl.className = 'parkour-toast hidden';
  const walkAlertStack = document.getElementById('walkAlertStack');
  (walkAlertStack || document.body).appendChild(pkToastEl);
  let pkToastTimer = null;
  let parkourSystem = null;
  let multiplayerSystem = null;
  let multiplayerUI = null;

  function syncParkourHud(stats, bump = false) {
    const cEl = document.getElementById('pkCoinCnt');
    const dEl = document.getElementById('pkDexCnt');
    const btn = document.getElementById('walkParkourBtn');
    if (cEl) cEl.textContent = String(stats.coins || 0);
    if (dEl) dEl.textContent = `${stats.collectedCount || 0}/${stats.totalItems || 18}`;
    if (bump && btn) {
      btn.classList.remove('bump');
      void btn.offsetWidth;
      btn.classList.add('bump');
      setTimeout(() => btn.classList.remove('bump'), 230);
    }
  }

  function showParkourCombo(combo) {
    const el = document.getElementById('parkourCombo');
    if (!el) return;
    if (combo >= 2 && camCtrl.mode === 'walk' && !interiors.current && !panoViewer.active) {
      el.textContent = `🔥 ×${combo}`;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  }

  function showParkourToast(ev) {
    if (!ev || !ev.item) return;
    clearTimeout(pkToastTimer);
    const it = ev.item;
    pkToastEl.classList.toggle('is-new', !!ev.isNew);
    pkToastEl.classList.remove('expanded');
    const shortTxt = ev.isNew
      ? `${cleanText(it.name)} · 新图鉴`
      : `${cleanText(it.name)} +${ev.bonusCoins || 10}`;
    pkToastEl.innerHTML = `
      <div class="pk-toast-row">
        <span class="pk-toast-icon">${escapeHtml(it.icon)}</span>
        <span class="pk-toast-title">${escapeHtml(shortTxt)}</span>
        <button type="button" class="pk-toast-bang" id="pkToastExpandBtn" title="点击查看收集简介">!</button>
      </div>
      <div class="pk-toast-detail hidden" id="pkToastDetail">
        <div class="pk-toast-line">${escapeHtml(cleanText(it.toastLine || it.desc || ''))}</div>
        <button type="button" class="pk-toast-btn" id="pkToastViewBtn">打开图鉴 →</button>
      </div>
    `;
    const expBtn = pkToastEl.querySelector('#pkToastExpandBtn');
    const detailEl = pkToastEl.querySelector('#pkToastDetail');
    const viewBtn = pkToastEl.querySelector('#pkToastViewBtn');
    if (expBtn && detailEl) {
      expBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        clearTimeout(pkToastTimer);
        const nowOpen = detailEl.classList.toggle('hidden') === false;
        pkToastEl.classList.toggle('expanded', nowOpen);
        pkToastTimer = setTimeout(() => pkToastEl.classList.add('hidden'), nowOpen ? 6500 : 1800);
      });
    }
    if (viewBtn) {
      viewBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        pkToastEl.classList.add('hidden');
        ui.openDrawer('parkour', document.getElementById('walkParkourBtn'), { focusItemId: it.id });
      });
    }
    pkToastEl.classList.remove('hidden');
    pkToastTimer = setTimeout(() => {
      pkToastEl.classList.add('hidden');
    }, 4500);
  }

  // ---------------- 10 位校园向导与 UI 系统初始化 ----------------
  guideSystem = new GuideNPCSystem(kp, groundAt, {
    onTriggerEgg: (egg) => {
      if (!egg) return;
      if (egg.type === 'memory') returnBook.open('photo', egg.target);
      else if (egg.type === 'interior') enterInterior(egg.target);
      else if (egg.type === 'era') applyEra(egg.target);
      else if (egg.type === 'galleryFilter') ui.openGalleryWithFilter(egg.target === 'south' ? 'south_slope' : egg.target);
      else if (egg.type === 'panel') ui.switchView(egg.target);
    },
    onMasterUnlocked: () => {
      const host = document.getElementById('walkAlertStack') || document.body;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'walk-alert-pill master-pill';
      b.innerHTML = `<span class="alert-bang">!</span><span>🏆 解锁「${MASTER_SEAL_TITLE}」</span>`;
      b.addEventListener('click', () => {
        if (b.parentNode) b.parentNode.removeChild(b);
        ui.openDrawer('stamps');
      });
      host.appendChild(b);
      setTimeout(() => { if (b.parentNode) b.parentNode.removeChild(b); }, 4500);
    },
    onStatusHint: (txt) => {
      const el = document.getElementById('stHint');
      if (el) el.textContent = cleanText(txt);
    },
  });
  worldRoot.add(guideSystem.group);
  window.__guideSystem = guideSystem;

  const npcAlertPill = document.getElementById('npcAlertPill');
  if (npcAlertPill) {
    npcAlertPill.addEventListener('click', (e) => {
      e.stopPropagation();
      const gid = npcAlertPill.dataset.guideId || guideSystem.nearbyGuideId;
      if (gid) {
        guideSystem.openGuideImmediately(gid, npcBubbleEl, camCtrl.walkPos);
        npcAlertPill.classList.add('hidden');
      }
    });
  }

  function visitGuideById(guideId) {
    const gd = guideSystem.guides.find(g => g.data.id === guideId);
    if (!gd) return false;
    ui.switchView('campus');
    const yaw = (gd.data.facingRad || 0);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let tx = gd.data.x + fx * 3.8, tz = gd.data.z + fz * 3.8;
    if (terrain.pointInBuildingOBB(tx, tz, true) || terrain.isWater(tx, tz)) {
      tx = gd.data.x - fx * 3.8; tz = gd.data.z - fz * 3.8;
    }
    const lookYaw = Math.atan2(-(gd.data.x - tx), -(gd.data.z - tz));
    switchMode('walk');
    camCtrl.teleportTo(tx, tz, lookYaw);
    guideSystem.openGuideImmediately(guideId, npcBubbleEl, camCtrl.walkPos);
    syncModeUI();
    return true;
  }

  ui.attach3D({
    keyPoints: kp, mmMeta, terrain, campus, camCtrl, interiors, life, guideSystem,
    openPano: (id) => openPano(id || null),
    onApplyEra: (era) => applyEra(era),
    onVisitGuide: (id) => visitGuideById(id),
    onGuideLineTo: (id) => {
      ui.switchView('campus');
      const fromXZ = camCtrl.mode === 'walk' ? camCtrl.walkPos : { x: 521.5, z: 300.0 };
      const t = guideSystem.showGuidanceTo(id, fromXZ);
      if (t) {
        const el = document.getElementById('stHint');
        if (el) el.textContent = `已点亮金色指引线：前往「${t.profile.spotLabel}」拜访 ${t.data.name}`;
      }
    },
    onParkourRespawn: () => {
      if (!parkourSystem) return;
      parkourSystem.spawnAll(camCtrl.walkPos, camCtrl.walkYaw);
      const el = document.getElementById('stHint');
      if (el) el.textContent = '全校 12 条主干道已重新随机刷新跑酷金币与奇趣块！';
    },
    onParkourFindNearest: () => {
      if (!parkourSystem) return;
      ui.switchView('campus');
      if (camCtrl.mode !== 'walk') switchMode('walk');
      const target = parkourSystem.findNearestSpecial(camCtrl.walkPos);
      if (target) {
        camCtrl.teleportTo(target.x, target.z, target.yaw);
        camCtrl.pitch = camCtrl.pitchTarget = -0.02;
        const el = document.getElementById('stHint');
        if (el) el.textContent = `已带你来到「${cleanText(target.block.roadName)}」奇趣块前方，跑跳撞破它看看掉什么！`;
      }
    },
    onReturnCampus: () => {
      const sz = getStageSize();
      camera.aspect = sz.w / sz.h;
      camera.updateProjectionMatrix();
      renderer.setSize(sz.w, sz.h, false);
      renderer.render(scene, camera);
    },
  });
  window.__APP_STATE.ui = ui;

  parkourSystem = new CampusParkourSystem({
    bundle, terrain, campus, camCtrl,
    isMuted: () => !!(ui && ui.music && ui.music.muted),
    onHudUpdate: (stats, bump) => syncParkourHud(stats, bump),
    onItemCollected: (ev) => showParkourToast(ev),
    onComboChange: (c) => showParkourCombo(c),
  });
  worldRoot.add(parkourSystem.group);
  ui.parkourSystem = parkourSystem;
  syncParkourHud(parkourSystem.getHudStats(), false);

  multiplayerSystem = new CampusMultiplayerSystem({
    terrain, campus, camCtrl, walkAvatar, camera, stageEl,
    labelLayer: document.getElementById('peerLabelLayer'),
    onStateChange: (snap) => { if (multiplayerUI) multiplayerUI.render(snap); },
  });
  worldRoot.add(multiplayerSystem.group);
  multiplayerUI = new MultiplayerUI({
    system: multiplayerSystem,
    walkHudEl: document.getElementById('walkHud'),
    onStatusHint: (txt) => {
      const el = document.getElementById('stHint');
      if (el) el.textContent = cleanText(txt);
    },
    onGroupPhoto: (info) => {
      setTimeout(() => {
        openPostcard({ customTitle: `与 ${info.peerCohort || ''} ${info.peerNick || '校友'} 结伴重游成理` });
      }, 220);
    },
  });

  // ---------------- v46 昼夜循环 / 沉浸路线导览 / 还原档案与南坡专题 / 校友专属功能 ----------------
  const setStatusHint = (txt) => {
    const el = document.getElementById('stHint');
    if (el) el.textContent = cleanText(txt);
  };
  const jumpTo3D = (pos, target, fov = 46) => {
    ui.switchView('campus');
    if (camCtrl && typeof camCtrl.setPresetView === 'function') {
      camCtrl.setPresetView(pos, target, fov);
    }
  };

  timeCycle = createTimeCycleController({
    scene, sun, hemi, renderer, atmosphere, terrain, campus, landmarks,
    life, realismDetails,
    getWeather: () => currentWeather,
    onStateChange: (st) => {
      document.querySelectorAll('#weatherBar .time-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.timeSlot === st.slotId);
      });
      const autoBtn = document.getElementById('btnAutoDayCycle');
      if (autoBtn) {
        autoBtn.setAttribute('aria-pressed', String(!!st.autoCycle));
        autoBtn.textContent = st.autoCycle ? '⏸ 循环中' : '🔄 昼夜循环';
      }
      const wkBtn = document.getElementById('btnWeekendToggle');
      if (wkBtn) {
        wkBtn.setAttribute('aria-pressed', String(!!st.isWeekend));
        wkBtn.textContent = st.isWeekend ? '🎉 周末' : '📅 平日';
      }
      const wxTrigLbl = document.getElementById('weatherTriggerLabel');
      if (wxTrigLbl) {
        wxTrigLbl.textContent = st.slotId === 'noon' && !st.autoCycle
          ? (WEATHER_LABELS[currentWeather] || '☀ 盛夏')
          : `${st.icon} ${st.label}`;
      }
    },
  });
  window.__TIME_CYCLE = timeCycle;

  immersiveRouteGuide = createImmersiveRouteGuide({
    camCtrl, campus, terrain, photoIndex, ui,
    onSwitchToWalk: ([wx, wz], yaw) => {
      switchMode('walk');
      camCtrl.teleportTo(wx, wz, yaw);
      setStatusHint('已切入自由漫游，你可以在这段校道自由探索！');
    },
    onRouteStateChange: (snap) => {
      if (guideSystem) guideSystem.setRouteOverlayHidden(!!snap.active);
      btnLabels.disabled = !!snap.active;
      btnLabels.classList.toggle('active', !snap.active && landmarks.labelsVisible);
      if (snap.active) {
        if (camCtrl.mode === 'tour') switchMode('overview');
        setStatusHint(`沉浸导览：${snap.routeName}`);
      }
    },
  });
  ui.immersiveRouteGuide = immersiveRouteGuide;
  window.__ROUTE_GUIDE_V2 = immersiveRouteGuide;

  archiveNanpo = createArchiveAndNanpoModule({
    bundle, campus, photoIndex, ui,
    onApplyEra: (era) => applyEra(era),
    onOpenContribute: (bldName) => {
      openContributeModal();
      if (bldName) setStatusHint(`感谢补图！请在表单中勾选或填写「${bldName}」`);
    },
    onOpenSnackShop: (zoneId) => { if (snackShop) snackShop.openModal(zoneId); },
    onJumpTo3D: jumpTo3D,
    onStatusHint: setStatusHint,
  });
  ui.onRenderNanpoFood = (body) => archiveNanpo.renderNanpoFoodDrawer(body);
  window.__ARCHIVE_NANPO = archiveNanpo;

  // ---------------- v49 校园 3D 位置渐变空间声景 + 南坡/东门巷金币小吃消费闭环 ----------------
  const sfxBtn = document.getElementById('soundscapeBtn');
  const syncSoundscapeBtn = (st) => {
    if (!sfxBtn) return;
    sfxBtn.classList.toggle('active', !!st.enabled);
    sfxBtn.classList.toggle('muted-lock', !!st.muted);
    sfxBtn.setAttribute('aria-pressed', String(!!st.enabled));
    const lbl = sfxBtn.querySelector('.sfx-lbl');
    if (lbl) lbl.textContent = st.enabled ? st.shortLabel : '声景';
    sfxBtn.title = st.enabled
      ? `3D 空间声景已开：${st.zoneName}${st.muted ? '（已全局静音）' : ''}，点击关闭`
      : '开启 3D 校园空间声景（随位置渐变流水/晨鸟/南坡烟火）';
  };
  const soundscape = createCampusSoundscape({ onStateChange: syncSoundscapeBtn });
  window.__SOUNDSCAPE = soundscape;
  if (sfxBtn) {
    sfxBtn.addEventListener('click', () => {
      const on = soundscape.toggle();
      const st = soundscape.getState();
      syncSoundscapeBtn(st);
      setStatusHint(on
        ? (st.muted ? '空间声景已就绪（当前处于全局静音，取消静音后即刻生效）' : `🌿 已开启空间声景：${st.icon} ${st.zoneName}`)
        : '已关闭 3D 校园空间声景');
    });
  }
  ui.onMuteChange = (muted) => {
    soundscape.setMasterMuted(!!muted);
  };

  const snackShop = createSnackShopSystem({
    parkourSystem,
    walkAvatar,
    camCtrl,
    switchMode,
    applyEra,
    soundscape,
    onStatusHint: setStatusHint,
  });
  window.__SNACK_SHOP = snackShop;
  const walkSnackBtn = document.getElementById('walkSnackShopBtn');
  if (walkSnackBtn) walkSnackBtn.addEventListener('click', () => snackShop.openModal());
  const snackNearPill = document.getElementById('snackNearPill');
  if (snackNearPill) snackNearPill.addEventListener('click', () => snackShop.openModal());

  alumniFeatures = createAlumniFeaturesModule({
    photoIndex, ui, camCtrl, terrain, campus, renderer, scene, camera,
    onApplyEra: (era) => applyEra(era),
    onSetTimeSlot: (slotId) => timeCycle.setSlot(slotId),
    onJumpTo3D: jumpTo3D,
    onStatusHint: setStatusHint,
  });
  ui.onRenderMemoryMap = (body) => alumniFeatures.renderMemoryMapDrawer(body);
  window.__ALUMNI_FEATURES = alumniFeatures;

  // ---------------- v50 宿舍阳台晴晾雨收、按需「重返成理一天」、按需「我的成理回忆册」、首访欢迎卡与画质绑定 ----------------
  const dormLaundry = buildDormLaundryV50({ worldRoot, bundle, campus, quality });
  dormLaundry.updateWeather(currentWeather, camera.position.y);

  const v50LazyFlags = { oneDay: false, yearbook: false };
  let oneDayRoute = null;
  let oneDayPromise = null;
  let yearbookCtrl = null;
  let yearbookPromise = null;

  async function ensureOneDayRoute() {
    if (oneDayRoute) return oneDayRoute;
    if (!oneDayPromise) {
      oneDayPromise = import('./oneday-route-v50.js?v=50').then((mod) => {
        v50LazyFlags.oneDay = true;
        oneDayRoute = mod.createCdutetcOneDayRoute({
          camCtrl,
          terrain,
          timeCycle,
          applyEra,
          switchMode,
          setStatusHint,
        });
        return oneDayRoute;
      });
    }
    return oneDayPromise;
  }

  async function ensureYearbookCtrl() {
    if (yearbookCtrl) return yearbookCtrl;
    if (!yearbookPromise) {
      yearbookPromise = import('./personal-yearbook.js?v=50').then((mod) => {
        v50LazyFlags.yearbook = true;
        yearbookCtrl = mod.createCdutetcYearbookController({
          photoIndex,
          onJumpTo3D: jumpTo3D,
          onOpenOneDay: async () => {
            const od = await ensureOneDayRoute();
            od.start(0);
          },
          onStatusHint: setStatusHint,
        });
        return yearbookCtrl;
      });
    }
    return yearbookPromise;
  }

  const welcomeCard = installCdutetcWelcomeCard({
    onStartWalk: (eraObj) => {
      if (eraObj?.era) applyEra(eraObj.era);
      ui.switchView('campus');
      switchMode('walk');
      setStatusHint('欢迎回到乐山肖坝路 222 号，从南坡好汉坡出发吧！');
    },
    onStartOneDay: async (eraObj) => {
      if (eraObj?.era) applyEra(eraObj.era);
      ui.switchView('campus');
      const od = await ensureOneDayRoute();
      od.start(0);
    },
    onOpenYearbook: async (eraObj) => {
      const yb = await ensureYearbookCtrl();
      yb.open({ fromYear: eraObj?.from || 2011, toYear: eraObj?.to || 2014 });
    },
    onSkip: () => {},
  });

  const closeHeaderTools = () => {
    const wrap = document.getElementById('headerMoreWrap');
    const btn = document.getElementById('headerMoreBtn');
    if (wrap) wrap.classList.remove('open');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  };
  document.getElementById('btnOneDayRoute')?.addEventListener('click', async () => {
    closeHeaderTools();
    ui.switchView('campus');
    const od = await ensureOneDayRoute();
    od.start(0);
  });
  document.getElementById('btnPersonalYearbook')?.addEventListener('click', async () => {
    closeHeaderTools();
    const yb = await ensureYearbookCtrl();
    yb.open();
  });
  document.querySelectorAll('#cdutQualityGrid button[data-quality]').forEach((b) => {
    b.addEventListener('click', () => {
      qualityCtrl.setMode(b.dataset.quality || 'auto');
      setStatusHint(`画质已切换为「${b.textContent}」`);
    });
  });

  window.__V50 = Object.freeze({
    quality: Object.freeze({
      getState: () => qualityCtrl.getState(),
      setMode: (m) => qualityCtrl.setMode(m),
      sampleFps: (fps) => qualityCtrl.sampleFps(fps),
    }),
    getRendererCount: () => rendererCreateCount,
    getLazyLoaded: () => ({ ...v50LazyFlags }),
    storageAvailable: () => isStorageAvailable(),
    welcome: welcomeCard,
    dormLaundry: Object.freeze({
      getAudit: () => dormLaundry.getAudit(),
      sync: () => dormLaundry.updateWeather(currentWeather, camera.position.y),
    }),
    startOneDay: async (idx = 0) => { const od = await ensureOneDayRoute(); od.start(idx); return od.getState(); },
    goOneDayStop: async (idx = 0) => { const od = await ensureOneDayRoute(); od.goStop(idx); return od.getState(); },
    exitOneDay: (restore = true) => (oneDayRoute ? oneDayRoute.exit(restore) : false),
    auditOneDay: async () => { const od = await ensureOneDayRoute(); return od.auditStops(); },
    getOneDayState: () => (oneDayRoute ? oneDayRoute.getState() : null),
    openYearbook: async (opts = {}) => { const yb = await ensureYearbookCtrl(); yb.open(opts); return yb.getState(); },
    closeYearbook: () => (yearbookCtrl ? yearbookCtrl.close() : false),
    getYearbookState: () => (yearbookCtrl ? yearbookCtrl.getState() : null),
  });

  // 绑定 v46 新增按钮与昼夜时刻控制
  document.querySelectorAll('#weatherBar .time-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (camCtrl.mode === 'tour') tourManualWeatherOverride = true;
      timeCycle.setSlot(btn.dataset.timeSlot);
      setStatusHint(`${timeCycle.getState().clock} ${timeCycle.getState().label} · ${timeCycle.getState().desc}`);
      const wp = document.getElementById('weatherPicker');
      if (wp) wp.classList.remove('open');
    });
  });
  const btnAutoDayCycle = document.getElementById('btnAutoDayCycle');
  if (btnAutoDayCycle) {
    btnAutoDayCycle.addEventListener('click', (e) => {
      e.stopPropagation();
      timeCycle.setAutoCycle(!timeCycle.getState().autoCycle);
      setStatusHint(timeCycle.getState().autoCycle ? '已开启昼夜循环：清晨薄雾 → 早八 → 正午 → 球场 → 黄昏 → 山城夜景' : '已暂停自动昼夜循环');
    });
  }
  const btnWeekendToggle = document.getElementById('btnWeekendToggle');
  if (btnWeekendToggle) {
    btnWeekendToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      timeCycle.setWeekend(!timeCycle.getState().isWeekend);
      setStatusHint(timeCycle.getState().isWeekend ? '已切换至周末校园：南坡、沫若湖与球场更热闹' : '已切换至平日校园：早八好汉坡与食堂按课表运转');
    });
  }
  const bindMoreAction = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => {
      const mw = document.getElementById('headerMoreWrap');
      if (mw) mw.classList.remove('open');
      fn();
    });
  };
  bindMoreAction('btnCohortShare', () => alumniFeatures.openCohortModal());
  bindMoreAction('btnArchiveModal', () => archiveNanpo.openArchiveModal('terrain'));
  bindMoreAction('footerArchiveBtn', () => archiveNanpo.openArchiveModal('terrain'));
  bindMoreAction('btnNanpoFood', () => { ui.switchView('campus'); ui.openDrawer('nanpo_food'); });
  bindMoreAction('btnSnackShopHeader', () => { ui.switchView('campus'); snackShop.openModal('all'); });
  bindMoreAction('btnMemoryMap', () => { ui.switchView('campus'); ui.openDrawer('memory_map'); });
  bindMoreAction('btnGradFilm', () => { ui.switchView('campus'); alumniFeatures.openFilmModal(); });

  createPostcardModal();
  createAboutModal();

  const galCntEl = document.querySelector('.main-tab[data-view="gallery"] .tab-cnt');
  if (galCntEl) galCntEl.textContent = String(ui.visiblePhotos.length);

  // 漫步角色条 + 视角切换 + 快捷地标绑定
  const roleStrip = document.getElementById('walkRoleStrip');
  const rolePicker = document.getElementById('walkRoleChoice');
  const genderButtons = roleStrip.querySelectorAll('[data-gender]');
  function chooseRole(index) {
    const gender = index % 2;
    walkAvatar.setRole(WALK_ROLES[index].id);
    genderButtons.forEach((btn,i) => btn.setAttribute('aria-pressed', String(i === gender)));
    rolePicker.replaceChildren();
    for (let i = gender; i < WALK_ROLES.length; i += 2) {
      const role = WALK_ROLES[i];
      rolePicker.add(new Option(role.name, String(i), false, index === i));
    }
    if (multiplayerSystem && multiplayerSystem.status === 'online') multiplayerSystem.setProfile({});
  }
  genderButtons.forEach((btn,i) => btn.addEventListener('click', () => {
    const pair = Math.floor(Number(rolePicker.value) / 2);
    chooseRole(pair * 2 + i);
  }));
  rolePicker.addEventListener('change', () => {
    chooseRole(Number(rolePicker.value));
    rolePicker.blur(); // 将 WASD、空格和 C 键交还给漫步控制器
  });
  chooseRole(0);
  const walkViewToggleBtn = document.getElementById('walkViewToggleBtn');
  const toggleWalkView = () => {
    const next = camCtrl.walkViewMode === 'third' ? 'first' : 'third';
    camCtrl.setWalkViewMode(next);
    if (walkViewToggleBtn) walkViewToggleBtn.innerHTML = next === 'third' ? '👁 肩后<span class="wa-sub-txt">视角</span>' : '👁 第一<span class="wa-sub-txt">视角</span>';
  };
  if (walkViewToggleBtn) walkViewToggleBtn.addEventListener('click', toggleWalkView);
  const walkParkourBtn = document.getElementById('walkParkourBtn');
  if (walkParkourBtn) walkParkourBtn.addEventListener('click', () => ui.openDrawer('parkour', walkParkourBtn));
  const walkQuestQuickBtn = document.getElementById('walkQuestQuickBtn');
  if (walkQuestQuickBtn) walkQuestQuickBtn.addEventListener('click', () => ui.openDrawer('quests', walkQuestQuickBtn));
  const walkExitBtn = document.getElementById('walkExitBtn');
  if (walkExitBtn) walkExitBtn.addEventListener('click', () => switchMode('overview'));

  const WALK_SPOT_MAP = {
    nanpo:     { x: 532.16, z: 261.5, yaw: -0.218 },
    west_gate: { x: 7, z: -26, yaw: -.55 },
    lake:      { x: 141.0, z: -83.0, yaw: -0.82 },
    library:   { x: 703.5, z: -51, yaw: 0 },
    t1:        { x: 797, z: -215, yaw: 1.08 },
    track:     { x: 800.0, z: 158.0, yaw: -1.42 },
    east_gate: { x: 992.0, z: 31.5, yaw: -2.42 },
  };
  document.querySelectorAll('#walkSpots [data-wspot]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sp = WALK_SPOT_MAP[btn.dataset.wspot];
      if (!sp) return;
      if (camCtrl.mode !== 'walk') switchMode('walk');
      camCtrl.teleportTo(sp.x, sp.z, sp.yaw);
      if (parkourSystem && returnBook?.coins) parkourSystem.ensureNearby(camCtrl.walkPos, camCtrl.walkYaw);
      if(btn.dataset.wspot==='nanpo'){
        // 保留初次漫步的街口出生点，快捷键直接来到小店上方的平路观察起坡。
        camCtrl.pitch=camCtrl.pitchTarget=0;
      }
    });
  });

  // 归位、双年代胶囊、前后导览与拍照明信片绑定
  const btnReset = document.getElementById('btnReset');
  if (btnReset) {
    btnReset.addEventListener('click', () => {
      const ov = (bp.camPresets && bp.camPresets.overview2026) || { pos: [-190, 285, 420], target: [330, 12, -55], fov: 42 };
      camCtrl.setPresetView(ov.pos, ov.target, ov.fov || 42);
      syncModeUI();
    });
  }
  document.querySelectorAll('.era-btn').forEach(btn => {
    btn.addEventListener('click', () => applyEra(btn.dataset.era));
  });
  const btnSnap3d = document.getElementById('btnSnap3d');
  if (btnSnap3d) btnSnap3d.addEventListener('click', () => openPostcard({ template: 'current3d' }));
  const tourPrev = document.getElementById('tourPrev');
  const tourNext = document.getElementById('tourNext');
  if (tourPrev) tourPrev.addEventListener('click', () => { camCtrl.jumpToTourStop((camCtrl.tourIndex || 0) - 1); syncModeUI(); });
  if (tourNext) tourNext.addEventListener('click', () => { camCtrl.jumpToTourStop((camCtrl.tourIndex || 0) + 1); syncModeUI(); });

  for (const id of ['sideDrawer']) {
    const el = document.getElementById(id);
    if (el && el.parentElement !== document.body) document.body.appendChild(el);
  }

  // ---------------- 顶栏功能按钮绑定 ----------------
  const btnLabels = document.getElementById('btnLabels');
  if (btnLabels) {
    btnLabels.addEventListener('click', () => {
      landmarks.setLabelsVisible(!landmarks.labelsVisible);
      btnLabels.classList.toggle('active', landmarks.labelsVisible);
    });
  }
  const btnPostcard = document.getElementById('btnPostcard');
  if (btnPostcard) btnPostcard.addEventListener('click', () => openPostcard());
  const footerDisclaimerBtn = document.getElementById('footerDisclaimerBtn');
  if (footerDisclaimerBtn) footerDisclaimerBtn.addEventListener('click', () => openAboutModal({ focusDisclaimer: true }));

  // #btnAbout 打开导览说明（位于 feature-group 内，避免被抽屉逻辑覆盖在捕获阶段处理）
  const btnAbout = document.getElementById('btnAbout');
  if (btnAbout) {
    btnAbout.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      lastTriggerBtn = btnAbout;
      if (ui.activePanel) ui.closeDrawer();
      if (document.getElementById('aboutModal').classList.contains('hidden')) openAboutModal();
      else closeModal('aboutModal');
    }, true);
  }

  // ---------------- 室内底栏按钮与顶部选择器 ----------------
  document.getElementById('eraSelect').addEventListener('change', (e) => applyEra(e.target.value));
  const weatherTriggerBtn = document.getElementById('weatherTriggerBtn');
  const closeWeatherPicker = () => {
    if (!weatherPickerEl || !weatherTriggerBtn) return;
    weatherPickerEl.classList.remove('open');
    weatherTriggerBtn.setAttribute('aria-expanded', 'false');
  };
  if (weatherTriggerBtn && weatherPickerEl) {
    weatherTriggerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !weatherPickerEl.classList.contains('open');
      weatherPickerEl.classList.toggle('open', willOpen);
      weatherTriggerBtn.setAttribute('aria-expanded', String(willOpen));
    });
    document.addEventListener('pointerdown', (e) => {
      if (weatherPickerEl.classList.contains('open') && !weatherPickerEl.contains(e.target)) closeWeatherPicker();
    }, true);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && weatherPickerEl.classList.contains('open')) closeWeatherPicker();
    });
  }
  document.querySelectorAll('#weatherBar .wx-btn').forEach(b => {
    b.addEventListener('click', () => {
      if (camCtrl.mode === 'tour') tourManualWeatherOverride = true;
      applyWeather(b.dataset.weather);
      closeWeatherPicker();
    });
  });
  const ibExit = document.getElementById('ibExitBtn');
  if (ibExit) ibExit.addEventListener('click', () => readWalk?.inside?readWalk.returnDoor():exitInterior());
  const ibBasisInfoBtn = document.getElementById('ibBasisInfoBtn');
  if (ibBasisInfoBtn) ibBasisInfoBtn.addEventListener('click', () => openInteriorBasisModal());
  const ibDorm = document.getElementById('ibDormEraBtn');
  if (ibDorm) ibDorm.addEventListener('click', () => {
    const next = interiors.dormEra === '2014' ? '2026' : '2014';
    document.getElementById('eraSelect').value = next;
    applyEra(next);
  });
  const ibTour = document.getElementById('ibTourBtn');
  if (ibTour) ibTour.addEventListener('click', () => {
    if(readWalk?.inside)return readWalk.view();
    interiors.autoTour = !interiors.autoTour;
    updateInteriorBarText();
  });

  window.addEventListener('keydown', (e) => {
    if (returnBook?.dialog.open) return;
    const tag = (e.target && e.target.tagName) || '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (!typing && e.code === 'KeyE' && interiors.current === null && interiorApproachTarget && camCtrl.mode === 'walk') {
      enterInterior(interiorApproachTarget.interiorId);
    }
    if (!typing && e.code === 'KeyV' && camCtrl.mode === 'walk' && !interiors.current) {
      toggleWalkView();
    }
    if (!typing && e.code === 'KeyC' && camCtrl.mode === 'walk' && !interiors.current) {
      const idx = WALK_ROLES.findIndex(r => r.id === walkAvatar.roleId);
      chooseRole((idx + 1) % WALK_ROLES.length);
    }
    if (!typing && e.code === 'KeyQ' && !interiors.current) {
      ui.openDrawer('quests');
    }
    if (e.code === 'Escape') {
      closeModal('postcardModal');
      closeModal('aboutModal');
      closeModal('contributeModal');
      archiveNanpo?.closeArchiveModal();
      alumniFeatures?.closeCohortModal();
      alumniFeatures?.stopFilm(false);
    }
  });

  const wideBtn = document.getElementById('btnWide');
  const compact = window.matchMedia('(max-width: 860px), (max-height: 500px)');
  function setWide(on) {
    document.body.classList.toggle('campus-wide', on);
    wideBtn.setAttribute('aria-pressed', String(on));
    wideBtn.title = on ? '退出宽屏沉浸' : '切换宽屏沉浸视口';
    window.scrollTo(0, 0);
    resizeStage();
  }
  wideBtn.addEventListener('click', () => setWide(!document.body.classList.contains('campus-wide')));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.body.classList.contains('campus-wide') && !ui.activePanel) setWide(false);
  });
  const routeBar = document.getElementById('routeBar');
  const routeTitle = document.getElementById('routeTitle');
  document.getElementById('routeExit').addEventListener('click', () => camCtrl.stopStoryRoute());
  let shownRoute = null;
  function syncRouteBar(route) {
    if (shownRoute === route) return;
    shownRoute = route;
    routeBar.hidden = !route;
    routeTitle.textContent = route?.name || '金线导览';
    btnLabels.disabled = !!route;
    btnLabels.classList.toggle('active', !route && landmarks.labelsVisible);
    btnLabels.title = route ? '金线导览期间暂时收起地标' : '显示或隐藏地标铭牌';
    syncModeUI();
  }

  // 按工具栏实际高度给舞台留出空间，旋转屏幕、切换全景和宽景时同步相机比例。
  function resizeStage() {
    if (!stageEl.clientWidth) return;
    if (compact.matches || panoViewer.active) {
      const top = stageEl.getBoundingClientRect().top + window.scrollY;
      const height = Math.max(168, Math.floor(window.innerHeight - top - 8));
      stageEl.style.height = height + 'px';
    } else stageEl.style.removeProperty('height');
    const sz = getStageSize();
    camera.aspect = sz.w / sz.h;
    const ov=bp.camPresets.overview2026;
    if(camCtrl.mode==='overview' && !interiors.current && !panoViewer.active &&
       camCtrl.isHomeView())
      camCtrl.setPresetView(ov.pos,ov.target,ov.fov);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(sz.w, sz.h, false);
    if (panoViewer.active) {
      panoViewer.camera.aspect = sz.w / sz.h;
      panoViewer.camera.updateProjectionMatrix();
    }
  }
  window.addEventListener('resize', resizeStage);
  const layoutObserver = new ResizeObserver(resizeStage);
  for (const el of document.querySelectorAll('#topBar, .campus-head, #subBar, #view-campus .campus-frame')) {
    layoutObserver.observe(el);
  }
  resizeStage();

  // ---------------- WebGL 上下文丢失与恢复 ----------------
  const contextState = { lostCount: 0, restoredCount: 0, isLost: false };
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextState.lostCount++;
    contextState.isLost = true;
    ctxToast.textContent = '3D 画面暂时中断，正在为您恢复校园场景…';
    ctxToast.classList.remove('hidden');
  }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    contextState.restoredCount++;
    contextState.isLost = false;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.needsUpdate = true;
    try { renderer.render(scene, camera); } catch (err) { window.__runtimeErrors.push({ type: 'post_restore_render', message: String(err) }); }
    ctxToast.textContent = '校园场景已恢复';
    setTimeout(() => { if (!contextState.isLost) ctxToast.classList.add('hidden'); }, 700);
  }, false);

  async function testContextLostRestore() {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) return { supported: false, passed: false };
    const beforeLost = contextState.lostCount, beforeRestored = contextState.restoredCount;
    ext.loseContext();
    await sleep(450);
    const toastVisibleDuringLoss = !ctxToast.classList.contains('hidden');
    const lostFlagDuring = gl.isContextLost();
    ext.restoreContext();
    for (let i = 0; i < 25 && contextState.restoredCount === beforeRestored; i++) {
      await sleep(100);
    }
    await sleep(900);
    renderer.render(scene, camera);
    return {
      supported: true,
      lostEventsDelta: contextState.lostCount - beforeLost,
      restoredEventsDelta: contextState.restoredCount - beforeRestored,
      toastVisibleDuringLoss,
      contextLostFlagDuring: lostFlagDuring,
      contextRestoredFlagAfter: !gl.isContextLost(),
      toastHiddenAfterRecovery: ctxToast.classList.contains('hidden'),
      texturesAfterRestore: renderer.info.memory.textures,
      passed: (contextState.lostCount > beforeLost) && (contextState.restoredCount > beforeRestored) && toastVisibleDuringLoss && !gl.isContextLost() && ctxToast.classList.contains('hidden'),
    };
  }

  // ---------------- 热门动漫主角校园彩蛋（v44：23 位精雕角色 + 篮球/网球实战，严格按需懒加载、0 新增纹理、冷启 0 开销） ----------------
  let animeCameos = null;
  let animeCameosPromise = null;
  function ensureAnimeCameos() {
    if (animeCameos) return Promise.resolve(animeCameos);
    if (!animeCameosPromise) {
      animeCameosPromise = import('./anime-cameos.js?v=50').then(({ CdutetcAnimeCameos }) => {
        animeCameos = new CdutetcAnimeCameos({
          worldRoot,
          bundle,
          initialEnabled: returnBook ? !!returnBook.getChildhoodState().fantasy : true,
          isBlocked: (x, z, pad = 0.32) => campus.blocksWalk(x, z, pad),
          groundYAt: (x, z) => camCtrl.getWalkSurfaceY(x, z),
          getWeather: () => currentWeather,
          cullDist: mobile ? 115 : 155,
          highAltCutoff: 170,
        });
        return animeCameos;
      }).catch((err) => {
        animeCameosPromise = null;
        console.warn('ANIME_CAMEOS_LOAD_FAILED', err);
        return null;
      });
    }
    return animeCameosPromise;
  }
  function setAnimeEnabled(on) {
    if (animeCameos) animeCameos.setEnabled(!!on);
  }
  function getAnimeCameosInstance() {
    return animeCameos;
  }

  // ---------------- 初始机位与首屏（默认进入 2011–2014 昔日母校记忆，顶栏可自助切换至 2026 今日母校） ----------------
  returnBook = installReturnBook({
    camCtrl, worldRoot, ui, campus, guideSystem, markerRoot, switchMode, applyEra, applyWeather,
    atmosphere, scene, sun, hemi, renderer, camera, parkourSystem, setPureView, groundAt, openPostcard,
    weather: () => currentWeather,
    ensureAnimeCameos,
    setAnimeEnabled,
    getAnimeCameos: getAnimeCameosInstance,
  });
  applyWeather('summer');
  applyEra('2014');
  const preset0 = (bp.camPresets && (bp.camPresets.overview2026 || Object.values(bp.camPresets)[0])) || { pos: [-175, 335, 520], target: [560, 18, -70], fov: 40 };
  camCtrl.setPresetView(preset0.pos, preset0.target, preset0.fov || 42);
  landmarks.update(camera, 0.016, { uiMode: 'overview' });
  if (mobile && minimapEl) minimapEl.classList.add('collapsed');
  syncModeUI();
  renderer.render(scene, camera);
  const mask = document.getElementById('loadingMask');
  // 保留原有地标、照片与同届直达链接。普通入口在全景初次绘制后开始导览。
  const hasPhotoDeepLink = location.hash.startsWith('#photo=');
  const hasCohortDeepLink = new URLSearchParams(location.search).has('cohort') || new URLSearchParams(location.search).has('year') || location.hash.startsWith('#cohort=');
  const autoTour = !hasPhotoDeepLink && !hasCohortDeepLink && !['#nanpo','#walk-library','#moruo',...returnBook.hashes].includes(location.hash) && kp.tourStops.length > 0;
  if (autoTour) switchMode('tour');
  if (hasCohortDeepLink && alumniFeatures) alumniFeatures.checkCohortDeepLink();
  if (mask) { mask.classList.add('hidden'); mask.style.display = 'none'; }

  // ---------------- 主循环 ----------------
  let lastT = performance.now(), elapsed = 0, frameCounter = 0;
  let uiSyncAccum = 0, mmAccum = 0, nearAccum = 0, fpsAccumT = 0, fpsAccumN = 0;
  const lifeRefXZ = { x: 0, z: 0 };

  function isEffectiveVisible(obj) {
    let p = obj;
    while (p) { if (!p.visible) return false; p = p.parent; }
    return true;
  }

  readWalk=libraryWalk({camCtrl,interiors,walkAvatar,worldRoot,camera,campus,ui,enterInterior,exitInterior,syncModeUI,updateInteriorBarText,switchMode});
  const buildingLOD=installBuildingLOD({campus,camera,bundle,worldRoot,isMobile:mobile});
  const libraryLOD=buildingLOD.libraryLOD;
  function animate(now) {
    requestAnimationFrame(animate);
    if (document.hidden) { lastT = now; return; }
    const rawDt = Math.max(0.001, (now - lastT) / 1000);
    const dt = Math.min(0.1, rawDt);
    lastT = now;
    elapsed += dt;
    frameCounter++;
    fpsAccumT += rawDt; fpsAccumN++;
    if (fpsAccumT >= 0.5) {
      qualityCtrl.sampleFps(fpsAccumN / fpsAccumT);
      fpsAccumT = 0; fpsAccumN = 0;
    }

    const takingStep=readWalk.update(dt);
    const returning = camCtrl.mode === 'walk' && !interiors.current && !panoViewer.active && ui.activeView === 'campus';
    returnBook.update(returning, elapsed, currentWeather, pureViewActive);
    if (ui.activeView && ui.activeView !== 'campus') return;

    if (panoViewer.active) {
      panoViewer.update(dt);
      panoViewer.render();
      return;
    }

    if (interiors.current) {
      if(!takingStep&&!readWalk.inside)interiors.update(dt);
      uiSyncAccum+=dt;if(uiSyncAccum>.18){uiSyncAccum=0;updateStatusBarText();}
      window.__activeCamera = camera;
      renderer.render(scene, camera);
      return;
    }

    if (!returnBook.dialog.open && !returnBook.isCameraLocked() && !takingStep && !(oneDayRoute && oneDayRoute.isActive()) && !(immersiveRouteGuide && immersiveRouteGuide.isActive()) && !(alumniFeatures && alumniFeatures.isFilmPlaying()) && !(camCtrl.mode === 'tour' && (ui.activePanel || !window.__SCENE_READY))) camCtrl.update(dt);
    if (oneDayRoute && oneDayRoute.isActive()) oneDayRoute.update(dt);
    if (immersiveRouteGuide && immersiveRouteGuide.isActive()) immersiveRouteGuide.update(dt);
    if (alumniFeatures && alumniFeatures.isFilmPlaying()) alumniFeatures.updateFilm(dt);
    if (timeCycle) timeCycle.update(dt);
    if (realismDetails) realismDetails.update(dt, elapsed, camera.position.y);
    if (dormLaundry) dormLaundry.updateWeather(currentWeather, camera.position.y);
    if (camCtrl.mode === 'tour') {
      const completed = camCtrl.tourIndex;
      const t = camCtrl.tourTimer + (camCtrl.tourPhase === 'dwell' ? camCtrl.tourTransDur : 0);
      const fraction = (completed + t / (camCtrl.tourTransDur + camCtrl.tourDwellDur)) / camCtrl.tourStops.length;
      tourFill.style.transform = 'scaleX(' + fraction + ')';
    }
    buildingLOD.update();
    // 拉高时收紧深度范围，避免高空看见相差数厘米的铺装和草地交替闪烁。
    const near=camCtrl.mode==='overview' && camera.position.y>170 ? 5 : .4;
    if(camera.near!==near){ camera.near=near; camera.updateProjectionMatrix(); }
    atmosphere.update(dt);
    if (terrain.climate && terrain.climate.uWind) terrain.climate.uWind.value = elapsed;
    if (typeof terrain.update === 'function') terrain.update(elapsed);
    syncRouteBar(camCtrl.routeFollow);
    const routeActiveNow = Boolean(camCtrl.routeFollow || (immersiveRouteGuide && immersiveRouteGuide.isActive()) || (alumniFeatures && alumniFeatures.isFilmPlaying()));
    if (guideSystem) guideSystem.setRouteOverlayHidden(routeActiveNow);
    landmarks.update(camera, dt, { uiMode: routeActiveNow ? 'route' : camCtrl.mode });
    life.modeIsWalk = (camCtrl.mode === 'walk');
    lifeRefXZ.x = camCtrl.walkPos.x; lifeRefXZ.z = camCtrl.walkPos.z;
    life.update(dt, elapsed, lifeRefXZ, camera.position);
    const fantasyOn = returnBook ? !!returnBook.getChildhoodState().fantasy : true;
    if (fantasyOn && window.__SCENE_READY && !animeCameos && !animeCameosPromise && (camCtrl.mode === 'walk' || camera.position.y < 165)) {
      ensureAnimeCameos();
    }
    if (animeCameos) {
      if (animeCameos.enabled !== fantasyOn) animeCameos.setEnabled(fantasyOn);
      if (fantasyOn) animeCameos.update(dt, elapsed, camCtrl.mode === 'walk' ? lifeRefXZ : camera.position, camera.position);
    }
    campus.updateWeatherParticles(dt, camera.position);
    const inWalkNow = camCtrl.mode === 'walk' && !interiors.current && !panoViewer.active;
    if (inWalkNow) updateShadowFrustum(false);
    if (guideSystem) {
      const blocking = pureViewActive || returnBook.dialog.open || !!ui.activePanel || !modeNotice.hidden || !!camCtrl.orbit || !!(multiplayerUI && multiplayerUI.isOpen);
      guideSystem.update(camera, dt, elapsed, camCtrl.walkPos, inWalkNow, npcBubbleEl, blocking);
    }
    if (parkourSystem) {
      parkourSystem.setVisible(inWalkNow && !!returnBook?.coins && !pureViewActive);
      if (inWalkNow && returnBook?.coins && !pureViewActive) parkourSystem.update(dt, camCtrl.walkPos, camCtrl.walkJump.y || 0, camCtrl.walkEyeHeight);
    }
    if (multiplayerSystem) {
      multiplayerSystem.update(dt, inWalkNow);
    }
    if (ui.dmEnabled !== false) ui.updateDanmu(dt);

    if (currentWeather === 'storm') {
      const flash = .42*Math.exp(-10*(elapsed%13.7));
      sun.intensity = WEATHER_STYLE.storm.sunI + flash;
    }

    if (qualityCtrl.allowLakeRefl && (frameCounter % qualityCtrl.lakeSkip === 0)) {
      updateLake(renderer,scene,camera,currentWeather+campus.era);
    }
    renderer.render(scene, camera);

    uiSyncAccum += dt;
    if (uiSyncAccum >= 0.15) {
      uiSyncAccum = 0;
      syncModeUI();
      updateStatusBarText();
    }
    mmAccum += dt;
    if (mmAccum >= 0.25) {
      mmAccum = 0;
      if (minimapEl && !minimapEl.classList.contains('hidden')) ui.drawMinimap(camera, camCtrl.walkPos, camCtrl.mode, camCtrl.controls.target);
    }
    nearAccum += dt;
    if (nearAccum >= 0.3) {
      nearAccum = 0;
      handleProximityInteractions();
      const sPos = camCtrl.mode === 'walk' ? camCtrl.walkPos : camera.position;
      soundscape.update(sPos.x, sPos.z, {
        weather: currentWeather,
        timeSlot: timeCycle ? timeCycle.getState().slotId : 'noon',
        indoor: !!interiors.current,
      });
      snackShop.updateProximity(camCtrl.walkPos.x, camCtrl.walkPos.z, inWalkNow, pureViewActive);
      if (multiplayerUI && multiplayerUI.isOpen && multiplayerSystem && multiplayerSystem.status === 'online') {
        multiplayerUI.render(multiplayerSystem.getSnapshot());
      }
    }
  }

  function handleProximityInteractions() {
    const inWalk = camCtrl.mode === 'walk' && !interiors.current && !panoViewer.active && !ui.activePanel && !ui.dmExpanded && !pureViewActive && !returnBook.dialog.open;
    const tip = document.getElementById('interiorApproachTip');
    if (!inWalk) {
      if (tip) tip.classList.add('hidden');
      npcBubbleEl.classList.add('hidden');
      interiorApproachTarget = null;
      return;
    }
    const px = camCtrl.walkPos.x, pz = camCtrl.walkPos.z;
    // 红章自动解锁
    for (const s of kp.stamps) {
      const r = s.triggerRadiusM || 5;
      if (Math.hypot(px - s.x, pz - s.z) <= r) {
        if (!ui.unlockedStamps.has(s.id)) ui.unlockStamp(s.id);
      }
    }
    // 室内触发环提示
    let bestIt = null, bestD = Infinity;
    for (const it of kp.interiorTriggers) {
      if(it.interiorId==='int_library' || (it.interiorId==='int_auditorium' && campus.era==='2014'))continue;
      const d = Math.hypot(px - it.x, pz - it.z);
      const rr = Math.min(it.triggerRadiusM || 6, 9);
      if (d <= rr && d < bestD) { bestIt = it; bestD = d; }
    }
    interiorApproachTarget = bestIt;
    if (bestIt) {
      tip.textContent = `! 步入「${bestIt.name}」(E)`;
      tip.classList.remove('hidden');
      const st = document.getElementById('stage');
      const sr = st ? st.getBoundingClientRect() : null;
      const w = tip.offsetWidth || 180;
      const leftPx = sr ? Math.max(10, sr.right - w - 12) : Math.max(10, window.innerWidth - w - 12);
      const topPx = sr ? Math.round(sr.bottom - 166) : Math.round(window.innerHeight - 180);
      tip.style.left = Math.round(leftPx) + 'px';
      tip.style.right = 'auto';
      tip.style.top = Math.max(76, topPx) + 'px';
    } else {
      tip.classList.add('hidden');
    }
  }

  // ---------------- 全量空间/文案/功能自检 ----------------
  window.__verifyScene = function verifyScene(opts = {}) {
    const saveWeather = currentWeather;
    const saveEra = String(document.getElementById('eraSelect').value || '2014');
    const saveCamPos = camera.position.toArray();
    const saveTarget = camCtrl.controls.target.toArray();
    const saveFov = camera.fov;
    const saveMode = camCtrl.mode;
    const saveLabels = landmarks.labelsVisible;

    // 1. 建筑、树木路灯、树冠 NaN 审计、标线、台阶、工地与环卫动态审计
    const buildings = campus.auditBuildingPads();
    const treesAndLamps = campus.auditTreesAndLamps();
    const treeCanopies = campus.auditTreeCanopies();
    const roadMarkings = campus.verifyRoadMarkings();
    const stairs = campus.auditStairSteps();
    const constructionSite = landmarks.auditConstruction();
    const sanitation = life.auditSanitation();

    // 2. 门斗实心落地与门斗区域路面穿模
    const nonExemptBuildings = bundle.buildings.filter(b => !EXEMPT_CATS.has(b.cat) && !['gate','monument'].includes(b.cat));
    const gates = bundle.buildings.filter(b => b.cat === 'gate');
    const portalsClear = gates.length === 3 && gates.every(b => !terrain.pointInBuildingOBB(b.x,b.z,true) && !campus.blocksWalk(b.x,b.z) && !campus.pointInVestibuleOBB(b.x,b.z));
    const stone = bundle.buildings.find(b => b.cat === 'monument');
    const stoneSolid = !!stone && terrain.pointInBuildingOBB(stone.x,stone.z,true) === stone;
    let solidVestibuleCount = 0;
    for (const b of nonExemptBuildings) {
      const g = campus.buildingGroups && campus.buildingGroups.get(b.id);
      if (g && g.children && g.children.some(ch => ch.userData && ch.userData.isSolidDoorVestibule === true)) solidVestibuleCount++;
    }
    // 门斗下踏步基面与门斗正前方门洞框底无地下穿插：检查门斗入口门外 1.5m 处台阶顶不低于中心地面，且门斗三边包柱不侵入道路标高上方空域
    const vestibuleObbCount = (campus.vestibuleBoxes2D || []).length;
    const capCount = (kp.doorVestibuleCapsV2 || []).length;

    // 3. 互动点位（NPC / 红章 / 室内触发点）
    let houseOBBHits = 0, all157OBBHits = 0, waterHits = 0, markerFloating = 0;
    const interactivesDetail = [];
    for (const [grp, arr] of [['npcs', kp.npcs], ['stamps', kp.stamps], ['interiorTriggers', kp.interiorTriggers]]) {
      for (const p of arr) {
        const houseHit = !!terrain.pointInBuildingOBB(p.x, p.z, true);
        const anyHit = !!terrain.pointInBuildingOBB(p.x, p.z, false);
        const watHit = !!terrain.isWater(p.x, p.z);
        const g = groundAt(p.x, p.z);
        // 与 setInst 实际矩阵完全一致的实体接地底标高：印章底座 (g-0.08, h=0.44)→底 g-0.30；NPC 腿部 (g+0.36, h=0.84)→底 g-0.06；触发圆球 (g+0.11, d=0.34)→底 g-0.06
        const actualBottomY = grp === 'stamps' ? (g - 0.30) : (grp === 'npcs' ? (g + 0.36 - 0.42) : (g + 0.11 - 0.17));
        const bottomEmbed = g - actualBottomY;
        const supportSurfaceY = g;
        if (houseHit) houseOBBHits++;
        if (anyHit) all157OBBHits++;
        if (watHit) waterHits++;
        if (bottomEmbed < 0.04 || Math.abs(p.y - supportSurfaceY) > 0.03) markerFloating++;
        interactivesDetail.push({
          group: grp, id: p.id, x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)),
          houseHit, anyHit, watHit, bottomEmbedM: Number(bottomEmbed.toFixed(3)),
          supportSurfaceY: Number(supportSurfaceY.toFixed(3)), terrainMeshY: Number(terrain.sampleTerrainMeshY(p.x, p.z).toFixed(3)),
          onElevatedPavingOrRoad: Number((supportSurfaceY - terrain.sampleTerrainMeshY(p.x, p.z)).toFixed(3)),
        });
      }
    }

    // 4. 地标自检与新增灌木按地形采样复核
    const lmVerify = landmarks.verify();
    let shrubSampleMismatch = 0;
    for (const s of (landmarks.shrubAudit || [])) {
      const liveG = groundAt(s.x, s.z);
      // 当前地面与建植时记录地面偏差须 ≤0.05m，证明现算而非手写固定高度
      if (Math.abs(liveG - s.groundY) > 0.05) shrubSampleMismatch++;
    }

    // 5. 四条故事金线非豁免建筑与水面命中（抽稀审计 + 2m 密集插值复核）
    const goldAudit = campus.goldRouteAudit || [];
    let goldOBBHits = 0, goldWaterHits = 0;
    for (const ga of goldAudit) { goldOBBHits += (ga.nonExemptOBBHits || 0); goldWaterHits += (ga.waterHits || 0); }
    let denseOBBHits = 0, denseWaterHits = 0, denseChecked = 0;
    let ribbonHoverMin = Infinity, ribbonHoverMax = -Infinity, ribbonVertSamples = 0;
    for (const rg of Object.values(campus.routeGroups || {})) {
      if (!rg || !rg.group || !rg.group.children.length) continue;
      const pa = rg.group.children[0].geometry.attributes.position;
      for (let i = 0; i < pa.count; i += 3) {
        const vx = pa.getX(i), vy = pa.getY(i), vz = pa.getZ(i);
        const hv = vy - campus.surfaceYAt(vx, vz);
        if (hv < ribbonHoverMin) ribbonHoverMin = hv;
        if (hv > ribbonHoverMax) ribbonHoverMax = hv;
        ribbonVertSamples++;
      }
    }
    const srRoutes = (sr && sr.routes) || [];
    for (const r of srRoutes) {
      const pts = r.path && r.path.length ? r.path : (r.points || []);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const ax = a[0], az = a[2], bx = b[0], bz = b[2];
        const ay = a.length > 2 ? a[1] : null, by = b.length > 2 ? b[1] : null;
        const segLen = Math.hypot(bx - ax, bz - az);
        const steps = Math.max(1, Math.ceil(segLen / 2));
        for (let k = 0; k < steps; k++) {
          const t = k / steps;
          const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          denseChecked++;

          const hbR = terrain.pointInBuildingOBB(x, z, true);
          if (hbR && hbR.cat !== 'gate') denseOBBHits++;
          if (terrain.isWater(x, z)) denseWaterHits++;
        }
      }
    }

    // 6. 室内门宽走廊净宽断言
    const measureDoorGeomClearWidth = (s) => {
      const dop = s.doorOpening || {};
      const center = dop.center || [0, 1.1, 0];
      const ySamples = [0.45, 0.95, 1.45].map(h => (s.floorY || 0) + h);
      const zPlane = center[2];
      const halfProbe = Math.max(4, (dop.clearWidthM || 2) * 0.5 + 1.2);
      const walls = (s.walls || []).filter(w => w.kind !== 'floor_slab' && w.kind !== 'ceiling_slab');
      let minClear = Infinity;
      for (const yy of ySamples) {
        const isSolidAt = (xTest) => {
          for (const w of walls) {
            const wx = w.p[0], wy = w.p[1], wz = w.p[2], sx = w.s[0], sy = w.s[1], sz = w.s[2];
            if (Math.abs(xTest - wx) <= sx * 0.5 && Math.abs(yy - wy) <= sy * 0.5 && Math.abs(zPlane - wz) <= sz * 0.5 + 0.04) return true;
          }
          return false;
        };
        const step = 0.02;
        let left = center[0];
        for (let x = center[0]; x >= center[0] - halfProbe; x -= step) { if (isSolidAt(x)) break; left = x; }
        let right = center[0];
        for (let x = center[0]; x <= center[0] + halfProbe; x += step) { if (isSolidAt(x)) break; right = x; }
        minClear = Math.min(minClear, Math.max(0, right - left - step));
      }
      return Number(minClear.toFixed(3));
    };
    const intSpaces = (bundle.interiors3D || []).map(s => {
      const metaW = (s.doorOpening && s.doorOpening.clearWidthM) !== undefined ? s.doorOpening.clearWidthM : (s.doorClearWidthM || 0);
      const geomW = measureDoorGeomClearWidth(s);
      return { id: s.id, doorClearWidthM: metaW, geomDoorClearWidthM: geomW, effectiveDoorClearWidthM: Math.min(metaW, geomW), corridorClearWidthM: s.corridorClearWidthM, clearHeightM: s.clearHeightM };
    });
    const interiorsMeta = {
      count: intSpaces.length,
      spaces: intSpaces,
      allDoorClearWidthGE120: intSpaces.every(x => (x.doorClearWidthM || 0) >= 1.2 && (x.geomDoorClearWidthM || 0) >= 1.2),
      allCorridorClearWidthGE120: intSpaces.every(x => (x.corridorClearWidthM || 0) >= 1.2),
    };
    interiorsMeta.passed = interiorsMeta.count === 6 && interiorsMeta.allDoorClearWidthGE120 && interiorsMeta.allCorridorClearWidthGE120;

    // 7. 操控四向、无跟拍、手机退出漫步 fov=46 收起小地图
    const modeBtns = Array.from(document.querySelectorAll('.mode-btn')).map(b => b.textContent.trim());
    const allBtnTexts = Array.from(document.querySelectorAll('button')).map(b => b.textContent).join(' ');
    const panDir = camCtrl.verifyPanDirections();
    const oldYaw = camCtrl.walkYawTarget, oldPitch = camCtrl.pitchTarget;
    const walkLook = camCtrl.applyWalkLookDelta(30, 20);
    const walkLookOk = Math.abs(walkLook.dYawTarget - (-30 * camCtrl.sens)) < 1e-9 && Math.abs(walkLook.dPitchTarget - (-20 * camCtrl.sens)) < 1e-9;
    camCtrl.walkYawTarget = oldYaw; camCtrl.pitchTarget = oldPitch;
    const portraitExit = camCtrl.applyPostWalkExitViewport(true);
    window.__lastPortraitExitInfo = portraitExit;
    if (minimapEl) minimapEl.classList.remove('collapsed');

    const controlsCheck = {
      modeButtonCount: modeBtns.length, modeButtons: modeBtns,
      exactlyThreeModes: modeBtns.length === 3,
      noFollowCamButton: !allBtnTexts.includes('跟拍'),
      screenSpacePanning: camCtrl.controls.screenSpacePanning,
      panDirections: panDir,
      walkLookFormulaVerified: walkLookOk,
      postWalkExit: portraitExit,
      passed: modeBtns.length === 3 && !allBtnTexts.includes('跟拍') && camCtrl.controls.screenSpacePanning === false && !!panDir.allPassed && walkLookOk && portraitExit.fovAfterExit === 46 && portraitExit.minimapAutoCollapsed === true,
    };

    // 8. 今昔滑块、弹幕、音乐、影集计数、版本号
    const cmp = ui.verifyCompareSlider();
    const dmCheck = ui.verifyDanmuNoOverlap();
    // 清理自检产生的测试弹幕与提示文案
    for (const track of (ui.dmTracks || [])) track.length = 0;
    if (danmuLayerEl) danmuLayerEl.innerHTML = '';
    for (const el of (danmuLayerEl ? Array.from(danmuLayerEl.children) : [])) {
      if (el.textContent && el.textContent.includes('敏感词测试')) el.remove();
    }
    const dmHintEl = document.getElementById('dmHint');
    if (dmHintEl) dmHintEl.textContent = '昵称＋届别徽标双必填 · 文明留言';

    const musicCheck = ui.verifyMusicControls();
    const scriptVersioned = Array.from(document.querySelectorAll('script[src]')).every(s => s.src.includes('v=50'));
    const cssVersioned = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).every(l => l.href.includes('v=50'));
    const firstScreenImgTags = document.querySelectorAll('img').length;
    ui.openDrawer('gallery', document.querySelector('.main-tab[data-view="gallery"]'));
    const galleryOpenImgTags = document.querySelectorAll('img').length;
    const galleryFirstTitle = (ui.visiblePhotos && ui.visiblePhotos[0]) ? cleanText(ui.visiblePhotos[0].t) : '';
    const p0013InGallery = (ui.visiblePhotos || []).some(p => p.id === 'P0013');
    ui.closeDrawer();

    const forbiddenStylesheetRules = [];
    for (const sheet of Array.from(document.styleSheets || [])) {
      let rules = null;
      try { rules = sheet.cssRules; } catch (_) { continue; }
      for (const r of Array.from(rules || [])) {
        if (r.cssText && r.cssText.includes('clip-path')) forbiddenStylesheetRules.push(r.cssText.slice(0, 120));
      }
    }

    const uiAndCache = {
      firstScreenImgTags, galleryOpenImgTags,
      firstScreenImgLE10: firstScreenImgTags <= 10 && galleryOpenImgTags <= 10,
      visiblePhotoCount: (ui.visiblePhotos || []).length,
      p0013Hidden: !p0013InGallery,
      galleryFirstIsWestGate: galleryFirstTitle.includes('西校门') && !galleryFirstTitle.includes('收费站'),
      comparePairCount: (ui.compareItems || []).length,
      compareSlider: cmp,
      compareUsesNativeOverflow: forbiddenStylesheetRules.length === 0,
      danmu: { ...dmCheck, textSizeAdjustOK: String(dmCheck.textSizeAdjust || '').includes('100') },
      music: musicCheck,
      musicEngine: ui.music.engineType,
      allCssJsVersionedV6: scriptVersioned && cssVersioned,
      sideDrawerInBodyFixed: (() => {
        const d = document.getElementById('sideDrawer');
        return { inBody: d.parentElement === document.body, position: getComputedStyle(d).position };
      })(),
    };
    uiAndCache.passed = uiAndCache.firstScreenImgLE10 && uiAndCache.p0013Hidden && uiAndCache.galleryFirstIsWestGate &&
      uiAndCache.visiblePhotoCount >= 300 &&
      uiAndCache.comparePairCount >= 6 && uiAndCache.comparePairCount <= 14 &&
      !!(cmp && (cmp.passed || (cmp.widthStyleChanged && cmp.innerSyncedToStageWidth && !cmp.forbiddenCssPresent))) &&
      uiAndCache.compareUsesNativeOverflow && dmCheck.liveOverlapPairs === 0 && musicCheck.passed &&
      scriptVersioned && cssVersioned && uiAndCache.sideDrawerInBodyFixed.inBody && uiAndCache.sideDrawerInBodyFixed.position === 'fixed';

    // 9. 路人车辆礼让与切年代脱困
    applyEra('2014');
    const life2014Off = life.pedestrians.filter(p => !life.isOnHardenedSurface(p.x, p.z)).length;
    applyEra('2026');
    const life2026Off = life.pedestrians.filter(p => !life.isOnHardenedSurface(p.x, p.z)).length;
    const brakeCheck = life.verifyBrakeBehavior({ x: camCtrl.walkPos.x, z: camCtrl.walkPos.z });
    const lifeCheck = {
      ...brakeCheck,
      offHardenedAfter2014Switch: life2014Off,
      offHardenedAfter2026Switch: life2026Off,
      passed: !!(brakeCheck.passed && brakeCheck.pedestriansOffHardenedCount === 0 && brakeCheck.pedestriansInBuildingOBBCount === 0 && brakeCheck.vehiclesInBuildingOBBCount === 0 && life2014Off === 0 && life2026Off === 0),
    };

    // 10. 五态四季天气与树冠互斥
    const weatherStates = {};
    for (const w of ['spring', 'summer', 'autumn', 'winter', 'storm']) {
      applyWeather(w);
      renderer.render(scene, camera);
      let snowVisible = 0;
      scene.traverse(o => { if (o.userData && o.userData.isSnow && isEffectiveVisible(o)) snowVisible++; });
      const visibleCanopySets = Object.values(campus.canopySets || {}).filter(g => g.visible).length;
      const visibleLakeCanopySets = Object.values(landmarks.lakeSeasonGroups || {}).filter(g => g.visible).length;
      weatherStates[w] = {
        snowVisibleCount: snowVisible,
        visibleCanopySets,
        visibleLakeCanopySets,
        snowOK: w === 'winter' ? snowVisible > 0 : snowVisible === 0,
      };
    }
    const weatherCheck = {
      states: weatherStates,
      passed: Object.values(weatherStates).every(s => s.snowOK && s.visibleCanopySets === 1 && s.visibleLakeCanopySets === 1),
    };
    applyWeather(saveWeather);

    // 11. 年代外观切换与变迁浮标（在 S04 机位实测琥珀浮标 DOM 可见）
    const s04Preset = (bp.camPresets && bp.camPresets.s04Compare) || { pos: [915, 66, 28], target: [954, 23, -76], fov: 40 };
    camCtrl.setPresetView(s04Preset.pos, s04Preset.target, s04Preset.fov || 40);
    landmarks.setLabelsVisible(true);
    applyEra('2014');
    landmarks.update(camera, 0.016, { uiMode: 'overview' });
    const amberEl = landmarks.eraAmberTag;
    const amberRect = amberEl.getBoundingClientRect();
    const seatC2014 = new THREE.Color();
    if (campus.mainStandSeatIM) campus.mainStandSeatIM.getColorAt(0, seatC2014);
    const expected2014 = new THREE.Color((bp.sports && bp.sports.standSeatColor2014) || '#B8A88E');
    const seatDiff2014 = Math.max(Math.abs(seatC2014.r - expected2014.r), Math.abs(seatC2014.g - expected2014.g), Math.abs(seatC2014.b - expected2014.b));
    const tintChanged2014 = (campus.eraTintMaterials || []).some(m => m.userData.baseColorHex && (m.color.getHexString() !== new THREE.Color(m.userData.baseColorHex).getHexString()));
    const era2014Snap = {
      s04BlueRinkVisible: campus.s04Group.visible,
      s04Grass2014Visible: campus.s04Era2014Group.visible,
      banner2014Visible: landmarks.banner2014Group ? landmarks.banner2014Group.visible : null,
      banner2026Visible: landmarks.banner2026Group ? landmarks.banner2026Group.visible : null,
      amberTagVisible: getComputedStyle(amberEl).display !== 'none' && amberRect.width > 10,
      amberTagText: cleanText(amberEl.textContent),
      seatDiffFrom2014Color: Number(seatDiff2014.toFixed(5)),
      tintChangedWarm: tintChanged2014,
    };
    applyEra('2026');
    landmarks.update(camera, 0.016, { uiMode: 'overview' });
    const seatC2026 = new THREE.Color();
    if (campus.mainStandSeatIM) campus.mainStandSeatIM.getColorAt(0, seatC2026);
    const era2026Snap = {
      s04BlueRinkVisible: campus.s04Group.visible,
      s04Grass2014Visible: campus.s04Era2014Group.visible,
      amberTagHidden: getComputedStyle(amberEl).display === 'none',
      banner2014Hidden: landmarks.banner2014Group ? !landmarks.banner2014Group.visible : true,
      seatRestoredDiff: campus.mainStandSeatIM ? Number(Math.max(Math.abs(seatC2026.r - seatC2014.r), Math.abs(seatC2026.g - seatC2014.g), Math.abs(seatC2026.b - seatC2014.b)).toFixed(5)) : 0,
    };
    const eraSwitchCheck = {
      to2014: era2014Snap, to2026: era2026Snap,
      passed: !era2014Snap.s04BlueRinkVisible && era2014Snap.s04Grass2014Visible && era2014Snap.amberTagVisible &&
        era2014Snap.seatDiffFrom2014Color < 0.01 && era2014Snap.tintChangedWarm &&
        era2026Snap.s04BlueRinkVisible && !era2026Snap.s04Grass2014Visible && era2026Snap.amberTagHidden && era2026Snap.seatRestoredDiff > 0.001,
    };

    // 12. 影集勘误详情
    const peSummary = {
      visiblePhotos: (ui.visiblePhotos || []).length,
      hiddenPhotoIds: (photoErrata.hide || []).slice(),
      p0013Hidden: !(ui.visiblePhotos || []).some(p => p.id === 'P0013'),
      p0013InRetitle: !!((photoErrata.retitle || {}).P0013),
      firstFeaturedId: (ui.visiblePhotos || [])[0] ? (ui.visiblePhotos || [])[0].id : null,
      retitledCount: Object.keys(photoErrata.retitle || {}).length,
      comparePairCount: (ui.compareItems || []).length,
      compareItemsForbiddenCount: (ui.compareItems || []).reduce((acc, it) => acc + countForbiddenTerms([it.chip, it.caption, it.note, it.oldLabel, it.newLabel].join(' ')), 0),
    };

    // 13. 内部禁词全 DOM 扫描（基础态 + 各抽屉态 + 弹窗态）
    const domScanResults = {};
    const scanDOM = (label) => {
      const innerText = document.body.innerText || '';
      const textContent = document.body.textContent || '';
      domScanResults[label] = {
        innerTextCount: countForbiddenTerms(innerText),
        textContentCount: countForbiddenTerms(textContent),
        perTermCounts: Object.fromEntries(FORBIDDEN_TERMS.map(w => [w.length + ':' + (FORBIDDEN_TERMS.indexOf(w) + 1), (innerText.split(w).length - 1) + (textContent.split(w).length - 1)])),
      };
    };
    scanDOM('baseState');
    for (const panel of ['gallery', 'compare', 'routes', 'stamps', 'teleport', 'timeline']) {
      ui.openDrawer(panel, document.querySelector(`.feat-btn[data-panel="${panel}"]`));
      if (panel === 'compare') {
        for (let ci = 0; ci < (ui.compareItems || []).length; ci++) {
          ui.cmpPairIndex = ci;
          ui.openDrawer('compare', document.querySelector('.feat-btn[data-panel="compare"]'));
          scanDOM('compare_' + ci);
        }
      } else {
        scanDOM('drawer_' + panel);
      }
      ui.closeDrawer();
    }
    openAboutModal();
    scanDOM('aboutModal');
    closeModal('aboutModal');
    // 明信片在函数返回前同步渲染（文本部分），随后由异步测试再核验完整绘制态
    const pcInfoEl = document.getElementById('postcardModal');
    pcInfoEl.classList.remove('hidden');
    scanDOM('postcardModalDOM');
    pcInfoEl.classList.add('hidden');
    openEraDiffModal((eraDiff.floaters || [])[0]);
    scanDOM('eraDiffModal');
    closeModal('eraDiffModal');
    enterInterior('int_classroom');
    openInteriorBasisModal();
    updateStatusBarText();
    scanDOM('interiorBasisModalAndIndoorBar');
    closeModal('interiorBasisModal');
    exitInterior();

    // 任务 2 与任务 6 交互 UI 实测断言
    const task2And6UI = (() => {
      const res = {};
      const brandSub = document.querySelector('.brand-sub');
      res.brandSubExact = !!(brandSub && brandSub.textContent.trim().includes('乐山肖坝路 222 号'));
      res.eraFloatersCount = (landmarks.eraFloaterItems || []).length;
      // 2014 全景机位实测浮标可见与点击弹窗
      camCtrl.setPresetView(bp.camPresets.overview2026.pos, bp.camPresets.overview2026.target, bp.camPresets.overview2026.fov);
      applyEra('2014');
      landmarks.update(camera, 0.016, { uiMode: 'overview' });
      const visBadges = (landmarks.eraFloaterItems || []).filter(it => it.el.style.display !== 'none');
      res.visible2014AmberFloaters = visBadges.length;
      res.visibleEraAmberTag2014 = getComputedStyle(landmarks.eraAmberTag).display === 'block';
      let clickOk = false;
      if (visBadges.length) {
        visBadges[0].el.click();
        const m = document.getElementById('eraDiffModal');
        if (m && !m.classList.contains('hidden')) {
          const r = m.getBoundingClientRect();
          const img = m.querySelector('img');
          const bodyTxt = (m.innerText || '') + (m.textContent || '');
          clickOk = m.parentElement === document.body && getComputedStyle(m).position === 'fixed' && Number(getComputedStyle(m).zIndex) >= 2000 &&
            bodyTxt.includes('2011–2014') && bodyTxt.includes('2026') && !!img && Boolean(img.getAttribute('src')) &&
            countForbiddenTerms(bodyTxt) === 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
        }
        closeModal('eraDiffModal');
      }
      res.floaterClickModalOK = clickOk;
      applyEra('2026');
      landmarks.update(camera, 0.016, { uiMode: 'overview' });
      res.era2026FloatersAllHidden = (landmarks.eraFloaterItems || []).every(it => it.el.style.display === 'none');

      // 室内 UI 实测
      enterInterior('int_classroom');
      updateStatusBarText();
      const mgHidden = modeGroupEl && modeGroupEl.style.display === 'none';
      const fgHidden = featureGroupEl && featureGroupEl.style.display === 'none';
      const indVis = indoorIndicatorEl && !indoorIndicatorEl.classList.contains('hidden') && indoorIndicatorEl.textContent.includes('室内漫游');
      const stModeOK = (document.getElementById('stMode') || {}).textContent === '🏫 室内漫游';
      const introExpected = cleanText(((cleanCopy.interiors || {}).int_t1 || {}).intro || '');
      const introOK = (document.getElementById('ibBasis') || {}).textContent === introExpected && introExpected.length >= 20;
      res.stCoordIndoorShown = ((document.getElementById('stCoord') || {}).textContent || '').includes('室内位置');
      if (ibBasisInfoBtn) ibBasisInfoBtn.click();
      const ibm = document.getElementById('interiorBasisModal');
      let basisModalOK = false;
      if (ibm && !ibm.classList.contains('hidden')) {
        const r = ibm.getBoundingClientRect();
        const txt = (ibm.innerText || '') + (ibm.textContent || '');
        basisModalOK = ibm.parentElement === document.body && getComputedStyle(ibm).position === 'fixed' && Number(getComputedStyle(ibm).zIndex) >= 2000 &&
          countForbiddenTerms(txt) === 0 && txt.includes('空间小记') && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
      }
      closeModal('interiorBasisModal');
      exitInterior();
      const restored = modeGroupEl && modeGroupEl.style.display !== 'none' && featureGroupEl && featureGroupEl.style.display !== 'none' && !interiors.current && worldRoot.visible === true;
      Object.assign(res, { modeGroupHiddenInInterior: mgHidden, outdoorFeaturesHiddenInInterior: fgHidden, indoorIndicatorVisible: indVis, stModeIndoorOK: stModeOK, naturalIntroInBottomBarOK: introOK, basisButtonFound: !!ibBasisInfoBtn, basisModalOK, restoredOutdoorUIOnExit: restored });
      res.passed = !!(res.brandSubExact && res.eraFloatersCount === 24 && res.visible2014AmberFloaters >= 6 && res.visibleEraAmberTag2014 && clickOk &&
        res.era2026FloatersAllHidden && mgHidden && fgHidden && indVis && stModeOK && introOK && res.stCoordIndoorShown && !!ibBasisInfoBtn && basisModalOK && restored);
      return res;
    })();

    let totalDOMForbidden = 0;
    for (const k of Object.keys(domScanResults)) totalDOMForbidden += domScanResults[k].innerTextCount + domScanResults[k].textContentCount;
    const forbiddenTermsCheck = { totalDOMForbidden, allZero: totalDOMForbidden === 0, scans: domScanResults, passed: totalDOMForbidden === 0 };

    // 14. 性能、内存、纹理与渲染统计（先切回高空总览并同步卸载近景精细 LOD、隐藏跑酷组与高空裁剪行人/彩蛋，再采样总览预算）
    const ovPreset = (bp.camPresets && (bp.camPresets.overview2026 || Object.values(bp.camPresets)[0])) || { pos: [-175, 335, 520], target: [560, 18, -70], fov: 40 };
    if (parkourSystem) parkourSystem.setVisible(false);
    applyEra(saveEra);
    camCtrl.setMode('overview');
    camCtrl.setPresetView(ovPreset.pos, ovPreset.target, ovPreset.fov || 42);
    camera.near = 5;
    camera.updateProjectionMatrix();
    buildingLOD.update();
    life.modeIsWalk = false;
    life.update(0.016, elapsed, camera.position, camera.position);
    if (animeCameos) animeCameos.update(0.016, elapsed, camera.position, camera.position);
    if (returnBook) returnBook.update(false, elapsed, currentWeather, pureViewActive);
    if (realismDetails) realismDetails.update(0.016, elapsed, camera.position.y);
    if (typeof window.gc === 'function') { try { window.gc(); } catch (_) {} }
    renderer.render(scene, camera);
    const rawHeapAfterGcMB = (performance.memory && performance.memory.usedJSHeapSize) ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(2)) : null;
    const perfInfo = {
      jsHeapAfterVerifyGcMB: rawHeapAfterGcMB,
      rendererTriangles: renderer.info.render.triangles,
      rendererDrawCalls: renderer.info.render.calls,
      rendererGeometries: renderer.info.memory.geometries,
      rendererTextures: renderer.info.memory.textures,
      pixelRatio: renderer.getPixelRatio(),
      pixelRatioLE15: renderer.getPixelRatio() <= 1.5,
      textures: renderer.info.memory.textures,
      jsHeapMB: (performance.memory && performance.memory.usedJSHeapSize) ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(2)) : null,
      imgTagsInDOM: document.querySelectorAll('img').length,
      facadeCanvasTexCached: (campus.facadeTexCache ? campus.facadeTexCache.size : null),
    };
    // 恢复现场（含 LOD 同步）
    landmarks.setLabelsVisible(saveLabels);
    document.getElementById('btnLabels').classList.toggle('active', saveLabels);
    camCtrl.setMode(saveMode === 'interior' ? 'overview' : saveMode);
    camCtrl.controls.target.fromArray(saveTarget);
    camera.position.fromArray(saveCamPos);
    camera.fov = saveFov;
    camera.updateProjectionMatrix();
    camera.lookAt(camCtrl.controls.target);
    camCtrl.controls.update();
    buildingLOD.update();
    if (realismDetails) realismDetails.update(0.016, elapsed, camera.position.y);
    applyWeather(saveWeather);
    applyEra(saveEra);
    syncModeUI();
    perfInfo.texturesLT80 = perfInfo.rendererTextures < 80;
    perfInfo.jsHeapLT80 = perfInfo.jsHeapMB === null ? true : perfInfo.jsHeapMB < 80;
    perfInfo.budgetsPassDesktopOverview = perfInfo.rendererTriangles <= 620000 && perfInfo.rendererDrawCalls <= 405 && perfInfo.textures < 80 && perfInfo.pixelRatioLE15 && perfInfo.jsHeapLT80;
    const guidesAudit = guideSystem ? guideSystem.audit() : { passed: false };
    const flagsAudit = landmarks.auditWavingFlags ? landmarks.auditWavingFlags() : { passed: false };
    const parkourAudit = parkourSystem ? {
      ...parkourSystem.audit(),
      hiddenOutsideWalk: !parkourSystem.group.visible || saveMode === 'walk',
    } : { passed: false };
    const multiplayerAudit = multiplayerSystem ? (() => {
      const a = multiplayerSystem.audit();
      const panelEl = document.getElementById('mpPanel');
      const panelForbidden = panelEl ? countForbiddenTerms((panelEl.innerText || '') + (panelEl.textContent || '')) : 0;
      const btnExists = !!document.getElementById('walkOnlineBtn');
      const layerExists = !!document.getElementById('peerLabelLayer');
      return {
        ...a,
        btnExists,
        layerExists,
        panelForbidden,
        passed: !!(a.passed && btnExists && layerExists && panelForbidden === 0),
      };
    })() : { passed: false };
    const contributeModalCheck = (() => {
      const info = openContributeModal();
      const nonYanwai = !String(info.formUrl || '').includes('yanwai') && !String(info.formUrl || '').includes('DQ2R3');
      closeModal('contributeModal');
      return {
        ...info,
        nonYanwaiFormUrl: nonYanwai,
        passed: !!(info.opened && info.insideViewport && info.forbiddenCount === 0 && nonYanwai && String(info.summary || '').startsWith('【')),
      };
    })();
    // 14b. 全校路网零穿楼、零落水与四通八达单连通硬断言（v6 新增永久护栏）
    const roadLayoutAudit = (() => {
      const roads = bundle.roads || [];
      let roadBldHits = 0, roadWaterHits = 0;
      const hitPairs = [];
      for (const r of roads) {
        const pts = r.points || [];
        const hw = (r.w || 6) * 0.5;
        for (let i = 0; i < pts.length - 1; i++) {
          const ax = pts[i][0], az = pts[i][2], bx = pts[i + 1][0], bz = pts[i + 1][2];
          const segL = Math.hypot(bx - ax, bz - az);
          if (segL < 1e-4) continue;
          const nx = -(bz - az) / segL, nz = (bx - ax) / segL;
          const steps = Math.max(1, Math.ceil(segL / 2.0));
          for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            const cx = ax + (bx - ax) * t, cz = az + (bz - az) * t;
            for (const off of [0,-hw,hw,-hw/2,hw/2]) {
              const px = cx + nx * off, pz = cz + nz * off;
              if (terrain.isWater(px, pz)) roadWaterHits++;
              const hb = terrain.pointInBuildingOBB(px, pz, true);
              if (hb && hb.cat !== 'gate') {
                roadBldHits++;
                if (hitPairs.length < 8) hitPairs.push(r.id + '->' + hb.id);
              }
            }
          }
        }
      }
      // 路网单一连通分量检验
      const segDist = (px, pz, ax, az, bx, bz) => {
        const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz;
        if (l2 < 1e-6) return Math.hypot(px - ax, pz - az);
        const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
        return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
      };
      const adj = roads.map(() => []);
      for (let i = 0; i < roads.length; i++) {
        const p1 = roads[i].points || [];
        for (let j = i + 1; j < roads.length; j++) {
          const p2 = roads[j].points || [];
          let linked = false;
          for (let a = 0; a < p1.length && !linked; a++) {
            for (let b = 0; b < p2.length - 1; b++) {
              if (segDist(p1[a][0], p1[a][2], p2[b][0], p2[b][2], p2[b + 1][0], p2[b + 1][2]) <= (roads[i].w + roads[j].w)/2) { linked = true; break; }
            }
          }
          if (linked) { adj[i].push(j); adj[j].push(i); }
        }
      }
      const vis = new Set();
      let comps = 0;
      for (let i = 0; i < roads.length; i++) {
        if (vis.has(i)) continue;
        comps++;
        const st = [i]; vis.add(i);
        while (st.length) {
          const u = st.pop();
          for (const v of adj[u]) { if (!vis.has(v)) { vis.add(v); st.push(v); } }
        }
      }
      return {
        roadCount: roads.length,
        roadBuildingHits: roadBldHits,
        roadWaterHits,
        connectedComponents: comps,
        hitSamples: hitPairs,
        passed: roads.length >= 12 && roadBldHits === 0 && roadWaterHits === 0 && comps === 1,
      };
    })();
    if (!window.__coldStartPostGcRecorded && typeof window.gc === 'function') {
      try { window.gc(); } catch (_) {}
    }

    const report = {
      generatedAt: new Date().toISOString(),
      viewport: { width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio, isPortraitMobile: isPortraitMobile() },
      buildings,
      treesAndLamps,
      treeCanopies,
      roadMarkings,
      stairs,
      constructionSite,
      sanitation,
      guideSystem: guidesAudit,
      parkourAudit,
      multiplayerAudit,
      contributeModal: contributeModalCheck,
      wavingFlags: flagsAudit,
      roadLayoutAudit,
      lakeAquatic: landmarks.lakeAquaticAudit || null,
      doorVestibules: {
        nonExemptBuildingsCount: nonExemptBuildings.length,
        solidDoorVestibuleBuildings: solidVestibuleCount,
        allNonExemptHaveSolidVestibule: solidVestibuleCount === nonExemptBuildings.length,
        vestibuleBoxes2DCount: vestibuleObbCount,
        doorVestibuleCapsV2Count: capCount,
        portalsClear, stoneSolid,
        passed: portalsClear && stoneSolid && solidVestibuleCount === nonExemptBuildings.length && stairs.notEmbedded022Count === 0 && stairs.floatingSteps === 0 && stairs.fullyBuriedTreads === 0,
      },
      interactives: (() => {
        let inVest = 0;
        for (const arr of [kp.stamps, kp.npcs, kp.interiorTriggers]) {
          for (const p of (arr || [])) {
            for (const vo of (campus.vestibuleBoxes2D || [])) {
              const co = Math.cos(vo.rot || 0), si = Math.sin(vo.rot || 0);
              const dx = p.x - vo.cx, dz = p.z - vo.cz;
              const u = dx * co - dz * si, v = dx * si + dz * co;
              if (Math.abs(u) < vo.w * 0.5 && Math.abs(v) < vo.d * 0.5) { inVest++; break; }
            }
          }
        }
        return {
        houseBuildingOBBHits: houseOBBHits,
        all157OBBIncludingOpenPlazasHits: all157OBBHits,
        waterHits, markerFloating,
        notes: all157OBBHits > 0 ? 'all157OBBIncludingOpenPlazasHits 若大于 0 仅代表露天运动/广场场地轮廓（非房屋建筑）' : '',
        sanitizedPointCount: sanitizeInteractivePoints.length,
        sanitizedPoints: sanitizeInteractivePoints,
        all157AnyOBBZero: all157OBBHits === 0,
        details: interactivesDetail,
        inVestibuleBoxHits: inVest,
        passed: houseOBBHits === 0 && all157OBBHits === 0 && waterHits === 0 && markerFloating === 0 && inVest === 0,
        };
      })(),
      landmarks: { ...lmVerify, shrubSampleMismatchFromTerrainNow: shrubSampleMismatch, passed: lmVerify.passed && shrubSampleMismatch === 0 },
      storyRoutes: {
        routeCount: srRoutes.length,
        goldRouteAuditCount: goldAudit.length,
        sampleOBBHits: goldOBBHits, sampleWaterHits: goldWaterHits,
        denseStepM: 2, denseCheckedPoints: denseChecked, denseNonExemptOBBHits: denseOBBHits, denseWaterHits: denseWaterHits,
        renderedRibbonVertexSamples: ribbonVertSamples,
        renderedRibbonHoverMinM: Number(ribbonHoverMin.toFixed(4)), renderedRibbonHoverMaxM: Number(ribbonHoverMax.toFixed(4)),
        requiredHoverBandM: [0.45, 0.85],
        waterPruneStats: terrain.waterPruneStats || null,
        passed: srRoutes.length === 4 && goldOBBHits === 0 && goldWaterHits === 0 && denseOBBHits === 0 && denseWaterHits === 0 && ribbonHoverMin >= 0.44 && ribbonHoverMax <= 0.86,
      },
      interiorsMeta,
      task2And6UI,
      controls: controlsCheck,
      uiAndCache,
      life: lifeCheck,
      weather: weatherCheck,
      eraSwitch: eraSwitchCheck,
      photoErrata: peSummary,
      forbiddenTerms: forbiddenTermsCheck,
      panoInfo: { active: panoViewer.active, loadedScenesCount: panoViewer.pack ? panoViewer.pack.scenes.length : null },
      performance: perfInfo,
      coldStart: window.__coldStartMetrics || null,
      contextState: { ...contextState },
      runtime: { errors: (window.__runtimeErrors || []).slice(), errorCount: (window.__runtimeErrors || []).length },
    };

    report.allHardAssertionsPassed = !!(
      buildings.totalBuildings === 157 && buildings.fourCornerFloatingCount === 0 && buildings.fourCornerBuriedCount === 0 && buildings.meshCoreCutCount === 0 && buildings.meshFloatingBelowSkirtCount === 0 &&
      treesAndLamps.totalViolations === 0 &&
      treeCanopies.passed &&
      roadMarkings.passed && roadMarkings.buriedCount === 0 &&
      stairs.minEmbedDepthM >= 0.22 && stairs.floatingSteps === 0 && stairs.fullyBuriedTreads === 0 && stairs.notEmbedded022Count === 0 && stairs.cheekWallEmbedFailCount === 0 && stairs.slopedRailCount === 0 &&
      constructionSite.passed &&
      sanitation.passed &&
      guidesAudit.passed &&
      parkourAudit.passed &&
      multiplayerAudit.passed &&
      contributeModalCheck.passed &&
      flagsAudit.passed &&
      roadLayoutAudit.passed &&
      report.doorVestibules.passed &&
      report.interactives.passed &&
      report.landmarks.passed &&
      report.storyRoutes.passed &&
      interiorsMeta.passed &&
      task2And6UI.passed &&
      controlsCheck.passed &&
      uiAndCache.passed &&
      lifeCheck.passed &&
      weatherCheck.passed &&
      eraSwitchCheck.passed &&
      peSummary.p0013Hidden && !peSummary.p0013InRetitle && peSummary.comparePairCount >= 6 && peSummary.compareItemsForbiddenCount === 0 &&
      forbiddenTermsCheck.passed &&
      perfInfo.textures < 80 && perfInfo.jsHeapLT80 && perfInfo.pixelRatioLE15 && perfInfo.rendererTriangles <= 620000 && perfInfo.rendererDrawCalls <= 405 &&
      report.runtime.errorCount === 0
    );
    return report;
  }

  // ---------------- 外部脚本便捷钩子 ----------------
  Object.assign(window, {
    __scene: scene, __camera: camera, __renderer: renderer, __worldRoot: worldRoot,
    __terrain: terrain, __campus: campus, __camCtrl: camCtrl, __landmarks: landmarks,
    __interiors: interiors, __life: life, __ui: ui, __panoViewer: panoViewer,
    __bp: bp, __kp: kp, __bundle: bundle, __cleanCopy: cleanCopy,
  });
  function closePanoProper() { if (panoViewer.active) panoViewer.close(); }
  window.__APP = { returnBook, buildingLOD, libraryLOD,
    bundle, terrain, campus, camCtrl, interiors, life, landmarks, panoViewer, ui, kp, cleanCopy, photoErrata, bp, renderer, scene, camera, worldRoot,
    parkour: parkourSystem, multiplayer: multiplayerSystem, multiplayerUI, MULTIPLAYER_CONFIG, openContributeModal, MODEL_CONTRIBUTE_FORM_URL,
    switchMode, applyWeather, applyEra, setPureView, get pureViewActive() { return pureViewActive; }, enterInterior, exitInterior, setInteriorPose, openPano, closePano: closePanoProper,
    testPanoScene, testContextLostRestore, openPostcard, closeModal, drawPostcard, exportPostcardPNG, openAboutModal,
    refreshInteractiveMarkers, get currentWeather() { return currentWeather; },
    triggerWalkJump: () => camCtrl.triggerWalkJump(),
    getWalkControlsState: () => camCtrl.getWalkControlsState(),
    ensureAnimeCameos,
    getAnimeCameos: () => animeCameos ? animeCameos.getSnapshot() : { enabled: returnBook ? !!returnBook.getChildhoodState().fantasy : true, loaded: false, count: 23, builtCount: 0, actors: [] },
    focusAnimeCameo: async (id, dist = 3.0, sideOffset = 0.45) => {
      const ac = await ensureAnimeCameos();
      if (!ac) return null;
      if (interiors.current) exitInterior();
      if (panoViewer.active) closePanoProper();
      returnBook.setFantasy(true);
      ac.setEnabled(true);
      const a = ac.ensureBuiltById(id);
      if (!a) return null;
      const p = ac.getActorWorldPose(a);
      ac.update(0.016, elapsed, { x: p.x, z: p.z }, { x: p.x, y: p.y + 1.5, z: p.z });
      const p2 = ac.getActorWorldPose(a);
      const fx = Math.sin(p2.yaw), fz = Math.cos(p2.yaw);
      const rx = Math.cos(p2.yaw), rz = -Math.sin(p2.yaw);
      const camPos = [p2.x + fx * dist + rx * sideOffset, p2.y + 1.32, p2.z + fz * dist + rz * sideOffset];
      const camTgt = [p2.x, p2.y + 0.92, p2.z];
      window.__setPresetView(camPos, camTgt, 46);
      ac.update(0.016, elapsed, { x: p2.x, z: p2.z }, camera.position);
      renderer.render(scene, camera);
      return { id, name: a.def.name, series: a.def.series, place: a.def.place, pos: [p2.x, p2.y, p2.z] };
    },
    teleportToAnime: (id) => returnBook.teleportToAnime(id),
  };
  window.__openPostcard = (opts) => openPostcard(opts || {});
  window.__exportPostcardDataURL = () => {
    const c = document.getElementById('postcardCanvas');
    return c ? c.toDataURL('image/png') : null;
  };
  window.__setPresetView = (pos, target, fov, opts) => {
    if (interiors.current) exitInterior();
    camCtrl.setPresetView(pos, target, fov, opts);
    camera.near=pos[1]>170 ? 5 : .4; camera.updateProjectionMatrix();
    landmarks.update(camera, 0.016, { uiMode: camCtrl.mode });
    syncModeUI();
    updateLake(renderer, scene, camera, currentWeather + campus.era);
    renderer.render(scene, camera);
    return { pos: camera.position.toArray(), fov: camera.fov, mode: camCtrl.mode };
  };

  requestAnimationFrame(animate);
  setTimeout(() => {
    renderer.render(scene, camera);
    const rawColdHeapMB = (performance.memory && performance.memory.usedJSHeapSize) ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(2)) : null;
    if (typeof window.gc === 'function') { try { window.gc(); } catch (_) {} }
    renderer.render(scene, camera);
    const retainedColdHeapMB = (performance.memory && performance.memory.usedJSHeapSize) ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(2)) : rawColdHeapMB;
    window.__coldStartMetrics = {
      imgTags: document.querySelectorAll('img').length,
      textures: renderer.info.memory.textures,
      jsHeapMB: retainedColdHeapMB,
      jsHeapColdPreGcMB: rawColdHeapMB,
      jsHeapColdRetainedMB: retainedColdHeapMB,
      jsHeapRetainedLT80: retainedColdHeapMB === null ? true : retainedColdHeapMB < 80,
      pixelRatio: renderer.getPixelRatio(),
      pixelRatioLE15: renderer.getPixelRatio() <= 1.5,
      triangles: renderer.info.render.triangles,
      trianglesBudgetOK: renderer.info.render.triangles <= 620000,
      drawCalls: renderer.info.render.calls,
      drawCallsBudgetOK: renderer.info.render.calls <= 380,
      texturesLT80: renderer.info.memory.textures < 80,
      imgLE10: document.querySelectorAll('img').length <= 10,
    };
    window.__coldStartMetrics.allDesktopBudgetsAtColdStart =
      window.__coldStartMetrics.jsHeapRetainedLT80 && window.__coldStartMetrics.pixelRatioLE15 &&
      window.__coldStartMetrics.trianglesBudgetOK && window.__coldStartMetrics.drawCallsBudgetOK &&
      window.__coldStartMetrics.texturesLT80 && window.__coldStartMetrics.imgLE10;
    window.__SCENE_READY = true;
    const qsV50 = new URLSearchParams(location.search || '');
    if (qsV50.get('route') === 'oneday') {
      ensureOneDayRoute().then((od) => od.start(0)).catch(() => {});
    } else if (qsV50.get('view') === 'yearbook') {
      ensureYearbookCtrl().then((yb) => yb.open({
        stage: qsV50.get('stage') || undefined,
        fromYear: qsV50.get('from') ? Number(qsV50.get('from')) : undefined,
        toYear: qsV50.get('to') ? Number(qsV50.get('to')) : undefined,
      })).catch(() => {});
    }
    returnBook.fromHash();
    if(location.hash==='#nanpo'){
      switchMode('walk');
      camCtrl.teleportTo(559,94,-.054);
      camCtrl.pitchTarget=camCtrl.pitch=.025;
    }
    if(location.hash==='#walk-library') readWalk.approach();
    if(location.hash==='#moruo') {
      window.__setPresetView([719,42,-34],[703.5,34,-66],camera.aspect<1?62:49);
      if(landmarks.labelsVisible)document.getElementById('btnLabels').click();
      const btn=document.createElement('button');
      btn.textContent='对比原版';
      btn.style.cssText='position:fixed;bottom:62px;right:6%;border:1px solid #d4b99b;color:#73442a;background:#fff8ec;padding:9px 17px;z-index:6000;border-radius:24px;cursor:pointer';
      btn.onclick=()=>{const useOld=libraryLOD.state.mode==='auto';libraryLOD.state.mode=useOld?'original':'auto';btn.textContent=useOld?'查看新版':'对比原版';libraryLOD.update()};
      document.body.append(btn);
      const syncButton=()=>{btn.hidden=camCtrl.mode!=='overview'||panoViewer.active||!!interiors.current||ui.activeView!=='campus'||libraryLOD.state.distance>(libraryLOD.state.farM||380)||libraryLOD.state.status!=='ready'};
      syncButton();setInterval(syncButton,350);
    }
  }, 1200);
}

boot().catch((err) => {
  window.__3D_UNAVAILABLE = true;
  window.__ui?._syncPhotoActions?.();
  console.error('BOOT_FAILED', err);
  window.__bootError = String((err && (err.stack || err.message)) || err);
  const mask = document.getElementById('loadingMask');
  if (mask) {
    mask.innerHTML = '<div style="padding:24px;text-align:center;color:#8b261c">场景加载遇到问题：' + escapeHtml(cleanText(String(err && err.message || err))) + '</div>';
  }
});
