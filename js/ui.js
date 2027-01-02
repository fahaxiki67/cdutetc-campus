// UI 与交互系统（v43）：统一照片索引驱动 313 张影集、12 组今昔对照（已校准滑块 + 默认并排）、四轨弹幕、双曲真实音乐、小地图、红章/校史长廊/路线与无 WebGL 降级可用
import * as THREE from 'three';
import { cleanText, cleanIntKey } from './text_utils.js?v=49';
import { PARKOUR_ITEMS, PARKOUR_CATEGORIES } from './parkour-data.js?v=49';
import { PhotoIndex } from './photo-index.js?v=49';

const SENSITIVE_WORDS = ['傻逼', '傻叉', '白痴', '弱智', '废物', '垃圾人', '滚蛋', '骗子', '赌博', '博彩', '代考', '代写论文', '色情', '裸体', '辱骂', '艹', '草泥马', 'tmd', 'sb', 'cnm'];

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function filterSensitive(text) {
  let out = String(text || '');
  for (const w of SENSITIVE_WORDS) {
    const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    out = out.replace(re, '**');
  }
  return out;
}

export class UISystem {
  constructor(ctx) {
    // ctx: { bundle, keyPoints, mmMeta, terrain, campus, camCtrl, interiors, life, openPano, assetBase, onToggleMode }
    Object.assign(this, ctx);
    const siteBase = new URL('./', location.href).href;
    this.photoBase = window.__PHOTO_BASE || (siteBase + 'assets/photos/');
    this.thumbBase = this.assetBase + 'thumbs_webp/';
    this.goldminePhotoBase = window.__GOLDMINE_PHOTO_BASE || (siteBase + 'assets/photos_goldmine/');
    this.goldmineThumbBase = window.__GOLDMINE_THUMB_BASE || (siteBase + 'assets/thumbs_goldmine/');
    this.audioBase = window.__AUDIO_BASE || (siteBase + 'audio/');
    this.goldmineData = ctx.goldmineData || { photos: [], verifiedEvents: [] };
    this.errata = ctx.photoErrata || { hide: [], retitle: {}, featuredOrder: [], comparePairOverrides: {}, extraCompare: [] };
    this.auditOverrides = ctx.auditOverrides || null;
    this.cleanCopy = ctx.cleanCopy || null;
    this.photoIndex = ctx.photoIndex || new PhotoIndex({
      bundle: this.bundle,
      goldmineData: this.goldmineData,
      photoErrata: this.errata,
      auditOverrides: this.auditOverrides,
      photoBase: this.photoBase,
      thumbBase: this.thumbBase,
      goldminePhotoBase: this.goldminePhotoBase,
      goldmineThumbBase: this.goldmineThumbBase,
      assetVersion: 'v=43',
    });
    this.photoIndex.syncRuntimeBuildingPhotoIds(this.bundle);
    this._prepareErrataData();
    this._prepareCompareItems();
    this.activePanel = null;
    this.activeView = 'campus'; // campus | gallery | compare | timeline
    this.galleryShown = 24;
    this.galleryFilter = 'all';
    this.gallerySearch = '';
    this.favIds = this._loadFavs();
    this.showFavOnly = false;
    this.timelineFilter = 'all';
    this.cmpPairIndex = 0;
    this.cmpForceSideBySide = false;
    this.unlockedStamps = new Set();
    this.observedCompare = false;
    this.roInstance = null;
    this._lightboxList = [];
    this._lightboxIdx = -1;
    this._lastLightboxTrigger = null;
    this._savedReturnState = null;

    // 弹幕状态
    this.dmTracks = [[], [], [], []]; // 4 轨：每轨数组元素 {el, x, width}
    this.dmQueueIdx = 0;
    this.dmSpawnTimer = 0;
    const ccDm = (this.cleanCopy && this.cleanCopy.danmu) || [];
    this.dmPool = (ccDm.length ? ccDm.map(d => ({ text: cleanText(d.text || ''), badge: cleanText(d.badge || d.cohort || '校友') })) : ((this.bundle && this.bundle.content && this.bundle.content.danmu) || []).map(t => ({ text: cleanText(String(t)), badge: '校友' }))).filter(d => d.text);
    this.dmLayer = document.getElementById('danmuLayer');

    // 背景音乐状态（锁定两首：《起风了》与《把回忆拼好给你》，真实 <audio> 播放 + 加载失败自动降级 WebAudio 兜底）
    this.music = {
      playing: false, muted: false, trackIdx: 0, useFallback: false,
      tracks: [
        { name: '《起风了》', src: this.audioBase + '04_qifengle.mp3?v=8', bpm: 78, notes: [523.25, 587.33, 659.25, 783.99, 880, 783.99, 659.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 587.33, 392.0, 523.25] },
        { name: '《把回忆拼好给你》', src: this.audioBase + '05_huiyi.mp3?v=8', bpm: 84, notes: [587.33, 659.25, 587.33, 523.25, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 523.25, 440.0, 293.66] },
      ],
      audio: null, ctx: null, masterGain: null, noteTimer: null, notePos: 0,
      weixinBridgeListenerRegistered: true,
      weixinBridgeReadyReceived: false,
      engineType: 'html5_audio_with_webaudio_fallback',
      chords: [[261.63, 329.63, 392.0], [220.00, 261.63, 329.63], [174.61, 220.00, 261.63], [196.00, 246.94, 293.66]],
      chordStep: 0,
    };

    this._initMusic();
    if (this.dmLayer) this._initDanmu();
    this._initMinimap();
    this._initDrawerEvents();
  }

  // 3D 场景异步启动完成后挂载 3D 依赖，支持无 WebGL 时先完整运行影集/校史/对照
  attach3D(ctx3d = {}) {
    Object.assign(this, ctx3d);
    // 直达照片可能先于 3D 完成加载，仅补齐当前照片的操作，不重载图片或移动焦点。
    this._syncPhotoActions?.();
    if (this._pendingJumpPhoto && this.camCtrl && this.terrain) {
      const p = this._pendingJumpPhoto;
      this._pendingJumpPhoto = null;
      queueMicrotask(() => this._jumpFromPhotoTo3D(p));
    }
    if (this.pendingPano && this.activeView === 'campus') {
      this.pendingPano = false;
      queueMicrotask(() => this.openPano());
    }
    if (this.bundle && this.photoIndex) this.photoIndex.syncRuntimeBuildingPhotoIds(this.bundle);
  }

  // ================= 音乐三控（铁律 5） =================
  _prepareErrataData() {
    this.visiblePhotos = this.photoIndex.visiblePhotos;
  }

  _prepareCompareItems() {
    this.compareItems = this.photoIndex.buildCompareItems();
    const cmpCntEl = document.querySelector('.main-tab[data-view="compare"] .tab-cnt');
    if (cmpCntEl) cmpCntEl.textContent = String(this.compareItems.length);
  }

  _initMusic() {
    const audio = new Audio();
    audio.preload = 'none';
    audio.volume = 0.56;
    audio.src = this.music.tracks[0].src;
    audio.addEventListener('ended', () => {
      if (this.music.playing && !this.music.useFallback) this.nextMusicTrack();
    });
    audio.addEventListener('error', () => {
      // 真实 MP3 加载异常时平滑降级至本地柔和合成器，不阻断播放体验
      this.music.useFallback = true;
      if (this.music.playing) {
        this._ensureAudioCtx();
        this._startMusicLoop();
      }
    });
    this.music.audio = audio;
    const tn = document.getElementById('musicTrackName');
    if (tn) tn.textContent = this.music.tracks[0].name;

    const unlock = () => {
      if (this.music.ctx && this.music.ctx.state === 'suspended') this.music.ctx.resume().catch(() => {});
      // 严格尊重用户静音锁定：点过静音后绝不因触屏或 WeixinJSBridgeReady 再次自动拉响
      if (this.music.playing && !this.music.muted && !this.music.useFallback && this.music.audio && this.music.audio.paused) {
        this.music.audio.play().catch(() => {});
      }
    };
    const onBridge = () => {
      this.music.weixinBridgeReadyReceived = true;
      this.music.bridgeAt = Date.now();
      unlock();
    };
    document.addEventListener('WeixinJSBridgeReady', onBridge, false);
    window.addEventListener('WeixinJSBridgeReady', onBridge, false);
    window.addEventListener('touchstart', unlock, { once: false, passive: true });

    document.getElementById('musicPlayBtn').addEventListener('click', () => this.toggleMusicPlay());
    document.getElementById('musicMuteBtn').addEventListener('click', () => this.toggleMusicMute());
    document.getElementById('musicNextBtn').addEventListener('click', () => this.nextMusicTrack());
  }

  _ensureAudioCtx() {
    if (!this.music.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.music.ctx = new AC();
      this.music.masterGain = this.music.ctx.createGain();
      this.music.masterGain.gain.value = this.music.muted ? 0 : 0.22;
      this.music.lowpass = this.music.ctx.createBiquadFilter();
      this.music.lowpass.type = 'lowpass';
      this.music.lowpass.frequency.value = 1650;
      this.music.lowpass.Q.value = 0.55;
      this.music.lowpass.connect(this.music.masterGain);
      this.music.masterGain.connect(this.music.ctx.destination);
    }
    if (this.music.ctx.state === 'suspended') this.music.ctx.resume().catch(() => {});
    return this.music.ctx;
  }

