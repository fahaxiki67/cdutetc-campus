// 成理工程 · 3D 校园位置渐变空间声景引擎（v49）
// 纯 Web Audio API 程序化实时合成：0 音频下载、0 新增纹理、严格响应一键静音总控与浏览器首触规范。
// 随角色/相机 3D 坐标、昼夜时段（time-cycle）、四季天气与室内外状态自动平滑混音。

const SOUND_ZONES = [
  {
    id: 'lake',
    name: '沫若湖跌水与芦苇风',
    shortLabel: '沫若湖水声',
    icon: '💧',
    x: 245,
    z: -148,
    radius: 135,
  },
  {
    id: 'nanpo',
    name: '南坡夜市与好汉坡烟火',
    shortLabel: '南坡夜市烟火',
    icon: '🏮',
    x: 536,
    z: 215,
    radius: 125,
  },
  {
    id: 'east_alley',
    name: '东门巷商铺与学院街风声',
    shortLabel: '东门巷街声',
    icon: '🛍',
    x: 1010,
    z: 26,
    radius: 95,
  },
  {
    id: 'sports',
    name: '主运动场与露天球场拍球声',
    shortLabel: '运动场球声',
    icon: '🏀',
    x: 890,
    z: 86,
    radius: 115,
  },
  {
    id: 'south_courts',
    name: '南区露天球场活力声',
    shortLabel: '露天球场',
    icon: '🏀',
    x: 393,
    z: 77,
    radius: 78,
  },
  {
    id: 'academic',
    name: '教学区与图书馆林荫钟声',
    shortLabel: '教学区林荫',
    icon: '🔔',
    x: 640,
    z: -165,
    radius: 145,
  },
];

