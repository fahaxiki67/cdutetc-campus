// 成理工程 · 校友实景补图共建 3D 模型投稿窗口（纯静态架构 + 成理工程专属腾讯文档收集表占位）
// 说明：新建成理工程专属腾讯文档收集表后，只需将 URL 填入下方常量即可全站生效；严禁填入其他学校表单链接。
export const MODEL_CONTRIBUTE_FORM_URL = '';

import { cleanText, countForbiddenTerms } from './text_utils.js?v=50';
import { escapeHtml } from './ui.js?v=50';

export const CONTRIBUTE_ZONES = [
  {
    id: 'teach',
    label: '教学区（一教～八教 / 实验楼）',
    buildings: [
      '第一教学楼（一教）',
      '第二教学楼（二教）',
      '第三教学楼（三教）',
      '第四教学楼（四教）',
      '第五教学楼（五教）',
      '第六教学楼（六教）',
      '第七教学楼（七教）',
      '第八教学楼（八教）',
      '工程训练中心 / 核工实验楼',
      '其他教学或实验楼（在表单里补充）',
    ],
  },
  {
    id: 'lib_museum',
    label: '图书馆与核聚变博物馆',
    buildings: [
      '沫若图书馆（外观/广场）',
      '沫若图书馆（室内阅览室）',
      '中国核聚变博物馆（外观）',
      '中国核聚变博物馆（展厅与大厅）',
      '青年影院 / 会议中心',
      '其他（在表单里补充）',
    ],
  },
  {
    id: 'dorm',
    label: '学生公寓（半亩园 / 晨曦园 / 芳林园 / 万景园）',
    buildings: [
      '万景园学生公寓（近景外立面 / 51栋等）',
      '芳林园学生公寓（楼间院落 / 湖畔楼群）',
      '半亩园学生公寓（门头与立面）',
      '晨曦园学生公寓（门头与立面）',
      '宿舍内部实景（铁架上下铺 / 上床下桌）',
      '其他公寓楼栋（在表单里补充）',
    ],
  },
  {
    id: 'canteen',
    label: '食堂与生活区（一～五食堂 / 商业街）',
    buildings: [
      '第一食堂（晨曦园）',
      '第二、四食堂（外观与内景）',
      '第五食堂（芳林园南侧）',
      '问学路后勤服务楼',
      '校内超市 / 打印店 / 快递点',
      '其他生活区建筑（在表单里补充）',
    ],
  },
  {
    id: 'sport',
    label: '运动场馆（主运动场 / 风雨文体馆 / 球场 / 轮滑场）',
    buildings: [
      '主运动场与西看台',
      '南区风雨文体馆（蓝顶体育馆）',
      '气膜体育馆',
      '露天篮球场 / 排球场 / 网球场',
      '东区轮滑场与运动场周边',
      '其他运动场馆（在表单里补充）',
    ],
  },
  {
    id: 'gate_nanpo',
    label: '校门与南坡（西门 / 东门 / 南门 / 好汉坡 / 肖坝车站）',
    buildings: [
      '西校门（正门与校名石）',
      '南校门与礼士路好汉坡',
      '南坡美食老街与早点摊',
      '校医院 / 核工业五八五医院门诊楼',
      '东校门（学院路方向）',
      '肖坝车站与校外路口',
      '其他（在表单里补充）',
    ],
  },
  {
    id: 'lake',
    label: '沫若湖与校园景观',
    buildings: [
      '沫若湖湖畔与荷花池',
      '沫若湖亲水廊亭与石拱桥',
      '紫藤萝花架与湖畔步道',
      '校园主干道（西物大道 / 问学路 / 芳林路）',
      '其他景观角落（在表单里补充）',
    ],
  },
  {
    id: 'other',
    label: '其他校园角落',
    buildings: [
      '2011–2014 昔日已拆改老景',
      '校园航拍全景或远眺视角',
      '林荫石梯 / 围墙 / 校训石',
      '其他（在表单里补充）',
    ],
  },
];

export const CONTRIBUTE_ERAS = [
  '2010 年以前',
  '2011–2014 昔日记忆',
  '2015–2020',
  '2021–2026 今日实景',
];

