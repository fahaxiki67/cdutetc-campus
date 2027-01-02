// 成理工程 · 「校园还原档案」与「那些年，我们在南坡吃过的东西」双专题模块（v46）
import { escapeHtml } from './ui.js?v=50';
import { computeRouteMetrics } from './route-guide-v2.js?v=50';

// 全校核心区域核实分级台账（区分实拍+全景双重已核实 / 单向实拍已核实 / 公益艺术复原待补图）
const VERIFICATION_LEDGER = [
  { name: '西校门与校名卧石', zone: '校门与广场', level: 'verified_both', basis: 'cx_01 四控制点同机位校准（误差 < 2.4%）+ 20399515/13882364 两组全景 + P0246–P0248 实拍', eraNote: '2014/2026 双年代已核' },
  { name: '沫若图书馆（新馆）', zone: '图书馆核心区', level: 'verified_both', basis: '13726911/13726912 地面与航拍全景 + GM032/GM036/P0249–P0251 实拍', eraNote: '含室内中庭阅览室' },
  { name: '老图书馆（2014）↔ 青年影院（2026）', zone: '图书馆核心区', level: 'verified_photo', basis: 'GM003 2008 旧馆外景 + GM065–GM068 青年影院舞台内景同址分年代还原', eraNote: '旧馆细节欢迎补老照' },
  { name: '中国核聚变博物馆（585 旧址）', zone: '核工业记忆区', level: 'verified_both', basis: '13726899 外景 + 13726920/21 室内全景 + GM078/P0274', eraNote: '可步入参观环流器展厅' },
  { name: '沫若湖、文心岛与跌水坝', zone: '湖畔景观区', level: 'verified_both', basis: '13726908 临湖全景 + 13726915 航拍 + P0115/P0151/P0252/GM086', eraNote: '三水位高程平场还原' },
  { name: '第一教学楼至七教教学组团', zone: '教学区', level: 'verified_both', basis: '13726903/13726914/13882363 全景 + P0036/P0258–P0260 楼号实拍', eraNote: '一教 101 阶梯教室可进入' },
  { name: '主运动场、看台与东区轮滑场', zone: '运动场馆', level: 'verified_photo', basis: 'P0105/P0254 看台实拍 + P0094–P0100 轮滑场（2014 旧址 / 2026 新场切换）', eraNote: '气膜馆内景待校友补图' },
  { name: '南坡老街与礼士路好汉坡', zone: '南坡生活圈', level: 'verified_photo', basis: 'GM004 2008 街口迎新拱门 + GM010/GM061/GM062/P0265–P0273 街景', eraNote: '逐栋商铺门牌诚邀补全' },
  { name: '肖坝旅游车站与校外路口', zone: '校外周边', level: 'verified_photo', basis: 'P0154 站房波浪檐实拍 + 卫星轮廓配准', eraNote: '老站前广场欢迎补图' },
  { name: '半亩园 / 晨曦园 / 芳林园 / 万景园', zone: '学生公寓', level: 'artistic', basis: '基于卫星轮廓、楼层推算与 P0062/P0238/P0240/GM063 局部实拍公益艺术还原', eraNote: '急需楼栋近景与院落实拍' },
  { name: '一食堂 / 二食堂 / 五食堂内景与门头', zone: '食堂生活区', level: 'artistic', basis: 'P0063/P0233/P0253 窗口与外观实拍结合艺术复原', eraNote: '欢迎补充各食堂招牌与菜品照' },
  { name: '山顶菜园、童年奇遇与动漫彩蛋', zone: '校友互动彩蛋', level: 'artistic', basis: '校友怀旧想象与互动彩蛋场景，非真实建筑测绘', eraNote: '可在返校手记自由开关' },
];

