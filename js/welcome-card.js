// 成理工程 · 首访轻量「我的成理时光」欢迎卡（v50）
// 江山测绘风格，零新增 WebGL 纹理、零隐私上报；带 URL 分享参数或深链免打扰。

import { safeGet, safeSet, safeRemove } from './safe-storage.js?v=50';

const SEEN_KEY = 'cdutetc_welcome_v50_seen';
const COHORT_KEY = 'cdutetc_welcome_cohort_v50';

const ERAS = [
  { id: '2000_2010', label: '2000–2010', era: '2014', from: 2006, to: 2010 },
  { id: '2011_2014', label: '2011–2014 黄金岁月', era: '2014', from: 2011, to: 2014 },
  { id: '2015_2019', label: '2015–2019', era: '2014', from: 2015, to: 2019 },
  { id: '2020_2026', label: '2020–2026', era: '2026', from: 2021, to: 2025 },
  { id: 'visitor',   label: '校外访客 / 家长', era: '2026', from: 2011, to: 2014 },
];

function hasDeepLink() {
  try {
    const sp = new URLSearchParams(window.location.search || '');
    if (sp.get('welcome') === '1') return false;
    if (window.location.search && window.location.search.length > 1) return true;
    if (window.location.hash && window.location.hash.length > 1) return true;
  } catch {}
  return false;
}

export function installCdutetcWelcomeCard(ctx = {}) {
  let selected = safeGet(COHORT_KEY, '2011_2014') || '2011_2014';
  if (!ERAS.some((e) => e.id === selected)) selected = '2011_2014';

  const modal = document.createElement('div');
  modal.id = 'cdutWelcomeModal';
  modal.className = 'cdut-welcome-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', '我的成理时光首访欢迎卡');
  modal.setAttribute('aria-hidden', 'true');
  modal.hidden = true;

  modal.innerHTML = `
    <div class="cdut-welcome-card" role="document">
      <button id="cdutWelcomeClose" type="button" class="cdut-wc-close" aria-label="关闭欢迎卡">✕</button>
      <div class="cdut-wc-eyebrow">585 · 乐山肖坝路 222 号 · 29°33'N 103°44'E</div>
      <h2 class="cdut-wc-title">好久不见，成理工程人。<br>你是哪一年走上好汉坡的？</h2>
      <p class="cdut-wc-sub">选一个熟悉的在校时段（仅存本机浏览器，不上传任何隐私），直接切入属于你的母校年代与路线。</p>
      <div id="cdutWcEraGrid" class="cdut-wc-era-grid" role="radiogroup" aria-label="选择在校时段">
        ${ERAS.map((e) => `<button type="button" class="cdut-wc-era${e.id === selected ? ' active' : ''}" data-id="${e.id}" role="radio" aria-checked="${e.id === selected ? 'true' : 'false'}">${e.label}</button>`).join('')}
      </div>
      <div class="cdut-wc-routes">
        <button id="cdutWcWalkBtn" type="button" class="cdut-wc-route primary">
          <strong>南坡上山 · 自由漫游</strong>
          <small>从南坡好汉坡出发，重走沫若湖、一教石梯与 53 栋 1:1 实景建筑</small>
        </button>
        <button id="cdutWcOneDayBtn" type="button" class="cdut-wc-route">
          <strong>重返成理一天（7 站剧情）</strong>
          <small>从 06:40 沫若湖晨雾走到 22:00 教学楼逐栋熄灯与南坡夜市</small>
        </button>
        <button id="cdutWcYearbookBtn" type="button" class="cdut-wc-route">
          <strong>翻开我的成理回忆册</strong>
          <small>按入学年份整理 313 幅实拍与 360° 全景，导出高清纪念卡</small>
        </button>
      </div>
      <div class="cdut-wc-foot">
        <span>随时可在右上「专题与工具 ▾」切换画质、年代与剧情</span>
        <button id="cdutWcSkipBtn" type="button" class="cdut-wc-skip">随便逛逛（跳过）</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  function getSelectedObj() {
    return ERAS.find((e) => e.id === selected) || ERAS[1];
  }
  function syncUI() {
    modal.querySelectorAll('.cdut-wc-era').forEach((b) => {
      const on = b.dataset.id === selected;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
    });
  }
  function open() {
    syncUI();
    modal.hidden = false;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    return true;
  }
  function close(save = true) {
    if (save) {
      safeSet(SEEN_KEY, '1');
      safeSet(COHORT_KEY, selected);
    }
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    modal.hidden = true;
    return true;
  }
  function reset() {
    safeRemove(SEEN_KEY);
    return true;
  }

  modal.querySelectorAll('.cdut-wc-era').forEach((b) => {
    b.addEventListener('click', () => {
      selected = b.dataset.id || '2011_2014';
      syncUI();
    });
  });
  modal.querySelector('#cdutWelcomeClose').addEventListener('click', () => { close(true); ctx.onSkip && ctx.onSkip(); });
  modal.querySelector('#cdutWcSkipBtn').addEventListener('click', () => { close(true); ctx.onSkip && ctx.onSkip(); });
  modal.addEventListener('click', (e) => { if (e.target === modal) { close(true); ctx.onSkip && ctx.onSkip(); } });

  modal.querySelector('#cdutWcWalkBtn').addEventListener('click', () => {
    const obj = getSelectedObj();
    close(true);
    ctx.onStartWalk && ctx.onStartWalk(obj);
  });
  modal.querySelector('#cdutWcOneDayBtn').addEventListener('click', () => {
    const obj = getSelectedObj();
    close(true);
    ctx.onStartOneDay && ctx.onStartOneDay(obj);
  });
  modal.querySelector('#cdutWcYearbookBtn').addEventListener('click', () => {
    const obj = getSelectedObj();
    close(true);
    ctx.onOpenYearbook && ctx.onOpenYearbook(obj);
  });

  const seen = safeGet(SEEN_KEY, '0') === '1';
  if (!seen && !hasDeepLink()) {
    setTimeout(() => open(), 420);
  }

  return {
    open,
    close,
    reset,
    getState: () => ({ open: !modal.hidden, selected, seen: safeGet(SEEN_KEY, '0') === '1' }),
  };
}