export const CONTRIBUTE_DETAILS = [
  '建筑正面/门头招牌',
  '侧面/背面外立面',
  '屋顶/阳台/窗户细节',
  '室内实景',
  '周边道路/台阶/绿化',
  '昔日已拆改老景',
];

export const CONTRIBUTE_PRIORITY_SPOTS = [
  { label: '肖坝旅游车站正立面与转角（朝向：正北/正西，需含波浪挑檐与蓝玻璃转角）', zoneId: 'gate_nanpo', building: '肖坝车站与校外路口', details: ['建筑正面/门头招牌', '侧面/背面外立面'] },
  { label: '学术会议中心正门与侧翼（朝向：正南入口，含顶部金字与台阶雨棚）', zoneId: 'lib_museum', building: '青年影院 / 会议中心', details: ['建筑正面/门头招牌', '侧面/背面外立面'] },
  { label: '青年影院正面外景（2026 外立面实拍，用于老馆原址→影院外景对照）', zoneId: 'lib_museum', building: '青年影院 / 会议中心', details: ['建筑正面/门头招牌'] },
  { label: '文体馆内外连续照（含室内乒乓/羽毛球对应馆名与外部入口）', zoneId: 'sport', building: '南区风雨文体馆（蓝顶体育馆）', details: ['建筑正面/门头招牌', '室内实景'] },
  { label: '一食堂与五食堂门头（正面入口牌匾、层高与周边道路）', zoneId: 'canteen', building: '第一食堂（晨曦园）', details: ['建筑正面/门头招牌', '周边道路/台阶/绿化'] },
  { label: '南坡上下坡反向照（2011–2014 优先，含街口仰拍与山顶回望下坡）', zoneId: 'gate_nanpo', building: '南坡美食老街与早点摊', era: '2011–2014 昔日记忆', details: ['周边道路/台阶/绿化', '昔日已拆改老景'] },
  { label: '沫若湖溢流坝与桥亭全景（含水位落差、文心岛岸线与亭桥方位）', zoneId: 'lake', building: '沫若湖亲水廊亭与石拱桥', details: ['周边道路/台阶/绿化'] },
  { label: '一教/二教蓝牌与正门宽阶（核对楼号牌与门廊朝向）', zoneId: 'teach', building: '第一教学楼（一教）', details: ['建筑正面/门头招牌', '侧面/背面外立面'] },
  { label: '万景园与芳林园楼栋外观（含门头与园区楼号）', zoneId: 'dorm', building: '万景园学生公寓（近景外立面 / 51栋等）', details: ['建筑正面/门头招牌', '侧面/背面外立面'] },
];

export const CONTRIBUTE_LICENSE_NOTE = '授权与隐私说明：仅征集您本人拍摄或已获原作者许可用于校友公益展示的照片，请注明拍摄年份与大致朝向；涉及清晰可辨路人正脸的照片，上线前将先做打码或裁切复核。';

export function buildContributeSummary({ zoneLabel, building, era, details }) {
  const z = cleanText(zoneLabel || '校园片区');
  const b = cleanText(building || '待补充建筑');
  const e = cleanText(era || '2021–2026 今日实景');
  const d = (details && details.length) ? details.map(cleanText).join('、') : '外观综合参考';
  return `【${z}｜${b}｜${e}｜${d}】`;
}

async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return !!ok;
  } catch (_) {
    return false;
  }
}

