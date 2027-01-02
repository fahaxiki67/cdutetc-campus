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
    sky: { zenith: 0x54769e, middle: 0xb1c9dc, shadow: 0x8fa4b8, bright: 0xffe4c4, fog: '#d0dde6', bg: '#84a8c4', sun: '#ffd39b' },
    sunPos: [560, 145, -240],
    sunI: 1.72,
    hemiI: 0.78,
    hemiSky: '#c0d6ea',
    hemiGround: '#637361',
    envI: 0.34,
    exp: 1.01,
    fogNear: 240,
    fogFar: 1320,
    nightFactor: 0.12,
    mistFactor: 1.0,
    warmLamp: 0.38,
  },
  {
    id: 'morning_rush',
    hour: 7.83,
    clock: '07:50',
    label: '早八上山',
    icon: '🌤',
    desc: '早八前十分钟，大批同学正从南坡和宿舍园沿着好汉坡奔向一教',
    sky: { zenith: 0x3578c2, middle: 0x84c3ec, shadow: 0xacc4d8, bright: 0xfffaf0, fog: '#c4dced', bg: '#5aa7e2', sun: '#ffeec9' },
    sunPos: [440, 290, -190],
    sunI: 2.66,
    hemiI: 0.84,
    hemiSky: '#c6e0fa',
    hemiGround: '#6d7b60',
    envI: 0.44,
    exp: 1.05,
    fogNear: 880,
    fogFar: 2150,
    nightFactor: 0.0,
    mistFactor: 0.28,
    warmLamp: 0.0,
  },
  {
    id: 'noon',
    hour: 12.15,
    clock: '12:10',
    label: '正午食堂',
    icon: '☀',
    desc: '下课铃响，一食堂、二食堂、五食堂门口排起打饭长队',
    sky: { zenith: 0x2f6fba, middle: 0x76bceb, shadow: 0xadC4d8, bright: 0xfffbf4, fog: '#bfd9ee', bg: '#4e9fe0', sun: '#fff2d8' },
    sunPos: [-220, 460, 395],
    sunI: 2.78,
    hemiI: 0.80,
    hemiSky: '#c4defa',
    hemiGround: '#68785d',
    envI: 0.44,
    exp: 1.04,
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
    sky: { zenith: 0x3e6fa8, middle: 0x91b8dc, shadow: 0xac9992, bright: 0xffdeb4, fog: '#dcccb8', bg: '#6092c2', sun: '#ffcb85' },
    sunPos: [-480, 260, 270],
    sunI: 2.86,
    hemiI: 0.76,
    hemiSky: '#ebd8bf',
    hemiGround: '#687256',
    envI: 0.44,
    exp: 1.03,
    fogNear: 960,
    fogFar: 2180,
    nightFactor: 0.06,
    mistFactor: 0.12,
    warmLamp: 0.12,
  },
  {
    id: 'dusk',
    hour: 18.75,
    clock: '18:45',
    label: '沫若黄昏',
    icon: '🌇',
    desc: '紫橙晚霞落进沫若湖，湖畔漫步与晚饭烟火气渐渐升起',
    sky: { zenith: 0x343866, middle: 0xe2865e, shadow: 0x654d66, bright: 0xffbe80, fog: '#df9d80', bg: '#604b6e', sun: '#ff904d' },
    sunPos: [-620, 112, 220],
    sunI: 2.12,
    hemiI: 0.68,
    hemiSky: '#ecb08b',
    hemiGround: '#544e4f',
    envI: 0.34,
    exp: 1.00,
    fogNear: 740,
    fogFar: 1850,
    nightFactor: 0.48,
    mistFactor: 0.34,
    warmLamp: 0.72,
  },
  {
    id: 'night',
    hour: 20.6,
    clock: '20:35',
    label: '山城夜景',
    icon: '🌙',
    desc: '图书馆阅览室暖灯长明，宿舍阳台陆续亮灯，南坡夜宵街灯火通明',
    sky: { zenith: 0x091224, middle: 0x13223e, shadow: 0x0e182c, bright: 0x26395c, fog: '#111c32', bg: '#091224', sun: '#759ad2' },
    sunPos: [320, 380, -280],
    sunI: 0.28,
    hemiI: 0.28,
    hemiSky: '#2c446c',
    hemiGround: '#111622',
    envI: 0.09,
    exp: 0.92,
    fogNear: 520,
    fogFar: 1680,
    nightFactor: 1.0,
    mistFactor: 0.38,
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
  const trackedTeachingWinMats = [];
  const trackedLampMats = [];
  const trackedStallLampMats = [];
  let matsScanned = false;
  let lightsOutPhase = 0;

  function scanSceneLightMaterials() {
    if (matsScanned) return;
    matsScanned = true;
    const seen = new Set();
    const visit = (root) => {
      if (!root) return;
      root.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const nm = (obj.name || '').toLowerCase();
        const isTeaching = /bld_t[1-8]|teaching|classroom|lab/.test(nm);
        for (const m of mats) {
          if (!m || seen.has(m) || !m.emissive) continue;
          seen.add(m);
          const hasEm = m.emissiveMap || (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b > 0.05));
          if (!hasEm) continue;
          const baseI = typeof m.emissiveIntensity === 'number' ? m.emissiveIntensity : 0.2;
          if (nm.includes('lamp') || nm.includes('light') || nm.includes('lantern') || (baseI >= 0.3 && baseI <= 0.5 && !m.emissiveMap)) {
            trackedLampMats.push({ mat: m, baseI });
          } else if (baseI >= 1.0 && !m.emissiveMap) {
            trackedStallLampMats.push({ mat: m, baseI });
          } else if (m.emissiveMap || (baseI > 0.03 && baseI < 0.3)) {
            const rec = { mat: m, baseI, isTeaching };
            trackedWindowMats.push(rec);
            if (isTeaching) trackedTeachingWinMats.push(rec);
          }
        }
      });
    };
    visit(campus?.group);
    visit(landmarks?.group);
  }

  function applyEmissiveBoost(nightFactor, warmLamp) {
    scanSceneLightMaterials();
    for (let i = 0; i < trackedWindowMats.length; i++) {
      const item = trackedWindowMats[i];
      let mult = 1.0;
      if (lightsOutPhase > 0.01) {
        // 22:00 晚归逐栋熄灯：教学楼及约半数公共楼宇窗灯柔和渐暗，宿舍与夜灯保持温暖明亮
        const batchTurnOff = item.isTeaching || (i % 3 === 0);
        if (batchTurnOff) mult = Math.max(0.08, 1.0 - lightsOutPhase * 0.92);
      }
      item.mat.emissiveIntensity = (item.baseI + nightFactor * 1.15) * mult;
    }
    for (const item of trackedLampMats) {
      item.mat.emissiveIntensity = item.baseI + warmLamp * 1.85;
    }
    for (const item of trackedStallLampMats) {
      item.mat.emissiveIntensity = item.baseI + warmLamp * 1.35;
    }
  }

  function setLightsOutPhase(k = 0) {
    lightsOutPhase = Math.max(0, Math.min(1, Number(k) || 0));
    applyEmissiveBoost(state.nightFactor, state.warmLamp);
    return lightsOutPhase;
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
      if (terrain.climate.uNight) terrain.climate.uNight.value = nf;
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
      lightsOutPhase,
    };
  }

  return {
    slots: TIME_SLOTS,
    setSlot,
    setWeekend,
    setAutoCycle,
    setLightsOutPhase,
    reapplyAfterWeather,
    update,
    getState,
  };
}
