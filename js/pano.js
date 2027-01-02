// 360° 全景彩蛋查看器：读取 web_pano_pack.json 与双分辨率 WebP（桌面 2K / 手机 1K 省流），精确还原 yawAthDeg/pitchUpDeg 视角与热点跳转
import * as THREE from 'three';
import { isPortraitMobile } from './controls.js?v=46';
import { cleanText } from './text_utils.js?v=46';

export class PanoViewer {
  constructor(renderer, assetBase) {
    this.renderer = renderer;
    this.assetBase = assetBase; // .../web_ready_assets/
    this.scene = new THREE.Scene();
    const st = document.getElementById('stage');
    const sw = (st && st.clientWidth) || window.innerWidth, sh = (st && st.clientHeight) || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(90, sw / Math.max(1, sh), 0.1, 1200);
    this.camera.position.set(0, 0, 0);
    this.geo = new THREE.SphereGeometry(500, 64, 40);
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide });
    this.sphere = new THREE.Mesh(this.geo, this.mat);
    this.scene.add(this.sphere);
    this.loader = new THREE.TextureLoader();
    this.currentTex = null;
    this.currentTexSceneId = null;
    this.currentTexTier = null;
    this.pack = null;
    this.current = null;
    this.quality = isPortraitMobile() ? '1k' : '2k';
    this.yaw = 0; this.pitch = 0; this.fov = 90;
    this.yawTarget = 0; this.pitchTarget = 0;
    this.pointers = new Map();
    this.active = false;
    this.hsButtons = [];
    this.loadTimeoutMs = 12000;
    this._loadSeq = 0;
    this._retryNonce = 0;
    this._timers = new Set();
    this._pendingTextures = new Set();
    this._packAbort = null;
    this._initialPanoId = null;
    this._bind();
  }

  _bind() {
    const dom = this.renderer.domElement;
    const fingers = this.pointers;
    const distance = () => {
      const [a, b] = fingers.values();
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    dom.addEventListener('pointerdown', e => {
      if (!this.active || fingers.size >= 2) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      dom.setPointerCapture(e.pointerId);
    });
    dom.addEventListener('pointermove', e => {
      const point = fingers.get(e.pointerId);
      if (!this.active || !point) return;
      const before = fingers.size === 2 ? distance() : 0;
      const dx = e.clientX - point.x, dy = e.clientY - point.y;
      point.x = e.clientX;
      point.y = e.clientY;
      if (fingers.size === 2) {
        this.fov = Math.max(32, Math.min(108, this.fov + (before - distance()) * 0.18));
      } else {
        this.yawTarget -= dx * 0.13;
        this.pitchTarget = Math.max(-85, Math.min(85, this.pitchTarget + dy * 0.13));
      }
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      dom.addEventListener(event, e => fingers.delete(e.pointerId));
    }
    const infoBtn = document.getElementById('panoInfoBtn');
    const panoTopEl = document.querySelector('#panoUI .pano-top');
    const setPanoInfoOpen = (open) => {
      if (infoBtn) infoBtn.setAttribute('aria-expanded', String(!!open));
      if (panoTopEl) panoTopEl.classList.toggle('pano-info-open', !!open);
    };
    this._setPanoInfoOpen = setPanoInfoOpen;
    if (infoBtn) {
      infoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setPanoInfoOpen(infoBtn.getAttribute('aria-expanded') !== 'true');
      });
    }
    dom.addEventListener('pointerdown', () => {
      if (this.active) setPanoInfoOpen(false);
    });
    dom.addEventListener('wheel', e => {
      if (!this.active) return;
      e.preventDefault();
      this.fov = Math.max(32, Math.min(108, this.fov + e.deltaY * 0.04));
    }, { passive: false });

    document.getElementById('panoExitBtn').addEventListener('click', () => this.close());
    document.getElementById('panoQualityBtn').addEventListener('click', () => {
      this.quality = this.quality === '2k' ? '1k' : '2k';
      this._syncQualityBtn();
      if (this.current) this._loadTextureFor(this.current);
    });
    document.getElementById('panoSceneSelect').addEventListener('change', (e) => {
      if (e.target.value) this.loadScene(e.target.value);
    });
    const retryBtn = document.getElementById('panoRetryBtn');
    if (retryBtn) {
      retryBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.active) return;
        if (!this.pack) {
          this.open(this._initialPanoId);
        } else if (this.current) {
          this._loadTextureFor(this.current, { manualRetry: true });
        }
      });
    }
    window.addEventListener('resize', () => {
      if (!this.active) return;
      const st = document.getElementById('stage');
      this.camera.aspect = ((st && st.clientWidth) || window.innerWidth) / Math.max(1, (st && st.clientHeight) || window.innerHeight);
      this.camera.updateProjectionMatrix();
    });
  }

  _clearTimers() {
    for (const id of this._timers) clearTimeout(id);
    this._timers.clear();
  }

  _addTimer(fn, ms) {
    const id = setTimeout(() => {
      this._timers.delete(id);
      fn();
    }, ms);
    this._timers.add(id);
    return id;
  }

  _abortPackFetch() {
    if (this._packAbort) {
      try { this._packAbort.abort(); } catch (_) {}
      this._packAbort = null;
    }
  }

  _disposePendingTextures() {
    for (const tex of this._pendingTextures) {
      if (tex && tex !== this.currentTex) {
        try { tex.dispose(); } catch (_) {}
      }
    }
    this._pendingTextures.clear();
  }

  _showLoading(msg = '全景加载中…') {
    const box = document.getElementById('panoStatus');
    const pill = document.getElementById('panoLoadingPill');
    const txt = document.getElementById('panoLoadingText');
    const retryBtn = document.getElementById('panoRetryBtn');
    if (txt) txt.textContent = msg;
    if (pill) pill.classList.remove('hidden');
    if (retryBtn) retryBtn.classList.add('hidden');
    if (box) box.classList.remove('hidden');
  }

  _showError(msg = '全景图加载失败，点这里重试') {
    const box = document.getElementById('panoStatus');
    const pill = document.getElementById('panoLoadingPill');
    const retryBtn = document.getElementById('panoRetryBtn');
    if (pill) pill.classList.add('hidden');
    if (retryBtn) {
      retryBtn.textContent = msg;
      retryBtn.classList.remove('hidden');
    }
    if (box) box.classList.remove('hidden');
  }

  _hideStatus() {
    const box = document.getElementById('panoStatus');
    const pill = document.getElementById('panoLoadingPill');
    const retryBtn = document.getElementById('panoRetryBtn');
    if (pill) pill.classList.add('hidden');
    if (retryBtn) retryBtn.classList.add('hidden');
    if (box) box.classList.add('hidden');
  }

  async _fetchPackWithRetry() {
    const baseUrl = this.assetBase + 'pano_webp/web_pano_pack.json?v=35';
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!this.active) return null;
      const url = attempt > 0 ? `${baseUrl}&retry=${attempt}&t=${Date.now()}` : baseUrl;
      this._abortPackFetch();
      const ctrl = new AbortController();
      this._packAbort = ctrl;
      const timer = this._addTimer(() => ctrl.abort(), this.loadTimeoutMs);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        clearTimeout(timer);
        this._timers.delete(timer);
        if (this._packAbort === ctrl) this._packAbort = null;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!this.active) return null;
        return data;
      } catch (err) {
        clearTimeout(timer);
        this._timers.delete(timer);
        if (this._packAbort === ctrl) this._packAbort = null;
        if (!this.active) return null;
        lastErr = err;
        console.error(`[PanoViewer] 全景配置加载失败 (第${attempt + 1}次): ${url}`, err);
        if (attempt === 0) {
          await new Promise((resolve) => this._addTimer(resolve, 400));
        }
      }
    }
    throw lastErr || new Error('pano pack load failed');
  }

  async open(initialPanoId = null) {
    this._initialPanoId = initialPanoId;
    this._loadSeq++;
    this._clearTimers();
    this._abortPackFetch();
    this._disposePendingTextures();
    document.getElementById('panoUI').classList.remove('hidden');
    const vc = document.getElementById('view-campus');
    if (vc) vc.classList.add('is-pano-active');
    if (this._setPanoInfoOpen) this._setPanoInfoOpen(false);
    document.getElementById('topBar').classList.add('hidden');
    document.getElementById('subBar').classList.add('hidden');
    document.getElementById('danmuComposer').classList.add('hidden');
    document.getElementById('danmuLayer').classList.add('hidden');
    document.getElementById('minimapBox').classList.add('hidden');
    document.getElementById('joyPad').style.display = 'none';
    document.getElementById('statusBar').classList.add('hidden');

    this.active = true;
    this.quality = isPortraitMobile() ? '1k' : this.quality;
    this._syncQualityBtn();
    const st = document.getElementById('stage');
    this.camera.aspect = ((st && st.clientWidth) || window.innerWidth) / Math.max(1, (st && st.clientHeight) || window.innerHeight);
    this.camera.updateProjectionMatrix();

    if (!this.currentTex) {
      this.mat.color.setHex(0x2c3036);
      this.mat.needsUpdate = true;
    }
    this._showLoading('全景加载中…');

    if (!this.pack) {
      try {
        const pack = await this._fetchPackWithRetry();
        if (!this.active || !pack) return;
        this.pack = pack;
      } catch (_) {
        if (!this.active) return;
        this._showError('全景图加载失败，点这里重试');
        return;
      }
    }

    const sel = document.getElementById('panoSceneSelect');
    sel.innerHTML = '';
    for (const s of this.pack.scenes) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = (s.isEasterEgg ? '彩蛋 · ' : '') + cleanText(s.sceneName) + (s.isIndoor ? '（室内）' : '');
      sel.appendChild(opt);
    }
    const targetId = initialPanoId || this.pack.scenes[0].id;
    this.loadScene(targetId);
  }

  close() {
    if (!this.active) return;
    this.active = false;
    this.pointers.clear();
    if (this._setPanoInfoOpen) this._setPanoInfoOpen(false);
    else document.getElementById('panoInfoBtn').setAttribute('aria-expanded', 'false');
    const vc = document.getElementById('view-campus');
    if (vc) vc.classList.remove('is-pano-active');
    this._loadSeq++;
    this._clearTimers();
    this._abortPackFetch();
    this._disposePendingTextures();
    this._hideStatus();
    document.getElementById('panoUI').classList.add('hidden');
    document.getElementById('topBar').classList.remove('hidden');
    document.getElementById('subBar').classList.remove('hidden');
    document.getElementById('danmuComposer').classList.remove('hidden');
    document.getElementById('danmuLayer').classList.remove('hidden');
    document.getElementById('joyPad').style.display = '';
    document.getElementById('joyPad').classList.remove('hidden');
    document.getElementById('minimapBox').classList.remove('hidden');
    document.getElementById('statusBar').classList.remove('hidden');
    if (!isPortraitMobile()) document.getElementById('minimapBox').classList.remove('hidden');
    document.getElementById('statusBar').classList.remove('hidden');
    document.getElementById('panoHotspotLayer').innerHTML = '';
    this.hsButtons = [];
    if (this.currentTex) { this.currentTex.dispose(); this.currentTex = null; }
    this.currentTexSceneId = null;
    this.currentTexTier = null;
    this.current = null;
    this.mat.map = null;
    this.mat.color.setHex(0xffffff);
    this.mat.needsUpdate = true;
    // 退出全景后恢复标准全景模式（camCtrl 从 'pano' 切回 overview，恢复 OrbitControls 交互）
    if (window.__APP_STATE && typeof window.__APP_STATE.switchMode === 'function') {
      window.__APP_STATE.switchMode('overview');
    } else {
      document.getElementById('joyPad').style.display = '';
    }
  }

  _syncQualityBtn() {
    const btn = document.getElementById('panoQualityBtn');
    if (btn) btn.textContent = this.quality === '1k' ? '1K 省流' : '2K 高清';
  }

  loadScene(panoId) {
    if (!this.pack || !Array.isArray(this.pack.scenes)) return;
    this._syncQualityBtn();
    const s = this.pack.scenes.find(x => String(x.id) === String(panoId));
    if (!s) return;
    this.current = s;
    if (this._setPanoInfoOpen) this._setPanoInfoOpen(false);
    document.getElementById('panoSceneSelect').value = String(s.id);
    const displayName = String(s.id) === '13882363' ? '教学区 6/7/4 教内院（原标 3/4/7 教）' : cleanText(s.sceneName);
    document.getElementById('panoTitle').textContent = displayName + (s.isEasterEgg ? '（精选视角 ' + s.easterEggRank + '）' : '');
    document.getElementById('panoDesc').textContent = cleanText(s.highlightReason || displayName);
    this.yaw = s.initialView.yawAthDeg;
    this.pitch = s.initialView.pitchUpDeg;
    this.yawTarget = this.yaw; this.pitchTarget = this.pitch;
    // web_pano_pack.json 的 fovDeg 为水平视场角，Three.js PerspectiveCamera.fov 为纵向视场角，按当前画幅换算
    const hFovDeg = s.initialView.fovDeg || 80;
    const aspect = Math.max(0.5, this.camera.aspect || 1.6);
    const vFovDeg = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(hFovDeg) * 0.5) / aspect));
    this.fov = Math.max(36, Math.min(92, vFovDeg));
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this._loadTextureFor(s);
    this._rebuildHotspots(s);
  }

  _buildTexUrl(rel, attempt = 0, bustCache = false) {
    const base = this.assetBase + rel + (rel.includes('?') ? '&' : '?') + 'v=35';
    return (attempt > 0 || bustCache) ? `${base}&retry=${++this._retryNonce}` : base;
  }

  _applyTexture(tex, sceneObj, tier) {
    tex.colorSpace = THREE.SRGBColorSpace;
    // 关键：球面 BackSide 从内部观察会产生水平镜像，翻转纹理 u 采样坐标消除镜像（文字正向可读）
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.x = -1;
    tex.offset.x = 1;
    tex.needsUpdate = true;
    const prevTex = this.currentTex;
    this.currentTex = tex;
    this.currentTexSceneId = String(sceneObj.id);
    this.currentTexTier = tier;
    this.mat.map = tex;
    this.mat.color.setHex(0xffffff);
    this.mat.needsUpdate = true;
    if (prevTex && prevTex !== tex) prevTex.dispose();
  }

  _loadSingleTexture(rel, seq, sceneObj, tier, onSuccess, onFail, attempt = 0, bustCache = false) {
    if (!this.active || seq !== this._loadSeq || this.current !== sceneObj) return;
    const url = this._buildTexUrl(rel, attempt, bustCache);
    let settled = false;
    let pendingTex = null;

    const finishFail = (reason) => {
      if (pendingTex) {
        this._pendingTextures.delete(pendingTex);
        if (pendingTex !== this.currentTex) {
          try { pendingTex.dispose(); } catch (_) {}
        }
        pendingTex = null;
      }
      console.error(`[PanoViewer] 全景图加载失败 (${tier}, 第${attempt + 1}次): ${url}`, reason);
      if (!this.active || seq !== this._loadSeq || this.current !== sceneObj) return;
      if (attempt < 1) {
        this._addTimer(() => {
          if (!this.active || seq !== this._loadSeq || this.current !== sceneObj) return;
          this._loadSingleTexture(rel, seq, sceneObj, tier, onSuccess, onFail, attempt + 1, true);
        }, 400);
        return;
      }
      onFail(url, reason);
    };

    const timer = this._addTimer(() => {
      if (settled) return;
      settled = true;
      finishFail(`timeout (${this.loadTimeoutMs}ms)`);
    }, this.loadTimeoutMs);

    pendingTex = this.loader.load(
      url,
      (tex) => {
        clearTimeout(timer);
        this._timers.delete(timer);
        this._pendingTextures.delete(tex);
        if (pendingTex && pendingTex !== tex) this._pendingTextures.delete(pendingTex);
        pendingTex = null;
        if (settled || !this.active || seq !== this._loadSeq || this.current !== sceneObj) {
          tex.dispose();
          return;
        }
        settled = true;
        onSuccess(tex, url);
      },
      undefined,
      (err) => {
        clearTimeout(timer);
        this._timers.delete(timer);
        if (settled) return;
        settled = true;
        if (!this.active || seq !== this._loadSeq || this.current !== sceneObj) {
          if (pendingTex) {
            this._pendingTextures.delete(pendingTex);
            if (pendingTex !== this.currentTex) {
              try { pendingTex.dispose(); } catch (_) {}
            }
            pendingTex = null;
          }
          return;
        }
        finishFail(err || 'load_error');
      }
    );
    if (pendingTex && !settled) this._pendingTextures.add(pendingTex);
  }

  _loadTextureFor(s, opts = {}) {
    const seq = ++this._loadSeq;
    this._clearTimers();
    this._disposePendingTextures();

    // 竖屏默认 1K，用户主动切换后才下载高清纹理。
    const want2k = this.quality === '2k' && !!(s.files && s.files.webp2k);
    const rel1k = s.files && s.files.webp1k;
    const rel2k = s.files && s.files.webp2k;

    // 切换场景时保留上一场景画面，不清空、不涂黑；仅在首次尚无纹理时使用深色衬底配合清晰加载提示
    if (!this.currentTex) {
      this.mat.color.setHex(0x2c3036);
      this.mat.needsUpdate = true;
    }

    const sameScene1kReady = !opts.manualRetry && this.currentTex &&
      this.currentTexSceneId === String(s.id) && this.currentTexTier === '1k';

    // 若桌面端当前场景已显示 1K，用户手动切到 2K，保留 1K 画面并直接升级 2K
    if (sameScene1kReady && want2k) {
      this._showLoading('全景加载中…');
      this._loadSingleTexture(
        rel2k, seq, s, '2k',
        (tex2k) => {
          if (!this.active || seq !== this._loadSeq || this.current !== s) { tex2k.dispose(); return; }
          this._applyTexture(tex2k, s, '2k');
          this._hideStatus();
        },
        () => {
          if (!this.active || seq !== this._loadSeq || this.current !== s) return;
          this._showError('全景图加载失败，点这里重试');
        }
      );
      return;
    }

    this._showLoading('全景加载中…');
    const firstRel = rel1k || rel2k;
    const firstTier = rel1k ? '1k' : '2k';

    // 第一段：先加载 1K 快速显示；桌面 2K 模式下成功后再于后台无缝替换 2K
    const forceBust = !!opts.manualRetry;
    this._loadSingleTexture(
      firstRel, seq, s, firstTier,
      (tex1k) => {
        if (!this.active || seq !== this._loadSeq || this.current !== s) { tex1k.dispose(); return; }
        this._applyTexture(tex1k, s, firstTier);
        this._hideStatus();

        if (want2k && firstTier === '1k' && rel2k) {
          this._loadSingleTexture(
            rel2k, seq, s, '2k',
            (tex2k) => {
              if (!this.active || seq !== this._loadSeq || this.current !== s) { tex2k.dispose(); return; }
              this._applyTexture(tex2k, s, '2k');
            },
            () => {
              // 1K 已正常呈现，2K 后台升级失败仅保留 1K 画面且已在 console 输出失败 URL，不涂黑画面
            },
            0,
            forceBust
          );
        }
      },
      () => {
        if (!this.active || seq !== this._loadSeq || this.current !== s) return;
        this._showError('全景图加载失败，点这里重试');
      },
      0,
      forceBust
    );
  }

  _rebuildHotspots(s) {
    const layer = document.getElementById('panoHotspotLayer');
    layer.innerHTML = '';
    this.hsButtons = [];
    for (const lk of (s.links || [])) {
      const btn = document.createElement('button');
      btn.className = 'pano-hs';
      btn.textContent = '↗ ' + cleanText(lk.label || lk.targetSceneName || '切换全景场景');
      btn.title = cleanText(lk.note || '');
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.loadScene(lk.targetPanoId);
      });
      layer.appendChild(btn);
      const dir = PanoViewer.dirFromAth(lk.yawAthDeg || 0, lk.pitchUpDeg || 0);
      this.hsButtons.push({ btn, dir, yaw: lk.yawAthDeg || 0, pitch: lk.pitchUpDeg || 0 });
    }
  }

  // 与 SphereGeometry UV 严格一致的 (yawAthDeg, pitchUpDeg) → 视线向量映射
  static dirFromAth(yawAthDeg, pitchUpDeg) {
    // 与 tex.repeat.x = -1 翻转采样严格配对的球面映射：
    // 图像水平比例 u_img = 0.5 + yaw/360 对应 u_mesh = 1 - u_img，顶点 (-cos(2πu), sinφ, sin(2πu)) 化简即下式：
    // yaw=0 → +X；yaw 增大向右看转向 +Z（相机朝 +X 时屏幕右方为 +Z）；pitchUp 正数抬头。
    const yawRad = THREE.MathUtils.degToRad(yawAthDeg || 0);
    const pitchRad = THREE.MathUtils.degToRad(pitchUpDeg || 0);
    const cp = Math.cos(pitchRad);
    return new THREE.Vector3(Math.cos(yawRad) * cp, Math.sin(pitchRad), Math.sin(yawRad) * cp).normalize();
  }

  update(dt) {
    if (!this.active) return;
    const sm = Math.min(1, dt * 16);
    this.yaw += (this.yawTarget - this.yaw) * sm;
    this.pitch += (this.pitchTarget - this.pitch) * sm;
    this.fov += (this.camera.fov - this.fov) * 0; // fov 直接由滚轮设置
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    const lookDir = PanoViewer.dirFromAth(this.yaw, this.pitch);
    this.camera.lookAt(lookDir);
    this.camera.updateMatrixWorld();

    // 热点按钮投影到屏幕
    const st = document.getElementById('stage');
    const w = (st && st.clientWidth) || window.innerWidth, h = (st && st.clientHeight) || window.innerHeight;
    for (const hb of this.hsButtons) {
      const p = hb.dir.clone().multiplyScalar(120);
      const camSpace = p.clone().applyMatrix4(this.camera.matrixWorldInverse);
      p.project(this.camera);
      // 相机前方点在相机坐标系中 z 为负（如 -120），必须在相机前方 (camSpace.z < -0.5) 且 NDC 在视锥内且不压顶部 UI
      if (camSpace.z < -0.5 && p.z > 0 && p.z < 1 && Math.abs(p.x) < 0.94 && p.y > -0.86 && p.y < 0.78) {
        hb.btn.style.display = 'block';
        hb.btn.style.left = ((p.x * 0.5 + 0.5) * w) + 'px';
        hb.btn.style.top = ((-p.y * 0.5 + 0.5) * h) + 'px';
      } else {
        hb.btn.style.display = 'none';
      }
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