const HISTORICAL_DISAPPEARED = [
  { title: '老图书馆（2014 版）↔ 青年影院（2026 版）', era: '2000s—2014 拆改重建', photoId: 'GM003', basis: '依据 2008 年实拍 GM003 暖土黄错落体量、转角高塔竖排「圖書館」红字及微机房回忆复原，切 2026 显示现青年影院。', jumpEra: '2014', cam: [722, 34, -56], target: [765, 22, -103] },
  { title: '2014 南坡夜市老街与迎新拱门', era: '2008—2014 街区改造前', photoId: 'GM004', basis: '依据 GM004（2008-09-10 南坡迎新拱门）、GM010 小吃摊、GM062 早点铺与 GM061 干锅店还原烟火夜市，2026 切为规整现代摊亭。', jumpEra: '2014', cam: [534, 18, 255], target: [518, 7, 195] },
  { title: '旧式铁架上下铺 6 人寝室', era: '2011—2014 宿舍改造前', photoId: 'P0062', basis: '进入宿舍室内后可一键切换 2014 铁架上下铺与 2026 上床下桌实景。', jumpEra: '2014', cam: [635, 36, -245], target: [610, 18, -280] },
  { title: '东区轮滑场旧址（2014 留白 / 2026 新建）', era: '2014 后新建', photoId: 'P0094', basis: '2014 年代隐藏新建轮滑场以还原当年东区原貌，切换 2026 显示完整轮滑场地与围网。', jumpEra: '2026', cam: [950, 46, 128], target: [912, 20, 96] },
];

const NANPO_FOOD_MEMORIES = [
  { id: 'np_zaodian', name: '坡脚早点铺 · 豆浆包子油条', era: '2006—2016', tag: '早八救命', photoId: 'GM062', desc: '七点四十买上一袋热豆浆和酱肉包，边走边啃爬好汉坡，几乎是每个工院人的早八肌肉记忆。', spot: [546, 18, 256], target: [524, 6, 206] },
  { id: 'np_ganguo', name: '南坡干锅店 · 排骨虾干锅', era: '2008—2021', tag: '寝室聚餐', photoId: 'GM061', desc: '发了生活费或者考完高数，一寝室人围着咕嘟冒泡的干锅配两碗米饭，老板还会多送一盘素菜。', spot: [506, 16, 238], target: [492, 6, 212] },
  { id: 'np_boboji', name: '乐山钵钵鸡与冷串串', era: '2005—至今', tag: '乐山灵魂', photoId: 'GM010', desc: '红油芝麻香飘半条街，素菜几毛一串、荤菜一块出头，下晚自习路过总忍不住抓上一把。', spot: [516, 14, 204], target: [494, 5, 188] },
  { id: 'np_shaokao', name: '南坡夜宵烧烤与炒饭摊', era: '2008—2015', tag: '深夜烟火', photoId: 'P0265', desc: '一排暖黄灯泡底下，炭火滋滋作响，炒饭锅气混着铁板五花肉香味，聊到快锁宿舍门才一路小跑回园。', spot: [522, 16, 198], target: [488, 5, 186] },
  { id: 'np_print', name: '南坡五角打印与期末资料店', era: '2005—至今', tag: '期末救星', photoId: 'P0273', desc: '考前一周永远排长队，U 盘一插就知道你要打哪门课的“重点题库”和课程设计封面。', spot: [548, 17, 224], target: [530, 6, 198] },
  { id: 'np_arch', name: '2008 迎新拱门与南坡街口', era: '2008-09-10', tag: '初见母校', photoId: 'GM004', desc: '红色迎新拱门立在坡脚，拖着大行李箱和父母第一次走进肖坝路 222 号的画面，一辈子忘不掉。', spot: [552, 18, 272], target: [548, 7, 236] },
];

const NANPO_USER_STORAGE = 'cdutetc.nanpo_memories.v1';

