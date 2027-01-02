// 成理工程 · 南坡夜市与东门巷跑酷金币消费闭环（v49）
// 8 款地道乐山/成理校友记忆美食：消耗跑酷金币直买或走到摊位前下单，自动挂载 0 纹理 3D 外卖袋/冰粉杯/烤串盒到漫步主角右手。
import * as THREE from 'three';

const SHOP_STORAGE_KEY = 'cdutetc_snack_shop_v49';

export const SNACK_ZONES = [
  {
    id: 'nanpo',
    name: '南坡夜市小吃街',
    shortName: '逛南坡小吃摊',
    x: 536,
    z: 215,
    radius: 56,
    tpXZ: [534, 224],
    tpYaw: 0.18,
    eraHint: '2014 昔日夜市最热闹，2026 也可逛',
  },
  {
    id: 'east_alley',
    name: '东门巷特色街铺',
    shortName: '逛东门巷商铺',
    x: 1012,
    z: 26,
    radius: 48,
    tpXZ: [1004, 26],
    tpYaw: 1.48,
    eraHint: '东校门外下坡学院街两排老铺',
  },
];

export const SNACK_MENU = [
  {
    id: 'potato_wolf',
    zone: 'nanpo',
    zoneLabel: '南坡夜市',
    name: '糖醋麻辣狼牙土豆',
    price: 6,
    icon: '🍟',
    propType: 'box',
    palette: { body: 0xd94832, accent: 0xf4c44e, food: 0xe69f38 },
    memory: '下晚自习顺好汉坡一路走下来，折耳根加酸甜麻辣汁，五块钱捧一盒边走边吃。',
    handText: '正端着一盒糖醋麻辣狼牙土豆',
  },
  {
    id: 'ice_jelly',
    zone: 'nanpo',
    zoneLabel: '南坡夜市',
    name: '手工红糖冰粉凉虾',
    price: 6,
    icon: '🍧',
    propType: 'cup',
    palette: { body: 0xf5e9d4, accent: 0x8b3a22, straw: 0xd94832 },
    memory: '盛夏爬完好汉坡浑身冒汗，山楂碎、小汤圆加红糖冰沙，一口降暑。',
    handText: '正拎着一杯手工红糖冰粉凉虾',
  },
  {
    id: 'grilled_shaopi',
    zone: 'nanpo',
    zoneLabel: '南坡夜市',
    name: '脆皮烤苕皮折耳根',
    price: 8,
    icon: '🍢',
    propType: 'box',
    palette: { body: 0xe6dfd3, accent: 0xc44926, food: 0x9c3f21 },
    memory: '碳火烤到起泡卷进酸萝卜和折耳根，是 2011–2014 届南坡夜宵的灵魂味。',
    handText: '正拿着一份脆皮烤苕皮',
  },
  {
    id: 'milk_tea',
    zone: 'east_alley',
    zoneLabel: '东门巷',
    name: '东门巷招牌珍珠奶茶',
    price: 8,
    icon: '🧋',
    propType: 'cup',
    palette: { body: 0xd9b38c, accent: 0x3b261d, straw: 0x244f45 },
    memory: '去完主运动场打球，顺东校门下坡买一杯大杯半糖热奶茶回宿舍。',
    handText: '正捧着一杯东门巷珍珠奶茶',
  },
  {
    id: 'tofu_pudding',
    zone: 'nanpo',
    zoneLabel: '南坡夜市',
    name: '乐山酥肉豆腐脑',
    price: 10,
    icon: '🥣',
    propType: 'bag',
    palette: { body: 0xf4e4c1, accent: 0xc84b31, handle: 0x8c2f1b },
    memory: '早八前在坡脚打包一份酥肉夹粉蒸牛肉豆腐脑，热气腾腾提上山。',
    handText: '正拎着一份乐山酥肉豆腐脑外带',
  },
  {
    id: 'bobo_chicken',
    zone: 'nanpo',
    zoneLabel: '南坡夜市',
    name: '乐山红油冷锅钵钵鸡',
    price: 12,
    icon: '🍗',
    propType: 'box',
    palette: { body: 0xb83024, accent: 0xf2d184, food: 0xd65b28 },
    memory: '红油芝麻香透半条南坡，鸡爪郡肝土豆片一把抓，回宿舍分着吃最香。',
    handText: '正捧着一碗乐山冷锅钵钵鸡',
  },
  {
    id: 'qiaojiao_beef',
    zone: 'east_alley',
    zoneLabel: '东门巷',
    name: '跷脚牛肉暖汤外带',
    price: 18,
    icon: '🍲',
    propType: 'bag',
    palette: { body: 0xefe9de, accent: 0x1b3e66, handle: 0x1b3e66 },
    memory: '雨夜或乐山冬晚最念这口清鲜牛杂汤，配干海椒面能喝到额头微微出汗。',
    handText: '正拎着跷脚牛肉暖汤外卖袋',
  },
  {
    id: 'sweet_duck',
    zone: 'east_alley',
    zoneLabel: '东门巷',
    name: '乐山老字号甜皮鸭',
    price: 22,
    icon: '🦆',
    propType: 'bag',
    palette: { body: 0xdf9e4b, accent: 0xa62a21, handle: 0x6b1d17 },
    memory: '放假回家或同学聚餐必斩半只油亮卤甜皮鸭，油纸袋一拎就是地道乐山味。',
    handText: '正拎着油亮乐山甜皮鸭礼袋',
  },
];

