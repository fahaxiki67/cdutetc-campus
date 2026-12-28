// 360° 全景彩蛋查看器：读取 web_pano_pack.json 与双分辨率 WebP（桌面 2K / 手机 1K 省流），精确还原 yawAthDeg/pitchUpDeg 视角与热点跳转
import * as THREE from 'three';
import { isPortraitMobile } from './controls.js?v=11';
import { cleanText } from './text_utils.js?v=11';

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
    this.pack = null;
    this.current = null;
    this.quality = isPortraitMobile() ? '1k' : '2k';
    this.yaw = 0; this.pitch = 0; this.fov = 90;
    this.yawTarget = 0; this.pitchTarget = 0;
    this.dragging = false;
    this.lx = 0; this.ly = 0;
    this.active = false;
    this.hsButtons = [];
    this._bind();
  }

  _bind() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', e => {
      if (!this.active) return;
      this.dragging = true; this.lx = e.clientX; this.ly = e.clientY;
    });
    window.addEventListener('pointermove', e => {
      if (!this.active || !this.dragging) return;
      const dx = e.clientX - this.lx, dy = e.clientY - this.ly;
      this.lx = e.clientX; this.ly = e.clientY;
      this.yawTarget -= dx * 0.13;
      this.pitchTarget += dy * 0.13;
      this.pitchTarget = Math.max(-85, Math.min(85, this.pitchTarget));
    });
    window.addEventListener('pointerup', () => { this.dragging = false; });
    dom.addEventListener('wheel', e => {
      if (!this.active) return;
      e.preventDefault();
      this.fov = Math.max(32, Math.min(108, this.fov + e.deltaY * 0.04));
    }, { passive: false });

    document.getElementById('panoExitBtn').addEventListener('click', () => this.close());
    document.getElementById('panoQualityBtn').addEventListener('click', () => {
      this.quality = this.quality === '2k' ? '1k' : '2k';
      document.getElementById('panoQualityBtn').textContent = this.quality === '2k' ? '2K 高清' : '1K 省流';
      if (this.current) this._loadTextureFor(this.current);
    });
    document.getElementById('panoSceneSelect').addEventListener('change', (e) => {
      if (e.target.value) this.loadScene(e.target.value);
    });
    window.addEventListener('resize', () => {
      if (!this.active) return;
      const st = document.getElementById('stage');
      this.camera.aspect = ((st && st.clientWidth) || window.innerWidth) / Math.max(1, (st && st.clientHeight) || window.innerHeight);
      this.camera.updateProjectionMatrix();
    });
  }

  async open(initialPanoId = null) {
    if (!this.pack) {
      const res = await fetch(this.assetBase + 'pano_webp/web_pano_pack.json?v=11');
      this.pack = await res.json();
    }
    const sel = document.getElementById('panoSceneSelect');
    sel.innerHTML = '';
    for (const s of this.pack.scenes) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = (s.isEasterEgg ? '彩蛋 · ' : '') + cleanText(s.sceneName) + (s.isIndoor ? '（室内）' : '');
      sel.appendChild(opt);
    }
    document.getElementById('panoUI').classList.remove('hidden');
    document.getElementById('topBar').classList.add('hidden');
    document.getElementById('subBar').classList.add('hidden');
    document.getElementById('danmuComposer').classList.add('hidden');
    document.getElementById('danmuLayer').classList.add('hidden');
    document.getElementById('minimapBox').classList.add('hidden');
    document.getElementById('joyPad').style.display = 'none';
    document.getElementById('statusBar').classList.add('hidden');

    this.active = true;
    this.quality = isPortraitMobile() ? '1k' : this.quality;
    document.getElementById('panoQualityBtn').textContent = this.quality === '2k' ? '2K 高清' : '1K 省流';
    const st = document.getElementById('stage');
    this.camera.aspect = ((st && st.clientWidth) || window.innerWidth) / Math.max(1, (st && st.clientHeight) || window.innerHeight);
    this.camera.updateProjectionMatrix();
    const targetId = initialPanoId || this.pack.scenes[0].id;
    this.loadScene(targetId);
  }

  close() {
    if (!this.active) return;
    this.active = false;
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
    this.mat.map = null; this.mat.needsUpdate = true;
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
    this._syncQualityBtn();
    const s = this.pack.scenes.find(x => String(x.id) === String(panoId));
    if (!s) return;
    this.current = s;
    document.getElementById('panoSceneSelect').value = String(s.id);
    document.getElementById('panoTitle').textContent = cleanText(s.sceneName) + (s.isEasterEgg ? '（精选视角 ' + s.easterEggRank + '）' : '');
    document.getElementById('panoDesc').textContent = cleanText(s.highlightReason || s.sceneName);
    this.yaw = s.initialView.yawAthDeg;
    this.pitch = s.initialView.pitchUpDeg;
    this.yawTarget = this.yaw; this.pitchTarget = this.pitch;
    this.fov = s.initialView.fovDeg || 90;
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this._loadTextureFor(s);
    this._rebuildHotspots(s);
  }

  _loadTextureFor(s) {
    const rel = this.quality === '1k' ? s.files.webp1k : s.files.webp2k;
    // rel 相对于 web_ready_assets/
    const url = this.assetBase + rel + (rel.includes('?') ? '&' : '?') + 'v=9';
    this.mat.color.setHex(0x3a3f44);
    this.loader.load(url, (tex) => {
      if (!this.active || this.current !== s) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      // 关键：球面 BackSide 从内部观察会产生水平镜像，翻转纹理 u 采样坐标消除镜像（文字正向可读）
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.x = -1;
      tex.offset.x = 1;
      tex.needsUpdate = true;
      if (this.currentTex) this.currentTex.dispose();
      this.currentTex = tex;
      this.mat.map = tex;
      this.mat.color.setHex(0xffffff);
      this.mat.needsUpdate = true;
    });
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
