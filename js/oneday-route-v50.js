// 成理工程 · 旗舰沉浸剧情路线「重返成理一天」（v50）
// 串联 7 站完整山地校园一天（06:40 沫若湖晨雾 → 07:50 早八好汉坡 → 10:00 一教大石梯 → 12:10 二四食堂 → 16:30 图书馆与操场 → 18:45 南坡夜市 → 22:00 晚归教学楼逐栋熄灯与温情尾幕）
// 支持 ?route=oneday 直链、暂停/继续、跳站、接管自由漫游与无损恢复原状态，0 新增 WebGL 纹理。

export const CDUTETC_ONEDAY_STOPS = [
  {
    id: 'dawn_lake',
    time: '06:40',
    title: '清晨薄雾 · 沫若湖与文心岛',
    slot: 'dawn_mist',
    era: '2014',
    camPos: [206, 26, -108],
    camTarget: [320, 14, -172],
    walkXZ: [168, -90],
    walkYaw: 0.6,
    dur: 6.2,
    story: '乐山的清晨总是带着大渡河畔的潮润薄雾，文心岛的翠竹刚露轮廓，早起背单词的身影已经出现在沫若湖石拱桥边。',
  },
  {
    id: 'morning_nanpo',
    time: '07:50',
    title: '早八上山 · 冲上南坡好汉坡',
    slot: 'morning_rush',
    era: '2014',
    camPos: [548, 22, 232],
    camTarget: [524, 16, 132],
    walkXZ: [528, 212],
    walkYaw: 0.0,
    dur: 6.4,
    story: '七点五十的好汉坡最考验腿力——提着豆浆包子顺着礼士路一路上山，穿过南门与五八五医院路口，赶在上课铃前冲进教学楼。',
  },
  {
    id: 'class_t1',
    time: '10:00',
    title: '上午课堂 · 一教大石梯与教学轴',
    slot: 'morning_rush',
    era: '2014',
    camPos: [165, 36, -242],
    camTarget: [215, 22, -330],
    walkXZ: [195, -278],
    walkYaw: -0.2,
    dur: 6.2,
    story: '阳光晒暖了第一教学楼前的宽阔大石梯，课间十分钟的风从银杏大道吹进连廊，黑板上还留着半板高数与核工草图。',
  },
  {
    id: 'noon_canteen',
    time: '12:10',
    title: '正午干饭 · 二四食堂烟火气',
    slot: 'noon',
    era: '2014',
    camPos: [406, 26, -34],
    camTarget: [452, 18, -72],
    walkXZ: [425, -56],
    walkYaw: 0.7,
    dur: 6.2,
    story: '下课铃一响，人潮沿着问学路涌向二食堂、四食堂和五食堂，端着热腾腾的钵钵鸡与跷脚牛肉找个靠窗位，是山坡上最踏实的幸福。',
  },
  {
    id: 'afternoon_lib',
    time: '16:30',
    title: '午后时光 · 沫若图书馆与运动场',
    slot: 'afternoon',
    era: '2014',
    camPos: [252, 34, 42],
    camTarget: [312, 18, -18],
    walkXZ: [285, 18],
    walkYaw: 0.5,
    dur: 6.2,
    story: '下午四点半，斜阳把核聚变博物馆与图书馆的影子拉得很长，看台与篮球场里喊声一阵高过一阵，风里都是青春的味道。',
  },
  {
    id: 'dusk_nanpo_nightmarket',
    time: '18:45',
    title: '沫若黄昏 · 2014 南坡夜市烟火',
    slot: 'dusk',
    era: '2014',
    camPos: [534, 18, 224],
    camTarget: [498, 9, 186],
    walkXZ: [516, 198],
    walkYaw: -0.9,
    dur: 6.6,
    story: '傍晚的南坡亮起一排暖黄小灯泡，烧烤滋滋作响，红蓝折叠桌边挤满刚下课的室友——十块钱就能买走一整个夏天的快乐。',
  },
  {
    id: 'night_lights_out',
    time: '22:00',
    title: '晚归熄灯 · 教学楼逐栋熄灯与宿舍灯火',
    slot: 'night_lights_out',
    era: '2014',
    camPos: [315, 76, 152],
    camTarget: [275, 22, -165],
    walkXZ: [355, -20],
    walkYaw: 0.0,
    dur: 7.4,
    story: '晚上十点，一教至八教的晚自习窗灯分批渐暗，半亩园与芳林园的阳台灯火却依旧明亮。',
    epilogue: '后来我们才知道，当年天天喊累的好汉坡，竟成了青春里最难忘的一段上坡路。',
  },
];

