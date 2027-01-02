// 返校手记与童年奇遇（v43）。坐标为已有校园世界坐标，信件、种植、奇遇记录与落款仅存本机。
import { makeMemories } from './return-scene.js?v=46';
import { campusSounds } from './return-sounds.js?v=46';

const spots = {
  home:    ['南坡街口', 521.5, 300, -.24, -.055, '头一回上南坡，谁帮你提的箱子？', 'GM004 GM012 GM010'],
  shop:    ['南坡早点铺', 519, 296, .75, -.12, '“虽然吃不到叔的饼，但也要好好吃早饭。”', 'GM062'],
  library: ['老图书馆', 768, -48, 0, .11, '靠窗那个位子，还有人吗？', 'GM003', '2014'],
  cinema:  ['青年影院', 768, -48, 0, .11, '散场以后，你们走的哪条路？', 'GM068 GM067 GM065', '2026'],
  dorm:    ['半亩园', 484, -45, Math.PI, -.015, '熄灯以后，谁还在小声说话？', 'GM058'],
  lake:    ['沫若湖', 143, -80, -.4, -.05, '绕了一圈又一圈，还舍不得回去。', 'P0115 P0151 GM086'],
  gate:    ['西校门', 8, -18, -.36, .08, '后来，我们在校门口拍了最后一张合照。', 'P0246 GM030 GM001'],
  class:   ['第一教学楼', 802, -220, 1.24, .14, '你还记得第一节课坐在哪一排吗？', 'GM005 GM002'],
  canteen: ['二食堂', 603, -272, 1.44, .08, '毕业这么久，最想再吃一口什么？', 'P0255 GM009 GM057'],
  garden:  ['山顶菜园', 810, 162, Math.PI, -.19, '在操场边，留下一棵属于你的树。', ''],
  track:   ['主运动场', 806, 127, -1.05, .04, '那天的风，把毕业帽吹向了哪一边？', 'P0254 GM015'],
  station: ['肖坝车站', 883, 470, -1.5, .09, '那天以为只是放了一个很长的暑假。', 'P0154 P0157'],
};

const spotPhotoNotes = {
  home: 'GM004 为 2008 年南坡街口；GM012、GM010 为南坡街巷与摊位记忆，不锁定具体门牌。',
  shop: 'GM062 为南坡早餐铺实拍；干锅店 GM061 与小吃摊 GM010 已分归南坡餐饮故事。',
  library: '保留 2000 年代老图书馆实拍 GM003；同址在 2026 年切换为青年影院。',
  cinema: 'GM067、GM068 为影院礼堂内景；GM065 为 2018 年礼堂活动记录。',
  dorm: 'GM058 为宿舍生活主题实拍（未注明具体楼栋）；芳林园室内照 GM063/GM064 已移归芳林园。',
  lake: '主图采用沫若湖水面与文心岛实拍，骑行剪影 P0127 已归校道主题。',
  gate: '主图采用西校门正面实拍，GM001 作早期广场沿革对照。',
  class: 'GM005 原注 2006、画面印字 2011-05-14（待核）；GM002 为教学片区俯瞰。',
  canteen: 'P0255 为食堂与生活区片区俯瞰，GM009/GM057 为食堂就餐题材。',
  garden: '山顶菜园为校友互动虚构场景，不借用运动场历史照片作同址实证。',
  track: 'P0254 为主运动场与看台实拍，GM015 为旧运动会回忆。',
  station: '主图采用肖坝旅游车站站房实拍 P0154；P0157 站名与拍摄年代待进一步核实。',
};

const $ = id => document.getElementById(id);
const key = 'cdutetc.return.v1';
const labels = { places: '重游', childhood: '奇遇', garden: '菜园', mail: '信箱', prefs: '偏好' };
const day = 86400000;
const crops = ['土豆', '向日葵', '西瓜'];
const GRAD_EGG_QUOTE = '那天以为只是放了一个很长的暑假。';

const ANIME_CAMEO_LIST = [
  { id: 'sakuragi', name: '樱木花道',         series: '灌篮高手',     place: '东区标准篮球场（实战打球）' },
  { id: 'ryoma',    name: '越前龙马',         series: '网球王子',     place: '主运动场西半圆（实战网球）' },
  { id: 'luffy',    name: '蒙奇·D·路飞',     series: '海贼王',       place: '西校门西物大道' },
  { id: 'doraemon', name: '哆啦A梦',         series: '哆啦A梦',      place: '西物大道迎宾段' },
  { id: 'nobita',   name: '野比大雄',         series: '哆啦A梦',      place: '西物大道迎宾段' },
  { id: 'shinchan', name: '野原新之助',       series: '蜡笔小新',     place: '西校门林荫通道' },
  { id: 'naruto',   name: '漩涡鸣人',         series: '火影忍者',     place: '第一教学楼中轴大道' },
  { id: 'sasuke',   name: '宇智波佐助',       series: '火影忍者',     place: '第一教学楼中轴大道' },
  { id: 'conan',    name: '江户川柯南',       series: '名侦探柯南',   place: '沫若湖西堤步道' },
  { id: 'goku',     name: '孙悟空',           series: '龙珠',         place: '晨曦路球场西大道' },
  { id: 'ultraman', name: '初代奥特曼',       series: '奥特曼',       place: '教学区中轴大道南段' },
  { id: 'go_seiba', name: '星马豪',           series: '四驱兄弟',     place: '晨曦路运动场西线（四驱奔跑）' },
  { id: 'retsu',    name: '星马烈',           series: '四驱兄弟',     place: '晨曦路运动场西线（四驱奔跑）' },
  { id: 'saitama',  name: '埼玉',             series: '一拳超人',     place: '南坡礼士路林荫道' },
  { id: 'tanjiro',  name: '灶门炭治郎',       series: '鬼灭之刃',     place: '半亩园西物大道' },
  { id: 'nezuko',   name: '灶门祢豆子',       series: '鬼灭之刃',     place: '半亩园西物大道' },
  { id: 'yugi',     name: '武藤游戏',         series: '游戏王',       place: '图书馆与影院前坪' },
  { id: 'ash',      name: '小智',             series: '精灵宝可梦',   place: '图书馆西侧大道' },
  { id: 'edward',   name: '爱德华·艾尔利克',   series: '钢之炼金术师', place: '教学区南侧广场路' },
  { id: 'alphonse', name: '阿尔冯斯·艾尔利克', series: '钢之炼金术师', place: '教学区南侧广场路' },
  { id: 'maoxing',  name: '刘昴星（小当家）',  series: '中华小当家',   place: '二食堂门口问学路' },
  { id: 'inuyasha', name: '犬夜叉',           series: '犬夜叉',       place: '沫若湖南岸步道' },
  { id: 'kagome',   name: '日暮戈薇',         series: '犬夜叉',       place: '沫若湖南岸步道' },
];

