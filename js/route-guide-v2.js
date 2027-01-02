// 成理工程 · 沉浸式步行故事路线导览（v46）
// 基于 story_routes_on_road.json 真实 3D 坐标实时测算已走距离、剩余距离与累计爬升高度；
// 支持站点叙事卡片、沿途老照片直连、第一人称步行跟随 / 高空俯瞰切换、暂停/跳站与随时接管自由漫游。
import * as THREE from 'three';

const ROUTE_STOPS_META = {
  route_zaoba: {
    goalName: '第一教学楼',
    tagline: '7:45 从南坡出发，一口气爬完好汉坡赶早八',
    stops: [
      { frac: 0.02, name: '南坡街口 · 早点摊前', photos: ['GM004', 'GM062'], copy: '豆浆油条还没吃完，手机闹钟已经响了第三遍。背上书包，今天早八可不能迟到。' },
      { frac: 0.24, name: '五八五医院与南校门', photos: ['GM010', 'P0273'], copy: '走过红十字牌与南门闸口，前面就是整段早八路最磨人的爬坡。' },
      { frac: 0.50, name: '好汉坡中段', photos: ['P0265', 'GM012'], copy: '离上课还有 5 分钟，腿已经开始发酸——你还记得当年爬到这里有多喘吗？' },
      { frac: 0.76, name: '沫若广场与图书馆南侧', photos: ['GM003', 'GM032'], copy: '终于爬上台地！眼前豁然开朗，风里能闻到湖边桂花与林荫的味道。' },
      { frac: 0.98, name: '第一教学楼', photos: ['P0036', 'GM005'], copy: '踩着预备铃冲进一教教室，后排靠窗的座位还在等你。' },
    ],
  },
  route_585: {
    goalName: '中国核聚变博物馆',
    tagline: '从西校门红砂岩门阙一路走向 585 核工业三线记忆',
    stops: [
      { frac: 0.02, name: '西校门与校名卧石', photos: ['P0246', 'GM030'], copy: '乐山肖坝路 222 号，当年拖着行李箱第一次抬头看见的地方。' },
      { frac: 0.28, name: '林荫校道与沫若湖畔', photos: ['P0115', 'P0151'], copy: '穿过西门广场顺坡缓行，左手是碧波荷塘，右手是层层绿荫。' },
      { frac: 0.58, name: '半山台地与实验楼群', photos: ['P0258', 'P0259'], copy: '成理工程依山而建的层次感在这里一览无余。' },
      { frac: 0.97, name: '中国核聚变博物馆（585 旧址）', photos: ['GM078', 'P0274'], copy: '1965 年核工业 585 所在此启程，“人造太阳”的种子留在这片山林间。' },
    ],
  },
  route_dryfan: {
    goalName: '主运动场',
    tagline: '芳林园下课冲食堂，傍晚再去主运动场吹吹晚风',
    stops: [
      { frac: 0.03, name: '芳林园学生公寓', photos: ['GM063', 'GM058'], copy: '下课回寝室放好课本，喊上室友准备出发干饭。' },
      { frac: 0.34, name: '林荫坡道转角', photos: ['P0255', 'P0253'], copy: '傍晚的坡道上满是端着饭盒、抱着篮球说说笑笑的同学。' },
      { frac: 0.62, name: '二食堂与生活区', photos: ['P0063', 'P0233'], copy: '热腾腾的干锅、豆花饭和窗口阿姨的勺子，是大学四年最踏实的烟火气。' },
      { frac: 0.96, name: '主运动场与西看台', photos: ['P0105', 'GM018'], copy: '晚风掠过跑道和看台，有人夜跑，有人坐着聊毕业后的打算。' },
    ],
  },
  route_mohuo_lake: {
    goalName: '沫若图书馆前坪',
    tagline: '从西门广场绕行沫若湖荷风，一路散步到图书馆',
    stops: [
      { frac: 0.02, name: '西校门迎宾广场', photos: ['P0247', 'GM024'], copy: '不赶课的周末午后，最适合从西校门慢悠悠往湖边走。' },
      { frac: 0.30, name: '沫若湖亲水栈道与拱桥', photos: ['P0115', 'P0252'], copy: '夏天的荷叶挨挨挤挤，跌水坝哗哗作响，是校园里最安静的一角。' },
      { frac: 0.62, name: '环湖林荫道', photos: ['P0119', 'P0257'], copy: '树影落在石板路上，多少次背单词、散心都走过这段路。' },
      { frac: 0.97, name: '沫若图书馆前坪', photos: ['GM032', 'P0249'], copy: '走到图书馆台阶前停下，想起那些在阅览室泡到闭馆的夜晚。' },
    ],
  },
};