export function createCampusSoundscape(opts = {}) {
  const onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : () => {};

  let ctx = null;
  let noiseBuf = null;
  let masterGain = null;
  let windGain = null;
  let windFilter = null;
  let waterGain = null;
  let waterFilter = null;
  let sizzleGain = null;
  let sizzleFilter = null;
  let rainGain = null;
  let rainFilter = null;
  let pulseTimer = null;

  let enabled = false;
  let masterMuted = false;
  let initialized = false;

  const state = {
    enabled: false,
    muted: false,
    zoneId: 'campus',
    zoneName: '乐山山地校园林荫',
    shortLabel: '乐山山地微风',
    icon: '🌿',
    indoor: false,
    weather: 'summer',
    timeSlot: 'noon',
    weights: { wind: 0.4, water: 0, sizzle: 0, rain: 0, birds: 0.3, court: 0, bell: 0 },
  };

  function ensureGraph() {
    if (initialized && ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    // 3 秒粉红近似柔和底噪（复用给风、流水、雨声、烧烤滋滋声，极大降低 CPU 开销）
    const len = ctx.sampleRate * 3;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 0.72));
    }

    masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);

    const makeLoopLayer = (type, freq, q) => {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const flt = ctx.createBiquadFilter();
      flt.type = type;
      flt.frequency.value = freq;
      if (q != null) flt.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(flt).connect(g).connect(masterGain);
      src.start();
      return { src, flt, g };
    };

    const wind = makeLoopLayer('bandpass', 340, 0.9);
    windFilter = wind.flt;
    windGain = wind.g;

    const water = makeLoopLayer('bandpass', 920, 0.75);
    waterFilter = water.flt;
    waterGain = water.g;

    const sizzle = makeLoopLayer('highpass', 2400, 0.7);
    sizzleFilter = sizzle.flt;
    sizzleGain = sizzle.g;

    const rain = makeLoopLayer('lowpass', 3200, 0.5);
    rainFilter = rain.flt;
    rainGain = rain.g;

    initialized = true;
    return true;
  }

  function effectiveGain() {
    if (!enabled || masterMuted || document.hidden) return 0;
    return state.indoor ? 0.08 : 0.24;
  }

  function syncMaster() {
    if (!ctx || !masterGain) return;
    const t = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(t);
    masterGain.gain.setTargetAtTime(effectiveGain(), t, 0.18);
  }

  // 乐山清晨清脆双音婉转鸟鸣
  function playBirdChirp(strength) {
    if (!ctx || !masterGain || strength < 0.08) return;
    const t = ctx.currentTime + 0.02;
    const base = 2400 + Math.random() * 950;
    for (let k = 0; k < 2; k++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const ts = t + k * 0.13;
      osc.frequency.setValueAtTime(base, ts);
      osc.frequency.exponentialRampToValueAtTime(base * (k === 0 ? 1.32 : 0.86), ts + 0.085);
      g.gain.setValueAtTime(0.0001, ts);
      g.gain.linearRampToValueAtTime(0.11 * strength, ts + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ts + 0.10);
      osc.connect(g).connect(masterGain);
      osc.start(ts);
      osc.stop(ts + 0.12);
    }
  }

  // 球场篮球拍地弹跳声
  function playBallBounce(strength) {
    if (!ctx || !masterGain || strength < 0.1) return;
    const t = ctx.currentTime + 0.01;
    const bounces = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < bounces; i++) {
      const ts = t + i * (0.44 + Math.random() * 0.08);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(145, ts);
      osc.frequency.exponentialRampToValueAtTime(54, ts + 0.08);
      g.gain.setValueAtTime(0.0001, ts);
      g.gain.linearRampToValueAtTime(0.24 * strength, ts + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, ts + 0.15);
      osc.connect(g).connect(masterGain);
      osc.start(ts);
      osc.stop(ts + 0.17);
    }
  }

  // 沫若湖夜蛙或夏蝉轻微脉冲
  function playNatureAccent(kind, strength) {
    if (!ctx || !masterGain || strength < 0.1) return;
    const t = ctx.currentTime + 0.02;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    if (kind === 'frog') {
      osc.type = 'sawtooth';
      const flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = 460 + Math.random() * 120;
      flt.Q.value = 5;
      osc.frequency.setValueAtTime(195, t);
      osc.frequency.exponentialRampToValueAtTime(145, t + 0.14);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.09 * strength, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(flt).connect(g).connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.2);
    } else if (kind === 'bell') {
      // 柔和校园双音钟声点缀
      const freqs = [659.25, 523.25];
      freqs.forEach((f, idx) => {
        const o = ctx.createOscillator();
        const gg = ctx.createGain();
        const ts = t + idx * 0.42;
        o.type = 'sine';
        o.frequency.setValueAtTime(f, ts);
        gg.gain.setValueAtTime(0.0001, ts);
        gg.gain.linearRampToValueAtTime(0.08 * strength, ts + 0.015);
        gg.gain.exponentialRampToValueAtTime(0.0001, ts + 0.85);
        o.connect(gg).connect(masterGain);
        o.start(ts);
        o.stop(ts + 0.9);
      });
    } else if (kind === 'thunder') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(68, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.9);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16 * strength, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
      osc.connect(g).connect(masterGain);
      osc.start(t);
      osc.stop(t + 1.2);
    }
  }

  function schedulePulse() {
    clearTimeout(pulseTimer);
    if (!enabled) return;
    pulseTimer = setTimeout(() => {
      if (enabled && !masterMuted && !document.hidden && ctx && ctx.state === 'running' && !state.indoor) {
        const w = state.weights;
        const r = Math.random();
        if (w.rain > 0.35 && r < 0.28) {
          playNatureAccent('thunder', w.rain);
        } else if (w.court > 0.22 && r < 0.52) {
          playBallBounce(w.court);
        } else if (w.water > 0.3 && (state.timeSlot === 'night' || state.timeSlot === 'dusk') && r < 0.45) {
          playNatureAccent('frog', w.water);
        } else if (w.bell > 0.25 && r < 0.16 && state.timeSlot !== 'night') {
          playNatureAccent('bell', w.bell);
        } else if (w.birds > 0.15 && r < 0.65) {
          playBirdChirp(w.birds);
        }
      }
      schedulePulse();
    }, 1800 + Math.random() * 2400);
  }

  function setEnabled(on) {
    const next = !!on;
    if (next === enabled) return enabled;
    enabled = next;
    state.enabled = enabled;
    if (enabled) {
      if (ensureGraph() && ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      syncMaster();
      schedulePulse();
    } else {
      clearTimeout(pulseTimer);
      syncMaster();
    }
    onStateChange({ ...state });
    return enabled;
  }

  function toggle() {
    return setEnabled(!enabled);
  }

  function setMasterMuted(muted) {
    masterMuted = !!muted;
    state.muted = masterMuted;
    syncMaster();
    onStateChange({ ...state });
  }

  function update(x, z, env = {}) {
    const weather = env.weather || 'summer';
    const timeSlot = env.timeSlot || 'noon';
    const indoor = !!env.indoor;
    state.weather = weather;
    state.timeSlot = timeSlot;
    state.indoor = indoor;

    // 计算各声景分区空间衰减权重（0~1 平滑过渡）
    let bestZone = null;
    let bestWeight = 0;
    const zoneW = { lake: 0, nanpo: 0, east_alley: 0, sports: 0, south_courts: 0, academic: 0 };
    for (const zn of SOUND_ZONES) {
      const dist = Math.hypot(x - zn.x, z - zn.z);
      const w = Math.max(0, 1 - dist / zn.radius);
      const smoothW = w * w * (3 - 2 * w);
      zoneW[zn.id] = smoothW;
      if (smoothW > bestWeight) {
        bestWeight = smoothW;
        bestZone = zn;
      }
    }

    const isNightish = timeSlot === 'night' || timeSlot === 'dusk';
    const isDawn = timeSlot === 'dawn_mist' || timeSlot === 'morning_rush';
    const isStorm = weather === 'storm';

    const waterLevel = zoneW.lake * (weather === 'winter' ? 0.35 : 0.92);
    const marketW = Math.max(zoneW.nanpo, zoneW.east_alley * 0.72);
    const sizzleLevel = isStorm ? marketW * 0.14 : marketW * (isNightish ? 0.78 : 0.24);
    const rainLevel = isStorm ? 0.85 : 0;
    const windLevel = isStorm ? 0.65 : (weather === 'winter' ? 0.52 : 0.34);
    const birdLevel = isStorm || timeSlot === 'night' ? 0 : (isDawn ? 0.9 : 0.45) * (1 - marketW * 0.6);
    const courtLevel = isStorm || timeSlot === 'night' ? 0 : Math.max(zoneW.sports, zoneW.south_courts) * 0.9;
    const bellLevel = isStorm ? 0 : zoneW.academic * (timeSlot === 'morning_rush' || timeSlot === 'noon' ? 0.85 : 0.45);

    state.weights = {
      wind: +windLevel.toFixed(2),
      water: +waterLevel.toFixed(2),
      sizzle: +sizzleLevel.toFixed(2),
      rain: +rainLevel.toFixed(2),
      birds: +birdLevel.toFixed(2),
      court: +courtLevel.toFixed(2),
      bell: +bellLevel.toFixed(2),
    };

    let nextId = 'campus';
    let nextName = '乐山山地校园林荫';
    let nextShort = isStorm ? '校园雷雨声' : (isDawn ? '乐山晨鸟山风' : (isNightish ? '山城夜风' : '林荫山风'));
    let nextIcon = isStorm ? '⛈' : (isDawn ? '🐦' : (isNightish ? '🌙' : '🌿'));

    if (indoor) {
      nextId = 'indoor';
      nextName = '室内静谧空间';
      nextShort = '室内静谧';
      nextIcon = '🏫';
    } else if (isStorm) {
      nextId = 'storm';
      nextName = '乐山雷雨校园';
    } else if (bestZone && bestWeight > 0.16) {
      nextId = bestZone.id;
      nextName = bestZone.name;
      nextShort = (bestZone.id === 'nanpo' && !isNightish) ? '南坡上山街声' : bestZone.shortLabel;
      nextIcon = bestZone.icon;
    }

    const changed = nextId !== state.zoneId || nextShort !== state.shortLabel;
    state.zoneId = nextId;
    state.zoneName = nextName;
    state.shortLabel = nextShort;
    state.icon = nextIcon;

    if (initialized && ctx && enabled) {
      const t = ctx.currentTime;
      syncMaster();
      windGain.gain.setTargetAtTime(windLevel * 0.42, t, 0.35);
      windFilter.frequency.setTargetAtTime(isStorm ? 560 : 320, t, 0.4);
      waterGain.gain.setTargetAtTime(waterLevel * 0.56, t, 0.35);
      waterFilter.frequency.setTargetAtTime(860 + waterLevel * 280, t, 0.4);
      sizzleGain.gain.setTargetAtTime(sizzleLevel * 0.24, t, 0.35);
      sizzleFilter.frequency.setTargetAtTime(isNightish ? 2600 : 1850, t, 0.4);
      rainGain.gain.setTargetAtTime(rainLevel * 0.58, t, 0.35);
    }

    if (changed) onStateChange({ ...state });
  }

  document.addEventListener('visibilitychange', () => {
    syncMaster();
  });

  // 供其它模块（如小吃铺收银）复用的轻量交互提示音（严格遵循一键静音总控）
  function playChime(kind = 'buy') {
    if (masterMuted || document.hidden) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t = ctx.currentTime + 0.01;
    const notes = kind === 'voucher' ? [523.25, 659.25, 783.99] : [698.46, 880, 1046.5];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const ts = t + i * 0.075;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, ts);
      g.gain.setValueAtTime(0.0001, ts);
      g.gain.linearRampToValueAtTime(0.11, ts + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, ts + 0.16);
      osc.connect(g).connect(ctx.destination);
      osc.start(ts);
      osc.stop(ts + 0.18);
    });
  }

  return {
    toggle,
    setEnabled,
    setMasterMuted,
    update,
    playChime,
    getState: () => ({ ...state }),
    get enabled() { return enabled; },
    get muted() { return masterMuted; },
  };
}
