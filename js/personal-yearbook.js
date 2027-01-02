// 成理工程 · 「我的成理时光」个人专属回忆册与高清纪念卡（v50）
// 按需动态加载；零登录、零隐私上报；匹配 313+ 实拍并导出 1080×1440 / 1080×1920 江山测绘/核工深蓝/山城夜航 3 风格高清 PNG 纪念卡。

import { safeGetJSON, safeSetJSON } from './safe-storage.js?v=50';

const PREF_KEY = 'cdutetc_yearbook_pref_v50';

const STAGES = [
  { id: 'bachelor4', label: '本科四年', years: 4, desc: '从南坡好汉坡走到沫若湖畔，四年山坡青春' },
  { id: 'junior3',   label: '专科三年', years: 3, desc: '2011–2014 乐山肖坝岁月，一教石梯与南坡夜市' },
  { id: 'staff',     label: '教职工 / 585 校友', years: 4, desc: '扎根核工业 585 文脉与乐山肖坝山地校园' },
  { id: 'visitor',   label: '校外访客 / 家长', years: 1, desc: '走进依山而建的森林花园工程大学' },
];

const SPOTS = [
  { id: 'west_gate', name: '西校门 · 礼宾广场', pos: [-24, 28, 28], tgt: [12, 6, -24], desc: '红砂岩双折翼门阙与肖坝路迎宾广场' },
  { id: 'nanpo',     name: '南坡好汉坡 · 夜市', pos: [542, 20, 224], tgt: [506, 10, 184], desc: '每天爬上爬下的礼士路与夜宵烟火气' },
  { id: 'lake',      name: '沫若湖 · 文心岛', pos: [204, 24, -108], tgt: [322, 14, -172], desc: '翡翠环湖倒影、石拱桥与盛夏荷花' },
  { id: 't1',        name: '第一教学楼 · 大石梯', pos: [164, 36, -244], tgt: [215, 22, -330], desc: '银杏大道与教学核心中轴' },
  { id: 'library',   name: '沫若图书馆 · 核博馆', pos: [252, 34, 42], tgt: [312, 18, -18], desc: '期末占座阅览室与 HL-1 核聚变展厅' },
  { id: 'canteen',   name: '二四食堂 · 问学路', pos: [406, 26, -34], tgt: [452, 18, -72], desc: '下课铃响后的干饭第一站' },
];