export const SNACK_MAP = new Map(SNACK_MENU.map((it) => [it.id, it]));

// 0 新增纹理的轻量 3D 手持道具构建器（挂于 WalkAvatar 右手末端，仅 40~64 三角面）
let sharedPropGeos = null;
function getPropGeos() {
  if (sharedPropGeos) return sharedPropGeos;
  sharedPropGeos = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 0.78, 1, 10),
    cylThin: new THREE.CylinderGeometry(1, 1, 1, 8),
    torus: new THREE.TorusGeometry(0.068, 0.011, 6, 12, Math.PI),
  };
  return sharedPropGeos;
}

export function buildHeldSnackMesh(item) {
  const g = new THREE.Group();
  g.name = 'heldSnackProp_' + item.id;
  const geos = getPropGeos();
  const pal = item.palette || {};
  const mBody = new THREE.MeshStandardMaterial({ color: pal.body || 0xf2e4cc, roughness: 0.72 });
  const mAcc = new THREE.MeshStandardMaterial({ color: pal.accent || 0xc44926, roughness: 0.68 });

  if (item.propType === 'cup') {
    // 透明感杯身 + 顶部封口盖 + 斜插吸管
    const cup = new THREE.Mesh(geos.cyl, mBody);
    cup.scale.set(0.056, 0.165, 0.056);
    cup.position.set(0, -0.05, 0.045);
    g.add(cup);

    const lid = new THREE.Mesh(geos.cylThin, mAcc);
    lid.scale.set(0.061, 0.018, 0.061);
    lid.position.set(0, 0.036, 0.045);
    g.add(lid);

    const mStraw = new THREE.MeshStandardMaterial({ color: pal.straw || 0xd94832, roughness: 0.5 });
    const straw = new THREE.Mesh(geos.cylThin, mStraw);
    straw.scale.set(0.008, 0.095, 0.008);
    straw.position.set(0.012, 0.072, 0.052);
    straw.rotation.z = -0.22;
    g.add(straw);
  } else if (item.propType === 'box') {
    // 小吃纸盒/红油碗 + 竹签/食材点缀
    const tray = new THREE.Mesh(geos.box, mBody);
    tray.scale.set(0.16, 0.078, 0.13);
    tray.position.set(0, -0.035, 0.075);
    g.add(tray);

    const mFood = new THREE.MeshStandardMaterial({ color: pal.food || 0xd97d2b, roughness: 0.76 });
    const food = new THREE.Mesh(geos.box, mFood);
    food.scale.set(0.135, 0.036, 0.105);
    food.position.set(0, 0.012, 0.075);
    g.add(food);

    // 2 根斜插竹签
    for (const s of [-1, 1]) {
      const stick = new THREE.Mesh(geos.cylThin, mAcc);
      stick.scale.set(0.005, 0.13, 0.005);
      stick.position.set(s * 0.032, 0.055, 0.082);
      stick.rotation.z = s * -0.28;
      g.add(stick);
    }
  } else {
    // 乐山经典手拎外卖袋（半圆提手 + 袋身 + 红色腰贴）
    const mHandle = new THREE.MeshStandardMaterial({ color: pal.handle || 0x8c2f1b, roughness: 0.75 });
    const handle = new THREE.Mesh(geos.torus, mHandle);
    handle.position.set(0, -0.075, 0.01);
    handle.rotation.y = Math.PI * 0.5;
    g.add(handle);

    const bag = new THREE.Mesh(geos.box, mBody);
    bag.scale.set(0.13, 0.22, 0.20);
    bag.position.set(0, -0.185, 0.01);
    g.add(bag);

    const stripe = new THREE.Mesh(geos.box, mAcc);
    stripe.scale.set(0.136, 0.048, 0.204);
    stripe.position.set(0, -0.165, 0.01);
    g.add(stripe);
  }
  return g;
}