export function createCdutetcOneDayRoute({
  camCtrl,
  terrain,
  timeCycle,
  applyEra,
  switchMode,
  setStatusHint,
}) {
  let active = false;
  let paused = false;
  let stopIdx = 0;
  let stopElapsed = 0;
  let savedSnapshot = null;

  let bar = document.getElementById('cdutOneDayBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'cdutOneDayBar';
    bar.className = 'cdut-oneday-bar';
    bar.hidden = true;
    bar.innerHTML = `
      <div class="od-head">
        <span id="cdutOdTime" class="od-time">06:40</span>
        <strong id="cdutOdTitle">清晨薄雾 · 沫若湖与文心岛</strong>
        <span id="cdutOdStep" class="od-step">1/7</span>
      </div>
      <p id="cdutOdStory" class="od-story"></p>
      <div class="od-controls">
        <button id="cdutOdPrev" type="button">‹ 上一站</button>
        <button id="cdutOdPause" type="button">暂停</button>
        <button id="cdutOdNext" type="button">下一站 ›</button>
        <button id="cdutOdTakeover" type="button" class="primary">停在这里自己走</button>
        <button id="cdutOdExit" type="button">退出剧情</button>
      </div>
      <div class="od-progress"><i id="cdutOdFill"></i></div>
    `;
    const stg = document.getElementById('stage');
    if (stg) stg.appendChild(bar);
  }

  let epi = document.getElementById('cdutOneDayEpilogue');
  if (!epi) {
    epi = document.createElement('div');
    epi.id = 'cdutOneDayEpilogue';
    epi.className = 'cdut-oneday-epilogue';
    epi.hidden = true;
    epi.innerHTML = `
      <div class="od-epi-card">
        <div class="od-epi-badge">成理工程 · 2011–2026</div>
        <p id="cdutOdEpiText">后来我们才知道，当年天天喊累的好汉坡，竟成了青春里最难忘的一段上坡路。</p>
        <div class="od-epi-actions">
          <button id="cdutOdReplayBtn" type="button">再看一遍</button>
          <button id="cdutOdEpiWalkBtn" type="button" class="primary">留在校园里逛逛</button>
          <button id="cdutOdEpiCloseBtn" type="button">返回全景</button>
        </div>
      </div>
    `;
    const stg = document.getElementById('stage');
    if (stg) stg.appendChild(epi);
  }

  function applyStop(idx) {
    stopIdx = Math.max(0, Math.min(CDUTETC_ONEDAY_STOPS.length - 1, Number(idx) || 0));
    stopElapsed = 0;
    const s = CDUTETC_ONEDAY_STOPS[stopIdx];
    epi.hidden = true;
    if (applyEra && s.era) applyEra(s.era);
    if (timeCycle) {
      if (s.slot === 'night_lights_out' && typeof timeCycle.setLightsOutPhase === 'function') {
        timeCycle.setSlot('night');
        timeCycle.setLightsOutPhase(1.0);
      } else {
        if (typeof timeCycle.setLightsOutPhase === 'function') timeCycle.setLightsOutPhase(0);
        timeCycle.setSlot(s.slot);
      }
    }
    if (camCtrl && typeof camCtrl.setPresetView === 'function') {
      camCtrl.setPresetView(s.camPos, s.camTarget, 46);
    }
    bar.querySelector('#cdutOdTime').textContent = s.time;
    bar.querySelector('#cdutOdTitle').textContent = s.title;
    bar.querySelector('#cdutOdStep').textContent = `${stopIdx + 1}/${CDUTETC_ONEDAY_STOPS.length}`;
    bar.querySelector('#cdutOdStory').textContent = s.story;
    bar.querySelector('#cdutOdPause').textContent = paused ? '继续' : '暂停';
    const fill = bar.querySelector('#cdutOdFill');
    if (fill) fill.style.width = `${((stopIdx + 0.1) / CDUTETC_ONEDAY_STOPS.length) * 100}%`;
    setStatusHint && setStatusHint(`重返成理一天 · ${s.time} ${s.title}`);
    return s;
  }

  function start(idx = 0) {
    if (!savedSnapshot) {
      savedSnapshot = {
        mode: camCtrl ? camCtrl.mode : 'overview',
        slot: timeCycle ? timeCycle.getState().slotId : 'noon',
      };
    }
    active = true;
    paused = false;
    bar.hidden = false;
    epi.hidden = true;
    if (switchMode && camCtrl && camCtrl.mode !== 'overview') switchMode('overview');
    applyStop(idx);
    return true;
  }

  function exit(restore = true) {
    active = false;
    paused = false;
    bar.hidden = true;
    epi.hidden = true;
    if (timeCycle && typeof timeCycle.setLightsOutPhase === 'function') timeCycle.setLightsOutPhase(0);
    if (restore && savedSnapshot) {
      if (timeCycle && savedSnapshot.slot) timeCycle.setSlot(savedSnapshot.slot);
      if (switchMode && savedSnapshot.mode) switchMode(savedSnapshot.mode);
    }
    savedSnapshot = null;
    return true;
  }

  function takeoverWalk() {
    const s = CDUTETC_ONEDAY_STOPS[stopIdx] || CDUTETC_ONEDAY_STOPS[0];
    active = false;
    bar.hidden = true;
    epi.hidden = true;
    savedSnapshot = null;
    if (switchMode) switchMode('walk');
    if (camCtrl && typeof camCtrl.teleportTo === 'function' && s.walkXZ) {
      camCtrl.teleportTo(s.walkXZ[0], s.walkXZ[1], s.walkYaw || 0);
    }
    setStatusHint && setStatusHint(`已停在「${s.title}」开启自由漫游`);
    return true;
  }

  function update(dt) {
    if (!active || paused) return;
    const s = CDUTETC_ONEDAY_STOPS[stopIdx];
    if (!s) return;
    stopElapsed += dt;
    const pct = Math.min(1, stopElapsed / Math.max(2, s.dur));
    const fill = bar.querySelector('#cdutOdFill');
    if (fill) fill.style.width = `${((stopIdx + pct) / CDUTETC_ONEDAY_STOPS.length) * 100}%`;
    if (stopElapsed >= s.dur) {
      if (stopIdx < CDUTETC_ONEDAY_STOPS.length - 1) {
        applyStop(stopIdx + 1);
      } else {
        paused = true;
        epi.querySelector('#cdutOdEpiText').textContent = s.epilogue || '青春永不散场。';
        epi.hidden = false;
      }
    }
  }

  function auditStops() {
    const bad = [];
    for (const s of CDUTETC_ONEDAY_STOPS) {
      const [wx, wz] = s.walkXZ || [0, 0];
      const y = terrain ? terrain.sampleOfficialY(wx, wz) : 0;
      const inWater = terrain && typeof terrain.isWater === 'function' ? terrain.isWater(wx, wz) : false;
      if (!Number.isFinite(y) || inWater) bad.push({ id: s.id, wx, wz, y, inWater });
    }
    return { total: CDUTETC_ONEDAY_STOPS.length, bad };
  }

  bar.querySelector('#cdutOdPrev').addEventListener('click', () => applyStop(Math.max(0, stopIdx - 1)));
  bar.querySelector('#cdutOdNext').addEventListener('click', () => applyStop(Math.min(CDUTETC_ONEDAY_STOPS.length - 1, stopIdx + 1)));
  bar.querySelector('#cdutOdPause').addEventListener('click', () => {
    paused = !paused;
    bar.querySelector('#cdutOdPause').textContent = paused ? '继续' : '暂停';
  });
  bar.querySelector('#cdutOdTakeover').addEventListener('click', takeoverWalk);
  bar.querySelector('#cdutOdExit').addEventListener('click', () => exit(true));

  epi.querySelector('#cdutOdReplayBtn').addEventListener('click', () => { paused = false; applyStop(0); });
  epi.querySelector('#cdutOdEpiWalkBtn').addEventListener('click', takeoverWalk);
  epi.querySelector('#cdutOdEpiCloseBtn').addEventListener('click', () => exit(true));

  return {
    start,
    exit,
    goStop: applyStop,
    pause: (p = true) => { paused = Boolean(p); bar.querySelector('#cdutOdPause').textContent = paused ? '继续' : '暂停'; },
    takeoverWalk,
    update,
    auditStops,
    isActive: () => active,
    getState: () => ({
      active,
      paused,
      stopIdx,
      stopId: CDUTETC_ONEDAY_STOPS[stopIdx]?.id || null,
      epilogueVisible: !epi.hidden,
      totalStops: CDUTETC_ONEDAY_STOPS.length,
    }),
  };
}
