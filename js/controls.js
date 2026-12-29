// 操控系统：全景（OrbitControls + 不取反水平摇杆） / 自动导览（贝塞尔平滑弧线） / 漫步（四向统一）
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js?v=27';

export function isPortraitMobile() {
  const w = window.innerWidth, h = window.innerHeight;
  return w < 860 || (h > w && w < 900);
}

export class CameraController {
  constructor(camera, domElement, terrain, campus, keyPoints, callbacks = {}) {
    this.camera = camera;
    this.dom = domElement;
    this.terrain = terrain;
    this.campus = campus;
    this.kp = keyPoints;
    this.cb = callbacks;
    this.mode = 'overview'; // overview | tour | walk | interior | pano
    this.keys = new Set();
    this.joyVec = { x: 0, y: 0 };
    this.walkYaw = 0;
    this.walkYawTarget = 0;
    this.avatarYaw = 0; // 站定时保留上一步的身体朝向。
    this.orbit = null;
    this.orbitButton = document.getElementById('walkOrbitBtn');
    this.pitch = -0.08;
    this.pitchTarget = -0.08;
    this.walkPos = new THREE.Vector3(0, 10, 0);
    this.walkEyeHeight = 1.68;
    this.sens = 0.0042;
    this.walkViewMode = 'third'; // third（肩后背影）| first（纯第一视角）
    this.walkAvatar = null;
    this.walkMoving = false;
    this._smoothCamDist = 3.85;
    // 漫步持续同向长移 2 秒自动触发 5× 快走（点击胶囊可切换 5× / 1×）
    this.walkSprint = { holdSec: 0, holdDx: 0, holdDy: 0, ready: false, enabled: true };
    // 漫步三连跳物理状态（一跳轻跃 / 二跳连跃 / 三跳高空 360° 前空翻＋弹性落地）
    this.walkJump = { y: 0, vy: 0, count: 0, flip: 0, landSquash: 0 };

    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 1600;
    this.controls.screenSpacePanning = false; // 铁律 2：纯水平平移、高度不变

    // 漫步拖拽与键盘绑定
    this.dragging = false;
    this.lastPointer = { x: 0, y: 0 };
    this._bindEvents();
    this._buildStairIndex();

    // 导览状态
    this.tourStops = keyPoints.tourStops || [];
    this.tourIndex = 0;
    this.tourPhase = 'dwell'; // dwell | transit
    this.tourTimer = 0;
    this.tourDwellDur = 3.0;
    this.tourTransDur = 5.4;
    this.tourFromPos = new THREE.Vector3();
    this.tourFromLook = new THREE.Vector3();
    this.tourBezier = null;
    this.tourLookFrom = new THREE.Vector3();
    this.tourLookTo = new THREE.Vector3();

    // 故事路线金线漫游
    this.routeFollow = null;
  }

  _bindEvents() {
    this.orbitButton?.addEventListener('click', () => this.toggleWalkOrbit());
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
      if (e.code === 'Space' && this.mode === 'walk') {
        if (!e.repeat) {
          e.preventDefault();
          this.triggerWalkJump();
        }
        return;
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this._resetWalkSprint();
    });

