// 成理工程 · 完整昼夜循环与乐山天气光影控制器（v46）
// 支持 6 个校园典型时刻 + 自动昼夜流转 + 平日/周末切换；叠加四季天气不丢雨雪/樱花/秋叶，驱动全校窗灯、路灯、南坡夜市与乐山清晨低空薄雾。
import * as THREE from 'three';

export const TIME_SLOTS = [
  {
    id: 'dawn_mist',
    hour: 6.67,
    clock: '06:40',
    label: '清晨薄雾',
    icon: '🌫',
    desc: '乐山山地晨雾漫过沫若湖与南坡，早读的同学正走上山道',
    sky: { zenith: 0x5c7ea6, middle: 0xb7cfe0, shadow: 0x9aaec0, bright: 0xffe9cf, fog: '#d7e3ea', bg: '#8eb1ca', sun: '#ffd9a8' },
    sunPos: [560, 145, -240],
    sunI: 1.48,
    hemiI: 0.96,
    hemiSky: '#c8ddef',
    hemiGround: '#7a8a78',
    envI: 0.36,
    exp: 1.06,
    fogNear: 260,
    fogFar: 1380,
    nightFactor: 0.12,
    mistFactor: 1.0,
    warmLamp: 0.35,
  },
  {
    id: 'morning_rush',
    hour: 7.83,
    clock: '07:50',
    label: '早八上山',
    icon: '🌤',
    desc: '早八前十分钟，大批同学正从南坡和宿舍园沿着好汉坡奔向一教',
    sky: { zenith: 0x3b7ec7, middle: 0x8ccaf2, shadow: 0xb7cde0, bright: 0xfffdf6, fog: '#cde3f3', bg: '#62afe8', sun: '#fff1d2' },
    sunPos: [420, 320, -180],
    sunI: 2.38,
    hemiI: 1.06,
    hemiSky: '#cfe6ff',
    hemiGround: '#889578',
    envI: 0.48,
    exp: 1.12,
    fogNear: 880,
    fogFar: 2150,
    nightFactor: 0.0,
    mistFactor: 0.25,
    warmLamp: 0.0,
  },
  {
    id: 'noon',
    hour: 12.15,
    clock: '12:10',
    label: '正午食堂',
    icon: '☀',
    desc: '下课铃响，一食堂、二食堂、五食堂门口排起打饭长队',
    sky: { zenith: 0x3475c0, middle: 0x7fc4f0, shadow: 0xb8cde0, bright: 0xfffdfa, fog: '#c8e1f4', bg: '#57a8e6', sun: '#fff6e2' },
    sunPos: [-120, 560, 395],
    sunI: 2.58,
    hemiI: 1.08,
    hemiSky: '#d4e9ff',
    hemiGround: '#8b9779',
    envI: 0.52,
    exp: 1.13,
    fogNear: 1080,
    fogFar: 2290,
    nightFactor: 0.0,
    mistFactor: 0.0,
    warmLamp: 0.0,
  },
  {
    id: 'afternoon',
    hour: 16.5,
    clock: '16:30',
    label: '午后球场',
    icon: '🏀',
    desc: '斜阳拉长教学楼树影，篮球场与主运动场正是热闹时刻',
    sky: { zenith: 0x4575ae, middle: 0x99bee0, shadow: 0xb6a49d, bright: 0xffe4be, fog: '#e3d5c3', bg: '#6899c9', sun: '#ffd394' },
    sunPos: [-460, 290, 260],
    sunI: 2.68,
    hemiI: 0.98,
    hemiSky: '#f0e2ce',
    hemiGround: '#858d6f',
    envI: 0.48,
    exp: 1.10,
    fogNear: 960,
    fogFar: 2180,
    nightFactor: 0.05,
    mistFactor: 0.1,
    warmLamp: 0.08,
  },
  {
    id: 'dusk',
    hour: 18.75,
    clock: '18:45',
    label: '沫若黄昏',
    icon: '🌇',
    desc: '紫橙晚霞落进沫若湖，湖畔漫步与晚饭烟火气渐渐升起',
    sky: { zenith: 0x3b3f6e, middle: 0xe8926a, shadow: 0x6f556e, bright: 0xffc88c, fog: '#e6a88c', bg: '#6b5578', sun: '#ff9c5a' },
    sunPos: [-620, 118, 220],
    sunI: 1.95,
    hemiI: 0.82,
    hemiSky: '#f2b894',
    hemiGround: '#635c5c',
    envI: 0.36,
    exp: 1.05,
    fogNear: 740,
    fogFar: 1850,
    nightFactor: 0.45,
    mistFactor: 0.32,
    warmLamp: 0.65,
  },
  {
    id: 'night',
    hour: 20.6,
    clock: '20:35',
    label: '山城夜景',
    icon: '🌙',
    desc: '图书馆阅览室暖灯长明，宿舍阳台陆续亮灯，南坡夜宵街灯火通明',
    sky: { zenith: 0x0b152a, middle: 0x162746, shadow: 0x121d33, bright: 0x2b3f66, fog: '#142038', bg: '#0c162c', sun: '#7ea2d8' },
    sunPos: [320, 380, -280],
    sunI: 0.42,
    hemiI: 0.46,
    hemiSky: '#3b5685',
    hemiGround: '#1b2230',
    envI: 0.16,
    exp: 0.96,
    fogNear: 520,
    fogFar: 1680,
    nightFactor: 1.0,
    mistFactor: 0.35,
    warmLamp: 1.0,
  },
];

