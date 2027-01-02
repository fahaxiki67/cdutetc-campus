// 成理工程 · 校友共性功能三大件（v46）：
// 1) 同届校友专属分享页（?cohort=2011 直达 / 个性化返校文案 / 自动匹配年代与专属老照片 / 一键复制分享链接）
// 2) 校园记忆地图（精选校友地标留痕 + 当前 3D 位置/自选地标投钉写记忆 + 一键复制规范投稿交站长审核）
// 3) 毕业纪念短片（自动电影级巡游运镜 + 字幕与年代老照合成，支持 MediaRecorder 导出 .webm，弱环境自动无缝降级影院播放+纪念长图）
import { escapeHtml } from './ui.js?v=48';

const MEMORY_MAP_KEY = 'cdutetc.memory_map_pins.v1';
const COHORT_PREF_KEY = 'cdutetc.my_cohort.v1';

const PRESET_CAMPUS_MEMORIES = [
  { id: 'mem_01', cohort: '2011级', author: '匿名校友', spot: '好汉坡', x: 568, z: 36, cam: [552, 22, 72], target: [570, 16, 12], text: '大一刚来觉得爬好汉坡要命，到大四拖着行李离开那天，倒想再慢悠悠走一遍。' },
  { id: 'mem_02', cohort: '2012级', author: '自动化系校友', spot: '沫若湖拱桥', x: 208, z: -128, cam: [176, 22, -104], target: [216, 13, -138], text: '那年在这里等了一个人整整三年，后来风吹过荷叶，我们各自去了不同的城市。' },
  { id: 'mem_03', cohort: '2008级', author: '老校友', spot: '南坡老街口', x: 545, z: 242, cam: [534, 18, 268], target: [545, 7, 224], text: '08年9月拖着箱子从红色迎新拱门走进去，坡脚那碗五块钱的抄手记到现在。' },
  { id: 'mem_04', cohort: '2014级', author: '经管学院', spot: '老图书馆', x: 765, z: -103, cam: [724, 30, -64], target: [765, 22, -103], text: '二楼微机房抢选修课的手速，和考研那年窗外一直亮到十点的路灯。' },
  { id: 'mem_05', cohort: '2016级', author: '核工系', spot: '中国核聚变博物馆', x: 644, z: -367, cam: [604, 36, -326], target: [644, 22, -367], text: '入学教育第一次听老一辈 585 人的故事，觉得这片山林特别厚重。' },
  { id: 'mem_06', cohort: '2013级', author: '芳林园 308', spot: '主运动场看台', x: 890, z: 86, cam: [842, 34, 128], target: [890, 18, 86], text: '毕业前最后一个晚上，四个人坐在看台吹着肖坝的风，谁也没先提明天几点火车。' },
  { id: 'mem_07', cohort: '2018级', author: '计算机系', spot: '二食堂门口', x: 555, z: -257, cam: [520, 26, -225], target: [555, 18, -257], text: '下课冲二食堂永远是最快的百米冲刺，打一份回锅肉配免费紫菜蛋花汤。' },
  { id: 'mem_08', cohort: '2020级', author: '匿名校友', spot: '西校门卧石', x: 12, z: -31, cam: [-36, 18, 12], target: [12, 6, -31], text: '入学拍了一张，毕业穿学士服又拍了一张，红砂岩校门还是老样子。' },
];

const FILM_STOPS = [
  { title: '西校门 · 故事开始的地方', sub: '乐山肖坝路 222 号', era: 'auto', slot: 'morning_rush', pos: [-44, 22, 22], target: [12, 7, -31], dur: 4.2, photoId: 'P0246' },
  { title: '南坡与好汉坡 · 青春的每一次爬坡', sub: '豆浆热气与早八铃声', era: 'auto', slot: 'morning_rush', pos: [534, 18, 256], target: [558, 10, 152], dur: 4.2, photoId: 'GM004' },
  { title: '沫若湖畔 · 夏日荷风与晚霞', sub: '走过拱桥与林荫道', era: 'auto', slot: 'dusk', pos: [176, 26, -92], target: [256, 13, -156], dur: 4.5, photoId: 'P0115' },
  { title: '图书馆与教学楼 · 挑灯自习的夜晚', sub: '山城夜色里长明的窗灯', era: 'auto', slot: 'night', pos: [650, 38, -42], target: [722, 24, -112], dur: 4.5, photoId: 'GM032' },
  { title: '再见，肖坝路 222 号', sub: '山高路远，沫若湖的风一直记得你', era: 'auto', slot: 'dusk', pos: [410, 145, 290], target: [580, 20, -90], dur: 4.2, photoId: 'P0105' },
];