export function createSnackShopSystem(ctx) {
  const {
    parkourSystem,
    walkAvatar,
    camCtrl,
    switchMode,
    applyEra,
    soundscape,
    onStatusHint,
  } = ctx;

  function loadState() {
    const fallback = { tasted: {}, totalSpent: 0, totalOrders: 0, equippedId: null };
    try {
      const raw = localStorage.getItem(SHOP_STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fallback;
      const tasted = {};
      if (parsed.tasted && typeof parsed.tasted === 'object') {
        for (const [k, v] of Object.entries(parsed.tasted)) {
          if (SNACK_MAP.has(k) && Number(v) > 0) tasted[k] = Number(v);
        }
      }
      const eq = parsed.equippedId && SNACK_MAP.has(parsed.equippedId) ? parsed.equippedId : null;
      return {
        tasted,
        totalSpent: Math.max(0, Number(parsed.totalSpent) || 0),
        totalOrders: Math.max(0, Number(parsed.totalOrders) || 0),
        equippedId: eq,
      };
    } catch (_) {
      return fallback;
    }
  }

  const state = loadState();
  let activeZone = null;
  let modalEl = null;
  let modalOpen = false;
  let filterZone = 'all';

  function saveState() {
    try {
      localStorage.setItem(SHOP_STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
    ));
  }

  function applyEquippedProp() {
    if (!walkAvatar || typeof walkAvatar.setHeldProp !== 'function') return;
    if (!state.equippedId) {
      walkAvatar.clearHeldProp();
      return;
    }
    const item = SNACK_MAP.get(state.equippedId);
    if (!item) {
      walkAvatar.clearHeldProp();
      return;
    }
    walkAvatar.setHeldProp(item.id, () => buildHeldSnackMesh(item));
  }

  // 启动时恢复上次手拎的美食
  if (state.equippedId) applyEquippedProp();

  function getCoins() {
    return parkourSystem ? parkourSystem.getHudStats().coins : 0;
  }

  function buyItem(itemId) {
    const item = SNACK_MAP.get(itemId);
    if (!item || !parkourSystem) return { ok: false, reason: 'invalid_item' };
    const coins = getCoins();
    if (coins < item.price) {
      if (onStatusHint) onStatusHint(`金币还差 ${item.price - coins} 枚，去校道跑酷捡金币或领取校友迎新餐券吧！`);
      return { ok: false, reason: 'insufficient_coins', needed: item.price - coins };
    }
    const spent = parkourSystem.spendCoins(item.price);
    if (!spent) return { ok: false, reason: 'spend_failed' };

    state.tasted[item.id] = (state.tasted[item.id] || 0) + 1;
    state.totalSpent += item.price;
    state.totalOrders += 1;
    state.equippedId = item.id;
    saveState();
    applyEquippedProp();
    if (soundscape && typeof soundscape.playChime === 'function') soundscape.playChime('buy');
    if (onStatusHint) onStatusHint(`${item.icon} 买好「${item.name}」啦！${item.handText}（漫步态可见手拎 3D 道具）`);
    if (modalOpen) renderModal();
    return { ok: true, item, coinsLeft: getCoins(), tastedCount: Object.keys(state.tasted).length };
  }

  function equipItem(itemId) {
    if (!itemId) {
      state.equippedId = null;
      saveState();
      applyEquippedProp();
      if (onStatusHint) onStatusHint('已收起手拎美食，轻装漫步校园');
      if (modalOpen) renderModal();
      return true;
    }
    const item = SNACK_MAP.get(itemId);
    if (!item || !state.tasted[item.id]) return false;
    state.equippedId = item.id;
    saveState();
    applyEquippedProp();
    if (onStatusHint) onStatusHint(`${item.icon} ${item.handText}`);
    if (modalOpen) renderModal();
    return true;
  }

  function claimVoucher() {
    if (!parkourSystem || typeof parkourSystem.claimWelcomeVoucher !== 'function') return false;
    const ok = parkourSystem.claimWelcomeVoucher(10);
    if (ok) {
      if (soundscape && typeof soundscape.playChime === 'function') soundscape.playChime('voucher');
      if (onStatusHint) onStatusHint('🎁 已领取 10 枚校友迎新餐券金币，快去买份狼牙土豆或红糖冰粉吧！');
      if (modalOpen) renderModal();
    }
    return ok;
  }

  function teleportToZone(zoneId) {
    const z = SNACK_ZONES.find((it) => it.id === zoneId) || SNACK_ZONES[0];
    closeModal();
    if (zoneId === 'nanpo' && applyEra) applyEra('2014');
    if (switchMode) switchMode('walk');
    if (camCtrl && typeof camCtrl.teleportTo === 'function') {
      camCtrl.teleportTo(z.tpXZ[0], z.tpXZ[1], z.tpYaw);
    }
    if (onStatusHint) onStatusHint(`已来到${z.name}！${z.eraHint}`);
  }

  function ensureModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement('div');
    modalEl.id = 'snackShopModal';
    modalEl.className = 'snack-modal-mask hidden';
    modalEl.setAttribute('aria-hidden', 'true');
    modalEl.innerHTML = `<div class="snack-dialog" role="dialog" aria-label="南坡夜市与东门巷小吃铺"></div>`;
    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) closeModal();
    });
    document.body.appendChild(modalEl);
    return modalEl;
  }

  function renderModal() {
    const wrap = ensureModal();
    const dlg = wrap.querySelector('.snack-dialog');
    const coins = getCoins();
    const tastedCount = Object.keys(state.tasted).length;
    const canVoucher = parkourSystem && typeof parkourSystem.hasClaimedWelcomeVoucher === 'function'
      && !parkourSystem.hasClaimedWelcomeVoucher();
    const curItem = state.equippedId ? SNACK_MAP.get(state.equippedId) : null;
    const list = filterZone === 'all' ? SNACK_MENU : SNACK_MENU.filter((it) => it.zone === filterZone);

    dlg.innerHTML = `
      <div class="snack-head">
        <div>
          <h3>🍢 南坡夜市 · 东门巷小吃铺</h3>
          <p class="snack-sub">用校道跑酷金币打卡地道乐山记忆美食，买完直接拎在手里逛母校</p>
        </div>
        <button type="button" class="snack-close" data-snack-close aria-label="关闭小吃铺">×</button>
      </div>
      <div class="snack-wallet">
        <div class="snack-wallet-stats">
          <span class="snack-coin-pill">🪙 当前金币 <strong id="snackCoinBal">${coins}</strong></span>
          <span class="snack-progress-pill">😋 已尝 <strong>${tastedCount}/${SNACK_MENU.length}</strong> 种</span>
          ${curItem ? `<span class="snack-hand-pill">${curItem.icon} 手拎：${escapeHtml(curItem.name)} <button type="button" class="snack-unequip-btn" data-snack-unequip>收起</button></span>` : '<span class="snack-hand-pill muted">👋 当前空手漫步</span>'}
        </div>
        <div class="snack-wallet-acts">
          ${canVoucher ? '<button type="button" class="snack-voucher-btn" data-snack-voucher>🎁 领 10 枚迎新餐券</button>' : ''}
          <button type="button" class="snack-tp-btn" data-snack-tp="nanpo">🏮 去南坡摊位</button>
          <button type="button" class="snack-tp-btn" data-snack-tp="east_alley">🛍 去东门巷</button>
        </div>
      </div>
      <div class="snack-tabs" role="tablist">
        <button type="button" class="snack-tab ${filterZone === 'all' ? 'active' : ''}" data-snack-filter="all">全部 (${SNACK_MENU.length})</button>
        <button type="button" class="snack-tab ${filterZone === 'nanpo' ? 'active' : ''}" data-snack-filter="nanpo">🏮 南坡夜市 (5)</button>
        <button type="button" class="snack-tab ${filterZone === 'east_alley' ? 'active' : ''}" data-snack-filter="east_alley">🛍 东门巷 (3)</button>
      </div>
      <div class="snack-grid">
        ${list.map((it) => {
          const ownedCnt = state.tasted[it.id] || 0;
          const isEq = state.equippedId === it.id;
          const affordable = coins >= it.price;
          return `
            <article class="snack-card ${isEq ? 'equipped' : ''}">
              <div class="snack-card-top">
                <span class="snack-ico">${it.icon}</span>
                <div class="snack-card-title">
                  <strong>${escapeHtml(it.name)}</strong>
                  <small>${escapeHtml(it.zoneLabel)}${ownedCnt ? ` · 已尝 ${ownedCnt} 次` : ''}</small>
                </div>
                <span class="snack-price">🪙 ${it.price}</span>
              </div>
              <p class="snack-mem">${escapeHtml(it.memory)}</p>
              <div class="snack-card-acts">
                <button type="button" class="snack-buy-btn ${affordable ? '' : 'lacking'}" data-snack-buy="${it.id}">${affordable ? '下单手拎' : `差 ${it.price - coins} 金币`}</button>
                ${ownedCnt > 0 && !isEq ? `<button type="button" class="snack-equip-btn" data-snack-equip="${it.id}">重新拎起</button>` : ''}
                ${isEq ? '<span class="snack-eq-tag">✓ 正拎在手里</span>' : ''}
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;

    dlg.querySelector('[data-snack-close]').onclick = closeModal;
    const unEq = dlg.querySelector('[data-snack-unequip]');
    if (unEq) unEq.onclick = () => equipItem(null);
    const vBtn = dlg.querySelector('[data-snack-voucher]');
    if (vBtn) vBtn.onclick = () => claimVoucher();
    dlg.querySelectorAll('[data-snack-tp]').forEach((b) => {
      b.onclick = () => teleportToZone(b.dataset.snackTp);
    });
    dlg.querySelectorAll('[data-snack-filter]').forEach((b) => {
      b.onclick = () => {
        filterZone = b.dataset.snackFilter || 'all';
        renderModal();
      };
    });
    dlg.querySelectorAll('[data-snack-buy]').forEach((b) => {
      b.onclick = () => buyItem(b.dataset.snackBuy);
    });
    dlg.querySelectorAll('[data-snack-equip]').forEach((b) => {
      b.onclick = () => equipItem(b.dataset.snackEquip);
    });
  }

  function openModal(initialZone) {
    if (initialZone && ['all', 'nanpo', 'east_alley'].includes(initialZone)) {
      filterZone = initialZone;
    } else if (activeZone) {
      filterZone = activeZone.id;
    }
    modalOpen = true;
    const wrap = ensureModal();
    renderModal();
    wrap.classList.remove('hidden');
    wrap.setAttribute('aria-hidden', 'false');
  }

  function closeModal() {
    modalOpen = false;
    if (modalEl) {
      modalEl.classList.add('hidden');
      modalEl.setAttribute('aria-hidden', 'true');
    }
  }

  function updateProximity(x, z, isWalking, pureViewActive) {
    const pill = document.getElementById('snackNearPill');
    const txt = document.getElementById('snackNearText');
    let found = null;
    if (isWalking && !pureViewActive) {
      for (const zn of SNACK_ZONES) {
        if (Math.hypot(x - zn.x, z - zn.z) <= zn.radius) {
          found = zn;
          break;
        }
      }
    }
    activeZone = found;
    if (pill) {
      pill.classList.toggle('hidden', !found);
      if (found && txt) txt.textContent = found.shortName;
    }
  }

  return {
    openModal,
    closeModal,
    buyItem,
    equipItem,
    claimVoucher,
    teleportToZone,
    updateProximity,
    reapplyProp: applyEquippedProp,
    getState: () => ({
      coins: getCoins(),
      tastedCount: Object.keys(state.tasted).length,
      totalMenu: SNACK_MENU.length,
      totalSpent: state.totalSpent,
      totalOrders: state.totalOrders,
      equippedId: state.equippedId,
      activeZoneId: activeZone ? activeZone.id : null,
      modalOpen,
    }),
  };
}