function entryDisplayName(u) {
  return u.kind === 'digimon' ? `${u.meta.kidName} & ${u.meta.monName}` : u.meta.name;
}
function entryBadge(u) {
  return u.kind === 'digimon' ? `${u.meta.crest}搭档 · ${u.zone}` : `${u.meta.title}`;
}

export function installReturnBook(ctx) {
  const { camCtrl: c, ui, campus, guideSystem, markerRoot, applyEra, applyWeather, switchMode, renderer, scene, camera, openPostcard } = ctx;
  let state = { letters: {}, beds: [null, null, null], tree: null, fantasy: true, seen: [], seenAnime: [] };
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (data?.letters && Array.isArray(data.beds) && data.beds.length === 3) Object.assign(state, data);
  } catch {}
  state.fantasy = state.fantasyChoice !== false;
  if (!Array.isArray(state.seen)) state.seen = [];
  if (!Array.isArray(state.seenAnime)) state.seenAnime = [];

  const sound = campusSounds();
  const dialog = document.createElement('dialog');
  dialog.id = 'returnBook';
  dialog.setAttribute('aria-labelledby', 'rbHeading');
  dialog.innerHTML = `<header><div><small>乐山　肖坝路 222 号</small><h2 id="rbHeading">返校手记</h2></div>
    <button data-action="close" aria-label="合上手记">×</button></header>
    <nav>${Object.entries(labels).map(([k, t]) => `<button data-page="${k}">${t}</button>`).join('')}</nav>
    <section id="rbContent"></section><div id="rbMsg" role="status"></div>`;
  document.body.append(dialog);

  const body = $('rbContent'), here = $('memoryHere'), hud = $('walkHud');
  const hashes = Object.keys(spots).map(k => '#return-' + k).concat('#graduation');
  let coins = false, dusk = false, lastWeather = 'summer', near = '', place = 'home', index = 0, art = null, page = '', paused = true;
  let lastSeason = '', nextCheck = 0, shot = '', mounted = false;
  const drafts = {};

  // ---- 画布内童年奇遇轻量 UI（走近胶囊、暖纸对话卡、合影/全员彩蛋底条） ----
  const chPill = document.createElement('button');
  chPill.id = 'childhoodPill';
  chPill.type = 'button';
  chPill.hidden = true;
  hud.append(chPill);

  const chCard = document.createElement('div');
  chCard.id = 'childhoodCard';
  chCard.hidden = true;
  hud.append(chCard);

  const chPhotoBar = document.createElement('div');
  chPhotoBar.id = 'childhoodPhotoBar';
  chPhotoBar.hidden = true;
  hud.append(chPhotoBar);

  let activeCardEntry = null;
  let nearbyState = { entry: null, dist: Infinity, nearEgg: false, following: null, photoActive: false, eggModal: false };
  let eggPrevSnap = null;

  function save(message = '') {
    try {
      localStorage.setItem(key, JSON.stringify(state));
      if (message) $('rbMsg').textContent = message;
    } catch {
      if (message) $('rbMsg').textContent = '当前浏览器不能保存数据，本次更改仅保留到关闭页面。';
    }
  }

  function markSeen(id) {
    if (!id) return;
    if (!state.seen.includes(id)) {
      state.seen.push(id);
      save();
    }
  }

  function markAnimeSeen(id) {
    if (!id) return;
    if (!state.seenAnime.includes(id)) {
      state.seenAnime.push(id);
      save();
    }
  }

  function toggleCoins(on) {
    coins = on; hud.classList.toggle('has-coins', on);
    ctx.parkourSystem.setVisible(on && c.mode === 'walk');
    if (on) ctx.parkourSystem.ensureNearby(c.walkPos, c.walkYaw);
    else for (const id of ['parkourCombo', 'parkourToast']) $(id)?.classList.add('hidden');
  }

  const route = ['dorm', 'track', 'shop', 'lake', 'gate'];
  const story = document.createElement('button');
  story.id = 'lastSummer'; story.hidden = true; hud.append(story);
  let leg = 0;
  function moveOn() {
    if (leg === route.length) { evening(false); return; }
    visit(route[leg++]);
    story.textContent = leg === route.length ? '那天以为只是放了一个很长的暑假。　合上' : '下一站 · ' + spots[route[leg]][0] + '　→';
  }
  story.onclick = moveOn;

  function resetDusk() {
    story.hidden = true; dusk = false; hud.classList.remove('graduation');
  }
  function evening(on) {
    if (!on) { if (dusk) applyWeather(lastWeather); return; }
    if (dusk) return;
    lastWeather = ctx.weather(); applyWeather('summer');
    dusk = true; hud.classList.add('graduation');
    const { atmosphere, sun, hemi } = ctx, sky = atmosphere.skyUniforms;
    sky.zenith.value.set(0x454574); sky.middle.value.set(0xffa875);
    sky.shadowTint.value.set(0xb56e80); sky.brightTint.value.set(0xffd099);
    scene.fog.color.set(0xf7b096); sky.mist.value.copy(scene.fog.color);
    sky.sunDir.value.set(-1, .16, -.55).normalize();
    sun.color.set(0xffb16e); sun.intensity *= .62;
    hemi.color.set(0xeabceb); hemi.intensity *= .73;
    renderer.toneMappingExposure *= .88;
    renderer.shadowMap.needsUpdate = true;
  }

  function closeChildhoodCard() {
    activeCardEntry = null;
    chCard.hidden = true;
  }

  function renderChildhoodCard(u) {
    if (!u) { closeChildhoodCard(); return; }
    markSeen(u.id);
    activeCardEntry = u;
    const isFollowing = art?.getStats().followingId === u.id;
    const line = u.meta.lines[u.lineIdx % u.meta.lines.length];
    chCard.innerHTML = `<div class="cc-head">
        <span class="cc-badge">${entryBadge(u)}</span>
        <strong class="cc-name">${entryDisplayName(u)}</strong>
        <button type="button" class="cc-close" data-cc="close" aria-label="收起对话">×</button>
      </div>
      <p class="cc-line">${line}</p>
      <div class="cc-actions">
        <button type="button" class="cc-btn cc-warm" data-cc="follow">${isFollowing ? '👋 挥手道别' : '🚶 一起逛一截'}</button>
        <button type="button" class="cc-btn cc-green" data-cc="photo">📷 并肩拍合影</button>
        <button type="button" class="cc-btn" data-cc="next">💬 再聊一句</button>
        <button type="button" class="cc-btn" data-cc="dex">🌟 图鉴 ${state.seen.length}/12</button>
      </div>`;
    chCard.hidden = false;
  }

  function renderPhotoBar() {
    if (!art) { chPhotoBar.hidden = true; return; }
    const st = art.getStats();
    if (st.eggModal) {
      chPhotoBar.innerHTML = `<span class="cpb-title">🌇 西校门毕业全员大合影</span>
        <span class="cpb-sub">${GRAD_EGG_QUOTE}</span>
        <div class="cpb-btns">
          <button type="button" data-cpb="egg-zoom">${st.eggViewMode === 'wide' ? '🔍 拉近细看' : '🌄 全景视角'}</button>
          <button type="button" class="cpb-primary" data-cpb="egg-card">📸 生成毕业明信片</button>
          <button type="button" data-cpb="exit">回到漫步</button>
        </div>`;
      chPhotoBar.hidden = false;
    } else if (st.photoEntryId) {
      const u = art.getPairPhotoUnit();
      const title = u ? entryDisplayName(u) : '童年伙伴';
      chPhotoBar.innerHTML = `<span class="cpb-title">📷 与 ${title} 并肩合影</span>
        <div class="cpb-btns">
          <button type="button" class="cpb-primary" data-cpb="pair-card">📸 生成 3:4 明信片</button>
          <button type="button" data-cpb="exit">回到漫步</button>
        </div>`;
      chPhotoBar.hidden = false;
    } else {
      chPhotoBar.hidden = true;
    }
  }

  async function triggerChildhoodPostcard(customQuote, customCaption) {
    // 暂时隐藏浮条截取纯净 3D 画面
    const prevBar = chPhotoBar.hidden;
    const prevCard = chCard.hidden;
    const prevPill = chPill.hidden;
    chPhotoBar.hidden = true;
    chCard.hidden = true;
    chPill.hidden = true;
    try {
      renderer.render(scene, camera);
      if (typeof openPostcard === 'function') {
        await openPostcard({ template: 'current3d', customQuote, customCaption });
      }
    } finally {
      chPhotoBar.hidden = prevBar;
      chCard.hidden = prevCard;
      chPill.hidden = prevPill;
    }
  }

  function enterWestGateEgg(mode = 'wide') {
    dialog.close();
    ctx.setPureView(false);
    closeChildhoodCard();
    if (!state.fantasy) {
      state.fantasyChoice = state.fantasy = true;
      save();
    }
    eggPrevSnap = {
      mode: c.mode,
      dusk,
      weather: ctx.weather(),
      pos: c.walkPos.clone(),
      yaw: c.walkYaw,
      pitch: c.pitch,
    };
    if (c.mode !== 'walk') switchMode('walk');
    if (!art) art = makeMemories(ctx, state);
    art.root.visible = true;
    if (!dusk) evening(true);
    // 停放在西校门安全位置便于退出后立足
    c.teleportTo(2.4, -17.5, art.WGATE_FACE_YAW + Math.PI);
    art.setWestGateEggModal(true, mode);
    renderPhotoBar();
  }

  function exitWestGateEgg(restore = true) {
    if (!art || !art.getStats().eggModal) return;
    art.setWestGateEggModal(false);
    chPhotoBar.hidden = true;
    if (restore && eggPrevSnap) {
      if (!eggPrevSnap.dusk && dusk) evening(false);
      if (eggPrevSnap.mode === 'walk') {
        c.walkPos.copy(eggPrevSnap.pos);
        c.walkYaw = c.walkYawTarget = c.avatarYaw = eggPrevSnap.yaw;
        c.pitch = c.pitchTarget = eggPrevSnap.pitch;
        c._applyWalkCamera();
      }
    }
    eggPrevSnap = null;
  }

  function teleportToEntry(entryId) {
    dialog.close();
    ctx.setPureView(false);
    closeChildhoodCard();
    if (!state.fantasy) {
      state.fantasyChoice = state.fantasy = true;
      save();
    }
    if (c.mode !== 'walk') switchMode('walk');
    if (!art) art = makeMemories(ctx, state);
    art.root.visible = true;
    if (art.getStats().eggModal) exitWestGateEgg(false);
    if (art.getStats().photoEntryId) art.exitPairPhoto();

    const u = art.allEntries.find(e => e.id === entryId);
    if (!u) return false;
    const p = art.getUnitPos(u);
    // 落脚在伙伴正面 3.2m 处并面向伙伴（controls.js 中 walkYaw=0 朝向 -Z，故面向 (p.x,p.z) 需 atan2(tx-px, tz-pz)）
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    let tx = p.x + fx * 3.1, tz = p.z + fz * 3.1;
    if (campus.blocksWalk(tx, tz)) { tx = p.x - fx * 2.8; tz = p.z - fz * 2.8; }
    if (campus.blocksWalk(tx, tz)) { tx = p.x + fz * 2.8; tz = p.z - fx * 2.8; }
    const faceToUnit = Math.atan2(tx - p.x, tz - p.z);
    c.teleportTo(tx, tz, faceToUnit);
    c.pitch = c.pitchTarget = -0.06;
    c._applyWalkCamera();
    markSeen(u.id);
    nextCheck = 0;
    return true;
  }

  async function teleportToAnime(animeId) {
    dialog.close();
    ctx.setPureView(false);
    closeChildhoodCard();
    if (!state.fantasy) {
      state.fantasyChoice = state.fantasy = true;
      ctx.setAnimeEnabled?.(true);
      save();
    }
    if (c.mode !== 'walk') switchMode('walk');
    if (!art) art = makeMemories(ctx, state);
    art.root.visible = true;
    if (art.getStats().eggModal) exitWestGateEgg(false);
    if (art.getStats().photoEntryId) art.exitPairPhoto();

    const ac = ctx.ensureAnimeCameos ? await ctx.ensureAnimeCameos() : null;
    if (!ac) return false;
    ac.setEnabled(true);
    const a = ac.ensureBuiltById(animeId);
    if (!a) return false;
    const p = ac.getActorWorldPose(a);
    const isCourt = a.def.role === 'bball' || a.def.role === 'tennis';
    let tx, tz;
    if (a.def.role === 'bball') {
      // 站在东区标准篮球场南侧边线观赛位，直面樱木花道与篮筐
      const w = ac._localToWorld(ac.bballCourt, (ac.bballCourt.leftRimX + ac.bballCourt.rightRimX) * 0.5 - 3.5, 7.6);
      tx = w.x; tz = w.z;
    } else if (a.def.role === 'tennis') {
      // 站在主运动场西半圆网球场南侧边线观赛位，直面越前龙马、球网与发球机
      const w = ac._localToWorld(ac.tennisCourt, ac.tennisCourt.cx + 0.6, 5.8);
      tx = w.x; tz = w.z;
    } else {
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      const standDist = 3.2;
      tx = p.x + fx * standDist; tz = p.z + fz * standDist;
      if (campus.blocksWalk(tx, tz)) { tx = p.x - fx * standDist; tz = p.z - fz * standDist; }
      if (campus.blocksWalk(tx, tz)) { tx = p.x + fz * standDist; tz = p.z - fx * standDist; }
      if (campus.blocksWalk(tx, tz)) { tx = p.x - fz * standDist; tz = p.z + fx * standDist; }
    }
    const faceToUnit = Math.atan2(tx - p.x, tz - p.z);
    if (isCourt) {
      c._resetWalkSprint();
      const gy = Math.max(c.getWalkSurfaceY(tx, tz), p.y);
      c.walkPos.set(tx, gy + 1.68, tz);
      c.walkYaw = c.walkYawTarget = c.avatarYaw = faceToUnit;
      c.resetWalkOrbit();
    } else {
      c.teleportTo(tx, tz, faceToUnit);
    }
    c.pitch = c.pitchTarget = -0.05;
    c._applyWalkCamera();
    markAnimeSeen(animeId);
    nextCheck = 0;
    return true;
  }

  chPill.addEventListener('click', () => {
    if (!art) return;
    if (nearbyState.nearEgg) {
      enterWestGateEgg('wide');
      return;
    }
    if (nearbyState.entry) {
      renderChildhoodCard(nearbyState.entry);
    } else if (nearbyState.following) {
      renderChildhoodCard(nearbyState.following);
    } else {
      open('childhood');
    }
  });

  chCard.addEventListener('click', e => {
    const btn = e.target.closest('[data-cc]');
    if (!btn || !activeCardEntry || !art) return;
    const act = btn.dataset.cc;
    if (act === 'close') {
      closeChildhoodCard();
    } else if (act === 'next') {
      activeCardEntry.lineIdx = (activeCardEntry.lineIdx + 1) % activeCardEntry.meta.lines.length;
      renderChildhoodCard(activeCardEntry);
    } else if (act === 'follow') {
      const isFollowing = art.getStats().followingId === activeCardEntry.id;
      if (isFollowing) {
        art.stopFollowing();
        renderChildhoodCard(activeCardEntry);
      } else {
        art.startFollowing(activeCardEntry.id);
        renderChildhoodCard(activeCardEntry);
      }
    } else if (act === 'photo') {
      const u = activeCardEntry;
      closeChildhoodCard();
      art.startPairPhoto(u.id);
      renderPhotoBar();
    } else if (act === 'dex') {
      closeChildhoodCard();
      open('childhood');
    }
  });

  chPhotoBar.addEventListener('click', async e => {
    const btn = e.target.closest('[data-cpb]');
    if (!btn || !art) return;
    const act = btn.dataset.cpb;
    if (act === 'exit') {
      if (art.getStats().eggModal) exitWestGateEgg(true);
      else art.exitPairPhoto();
      chPhotoBar.hidden = true;
    } else if (act === 'egg-zoom') {
      art.toggleEggViewMode();
      renderPhotoBar();
    } else if (act === 'egg-card') {
      await triggerChildhoodPostcard(GRAD_EGG_QUOTE, '西校门晚霞 · 全员毕业留念');
    } else if (act === 'pair-card') {
      const u = art.getPairPhotoUnit();
      const q = u ? u.meta.photoQuote : '在肖坝路 222 号遇见了童年的伙伴。';
      const cap = u ? `${u.zone} · 与${entryDisplayName(u)}留影` : '成理工程 · 童年奇遇留影';
      await triggerChildhoodPostcard(q, cap);
    }
  });

  function visit(id) {
    if (!Object.hasOwn(spots, id)) return;
    dialog.close(); ctx.setPureView(false);
    closeChildhoodCard();
    if (art?.getStats().eggModal) exitWestGateEgg(false);
    if (art?.getStats().photoEntryId) { art.exitPairPhoto(); chPhotoBar.hidden = true; }
    if (c.mode !== 'walk') switchMode('walk');
    const [, x, z, yaw, pitch, , , year] = spots[id];
    if (year) applyEra(year);
    const atDoor = (id === 'cinema' || id === 'library') && state.fantasy;
    c.teleportTo(atDoor ? 765 : x, atDoor ? -63.5 : z, atDoor ? 0 : yaw);
    c.pitch = c.pitchTarget = atDoor ? -.045 : pitch;
    c._applyWalkCamera();
    nextCheck = 0;
  }

  function fromHash() {
    if (!hashes.includes(location.hash)) return;
    ui.switchView('campus');
    if (location.hash === '#graduation') { leg = 0; moveOn(); evening(true); }
    else visit(location.hash.slice(8));
  }
  window.addEventListener('hashchange', fromHash);

  function options(id) {
    return Object.entries(spots).map(([k, s]) => `<option value="${k}" ${k === id ? 'selected' : ''}>${s[0]}${state.letters[k] ? ' · 有信' : ''}</option>`).join('');
  }
  function toggle(action, title, desc, on) {
    return `<button class="rbSwitch" data-action="${action}" aria-pressed="${on}"><span><b>${title}</b><small>${desc}</small></span><i>${on ? '开' : '关'}</i></button>`;
  }

  function draw() {
    dialog.querySelectorAll('[data-page]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.page === (page === 'photo' ? 'places' : page))));
    $('rbMsg').textContent = '';
    if (page === 'places') {
      body.innerHTML = `<button class="rbEvening" data-action="dusk"><span><b>毕业前的最后一个傍晚</b><small>${dusk ? '回到白天，留在原地' : '从半亩园出发，去西校门道别'}</small></span><strong>${dusk ? '结束' : '出发'} →</strong></button>
      <p>选个地方走走。到达后点画面下方的地名，就能翻看实拍。</p>
      <div class="rbPlaces">${Object.entries(spots).map(([k, s]) => `<button data-go="${k}">${s[0]}<small>${s[7] || ''} ↗</small></button>`).join('')}</div>
      <p>同一个位置，2014 年是老图书馆，2026 年是青年影院。门口有皮卡丘与小火龙守候，试试切换年代。</p>`;
    } else if (page === 'childhood') {
      if (!art) art = makeMemories(ctx, state);
      const seenSet = new Set(state.seen);
      const seenAnimeSet = new Set(state.seenAnime);
      const digiHtml = art.digimonUnits.map(u => {
        const met = seenSet.has(u.id);
        return `<button class="rbDexItem ${met ? 'met' : ''}" data-meet="${u.id}">
          <span class="dex-main"><b>${u.meta.kidName} &amp; ${u.meta.monName}</b><small>${u.meta.crest} · ${u.zone}</small></span>
          <span class="dex-go">${met ? '✓ 已遇' : '前往'} ↗</span>
        </button>`;
      }).join('');
      const pokeHtml = art.pokemonUnits.map(u => {
        const met = seenSet.has(u.id);
        return `<button class="rbDexItem ${met ? 'met' : ''}" data-meet="${u.id}">
          <span class="dex-main"><b>${u.meta.name}${u.meta.hasBall ? ' · 精灵球' : ''}</b><small>${u.zone}</small></span>
          <span class="dex-go">${met ? '✓ 已遇' : '前往'} ↗</span>
        </button>`;
      }).join('');
      const animeHtml = ANIME_CAMEO_LIST.map(a => {
        const met = seenAnimeSet.has(a.id);
        return `<button class="rbDexItem ${met ? 'met' : ''}" data-meet-anime="${a.id}">
          <span class="dex-main"><b>${a.name}</b><small>${a.series} · ${a.place}</small></span>
          <span class="dex-go">${met ? '✓ 已遇' : '前往'} ↗</span>
        </button>`;
      }).join('');
      body.innerHTML = `${toggle('fantasy', '童年奇遇 · 开关', `经典伙伴 ${state.seen.length} / 12 · 动漫彩蛋 ${state.seenAnime.length} / ${ANIME_CAMEO_LIST.length}，关闭立即恢复纯粹写实校园。`, state.fantasy)}
        <div class="rbDexSec"><b>热门动漫主角彩蛋（${ANIME_CAMEO_LIST.length} 位 · 全校漫步与球场实战）</b><div class="rbDexGrid">${animeHtml}</div></div>
        <div class="rbDexSec"><b>数码宝贝搭档（8 组 · 校园分区漫步）</b><div class="rbDexGrid">${digiHtml}</div></div>
        <div class="rbDexSec"><b>神奇宝贝伙伴（4 位 · 标志地标守候）</b><div class="rbDexGrid">${pokeHtml}</div></div>
        <button class="rbEggCard" data-action="westgate-egg">
          <span><b>🌇 隐藏彩蛋 · 西校门毕业全员大合影</b><small>开启童年奇遇并在「毕业前的最后一个傍晚」回到西校门，20 位童年伙伴将列队为你送别。</small></span>
          <strong>去合影 →</strong>
        </button>`;
    } else if (page === 'prefs') {
      body.innerHTML = toggle('fantasy', '童年幻想', '23 位热门动漫主角（含东区篮球场樱木花道与主运动场越前龙马）、8 组初代数码宝贝与 4 位神奇宝贝活跃在校园各处，关闭可恢复纯粹写实校园。', state.fantasy) +
        toggle('sound', '校园原声', '合成的湖水、夏蝉、球场和雨声，随地点与天气变化。', sound.enabled) +
        toggle('coins', '跑酷和收集', '显示金币、跳跃键、图鉴与向导标记，保留以往进度。', coins) +
        `<p>自动步速从散步开始，1.5 秒后正常行走，4 秒后达到 3 倍速。点击摇杆上方的按钮可以锁定步速。</p>
        <div class="rbRow"><button data-action="help">操作说明</button><button data-action="quiet">纯净视角</button><button data-action="quests">校园向导</button></div>`;
    } else if (page === 'mail') {
      body.innerHTML = `<label>把信留在 <select id="rbTo">${options(place)}</select></label>
      <p>${spots[place][5]}</p><textarea id="rbLetter" rows="6" maxlength="1200" placeholder="给那年的自己，或许久未见的人……" aria-label="信件内容"></textarea>
      <div class="rbRow"><button class="rbPrimary" data-action="store">存到本机</button><button data-go="${place}">去这里</button><button data-action="remove" ${state.letters[place] ? '' : 'disabled'}>删除</button></div>
      <p>每个地点一封信。仅保存在当前浏览器，不会发送。共用设备上的其他人也能看到，清除网站数据会删除记录。</p>`;
      $('rbLetter').value = drafts[place] ?? state.letters[place] ?? '';
      $('rbLetter').oninput = e => drafts[place] = e.target.value;
      $('rbTo').onchange = e => { place = e.target.value; draw(); };
    } else if (page === 'garden') {
      body.innerHTML = `<div class="rbRow"><b>操场边的三畦地</b><button data-go="garden">去山顶看看 ↗</button></div>
      <p>这是想象中的毕业菜园。按真实时间生长，三天长成，不会枯萎。换季时也会换上不同的颜色。</p>
      ${state.beds.map((b, i) => `<div class="rbRow rbBed"><b>第${'一二三'[i]}畦</b>${b ? `<span>${crops[b.type]} · ${Date.now() - b.at >= 3 * day ? '已长成' : Date.now() - b.at >= day ? '生长中' : '新芽'}</span><button data-clear="${i}">换种</button>` :
      crops.map((t, j) => `<button data-plant="${i},${j}">${t}</button>`).join('')}</div>`).join('')}
      <label>毕业纪念树 <input id="rbName" maxlength="18" placeholder="写下届别或寝室名" /></label>
      <div class="rbRow"><button data-action="tree" class="rbPrimary">${state.tree ? '更新树牌' : '种下纪念树'}</button><small>${state.tree ? '种于 ' + new Date(state.tree.at).toLocaleDateString() : '树会随时间长大'}</small></div>
      <p>菜园与树牌只存在这个浏览器，不与同屏校友共享。</p>
      <button data-action="gardenMail">给山顶的自己写封信</button>`;
      $('rbName').value = state.tree?.name || '';
    } else {
      const s = spots[place];
      const pi = ui.photoIndex;
      const ids = s[6] ? s[6].split(/\s+/).filter(Boolean) : [];
      const photos = ids.map(id => (pi ? pi.getById(id) : ui.visiblePhotos.find(p => p.id === id))).filter(Boolean);
      const noteText = spotPhotoNotes[place] || '';
      if (!photos.length) {
        body.innerHTML = `<div class="rbRow"><b>${s[0]}</b><small>互动纪念场景</small></div>
          <p>${noteText || '这里为互动纪念场景，暂不附历史实拍。'}</p>
          <h3>${s[5]}</h3>
          <div class="rbRow"><button data-page="garden" class="rbPrimary">去照看三畦地</button><button data-page="mail">${state.letters[place] ? '读信' : '写封信'}</button></div>`;
        return;
      }
      const p = photos[index % photos.length];
      const pTitle = pi ? pi.formatTitle(p) : p.t;
      const pDate = pi ? pi.formatDateLabel(p) : (p.y || '');
      body.innerHTML = `<div class="rbRow"><b>${s[0]}</b>${photos.length > 1 ? `<button data-action="next">换一张　${index % photos.length + 1} / ${photos.length}</button>` : `<small>1 / 1</small>`}</div>
        <img id="rbPhoto" alt="校园实拍"><small id="rbCredit"></small>${noteText ? `<small class="rb-photo-note" style="display:block;color:#7a6c5a;margin-top:4px;line-height:1.45">${noteText}</small>` : ''}<h3>${s[5]}</h3>
        <input id="rbReply" aria-label="明信片寄语" placeholder="写一句话，和眼前的校园一起留念" maxlength="38">
        <div class="rbRow"><button data-action="card" class="rbPrimary">保存今昔明信片</button><button data-page="mail">${state.letters[place] ? '读信' : '写封信'}</button>
        ${place === 'garden' ? '<button data-page="garden">种菜</button>' : ''}</div>`;
      const im = $('rbPhoto'); im.alt = pTitle; im.src = p.fullUrl;
      im.onerror = () => { im.onerror = null; im.src = p.thumbUrl; };
      $('rbCredit').textContent = `${pDate} · ${pTitle}　·　${p.credit || '成理工程时光影集'}`;
      $('rbReply').value = drafts['reply' + place] || '';
      $('rbReply').oninput = e => drafts['reply' + place] = e.target.value;
    }
    body.scrollTop = 0;
  }

  function open(tab = 'places', id = near || place) {
    if (spots[id]) place = id;
    index = 0; page = tab;
    c.keys.clear(); c.joyVec.x = c.joyVec.y = 0; c._resetWalkSprint();
    if (page === 'photo') {
      shot = '';
      try { renderer.render(scene, camera); shot = renderer.domElement.toDataURL('image/jpeg', .91); } catch {}
    }
    draw(); if (!dialog.open) dialog.showModal();
  }

  async function postcard() {
    const img = $('rbPhoto'), caption = $('rbCredit').textContent, line = $('rbReply').value.trim() || spots[place][5];
    const live = new Image(), name = spots[place][0], year = campus.era;
    try {
      live.src = shot; await Promise.all([live.decode(), img.decode()]);
      const card = document.createElement('canvas'); card.width = 1200; card.height = 1600;
      const g = card.getContext('2d');
      g.fillStyle = '#fff9ed'; g.fillRect(0, 0, 1200, 1600); g.fillStyle = '#204b40';
      g.font = 'bold 48px "Songti SC",serif'; g.fillText('回到肖坝路 222 号', 54, 78);
      function fit(pic, y, h) {
        const scale = Math.min(1092 / pic.naturalWidth, h / pic.naturalHeight), w = scale * pic.naturalWidth, hh = scale * pic.naturalHeight;
        g.drawImage(pic, 600 - w / 2, y + (h - hh) / 2, w, hh);
      }
      fit(live, 110, 490); g.font = '25px sans-serif'; g.fillText(name + ' · ' + year + ' 校园模型', 54, 639);
      fit(img, 674, 605); g.fillText(caption, 54, 1322, 1092);
      g.font = '42px "Kaiti SC",serif'; const chars = Array.from(line);
      for (let i = 0; i < chars.length; i += 24) g.fillText(chars.slice(i, i + 24).join(''), 54, 1415 + i / 24 * 60, 1092);
      g.font = '24px sans-serif'; g.fillText('成理工程 · 返校手记', 54, 1550);
      const a = document.createElement('a'); a.download = name + '-今昔明信片.png'; a.href = card.toDataURL(); a.click();
      $('rbMsg').textContent = '明信片已生成，请查看浏览器下载。';
    } catch { $('rbMsg').textContent = '画面尚未加载完成，请收起照片后再试。'; }
  }

  dialog.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const { page: tab, action, go, meet, meetAnime, plant, clear } = b.dataset;
    if (tab) { page = tab; draw(); return; }
    if (go) { visit(go); return; }
    if (meet) { teleportToEntry(meet); return; }
    if (meetAnime) { await teleportToAnime(meetAnime); return; }
    if (plant) {
      const [i, type] = plant.split(',').map(Number); state.beds[i] = { type, at: Date.now() };
      art?.refresh(); draw(); save('种好了。到山顶看看新芽吧。'); return;
    }
    if (clear !== undefined) {
      if (!confirm('要移除这畦作物，重新选择种子吗？')) return;
      state.beds[Number(clear)] = null; art?.refresh(); draw(); save('已经腾出一畦地。'); return;
    }
    switch (action) {
      case 'close': dialog.close(); break;
      case 'gardenMail': open('mail', 'garden'); break;
      case 'dusk': if (dusk) { evening(false); dialog.close(); } else { leg = 0; moveOn(); evening(true); } break;
      case 'westgate-egg': enterWestGateEgg('wide'); break;
      case 'tree': {
        const name = $('rbName').value.trim();
        if (!name) { $('rbMsg').textContent = '请先给纪念树写个名字。'; return; }
        state.tree = { name, at: state.tree?.at || Date.now() }; art?.refresh(); draw(); save('树牌已挂好。'); break;
      }
      case 'store': {
        const v = $('rbLetter').value.trim(); if (!v) { $('rbMsg').textContent = '请先写下想说的话。'; return; }
        state.letters[place] = v; draw(); save('信已留在' + spots[place][0] + '。'); break;
      }
      case 'remove': if (confirm('删除这个地点的信件？')) { delete state.letters[place]; delete drafts[place]; draw(); save('这封信已删除。'); } break;
      case 'card': await postcard(); break;
      case 'next': index++; draw(); break;
      case 'fantasy':
        state.fantasyChoice = state.fantasy = !state.fantasy;
        ctx.setAnimeEnabled?.(state.fantasy);
        if (!state.fantasy) {
          closeChildhoodCard();
          chPill.hidden = true;
          chPhotoBar.hidden = true;
        }
        draw();
        save(state.fantasy ? '已开启童年奇遇，去和校园里的伙伴打个招呼吧。' : '已收起童年伙伴，恢复纯粹写实校园。');
        break;
      case 'sound': try { await sound.toggle(); draw(); } catch { $('rbMsg').textContent = '浏览器暂时无法开启原声。'; } break;
      case 'coins': toggleCoins(!coins); draw(); break;
      case 'help': dialog.close(); $('walkNoticeBtn').click(); break;
      case 'quiet': dialog.close(); ctx.setPureView(true); break;
      case 'quests': dialog.close(); $('walkQuestQuickBtn').click(); break;
    }
  });

  dialog.addEventListener('close', () => { if (dialog.open) return; shot = ''; body.replaceChildren(); });
  $('returnBtn').onclick = () => open();
  here.onclick = () => open(near === 'garden' ? 'garden' : 'photo', near);

  function update(active, t, season, pure) {
    if (!active && paused) return;
    if (!active) {
      if (art?.getStats().eggModal) exitWestGateEgg(false);
      if (art?.getStats().photoEntryId) art.exitPairPhoto();
      document.body.classList.remove('childhood-photo-locked');
      if (dusk) evening(false);
      paused = true; if (art) art.root.visible = false;
      markerRoot.visible = true; here.hidden = true;
      chPill.hidden = true; closeChildhoodCard(); chPhotoBar.hidden = true;
      sound.stop();
      for (const g of guideSystem.guides) g.badge.visible = g.ring.visible = true;
      return;
    }
    paused = false;
    if (!art) art = makeMemories(ctx, state);
    art.root.visible = true;
    const show = coins && !pure;
    if (!mounted || markerRoot.visible !== show) {
      mounted = true; markerRoot.visible = show;
      for (const g of guideSystem.guides) g.badge.visible = g.ring.visible = show;
    }
    art.update(t, season, dusk);

    if (t < nextCheck && lastSeason === season) return;
    nextCheck = t + .17; lastSeason = season;

    const { x, z } = c.walkPos;
    let distance = Infinity; near = '';
    for (const [id, s] of Object.entries(spots)) {
      if (s[7] && s[7] !== campus.era) continue;
      const d = Math.hypot(x - s[1], z - s[2]);
      const r = id === 'garden' ? 10 : id === 'home' ? 16 : id === 'shop' ? 8 : id === 'library' || id === 'cinema' ? 28 : id === 'track' ? 36 : 22;
      if (d < r && d < distance) { near = id; distance = d; }
    }
    sound.update(x, z, season);

    const locked = art.isCameraLocked();
    document.body.classList.toggle('childhood-photo-locked', locked);
    const uiBlocked = pure || dialog.open || !!ui.activePanel || !!c.orbit;
    nearbyState = art.getNearbyChildhood();

    // 自动记录自然遇见的伙伴与动漫彩蛋
    if (nearbyState.entry && nearbyState.dist < 5.6) markSeen(nearbyState.entry.id);
    const acInst = state.fantasy ? ctx.getAnimeCameos?.() : null;
    const nearbyAnime = (!nearbyState.entry && !nearbyState.nearEgg && !nearbyState.following && acInst)
      ? acInst.getNearbyActor(x, z, 5.2) : null;
    if (nearbyAnime) markAnimeSeen(nearbyAnime.def.id);

    story.hidden = !dusk || uiBlocked || locked;
    here.hidden = !near || uiBlocked || coins || locked;
    if (near) {
      const text = spots[near][0] + ' · ' + (near === 'garden' ? '种菜' : state.letters[near] ? '有信' : '看照片');
      if (here.textContent !== text) here.textContent = text;
    }

    // 童年奇遇胶囊与卡片防遮挡联动
    if (uiBlocked || locked) {
      chPill.hidden = true;
      if (uiBlocked) closeChildhoodCard();
    } else if (nearbyState.nearEgg) {
      chPill.textContent = '🌇 西校门全员列队 · 点击合影';
      chPill.classList.toggle('raised', !here.hidden);
      chPill.hidden = false;
    } else if (nearbyState.entry) {
      const nm = entryDisplayName(nearbyState.entry);
      const isFol = nearbyState.following === nearbyState.entry;
      chPill.textContent = isFol ? `✨ ${nm} 正陪你逛校园 · 互动` : `✨ 遇见了 ${nm} · 打个招呼`;
      chPill.classList.toggle('raised', !here.hidden);
      chPill.hidden = false;
    } else if (nearbyState.following) {
      chPill.textContent = `🚶 ${entryDisplayName(nearbyState.following)} 正在同行 · 点此道别`;
      chPill.classList.toggle('raised', !here.hidden);
      chPill.hidden = false;
    } else if (nearbyAnime) {
      chPill.textContent = `✨ 偶遇 ${nearbyAnime.def.name}（${nearbyAnime.def.series}）`;
      chPill.classList.toggle('raised', !here.hidden);
      chPill.hidden = false;
    } else {
      chPill.hidden = true;
      if (activeCardEntry) closeChildhoodCard();
    }

    if (locked && !pure && !dialog.open) {
      if (chPhotoBar.hidden) renderPhotoBar();
    } else if (!locked && !chPhotoBar.hidden) {
      chPhotoBar.hidden = true;
    }
  }

  return {
    update,
    dialog,
    visit,
    open,
    get coins() { return coins; },
    get dusk() { return dusk; },
    resetDusk,
    hashes,
    fromHash,
    isCameraLocked: () => !!(art && art.isCameraLocked()),
    setFantasy: (on) => {
      state.fantasyChoice = state.fantasy = !!on;
      ctx.setAnimeEnabled?.(state.fantasy);
      if (!state.fantasy) {
        closeChildhoodCard(); chPill.hidden = true; chPhotoBar.hidden = true;
        if (art?.getStats().eggModal) exitWestGateEgg(false);
        if (art?.getStats().photoEntryId) art.exitPairPhoto();
      }
      save();
      return state.fantasy;
    },
    teleportToEntry,
    teleportToAnime,
    enterWestGateEgg,
    exitWestGateEgg,
    openCardFor: (id) => {
      if (!art) art = makeMemories(ctx, state);
      const u = art.allEntries.find(e => e.id === id);
      if (u) renderChildhoodCard(u);
      return !!u;
    },
    startFollowing: (id) => { if (!art) art = makeMemories(ctx, state); return !!art.startFollowing(id); },
    stopFollowing: () => (art ? !!art.stopFollowing() : false),
    startPairPhoto: (id) => {
      if (!art) art = makeMemories(ctx, state);
      closeChildhoodCard();
      const u = art.startPairPhoto(id);
      if (u) renderPhotoBar();
      return !!u;
    },
    exitPairPhoto: () => { const ok = art ? art.exitPairPhoto() : false; chPhotoBar.hidden = true; return ok; },
    getChildhoodState: () => ({
      fantasy: state.fantasy,
      seenCount: state.seen.length,
      seen: state.seen.slice(),
      seenAnimeCount: state.seenAnime.length,
      seenAnime: state.seenAnime.slice(),
      stats: art ? art.getStats() : { builtDigimon: 0, builtPokemon: 0, totalEntries: 12, followingId: null, photoEntryId: null, eggActive: false, eggModal: false },
    }),
  };
}