function loadUserPins() {
  try {
    const raw = localStorage.getItem(MEMORY_MAP_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function saveUserPins(list) {
  try { localStorage.setItem(MEMORY_MAP_KEY, JSON.stringify(list.slice(0, 60))); } catch (_) {}
}

function parsePhotoYear(p) {
  const s = String(p?.displayYear || p?.year || p?.era || '');
  const m = s.match(/(20\d{2}|19\d{2})/);
  return m ? Number(m[1]) : null;
}

export function createAlumniFeaturesModule({
  photoIndex, ui, camCtrl, terrain, campus, renderer, scene, camera,
  onApplyEra, onSetTimeSlot, onJumpTo3D, onStatusHint,
}) {
  const NOW_YEAR = 2026; // 校园基准纪念年

  // =========================================================================
  // 1. 同届校友专属分享页（?cohort=2011 / #cohort=2011 直达 + 个性化返校封面）
  // =========================================================================
  let cohortMask = null;

  function buildCohortStory(enrollYear, gradYear, nick) {
    const ey = Math.max(1998, Math.min(2026, Number(enrollYear) || 2011));
    const gy = Math.max(ey + 1, Math.min(2030, Number(gradYear) || (ey + 4)));
    const yearsSinceGrad = Math.max(0, NOW_YEAR - gy);
    const era = ey <= 2015 ? '2014' : '2026';
    const eraLabel = era === '2014' ? '2014 昔日母校（老图书馆 · 南坡夜市 · 铁架上下铺）' : '2026 今日母校（新图书馆 · 青年影院 · 东区轮滑场）';
    const who = (nick && nick.trim()) ? `${nick.trim()}，` : '';
    const line1 = `${ey} 年秋天，${who}你第一次走进乐山肖坝路 222 号，拖着行李箱走上南坡。`;
    const line2 = gy <= NOW_YEAR
      ? `${gy} 年夏天，你从沫若湖畔出发，告别了爬过无数遍的好汉坡。`
      : `你与母校的故事，正在沫若湖畔和好汉坡继续写下去。`;
    const line3 = yearsSinceGrad > 0
      ? `一晃已经过去了 ${yearsSinceGrad} 年——山城的风未改，母校一直在这里等你回来。`
      : `趁着微风正好，再把西校门、南坡与老图书馆走一遍吧。`;

    // 匹配属于那个在校年代的站内实拍老照片
    const all = photoIndex?.visiblePhotos || [];
    const matched = [];
    for (const p of all) {
      const y = parsePhotoYear(p);
      if (y !== null && y >= ey - 2 && y <= gy + 1) matched.push(p);
    }
    const fallback = matched.length >= 6 ? matched : all.filter(p => {
      const y = parsePhotoYear(p);
      return era === '2014' ? (y !== null && y <= 2016) : (y !== null && y >= 2018);
    });
    const album = (matched.length ? matched : fallback).slice(0, 12);

    return { ey, gy, yearsSinceGrad, era, eraLabel, line1, line2, line3, album };
  }

  function _saveCohortPref(ey, gy, nick) {
    try { localStorage.setItem(COHORT_PREF_KEY, JSON.stringify({ ey, gy, nick: nick || '' })); } catch (_) {}
  }

  function _loadCohortPref() {
    try {
      const raw = localStorage.getItem(COHORT_PREF_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function _renderCohortCard(body, ey, gy, nick) {
    const st = buildCohortStory(ey, gy, nick);
    const shareUrl = `${location.origin}${location.pathname}?cohort=${st.ey}&grad=${st.gy}${nick ? '&nick=' + encodeURIComponent(nick) : ''}`;
    const thumbsHtml = st.album.slice(0, 8).map(p => `
      <button type="button" class="coh-photo-btn" data-coh-pid="${escapeHtml(p.id)}">
        <img src="${p.thumbUrl}" alt="${escapeHtml(photoIndex.formatTitle(p))}" loading="lazy">
        <span>${escapeHtml(photoIndex.formatDateLabel(p))}</span>
      </button>
    `).join('');

    body.innerHTML = `
      <div class="coh-letter">
        <div class="coh-seal">${st.ey}级</div>
        <div class="coh-kicker">成理工程 · 同届校友专属返校页</div>
        <h3>好久不见，${st.ey} 级工院人。</h3>
        <p>${escapeHtml(st.line1)}</p>
        <p>${escapeHtml(st.line2)}</p>
        <p class="coh-highlight">${escapeHtml(st.line3)}</p>
        <div class="coh-match-tag">自动匹配 3D 年代：<strong>${escapeHtml(st.eraLabel)}</strong></div>
      </div>
      <div class="coh-actions">
        <button id="cohEnterCampusBtn" type="button" class="card-btn primary">🏛 回到我的 ${st.ey} 年母校 →</button>
        <button id="cohPlayFilmBtn" type="button" class="card-btn">🎬 生成我的毕业纪念短片</button>
        <button id="cohCopyShareBtn" type="button" class="card-btn">🔗 复制同届专属分享链接</button>
      </div>
      <div class="coh-album-sec">
        <div class="coh-album-head">
          <strong>📷 属于 ${st.ey}—${st.gy} 年代的校园记忆（精选 ${st.album.length} 幅）</strong>
          <button id="cohOpenFullAlbum" type="button" class="mini-pill">逛全部影集</button>
        </div>
        <div class="coh-album-grid">${thumbsHtml || '<p style="font-size:12px;color:#7a6c5a">该年代实拍正在持续征集中，欢迎点击顶部「补图建校」一起补全母校相册。</p>'}</div>
      </div>
    `;

    body.querySelector('#cohEnterCampusBtn').onclick = () => {
      _saveCohortPref(st.ey, st.gy, nick);
      closeCohortModal();
      if (onApplyEra) onApplyEra(st.era);
      if (onJumpTo3D) onJumpTo3D([-44, 24, 24], [12, 8, -31], 46);
      if (onStatusHint) onStatusHint(`欢迎回家，${st.ey}级校友！已为你切换至 ${st.era} 年代校园。`);
    };
    body.querySelector('#cohPlayFilmBtn').onclick = () => {
      _saveCohortPref(st.ey, st.gy, nick);
      closeCohortModal();
      openFilmModal({ enrollYear: st.ey, gradYear: st.gy, nick });
    };
    body.querySelector('#cohCopyShareBtn').onclick = async () => {
      try {
        await navigator.clipboard.writeText(`${st.line1} ${st.line3} 点开直达我们的 ${st.ey} 级成理工程 3D 母校：${shareUrl}`);
        if (onStatusHint) onStatusHint('已复制同届专属分享文案与链接，可直接发同学群！');
      } catch (_) {
        if (onStatusHint) onStatusHint(`专属链接：${shareUrl}`);
      }
    };
    body.querySelector('#cohOpenFullAlbum').onclick = () => {
      closeCohortModal();
      if (ui) {
        ui.galleryFilter = st.era === '2014' ? '2011_2014' : 'all';
        ui.switchView('gallery');
      }
    };
    body.querySelectorAll('[data-coh-pid]').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = photoIndex?.getById?.(btn.dataset.cohPid);
        if (p && ui?.openLightbox) ui.openLightbox(p, st.album);
      });
    });
  }

  function ensureCohortModal() {
    if (cohortMask) return cohortMask;
    cohortMask = document.createElement('div');
    cohortMask.id = 'cohortModal';
    cohortMask.className = 'pc-modal-mask hidden';
    const yearOpts = [];
    for (let y = 2000; y <= 2026; y++) yearOpts.push(`<option value="${y}">${y} 年入学（${y}级）</option>`);
    cohortMask.innerHTML = `
      <div class="pc-dialog coh-dialog" role="dialog" aria-label="同届校友专属返校页">
        <div class="pc-head">
          <strong>🎓 我的成理时光 · 同届校友专属页</strong>
          <button id="cohortCloseBtn" type="button" class="pill-btn">随便逛逛</button>
        </div>
        <div class="coh-picker-bar">
          <label>入学年份 <select id="cohEnrollSel">${yearOpts.join('')}</select></label>
          <label>学制 <select id="cohSpanSel"><option value="4" selected>本科 4 年</option><option value="3">专科 3 年</option><option value="5">5 年</option></select></label>
          <input id="cohNickInput" type="text" maxlength="12" placeholder="你的昵称/专业（选填）">
        </div>
        <div id="cohortBody" class="coh-body"></div>
      </div>
    `;
    document.body.appendChild(cohortMask);
    cohortMask.querySelector('#cohortCloseBtn').onclick = () => closeCohortModal();
    cohortMask.addEventListener('click', (e) => { if (e.target === cohortMask) closeCohortModal(); });

    const rerender = () => {
      const ey = Number(cohortMask.querySelector('#cohEnrollSel').value) || 2011;
      const span = Number(cohortMask.querySelector('#cohSpanSel').value) || 4;
      const nick = cohortMask.querySelector('#cohNickInput').value || '';
      _renderCohortCard(cohortMask.querySelector('#cohortBody'), ey, ey + span, nick);
    };
    cohortMask.querySelector('#cohEnrollSel').addEventListener('change', rerender);
    cohortMask.querySelector('#cohSpanSel').addEventListener('change', rerender);
    cohortMask.querySelector('#cohNickInput').addEventListener('input', rerender);
    return cohortMask;
  }

  function openCohortModal(opts = {}) {
    const m = ensureCohortModal();
    const saved = _loadCohortPref();
    const ey = Number(opts.enrollYear || saved?.ey || 2011);
    const span = opts.gradYear ? Math.max(1, Number(opts.gradYear) - ey) : (saved?.gy ? Math.max(1, saved.gy - ey) : 4);
    const nick = opts.nick !== undefined ? opts.nick : (saved?.nick || '');
    m.querySelector('#cohEnrollSel').value = String(Math.max(2000, Math.min(2026, ey)));
    const spanSel = m.querySelector('#cohSpanSel');
    if (['3', '4', '5'].includes(String(span))) spanSel.value = String(span);
    m.querySelector('#cohNickInput').value = nick;
    _renderCohortCard(m.querySelector('#cohortBody'), ey, ey + (Number(spanSel.value) || 4), nick);
    m.classList.remove('hidden');
  }

  function closeCohortModal() {
    if (cohortMask) cohortMask.classList.add('hidden');
  }

  function checkCohortDeepLink() {
    const params = new URLSearchParams(location.search);
    let cohortVal = params.get('cohort') || params.get('year');
    if (!cohortVal && location.hash.startsWith('#cohort=')) {
      cohortVal = location.hash.slice('#cohort='.length);
    }
    if (!cohortVal) return false;
    const ey = parseInt(cohortVal, 10);
    if (!Number.isFinite(ey) || ey < 1995 || ey > 2026) return false;
    const gradVal = parseInt(params.get('grad') || '', 10);
    const nick = params.get('nick') || '';
    openCohortModal({ enrollYear: ey, gradYear: Number.isFinite(gradVal) ? gradVal : ey + 4, nick });
    return true;
  }

  // =========================================================================
  // 2. 校园记忆地图（精选校友地标记忆 + 自由在当前点位留字 + 审核投稿）
  // =========================================================================
  function renderMemoryMapDrawer(body) {
    const userPins = loadUserPins();
    const allPins = [...userPins.map(p => ({ ...p, isUser: true })), ...PRESET_CAMPUS_MEMORIES];
    body.innerHTML = '';

    const headCard = document.createElement('div');
    headCard.className = 'mem-map-hero';
    headCard.innerHTML = `
      <div class="nb-kicker">📍 成理工程 · 校园记忆地图</div>
      <p>在校园的某个角落留下你的青春注脚。你写下的记忆会立刻保存在本机地图里，也可以一键复制投稿，经站长审核后收录进公网校园记忆墙。</p>
      <div class="mem-form">
        <div class="mem-form-row">
          <select id="memCohortSel">
            <option value="2011级">2011级</option><option value="2008级">2008级</option>
            <option value="2012级">2012级</option><option value="2014级">2014级</option>
            <option value="2016级">2016级</option><option value="2018级">2018级</option>
            <option value="2020级">2020级</option><option value="2024级">2024级</option>
          </select>
          <input id="memAuthorIn" type="text" maxlength="14" placeholder="署名（默认匿名校友）">
        </div>
        <input id="memSpotIn" type="text" maxlength="20" placeholder="地点名（留空自动取当前 3D 所在区域）">
        <textarea id="memTextIn" rows="2" maxlength="120" placeholder="写下发生在这里的一句话记忆（如：那年在这里等了一个人整整三年…）"></textarea>
        <div class="mem-form-acts">
          <button id="memAddHereBtn" type="button" class="card-btn primary">📌 钉在当前 3D 位置</button>
          <button id="memCopyReviewBtn" type="button" class="card-btn">📮 复制投稿交站长审核</button>
        </div>
      </div>
    `;
    body.appendChild(headCard);

    const listEl = document.createElement('div');
    listEl.className = 'mem-pin-list';
    const renderPins = (pins) => {
      listEl.innerHTML = '';
      for (const pin of pins) {
        const card = document.createElement('div');
        card.className = 'info-card mem-pin-card' + (pin.isUser ? ' is-mine' : '');
        card.innerHTML = `
          <div class="mem-pin-head">
            <span class="arc-badge ${pin.isUser ? 'ok' : ''}">${escapeHtml(pin.cohort)} · ${escapeHtml(pin.author || '匿名校友')}</span>
            <span class="mem-pin-spot">📍 ${escapeHtml(pin.spot)}</span>
          </div>
          <p class="mem-pin-text">“${escapeHtml(pin.text)}”</p>
          <div class="mem-pin-foot">
            <button type="button" class="card-btn" data-mem-fly>飞往这里看看 →</button>
            ${pin.isUser ? '<button type="button" class="card-btn" data-mem-del>删除</button>' : '<span class="mem-verified">✓ 精选收录</span>'}
          </div>
        `;
        card.querySelector('[data-mem-fly]').onclick = () => {
          if (ui) ui.closeDrawer();
          if (pin.cam && pin.target && onJumpTo3D) {
            onJumpTo3D(pin.cam, pin.target, 46);
          } else if (onJumpTo3D) {
            const gy = campus?.renderGroundY ? campus.renderGroundY(pin.x, pin.z) : 18;
            onJumpTo3D([pin.x - 28, gy + 18, pin.z + 32], [pin.x, gy + 4, pin.z], 46);
          }
          if (onStatusHint) onStatusHint(`📍 ${pin.spot} · ${pin.cohort}校友：「${pin.text.slice(0, 26)}…」`);
        };
        const delBtn = card.querySelector('[data-mem-del]');
        if (delBtn) {
          delBtn.onclick = () => {
            const next = loadUserPins().filter(x => x.id !== pin.id);
            saveUserPins(next);
            renderMemoryMapDrawer(body);
          };
        }
        listEl.appendChild(card);
      }
    };
    renderPins(allPins);
    body.appendChild(listEl);

    headCard.querySelector('#memAddHereBtn').onclick = () => {
      const text = (headCard.querySelector('#memTextIn').value || '').trim();
      if (!text) {
        if (onStatusHint) onStatusHint('先写下一句你想留在这里的校园记忆吧');
        return;
      }
      const cohort = headCard.querySelector('#memCohortSel').value || '校友';
      const author = (headCard.querySelector('#memAuthorIn').value || '').trim() || '匿名校友';
      const spotInput = (headCard.querySelector('#memSpotIn').value || '').trim();
      const curTarget = camCtrl?.mode === 'walk'
        ? { x: camCtrl.walkPos.x, z: camCtrl.walkPos.z }
        : { x: camCtrl?.controls?.target?.x || 540, z: camCtrl?.controls?.target?.z || 100 };
      const camPos = camCtrl?.camera ? camCtrl.camera.position.toArray().map(n => Number(n.toFixed(1))) : null;
      const gy = campus?.renderGroundY ? campus.renderGroundY(curTarget.x, curTarget.z) : 18;
      const spot = spotInput || (document.getElementById('stCoord')?.textContent || '校园角落');
      const newPin = {
        id: 'umem_' + Date.now(),
        cohort,
        author,
        spot,
        x: Number(curTarget.x.toFixed(1)),
        z: Number(curTarget.z.toFixed(1)),
        cam: camPos || [curTarget.x - 26, gy + 16, curTarget.z + 28],
        target: [Number(curTarget.x.toFixed(1)), Number((gy + 3).toFixed(1)), Number(curTarget.z.toFixed(1))],
        text,
        ts: Date.now(),
      };
      const next = [newPin, ...loadUserPins()];
      saveUserPins(next);
      if (onStatusHint) onStatusHint(`已将记忆钉在「${spot}」！`);
      renderMemoryMapDrawer(body);
    };

    headCard.querySelector('#memCopyReviewBtn').onclick = async () => {
      const text = (headCard.querySelector('#memTextIn').value || '').trim();
      const cohort = headCard.querySelector('#memCohortSel').value || '校友';
      const author = (headCard.querySelector('#memAuthorIn').value || '').trim() || '匿名校友';
      const spot = (headCard.querySelector('#memSpotIn').value || '').trim() || (document.getElementById('stCoord')?.textContent || '校园角落');
      const latest = loadUserPins()[0];
      const payload = text
        ? `【成理工程校园记忆地图投稿】届别：${cohort}｜署名：${author}｜地点：${spot}｜记忆：${text}`
        : (latest ? `【成理工程校园记忆地图投稿】届别：${latest.cohort}｜署名：${latest.author}｜地点：${latest.spot}（坐标 ${latest.x}, ${latest.z}）｜记忆：${latest.text}` : '');
      if (!payload) {
        if (onStatusHint) onStatusHint('请先写下一条记忆再复制投稿');
        return;
      }
      try {
        await navigator.clipboard.writeText(payload);
        if (onStatusHint) onStatusHint('已复制规范记忆投稿，发给站长审核通过后即可全站展示！');
      } catch (_) {
        if (onStatusHint) onStatusHint('复制失败，请手动选中后发给站长');
      }
    };
  }

  // =========================================================================
  // 3. 毕业纪念短片（自动运镜巡游 + 字幕/老照合成 + .webm 视频保存或长图降级）
  // =========================================================================
  let filmMask = null;
  let filmOverlay = null;
  const filmState = {
    playing: false,
    recording: false,
    stopIdx: 0,
    stopElapsed: 0,
    enrollYear: 2011,
    gradYear: 2015,
    nick: '',
    recorder: null,
    chunks: [],
    compCanvas: null,
    compCtx: null,
    prevEra: '2014',
    photoCache: new Map(),
  };

  function _preloadFilmPhotos() {
    for (const st of FILM_STOPS) {
      const p = photoIndex?.getById?.(st.photoId);
      if (!p || filmState.photoCache.has(st.photoId)) continue;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = p.thumbUrl;
      filmState.photoCache.set(st.photoId, img);
    }
  }

  function ensureFilmOverlay() {
    if (filmOverlay) return filmOverlay;
    filmOverlay = document.createElement('div');
    filmOverlay.id = 'filmCinemaOverlay';
    filmOverlay.className = 'film-cinema-overlay hidden';
    filmOverlay.innerHTML = `
      <div class="film-top-bar">
        <span id="filmRecBadge" class="film-rec-badge">🎬 毕业纪念短片放映中</span>
        <button id="filmStopBtn" type="button" class="pill-btn primary">结束放映</button>
      </div>
      <div class="film-caption-box">
        <div id="filmSubKicker" class="film-kicker"></div>
        <h3 id="filmMainTitle"></h3>
        <p id="filmSubLine"></p>
      </div>
    `;
    const stage = document.getElementById('stage');
    if (stage) stage.appendChild(filmOverlay);
    filmOverlay.querySelector('#filmStopBtn').onclick = () => stopFilm(false);
    return filmOverlay;
  }

  function startFilm({ enrollYear = 2011, gradYear = 2015, nick = '', recordVideo = true } = {}) {
    if (!camCtrl || !renderer) return;
    _preloadFilmPhotos();
    filmState.enrollYear = enrollYear;
    filmState.gradYear = gradYear;
    filmState.nick = nick || '';
    filmState.prevEra = campus?.era || '2014';
    const targetEra = enrollYear <= 2015 ? '2014' : '2026';
    if (onApplyEra) onApplyEra(targetEra);

    filmState.playing = true;
    filmState.stopIdx = 0;
    filmState.stopElapsed = 0;
    filmState.recording = false;
    filmState.chunks = [];

    const ov = ensureFilmOverlay();
    ov.classList.remove('hidden');
    document.body.classList.add('film-playing');

    // 如请求录屏且浏览器支持 MediaRecorder + captureStream，建立 960x540 合成画布同步叠印字幕与老照
    if (recordVideo && typeof MediaRecorder !== 'undefined' && HTMLCanvasElement.prototype.captureStream) {
      try {
        if (!filmState.compCanvas) {
          filmState.compCanvas = document.createElement('canvas');
          filmState.compCanvas.width = 960;
          filmState.compCanvas.height = 540;
          filmState.compCtx = filmState.compCanvas.getContext('2d');
        }
        const stream = filmState.compCanvas.captureStream(24);
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : (MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '');
        const rec = mime ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2400000 }) : new MediaRecorder(stream);
        rec.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) filmState.chunks.push(ev.data); };
        rec.onstop = () => {
          if (filmState.chunks.length) {
            const blob = new Blob(filmState.chunks, { type: mime || 'video/webm' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `成理工程_${filmState.enrollYear}级_毕业纪念短片.webm`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            if (onStatusHint) onStatusHint('🎬 毕业纪念短片已生成并开始下载（.webm 视频）！');
          }
        };
        rec.start(250);
        filmState.recorder = rec;
        filmState.recording = true;
      } catch (_) {
        filmState.recording = false;
      }
    }

    const badge = ov.querySelector('#filmRecBadge');
    if (badge) {
      badge.textContent = filmState.recording
        ? '🔴 正在录制毕业纪念短片（完成后自动下载 .webm）'
        : '🎬 毕业纪念短片放映中（浏览器不支持直录，播放结束后可保存纪念明信片）';
    }

    _enterFilmStop(0);
  }

  function _enterFilmStop(idx) {
    const st = FILM_STOPS[idx];
    if (!st) return;
    if (onSetTimeSlot && st.slot) onSetTimeSlot(st.slot);
    if (onJumpTo3D) onJumpTo3D(st.pos, st.target, 45);
    const ov = ensureFilmOverlay();
    ov.querySelector('#filmSubKicker').textContent = `${filmState.enrollYear}—${filmState.gradYear} · 成理工程毕业纪念短片 · ${idx + 1}/${FILM_STOPS.length}`;
    ov.querySelector('#filmMainTitle').textContent = st.title;
    ov.querySelector('#filmSubLine').textContent = idx === FILM_STOPS.length - 1 && filmState.nick
      ? `${filmState.nick}，${st.sub}`
      : st.sub;
  }

  function stopFilm(completed = false) {
    if (!filmState.playing) return;
    filmState.playing = false;
    document.body.classList.remove('film-playing');
    if (filmOverlay) filmOverlay.classList.add('hidden');
    if (filmState.recorder && filmState.recorder.state !== 'inactive') {
      try { filmState.recorder.stop(); } catch (_) {}
    }
    filmState.recorder = null;
    if (completed && !filmState.recording && onStatusHint) {
      onStatusHint('🎬 毕业纪念短片放映完毕！你可以随时点击「拍照」保存这一刻的 3:4 校友明信片。');
    }
  }

  function updateFilm(dt) {
    if (!filmState.playing) return;
    const st = FILM_STOPS[filmState.stopIdx];
    if (!st) { stopFilm(true); return; }

    filmState.stopElapsed += dt;
    const u = Math.min(1, filmState.stopElapsed / st.dur);

    // 柔和电影推轨缓动
    const driftX = Math.sin(u * Math.PI * 0.65) * 14;
    const driftY = u * 4.5;
    camera.position.set(st.pos[0] + driftX, st.pos[1] + driftY, st.pos[2] - u * 10);
    camera.lookAt(st.target[0], st.target[1], st.target[2]);

    // 录制合成帧（3D 画面 + 胶片黑边 + 年代老照画中画 + 诗意字幕）
    if (filmState.recording && filmState.compCtx && renderer?.domElement) {
      const ctx = filmState.compCtx;
      const cw = filmState.compCanvas.width, ch = filmState.compCanvas.height;
      try {
        ctx.drawImage(renderer.domElement, 0, 0, cw, ch);
      } catch (_) {}
      // 上下影院黑边
      ctx.fillStyle = 'rgba(18, 14, 11, 0.88)';
      ctx.fillRect(0, 0, cw, 44);
      ctx.fillRect(0, ch - 88, cw, 88);
      // 叠印对应老照片画中画
      const phImg = filmState.photoCache.get(st.photoId);
      if (phImg && phImg.complete && phImg.naturalWidth > 0) {
        ctx.save();
        ctx.fillStyle = '#fff9ef';
        ctx.fillRect(cw - 196, 56, 176, 124);
        ctx.drawImage(phImg, cw - 190, 62, 164, 100);
        ctx.fillStyle = '#6c5a46';
        ctx.font = '11px sans-serif';
        ctx.fillText('母校实拍老照', cw - 188, 174);
        ctx.restore();
      }
      ctx.fillStyle = '#f8e6c0';
      ctx.font = '600 13px sans-serif';
      ctx.fillText(`成理工程 · ${filmState.enrollYear}—${filmState.gradYear} 毕业纪念短片`, 24, 27);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 24px serif';
      ctx.fillText(st.title, 24, ch - 46);
      ctx.fillStyle = '#e6d8c0';
      ctx.font = '15px sans-serif';
      ctx.fillText(filmState.nick && filmState.stopIdx === FILM_STOPS.length - 1 ? `${filmState.nick}，${st.sub}` : st.sub, 24, ch - 20);
    }

    if (filmState.stopElapsed >= st.dur) {
      filmState.stopIdx++;
      filmState.stopElapsed = 0;
      if (filmState.stopIdx >= FILM_STOPS.length) {
        stopFilm(true);
      } else {
        _enterFilmStop(filmState.stopIdx);
      }
    }
  }

  function ensureFilmModal() {
    if (filmMask) return filmMask;
    filmMask = document.createElement('div');
    filmMask.id = 'filmModal';
    filmMask.className = 'pc-modal-mask hidden';
    const yearOpts = [];
    for (let y = 2000; y <= 2026; y++) yearOpts.push(`<option value="${y}">${y} 级</option>`);
    const canRec = typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
    filmMask.innerHTML = `
      <div class="pc-dialog" role="dialog" aria-label="生成毕业纪念短片" style="width:min(460px,92vw)">
        <div class="pc-head">
          <strong>🎬 毕业纪念短片 · 一键漫游成片</strong>
          <button id="filmModalClose" type="button" class="pill-btn">关闭</button>
        </div>
        <div class="pc-body" style="display:block;padding:14px">
          <p style="font-size:12.5px;color:#5a4d3e;line-height:1.6;margin:0 0 10px">
            自动串联<strong>西校门 → 南坡好汉坡 → 沫若湖晚霞 → 图书馆夜色 → 校园全景回望</strong> 5 个电影机位，并叠印你的年代老照与专属结语（全程约 22 秒）。
          </p>
          <div class="mem-form-row" style="margin-bottom:8px">
            <label style="font-size:12px">入学届别 <select id="filmEnrollSel">${yearOpts.join('')}</select></label>
            <input id="filmNickIn" type="text" maxlength="12" placeholder="署名昵称（选填）">
          </div>
          <p style="font-size:11.5px;color:#7d6d5a;margin:0 0 12px">${canRec ? '✓ 当前浏览器支持本地实时合成并下载 .webm 视频（零上传，纯本机生成）。' : 'ℹ 当前设备将采用影院级全屏自动放映模式，放映结束可保存纪念明信片。'}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button id="filmStartRecBtn" type="button" class="card-btn primary">${canRec ? '🎬 开始放映并导出视频' : '🎬 开始沉浸放映'}</button>
            ${canRec ? '<button id="filmWatchOnlyBtn" type="button" class="card-btn">仅在线放映（不下载）</button>' : ''}
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(filmMask);
    filmMask.querySelector('#filmModalClose').onclick = () => filmMask.classList.add('hidden');
    filmMask.addEventListener('click', (e) => { if (e.target === filmMask) filmMask.classList.add('hidden'); });
    const launch = (rec) => {
      const ey = Number(filmMask.querySelector('#filmEnrollSel').value) || 2011;
      const nick = filmMask.querySelector('#filmNickIn').value || '';
      filmMask.classList.add('hidden');
      startFilm({ enrollYear: ey, gradYear: ey + 4, nick, recordVideo: rec });
    };
    filmMask.querySelector('#filmStartRecBtn').onclick = () => launch(canRec);
    const wo = filmMask.querySelector('#filmWatchOnlyBtn');
    if (wo) wo.onclick = () => launch(false);
    return filmMask;
  }

  function openFilmModal(opts = {}) {
    const m = ensureFilmModal();
    const saved = _loadCohortPref();
    const ey = Number(opts.enrollYear || saved?.ey || 2011);
    m.querySelector('#filmEnrollSel').value = String(Math.max(2000, Math.min(2026, ey)));
    m.querySelector('#filmNickIn').value = opts.nick !== undefined ? opts.nick : (saved?.nick || '');
    m.classList.remove('hidden');
  }

  return {
    openCohortModal,
    closeCohortModal,
    checkCohortDeepLink,
    renderMemoryMapDrawer,
    openFilmModal,
    startFilm,
    stopFilm,
    updateFilm,
    isFilmPlaying: () => filmState.playing,
  };
}