export function computeRouteMetrics(points) {
  if (!Array.isArray(points) || points.length < 2) {
    return { cumDist: [0], cumClimb: [0], totalDist: 0, totalClimb: 0, minElev: 0, maxElev: 0 };
  }
  const cumDist = [0];
  const cumClimb = [0];
  let minElev = points[0][1], maxElev = points[0][1];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const dy = b[1] - a[1];
    cumDist.push(cumDist[i - 1] + d);
    cumClimb.push(cumClimb[i - 1] + (dy > 0 ? dy : 0));
    if (b[1] < minElev) minElev = b[1];
    if (b[1] > maxElev) maxElev = b[1];
  }
  return {
    cumDist,
    cumClimb,
    totalDist: cumDist[cumDist.length - 1],
    totalClimb: cumClimb[cumClimb.length - 1],
    minElev,
    maxElev,
  };
}

export function createImmersiveRouteGuide({
  camCtrl, campus, terrain, photoIndex, ui, onSwitchToWalk, onRouteStateChange,
}) {
  const state = {
    active: false,
    routeId: null,
    routeName: '',
    meta: null,
    points: [],
    metrics: null,
    curve: null,
    t: 0,
    paused: false,
    viewMode: 'firstperson', // 'firstperson' | 'aerial'
    currentStopIdx: 0,
  };

  const _tmpPos = new THREE.Vector3();
  const _tmpAhead = new THREE.Vector3();
  const _tmpLook = new THREE.Vector3();
  const _tmpCam = new THREE.Vector3();
  const _metricsCache = new Map();

  function getRouteInfo(routeId) {
    const rawList = campus?.routesOnRoad?.routes || [];
    const raw = rawList.find(r => r.id === routeId);
    if (!raw) return null;
    let m = _metricsCache.get(routeId);
    if (!m) {
      m = computeRouteMetrics(raw.points || []);
      _metricsCache.set(routeId, m);
    }
    const meta = ROUTE_STOPS_META[routeId] || {
      goalName: '终点',
      tagline: raw.name,
      stops: [
        { frac: 0.02, name: '起点', photos: [], copy: '沿校园金色步道开启漫游。' },
        { frac: 0.98, name: '终点', photos: [], copy: '抵达路线终点。' },
      ],
    };
    return { raw, metrics: m, meta };
  }

  function _sampleMetricsAt(t) {
    const m = state.metrics;
    if (!m || !m.cumDist.length) return { dist: 0, remain: 0, climb: 0, totalDist: 0, totalClimb: 0 };
    const maxI = m.cumDist.length - 1;
    const f = Math.max(0, Math.min(1, t)) * maxI;
    const i0 = Math.floor(f), i1 = Math.min(maxI, i0 + 1);
    const frac = f - i0;
    const dist = m.cumDist[i0] + (m.cumDist[i1] - m.cumDist[i0]) * frac;
    const climb = m.cumClimb[i0] + (m.cumClimb[i1] - m.cumClimb[i0]) * frac;
    return {
      dist,
      remain: Math.max(0, m.totalDist - dist),
      climb,
      totalDist: m.totalDist,
      totalClimb: m.totalClimb,
    };
  }

  // 构建沉浸式导览 HUD（复写并升级 #routeBar 为结构化轻卡片）
  let hudEl = null;
  let lastRenderStop = -1;
  let lastMetricBucket = -1;

  function ensureHud() {
    if (hudEl) return hudEl;
    hudEl = document.getElementById('routeImmHud');
    if (!hudEl) {
      hudEl = document.createElement('section');
      hudEl.id = 'routeImmHud';
      hudEl.className = 'route-imm-hud hidden';
      hudEl.setAttribute('aria-label', '沉浸式故事路线导览');
      hudEl.innerHTML = `
        <div class="rih-head">
          <div class="rih-title-row">
            <span id="rihRouteTag" class="rih-tag">故事路线</span>
            <strong id="rihStopTitle">第 1 站</strong>
          </div>
          <button id="rihExitBtn" type="button" class="rih-close" title="结束导览">结束</button>
        </div>
        <div id="rihMetrics" class="rih-metrics"></div>
        <p id="rihCopy" class="rih-copy"></p>
        <div id="rihPhotos" class="rih-photos"></div>
        <div class="rih-controls">
          <button id="rihPrevBtn" type="button" class="rih-btn" title="上一站">‹ 上一站</button>
          <button id="rihPauseBtn" type="button" class="rih-btn primary">暂停</button>
          <button id="rihNextBtn" type="button" class="rih-btn" title="跳过当前路段到下一站">下一站 ›</button>
          <button id="rihViewBtn" type="button" class="rih-btn" title="切换第一人称步行或高空俯瞰">👁 第一视角</button>
          <button id="rihTakeoverBtn" type="button" class="rih-btn" title="在当前位置切入自由漫游">🚶 接管步行</button>
        </div>
      `;
      const stage = document.getElementById('stage');
      if (stage) stage.appendChild(hudEl);
    }

    hudEl.querySelector('#rihExitBtn').onclick = () => stop();
    hudEl.querySelector('#rihPauseBtn').onclick = () => {
      state.paused = !state.paused;
      _syncHudButtons();
    };
    hudEl.querySelector('#rihPrevBtn').onclick = () => jumpToStop(state.currentStopIdx - 1);
    hudEl.querySelector('#rihNextBtn').onclick = () => jumpToStop(state.currentStopIdx + 1);
    hudEl.querySelector('#rihViewBtn').onclick = () => {
      state.viewMode = state.viewMode === 'firstperson' ? 'aerial' : 'firstperson';
      _syncHudButtons();
    };
    hudEl.querySelector('#rihTakeoverBtn').onclick = () => takeoverWalkHere();
    return hudEl;
  }

  function _syncHudButtons() {
    if (!hudEl) return;
    const pauseBtn = hudEl.querySelector('#rihPauseBtn');
    const viewBtn = hudEl.querySelector('#rihViewBtn');
    if (pauseBtn) pauseBtn.textContent = state.paused ? '▶ 继续' : '⏸ 暂停';
    if (viewBtn) viewBtn.textContent = state.viewMode === 'firstperson' ? '🦅 切俯瞰' : '👁 切步行';
  }

  function _renderStopCard(force = false) {
    if (!state.active || !state.meta) return;
    const stops = state.meta.stops;
    let idx = 0;
    for (let i = 0; i < stops.length; i++) {
      if (state.t + 0.015 >= stops[i].frac) idx = i;
    }
    state.currentStopIdx = idx;
    const met = _sampleMetricsAt(state.t);
    const bucket = Math.round(met.dist / 5);
    if (!force && idx === lastRenderStop && bucket === lastMetricBucket) return;
    lastRenderStop = idx;
    lastMetricBucket = bucket;

    const el = ensureHud();
    const stop = stops[idx];
    const nextStop = stops[idx + 1] || null;
    const tagEl = el.querySelector('#rihRouteTag');
    const titleEl = el.querySelector('#rihStopTitle');
    const metEl = el.querySelector('#rihMetrics');
    const copyEl = el.querySelector('#rihCopy');
    const photoWrap = el.querySelector('#rihPhotos');

    if (tagEl) tagEl.textContent = `${state.routeName} · ${idx + 1}/${stops.length}`;
    if (titleEl) titleEl.textContent = `第 ${idx + 1} 站 · ${stop.name}`;

    const distWalked = Math.round(met.dist);
    const distRemain = Math.round(met.remain);
    const climbStr = met.climb.toFixed(1);
    const nextPart = nextStop ? `下一站：${nextStop.name}` : `即将抵达 ${state.meta.goalName}`;
    if (metEl) {
      metEl.innerHTML = `
        <span>📏 已走 <b>${distWalked}m</b></span>
        <span>⛰ 累计爬升 <b>+${climbStr}m</b></span>
        <span>🎯 距${state.meta.goalName} <b>${distRemain}m</b></span>
        <span class="rih-next">${nextPart}</span>
      `;
    }
    if (copyEl) copyEl.textContent = stop.copy;

    if (photoWrap && (force || photoWrap.dataset.stopIdx !== String(idx))) {
      photoWrap.dataset.stopIdx = String(idx);
      photoWrap.innerHTML = '';
      const pids = stop.photos || [];
      let added = 0;
      for (const pid of pids) {
        const p = photoIndex && photoIndex.getById ? photoIndex.getById(pid) : null;
        if (!p) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rih-photo-chip';
        btn.innerHTML = `<img src="${p.thumbUrl}" alt="${p.title || pid}" loading="lazy"><span>${photoIndex.formatDateLabel(p)} · 查看老照</span>`;
        btn.onclick = () => {
          state.paused = true;
          _syncHudButtons();
          if (ui && ui.openLightbox) ui.openLightbox(p);
        };
        photoWrap.appendChild(btn);
        added++;
      }
      photoWrap.style.display = added > 0 ? 'flex' : 'none';
    }
  }

  function start(routeId, opts = {}) {
    const rg = campus?.routeGroups?.[routeId];
    const info = getRouteInfo(routeId);
    if (!rg || !info) return false;

    for (const [k, v] of Object.entries(campus.routeGroups)) {
      v.group.visible = (k === routeId);
    }
    camCtrl.routeFollow = null;
    if (camCtrl.mode !== 'overview') camCtrl.setMode('overview');

    state.active = true;
    state.routeId = routeId;
    state.routeName = opts.name || info.raw.name || '校园故事路线';
    state.meta = info.meta;
    state.points = info.raw.points || [];
    state.metrics = info.metrics;
    state.curve = rg.curve;
    state.t = 0.005;
    state.paused = false;
    state.viewMode = opts.viewMode || 'firstperson';
    state.currentStopIdx = 0;
    lastRenderStop = -1;
    lastMetricBucket = -1;

    const el = ensureHud();
    el.classList.remove('hidden');
    _syncHudButtons();
    _renderStopCard(true);
    document.body.classList.add('route-imm-active');
    if (onRouteStateChange) onRouteStateChange(getSnapshot());
    return true;
  }

  function jumpToStop(idx) {
    if (!state.active || !state.meta) return;
    const stops = state.meta.stops;
    const clamped = Math.max(0, Math.min(stops.length - 1, idx));
    state.t = Math.max(0.002, Math.min(0.992, stops[clamped].frac));
    lastRenderStop = -1;
    _renderStopCard(true);
  }

  function takeoverWalkHere() {
    if (!state.active || !state.curve) return;
    const p = state.curve.getPointAt(Math.max(0, Math.min(1, state.t)));
    const p2 = state.curve.getPointAt(Math.min(1, state.t + 0.015));
    const yaw = Math.atan2(p2.x - p.x, p2.z - p.z);
    stop({ keepRouteLine: true });
    if (onSwitchToWalk) onSwitchToWalk([p.x, p.z], yaw);
  }

  function stop(opts = {}) {
    if (!state.active) return;
    state.active = false;
    state.routeId = null;
    if (!opts.keepRouteLine && campus?.routeGroups) {
      for (const v of Object.values(campus.routeGroups)) v.group.visible = false;
    }
    if (hudEl) hudEl.classList.add('hidden');
    document.body.classList.remove('route-imm-active');
    if (onRouteStateChange) onRouteStateChange(getSnapshot());
  }

  function update(dt) {
    if (!state.active || !state.curve) return;
    if (!state.paused) {
      // 按实际路线长度匀速推进：第一视角约 10.5m/s（舒适快走感，整条约 1.2~2 分钟），俯瞰更快
      const speedMps = state.viewMode === 'firstperson' ? 11.5 : 22.0;
      const total = Math.max(200, state.metrics?.totalDist || 800);
      state.t += (dt * speedMps) / total;
      if (state.t >= 0.995) {
        state.t = 0.995;
        state.paused = true;
        _syncHudButtons();
      }
    }

    const p = state.curve.getPointAt(Math.max(0, Math.min(0.998, state.t)), _tmpPos);
    const lookT = Math.min(0.999, state.t + (state.viewMode === 'firstperson' ? 0.018 : 0.024));
    const p2 = state.curve.getPointAt(lookT, _tmpAhead);
    const gy = campus?.renderGroundY ? campus.renderGroundY(p.x, p.z) : terrain.sampleOfficialY(p.x, p.z);
    const gy2 = campus?.renderGroundY ? campus.renderGroundY(p2.x, p2.z) : terrain.sampleOfficialY(p2.x, p2.z);

    if (state.viewMode === 'firstperson') {
      const bob = state.paused ? 0 : Math.sin(performance.now() * 0.0085) * 0.06;
      _tmpCam.set(p.x, gy + 2.15 + bob, p.z);
      _tmpLook.set(p2.x, gy2 + 1.85, p2.z);
      camCtrl.camera.position.lerp(_tmpCam, Math.min(1, dt * 6.5));
      camCtrl.controls.target.lerp(_tmpLook, Math.min(1, dt * 6.5));
      camCtrl.camera.lookAt(camCtrl.controls.target);
    } else {
      const dx = p2.x - p.x, dz = p2.z - p.z;
      const dl = Math.hypot(dx, dz) || 1;
      _tmpCam.set(p.x - (dx / dl) * 28, gy + 34, p.z - (dz / dl) * 28 + 14);
      _tmpLook.set(p2.x, gy2 + 3.5, p2.z);
      camCtrl.camera.position.lerp(_tmpCam, Math.min(1, dt * 4.0));
      camCtrl.controls.target.lerp(_tmpLook, Math.min(1, dt * 5.0));
      camCtrl.camera.lookAt(camCtrl.controls.target);
    }
    _renderStopCard(false);
  }

  function getSnapshot() {
    return {
      active: state.active,
      routeId: state.routeId,
      routeName: state.routeName,
      stopIndex: state.currentStopIdx,
      viewMode: state.viewMode,
      paused: state.paused,
      metrics: _sampleMetricsAt(state.t),
    };
  }

  return {
    start,
    stop,
    jumpToStop,
    takeoverWalkHere,
    update,
    getRouteInfo,
    getSnapshot,
    isActive: () => state.active,
  };
}