export function createContributeModal() {
  let mask = document.getElementById('contributeModal');
  if (mask) return mask;

  mask = document.createElement('div');
  mask.id = 'contributeModal';
  mask.className = 'pc-modal-mask hidden';
  mask.style.zIndex = '5250';

  const priorityHtml = CONTRIBUTE_PRIORITY_SPOTS.map((sp, i) => (
    `<button type="button" class="contrib-spot-chip" data-spot-idx="${i}">${escapeHtml(sp.label)}</button>`
  )).join('');

  const zoneOptsHtml = CONTRIBUTE_ZONES.map((z) => (
    `<option value="${escapeHtml(z.id)}">${escapeHtml(z.label)}</option>`
  )).join('');

  const eraHtml = CONTRIBUTE_ERAS.map((era, idx) => (
    `<label class="contrib-radio"><input type="radio" name="contribEra" value="${escapeHtml(era)}"${idx === 3 ? ' checked' : ''}><span>${escapeHtml(era)}</span></label>`
  )).join('');

  const detailHtml = CONTRIBUTE_DETAILS.map((det, idx) => (
    `<label class="contrib-check"><input type="checkbox" name="contribDetail" value="${escapeHtml(det)}"${idx === 0 ? ' checked' : ''}><span>${escapeHtml(det)}</span></label>`
  )).join('');

  mask.innerHTML = `
    <div class="pc-dialog contrib-dialog" role="dialog" aria-label="校友实景补图共建 3D 模型">
      <div class="contrib-head">
        <div>
          <strong>📷 校友实景补图 · 共建 3D 校园模型</strong>
          <div class="contrib-sub">一起把记忆里的肖坝母校修得更还原</div>
        </div>
        <button id="contribCloseBtn" class="pill-btn" type="button">关闭</button>
      </div>
      <div class="contrib-body">
        <p class="contrib-intro">全校 52 栋主力楼与南坡、沫若湖虽已完成建模，但不少楼栋背面、门头招牌、宿舍区院落与老场景仍缺少近景实拍。欢迎传图并选清位置，我们会对照照片持续把 3D 模型修得更像！</p>

        <div class="contrib-sec">
          <div class="contrib-sec-title">🎯 当前重点征集（点一下自动填入下方定位）</div>
          <div id="contribPriorityList" class="contrib-spots">${priorityHtml}</div>
        </div>

        <div class="contrib-sec contrib-card">
          <div class="contrib-sec-title">📍 上传前位置与细节速配</div>
          <div class="contrib-grid">
            <label class="pc-form-row">
              <span>所属片区（必选）</span>
              <select id="contribZoneSel">${zoneOptsHtml}</select>
            </label>
            <label class="pc-form-row">
              <span>具体建筑或场景</span>
              <select id="contribBldSel"></select>
            </label>
          </div>
          <div class="contrib-row-block">
            <div class="contrib-lbl">拍摄年代</div>
            <div class="contrib-options" id="contribEraGroup">${eraHtml}</div>
          </div>
          <div class="contrib-row-block">
            <div class="contrib-lbl">可补充的建模细节（可多选）</div>
            <div class="contrib-options" id="contribDetailGroup">${detailHtml}</div>
          </div>
          <div class="contrib-preview-box">
            <span class="contrib-preview-lbl">定位说明预览（提交时自动复制，可直接贴进收集表）：</span>
            <code id="contribPreviewText" class="contrib-preview-code"></code>
          </div>
        </div>

        <div id="contribFeedback" class="contrib-feedback hidden" role="status" aria-live="polite"></div>
        <p class="contrib-legal-note">公益免责提示：本站为校友公益纪念项目，非学校官网，严禁任何商业用途；您提供的校园实拍仅用于对照完善 3D 校园模型，版权归原拍摄者所有。如涉及版权、肖像或需撤回删除，请点击页面底部「免责声明与联系站长」及时联系处理。</p>
      </div>
      <div class="contrib-foot">
        <button id="contribCopyBtn" type="button" class="card-btn">📋 仅复制定位说明</button>
        <button id="contribGoBtn" type="button" class="card-btn primary">📤 前往上传实拍照片 →</button>
      </div>
    </div>`;

  document.body.appendChild(mask);

  const zoneSel = mask.querySelector('#contribZoneSel');
  const bldSel = mask.querySelector('#contribBldSel');
  const previewEl = mask.querySelector('#contribPreviewText');
  const feedbackEl = mask.querySelector('#contribFeedback');

  function syncBuildings(preferBuilding = null) {
    const z = CONTRIBUTE_ZONES.find((item) => item.id === zoneSel.value) || CONTRIBUTE_ZONES[0];
    bldSel.innerHTML = z.buildings.map((b) => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('');
    if (preferBuilding && z.buildings.includes(preferBuilding)) {
      bldSel.value = preferBuilding;
    }
    updatePreview();
  }

  function getSelection() {
    const z = CONTRIBUTE_ZONES.find((item) => item.id === zoneSel.value) || CONTRIBUTE_ZONES[0];
    const eraInput = mask.querySelector('input[name="contribEra"]:checked');
    const detailInputs = Array.from(mask.querySelectorAll('input[name="contribDetail"]:checked'));
    return {
      zoneId: z.id,
      zoneLabel: z.label,
      building: bldSel.value || z.buildings[0],
      era: eraInput ? eraInput.value : CONTRIBUTE_ERAS[3],
      details: detailInputs.map((el) => el.value),
    };
  }

  function updatePreview() {
    const summary = buildContributeSummary(getSelection());
    previewEl.textContent = summary;
    return summary;
  }

  function showFeedback(msg, isWarn = false) {
    feedbackEl.textContent = cleanText(msg);
    feedbackEl.classList.toggle('warn', !!isWarn);
    feedbackEl.classList.remove('hidden');
  }

  function applySpotPreset(spot) {
    if (!spot) return;
    zoneSel.value = spot.zoneId;
    syncBuildings(spot.building);
    if (spot.era) {
      const radio = mask.querySelector(`input[name="contribEra"][value="${spot.era}"]`);
      if (radio) radio.checked = true;
    }
    if (Array.isArray(spot.details) && spot.details.length) {
      mask.querySelectorAll('input[name="contribDetail"]').forEach((cb) => {
        cb.checked = spot.details.includes(cb.value);
      });
    }
    updatePreview();
  }

  zoneSel.addEventListener('change', () => syncBuildings());
  bldSel.addEventListener('change', updatePreview);
  mask.querySelector('#contribEraGroup').addEventListener('change', updatePreview);
  mask.querySelector('#contribDetailGroup').addEventListener('change', updatePreview);

  mask.querySelectorAll('.contrib-spot-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.spotIdx);
      const sp = CONTRIBUTE_PRIORITY_SPOTS[idx];
      mask.querySelectorAll('.contrib-spot-chip').forEach((b) => b.classList.toggle('active', b === btn));
      applySpotPreset(sp);
      showFeedback(`已自动定位到「${sp.label}」，可直接点击下方按钮复制并上传实拍。`, false);
    });
  });

  mask.querySelector('#contribCopyBtn').addEventListener('click', async () => {
    const txt = updatePreview();
    await copyToClipboard(txt);
    showFeedback(`已复制定位说明：${txt}，打开收集表后可直接粘贴。`, false);
  });

  mask.querySelector('#contribGoBtn').addEventListener('click', async () => {
    const txt = updatePreview();
    await copyToClipboard(txt);
    const url = String(MODEL_CONTRIBUTE_FORM_URL || '').trim();
    if (url && /^https:\/\/docs\.qq\.com\//i.test(url)) {
      showFeedback(`已复制定位说明，正在新标签打开成理工程专属收集表…`, false);
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      showFeedback(`已复制定位说明！成理工程专属腾讯文档收集表链接正在最后核对绑定中，绑定后点此按钮即可直达传原图，欢迎稍后再来或先保存定位说明。`, true);
    }
  });

  const closeSelf = () => mask.classList.add('hidden');
  mask.querySelector('#contribCloseBtn').addEventListener('click', closeSelf);
  mask.addEventListener('click', (e) => { if (e.target === mask) closeSelf(); });

  mask._applySpotPreset = applySpotPreset;
  mask._getSelection = getSelection;
  mask._getSummary = updatePreview;
  mask._getFormUrl = () => String(MODEL_CONTRIBUTE_FORM_URL || '').trim();
  mask._resetFeedback = () => { feedbackEl.classList.add('hidden'); feedbackEl.textContent = ''; };

  // 默认选中第一个重点片区（万景园宿舍）
  zoneSel.value = 'dorm';
  syncBuildings('万景园学生公寓（近景外立面 / 51栋等）');

  return mask;
}

export function openContributeModal(presetSpotLabel = null) {
  const mask = createContributeModal();
  mask._resetFeedback();
  if (presetSpotLabel) {
    const sp = CONTRIBUTE_PRIORITY_SPOTS.find((x) => x.label.includes(presetSpotLabel));
    if (sp) mask._applySpotPreset(sp);
  }
  mask.classList.remove('hidden');
  const dlg = mask.querySelector('.contrib-dialog');
  const r = dlg.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  const txt = (mask.innerText || '') + (mask.textContent || '');
  return {
    opened: !mask.classList.contains('hidden'),
    summary: mask._getSummary(),
    formUrl: mask._getFormUrl(),
    forbiddenCount: countForbiddenTerms(txt),
    rect: { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) },
    insideViewport: r.left >= -1 && r.top >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1,
  };
}