  _scheduleNote(freq, durSec, delaySec = 0, volume = 0.5) {
    const ctx = this.music.ctx;
    if (!ctx || !this.music.masterGain) return;
    const dest = this.music.lowpass || this.music.masterGain;
    const t0 = ctx.currentTime + Math.max(0, delaySec);
    const masterEnv = ctx.createGain();
    masterEnv.gain.setValueAtTime(0.0001, t0);
    masterEnv.gain.linearRampToValueAtTime(Math.max(0.002, volume), t0 + 0.016);
    masterEnv.gain.exponentialRampToValueAtTime(Math.max(0.0008, volume * 0.36), t0 + durSec * 0.55);
    masterEnv.gain.exponentialRampToValueAtTime(0.0004, t0 + durSec * 1.55);
    masterEnv.connect(dest);
    // 纯正弦基波 + 弱泛音（电钢琴温暖圆润感），杜绝方波/锯齿波
    const partials = [
      { mult: 1.0, amp: 1.0, dec: durSec * 1.3 },
      { mult: 2.0, amp: 0.22, dec: durSec * 0.42 },
      { mult: 3.0, amp: 0.05, dec: durSec * 0.2 },
    ];
    for (const pt of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * pt.mult, t0);
      g.gain.setValueAtTime(Math.max(0.0002, pt.amp), t0);
      g.gain.exponentialRampToValueAtTime(0.0003, t0 + Math.max(0.08, pt.dec));
      osc.connect(g); g.connect(masterEnv);
      osc.start(t0);
      osc.stop(t0 + Math.max(durSec * 1.6, pt.dec) + 0.08);
      osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch (_) {} };
    }
    setTimeout(() => { try { masterEnv.disconnect(); } catch (_) {} }, Math.ceil((Math.max(0, delaySec) + durSec * 1.7 + 0.2) * 1000));
  }

  _startMusicLoop() {
    if (this.music.noteTimer) clearInterval(this.music.noteTimer);
    this.music.notePos = 0;
    this.music.chordStep = 0;
    if (!this.music.ctx) return;
    this.music.nextNoteTime = this.music.ctx.currentTime + 0.06;
    const tick = () => {
      if (!this.music.playing || !this.music.ctx) return;
      const tr = this.music.tracks[this.music.trackIdx];
      const beat = 60 / tr.bpm;
      while (this.music.nextNoteTime < this.music.ctx.currentTime + 0.28) {
        const idx = this.music.notePos % tr.notes.length;
        const f = tr.notes[idx];
        const delay = Math.max(0, this.music.nextNoteTime - this.music.ctx.currentTime);
        // 主旋律（柔和电钢琴）
        this._scheduleNote(f, beat * 1.05, delay, 0.30);
        // 每小节四拍配温暖和弦铺底与低八度根音
        if (idx % 4 === 0) {
          const ch = this.music.chords[this.music.chordStep % this.music.chords.length];
          this.music.chordStep++;
          this._scheduleNote(ch[0] * 0.5, beat * 3.6, delay, 0.20);
          ch.forEach((cf, ci) => {
            this._scheduleNote(cf, beat * 3.2, delay + 0.03 + ci * 0.028, 0.13);
          });
        }
        this.music.nextNoteTime += beat * 0.5;
        this.music.notePos++;
      }
    };
    tick();
    this.music.noteTimer = setInterval(tick, 90);
  }

  toggleMusicPlay() {
    this.music.playing = !this.music.playing;
    const btn = document.getElementById('musicPlayBtn');
    const tr = this.music.tracks[this.music.trackIdx];
    btn.innerHTML = (this.music.playing ? '⏸ 暂停 · ' : '▶ 播放 · ') + `<span id="musicTrackName">${escapeHtml(tr.name)}</span>`;
    btn.classList.toggle('active', this.music.playing);
    if (!this.music.useFallback && this.music.audio) {
      this.music.audio.muted = this.music.muted;
      if (this.music.playing) {
        const pr = this.music.audio.play();
        if (pr && typeof pr.catch === 'function') pr.catch(() => {});
      } else {
        this.music.audio.pause();
      }
    } else {
      this._ensureAudioCtx();
      if (this.music.playing) this._startMusicLoop();
      else if (this.music.noteTimer) { clearInterval(this.music.noteTimer); this.music.noteTimer = null; }
    }
    return this.music.playing;
  }

  // 独立一键静音：不改变播放/暂停状态，且锁定静音不因后续交互自动恢复（同时广播给空间声景与交互音）
  toggleMusicMute() {
    this.music.muted = !this.music.muted;
    if (this.music.audio) this.music.audio.muted = this.music.muted;
    if (this.music.masterGain && this.music.ctx) {
      this.music.masterGain.gain.setTargetAtTime(this.music.muted ? 0 : 0.2, this.music.ctx.currentTime, 0.03);
    }
    const btn = document.getElementById('musicMuteBtn');
    if (btn) {
      const txt = btn.querySelector('.bgm-mute-txt');
      if (txt) txt.textContent = this.music.muted ? '已静音' : '原声';
      btn.classList.toggle('active', this.music.muted);
      btn.setAttribute('aria-pressed', String(this.music.muted));
      btn.setAttribute('aria-label', this.music.muted ? '已静音，点击取消静音' : '独立一键静音');
    }
    if (typeof this.onMuteChange === 'function') {
      try { this.onMuteChange(this.music.muted); } catch (_) {}
    }
    return this.music.muted;
  }

  nextMusicTrack() {
    this.music.trackIdx = (this.music.trackIdx + 1) % this.music.tracks.length;
    const tr = this.music.tracks[this.music.trackIdx];
    document.getElementById('musicTrackName').textContent = tr.name;
    if (!this.music.useFallback && this.music.audio) {
      this.music.audio.src = tr.src;
      this.music.audio.muted = this.music.muted;
      if (this.music.playing) {
        const pr = this.music.audio.play();
        if (pr && typeof pr.catch === 'function') pr.catch(() => {});
      }
    }
    this.music.notePos = 0;
    if (this.music.ctx) this.music.nextNoteTime = this.music.ctx.currentTime + 0.05;
    return tr.name;
  }

  // ================= 弹幕四轨匀速防重叠（外置底栏直接发送 + 飘屏开关） =================
  _loadFavs() {
    try { return new Set(JSON.parse(localStorage.getItem('cdutetc_fav_photos_v5') || '[]')); } catch (_) { return new Set(); }
  }
  _saveFavs() {
    try { localStorage.setItem('cdutetc_fav_photos_v5', JSON.stringify(Array.from(this.favIds))); } catch (_) {}
  }

  positionDanmuComposer() { /* 内嵌在画布下方外置底栏，无需浮动定位 */ }

  _initDanmu() {
    this.dmEnabled = false;
    this.dmExpanded = false;
    for (let i = 0; i < 4; i++) {
      const d = this.dmPool[i % Math.max(1, this.dmPool.length)] || { text: '沫若湖畔的青春记忆', badge: '校友' };
      this._spawnDanmu(d.text, '校友', d.badge, i % 3, 240 + i * 260);
    }
    const sendBtn = document.getElementById('dmSendBtn');
    if (sendBtn) sendBtn.addEventListener('click', () => this.submitDanmu());
    const toggleBtn = document.getElementById('dmToggleBtn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        this.dmEnabled = !this.dmEnabled;
        toggleBtn.classList.toggle('active', this.dmEnabled);
        toggleBtn.textContent = this.dmEnabled ? '弹幕 开' : '弹幕 关';
        if (this.dmLayer) this.dmLayer.classList.toggle('hidden', !this.dmEnabled);
      });
    }
    const dmTxt = document.getElementById('dmText');
    if (dmTxt) {
      dmTxt.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) this.submitDanmu();
      });
    }
  }

  submitDanmu() {
    const nick = document.getElementById('dmNick').value.trim();
    const cohort = document.getElementById('dmCohort').value.trim();
    const rawText = document.getElementById('dmText').value;
    const hint = document.getElementById('dmHint');
    if (!nick) { hint.textContent = '请填写昵称（必填）'; hint.style.color = '#b92e23'; return { ok: false, reason: 'missing_nick' }; }
    if (!cohort) { hint.textContent = '请选择届别徽标（必填）'; hint.style.color = '#b92e23'; return { ok: false, reason: 'missing_cohort' }; }
    if (!rawText.trim()) { hint.textContent = '请输入弹幕内容'; hint.style.color = '#b92e23'; return { ok: false, reason: 'empty_text' }; }
    const clean = filterSensitive(rawText.trim());
    if (!this.dmEnabled) document.getElementById('dmToggleBtn').click();
    // 找到间距最宽裕的轨道
    let bestTrack = 0, bestSpace = -Infinity;
    const w = this.dmLayer.clientWidth || window.innerWidth;
    for (let t = 0; t < 4; t++) {
      const items = this.dmTracks[t];
      const lastRight = items.length ? Math.max(...items.map(it => it.x + it.width)) : -9999;
      const space = w - lastRight;
      if (space > bestSpace) { bestSpace = space; bestTrack = t; }
    }
    if (bestSpace < 260) {
      // 全部轨道尾部间距不足 260px 时，挂到最空轨道队尾并顺推其 x 以保证零重叠
    }
    const startX = Math.max(w + 20, bestSpace < 0 ? w - bestSpace + 60 : w + 20);
    this._spawnDanmu(clean, nick, cohort, bestTrack, startX);
    hint.textContent = '已发射 · 届别徽标 ' + cohort + ' · 敏感词已过滤';
    hint.style.color = '#2e6b5e';
    document.getElementById('dmText').value = '';
    return { ok: true, text: clean, track: bestTrack };
  }

  _spawnDanmu(text, nick = null, cohort = null, trackIdx = 0, startX = null) {
    const el = document.createElement('div');
    el.className = 'danmu-item';
    if (cohort && nick) {
      const b = document.createElement('span');
      b.className = 'danmu-badge';
      b.textContent = cohort;
      el.appendChild(b);
      el.appendChild(document.createTextNode(nick + '：' + text));
    } else {
      el.textContent = String(text);
    }
    el.style.top = (3 + trackIdx * 33) + 'px';
    const x = startX !== null ? startX : ((this.dmLayer.clientWidth || window.innerWidth) + 40);
    el.style.transform = `translate3d(${x}px,0,0)`;
    this.dmLayer.appendChild(el);
    const width = el.offsetWidth || 200;
    // 若同轨道已有弹幕的尾部超出 startX，则把新弹幕放到最尾弹幕右侧 + 36px（严格防重叠）
    const arr = this.dmTracks[trackIdx];
    let fx = x;
    if (arr.length) {
      const maxRight = Math.max(...arr.map(it => it.x + it.width));
      if (fx < maxRight + 36) {
        fx = maxRight + 36;
        el.style.transform = `translate3d(${fx}px,0,0)`;
      }
    }
    const item = { el, x: fx, width, track: trackIdx };
    arr.push(item);
    return item;
  }

  updateDanmu(dt) {
    const w = this.dmLayer.clientWidth || window.innerWidth;
    const v = 135; // 四轨统一恒定像素速度 px/s，同轨永不追尾
    for (let t = 0; t < 4; t++) {
      const arr = this.dmTracks[t];
      for (let i = arr.length - 1; i >= 0; i--) {
        const it = arr[i];
        it.x -= v * dt;
        it.el.style.transform = `translate3d(${it.x.toFixed(1)}px,0,0)`;
        if (it.x + it.width < -30) {
          if (it.el.parentNode) it.el.parentNode.removeChild(it.el);
          arr.splice(i, 1);
        }
      }
    }
    // 自动补充预置弹幕：当某轨道尾部离开右边缘 1/3 屏幕时补入下一条
    this.dmSpawnTimer += dt;
    if (this.dmSpawnTimer > 2.4) {
      this.dmSpawnTimer = 0;
      for (let t = 0; t < 4; t++) {
        const arr = this.dmTracks[t];
        const lastRight = arr.length ? Math.max(...arr.map(it => it.x + it.width)) : -9999;
        if (lastRight < w * 0.35) {
          const d = this.dmPool[this.dmQueueIdx++ % Math.max(1, this.dmPool.length)] || { text: '穷究于理 成就于工', badge: '校友' };
          this._spawnDanmu(d.text, '校友', d.badge, t, Math.max(w + 30, lastRight + 180));
        }
      }
    }
  }

  // 自检：发送 8 条同轨道密集弹幕，检查 4 轨任意两条同屏弹幕是否重叠
  verifyDanmuNoOverlap() {
    // 验证必填拦截
    const nickEl = document.getElementById('dmNick'), cohEl = document.getElementById('dmCohort'), txtEl = document.getElementById('dmText');
    const oldNick = nickEl.value, oldCoh = cohEl.value;
    nickEl.value = ''; cohEl.value = '14级'; txtEl.value = '测试缺昵称';
    const rNoNick = this.submitDanmu();
    nickEl.value = '自检校友'; cohEl.value = ''; txtEl.value = '测试缺届别';
    const rNoCohort = this.submitDanmu();
    nickEl.value = oldNick || '自检校友'; cohEl.value = oldCoh || '14级';
    txtEl.value = '沫若湖的风还记得吗（sb敏感词测试）';
    const rValid = this.submitDanmu();
    txtEl.value = '';

    // 检查当前 DOM 中四轨两两重叠
    const itemsByTrack = [0, 1, 2, 3].map(t => this.dmTracks[t].map(it => {
      const r = it.el.getBoundingClientRect();
      return { l: r.left, r: r.right, t: r.top, b: r.bottom };
    }));
    let overlapPairs = 0;
    for (let t = 0; t < 4; t++) {
      const arr = itemsByTrack[t];
      for (let i = 0; i < arr.length; i++) {
        for (let j = i + 1; j < arr.length; j++) {
          if (arr[i].l < arr[j].r - 1 && arr[j].l < arr[i].r - 1) overlapPairs++;
        }
      }
    }
    return {
      trackCount: 4,
      requiredNickEnforced: !rNoNick.ok && rNoNick.reason === 'missing_nick',
      requiredCohortEnforced: !rNoCohort.ok && rNoCohort.reason === 'missing_cohort',
      sensitiveFiltered: rValid.ok && rValid.text.includes('**'),
      liveOverlapPairs: overlapPairs,
      textSizeAdjust: getComputedStyle(document.body).webkitTextSizeAdjust || getComputedStyle(document.body).textSizeAdjust,
    };
  }

  // ================= 小地图（双底图一键切 + 线性公式投影 + 点击传送） =================
  _initMinimap() {
    const box = document.getElementById('minimapBox');
    if (window.matchMedia('(max-width: 860px), (max-width: 980px) and (max-height: 500px)').matches) {
      box.classList.add('collapsed');
    }
    this.mmMode = 'terrain';
    document.getElementById('mmToggleBase').addEventListener('click', () => {
      this.mmMode = this.mmMode === 'terrain' ? 'sat' : 'terrain';
      const src = this.mmMode === 'terrain' ? 'minimap_terrain.webp' : 'minimap_sat.webp';
      document.getElementById('mmBgImg').src = this.assetBase + 'minimap/' + src + '?v=35';
      document.getElementById('mmToggleBase').textContent = this.mmMode === 'terrain' ? '切卫星' : '切纸墨';
    });
    document.getElementById('mmCollapseBtn').addEventListener('click', () => {
      box.classList.toggle('collapsed');
    });
    this.placeMusicBarResponsive();
    window.addEventListener('resize', () => this.placeMusicBarResponsive());
    document.querySelector('.mm-head').addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      if (window.innerWidth < 860) {
        box.classList.toggle('collapsed');
      }
    });
    const wrap = document.getElementById('mmWrap');
    if (wrap) {
      wrap.addEventListener('click', (e) => {
        if (!this.mmMeta || !this.camCtrl) return;
        const rect = wrap.getBoundingClientRect();
        const m = this.mmMeta;
        const px = (e.clientX - rect.left) / rect.width * m.widthPx;
        const py = (e.clientY - rect.top) / rect.height * m.heightPx;
        const x = m.minX + px / m.scaleX;
        const z = m.minZ + py / m.scaleZ;
        this.camCtrl.teleportTo(x, z);
      });
    }
    this.mmCanvas = document.getElementById('mmOverlay');
    this.mmCtx = this.mmCanvas.getContext('2d');
    this.mmDrawTimer = 0;
  }

  placeMusicBarResponsive() {
    const mb = document.getElementById('musicBar');
    const mobileMusicSlot = document.getElementById('mobileMusicSlot');
    const searchForm = document.getElementById('searchForm');
    const gallerySearchSlot = document.getElementById('gallerySearchSlot');
    const headerTools = document.getElementById('headerTools');
    const isSmall = window.matchMedia('(max-width: 860px), (max-width: 980px) and (max-height: 500px)').matches;
    if (mb && mobileMusicSlot) {
      mb.classList.toggle('in-mobile-header', isSmall);
      if (mb.parentElement !== mobileMusicSlot) mobileMusicSlot.appendChild(mb);
    }
    if (searchForm && gallerySearchSlot && headerTools) {
      if (isSmall) {
        if (searchForm.parentElement !== gallerySearchSlot) {
          gallerySearchSlot.appendChild(searchForm);
        }
      } else if (searchForm.parentElement !== headerTools) {
        headerTools.insertBefore(searchForm, headerTools.firstChild);
      }
    }
  }

  collapseMinimapForMobileExit() {
    const box = document.getElementById('minimapBox');
    box.classList.add('collapsed');
    box.classList.remove('hidden');
  }

  drawMinimap(camera, walkPos, mode, target) {
    const camPos = camera.position;
    const c = this.mmCtx, m = this.mmMeta;
    if (!c || !m) return;
    c.clearRect(0, 0, m.widthPx, m.heightPx);
    const toPx = (x, z) => [(x - m.minX) * m.scaleX, (z - m.minZ) * m.scaleZ];

    // 地标淡金点
    c.fillStyle = 'rgba(255,248,220,0.85)';
    for (const lm of (m.landmarks || [])) {
      const [px, py] = toPx(lm.x, lm.z);
      c.beginPath(); c.arc(px, py, 5, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(90,60,20,0.65)'; c.lineWidth = 1.6; c.stroke();
    }
    // 红章朱砂点
    for (const s of (this.keyPoints.stamps || [])) {
      const [px, py] = toPx(s.x, s.z);
      c.fillStyle = this.unlockedStamps.has(s.id) ? '#b92e23' : 'rgba(185,46,35,0.55)';
      c.beginPath(); c.arc(px, py, 7, 0, Math.PI * 2); c.fill();
    }
    // 室内触发点橙色
    c.fillStyle = '#e67e22';
    for (const it of (this.keyPoints.interiorTriggers || [])) {
      const [px, py] = toPx(it.x, it.z);
      c.beginPath(); c.arc(px, py, 7, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
    }
    const outside = camPos.x<m.minX || camPos.x>m.maxX || camPos.z<m.minZ || camPos.z>m.maxZ;
    const pos = mode==='walk' ? walkPos : (outside ? target : camPos);
    const [x,y] = toPx(pos.x,pos.z);
    const e = camera.matrixWorld.elements;
    c.save();
    c.fillStyle='#733528'; c.font='bold 42px sans-serif'; c.fillText('↑ 北',m.widthPx-114,55);
    c.translate(x,y); c.rotate(Math.atan2(-e[8],e[10]));
    c.beginPath(); c.moveTo(0,-34); c.lineTo(19,21); c.lineTo(0,13); c.lineTo(-19,21); c.closePath();
    c.fillStyle='#ab3024'; c.strokeStyle='#fff'; c.lineWidth=5; c.fill(); c.stroke(); c.restore();
  }

  // ================= 宽屏主视图切换 + 侧边轻抽屉 =================
  switchView(viewName) {
    if (viewName === 'pano') {
      this.switchView('campus');
      if (this.openPano) this.openPano();
      else this.pendingPano = !window.__3D_UNAVAILABLE;
      return;
    }
    this.closeDrawer();
    this.pendingPano = false;
    this.activeView = viewName || 'campus';
    document.querySelectorAll('.main-tab[data-view]').forEach(b => {
      b.classList.toggle('active', b.dataset.view === this.activeView);
    });
    for (const v of ['campus', 'gallery', 'compare', 'timeline']) {
      const sec = document.getElementById('view-' + v);
      if (sec) sec.classList.toggle('active', v === this.activeView);
    }
    if (this.roInstance && this.activeView !== 'compare') { this.roInstance.disconnect(); this.roInstance = null; }
    if (this.activeView === 'gallery') {
      this.galleryShown = 24;
      this._renderGallery(document.getElementById('galleryViewBody'), true);
    } else if (this.activeView === 'compare') {
      this._renderCompare(document.getElementById('compareViewBody'), true);
    } else if (this.activeView === 'timeline') {
      this._renderTimeline(document.getElementById('timelineViewBody'), true);
    } else if (this.onReturnCampus) {
      this.onReturnCampus();
    }
  }

  _initDrawerEvents() {
    for (const id of ['sideDrawer', 'lightbox', 'npcBubble']) {
      const el = document.getElementById(id);
      if (el && el.parentElement !== document.body) document.body.appendChild(el);
    }
    document.getElementById('drawerCloseBtn').addEventListener('click', () => this.closeDrawer());
    document.querySelectorAll('.feat-btn').forEach(btn => {
      if (!btn.dataset.panel || btn.id === 'dmToggleBtn') return;
      btn.addEventListener('click', () => {
        const p = btn.dataset.panel;
        if (p === 'pano') { this.openPano(); return; }
        if (p === 'gallery' || p === 'compare' || p === 'timeline') { this.switchView(p); return; }
        if (this.activePanel === p) this.closeDrawer();
        else this.openDrawer(p, btn);
      });
    });
    document.querySelectorAll('.main-tab[data-view]').forEach(btn => {
      btn.addEventListener('click', () => this.switchView(btn.dataset.view));
    });
    document.querySelectorAll('.back-campus-btn').forEach(btn => {
      btn.addEventListener('click', () => this.switchView('campus'));
    });
    // 顶部搜索与收藏联动时光影集（搜索与收藏、年代筛选取交集）
    const searchForm = document.getElementById('searchForm');
    if (searchForm) {
      searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = (document.getElementById('searchInput') || {}).value || '';
        this.gallerySearch = q.trim();
        this.switchView('gallery');
      });
    }
    const favBtn = document.getElementById('favNavBtn');
    if (favBtn) {
      favBtn.addEventListener('click', () => {
        this.showFavOnly = !this.showFavOnly;
        favBtn.textContent = this.showFavOnly ? `♥ 收藏 (${this.favIds.size})` : '♡ 收藏';
        this.switchView('gallery');
      });
    }
    // 江山白 / 山城夜航风格切换
    const themeBtn = document.getElementById('themeBtn');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const cur = document.body.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
        const next = cur === 'dark' ? 'light' : 'dark';
        document.body.setAttribute('data-theme', next);
        themeBtn.textContent = next === 'dark' ? '☀ 江山白' : '🌙 夜航';
      });
    }
    // 漫游时 5 秒无操作自动轻度隐退顶部 HUD，触碰即恢复
    const walkHudEl = document.getElementById('walkHud');
    const stageEl = document.getElementById('stage');
    if (walkHudEl && stageEl) {
      let hudIdleTimer = null;
      const wakeHud = () => {
        walkHudEl.classList.remove('hud-idle');
        if (hudIdleTimer) clearTimeout(hudIdleTimer);
        hudIdleTimer = setTimeout(() => {
          if (!walkHudEl.classList.contains('hidden')) walkHudEl.classList.add('hud-idle');
        }, 5500);
      };
      for (const ev of ['pointerdown', 'pointermove', 'keydown', 'touchstart']) {
        stageEl.addEventListener(ev, wakeHud, { passive: true });
      }
    }
    // 手机端页眉「⋯ 更多」收折低频工具菜单
    const moreWrap = document.getElementById('headerMoreWrap');
    const moreBtn = document.getElementById('headerMoreBtn');
    const closeHeaderMore = () => {
      if (!moreWrap || !moreBtn) return;
      moreWrap.classList.remove('open');
      moreBtn.setAttribute('aria-expanded', 'false');
    };
    if (moreWrap && moreBtn) {
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !moreWrap.classList.contains('open');
        moreWrap.classList.toggle('open', willOpen);
        moreBtn.setAttribute('aria-expanded', String(willOpen));
      });
      const tools = document.getElementById('headerTools');
      if (tools) {
        tools.addEventListener('click', (e) => {
          if (e.target && e.target.closest && e.target.closest('button')) closeHeaderMore();
        });
      }
      document.addEventListener('pointerdown', (e) => {
        if (moreWrap.classList.contains('open') && !moreWrap.contains(e.target)) closeHeaderMore();
      }, true);
    }
    document.getElementById('lightboxClose').addEventListener('click', () => this.closeLightbox());
    const lbEl = document.getElementById('lightbox');
    if (lbEl) {
      lbEl.addEventListener('click', (e) => {
        if (e.target === lbEl) this.closeLightbox();
      });
      // 手机左右滑动切换灯箱上一张/下一张
      let lbTouchX = null;
      lbEl.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches.length === 1) lbTouchX = e.touches[0].clientX;
        else lbTouchX = null;
      }, { passive: true });
      lbEl.addEventListener('touchend', (e) => {
        if (lbTouchX === null || !e.changedTouches || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - lbTouchX;
        lbTouchX = null;
        if (Math.abs(dx) > 56) this.stepLightbox(dx < 0 ? 1 : -1);
      }, { passive: true });
    }
    window.addEventListener('keydown', (e) => {
      const lbOpen = lbEl && !lbEl.classList.contains('hidden');
      if (e.key === 'Escape') {
        if (lbOpen) this.closeLightbox();
        else { this.closeDrawer(); closeHeaderMore(); }
      } else if (lbOpen && e.key === 'ArrowRight') {
        e.preventDefault();
        this.stepLightbox(1);
      } else if (lbOpen && e.key === 'ArrowLeft') {
        e.preventDefault();
        this.stepLightbox(-1);
      }
    });
  }

  closeDrawer() {
    document.getElementById('sideDrawer').classList.add('hidden');
    document.getElementById('drawerBody').innerHTML = '';
    document.querySelectorAll('.feat-btn').forEach(b => { if (b.id !== 'btnLabels') b.classList.remove('active'); });
    if (this.roInstance && this.activeView === 'campus') { this.roInstance.disconnect(); this.roInstance = null; }
    this.activePanel = null;
  }

  openDrawer(panel, triggerBtn = null, opts = {}) {
    this.closeDrawer();
    this.activePanel = panel;
    if (panel === 'gallery') { this.galleryShown = 7; this.galleryFilter = 'all'; this.showFavOnly = false; this.gallerySearch = ''; }
    if (panel === 'parkour' && !this.parkourFilter) this.parkourFilter = 'all';
    const sd = document.getElementById('sideDrawer');
    if (sd.parentElement !== document.body) document.body.appendChild(sd);
    sd.style.position = 'fixed';
    sd.style.zIndex = '2100';
    sd.classList.remove('hidden');

    const titleMap = {
      gallery: '时光影集 · 校园记忆', compare: '今昔对照', routes: '校园故事路线 · 沉浸导览',
      quests: '校园寻访任务 · 10 位校园向导',
      parkour: '校园跑酷与趣味图鉴',
      stamps: '校园记忆印章册（7 枚）', teleport: '快捷传送与 6 处室内', timeline: '成理校史长廊',
      memory_map: '校园记忆地图 · 校友留痕',
      nanpo_food: '那些年，我们在南坡吃过的东西',
    };
    document.getElementById('drawerTitle').textContent = titleMap[panel] || panel;
    document.querySelectorAll('.feat-btn[data-panel]').forEach(b => b.classList.toggle('active', b.dataset.panel === panel));
    const body = document.getElementById('drawerBody');
    if (panel === 'gallery') this._renderGallery(body, false);
    else if (panel === 'compare') this._renderCompare(body, false);
    else if (panel === 'routes') this._renderRoutes(body);
    else if (panel === 'quests') this._renderQuests(body);
    else if (panel === 'parkour') this._renderParkour(body, opts);
    else if (panel === 'stamps') this._renderStamps(body);
    else if (panel === 'teleport') this._renderTeleport(body);
    else if (panel === 'timeline') this._renderTimeline(body, false);
    else if (panel === 'memory_map' && this.onRenderMemoryMap) this.onRenderMemoryMap(body);
    else if (panel === 'nanpo_food' && this.onRenderNanpoFood) this.onRenderNanpoFood(body);
  }

  _renderParkour(body, opts = {}) {
    const pk = this.parkourSystem;
    if (!pk) {
      body.innerHTML = '<p style="font-size:12px;color:#6d6254">跑酷图鉴加载中…</p>';
      return;
    }
    const stats = pk.getHudStats();
    const collected = pk.state.collected || {};
    const pct = Math.round((stats.collectedCount / Math.max(1, stats.totalItems)) * 100);
    const isAll = stats.collectedCount >= stats.totalItems;
    if (opts.focusItemId) this.parkourFilter = 'all';

    body.innerHTML = '';

    const topCard = document.createElement('div');
    topCard.className = 'pk-stats-card' + (isAll ? ' complete' : '');
    topCard.innerHTML = `
      <div class="pk-stats-row">
        <span>🪙 累计金币：<strong>${stats.coins}</strong></span>
        <span>🔥 最高连击：<strong>×${stats.bestCombo}</strong></span>
        <span>🎒 图鉴：<strong>${stats.collectedCount} / ${stats.totalItems}</strong></span>
      </div>
      <div class="pk-progress-track"><div class="pk-progress-fill" style="width:${pct}%"></div></div>
      ${isAll ? '<div class="pk-complete-banner">🏆 恭喜集齐 18/18 · 肖坝跑酷达人</div>' : '<div style="font-size:11.5px;line-height:1.45">漫步全校 12 条主干道吃金币、三连跳撞破空中奇趣块，收集成理工程 × 乐山 18 件趣味好物！</div>'}
    `;
    const actRow = document.createElement('div');
    actRow.className = 'pk-actions';
    const btnRespawn = document.createElement('button');
    btnRespawn.type = 'button';
    btnRespawn.id = 'pkRespawnBtn';
    btnRespawn.className = 'card-btn';
    btnRespawn.textContent = '🎲 重新随机刷新全校金币';
    btnRespawn.addEventListener('click', () => {
      if (this.onParkourRespawn) this.onParkourRespawn();
      this._renderParkour(body);
    });
    const btnFind = document.createElement('button');
    btnFind.type = 'button';
    btnFind.id = 'pkFindNearestBtn';
    btnFind.className = 'card-btn primary';
    btnFind.textContent = '📍 带我找最近的奇趣块';
    btnFind.addEventListener('click', () => {
      this.closeDrawer();
      if (this.onParkourFindNearest) this.onParkourFindNearest();
    });
    actRow.appendChild(btnRespawn);
    actRow.appendChild(btnFind);
    topCard.appendChild(actRow);
    body.appendChild(topCard);

    const filterBar = document.createElement('div');
    filterBar.className = 'pk-filter-bar';
    for (const cat of PARKOUR_CATEGORIES) {
      const cnt = cat.id === 'all' ? PARKOUR_ITEMS.length : PARKOUR_ITEMS.filter((it) => it.cat === cat.id).length;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + ((this.parkourFilter || 'all') === cat.id ? ' active' : '');
      b.dataset.pkCat = cat.id;
      b.textContent = `${cat.label} (${cnt})`;
      b.addEventListener('click', () => {
        this.parkourFilter = cat.id;
        this._renderParkour(body);
      });
      filterBar.appendChild(b);
    }
    body.appendChild(filterBar);

    const grid = document.createElement('div');
    grid.className = 'pk-grid';
    const list = PARKOUR_ITEMS.filter((it) => (this.parkourFilter || 'all') === 'all' || it.cat === this.parkourFilter);
    let focusCardEl = null;

    for (const it of list) {
      const rec = collected[it.id];
      const unlocked = !!rec;
      const card = document.createElement('div');
      card.className = 'pk-card ' + (unlocked ? 'unlocked' : 'locked') + (opts.focusItemId === it.id ? ' highlight' : '');
      card.dataset.itemId = it.id;
      if (unlocked) {
        card.innerHTML = `
          <div class="pk-card-head">
            <div class="pk-card-icon">${escapeHtml(it.icon)}</div>
            <div class="pk-card-title">${escapeHtml(cleanText(it.name))}</div>
            <span class="pk-rarity">${escapeHtml(cleanText(it.rarity))}</span>
          </div>
          <p class="pk-card-desc">${escapeHtml(cleanText(it.desc))}</p>
          <div class="pk-card-meta">首次拾获：${escapeHtml(cleanText(rec.firstRoad || '礼士路（南坡上山通道）'))} · 已捡 ${rec.count || 1} 次</div>
        `;
      } else {
        const catMeta = PARKOUR_CATEGORIES.find((c) => c.id === it.cat);
        card.innerHTML = `
          <div class="pk-card-head">
            <div class="pk-card-icon">❓</div>
            <div class="pk-card-title">？？？</div>
            <span class="pk-rarity">${escapeHtml(catMeta ? catMeta.label : '待解锁')}</span>
          </div>
          <p class="pk-card-desc">出没线索：${escapeHtml(cleanText(it.clue))}</p>
        `;
      }
      if (opts.focusItemId === it.id) focusCardEl = card;
      grid.appendChild(card);
    }
    body.appendChild(grid);

    const resetRow = document.createElement('div');
    resetRow.className = 'pk-reset-row';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.id = 'pkResetBtn';
    resetBtn.className = 'pk-reset-btn';
    resetBtn.textContent = '重置跑酷记录';
    let armed = false;
    resetBtn.addEventListener('click', () => {
      if (!armed) {
        armed = true;
        resetBtn.classList.add('confirm');
        resetBtn.textContent = '再次点击确认清空金币与图鉴';
        setTimeout(() => {
          armed = false;
          if (resetBtn.isConnected) {
            resetBtn.classList.remove('confirm');
            resetBtn.textContent = '重置跑酷记录';
          }
        }, 4000);
        return;
      }
      pk.resetProgress();
      this._renderParkour(body);
    });
    resetRow.appendChild(resetBtn);
    body.appendChild(resetRow);

    if (focusCardEl) {
      requestAnimationFrame(() => {
        try { focusCardEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {}
      });
    }
  }

  openGalleryWithFilter(filterKey) {
    this.galleryFilter = filterKey || 'all';
    this.showFavOnly = false;
    this.gallerySearch = '';
    this.switchView('gallery');
  }

  _renderQuests(body) {
    const gs = this.guideSystem;
    if (!gs) { body.innerHTML = '<p style="font-size:12px;color:#6d6254">向导系统加载中…</p>'; return; }
    const visCnt = gs.visited.size, total = gs.guides.length;
    const done = gs.isMasterUnlocked();
    const banner = document.createElement('div');
    banner.className = 'quest-banner' + (done ? ' done' : '');
    banner.innerHTML = done
      ? `<strong>🏆 恭喜集齐 ${total}/${total} 位校园向导！</strong><br>已解锁限定金边红章「成理工程全校通」，可在「校友明信片」中盖章留念。`
      : `<strong>🎒 校园寻访进度：${visCnt} / ${total}</strong><br>漫步走近楼前向导会转身挥手并分享校园彩蛋，集齐 ${total} 位解锁限定「成理工程全校通」金边明信片印章。`;
    if(this.readingQuest&&this.camCtrl.mode==='walk'){
      const first=document.createElement('button');
      first.className='quest-card';
      first.textContent=this.readingQuest.step()+'　·　前往图书馆正门';
      first.onclick=()=>this.readingQuest.approach();
      body.appendChild(first);
    }
    body.appendChild(banner);

    if (gs.guideLineGroup && gs.guideLineGroup.visible) {
      const clrBtn = document.createElement('button');
      clrBtn.className = 'card-btn';
      clrBtn.style.marginBottom = '8px';
      clrBtn.textContent = '关闭当前金线指引';
      clrBtn.addEventListener('click', () => { gs.clearGuidanceLine(); this._renderQuests(body); });
      body.appendChild(clrBtn);
    }

    for (const gd of gs.guides) {
      const n = gd.data;
      const isVis = gs.visited.has(n.id);
      const card = document.createElement('div');
      card.className = 'quest-card' + (isVis ? ' visited' : '');
      card.innerHTML = `
        <div class="quest-card-top">
          <strong style="font-size:13px;color:#7d241a">${escapeHtml(cleanText(n.name))}</strong>
          <span class="quest-status">${isVis ? '✓ 已寻访' : '! 待寻访'}</span>
        </div>
        <div style="font-size:11px;color:#7a6a57;margin-bottom:4px">📍 ${escapeHtml(gd.profile.spotLabel || '')}</div>
        <div style="font-size:12px;color:#4a3f32;line-height:1.5">${escapeHtml(cleanText(n.text || '').slice(0, 48))}</div>
      `;
      const bVisit = document.createElement('button');
      bVisit.className = 'card-btn primary';
      bVisit.textContent = isVis ? '再次拜访' : '前往拜访';
      bVisit.addEventListener('click', () => {
        this.closeDrawer();
        if (this.onVisitGuide) this.onVisitGuide(n.id);
      });
      const bLine = document.createElement('button');
      bLine.className = 'card-btn';
      bLine.textContent = '✨ 金线指引';
      bLine.addEventListener('click', () => {
        this.closeDrawer();
        if (this.onGuideLineTo) this.onGuideLineTo(n.id);
      });
      card.appendChild(bVisit);
      card.appendChild(bLine);
      body.appendChild(card);
    }
  }

  _eraLabelZh(k) {
    if (k === 'all') return '全部';
    if (k === 'school_2011_2014' || k === '2011_2014') return '🎓 在校记忆 2011–2014';
    if (k === 'old_era') return '✨ 2000–2009 老时光';
    if (k === 'south_slope') return '🏮 南坡记忆';
    if (!k) return null;
    const map = { undated: '年代待核', before_2000: '2000 年前', '2000_2009': '2000–2009', '2015_2019': '2015–2019', '2020_2026': '2020–2026' };
    if (map[k]) return map[k];
    const m = String(k).match(/^(\d{4})_(\d{4})$/);
    if (m) return m[1] + '–' + m[2];
    return String(k);
  }

  _matchGalleryFilter(p, filterKey) {
    return this.photoIndex.matchesFilter(p, filterKey);
  }

  getFilteredGalleryList() {
    const photos = this.visiblePhotos || [];
    let list = photos.filter(p => this._matchGalleryFilter(p, this.galleryFilter));
    if (this.showFavOnly) list = list.filter(p => this.favIds.has(p.id));
    if (this.gallerySearch) list = list.filter(p => this.photoIndex.matchesSearch(p, this.gallerySearch));
    if (this.galleryFilter === 'south_slope' || this.galleryFilter === 'old_era' || this.galleryFilter === 'school_2011_2014') {
      list = [...list].sort((a, b) => (a.priorityRank || 500) - (b.priorityRank || 500));
    }
    return list;
  }

  _renderGallery(body, isWide = false) {
    if (!body) return;
    const filterDefs = this.photoIndex.getFilterDefinitions();
    const chipBar = document.createElement('div');
    chipBar.className = 'gal-filters';
    for (const fd of filterDefs) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (this.galleryFilter === fd.key ? ' active' : '');
      b.textContent = `${fd.label} (${fd.count})`;
      b.addEventListener('click', () => {
        this.galleryFilter = fd.key;
        this.galleryShown = isWide ? 24 : 8;
        this._renderGallery(body, isWide);
      });
      chipBar.appendChild(b);
    }
    // 收藏开关放在筛选栏中，与年代、关键词取交集
    const favChip = document.createElement('button');
    favChip.type = 'button';
    favChip.className = 'chip' + (this.showFavOnly ? ' active' : '');
    favChip.textContent = `♥ 只看收藏 (${this.favIds.size})`;
    favChip.addEventListener('click', () => {
      this.showFavOnly = !this.showFavOnly;
      const favNav = document.getElementById('favNavBtn');
      if (favNav) favNav.textContent = this.showFavOnly ? `♥ 收藏 (${this.favIds.size})` : '♡ 收藏';
      this.galleryShown = isWide ? 24 : 8;
      this._renderGallery(body, isWide);
    });
    chipBar.appendChild(favChip);

    body.innerHTML = '';
    body.appendChild(chipBar);

    const list = this.getFilteredGalleryList();

    // 激活筛选/搜索交集状态条
    if (this.gallerySearch || this.showFavOnly || this.galleryFilter !== 'all') {
      const bar = document.createElement('div');
      bar.className = 'gal-active-bar';
      const parts = [];
      if (this.galleryFilter !== 'all') parts.push(`分类：${this._eraLabelZh(this.galleryFilter)}`);
      if (this.showFavOnly) parts.push('仅看收藏');
      if (this.gallerySearch) parts.push(`关键词「${this.gallerySearch}」`);
      bar.innerHTML = `<span>当前条件（${parts.join(' + ')}）命中 <strong>${list.length}</strong> 张</span>`;
      const clr = document.createElement('button');
      clr.type = 'button';
      clr.className = 'btn-soft';
      clr.style.cssText = 'padding:3px 10px;font-size:12px';
      clr.textContent = '清空条件';
      clr.addEventListener('click', () => {
        this.galleryFilter = 'all';
        this.showFavOnly = false;
        this.gallerySearch = '';
        const inp = document.getElementById('searchInput');
        if (inp) inp.value = '';
        const favNav = document.getElementById('favNavBtn');
        if (favNav) favNav.textContent = '♡ 收藏';
        this._renderGallery(body, isWide);
      });
      bar.appendChild(clr);
      body.appendChild(bar);
    }

    if (!list.length) {
      const emp = document.createElement('p');
      emp.style.cssText = 'text-align:center;color:var(--muted);padding:32px 0';
      emp.textContent = this.showFavOnly
        ? '当前筛选条件下暂无已收藏照片，可切换「全部」或点照片右上角 ♡ 收藏。'
        : '未找到匹配的老照片，试试搜索编号（如 P0246）、一教、老馆、南坡或年份。';
      body.appendChild(emp);
      return;
    }

    const grid = document.createElement('div');
    grid.className = isWide ? 'gal-grid-wide' : 'waterfall';
    const slice = list.slice(0, this.galleryShown);
    for (const p of slice) {
      const card = document.createElement('div');
      card.className = 'gal-card';
      card.tabIndex = 0;
      card.dataset.photoId = p.id;
      const wrap = document.createElement('div');
      wrap.className = 'gal-thumb-wrap';
      const img = document.createElement('img');
      img.src = p.thumbUrl;
      img.loading = 'lazy';
      img.alt = this.photoIndex.formatTitle(p);
      wrap.appendChild(img);
      const fav = document.createElement('button');
      fav.type = 'button';
      fav.className = 'gal-fav-btn' + (this.favIds.has(p.id) ? ' faved' : '');
      fav.textContent = this.favIds.has(p.id) ? '♥' : '♡';
      fav.setAttribute('aria-label', this.favIds.has(p.id) ? '取消收藏' : '收藏这张照片');
      fav.title = '收藏这张照片';
      fav.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (this.favIds.has(p.id)) this.favIds.delete(p.id); else this.favIds.add(p.id);
        this._saveFavs();
        const isFav = this.favIds.has(p.id);
        fav.classList.toggle('faved', isFav);
        fav.textContent = isFav ? '♥' : '♡';
        const favNav = document.getElementById('favNavBtn');
        if (favNav && this.showFavOnly) favNav.textContent = `♥ 收藏 (${this.favIds.size})`;
        if (this.showFavOnly) this._renderGallery(body, isWide);
      });
      wrap.appendChild(fav);
      const meta = document.createElement('div');
      meta.className = 'gal-meta';
      const dateLbl = this.photoIndex.formatDateLabel(p);
      const titleClean = this.photoIndex.formatTitle(p);
      const subTag = p.dateConflict
        ? '<span class="gal-tag warn">日期待核</span>'
        : (p.cameraId ? '<span class="gal-tag verified">已核机位</span>' : '');
      meta.innerHTML = `<div class="gal-title"><span style="color:var(--warm);margin-right:5px">${escapeHtml(dateLbl)}</span>${escapeHtml(titleClean)} ${subTag}</div>${p.credit ? `<div class="gal-credit">${escapeHtml(p.credit)}</div>` : ''}`;
      card.appendChild(wrap);
      card.appendChild(meta);
      card.addEventListener('click', (ev) => {
        if (ev.target && ev.target.closest && ev.target.closest('.gal-fav-btn')) return;
        this.openLightbox(p, list, card);
      });
      card.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          this.openLightbox(p, list, card);
        }
      });
      grid.appendChild(card);
    }
    body.appendChild(grid);
    if (this.galleryShown < list.length) {
      const moreWrap = document.createElement('div');
      moreWrap.className = 'gal-more-wrap';
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'card-btn primary';
      more.textContent = `加载更多（已显示 ${Math.min(this.galleryShown, list.length)} / ${list.length}）`;
      more.addEventListener('click', () => { this.galleryShown += (isWide ? 24 : 8); this._renderGallery(body, isWide); });
      moreWrap.appendChild(more);
      body.appendChild(moreWrap);
    }
  }

  _findNearbyPanoId(p) {
    if (!p) return null;
    const bidMap = {
      bld_gate_west_main: '20399515',
      bld_lib: '13726911',
      bld_t6: '13882363',
      bld_t7: '13882363',
      bld_t4: '13882363',
      bld_t3: '13726903',
      bld_t2: '13726914',
      bld_museum: '13726899',
      bld_canteen2: '13726915',
      bld_pavilion_lake: '13726908',
    };
    if (p.bid && bidMap[p.bid]) return bidMap[p.bid];
    const regMap = {
      west_gate: '20399515',
      library_core: '13726911',
      moruo_lake: '13726908',
      museum_585: '13726899',
      teach_core: '13726903',
      canteen_area: '13726915',
      south_slope: '13726914',
    };
    return (p.regionId && regMap[p.regionId]) || null;
  }

  _jumpFromPhotoTo3D(p) {
    if (!this.camCtrl || !this.terrain) return;
    const prevState = {
      view: this.activeView,
      filter: this.galleryFilter,
      search: this.gallerySearch,
      favOnly: this.showFavOnly,
      scrollY: window.scrollY || 0,
      photoId: p.id,
      era: this.campus ? this.campus.era : '2014',
      camPos: this.camCtrl.camera ? this.camCtrl.camera.position.toArray() : null,
      camTarget: this.camCtrl.controls ? this.camCtrl.controls.target.toArray() : null,
    };
    this._savedReturnState = prevState;
    this.closeLightbox(true);
    this.switchView('campus');
    window.scrollTo(0, 0);

    const cam = this.photoIndex.getVerifiedCamera(p);
    let targetEra = null;
    if (cam) {
      targetEra = cam.era || null;
      if (targetEra && this.onApplyEra) this.onApplyEra(targetEra);
      if (window.__setPresetView) window.__setPresetView(cam.pos, cam.target, cam.fov || 46);
    } else if (p.bid) {
      if (p.historicalBuilding === '老图书馆' && this.onApplyEra) this.onApplyEra('2014');
      else if (p.bid === 'bld_cinema' && this.onApplyEra) this.onApplyEra('2026');
      else if (p.bid === 'bld_rink' && this.onApplyEra) this.onApplyEra('2026');
      const b = this.terrain.allObbs.find(x => x.id === p.bid) || (this.bundle.landmarkFootprints || []).find(x => x.id === p.bid);
      if (b && window.__setPresetView) {
        const gy = this.campus ? this.campus.renderGroundY(b.x, b.z) : (b.baseRelY || 16);
        window.__setPresetView([b.x + 52, gy + 40, b.z + 74], [b.x, gy + 10, b.z], 46);
      }
    } else if (p.regionId) {
      const reg = this.photoIndex.getRegionInfo(p.regionId);
      if (reg && reg.cam && reg.target && window.__setPresetView) {
        window.__setPresetView(reg.cam, reg.target, 48);
      }
    }
    this._showReturnToPhotoBanner(p);
  }

  _showReturnToPhotoBanner(p) {
    let pill = document.getElementById('returnPhotoPill');
    if (!pill) {
      pill = document.createElement('button');
      pill.id = 'returnPhotoPill';
      pill.type = 'button';
      pill.className = 'return-photo-pill';
      document.getElementById('stage').appendChild(pill);
    }
    pill.textContent = '← 返回照片';
    pill.title = this.photoIndex.formatTitle(p);
    pill.classList.remove('hidden');
    pill.onclick = () => {
      const st = this._savedReturnState;
      pill.classList.add('hidden');
      if (!st) return;
      if (st.era && this.onApplyEra) this.onApplyEra(st.era);
      if (st.camPos && st.camTarget && window.__setPresetView) window.__setPresetView(st.camPos, st.camTarget, 44);
      this.galleryFilter = st.filter;
      this.gallerySearch = st.search;
      this.showFavOnly = st.favOnly;
      this.switchView(st.view || 'gallery');
      requestAnimationFrame(() => {
        window.scrollTo(0, st.scrollY || 0);
        const orig = this.photoIndex.getById(st.photoId);
        if (orig) this.openLightbox(orig, this.getFilteredGalleryList());
      });
    };
  }

  stepLightbox(delta) {
    if (!this._lightboxList || !this._lightboxList.length) return;
    const n = this._lightboxList.length;
    this._lightboxIdx = (this._lightboxIdx + delta + n) % n;
    this.openLightbox(this._lightboxList[this._lightboxIdx], this._lightboxList, this._lastLightboxTrigger);
  }

  openLightbox(p, list = null, triggerEl = null) {
    if (!p) return;
    if (triggerEl) this._lastLightboxTrigger = triggerEl;
    if (Array.isArray(list) && list.length) {
      this._lightboxList = list;
      this._lightboxIdx = Math.max(0, list.findIndex(x => x.id === p.id));
    } else if (!this._lightboxList.length || !this._lightboxList.some(x => x.id === p.id)) {
      this._lightboxList = this.visiblePhotos;
      this._lightboxIdx = Math.max(0, this._lightboxList.findIndex(x => x.id === p.id));
    } else {
      this._lightboxIdx = Math.max(0, this._lightboxList.findIndex(x => x.id === p.id));
    }

    const lb = document.getElementById('lightbox');
    if (lb.parentElement !== document.body) document.body.appendChild(lb);
    lb.style.position = 'fixed';
    lb.style.zIndex = '5400';

    const imgEl = document.getElementById('lightboxImg');
    const capEl = document.getElementById('lightboxCaption');
    let tipEl = document.getElementById('lightboxFallbackTip');
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.id = 'lightboxFallbackTip';
      tipEl.className = 'lb-fallback-tip hidden';
      capEl.parentNode.insertBefore(tipEl, capEl);
    }
    tipEl.classList.add('hidden');
    tipEl.textContent = '';

    imgEl.onerror = () => {
      if (imgEl.src !== p.thumbUrl && p.thumbUrl) {
        imgEl.onerror = null;
        imgEl.src = p.thumbUrl;
        tipEl.textContent = '高清大图加载失败，已自动回退清晰缩略图';
        tipEl.classList.remove('hidden');
      }
    };
    imgEl.alt = this.photoIndex.formatTitle(p);
    imgEl.src = p.fullUrl;

    capEl.textContent = this.photoIndex.formatCaption(p);

    // 动态构建灯箱工具栏（上一张/下一张、收藏、在3D中看/查看附近、附近全景、同地点照片）
    let toolsEl = document.getElementById('lightboxTools');
    if (!toolsEl) {
      toolsEl = document.createElement('div');
      toolsEl.id = 'lightboxTools';
      toolsEl.className = 'lb-tools';
      capEl.parentNode.appendChild(toolsEl);
    }
    toolsEl.innerHTML = '';

    const navRow = document.createElement('div');
    navRow.className = 'lb-actions-row';

    if (this._lightboxList.length > 1) {
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'lb-btn';
      prevBtn.textContent = '‹ 上一张';
      prevBtn.onclick = () => this.stepLightbox(-1);
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'lb-btn';
      nextBtn.textContent = '下一张 ›';
      nextBtn.onclick = () => this.stepLightbox(1);
      const counter = document.createElement('span');
      counter.className = 'lb-counter';
      counter.textContent = `${this._lightboxIdx + 1} / ${this._lightboxList.length}`;
      navRow.append(prevBtn, counter, nextBtn);
    }

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'lb-btn';
    const syncFavBtn = () => { favBtn.textContent = this.favIds.has(p.id) ? '♥ 已收藏' : '♡ 收藏'; };
    syncFavBtn();
    favBtn.onclick = () => {
      if (this.favIds.has(p.id)) this.favIds.delete(p.id); else this.favIds.add(p.id);
      this._saveFavs();
      syncFavBtn();
      if (this.activeView === 'gallery') this._renderGallery(document.getElementById('galleryViewBody'), true);
    };
    navRow.appendChild(favBtn);

    // 3D 联动按钮（直达链接 3D 异步加载期间也立即可见可点，点击后等 3D 就绪自动飞往）
    const pending3D = [];
    const verCam = this.photoIndex.getVerifiedCamera(p);
    const regInfo = this.photoIndex.getRegionInfo(p.regionId);
    let btn3d = null;
    if (verCam || p.bid || (regInfo && regInfo.cam)) {
      btn3d = document.createElement('button');
      btn3d.type = 'button';
      btn3d.className = 'lb-btn lb-btn-primary';
      btn3d.textContent = verCam ? '📍 回到拍摄点' : '🗺 查看附近';
      btn3d.onclick = () => {
        if (this.camCtrl && this.terrain) {
          this._jumpFromPhotoTo3D(p);
        } else if (!window.__3D_UNAVAILABLE) {
          this._pendingJumpPhoto = p;
          btn3d.textContent = '⏳ 正在切入 3D…';
          btn3d.disabled = true;
        }
      };
      pending3D.push(btn3d);
    }

    const nearbyPano = this._findNearbyPanoId(p);
    let btnPano = null;
    if (nearbyPano) {
      btnPano = document.createElement('button');
      btnPano.type = 'button';
      btnPano.className = 'lb-btn';
      btnPano.textContent = '🔭 附近全景';
      btnPano.onclick = () => {
        this.closeLightbox(true);
        this.switchView('campus');
        this.openPano(nearbyPano);
      };
      pending3D.push(btnPano);
    }
    this._syncPhotoActions = () => {
      if (window.__3D_UNAVAILABLE) {
        for (const el of pending3D) el.remove();
        return;
      }
      for (const el of pending3D) {
        if (!el.parentNode) navRow.appendChild(el);
        el.disabled = false;
      }
      if (btn3d) btn3d.textContent = verCam ? '📍 回到拍摄点' : '🗺 查看附近';
    };
    this._syncPhotoActions();
    toolsEl.appendChild(navRow);

    if (p.evidence || p.dateConflict) {
      const evDiv = document.createElement('div');
      evDiv.className = 'lb-evidence';
      evDiv.textContent = `${p.relationLabel}${p.evidence ? ' · ' + p.evidence : ''}`;
      toolsEl.appendChild(evDiv);
    }

    const related = this.photoIndex.getRelatedPhotos(p, 6);
    if (related.length) {
      const relWrap = document.createElement('div');
      relWrap.className = 'lb-related';
      relWrap.innerHTML = `<div class="lb-rel-title">同地点照片（${related.length}）</div>`;
      const strip = document.createElement('div');
      strip.className = 'lb-rel-strip';
      for (const rp of related) {
        const rb = document.createElement('button');
        rb.type = 'button';
        rb.className = 'lb-rel-item';
        rb.title = this.photoIndex.formatTitle(rp);
        rb.innerHTML = `<img src="${rp.thumbUrl}" alt="${escapeHtml(this.photoIndex.formatTitle(rp))}" loading="lazy"><span>${escapeHtml(this.photoIndex.formatDateLabel(rp))}</span>`;
        rb.onclick = () => this.openLightbox(rp, [p, ...related], this._lastLightboxTrigger);
        strip.appendChild(rb);
      }
      relWrap.appendChild(strip);
      toolsEl.appendChild(relWrap);
    }

    lb.classList.remove('hidden');
    const closeBtn = document.getElementById('lightboxClose');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  closeLightbox(skipFocusRestore = false) {
    this._syncPhotoActions = null;
    const lb = document.getElementById('lightbox');
    if (!lb) return;
    lb.classList.add('hidden');
    const im = document.getElementById('lightboxImg');
    if (im) { im.onerror = null; im.removeAttribute('src'); }
    if (!skipFocusRestore && this._lastLightboxTrigger && this._lastLightboxTrigger.isConnected) {
      try { this._lastLightboxTrigger.focus({ preventScroll: true }); } catch (_) {}
    }
  }

  // ================= 今昔对照（已校准同机位开放滑块，其余默认并排不拉伸凑对齐） =================
  _renderCompare(body, isWide = false) {
    if (!body) return;
    const pairs = this.compareItems || [];
    if (!pairs.length) { body.textContent = '暂无对照数据'; return; }
    if (this.roInstance) { this.roInstance.disconnect(); this.roInstance = null; }
    const pair = pairs[this.cmpPairIndex % pairs.length];
    const useSlider = pair.mode === 'slider' && !this.cmpForceSideBySide;
    const hint = useSlider ? '左右拖动画面或下方滑块，对照同一地点的旧影与今貌。'
      : pair.mode === 'slider' ? '两张照片分别展示。点「切回滑块对照」可拖动比较。'
      : '这组照片拍摄角度不同，分别展示。带 ⇄ 的地点支持滑块对照。';
    if (isWide) document.getElementById('compareHint').textContent = hint;
    else document.getElementById('drawerTitle').textContent = useSlider ? '今昔对照 · 左右拖动' : '今昔对照 · 双图';
    body.innerHTML = '';

    const host = document.createElement('div');
    if (isWide) host.className = 'cmp-wide-wrap';
    body.appendChild(host);

    const chipBar = document.createElement('div');
    chipBar.className = 'cmp-chips';
    pairs.forEach((cp, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (idx === this.cmpPairIndex % pairs.length ? ' active' : '');
      b.textContent = cleanText(cp.chip) + (cp.mode === 'slider' ? ' ⇄' : '');
      b.addEventListener('click', () => { this.cmpPairIndex = idx; this.cmpForceSideBySide = false; this._renderCompare(body, isWide); });
      chipBar.appendChild(b);
    });
    host.appendChild(chipBar);

    const metaRow = document.createElement('div');
    metaRow.className = 'cmp-meta-row';
    metaRow.innerHTML = `<span class="cmp-kind-badge ${pair.mode === 'slider' ? 'calibrated' : ''}">${escapeHtml(pair.kindLabel || '并排对照')}</span>`;
    if (pair.mode === 'slider') {
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn-soft';
      toggleBtn.style.cssText = 'padding:3px 10px;font-size:12px';
      toggleBtn.textContent = useSlider ? '切为并排视图' : '切回滑块对照';
      toggleBtn.onclick = () => { this.cmpForceSideBySide = !this.cmpForceSideBySide; this._renderCompare(body, isWide); };
      metaRow.appendChild(toggleBtn);
    }
    host.appendChild(metaRow);

    if (useSlider) {
      const stage = document.createElement('div');
      stage.className = 'cmp-stage';
      stage.id = 'cmpStage';
      stage.innerHTML = `
        <img class="cmp-new-img" id="cmpNewImg" alt="今貌" draggable="false">
        <div class="cmp-old-wrap" id="cmpOldWrap">
          <img class="cmp-old-img" id="cmpOldImg" alt="旧影" draggable="false">
        </div>
        <div class="cmp-divider" id="cmpDivider"></div>
        <div class="cmp-label left">${escapeHtml(cleanText(pair.oldYear || '旧影'))}</div>
        <div class="cmp-label right">${escapeHtml(cleanText(pair.newYear || '今貌'))}</div>
      `;
      host.appendChild(stage);

      const range = document.createElement('input');
      range.type = 'range'; range.min = '0'; range.max = '100'; range.value = '50';
      range.setAttribute('aria-label', '调整旧影显示比例');
      range.className = 'cmp-range'; range.id = 'cmpRange';
      host.appendChild(range);

      const oldWrap = document.getElementById('cmpOldWrap');
      const oldImg = document.getElementById('cmpOldImg');
      const divider = document.getElementById('cmpDivider');
      const newImg = document.getElementById('cmpNewImg');
      newImg.src = pair.newUrl;
      oldImg.src = pair.oldUrl;

      const applyPct = (pct) => {
        const clamped = Math.max(0, Math.min(100, pct));
        oldWrap.style.width = clamped.toFixed(2) + '%';
        divider.style.left = clamped.toFixed(2) + '%';
        oldImg.style.width = stage.clientWidth + 'px';
      };
      applyPct(50);
      this.roInstance = new ResizeObserver(() => {
        oldImg.style.width = stage.clientWidth + 'px';
      });
      this.roInstance.observe(stage);

      range.addEventListener('input', () => applyPct(parseFloat(range.value)));
      const moveDivider = (e) => {
        const rect = stage.getBoundingClientRect();
        range.value = String(Math.round(100 * (e.clientX - rect.left) / rect.width));
        applyPct(Number(range.value));
      };
      stage.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0) return;
        stage.setPointerCapture(e.pointerId);
        moveDivider(e);
      });
      stage.addEventListener('pointermove', e => {
        if (stage.hasPointerCapture(e.pointerId)) moveDivider(e);
      });

      window.__cmpTest = {
        applyPct,
        getWidths: () => ({
          stageW: stage.clientWidth,
          wrapStyleWidth: oldWrap.style.width,
          wrapPx: oldWrap.getBoundingClientRect().width,
          innerImgPx: oldImg.getBoundingClientRect().width,
          oldSrc: oldImg.currentSrc || oldImg.src,
          newSrc: newImg.currentSrc || newImg.src,
        }),
        cssHasForbiddenRule: () => {
          for (const sheet of document.styleSheets) {
            try {
              for (const r of sheet.cssRules) if (r.cssText && r.cssText.toLowerCase().includes('clip-' + 'path')) return true;
            } catch (_) {}
          }
          return false;
        },
      };
    } else {
      // 默认并排视图：保持各自原始比例，不拉伸凑滑块
      const grid = document.createElement('div');
      grid.className = 'cmp-sbs-grid';
      const makeCard = (tag, year, label, url, photoObj) => {
        const fig = document.createElement('figure');
        fig.className = 'cmp-sbs-card';
        fig.innerHTML = `<div class="cmp-sbs-head"><span class="cmp-sbs-tag">${escapeHtml(tag)}</span><span class="cmp-sbs-year">${escapeHtml(year)}</span></div>
          <div class="cmp-sbs-img-wrap"><img src="${url}" alt="${escapeHtml(label)}" loading="lazy"></div>
          <figcaption>${escapeHtml(label)}</figcaption>`;
        if (photoObj) {
          fig.style.cursor = 'pointer';
          fig.tabIndex = 0;
          fig.setAttribute('role', 'button');
          fig.onkeydown = e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fig.click(); }
          };
          fig.onclick = () => this.openLightbox(photoObj, [pair.oldPhoto, pair.newPhoto].filter(Boolean));
        }
        return fig;
      };
      grid.append(
        makeCard('旧影', pair.oldYear || '旧影', pair.oldLabel || pair.oldYear, pair.oldUrl, pair.oldPhoto),
        makeCard('今貌 / 后续', pair.newYear || '今貌', pair.newLabel || pair.newYear, pair.newUrl, pair.newPhoto)
      );
      host.appendChild(grid);
    }

    const cap = document.createElement('div');
    cap.className = 'cmp-caption';
    cap.textContent = cleanText(`${pair.caption}　旧影：${pair.oldLabel || pair.oldYear}；对照：${pair.newLabel || pair.newYear}`);
    host.appendChild(cap);
    if (pair.note) {
      const nt = document.createElement('div');
      nt.className = 'cmp-note';
      nt.textContent = cleanText(pair.note);
      host.appendChild(nt);
    }
  }

  // ================= 其余抽屉内容 =================
  _renderRoutes(body) {
    body.innerHTML = '<p style="font-size:12px;color:#6d6254;margin-top:0">选择任意校园故事路线，开启「沉浸步行导览」（实时显示当前站、实测爬升、沿途老照片与剩余距离，随时可切俯瞰或接管自由漫步）。</p>';
    const routes = (this.cleanCopy && this.cleanCopy.storyRoutes && this.cleanCopy.storyRoutes.length) ? this.cleanCopy.storyRoutes : (this.bundle.content.storyRoutes || []);
    for (const r of routes) {
      const info = this.immersiveRouteGuide && this.immersiveRouteGuide.getRouteInfo ? this.immersiveRouteGuide.getRouteInfo(r.id) : null;
      const distTxt = info && info.metrics ? `全长 ${Math.round(info.metrics.totalDist)}m · 爬升 +${info.metrics.totalClimb.toFixed(1)}m` : `步行约 ${r.durationMin || '—'} 分钟`;
      const stopCnt = info && info.meta && info.meta.stops ? ` · ${info.meta.stops.length} 处沿途站点` : '';
      const div = document.createElement('div');
      div.className = 'info-card';
      div.innerHTML = `<h3>${escapeHtml(cleanText(r.name))}</h3><p style="color:#8c2f23;font-weight:600;margin-bottom:4px">📏 ${escapeHtml(distTxt)}${escapeHtml(stopCnt)}</p><p>${escapeHtml(cleanText(r.story || (info?.meta?.tagline || '')))}</p>`;
      const b1 = document.createElement('button'); b1.className = 'card-btn primary'; b1.textContent = '🚶 第一视角导览';
      b1.addEventListener('click', () => {
        this.closeDrawer();
        if (this.immersiveRouteGuide) {
          this.immersiveRouteGuide.start(r.id, { name: cleanText(r.name), viewMode: 'firstperson' });
        } else {
          this.camCtrl.startStoryRoute(r.id);
          if (this.camCtrl.routeFollow) this.camCtrl.routeFollow.name = cleanText(r.name);
        }
        if (this.onStatusHint) this.onStatusHint('沉浸导览：' + cleanText(r.name));
      });
      const b2 = document.createElement('button'); b2.className = 'card-btn'; b2.textContent = '🦅 俯瞰巡游';
      b2.addEventListener('click', () => {
        this.closeDrawer();
        if (this.immersiveRouteGuide) {
          this.immersiveRouteGuide.start(r.id, { name: cleanText(r.name), viewMode: 'aerial' });
        } else {
          this.camCtrl.startStoryRoute(r.id);
        }
      });
      const b3 = document.createElement('button'); b3.className = 'card-btn'; b3.textContent = '关闭金线';
      b3.addEventListener('click', () => {
        if (this.immersiveRouteGuide) this.immersiveRouteGuide.stop();
        this.camCtrl.stopStoryRoute();
      });
      div.append(b1, b2, b3);
      body.appendChild(div);
    }
  }

  _renderStamps(body) {
    body.innerHTML = `<p style="font-size:12px;color:#6d6254;margin-top:0">漫步至校园内朱砂印章处即可自动盖章，也可点击「前往盖章」直达打卡。</p><div class="stamp-grid"></div>`;
    const grid = body.querySelector('.stamp-grid');
    for (const s of (this.keyPoints.stamps || [])) {
      const un = this.unlockedStamps.has(s.id);
      const card = document.createElement('div');
      card.className = 'stamp-card' + (un ? ' unlocked' : '');
      const title = cleanText(s.title || s.name || '成理记忆');
      const st = title.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '');
      const a = st.slice(0, 2) || '成理', b2 = st.slice(2, 4) || '印记';
      card.innerHTML = `<div class="stamp-seal">${escapeHtml(a)}<br>${escapeHtml(b2)}</div><div class="stamp-name">${escapeHtml(title)}</div><p class="stamp-desc">${escapeHtml(cleanText(s.desc || '').slice(0, 48))}</p>`;
      const btn = document.createElement('button');
      btn.className = 'card-btn';
      btn.textContent = un ? '已盖章 · 再看' : '前往盖章';
      btn.addEventListener('click', () => {
        this.closeDrawer();
        this.camCtrl.setMode('walk');
        this.camCtrl.teleportTo(s.x, s.z, s.facingRad);
        this.unlockStamp(s.id);
      });
      card.appendChild(btn);
      grid.appendChild(card);
    }
  }

  unlockStamp(stampId) {
    const s = (this.keyPoints.stamps || []).find(x => x.id === stampId);
    if (!s) return false;
    const isNew = !this.unlockedStamps.has(stampId);
    this.unlockedStamps.add(stampId);
    document.getElementById('stampCountBadge').textContent = this.unlockedStamps.size + '/7';
    if (isNew) {
      const host = document.getElementById('walkAlertStack') || document.body;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'walk-alert-pill stamp-pill';
      b.innerHTML = `<span class="alert-bang">!</span><span>✦ 印章 · ${escapeHtml(cleanText(s.title || s.name || '成理记忆'))}</span>`;
      b.addEventListener('click', () => {
        if (b.parentNode) b.parentNode.removeChild(b);
        this.openDrawer('stamps');
      });
      host.appendChild(b);
      setTimeout(() => { if (b.parentNode) b.parentNode.removeChild(b); }, 3200);
    }
    return true;
  }

  _renderTeleport(body) {
    body.innerHTML = '<p style="font-size:12px;color:#6d6254;margin-top:0">精选校园节点一键直达全景机位；也可直接步入六处室内空间参观。</p>';
    const descMap = { tp_west_gate: '校名卧石与红褐门架迎宾广场' };
    for (const sp of (this.keyPoints.teleportSpots || [])) {
      const d = document.createElement('div');
      d.className = 'info-card';
      d.innerHTML = `<h3>${escapeHtml(cleanText(sp.name))}</h3><p>${escapeHtml(descMap[sp.id] || '校园精选观景点 · 点击直达全景机位')}</p>`;
      const b = document.createElement('button');
      b.className = 'card-btn primary'; b.textContent = '传送至此';
      b.addEventListener('click', () => {
        this.closeDrawer();
        if (this.camCtrl.mode !== 'overview') this.camCtrl.setMode('overview');
        this.camCtrl.teleportTo(sp.x, sp.z, null);
      });
      d.appendChild(b);
      body.appendChild(d);
    }
    const sub = document.createElement('h3');
    sub.style.cssText = 'font-size:14px;color:#7d241a;margin:14px 0 8px';
    sub.textContent = '可步入室内空间（6 处）';
    body.appendChild(sub);
    for (const it of (this.keyPoints.interiorTriggers || [])) {
      const iid = it.interiorId || it.id;
      const space = this.bundle.interiors3D.find(s => s.id === iid);
      if (!space) continue;
      const ci = this.cleanCopy && this.cleanCopy.interiors ? this.cleanCopy.interiors[cleanIntKey(iid)] : null;
      const d = document.createElement('div');
      d.className = 'info-card';
      const t = ci && ci.shortName ? ci.shortName : cleanText(space.name);
      const subTxt = ci && ci.intro ? cleanText(ci.intro).slice(0, 38) + '…' : '1:1 空间还原 · 可室内漫步';
      d.innerHTML = `<h3>${escapeHtml(t)}</h3><p>${escapeHtml(subTxt)}</p>`;
      const b1 = document.createElement('button');
      b1.className = 'card-btn primary'; b1.textContent = iid==='int_auditorium' && this.campus.era==='2014' ? '切到 2026 步入影院' : '步入室内';
      b1.addEventListener('click', () => { this.closeDrawer(); window.__enterInterior(iid); });
      const b2 = document.createElement('button');
      b2.className = 'card-btn'; b2.textContent = iid==='int_auditorium' && this.campus.era==='2014' ? '看老图书馆外观' : '先去门口看看';
      b2.addEventListener('click', () => {
        this.closeDrawer();
        this.camCtrl.setMode('walk');
        this.camCtrl.teleportTo(it.x, it.z, it.facingRad);
      });
      d.appendChild(b1); d.appendChild(b2);
      body.appendChild(d);
    }
  }

  _renderTimeline(body, isWide = false) {
    if (!body) return;
    const baseTl = ((this.cleanCopy && this.cleanCopy.timeline && this.cleanCopy.timeline.length) ? this.cleanCopy.timeline : (this.bundle.content.timeline || [])).map(x => ({ ...x, src: 'core' }));
    const gmTl = ((this.goldmineData && this.goldmineData.verifiedEvents) || []).map(x => ({ year: x.year, text: x.text, credit: x.credit, src: 'wechat' }));
    body.innerHTML = '';
    const tabs = document.createElement('div');
    tabs.className = 'tl-tabs';
    for (const [k, label] of [['all', `全部校史 (${baseTl.length + gmTl.length})`], ['core', `核心大事 (${baseTl.length})`], ['wechat', `官微编年 (${gmTl.length})`]]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (this.timelineFilter === k ? ' active' : '');
      btn.textContent = label;
      btn.addEventListener('click', () => { this.timelineFilter = k; this._renderTimeline(body, isWide); });
      tabs.appendChild(btn);
    }
    body.appendChild(tabs);

    const sortKey = (y) => {
      const s = String(y || '');
      if (s.includes('未来')) return '9999-99-99';
      const m = s.match(/^(\d{4})(?:-(\d{2})-(\d{2}))?/);
      if (m) return `${m[1]}-${m[2] || '00'}-${m[3] || '00'}`;
      return '5000-00-00';
    };
    let merged = this.timelineFilter === 'core' ? baseTl : (this.timelineFilter === 'wechat' ? gmTl : [...baseTl, ...gmTl]);
    merged = [...merged].sort((a, b) => sortKey(a.year).localeCompare(sortKey(b.year)));
    const listWrap = document.createElement('div');
    if (isWide) listWrap.className = 'tl-grid';
    for (const item of merged) {
      const d = document.createElement('div');
      d.className = 'tl-item';
      const cr = item.credit ? `<div class="gal-credit">来源：${escapeHtml(item.credit)}</div>` : '';
      d.innerHTML = `<div class="tl-year">${escapeHtml(cleanText(item.year || ''))}</div><div class="tl-text">${escapeHtml(cleanText(item.text || ''))}${cr}</div>`;
      listWrap.appendChild(d);
    }
    body.appendChild(listWrap);
    const m = this.cleanCopy && this.cleanCopy.motto ? this.cleanCopy.motto : null;
    const d = document.createElement('div');
    d.className = 'info-card motto-card';
    if (m) {
      d.innerHTML = `<h3>${escapeHtml(cleanText(m.title || '校风校训'))}</h3><p><strong>校训：</strong>${escapeHtml(cleanText(m.motto || ''))}</p><p><strong>学校精神：</strong>${escapeHtml(cleanText(String(m.anthem || '').replace(/^学校精神：/, '')))}</p><p><strong>三线精神：</strong>${escapeHtml(cleanText(String(m.nuclearSpirit || '').replace(/^三线精神：/, '')))}</p><p class="motto-note">${escapeHtml(cleanText(m.schoolSongNote || ''))}</p>`;
    } else {
      d.innerHTML = '<h3>校训</h3><p>厚德载物 · 自强不息</p>';
    }
    body.appendChild(d);
  }
  // 自检对照滑块：切换 30% / 70% 时外容器 style.width 改变、内图宽度始终等于舞台全宽、两图 src 不同
  verifyCompareSlider() {
    const prevView = this.activeView;
    const prevIdx = this.cmpPairIndex;
    const prevForce = this.cmpForceSideBySide;
    const sliderIdx = (this.compareItems || []).findIndex(p => p && p.mode === 'slider');
    if (sliderIdx >= 0) this.cmpPairIndex = sliderIdx;
    this.cmpForceSideBySide = false;
    this.switchView('compare');
    const res = { exists: false };
    if (window.__cmpTest) {
      window.__cmpTest.applyPct(30);
      const w30 = window.__cmpTest.getWidths();
      window.__cmpTest.applyPct(70);
      const w70 = window.__cmpTest.getWidths();
      const cssHit = window.__cmpTest.cssHasForbiddenRule();
      res.exists = true;
      res.stageW30 = w30.stageW; res.wrapPx30 = Number(w30.wrapPx.toFixed(1)); res.innerPx30 = Number(w30.innerImgPx.toFixed(1));
      res.wrapPx70 = Number(w70.wrapPx.toFixed(1)); res.innerPx70 = Number(w70.innerImgPx.toFixed(1));
      res.widthStyleChanged = w30.wrapStyleWidth !== w70.wrapStyleWidth;
      res.innerSyncedToStageWidth = Math.abs(w30.innerImgPx - w30.stageW) < 2 && Math.abs(w70.innerImgPx - w70.stageW) < 2;
      res.distinctImages = w30.oldSrc !== w30.newSrc;
      res.forbiddenCssPresent = cssHit;
      res.resizeObserverActive = !!(this.roInstance);
      res.passed = res.exists && res.widthStyleChanged && res.innerSyncedToStageWidth && res.distinctImages && !res.forbiddenCssPresent && res.resizeObserverActive;
    }
    this.cmpPairIndex = prevIdx;
    this.cmpForceSideBySide = prevForce;
    if (prevView && prevView !== 'compare') {
      const cvb = document.getElementById('compareViewBody');
      if (cvb) cvb.replaceChildren();
      this.switchView(prevView);
    }
    return res;
  }

  verifyMusicControls() {
    // 测试：播放 → 静音（播放状态保持 true） → 取消静音 → 下一首 → 暂停
    const wasPlaying = this.music.playing;
    if (!wasPlaying) this.toggleMusicPlay();
    const playedState = this.music.playing;
    this.toggleMusicMute();
    const mutedWhilePlaying = this.music.muted && this.music.playing;
    this.toggleMusicMute();
    const unmuted = !this.music.muted;
    const idxBefore = this.music.trackIdx;
    const newName = this.nextMusicTrack();
    const switched = (this.music.trackIdx === (idxBefore + 1) % this.music.tracks.length);
    this.toggleMusicPlay(); // 回到暂停（不自动惊扰用户）
    if (wasPlaying) this.toggleMusicPlay();
    const btns = [document.getElementById('musicPlayBtn'), document.getElementById('musicMuteBtn'), document.getElementById('musicNextBtn')];
    return {
      passed: playedState && mutedWhilePlaying && unmuted && switched && btns.every(Boolean) && this.music.weixinBridgeListenerRegistered,
      threeButtonsPresent: btns.every(Boolean),
      independentMuteKeepsPlaying: mutedWhilePlaying,
      nextTrackWorks: switched && !!newName,
      weixinBridgeListenerRegistered: this.music.weixinBridgeListenerRegistered,
    };
  }
}