function loadUserNanpoNotes() {
  try {
    const raw = localStorage.getItem(NANPO_USER_STORAGE);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function saveUserNanpoNotes(list) {
  try { localStorage.setItem(NANPO_USER_STORAGE, JSON.stringify(list.slice(0, 40))); } catch (_) {}
}

export function createArchiveAndNanpoModule({
  bundle, campus, photoIndex, ui, onApplyEra, onOpenContribute, onOpenSnackShop, onJumpTo3D, onStatusHint,
}) {
  let archiveMask = null;
  let activeTab = 'terrain';

  function _drawElevationProfile(canvas) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#fcf8f0';
    ctx.fillRect(0, 0, w, h);

    const zaoba = (campus?.routesOnRoad?.routes || []).find(r => r.id === 'route_zaoba');
    const pts = zaoba?.points || [[517, -3.1, 315], [557, 10.4, 129], [567, 23, -51], [773, 25.3, -44], [799, 32.3, -228]];
    const met = computeRouteMetrics(pts);
    const baseElev = 368.4; // 官方基准高程（肖坝基准）
    const padL = 46, padR = 18, padT = 22, padB = 30;
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const minY = Math.floor(met.minElev - 2), maxY = Math.ceil(met.maxElev + 4);
    const spanY = Math.max(10, maxY - minY);

    // 网格与标尺
    ctx.strokeStyle = '#e5dccb';
    ctx.lineWidth = 1;
    ctx.font = '11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#6c5f4e';
    for (let k = 0; k <= 4; k++) {
      const gy = padT + (k / 4) * plotH;
      const elevRel = maxY - (k / 4) * spanY;
      ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(w - padR, gy); ctx.stroke();
      ctx.fillText(`${Math.round(baseElev + elevRel)}m`, 4, gy + 4);
    }

    // 面积填充曲线
    const grad = ctx.createLinearGradient(0, padT, 0, h - padB);
    grad.addColorStop(0, 'rgba(171, 48, 36, 0.34)');
    grad.addColorStop(1, 'rgba(171, 48, 36, 0.04)');
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const x = padL + (met.cumDist[i] / Math.max(1, met.totalDist)) * plotW;
      const y = padT + (1 - (pts[i][1] - minY) / spanY) * plotH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineTo(padL + plotW, h - padB);
    ctx.lineTo(padL, h - padB);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const x = padL + (met.cumDist[i] / Math.max(1, met.totalDist)) * plotW;
      const y = padT + (1 - (pts[i][1] - minY) / spanY) * plotH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#9c2d22';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // 关键节点标注
    const markers = [
      { frac: 0.01, label: '南坡山脚' },
      { frac: 0.25, label: '南校门' },
      { frac: 0.50, label: '好汉坡' },
      { frac: 0.98, label: '一教' },
    ];
    ctx.fillStyle = '#2d241b';
    for (const mk of markers) {
      const idx = Math.min(pts.length - 1, Math.floor(mk.frac * (pts.length - 1)));
      const x = padL + (met.cumDist[idx] / Math.max(1, met.totalDist)) * plotW;
      const y = padT + (1 - (pts[idx][1] - minY) / spanY) * plotH;
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = '#ab3024'; ctx.fill();
      ctx.fillStyle = '#2d241b';
      const lx = Math.max(padL + 2, Math.min(w - padR - 46, x - 18));
      ctx.fillText(mk.label, lx, Math.max(padT + 11, y - 9));
    }

    ctx.fillStyle = '#6c5f4e';
    ctx.fillText(`好汉坡上山早八线实测高程剖面 · 全长 ${Math.round(met.totalDist)}m · 累计爬升 +${met.totalClimb.toFixed(1)}m`, padL, h - 8);
  }

  function _renderArchiveTab(body) {
    if (activeTab === 'terrain') {
      body.innerHTML = `
        <div class="arc-grid-stats">
          <div class="arc-stat"><strong>365–405m</strong><span>校园实测海拔区间（平场 DEM）</span></div>
          <div class="arc-stat"><strong>+39.9m</strong><span>南坡→好汉坡→一教实测累计爬升</span></div>
          <div class="arc-stat"><strong>3 级水位</strong><span>沫若湖环岛上湖 / 西下湖 / 西池</span></div>
          <div class="arc-stat"><strong>169+ 栋</strong><span>校内外建筑与平场台地建模</span></div>
        </div>
        <div class="arc-card">
          <h4>📈 山地高程剖面（模型 DEM 实测数据）</h4>
          <p class="arc-note">基于平场削平后的校园 DEM（基准海拔 368.4m）实测导出，建筑占地区与球场已完成水平削平并在高差交界处生成实体挡土墙与台阶。</p>
          <canvas id="arcElevCanvas" width="560" height="190" style="width:100%;height:auto;border:1px solid #e2d7c4;border-radius:10px"></canvas>
        </div>
        <div class="arc-card">
          <h4>🧭 方位与测绘边界声明</h4>
          <p class="arc-note">全校坐标严格以天文正北高清卫星图配准，未按“上北下南”手绘示意图盲猜方位；但本站属于校友公益示意与艺术还原，<strong>未做全校逐栋实地全站仪测绘</strong>，建筑层高与局部立面持续欢迎校友实拍纠偏。</p>
        </div>
      `;
      const cv = body.querySelector('#arcElevCanvas');
      if (cv) _drawElevationProfile(cv);
    } else if (activeTab === 'satellite') {
      body.innerHTML = `
        <div class="arc-card">
          <h4>🛰 卫星底图 × 3D 校园模型叠加对照</h4>
          <p class="arc-note">拖动下方透明度滑块，直接核对 3D 校园地形、路网、建筑轮廓与卫星航拍图的位置吻合度。</p>
          <div class="arc-overlay-box">
            <img src="./assets/web_ready_assets/minimap/minimap_sat.webp?v=50" alt="成理工程卫星图" class="arc-ov-base">
            <img id="arcModelOverlayImg" src="./assets/web_ready_assets/minimap/minimap_terrain.webp?v=50" alt="3D 校园模型平面图" class="arc-ov-top" style="opacity:0.55">
          </div>
          <label class="arc-slider-row">
            <span>卫星图</span>
            <input id="arcOverlayRange" type="range" min="0" max="100" value="55">
            <span>3D 模型（<b id="arcOverlayPct">55%</b>）</span>
          </label>
        </div>
      `;
      const rng = body.querySelector('#arcOverlayRange');
      const img = body.querySelector('#arcModelOverlayImg');
      const pct = body.querySelector('#arcOverlayPct');
      if (rng && img) {
        rng.addEventListener('input', () => {
          img.style.opacity = String(Number(rng.value) / 100);
          if (pct) pct.textContent = `${rng.value}%`;
        });
      }
    } else if (activeTab === 'compare') {
      const items = ui?.compareItems || [];
      const cards = items.slice(0, 6).map((c, idx) => `
        <div class="arc-mini-card">
          <div class="arc-mini-head">
            <strong>${escapeHtml(c.title || '对照机位')}</strong>
            <span class="arc-badge ${c.mode === 'slider' ? 'ok' : ''}">${c.mode === 'slider' ? '同机位校准' : '双图对照'}</span>
          </div>
          <p>${escapeHtml(c.caption || '')}</p>
          <button type="button" class="card-btn" data-open-cmp="${idx}">打开对照视图 →</button>
        </div>
      `).join('');
      body.innerHTML = `
        <div class="arc-card">
          <h4>📷 实拍与 3D 同机位校准进度</h4>
          <p class="arc-note">目前西校门正面（cx_01）已完成 4 控制点 / 2 验证点光学校准（重投影误差 &lt; 2.4%），其余 11 组以清晰双图方式呈现，诚邀校友提供更多同机位正立面高清实拍。</p>
          <div class="arc-mini-grid">${cards}</div>
        </div>
      `;
      body.querySelectorAll('[data-open-cmp]').forEach(btn => {
        btn.addEventListener('click', () => {
          closeArchiveModal();
          if (ui) {
            ui.cmpPairIndex = Number(btn.dataset.openCmp) || 0;
            ui.switchView('compare');
          }
        });
      });
    } else if (activeTab === 'history') {
      const rows = HISTORICAL_DISAPPEARED.map((h, idx) => {
        const p = photoIndex?.getById ? photoIndex.getById(h.photoId) : null;
        return `
          <div class="arc-hist-card">
            ${p ? `<img src="${p.thumbUrl}" alt="${escapeHtml(h.title)}" class="arc-hist-thumb" data-open-pid="${escapeHtml(p.id)}">` : ''}
            <div class="arc-hist-info">
              <div class="arc-mini-head"><strong>${escapeHtml(h.title)}</strong><span class="arc-badge">${escapeHtml(h.era)}</span></div>
              <p>${escapeHtml(h.basis)}</p>
              <div class="arc-hist-acts">
                <button type="button" class="card-btn primary" data-hist-fly="${idx}">飞去 3D 现场看看</button>
                ${p ? `<button type="button" class="card-btn" data-open-pid="${escapeHtml(p.id)}">看历史依据照</button>` : ''}
              </div>
            </div>
          </div>
        `;
      }).join('');
      body.innerHTML = `
        <div class="arc-card">
          <h4>🏛 已消失 / 改建建筑复原依据</h4>
          <p class="arc-note">凡已拆除或大规模改建的校园建筑，均标明所依据的历史照片编号与年代，并在 3D 场景内通过「2014 昔日 / 2026 今日」双年代同址切换。</p>
          <div class="arc-hist-list">${rows}</div>
        </div>
      `;
      body.querySelectorAll('[data-hist-fly]').forEach(btn => {
        btn.addEventListener('click', () => {
          const item = HISTORICAL_DISAPPEARED[Number(btn.dataset.histFly)];
          if (!item) return;
          closeArchiveModal();
          if (onApplyEra) onApplyEra(item.jumpEra);
          if (onJumpTo3D) onJumpTo3D(item.cam, item.target, 46);
        });
      });
      body.querySelectorAll('[data-open-pid]').forEach(el => {
        el.addEventListener('click', () => {
          const p = photoIndex?.getById?.(el.dataset.openPid);
          if (p && ui?.openLightbox) ui.openLightbox(p);
        });
      });
    } else if (activeTab === 'ledger') {
      const labelMap = {
        verified_both: ['照片+全景双重已核', 'ok'],
        verified_photo: ['实拍已核实', 'mid'],
        artistic: ['公益艺术复原 · 待补图', 'todo'],
      };
      const rows = VERIFICATION_LEDGER.map(item => {
        const [lbl, cls] = labelMap[item.level] || ['待核', 'todo'];
        return `
          <div class="arc-ledger-row">
            <div class="arc-ledger-main">
              <div class="arc-mini-head">
                <strong>${escapeHtml(item.name)}</strong>
                <span class="arc-badge ${cls}">${lbl}</span>
              </div>
              <div class="arc-ledger-sub">${escapeHtml(item.zone)} · ${escapeHtml(item.eraNote)}</div>
              <p>${escapeHtml(item.basis)}</p>
            </div>
            ${item.level !== 'verified_both' ? `<button type="button" class="card-btn arc-contrib-mini" data-contrib-bld="${escapeHtml(item.name)}">📷 我有照片</button>` : ''}
          </div>
        `;
      }).join('');
      body.innerHTML = `
        <div class="arc-card">
          <h4>📋 全校区域核实进度台账（诚实区分已核与艺术复原）</h4>
          <p class="arc-note">绿色为已获多角度实拍或 360° 全景核验区域；橙色为依据卫星轮廓与少量资料所做的艺术复原，欢迎老校友随手补图。</p>
          <div class="arc-ledger-list">${rows}</div>
        </div>
      `;
      body.querySelectorAll('[data-contrib-bld]').forEach(btn => {
        btn.addEventListener('click', () => {
          closeArchiveModal();
          if (onOpenContribute) onOpenContribute(btn.dataset.contribBld);
        });
      });
    }
  }

  function ensureArchiveModal() {
    if (archiveMask) return archiveMask;
    archiveMask = document.createElement('div');
    archiveMask.id = 'archiveModal';
    archiveMask.className = 'pc-modal-mask hidden';
    archiveMask.innerHTML = `
      <div class="pc-dialog arc-dialog" role="dialog" aria-label="成理工程校园还原档案">
        <div class="pc-head">
          <strong>📐 校园还原档案 · 透明核验台账</strong>
          <button id="archiveCloseBtn" type="button" class="pill-btn">关闭</button>
        </div>
        <div class="arc-tabs" role="tablist">
          <button type="button" class="arc-tab active" data-arc-tab="terrain">⛰ 地形高程</button>
          <button type="button" class="arc-tab" data-arc-tab="satellite">🛰 卫星叠加</button>
          <button type="button" class="arc-tab" data-arc-tab="compare">📷 同机位对照</button>
          <button type="button" class="arc-tab" data-arc-tab="history">🏛 历史建筑依据</button>
          <button type="button" class="arc-tab" data-arc-tab="ledger">📋 核实分级台账</button>
        </div>
        <div id="archiveModalBody" class="arc-body"></div>
      </div>
    `;
    document.body.appendChild(archiveMask);
    archiveMask.querySelector('#archiveCloseBtn').onclick = () => closeArchiveModal();
    archiveMask.addEventListener('click', (e) => { if (e.target === archiveMask) closeArchiveModal(); });
    archiveMask.querySelectorAll('[data-arc-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.arcTab;
        archiveMask.querySelectorAll('[data-arc-tab]').forEach(b => b.classList.toggle('active', b === btn));
        _renderArchiveTab(archiveMask.querySelector('#archiveModalBody'));
      });
    });
    return archiveMask;
  }

  function openArchiveModal(tab = 'terrain') {
    activeTab = tab;
    const m = ensureArchiveModal();
    m.querySelectorAll('[data-arc-tab]').forEach(b => b.classList.toggle('active', b.dataset.arcTab === activeTab));
    _renderArchiveTab(m.querySelector('#archiveModalBody'));
    m.classList.remove('hidden');
  }

  function closeArchiveModal() {
    if (archiveMask) archiveMask.classList.add('hidden');
  }

  // ---------------- 「那些年，我们在南坡吃过的东西」专题抽屉渲染 ----------------
  function renderNanpoFoodDrawer(body) {
    const userNotes = loadUserNanpoNotes();
    const nanpoPhotos = (photoIndex?.visiblePhotos || []).filter(p => p.regionId === 'south_slope');
    body.innerHTML = '';

    const intro = document.createElement('div');
    intro.className = 'nanpo-banner';
    intro.innerHTML = `
      <div class="nb-kicker">🏮 乐山肖坝路 · 南坡生活圈专题</div>
      <h3>那些年，我们在南坡吃过的东西</h3>
      <p>从 2008 年坡脚的迎新拱门，到早八来不及吃的豆浆油条、深夜灯火里的干锅烧烤与五角打印店——南坡装着一代代成理工程人最热乎的大学烟火。</p>
      <div class="nb-acts">
        <button type="button" class="card-btn primary" id="nbOpenShop">🍢 逛南坡小吃铺（金币直买）</button>
        <button type="button" class="card-btn" id="nbFlyNanpo">🚶 飞往 2014 南坡夜市</button>
        <button type="button" class="card-btn" id="nbNightNanpo">🌙 切夜景看南坡灯火</button>
      </div>
    `;
    body.appendChild(intro);
    intro.querySelector('#nbOpenShop').onclick = () => {
      if (ui) ui.closeDrawer();
      if (onOpenSnackShop) onOpenSnackShop('nanpo');
    };
    intro.querySelector('#nbFlyNanpo').onclick = () => {
      if (ui) ui.closeDrawer();
      if (onApplyEra) onApplyEra('2014');
      if (onJumpTo3D) onJumpTo3D([532, 18, 248], [508, 6, 192], 48);
    };
    intro.querySelector('#nbNightNanpo').onclick = () => {
      if (ui) ui.closeDrawer();
      if (onApplyEra) onApplyEra('2014');
      if (window.__TIME_CYCLE) window.__TIME_CYCLE.setSlot('night');
      if (onJumpTo3D) onJumpTo3D([524, 15, 218], [492, 6, 188], 48);
    };

    // 记忆卡片
    const listWrap = document.createElement('div');
    listWrap.className = 'nanpo-card-list';
    for (const item of NANPO_FOOD_MEMORIES) {
      const p = photoIndex?.getById?.(item.photoId);
      const card = document.createElement('div');
      card.className = 'info-card nanpo-spot-card';
      card.innerHTML = `
        <div class="nsc-top">
          ${p ? `<img src="${p.thumbUrl}" alt="${escapeHtml(item.name)}" class="nsc-thumb">` : ''}
          <div>
            <span class="arc-badge">${escapeHtml(item.tag)} · ${escapeHtml(item.era)}</span>
            <h4>${escapeHtml(item.name)}</h4>
          </div>
        </div>
        <p>${escapeHtml(item.desc)}</p>
        <div class="nsc-btns">
          <button type="button" class="card-btn primary" data-np-fly>3D 现场看看</button>
          ${p ? '<button type="button" class="card-btn" data-np-photo>看实拍老照</button>' : ''}
        </div>
      `;
      card.querySelector('[data-np-fly]').onclick = () => {
        if (ui) ui.closeDrawer();
        if (onApplyEra) onApplyEra('2014');
        if (onJumpTo3D) onJumpTo3D(item.spot, item.target, 46);
      };
      const pBtn = card.querySelector('[data-np-photo]');
      if (pBtn && p) pBtn.onclick = () => ui.openLightbox(p, nanpoPhotos.length ? nanpoPhotos : [p]);
      listWrap.appendChild(card);
    }
    body.appendChild(listWrap);

    // 校友共补南坡老店名表单
    const formCard = document.createElement('div');
    formCard.className = 'info-card';
    formCard.innerHTML = `
      <h3>✍ 补一家你记得的南坡老店</h3>
      <p style="font-size:12px;color:#665947;margin:0 0 8px">填下店名、大概位置与年代，先留在你的本机记忆里，也可以一键复制给站长审核收录进全站南坡地图。</p>
      <div class="np-form-grid">
        <input id="npShopName" type="text" maxlength="24" placeholder="店名（如：老王干锅 / 坡顶抄手）">
        <input id="npShopEra" type="text" maxlength="16" placeholder="年代/届别（如：2011级）">
        <input id="npShopPos" type="text" maxlength="40" placeholder="大概位置与最难忘的菜/味道">
      </div>
      <div style="display:flex;gap:6px;margin-top:8px">
        <button id="npAddShopBtn" type="button" class="card-btn primary">留在南坡记忆里</button>
        <button id="npCopyShopBtn" type="button" class="card-btn">复制投稿给站长</button>
      </div>
      <div id="npUserList" class="np-user-list"></div>
    `;
    body.appendChild(formCard);

    const renderUserList = (notes) => {
      const box = formCard.querySelector('#npUserList');
      if (!notes.length) {
        box.innerHTML = '<div style="font-size:11.5px;color:#847664;margin-top:8px">还没有添加你自己的南坡小店记忆，快来记下第一家！</div>';
        return;
      }
      box.innerHTML = notes.map(n => `
        <div class="np-user-item">
          <strong>${escapeHtml(n.name)}</strong> <span>${escapeHtml(n.era || '校友补充')}</span>
          <p>${escapeHtml(n.pos || '')}</p>
        </div>
      `).join('');
    };
    renderUserList(userNotes);

    formCard.querySelector('#npAddShopBtn').onclick = () => {
      const name = (formCard.querySelector('#npShopName').value || '').trim();
      const era = (formCard.querySelector('#npShopEra').value || '').trim() || '校友回忆';
      const pos = (formCard.querySelector('#npShopPos').value || '').trim();
      if (!name) {
        if (onStatusHint) onStatusHint('先填一个南坡老店名吧');
        return;
      }
      const next = [{ name, era, pos, ts: Date.now() }, ...loadUserNanpoNotes()];
      saveUserNanpoNotes(next);
      formCard.querySelector('#npShopName').value = '';
      formCard.querySelector('#npShopPos').value = '';
      renderUserList(next);
      if (onStatusHint) onStatusHint(`已记下「${name}」到你的南坡老店记忆里`);
    };

    formCard.querySelector('#npCopyShopBtn').onclick = async () => {
      const name = (formCard.querySelector('#npShopName').value || '').trim();
      const era = (formCard.querySelector('#npShopEra').value || '').trim();
      const pos = (formCard.querySelector('#npShopPos').value || '').trim();
      const notes = loadUserNanpoNotes();
      const text = name
        ? `【成理工程南坡老店补充】店名：${name}｜年代/届别：${era || '未填'}｜位置与回忆：${pos || '未填'}`
        : notes.map(n => `店名：${n.name}（${n.era}）— ${n.pos}`).join('\n');
      if (!text) {
        if (onStatusHint) onStatusHint('请先填写或添加一家南坡老店');
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        if (onStatusHint) onStatusHint('已复制南坡老店投稿文案，可直接发给站长审核收录');
      } catch (_) {
        if (onStatusHint) onStatusHint('复制失败，可手动选中内容发给站长');
      }
    };

    if (nanpoPhotos.length) {
      const galCard = document.createElement('div');
      galCard.className = 'info-card';
      galCard.innerHTML = `<h3>📷 站内南坡实拍档案（${nanpoPhotos.length} 张）</h3><div class="np-photo-strip"></div>`;
      const strip = galCard.querySelector('.np-photo-strip');
      for (const p of nanpoPhotos.slice(0, 12)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'np-photo-item';
        btn.innerHTML = `<img src="${p.thumbUrl}" alt="${escapeHtml(photoIndex.formatTitle(p))}" loading="lazy"><span>${escapeHtml(photoIndex.formatDateLabel(p))}</span>`;
        btn.onclick = () => ui.openLightbox(p, nanpoPhotos);
        strip.appendChild(btn);
      }
      body.appendChild(galCard);
    }
  }

  return {
    openArchiveModal,
    closeArchiveModal,
    renderNanpoFoodDrawer,
    ledgerCount: VERIFICATION_LEDGER.length,
  };
}