export const TIME_SLOT_MAP = new Map(TIME_SLOTS.map(s => [s.id, s]));

export function createTimeCycleController(ctx) {
  const {
    scene, sun, hemi, renderer, atmosphere, terrain, campus, landmarks,
    life, realismDetails, getWeather, onStateChange,
  } = ctx;

  const state = {
    slotId: 'noon',
    autoCycle: false,
    isWeekend: false,
    cycleProgress: 2, // 对应 TIME_SLOTS 索引，支持平滑插值
    nightFactor: 0,
    mistFactor: 0,
    warmLamp: 0,
    activeOverride: false, // 当处于默认正午且未开启循环时，保留原天气风格
  };

  // 缓存场景中需要随昼夜调光的窗户与路灯材质
  const trackedWindowMats = [];
  const trackedLampMats = [];
  const trackedStallLampMats = [];
  let matsScanned = false;

  function scanSceneLightMaterials() {
    if (matsScanned) return;
    matsScanned = true;
    const seen = new Set();
    const visit = (root) => {
      if (!root) return;
      root.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m || seen.has(m) || !m.emissive) continue;
          seen.add(m);
          const nm = (obj.name || '').toLowerCase();
          const hasEm = m.emissiveMap || (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b > 0.05));
          if (!hasEm) continue;
          const baseI = typeof m.emissiveIntensity === 'number' ? m.emissiveIntensity : 0.2;
          if (nm.includes('lamp') || nm.includes('light') || nm.includes('lantern') || (baseI >= 0.3 && baseI <= 0.5 && !m.emissiveMap)) {
            trackedLampMats.push({ mat: m, baseI });
          } else if (baseI >= 1.0 && !m.emissiveMap) {
            trackedStallLampMats.push({ mat: m, baseI });
          } else if (m.emissiveMap || (baseI > 0.03 && baseI < 0.3)) {
            trackedWindowMats.push({ mat: m, baseI });
          }
        }
      });
    };
    visit(campus?.group);
    visit(landmarks?.group);
  }

  function applyEmissiveBoost(nightFactor, warmLamp) {
    scanSceneLightMaterials();
    for (const item of trackedWindowMats) {
      item.mat.emissiveIntensity = item.baseI + nightFactor * 1.15;
    }
    for (const item of trackedLampMats) {
      item.mat.emissiveIntensity = item.baseI + warmLamp * 1.85;
    }
    for (const item of trackedStallLampMats) {
      item.mat.emissiveIntensity = item.baseI + warmLamp * 1.35;
    }
  }

  const _c1 = new THREE.Color();
  const _c2 = new THREE.Color();

  function _lerpColorHex(hexA, hexB, t, out) {
    _c1.setHex(hexA);
    _c2.setHex(hexB);
    return out.copy(_c1).lerp(_c2, t);
  }

  function _applyBlend(slotA, slotB, frac) {
    const wx = getWeather ? getWeather() : 'summer';
    const isStorm = wx === 'storm';
    const isWinter = wx === 'winter';
    const isAutumn = wx === 'autumn';

    const nf = THREE.MathUtils.lerp(slotA.nightFactor, slotB.nightFactor, frac);
    const mf = THREE.MathUtils.lerp(slotA.mistFactor, slotB.mistFactor, frac);
    const wl = THREE.MathUtils.lerp(slotA.warmLamp, slotB.warmLamp, frac);
    state.nightFactor = nf;
    state.mistFactor = mf;
    state.warmLamp = wl;

    const u = atmosphere?.skyUniforms;
    if (u) {
      _lerpColorHex(slotA.sky.zenith, slotB.sky.zenith, frac, u.zenith.value);
      _lerpColorHex(slotA.sky.middle, slotB.sky.middle, frac, u.middle.value);
      _lerpColorHex(slotA.sky.shadow, slotB.sky.shadow, frac, u.shadowTint.value);
      _lerpColorHex(slotA.sky.bright, slotB.sky.bright, frac, u.brightTint.value);
      if (isStorm) {
        u.zenith.value.lerp(_c1.setHex(0x1f2b3c), 0.52);
        u.middle.value.lerp(_c1.setHex(0x3f5163), 0.52);
        u.threshold.value = 0.27;
      } else {
        u.threshold.value = isWinter ? 0.36 : isAutumn ? 0.50 : 0.48;
      }
      u.strength.value = isStorm ? 0.06 : THREE.MathUtils.lerp(1.0, 0.08, nf);
    }

    const bgCol = new THREE.Color(slotA.sky.bg).lerp(new THREE.Color(slotB.sky.bg), frac);
    const fogCol = new THREE.Color(slotA.sky.fog).lerp(new THREE.Color(slotB.sky.fog), frac);
    if (isStorm) {
      bgCol.lerp(new THREE.Color('#273342'), 0.55);
      fogCol.lerp(new THREE.Color('#5a6b7c'), 0.55);
    } else if (isWinter && nf < 0.5) {
      fogCol.lerp(new THREE.Color('#dce7f2'), 0.4);
    }
    scene.background.copy(bgCol);
    scene.fog.color.copy(fogCol);
    scene.fog.near = THREE.MathUtils.lerp(slotA.fogNear, slotB.fogNear, frac) * (isStorm ? 0.72 : 1.0);
    scene.fog.far = THREE.MathUtils.lerp(slotA.fogFar, slotB.fogFar, frac) * (isStorm ? 0.78 : 1.0);

    const sunCol = new THREE.Color(slotA.sky.sun).lerp(new THREE.Color(slotB.sky.sun), frac);
    sun.color.copy(sunCol);
    let sunI = THREE.MathUtils.lerp(slotA.sunI, slotB.sunI, frac);
    if (isStorm) sunI *= 0.38;
    else if (isWinter) sunI *= 0.78;
    sun.intensity = sunI;

    const sx = THREE.MathUtils.lerp(slotA.sunPos[0], slotB.sunPos[0], frac);
    const sy = THREE.MathUtils.lerp(slotA.sunPos[1], slotB.sunPos[1], frac);
    const sz = THREE.MathUtils.lerp(slotA.sunPos[2], slotB.sunPos[2], frac);
    if (sun.target) {
      const tx = sun.target.position.x || 440;
      const tz = sun.target.position.z || -20;
      sun.position.set(tx + sx * 0.65, sy, tz + sz * 0.65);
    }

    hemi.intensity = THREE.MathUtils.lerp(slotA.hemiI, slotB.hemiI, frac) * (isStorm ? 0.85 : 1.0);
    hemi.color.copy(new THREE.Color(slotA.hemiSky).lerp(new THREE.Color(slotB.hemiSky), frac));
    hemi.groundColor.copy(new THREE.Color(slotA.hemiGround).lerp(new THREE.Color(slotB.hemiGround), frac));

    if ('environmentIntensity' in scene && scene.environment) {
      scene.environmentIntensity = THREE.MathUtils.lerp(slotA.envI, slotB.envI, frac) * (isStorm ? 0.55 : 1.0);
    }
    renderer.toneMappingExposure = THREE.MathUtils.lerp(slotA.exp, slotB.exp, frac);

    if (u) {
      u.mist.value.copy(scene.fog.color);
      u.sunTint.value.copy(sun.color);
      u.sunDir.value.subVectors(sun.position, sun.target.position).normalize();
    }
    if (terrain?.climate) {
      terrain.climate.uMist.value.copy(scene.fog.color);
      if (terrain.climate.uSunDir) terrain.climate.uSunDir.value.subVectors(sun.position, sun.target.position).normalize();
      if (terrain.climate.uSunColor) terrain.climate.uSunColor.value.copy(sun.color);
    }

    applyEmissiveBoost(nf, wl);
    if (realismDetails && typeof realismDetails.setTimeState === 'function') {
      realismDetails.setTimeState({
        slotId: frac < 0.5 ? slotA.id : slotB.id,
        nightFactor: nf,
        mistFactor: isStorm ? Math.max(mf, 0.72) : mf,
        warmLamp: wl,
        isWeekend: state.isWeekend,
        weather: wx,
      });
    }
  }

  function setSlot(slotId, opts = {}) {
    const idx = TIME_SLOTS.findIndex(s => s.id === slotId);
    if (idx < 0) return;
    if (!opts.keepAuto) state.autoCycle = false;
    state.slotId = slotId;
    state.cycleProgress = idx;
    state.activeOverride = (slotId !== 'noon' || state.autoCycle);

    const slot = TIME_SLOTS[idx];
    _applyBlend(slot, slot, 0);
    renderer.shadowMap.needsUpdate = true;

    if (life && typeof life.setSchedule === 'function') {
      life.setSchedule({
        slotId: state.slotId,
        isWeekend: state.isWeekend,
        weather: getWeather ? getWeather() : 'summer',
      });
    }
    if (onStateChange) onStateChange(getState());
  }

  function setWeekend(flag) {
    state.isWeekend = !!flag;
    if (life && typeof life.setSchedule === 'function') {
      life.setSchedule({
        slotId: state.slotId,
        isWeekend: state.isWeekend,
        weather: getWeather ? getWeather() : 'summer',
      });
    }
    if (realismDetails && typeof realismDetails.setTimeState === 'function') {
      realismDetails.setTimeState({
        slotId: state.slotId,
        nightFactor: state.nightFactor,
        mistFactor: state.mistFactor,
        warmLamp: state.warmLamp,
        isWeekend: state.isWeekend,
        weather: getWeather ? getWeather() : 'summer',
      });
    }
    if (onStateChange) onStateChange(getState());
  }

  function setAutoCycle(on) {
    state.autoCycle = !!on;
    state.activeOverride = state.autoCycle || state.slotId !== 'noon';
    if (onStateChange) onStateChange(getState());
  }

  function reapplyAfterWeather() {
    const wx = getWeather ? getWeather() : 'summer';
    if (life && typeof life.setSchedule === 'function') {
      life.setSchedule({ slotId: state.slotId, isWeekend: state.isWeekend, weather: wx });
    }
    if (state.activeOverride) {
      const i0 = Math.floor(state.cycleProgress) % TIME_SLOTS.length;
      const i1 = (i0 + 1) % TIME_SLOTS.length;
      const frac = state.cycleProgress - Math.floor(state.cycleProgress);
      _applyBlend(TIME_SLOTS[i0], TIME_SLOTS[i1], frac);
    } else if (realismDetails && typeof realismDetails.setTimeState === 'function') {
      realismDetails.setTimeState({
        slotId: state.slotId,
        nightFactor: 0,
        mistFactor: wx === 'storm' ? 0.65 : 0,
        warmLamp: 0,
        isWeekend: state.isWeekend,
        weather: wx,
      });
    }
  }

  let _lastSlotBroadcast = state.slotId;
  let _shadowAccum = 0;

  function update(dt) {
    if (!state.autoCycle) return;
    // 完整一昼夜约 72 秒（每档 12 秒），丝滑平滑过渡
    state.cycleProgress = (state.cycleProgress + dt / 12.0) % TIME_SLOTS.length;
    const i0 = Math.floor(state.cycleProgress) % TIME_SLOTS.length;
    const i1 = (i0 + 1) % TIME_SLOTS.length;
    const frac = state.cycleProgress - Math.floor(state.cycleProgress);
    const curSlot = TIME_SLOTS[frac < 0.5 ? i0 : i1];
    state.slotId = curSlot.id;
    _applyBlend(TIME_SLOTS[i0], TIME_SLOTS[i1], frac);

    _shadowAccum += dt;
    if (_shadowAccum >= 1.8) {
      _shadowAccum = 0;
      renderer.shadowMap.needsUpdate = true;
    }

    if (curSlot.id !== _lastSlotBroadcast) {
      _lastSlotBroadcast = curSlot.id;
      if (life && typeof life.setSchedule === 'function') {
        life.setSchedule({
          slotId: curSlot.id,
          isWeekend: state.isWeekend,
          weather: getWeather ? getWeather() : 'summer',
        });
      }
      if (onStateChange) onStateChange(getState());
    }
  }

  function getState() {
    const slot = TIME_SLOT_MAP.get(state.slotId) || TIME_SLOTS[2];
    return {
      slotId: state.slotId,
      clock: slot.clock,
      label: slot.label,
      icon: slot.icon,
      desc: slot.desc,
      autoCycle: state.autoCycle,
      isWeekend: state.isWeekend,
      nightFactor: state.nightFactor,
      mistFactor: state.mistFactor,
    };
  }

  return {
    slots: TIME_SLOTS,
    setSlot,
    setWeekend,
    setAutoCycle,
    reapplyAfterWeather,
    update,
    getState,
  };
}