const THEMES = {
  jiangshan: {
    label: '江山测绘白',
    bg: '#EDF1F6',
    card: '#FFFFFF',
    border: '#CFD9E6',
    accent: '#1B3E66',
    warm: '#C45329',
    ink: '#172330',
    muted: '#5A6A7C',
  },
  nuclear: {
    label: '核工深海蓝',
    bg: '#132842',
    card: '#1B3658',
    border: 'rgba(218, 232, 248, 0.25)',
    accent: '#7EC0F2',
    warm: '#E67C4E',
    ink: '#F2F6FB',
    muted: '#B2C6DC',
  },
  night: {
    label: '山城夜航',
    bg: '#0B121C',
    card: '#131E2E',
    border: 'rgba(104, 159, 218, 0.26)',
    accent: '#4E93DB',
    warm: '#DE6E46',
    ink: '#ECF2FA',
    muted: '#8FA6C0',
  },
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = src;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCover(ctx, im, x, y, w, h, r = 20) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  const ir = im.width / Math.max(im.height, 1);
  const tr = w / h;
  let sx = 0, sy = 0, sw = im.width, sh = im.height;
  if (ir > tr) { sw = im.height * tr; sx = (im.width - sw) / 2; }
  else { sh = im.width / tr; sy = (im.height - sh) / 2; }
  ctx.drawImage(im, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}

function wrapLines(ctx, text, maxW, maxLines = 3) {
  const out = [];
  let cur = '';
  for (const ch of String(text || '').replace(/\r?\n/g, ' ')) {
    const t = cur + ch;
    if (ctx.measureText(t).width > maxW && cur) {
      out.push(cur);
      cur = ch;
      if (out.length >= maxLines) break;
    } else cur = t;
  }
  if (cur && out.length < maxLines) out.push(cur);
  return out;
}

export function createCdutetcYearbookController({
  photoIndex,
  onJumpTo3D,
  onOpenOneDay,
  onStatusHint,
}) {
  let modal = document.getElementById('cdutYearbookModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'cdutYearbookModal';
    modal.className = 'cdut-yb-modal';
    modal.setAttribute('aria-hidden', 'true');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-label', '我的成理时光 · 个人专属回忆册');
    modal.hidden = true;
    modal.innerHTML = `
      <div class="cdut-yb-dialog">
        <div class="cdut-yb-head">
          <div>
            <h3>我的成理时光 · 个人专属回忆册</h3>
            <p>选入学年份与学段，自动整理肖坝山地校园实拍与 3:4 / 9:16 高清纪念卡（本机生成，零隐私上传）</p>
          </div>
          <button id="cdutYbClose" type="button" class="cdut-yb-x" aria-label="关闭回忆册">✕</button>
        </div>
        <div class="cdut-yb-body">
          <div class="cdut-yb-controls">
            <label><span>身份学段</span><select id="cdutYbStage"></select></label>
            <label><span>入学年份</span><select id="cdutYbFrom"></select></label>
            <label><span>毕业年份</span><select id="cdutYbTo"></select></label>
            <label class="wide"><span>写一句留给成理工程的话</span><input id="cdutYbQuote" type="text" maxlength="42"></label>
          </div>
          <div class="cdut-yb-bar">
            <button id="cdutYbShareBtn" type="button" class="btn-soft">复制同届直达链接</button>
            <button id="cdutYbOneDayBtn" type="button" class="btn-soft">开启「重返成理一天」剧情 →</button>
            <span id="cdutYbMeta" class="cdut-yb-meta"></span>
          </div>
          <div id="cdutYbHero" class="cdut-yb-hero"></div>
          <div class="cdut-yb-sec"><strong>一、那些年在乐山肖坝留下的实拍</strong></div>
          <div id="cdutYbPhotos" class="cdut-yb-photos"></div>
          <div class="cdut-yb-sec"><strong>二、常去的地方 · 一键飞回 3D 实地</strong></div>
          <div id="cdutYbSpots" class="cdut-yb-spots"></div>
          <div class="cdut-yb-sec"><strong>三、导出我的高清成理纪念卡（PNG）</strong></div>
          <div class="cdut-yb-studio">
            <img id="cdutYbPreview" class="cdut-yb-preview" alt="成理工程回忆纪念卡预览">
            <div class="cdut-yb-opts">
              <div class="cdut-yb-row">
                <span>卡面配色</span>
                <div id="cdutYbThemes" class="cdut-yb-chips">
                  <button type="button" data-theme="jiangshan" class="active">江山测绘白</button>
                  <button type="button" data-theme="nuclear">核工深海蓝</button>
                  <button type="button" data-theme="night">山城夜航</button>
                </div>
              </div>
              <div class="cdut-yb-row">
                <span>画幅尺寸</span>
                <div id="cdutYbRatios" class="cdut-yb-chips">
                  <button type="button" data-ratio="3x4" class="active">3:4 竖版 (1080×1440)</button>
                  <button type="button" data-ratio="9x16">9:16 海报 (1080×1920)</button>
                </div>
              </div>
              <button id="cdutYbDownload" type="button" class="cdut-yb-dl">保存高清回忆纪念卡（PNG）</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(modal);
  }

  const stageSel = modal.querySelector('#cdutYbStage');
  const fromSel = modal.querySelector('#cdutYbFrom');
  const toSel = modal.querySelector('#cdutYbTo');
  const quoteInp = modal.querySelector('#cdutYbQuote');
  const metaEl = modal.querySelector('#cdutYbMeta');
  const heroEl = modal.querySelector('#cdutYbHero');
  const photosEl = modal.querySelector('#cdutYbPhotos');
  const spotsEl = modal.querySelector('#cdutYbSpots');
  const previewImg = modal.querySelector('#cdutYbPreview');

  STAGES.forEach((s) => {
    const o = document.createElement('option');
    o.value = s.id; o.textContent = s.label;
    stageSel.appendChild(o);
  });
  for (let y = 2026; y >= 2000; y--) {
    const o1 = document.createElement('option'); o1.value = String(y); o1.textContent = `${y} 年`; fromSel.appendChild(o1);
    const o2 = document.createElement('option'); o2.value = String(y); o2.textContent = `${y} 年`; toSel.appendChild(o2);
  }

  const saved = safeGetJSON(PREF_KEY, null) || {};
  const state = {
    stage: saved.stage || 'junior3',
    fromYear: Number(saved.fromYear) || 2011,
    toYear: Number(saved.toYear) || 2014,
    quote: saved.quote || '当年天天喊累的好汉坡，如今成了最想再走一遍的青春路。',
    theme: saved.theme || 'jiangshan',
    ratio: saved.ratio || '3x4',
    lastDataUrl: '',
  };
  let seq = 0;

  function persist() {
    safeSetJSON(PREF_KEY, {
      stage: state.stage,
      fromYear: state.fromYear,
      toYear: state.toYear,
      quote: state.quote,
      theme: state.theme,
      ratio: state.ratio,
    });
  }

  function getMatchedPhotos() {
    const all = (photoIndex && Array.isArray(photoIndex.visiblePhotos))
      ? photoIndex.visiblePhotos
      : ((photoIndex && Array.isArray(photoIndex.allPhotos)) ? photoIndex.allPhotos : []);
    const lo = Math.min(state.fromYear, state.toYear);
    const hi = Math.max(state.fromYear, state.toYear);
    const exact = all.filter((p) => {
      const yr = Number(p.year || String(p.date || p.era || '').slice(0, 4)) || 0;
      return yr >= lo && yr <= hi;
    });
    const picked = [];
    const seen = new Set();
    const pushArr = (arr, limit) => {
      for (const p of arr) {
        if (picked.length >= limit) break;
        const src = p.thumbUrl || p.photoUrl || p.url || p.src;
        if (!src || seen.has(src)) continue;
        seen.add(src);
        picked.push({ title: p.displayTitle || p.title || p.label || p.name || p.caption || p.buildingName || '成理工程实拍', year: p.year || p.era || '', src, full: p.photoUrl || p.url || src });
      }
    };
    pushArr(exact, 12);
    if (picked.length < 12) pushArr(all, 12);
    return { exactCount: exact.length, photos: picked };
  }

  async function renderCard(matched) {
    const mySeq = ++seq;
    const th = THEMES[state.theme] || THEMES.jiangshan;
    const W = 1080;
    const H = state.ratio === '9x16' ? 1920 : 1440;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');

    ctx.fillStyle = th.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = th.border;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(32, 32, W - 64, H - 64);

    ctx.fillStyle = th.muted;
    ctx.font = '600 22px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('CDUTETC · 29°33\'N 103°44\'E · LESHI ROAD 222', 72, 108);
    ctx.fillStyle = th.accent;
    ctx.font = '700 28px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('成理工程 · 我的山地校园回忆卡', 72, 152);

    roundRect(ctx, W - 150, 78, 78, 62, 12);
    ctx.fillStyle = th.warm;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 28px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('585', W - 111, 109);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    const imgH = state.ratio === '9x16' ? 840 : 620;
    const coverSrc = matched.photos[0]?.full || './og-cover.jpg?v=50';
    try {
      const im = await loadImg(coverSrc);
      if (mySeq !== seq) return;
      drawCover(ctx, im, 72, 192, W - 144, imgH, 20);
    } catch {
      ctx.fillStyle = th.card;
      roundRect(ctx, 72, 192, W - 144, imgH, 20);
      ctx.fill();
    }

    const bodyY = 192 + imgH + 66;
    const stObj = STAGES.find((x) => x.id === state.stage) || STAGES[1];
    const yrsAgo = Math.max(0, 2027 - state.fromYear);
    ctx.fillStyle = th.ink;
    ctx.font = '700 44px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`${state.fromYear}—${state.toYear} · ${stObj.label}`, 72, bodyY);

    ctx.fillStyle = th.muted;
    ctx.font = '400 25px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`${state.fromYear} 年走进乐山肖坝路 222 号，距今已 ${yrsAgo} 年`, 72, bodyY + 48);

    const qY = bodyY + 86;
    const qH = state.ratio === '9x16' ? 290 : 206;
    roundRect(ctx, 72, qY, W - 144, qH, 18);
    ctx.fillStyle = th.card;
    ctx.fill();
    ctx.strokeStyle = th.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    roundRect(ctx, 98, qY + 34, 8, qH - 68, 4);
    ctx.fillStyle = th.warm;
    ctx.fill();

    ctx.fillStyle = th.ink;
    ctx.font = '500 34px -apple-system, "PingFang SC", sans-serif';
    const qLines = wrapLines(ctx, state.quote || '当年天天喊累的好汉坡，如今成了最想再走一遍的青春路。', W - 260, 3);
    const qStart = qY + (qLines.length === 1 ? qH * 0.56 : qH * 0.42);
    qLines.forEach((ln, idx) => ctx.fillText(ln, 134, qStart + idx * 52));

    const footY = H - 102;
    ctx.strokeStyle = th.border;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(72, footY - 44); ctx.lineTo(W - 72, footY - 44); ctx.stroke();
    ctx.fillStyle = th.accent;
    ctx.font = '600 23px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('成都理工大学工程技术学院 · 3D 山地数字校园', 72, footY);

    state.lastDataUrl = cv.toDataURL('image/png');
    if (previewImg) previewImg.src = state.lastDataUrl;
  }

  function render() {
    stageSel.value = state.stage;
    fromSel.value = String(state.fromYear);
    toSel.value = String(state.toYear);
    quoteInp.value = state.quote;
    modal.querySelectorAll('#cdutYbThemes button').forEach((b) => b.classList.toggle('active', b.dataset.theme === state.theme));
    modal.querySelectorAll('#cdutYbRatios button').forEach((b) => b.classList.toggle('active', b.dataset.ratio === state.ratio));

    const matched = getMatchedPhotos();
    const stObj = STAGES.find((x) => x.id === state.stage) || STAGES[1];
    const yrsAgo = Math.max(0, 2027 - state.fromYear);
    metaEl.textContent = matched.exactCount > 0
      ? `匹配到你在校时段 ${matched.exactCount} 幅实拍 · 精选 ${matched.photos.length} 幅`
      : `已为你精选 ${matched.photos.length} 幅乐山肖坝校园代表实拍`;

    heroEl.innerHTML = `
      <div class="cdut-yb-tag">${esc(stObj.label)} · ${state.fromYear}—${state.toYear}</div>
      <h4>${state.fromYear} 年第一次踏上乐山肖坝路 222 号，如今已过去 ${yrsAgo} 年</h4>
      <p>${esc(stObj.desc)}。无论身在何处，沫若湖的微风与南坡的灯火都在山坡上等你回来。</p>`;

    photosEl.innerHTML = '';
    matched.photos.slice(0, 8).forEach((p) => {
      const card = document.createElement('div');
      card.className = 'cdut-yb-photo';
      card.innerHTML = `<img loading="lazy" src="${esc(p.src)}" alt="${esc(p.title)}"><span>${esc(p.year ? p.year + ' · ' : '')}${esc(p.title)}</span>`;
      photosEl.appendChild(card);
    });

    spotsEl.innerHTML = '';
    SPOTS.forEach((sp) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cdut-yb-spot';
      b.innerHTML = `<strong>${esc(sp.name)}</strong><span>${esc(sp.desc)}</span><em>飞去 3D 实地 →</em>`;
      b.addEventListener('click', () => {
        close();
        onJumpTo3D && onJumpTo3D(sp.pos, sp.tgt, 46);
      });
      spotsEl.appendChild(b);
    });

    renderCard(matched);
  }

  function open(opts = {}) {
    if (opts.stage && STAGES.some((x) => x.id === opts.stage)) state.stage = opts.stage;
    if (opts.fromYear) state.fromYear = Math.max(2000, Math.min(2026, Number(opts.fromYear) || 2011));
    if (opts.toYear) state.toYear = Math.max(state.fromYear, Math.min(2026, Number(opts.toYear) || state.fromYear + 3));
    if (opts.quote) state.quote = String(opts.quote).slice(0, 42);
    persist();
    render();
    modal.hidden = false;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    return true;
  }
  function close() {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    modal.hidden = true;
    return true;
  }

  stageSel.addEventListener('change', () => {
    state.stage = stageSel.value;
    const st = STAGES.find((x) => x.id === state.stage);
    if (st) state.toYear = Math.min(2026, state.fromYear + st.years);
    persist(); render();
  });
  fromSel.addEventListener('change', () => {
    state.fromYear = Number(fromSel.value) || 2011;
    const st = STAGES.find((x) => x.id === state.stage);
    state.toYear = Math.min(2026, Math.max(state.fromYear, state.fromYear + (st ? st.years : 3)));
    persist(); render();
  });
  toSel.addEventListener('change', () => {
    state.toYear = Math.max(state.fromYear, Number(toSel.value) || state.fromYear);
    persist(); render();
  });
  quoteInp.addEventListener('input', () => {
    state.quote = quoteInp.value.trim().slice(0, 42);
    persist(); render();
  });
  modal.querySelectorAll('#cdutYbThemes button').forEach((b) => b.addEventListener('click', () => {
    state.theme = b.dataset.theme; persist(); render();
  }));
  modal.querySelectorAll('#cdutYbRatios button').forEach((b) => b.addEventListener('click', () => {
    state.ratio = b.dataset.ratio; persist(); render();
  }));
  modal.querySelector('#cdutYbClose').addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

  modal.querySelector('#cdutYbShareBtn').addEventListener('click', async () => {
    const u = new URL(window.location.href);
    u.search = `?view=yearbook&stage=${encodeURIComponent(state.stage)}&from=${state.fromYear}&to=${state.toYear}`;
    try {
      await navigator.clipboard.writeText(u.toString());
      onStatusHint && onStatusHint('已复制同届成理回忆册直达链接！');
    } catch {
      onStatusHint && onStatusHint(`同届直达链接：${u.toString()}`);
    }
  });
  modal.querySelector('#cdutYbOneDayBtn').addEventListener('click', () => {
    close();
    onOpenOneDay && onOpenOneDay();
  });
  modal.querySelector('#cdutYbDownload').addEventListener('click', () => {
    if (!state.lastDataUrl) return;
    const a = document.createElement('a');
    a.download = `我的成理时光_${state.fromYear}-${state.toYear}_${state.ratio}.png`;
    a.href = state.lastDataUrl;
    a.click();
  });

  return {
    open,
    close,
    getState: () => ({ open: !modal.hidden, stage: state.stage, fromYear: state.fromYear, toYear: state.toYear, hasCardPng: state.lastDataUrl.startsWith('data:image/png') }),
  };
}