    // 5× 快走切换芯片与右下角三连跳按钮绑定
    const sprintChip = document.getElementById('walkSprintChip');
    if (sprintChip) {
      sprintChip.addEventListener('pointerdown', (e) => e.stopPropagation());
      sprintChip.addEventListener('click', (e) => {
        e.stopPropagation();
        this.walkSprint.enabled = !this.walkSprint.enabled;
        this._syncSprintUI();
      });
    }
    const jumpBtn = document.getElementById('walkJumpBtn');
    if (jumpBtn) {
      jumpBtn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.triggerWalkJump();
      });
    }

    // 全景模式下鼠标拖拽视角由 OrbitControls 负责；漫步模式下拖拽视角「划哪看哪」公式
    this.dom.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'walk') return;
      this.dragging = true;
      this.lastPointer.x = e.clientX;
      this.lastPointer.y = e.clientY;
      try { this.dom.setPointerCapture(e.pointerId); } catch (_) {}
    });
    this.dom.addEventListener('pointermove', (e) => {
      if (!this.dragging || this.mode !== 'walk') return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer.x = e.clientX;
      this.lastPointer.y = e.clientY;
      this.applyWalkLookDelta(dx, dy);
    });
    const endDrag = (e) => {
      this.dragging = false;
      try { this.dom.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    this.dom.addEventListener('pointerup', endDrag);
    this.dom.addEventListener('pointercancel', endDrag);

    // 左下圆形磨砂虚拟小摇杆（支持 360° 拖拽与点击方向，全景纯水平平移 / 漫步操控主角）
    const joyBase = document.getElementById('joyBase');
    const joyKnob = document.getElementById('joyKnob');
    if (joyBase && joyKnob) {
      let joyActive = false;
      let joyPid = null;
      const updateJoyFromEvent = (ev) => {
        const r = joyBase.getBoundingClientRect();
        const cx = r.left + r.width * 0.5, cy = r.top + r.height * 0.5;
        const maxR = Math.max(16, r.width * 0.36);
        let dx = ev.clientX - cx, dy = ev.clientY - cy;
        const d = Math.hypot(dx, dy);
        if (d > maxR) { dx = dx / d * maxR; dy = dy / d * maxR; }
        joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
        this.joyVec.x = dx / maxR;
        this.joyVec.y = dy / maxR;
      };
      const resetJoy = () => {
        joyActive = false;
        joyPid = null;
        this.joyVec.x = 0; this.joyVec.y = 0;
        joyKnob.style.transform = 'translate(0px, 0px)';
        this._resetWalkSprint();
      };
      joyBase.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        joyActive = true;
        joyPid = ev.pointerId;
        try { joyBase.setPointerCapture(ev.pointerId); } catch (_) {}
        updateJoyFromEvent(ev);
      });
      joyBase.addEventListener('pointermove', (ev) => {
        if (!joyActive || (joyPid !== null && ev.pointerId !== joyPid)) return;
        ev.preventDefault();
        updateJoyFromEvent(ev);
      });
      joyBase.addEventListener('pointerup', resetJoy);
      joyBase.addEventListener('pointercancel', resetJoy);
    }
    document.querySelectorAll('.joy-key').forEach(btn => {
      const dir = btn.dataset.dir;
      const map = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
      const v = map[dir] || [0, 0];
      const press = (ev) => { ev.preventDefault(); this.joyVec.x = v[0]; this.joyVec.y = v[1]; };
      const release = () => { this.joyVec.x = 0; this.joyVec.y = 0; };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointerleave', release);
      btn.addEventListener('pointercancel', release);
    });
  }

  _buildStairIndex() {
    this.stairStepBuckets = new Map();
    const all = (this.campus.stairStepsAudit || []).concat(this.campus.walkableExtraSteps || []);
    for (const s of all) {
      const hw = (s.w || 3) * 0.5, hd = (s.depth || 1) * 0.5;
      const r = Math.hypot(hw, hd) + 0.3;
      const x0 = Math.floor((s.cx - r) / 10), x1 = Math.floor((s.cx + r) / 10);
      const z0 = Math.floor((s.cz - r) / 10), z1 = Math.floor((s.cz + r) / 10);
      for (let bx = x0; bx <= x1; bx++) {
        for (let bz = z0; bz <= z1; bz++) {
          const k = bx + ',' + bz;
          if (!this.stairStepBuckets.has(k)) this.stairStepBuckets.set(k, []);
          this.stairStepBuckets.get(k).push(s);
        }
      }
    }
  }

  // 全景左下摇杆与方向键：严格不取反，纯水平平移（controls.target 与 camera.position 同步位移，Y 不变）
  computePanDelta(dt, joyX, joyY, keysSet) {
    // joyY: 推上为负(-1) 下拉为正(+1)；keys: ArrowUp/KeyW 上，ArrowDown/KeyS 下，ArrowLeft/KeyA 左，ArrowRight/KeyD 右
    let fInput = -joyY; // 推上 joyY=-1 → fInput=+1 前进
    let rInput = joyX;  // 推右 joyX=+1 → rInput=+1 右移
    if (keysSet.has('ArrowUp') || keysSet.has('KeyW')) fInput += 1;
    if (keysSet.has('ArrowDown') || keysSet.has('KeyS')) fInput -= 1;
    if (keysSet.has('ArrowRight') || keysSet.has('KeyD')) rInput += 1;
    if (keysSet.has('ArrowLeft') || keysSet.has('KeyA')) rInput -= 1;
    if (Math.abs(fInput) < 1e-6 && Math.abs(rInput) < 1e-6) return new THREE.Vector3(0, 0, 0);

    // 当前视线水平前向 f（target - camera 投影到 XZ）
    const fx0 = this.controls.target.x - this.camera.position.x;
    const fz0 = this.controls.target.z - this.camera.position.z;
    const fl = Math.hypot(fx0, fz0) || 1;
    const fx = fx0 / fl, fz = fz0 / fl;
    // 右方向 right = forward × up = (-fz, 0, fx)
    const rx = -fz, rz = fx;
    const dist = this.camera.position.distanceTo(this.controls.target);
    const speed = Math.max(18, dist * 0.62) * dt;
    const dx = (fx * fInput + rx * rInput) * speed;
    const dz = (fz * fInput + rz * rInput) * speed;
    return new THREE.Vector3(dx, 0, dz); // y 严格为 0
  }

  panOverviewBy(joyX, joyY, keysSet = new Set(), dt = 0.016) {
    const d = this.computePanDelta(dt, joyX, joyY, keysSet);
    this.controls.target.add(d);
    this.camera.position.add(d); // 两者同加水平向量，相机高度 y 与相对仰俯完全不变
  }

  // 自检用：模拟四方向摇杆输入，验证方向不取反且高度严格不变
  verifyPanDirections() {
    const savedPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();
    const y0 = this.camera.position.y;
    // 固定相机朝北 (0,0,-1) 朝目标 (-50, y0, -100)
    this.camera.position.set(-50, y0, -50);
    this.controls.target.set(-50, y0, -100);
    const tests = {};
    const cases = [
      ['pushUp_forward', 0, -1, 'ArrowUp', (d) => d.z < -1e-3],
      ['pullDown_back', 0, 1, 'ArrowDown', (d) => d.z > 1e-3],
      ['pushLeft_left', -1, 0, 'ArrowLeft', (d) => d.x < -1e-3],
      ['pushRight_right', 1, 0, 'ArrowRight', (d) => d.x > 1e-3],
    ];
    for (const [name, jx, jy, key, checkFn] of cases) {
      this.camera.position.set(-50, y0, -50);
      this.controls.target.set(-50, y0, -100);
      const beforeCamY = this.camera.position.y, beforeTgtY = this.controls.target.y;
      this.panOverviewBy(jx, jy, new Set([key]), 0.2);
      const d = new THREE.Vector3().subVectors(this.camera.position, new THREE.Vector3(-50, y0, -50));
      tests[name] = { ok: checkFn(d) && Math.abs(this.camera.position.y - beforeCamY) < 1e-9 && Math.abs(this.controls.target.y - beforeTgtY) < 1e-9, deltaXZ: [Number(d.x.toFixed(3)), Number(d.z.toFixed(3))], dyCam: this.camera.position.y - beforeCamY };
    }
    this.camera.position.copy(savedPos);
    this.controls.target.copy(savedTarget);
    return { allPassed: Object.values(tests).every(t => t.ok), screenSpacePanning: this.controls.screenSpacePanning, cases: tests };
  }

  applyWalkLookDelta(dx, dy) {
    // 铁律 2 原式：walkYawTarget -= dx * sens，pitch -= dy
    const beforeYaw = this.walkYawTarget, beforePitch = this.pitchTarget;
    if (this.orbit) {
      // 暂停时只改镜头偏角，行走和冲刺仍沿原来的路线。
      if (!this.orbit.paused) this.toggleWalkOrbit();
      this.orbit.angle -= dx * this.sens;
    } else {
      this.walkYawTarget -= dx * this.sens;
    }
    this.pitchTarget -= dy * this.sens;
    return { dYawTarget: this.walkYawTarget - beforeYaw, dPitchTarget: this.pitchTarget - beforePitch };
  }

  applyPostWalkExitViewport(forcePortrait = false) {
    const isP = forcePortrait || isPortraitMobile();
    if (isP) {
      this.camera.fov = 46;
      this.camera.updateProjectionMatrix();
      if (this.cb.onAutoCollapseMinimap) this.cb.onAutoCollapseMinimap();
      const collapsedNow = document.getElementById('minimapBox').classList.contains('collapsed');
      window.__lastPortraitExitInfo = { portraitExitApplied: true, fovAfterExit: this.camera.fov, minimapAutoCollapsed: collapsedNow };
      return window.__lastPortraitExitInfo;
    }
    return { portraitExitApplied: false, fovAfterExit: this.camera.fov };
  }

  setMode(mode, opts = {}) {
    const prev = this.mode;
    this.resetWalkOrbit();
    // 退出漫步处理：手机竖屏 fov 保持 46 并自动收起小地图（铁律 2），同步复位快走与跳跃状态
    if (prev === 'walk' && mode !== 'walk') {
      this._resetWalkSprint();
      this._resetWalkJump();
      // 内部自动判断手机竖屏并设置 fov=46、触发收起小地图回调
      this.applyPostWalkExitViewport(false);
    }

    this.mode = mode;
    this.routeFollow = null;
    if (this.walkAvatar) this.walkAvatar.group.visible = (mode === 'walk' && this.walkViewMode === 'third');
    if (mode === 'overview') {
      this.controls.enabled = true;
      // 注意：从漫步退出到手机竖屏全景时，fov 必须保持上面刚设的 46，绝不可覆盖为 50（铁律 2）
      const keepPortrait46 = (prev === 'walk' && isPortraitMobile());
      if (prev!==mode && !keepPortrait46 && this.camera.fov !== 50) { this.camera.fov = 50; this.camera.updateProjectionMatrix(); }
      if (prev === 'walk') {
        const ov=this.campus.blueprints.camPresets.overview2026;
        this.setPresetView(ov.pos,ov.target,ov.fov);
        if (keepPortrait46) this.applyPostWalkExitViewport(true);
      }
      this.controls.update();
      if (this.cb.onStatusHint) this.cb.onStatusHint('全景模式：左键旋转 · 右键/左下摇杆/方向键水平平移 · 滚轮缩放');
    } else if (mode === 'walk') {
      this.controls.enabled = false;
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
      this.camera.rotation.order = 'YXZ';
      // 默认出生点锁定南坡真斜路坡脚（正对两侧微高步台、临街商铺、五八五医院及医院上方南校门卡口，单股斜向直上西物大道）
      let px = (opts.x !== undefined) ? opts.x : 521.5;
      let pz = (opts.z !== undefined) ? opts.z : 300.0;
      let startYaw = (opts.yaw !== undefined && opts.yaw !== null) ? opts.yaw : -0.24;
      if (this.terrain.pointInBuildingOBB(px, pz, true) || this.terrain.isWater(px, pz)) {
        px = 521.5; pz = 300.0;
      }
      const gy = this.getWalkSurfaceY(px, pz);
      this.walkPos.set(px, gy + this.walkEyeHeight, pz);
      this.walkYaw = startYaw;
      this.walkYawTarget = this.avatarYaw = startYaw;
      this.pitch = -0.10;
      this.pitchTarget = -0.10;
      this._smoothCamDist = 3.85;
      this._resetWalkSprint();
      this._resetWalkJump();
      this._applyWalkCamera();
      if (this.cb.onStatusHint) this.cb.onStatusHint('南坡上山漫步：拖动环视 · 摇杆/WASD 长推2秒触发5×快走 · 空格/右下键三连跳 · V 切视角');
    } else if (mode === 'tour') {
      this.tourPaused = false;
      this.controls.enabled = false;
      this.camera.fov = 48;
      this.camera.updateProjectionMatrix();
      // 从当前相机位置平滑飞入第 0 站（或当前进度下一站）
      if (!opts.keepProgress || this.tourIndex >= this.tourStops.length) this.tourIndex = 0;
      this._startTourTransitTo(this.tourIndex, true);
      if (this.cb.onStatusHint) this.cb.onStatusHint('自动导览：10 站贝塞尔弧线连续转场，可随时切换校园全景或自由漫游');
    } else {
      this.controls.enabled = false;
    }
  }

  _startTourTransitTo(idx, fromCurrentCamera = true) {
    if (!this.tourStops.length) return;
    const stop = this.tourStops[idx % this.tourStops.length];
    const endPos = new THREE.Vector3(stop.camPos.x, stop.camPos.y, stop.camPos.z);
    const endLook = new THREE.Vector3(stop.lookAt.x, stop.lookAt.y, stop.lookAt.z);
    const startPos = fromCurrentCamera ? this.camera.position.clone() : this.tourFromPos.clone();
    if (fromCurrentCamera) {
      this.tourFromLook.copy(this.controls.target);
      // 当前看向点估算：相机前向延伸 80m
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      this.tourFromLook.copy(this.camera.position).addScaledVector(dir, Math.min(140, Math.max(40, endPos.distanceTo(startPos) * 0.5)));
    }
    // 贝塞尔平滑弧线：控制点在中点上方拱起 28% 弦长，并做少量侧向弯曲使弧线更顺滑
    const mid = new THREE.Vector3().addVectors(startPos, endPos).multiplyScalar(0.5);
    const chord = endPos.clone().sub(startPos);
    const side = new THREE.Vector3(-chord.z, 0, chord.x).normalize();
    const arcLift = Math.max(18, Math.min(120, chord.length() * 0.26));
    const c1 = startPos.clone().lerp(mid, 0.55).add(new THREE.Vector3(0, arcLift, 0)).addScaledVector(side, chord.length() * 0.07);
    const c2 = endPos.clone().lerp(mid, 0.55).add(new THREE.Vector3(0, arcLift * 0.85, 0)).addScaledVector(side, chord.length() * 0.07);
    this.tourCurve = new THREE.CubicBezierCurve3(startPos, c1, c2, endPos);
    this.tourLookFrom.copy(this.tourFromLook);
    this.tourLookTo.copy(endLook);
    this.tourPhase = 'transit';
    this.tourTimer = 0;
    if (this.cb.onTourStopChange) this.cb.onTourStopChange(stop, idx);
  }

  jumpToTourStop(idx) {
    if (!this.tourStops.length) return;
    this.tourPaused = false;
    this.tourIndex = ((idx % this.tourStops.length) + this.tourStops.length) % this.tourStops.length;
    if (this.mode !== 'tour') this.setMode('tour', { keepProgress: true });
    else this._startTourTransitTo(this.tourIndex, true);
  }

  teleportTo(x, z, yawRad = null, eyeOffset = 1.68) {
    if (this.mode === 'overview') {
      const gy = Math.max(this.terrain.sampleOfficialY(x, z), this.terrain.sampleTerrainMeshY ? this.terrain.sampleTerrainMeshY(x, z) : -999);
      this.controls.target.set(x, gy + 4, z);
      this.camera.position.set(x - 110, gy + 105, z + 150);
      this.camera.lookAt(this.controls.target);
      this.controls.update();
    } else {
      // 漫步模式下直接落脚
      if (this.terrain.pointInBuildingOBB(x, z, false)) {
        // 微调至最近门点外
        const doors = this.kp.buildingDoors || [];
        if (doors.length) {
          let best = doors[0], bd = Infinity;
          for (const d of doors) {
            const dd = (d.doorX - x) ** 2 + (d.doorZ - z) ** 2;
            if (dd < bd) { bd = dd; best = d; }
          }
          x = best.doorX; z = best.doorZ;
        }
      }
      const gy = this.getWalkSurfaceY(x, z);
      this.walkPos.set(x, gy + eyeOffset, z);
      this.walkYaw = yawRad !== null ? yawRad : this.walkYaw;
      this.resetWalkOrbit();
      this.walkYawTarget = this.avatarYaw = this.walkYaw;
      this.pitchTarget = -0.05;
      this._applyWalkCamera();
    }
  }

  getWalkSurfaceY(x, z) {
    const deck = this.campus.deckAt(x,z);
    if (deck) return deck.topY;
    let gy = this.terrain.sampleTerrainMeshY(x,z);
    if (this.campus && typeof this.campus.roadHeightAt === 'function') {
      const ry = this.campus.roadHeightAt(x, z);
      if (ry !== null && ry !== undefined && ry > gy) gy = ry;
    }
    const sidewalk=this.campus.sidewalkHeightAt(x,z);
    if(sidewalk!==null)gy=Math.max(gy,sidewalk);
    // 索引只含实心踏步、桥面衔接和平台。用实体顶面落脚，坡地台基下的土面可能低数米。
    const k = Math.floor(x / 10) + ',' + Math.floor(z / 10);
    const cand = this.stairStepBuckets.get(k) || [];
    for (const s of cand) {
      const dx = x - s.cx, dz = z - s.cz;
      const co = Math.cos(s.rot || 0), si = Math.sin(s.rot || 0);
      const u = dx * co - dz * si, v = dx * si + dz * co;
      if (Math.abs(u) <= (s.w || 3) * 0.5 + 0.005 && Math.abs(v) <= (s.depth || 1) * 0.5 + 0.005) {
        if (s.topY > gy) gy = s.topY;
      }
    }
    return gy;
  }

  setWalkAvatar(avatar) {
    this.walkAvatar = avatar;
    if (this.walkAvatar) {
      this.walkAvatar.group.visible = (this.mode === 'walk' && this.walkViewMode === 'third');
    }
  }

  // 绕拍只叠加相机偏角，导航、碰撞方向和人物朝向都不随之旋转。
  toggleWalkOrbit() {
    if (this.mode !== 'walk' || this.walkViewMode !== 'third') return;
    if (!this.orbit) {
      this.orbit = { time: 0, angle: 0, focus: 0, paused: false };
      document.body.classList.add('walk-orbit');
    } else if (!this.orbit.paused) {
      this.orbit.paused = true;
    } else {
      // 取最短弧回到正常取景，不倒放整圈。
      const a = this.orbit.angle;
      this.orbit.returnAngle = Math.atan2(Math.sin(a), Math.cos(a));
      this.orbit.returnFocus = this.orbit.focus;
      this.orbit.time = 0;
    }
    this._syncOrbitUI();
  }

  _syncOrbitUI() {
    const btn = this.orbitButton;
    if (!btn) return;
    btn.hidden = this.walkViewMode !== 'third';
    btn.dataset.state = !this.orbit ? 'idle' : this.orbit.paused ? 'paused' : 'playing';
    btn.textContent = !this.orbit ? '↻ 绕一圈' : this.orbit.paused ? '↩ 归位' : 'Ⅱ 停在这';
  }

  resetWalkOrbit() {
    this.orbit = null;
    document.body.classList.remove('walk-orbit');
    this._syncOrbitUI();
  }

  _updateWalkOrbit(dt) {
    const o = this.orbit;
    if (!o) return;
    const ease = t => THREE.MathUtils.smoothstep(t, 0, 1);
    o.time += dt;
    if (o.returnAngle !== undefined) {
      const k = 1 - ease(o.time / .55);
      o.angle = o.returnAngle * k;
      o.focus = o.returnFocus * k;
      if (!k) this.resetWalkOrbit();
    } else if (o.paused) {
      o.focus += (1 - o.focus) * (1 - Math.exp(-dt * 6));
    } else {
      // 前后各转半圈，在正对面停留一秒，起止时缓慢拉近、拉远。
      o.angle = Math.PI * (ease(o.time / 3) + ease((o.time - 4) / 3));
      o.focus = ease(o.time / .85) * ease((7 - o.time) / .85);
      if (o.time >= 7) this.resetWalkOrbit();
    }
  }

  setWalkViewMode(viewMode) {
    this.walkViewMode = (viewMode === 'first') ? 'first' : 'third';
    this.avatarYaw = this.walkYaw;
    this.resetWalkOrbit();
    if (this.walkAvatar) {
      this.walkAvatar.group.visible = (this.mode === 'walk' && this.walkViewMode === 'third');
    }
    if (this.mode === 'walk') this._applyWalkCamera();
    return this.walkViewMode;
  }

  _syncSprintUI() {
    const joyPad = document.getElementById('joyPad');
    const chip = document.getElementById('walkSprintChip');
    const isSprint = this.mode === 'walk' && this.walkSprint.ready && this.walkSprint.enabled;
    if (chip) {
      const wantHidden = !(this.mode === 'walk' && this.walkSprint.ready);
      if (chip.hidden !== wantHidden) chip.hidden = wantHidden;
      chip.classList.toggle('active', this.walkSprint.enabled);
      chip.textContent = this.walkSprint.enabled ? '⚡ 快走 5×' : '🚶 正常 1×';
    }
    if (joyPad) joyPad.classList.toggle('sprinting', isSprint);
  }

  _resetWalkSprint() {
    this.walkSprint.holdSec = 0;
    this.walkSprint.holdDx = 0;
    this.walkSprint.holdDy = 0;
    this.walkSprint.ready = false;
    this._syncSprintUI();
  }

  _updateJumpDotsUI() {
    const dots = document.querySelectorAll('#walkJumpDots i');
    dots.forEach((d, i) => d.classList.toggle('on', i < this.walkJump.count));
    const btn = document.getElementById('walkJumpBtn');
    if (btn) btn.classList.toggle('combo3', this.walkJump.count >= 3);
  }

  _resetWalkJump() {
    this.walkJump.y = 0;
    this.walkJump.vy = 0;
    this.walkJump.count = 0;
    this.walkJump.flip = 0;
    this.walkJump.landSquash = 0;
    this._updateJumpDotsUI();
  }

  triggerWalkJump() {
    if (this.mode !== 'walk') return false;
    if (this.walkJump.count >= 3) return false;
    this.walkJump.count += 1;
    // 1 跳轻跃、2 跳再拔高、3 跳高空 360° 前空翻
    const impulses = [0, 8.6, 10.0, 11.8];
    this.walkJump.vy = impulses[this.walkJump.count];
    if (this.walkJump.count === 3) this.walkJump.flip = 0.001;
    this.walkJump.landSquash = 0;
    this._updateJumpDotsUI();
    const btn = document.getElementById('walkJumpBtn');
    if (btn) {
      btn.classList.add('pressed');
      setTimeout(() => btn.classList.remove('pressed'), 120);
    }
    return true;
  }

  getWalkControlsState() {
    const isSprint5x = this.mode === 'walk' && this.walkSprint.ready && this.walkSprint.enabled;
    return {
      mode: this.mode,
      holdSec: Number(this.walkSprint.holdSec.toFixed(3)),
      sprintReady: this.walkSprint.ready,
      sprintEnabled: this.walkSprint.enabled,
      speedFactor: isSprint5x ? 5 : 1,
      jumpCount: this.walkJump.count,
      jumpY: Number(this.walkJump.y.toFixed(3)),
      jumpFlip: Number(this.walkJump.flip.toFixed(3)),
      x: Number(this.walkPos.x.toFixed(2)),
      z: Number(this.walkPos.z.toFixed(2)),
    };
  }

  _applyWalkCamera() {
    const jy = this.walkJump.y || 0;
    const footY = this.walkPos.y - this.walkEyeHeight;
    if (this.walkAvatar) {
      this.walkAvatar.group.visible = (this.mode === 'walk' && this.walkViewMode === 'third');
      this.walkAvatar.group.position.set(this.walkPos.x, footY + jy, this.walkPos.z);
      this.walkAvatar.group.rotation.set(0, this.avatarYaw, 0);
    }
    if (this.walkViewMode === 'first') {
      this.camera.position.set(this.walkPos.x, this.walkPos.y + jy, this.walkPos.z);
      this.camera.rotation.set(this.pitch, this.walkYaw, 0, 'YXZ');
      return;
    }
    // 肩后第三人称流畅视角 + 防穿墙/防穿坡自动回拉 + 三连跳平顺跟拍
    const yaw = this.walkYaw + (this.orbit?.angle || 0);
    const focus = this.orbit?.focus || 0;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const pitchEff = Math.max(-0.75, Math.min(0.42, this.pitch));
    const maxDist = THREE.MathUtils.lerp(3.85, 2.58, focus);
    let safeDist = maxDist;
    const cosP = Math.cos(pitchEff);
    for (let s = 1; s <= 8; s++) {
      const d = (s / 8) * maxDist;
      const sx = this.walkPos.x - fx * d * cosP;
      const sz = this.walkPos.z - fz * d * cosP;
      const hbCam = this.terrain.pointInBuildingOBB(sx, sz, true);
      if (this.campus.blocksWalk(sx,sz) || (hbCam && hbCam.cat !== 'gate') || (this.campus && this.campus.pointInVestibuleOBB && this.campus.pointInVestibuleOBB(sx, sz))) {
        safeDist = Math.max(0.75, ((s - 1) / 8) * maxDist);
        break;
      }
    }
    this._smoothCamDist += (safeDist - this._smoothCamDist) * .35;
    if (safeDist < maxDist) this._smoothCamDist = Math.min(safeDist, this._smoothCamDist);
    const camDist = this._smoothCamDist;
    const camX = this.walkPos.x - fx * camDist * cosP;
    const camZ = this.walkPos.z - fz * camDist * cosP;
    let camY = this.walkPos.y + 0.72 - Math.sin(pitchEff) * camDist + jy * 0.72;
    // 近景围绕胸口取景，保留地面限高和遮挡检查。
    camY = THREE.MathUtils.lerp(camY, footY + 1.22 - Math.sin(pitchEff) * camDist + jy, focus);
    const camGroundY = this.getWalkSurfaceY(camX, camZ);
    if (camY < camGroundY + 0.65) camY = camGroundY + 0.65;
    this.camera.position.set(camX, camY, camZ);
    const lookX = this.walkPos.x + fx * 6.5;
    const lookZ = this.walkPos.z + fz * 6.5;
    const lookY = this.walkPos.y + 0.14 + Math.sin(pitchEff) * 3.8 + jy * 0.85;
    // 将脚下留给角色栏和地标栏；靠墙自动拉近时也尽量保持肩后取景。
    const drop = (this.camera.aspect < 1 ? .178 : .202) * (6.5 + camDist * cosP);
    const blend = THREE.MathUtils.lerp;
    this.camera.lookAt(blend(lookX, this.walkPos.x, focus),
      blend(lookY - drop, footY + .84 + jy, focus), blend(lookZ, this.walkPos.z, focus));
  }

  startStoryRoute(routeId) {
    const r = this.campus.routeGroups[routeId];
    if (!r) return;
    if (this.mode === 'walk') this.setMode('overview');
    for (const [k, v] of Object.entries(this.campus.routeGroups)) v.group.visible = (k === routeId);
    this.setMode('overview');
    this.routeFollow = { id: routeId, curve: r.curve, t: 0 };
    if (this.cb.onStatusHint) this.cb.onStatusHint('正在沿贴坡金线巡游故事路线…点击「全景」可随时退出金线巡游');
  }

  isHomeView() {
    return this.homePosition && this.camera.position.distanceToSquared(this.homePosition)<.01;
  }

  setPresetView(pos, target, fov = 45, opts = {}) {
    this.routeFollow = null;
    if (!opts.keepRoutesVisible && this.campus && this.campus.routeGroups) {
      for (const v of Object.values(this.campus.routeGroups)) v.group.visible = false;
    }
    if (this.mode !== 'overview') this.setMode('overview', { fromPos: null });
    this.controls.enabled = true;
    // 正北总图按竖屏可见宽度构图，近景仍沿用各自的取景角。
    const overview = pos[1] >= 680 && Math.abs(pos[0]-target[0]) < 1;
    const home = pos===this.campus.blueprints.camPresets.overview2026.pos;
    const portrait=home && this.camera.aspect<.93;
    // 竖屏从东向西顺校园长轴俯瞰。横屏保留正北朝上。
    if(portrait){
      pos=[1340,1075,-96]; target=[543,16,-98];
    }
    this.homePosition=home ? new THREE.Vector3(...pos) : null;
    const span=Math.hypot(pos[0]-target[0],pos[1]-target[1],pos[2]-target[2]);
    const fit = 2*Math.atan((portrait?471:626)/(Math.max(.45,this.camera.aspect)*span)) * 180/Math.PI;
    this.camera.fov = overview ? Math.max(portrait?50:fov,Math.min(100,fit)) : fov;
    this.camera.updateProjectionMatrix();
    this.controls.target.set(target[0], target[1], target[2]);
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.camera.lookAt(this.controls.target);
    this.controls.update();
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.camera.lookAt(this.controls.target);
    this.camera.updateMatrixWorld(true);
  }

  stopStoryRoute() {
    for (const v of Object.values(this.campus.routeGroups)) v.group.visible = false;
    this.routeFollow = null;
  }

  update(dt) {
    dt = Math.min(dt, 0.1);
    if (this.mode === 'overview') {
      // 摇杆与方向键纯水平平移（不取反）
      this.panOverviewBy(this.joyVec.x, this.joyVec.y, this.keys, dt);
      if (this.routeFollow) {
        const rf = this.routeFollow;
        rf.t += dt * 0.032;
        if (rf.t >= 1) rf.t = 0;
        const p = rf.curve.getPointAt(rf.t);
        const p2 = rf.curve.getPointAt(Math.min(1, rf.t + 0.015));
        const gy = this.terrain.sampleOfficialY(p2.x, p2.z);
        this.controls.target.lerp(new THREE.Vector3(p2.x, gy + 4, p2.z), Math.min(1, dt * 5));
        this.camera.position.lerp(new THREE.Vector3(p.x - (p2.x - p.x) * 10, p.y + 46, p.z - (p2.z - p.z) * 10 + 28), Math.min(1, dt * 3));
      }
      this.controls.update();
      // 防止相机钻入地下
      const gy = this.terrain.sampleOfficialY(this.camera.position.x, this.camera.position.z);
      if (this.camera.position.y < gy + 2.5) this.camera.position.y = gy + 2.5;
    } else if (this.mode === 'tour') {
      this._updateTour(dt);
    } else if (this.mode === 'walk') {
      this._updateWalk(dt);
    }
  }

  _updateTour(dt) {
    if (!this.tourStops.length || this.tourPaused) return;
    this.tourTimer += dt;
    if (this.tourPhase === 'transit') {
      const u = Math.min(1, this.tourTimer / this.tourTransDur);
      // easeInOutCubic 平滑缓入缓出
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      const pos = this.tourCurve.getPoint(e);
      this.camera.position.copy(pos);
      const look = new THREE.Vector3().lerpVectors(this.tourLookFrom, this.tourLookTo, e);
      this.camera.lookAt(look);
      if (u >= 1) {
        this.tourPhase = 'dwell';
        this.tourTimer = 0;
        this.tourDwellLook = this.tourLookTo.clone();
      }
    } else {
      // 停留期间轻微绕目标缓推环视
      const stop = this.tourStops[this.tourIndex];
      const basePos = new THREE.Vector3(stop.camPos.x, stop.camPos.y, stop.camPos.z);
      const ang = this.tourTimer * 0.06;
      const off = basePos.clone().sub(stop.lookAt);
      const x = off.x * Math.cos(ang) - off.z * Math.sin(ang);
      const z = off.x * Math.sin(ang) + off.z * Math.cos(ang);
      this.camera.position.set(stop.lookAt.x + x, stop.camPos.y + Math.sin(this.tourTimer * 0.5) * 1.2, stop.lookAt.z + z);
      this.camera.lookAt(stop.lookAt.x, stop.lookAt.y, stop.lookAt.z);
      if (this.tourTimer >= this.tourDwellDur) {
        if (this.tourIndex === this.tourStops.length - 1) {
          this.cb.onTourComplete();
          return;
        }
        this.tourFromPos.copy(this.camera.position);
        this.tourFromLook.set(stop.lookAt.x, stop.lookAt.y, stop.lookAt.z);
        this.tourIndex++;
        // 站间衔接复用 _startTourTransitTo 但保留连续 lookAt（不跳变）
        const sPos = this.camera.position.clone();
        const next = this.tourStops[this.tourIndex];
        const ePos = new THREE.Vector3(next.camPos.x, next.camPos.y, next.camPos.z);
        const eLook = new THREE.Vector3(next.lookAt.x, next.lookAt.y, next.lookAt.z);
        const mid = sPos.clone().add(ePos).multiplyScalar(0.5);
        const chord = ePos.clone().sub(sPos);
        const side = new THREE.Vector3(-chord.z, 0, chord.x).normalize();
        const lift = Math.max(16, Math.min(115, chord.length() * 0.25));
        const c1 = sPos.clone().lerp(mid, 0.5).add(new THREE.Vector3(0, lift, 0)).addScaledVector(side, chord.length() * 0.08);
        const c2 = ePos.clone().lerp(mid, 0.5).add(new THREE.Vector3(0, lift * 0.85, 0)).addScaledVector(side, chord.length() * 0.08);
        this.tourCurve = new THREE.CubicBezierCurve3(sPos, c1, c2, ePos);
        this.tourLookFrom.copy(stop.lookAt ? new THREE.Vector3(stop.lookAt.x, stop.lookAt.y, stop.lookAt.z) : this.tourLookTo);
        this.tourLookTo.copy(eLook);
        this.tourPhase = 'transit';
        this.tourTimer = 0;
        if (this.cb.onTourStopChange) this.cb.onTourStopChange(next, this.tourIndex);
      }
    }
  }

  _updateWalk(dt) {
    this._updateWalkOrbit(dt);
    // 视角平滑：严格使用给定公式更新 target 后平滑逼近
    const turnSmooth = Math.min(1, dt * 18);
    this.walkYaw += (this.walkYawTarget - this.walkYaw) * turnSmooth;
    this.pitch += (this.pitchTarget - this.pitch) * turnSmooth;
    this.pitch = Math.max(-1.38, Math.min(1.38, this.pitch));

    // 键盘方向键/WASD 微调视角
    const keySens = 1.9 * dt;
    if (this.keys.has('KeyQ')) this.walkYawTarget += keySens;
    if (this.keys.has('KeyE')) this.walkYawTarget -= keySens;

    // 移动输入（方向键与 WASD 在漫步中均控制行走，Q/E 转视角，鼠标拖拽主视角）
    let fwd = 0, strafe = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;
    // 摇杆也支持漫步移动（推上 joyVec.y=-1 前进）
    fwd += -this.joyVec.y;
    strafe += this.joyVec.x;

    // 持续朝同一方向推摇杆（或按 WASD/方向键）满 2.0 秒：显示「⚡ 快走 5×」并切入 5 倍速，松开或换向立即恢复 1×
    const inMag = Math.hypot(fwd, strafe);
    if (inMag > 0.35) {
      const ndx = strafe / inMag, ndy = fwd / inMag;
      if (this.walkSprint.holdSec > 0 && (ndx * this.walkSprint.holdDx + ndy * this.walkSprint.holdDy) > 0.78) {
        this.walkSprint.holdSec += dt;
        this.walkSprint.holdDx = this.walkSprint.holdDx * 0.92 + ndx * 0.08;
        this.walkSprint.holdDy = this.walkSprint.holdDy * 0.92 + ndy * 0.08;
        const hl = Math.hypot(this.walkSprint.holdDx, this.walkSprint.holdDy) || 1;
        this.walkSprint.holdDx /= hl;
        this.walkSprint.holdDy /= hl;
      } else {
        this.walkSprint.holdSec = dt;
        this.walkSprint.holdDx = ndx;
        this.walkSprint.holdDy = ndy;
        this.walkSprint.ready = false;
      }
      if (this.walkSprint.holdSec >= 2.0) this.walkSprint.ready = true;
    } else if (this.walkSprint.holdSec > 0 || this.walkSprint.ready) {
      this.walkSprint.holdSec = 0;
      this.walkSprint.holdDx = 0;
      this.walkSprint.holdDy = 0;
      this.walkSprint.ready = false;
    }
    this._syncSprintUI();
    const isSprint5x = this.walkSprint.ready && this.walkSprint.enabled;
    const speedMul = isSprint5x ? 5.0 : ((this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) ? 2.2 : 1.0);

    this.walkMoving = false;
    if (inMag > 1e-4) {
      const roleMult = (this.walkAvatar && typeof this.walkAvatar.getSpeedMult === 'function') ? this.walkAvatar.getSpeedMult() : 1.0;
      const speed = 6.8 * speedMul * roleMult * dt;
      // Three.js YXZ 下，yaw=0 朝 -Z：前向 = (-sin(yaw), 0, -cos(yaw))；右向 = (cos(yaw), 0, -sin(yaw))
      const fx = -Math.sin(this.walkYaw), fz = -Math.cos(this.walkYaw);
      const rx = Math.cos(this.walkYaw), rz = -Math.sin(this.walkYaw);
      let mx = (fx * fwd + rx * strafe), mz = (fz * fwd + rz * strafe);
      const ml = Math.hypot(mx, mz) || 1;
      mx = mx / ml * speed; mz = mz / ml * speed;
      const ox = this.walkPos.x, oz = this.walkPos.z;
      this._tryMoveHorizontal(mx, mz);
      this.walkMoving = Math.hypot(this.walkPos.x - ox, this.walkPos.z - oz) > 1e-4;
    }

    // 三连跳竖直抛物线物理 + 第三跳 360° 空中前空翻 + 落地弹性缓冲
    if (this.walkJump.y > 0 || this.walkJump.vy !== 0) {
      this.walkJump.vy -= 26.0 * dt;
      this.walkJump.y += this.walkJump.vy * dt;
      if (this.walkJump.flip > 0) {
        this.walkJump.flip = Math.min(Math.PI * 2, this.walkJump.flip + dt * 11.2);
      }
      if (this.walkJump.y <= 0) {
        this.walkJump.y = 0;
        this.walkJump.vy = 0;
        this.walkJump.count = 0;
        this.walkJump.flip = 0;
        this.walkJump.landSquash = 1.0;
        this._updateJumpDotsUI();
      }
    } else if (this.walkJump.landSquash > 0) {
      this.walkJump.landSquash = Math.max(0, this.walkJump.landSquash - dt * 6.5);
    }

    // 贴地重力（平滑踏上楼梯踏步与地面台地）
    const targetGroundY = this.getWalkSurfaceY(this.walkPos.x, this.walkPos.z) + this.walkEyeHeight;
    const diff = targetGroundY - this.walkPos.y;
    if (diff < 0) {
      // 下落稍快防悬空
      this.walkPos.y += diff * Math.min(1, dt * 12);
      if (Math.abs(diff) < 0.03) this.walkPos.y = targetGroundY;
    } else {
      // 上台阶平顺抬升（单步高差 ≤0.65m 可踏上去）
      if (diff < 0.85) this.walkPos.y += diff * Math.min(1, dt * 16);
      else this.walkPos.y += Math.min(diff, dt * 5);
    }
    if (this.walkAvatar) {
      if (this.walkViewMode === 'first') {
        this.avatarYaw = this.walkYaw;
      } else if (this.walkMoving) {
        const delta = this.walkYaw + Math.atan2(-strafe, fwd) - this.avatarYaw;
        this.avatarYaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 14));
      }
      const shadow = this.walkAvatar.shadow;
      if (shadow && this.walkViewMode === 'third') {
        const {x,z} = this.walkPos;
        const dx = this.getWalkSurfaceY(x+.24,z) - this.getWalkSurfaceY(x-.24,z);
        const dz = this.getWalkSurfaceY(x,z+.24) - this.getWalkSurfaceY(x,z-.24);
        const c = Math.cos(this.avatarYaw), s = Math.sin(this.avatarYaw);
        shadow.rotation.set(Math.atan((dz*c+dx*s)/.48),0,Math.atan((dz*s-dx*c)/.48));
      }
      this.walkAvatar.update(
        this.walkPos.x,
        this.walkPos.y - this.walkEyeHeight,
        this.walkPos.z,
        this.avatarYaw,
        this.walkMoving,
        dt,
        {
          y: this.walkJump.y,
          count: this.walkJump.count,
          flip: this.walkJump.flip,
          landSquash: this.walkJump.landSquash,
          speedMul,
        }
      );
    }
    this._applyWalkCamera();
  }

  _tryMoveHorizontal(mx, mz) {
    const n = Math.ceil(Math.hypot(mx,mz)/.3);
    if (n > 1) {
      for (let i=0;i<n;i++) this._tryMoveHorizontal(mx/n,mz/n);
      return;
    }
    const tryPos = (x, z) => {
      const hb = this.terrain.pointInBuildingOBB(x, z, true);
      if (hb && hb.cat !== 'gate') return false; // 校门门洞可自由穿行，其余非豁免实体房建严防穿墙
      if (this.campus && this.campus.pointInVestibuleOBB && this.campus.pointInVestibuleOBB(x, z)) return false; // 不穿过门斗玻璃与门垛
      if (this.terrain.isWater(x,z) && !this.campus.deckAt(x,z)) return false;
      return !this.campus.blocksWalk(x,z);
    };
    const x0 = this.walkPos.x, z0 = this.walkPos.z;
    if (tryPos(x0 + mx, z0 + mz)) { this.walkPos.x += mx; this.walkPos.z += mz; }
    else if (tryPos(x0 + mx, z0)) { this.walkPos.x += mx; }
    else if (tryPos(x0, z0 + mz)) { this.walkPos.z += mz; }
  }
}
