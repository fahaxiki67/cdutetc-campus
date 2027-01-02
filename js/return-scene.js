// 成理工程 · 返校手记与童年奇遇 3D 场景引擎（v42）
// 保留原南坡橘猫/沫若湖大黄狗/早点铺/山顶菜园/毕业傍晚光影；
// 全面升级为 8 组精雕初代数码宝贝搭档 + 4 位精雕初代神奇宝贝与精灵球 + 短同行/并肩合影/西校门全员大合影彩蛋（严格 0 新增 WebGL 纹理、按需惰性构建单例复用）
import { wanderers } from './companions.js?v=49';
import * as T from 'three';
import { makePerson } from './people.js?v=49';
import { DIGIMON_PAIRS, buildDigimonPair } from './digimon-cast.js?v=49';
import { POKEMON_LANDMARKS, buildPokemonSculpt, buildPokeballSculpt } from './pokemon-cast.js?v=49';

// 西校门前开阔广场全员 20 位 + 精灵球列队参数（已实测 0 建筑/0 步行/0 水体碰撞）
// 西校门门楼中心 (12, -31), rot = -0.55；列队面向西南 (normal = (-0.5227, 0.8525))，背后正对红褐西校门
const WGATE_ROT = -0.55;
const WGATE_TX = Math.cos(WGATE_ROT);  // +0.8525
const WGATE_TZ = -Math.sin(WGATE_ROT); // +0.5227
const WGATE_NX = Math.sin(WGATE_ROT);  // -0.5227 (朝向镜头方向)
const WGATE_NZ = Math.cos(WGATE_ROT);  // +0.8525
const WGATE_CX = 6.9;
const WGATE_CZ = -25.1;
// 人物面向镜头方向 +Z 需旋转的 Y 偏航角 = atan2(WGATE_NX, WGATE_NZ) = -0.55
const WGATE_FACE_YAW = Math.atan2(WGATE_NX, WGATE_NZ);

const EGG_DIGIMON_ORDER = [
  'pair_matt', 'pair_izzy', 'pair_sora', 'pair_tai',
  'pair_mimi', 'pair_joe',  'pair_tk',   'pair_kari',
];

export function makeMemories(ctx, state) {
  const { worldRoot, camCtrl: c, campus, camera } = ctx;
  const root = new T.Group();
  root.name = 'returnMemories';
  worldRoot.add(root);

  const shapes = [new T.BoxGeometry(), new T.SphereGeometry(.5, 10, 7), new T.ConeGeometry(.5, 1, 8)];
  const mat = new T.MeshStandardMaterial({ roughness: .84 });
  const dummy = new T.Object3D(), color = new T.Color();
  const anchors = [];

  function group(parent, x = 0, y = 0, z = 0) {
    const g = new T.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }
  function batch(parent, build) {
    const parts = [[], [], []];
    function part(kind) {
      return (hex, x, y, z, w, h, d, rz = 0, rx = 0, ry = 0) => {
        dummy.position.set(x, y, z); dummy.scale.set(w, h, d);
        dummy.rotation.set(rx, ry, rz); dummy.updateMatrix();
        parts[kind].push([dummy.matrix.clone(), hex]);
      };
    }
    build(part(0), part(1), part(2));
    parts.forEach((list, k) => {
      if (!list.length) return;
      const mesh = new T.InstancedMesh(shapes[k], mat, list.length);
      list.forEach(([m, h], i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, color.set(h)); });
      mesh.receiveShadow = true;
      parent.add(mesh);
    });
  }

  const floor = (x, z) => c.getWalkSurfaceY(x, z);
  function site(x, z, yaw, build, condition = () => true, radius = 46) {
    const item = { x, z, yaw, build, condition, radius };
    anchors.push(item);
    return item;
  }
  function clear(g) {
    g.traverse(o => {
      if (o.isInstancedMesh) o.dispose();
      if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); }
    });
    g.clear();
  }

  const cream = 0xfff1cc, ink = 0x312737, leaf = 0x468141;
  // 写实校园小动物：南坡橘猫 & 沫若湖大黄狗（保留 v40 原汁原味）
  function animal(g, fur, kind) {
    const dog = kind === 'dog';
    const head = group(g, 0, .55, .13);
    batch(g, (box, ball) => {
      ball(fur, 0, .27, 0, .52, .5, .52);
      ball(cream, 0, .255, .135, .37, .38, .32);
      for (const i of [-1, 1]) {
        ball(fur, i * .23, .24, .045, .15, .25, .18, i * .4);
        ball(cream, i * .15, .09, .17, .21, .17, .24);
      }
      ball(fur, .24, .31, -.19, .14, .46, .14, -.57);
      ball(cream, .36, .51, -.19, .145, .156, .145);
    });
    batch(head, (box, ball, cone) => {
      ball(fur, 0, 0, 0, .66, .55, .56);
      for (const i of [-1, 1]) {
        if (dog) ball(0x875333, i * .30, .05, -.02, .19, .38, .25, .22 * i);
        else {
          cone(fur, .205 * i, .241, 0, .23, .28, .21, -i * .35);
          cone(0xeb9870, .20 * i, .237, .044, .13, .175, .16, -i * .35);
        }
        ball(ink, .128 * i, .006, .263, .067, .092, .047);
        ball(0xffffff, .128 * i - .007, .027, .287, .022, .024, .014);
        ball(0xec906b, i * .198, -.055, .22, .093, .04, .03);
        ball(cream, .05 * i, -.082, .249, .15, .112, .09);
      }
      ball(ink, 0, -.05, .30, .056, .042, .035);
    });
    return t => { head.rotation.set(.046 * Math.sin(t * 2), .23 * Math.sin(t * .8), .072 * Math.cos(t * 1.4)); };
  }

  function pet(x, z, yaw, coat, kind) {
    site(x, z, yaw, g => {
      const nod = animal(g, coat, kind);
      let last = 0;
      return (t, season) => {
        const dt = Math.min(.08, t - last); last = t;
        const dx = c.walkPos.x - x, dz = c.walkPos.z - z;
        const d = Math.hypot(dx, dz), rain = season === 'storm';
        const reach = !rain && d < 6 ? Math.min(1.35, Math.max(0, d - 1.3)) : 0;
        let tx = x + dx * reach / (d || 1), tz = z + dz * reach / (d || 1);
        if (rain && kind === 'cat') { tx = x - 1.18; tz = z - .24; }
        if (ctx.campus.blocksWalk(tx, tz) || ctx.campus.roadHeightAt(tx, tz) != null) { tx = x; tz = z; }
        const moving = Math.hypot(tx - g.position.x, tz - g.position.z) > .06;
        g.position.x += (tx - g.position.x) * dt * 3;
        g.position.z += (tz - g.position.z) * dt * 3;
        g.position.y = floor(g.position.x, g.position.z) + (moving ? .038 * Math.abs(Math.sin(9 * t)) : 0);
        const a = d < 6 ? Math.atan2(dx, dz) : yaw;
        g.rotation.y += Math.atan2(Math.sin(a - g.rotation.y), Math.cos(a - g.rotation.y)) * dt * 3;
        nod(t);
      };
    });
  }
  pet(517.4, 296.3, 1.06, 0xef993f, 'cat');
  pet(144, -85, -.92, 0xe8b169, 'dog');

  // 南坡早点铺
  site(517, 292.8, 1.32, g => {
    batch(g, (box) => {
      box(0x517f6a, 0, .4, 0, 1.3, .79, .64);
      box(cream, 0, .81, 0, 1.38, .09, .7);
      for (let i = -2; i <= 2; i++) {
        box(i % 2 ? 0xde632b : 0x599d75, i * .186, .963, 0, .105, .23, .105);
        box(0xffe9b3, i * .186, 1.117, 0, .062, .1, .062);
        box(0xfec058, i * .186, 1.18, 0, .07, .03, .07);
      }
      for (const x of [-1, 1]) {
        box(0xc54231, x, .37, 0, .43, .07, .43);
        for (const dx of [-.15, .15]) for (const z of [-.15, .15]) box(0xb33927, x + dx, .17, z, .043, .36, .043);
      }
    });
  });

  // =========================================================================
  // 童年奇遇系统：8 组精雕初代数码宝贝搭档 + 4 位精雕初代神奇宝贝 + 精灵球 + 西校门大合影彩蛋
  // 严格按需惰性构建单例复用（冷启/总览 0 实例、0 纹理增量），受 state.fantasy 100% 开关控制
  // =========================================================================
  const fantasy = () => !!state.fantasy;
  const castRoot = group(root);
  castRoot.name = 'childhoodCastRoot';

  const rawPaths = wanderers();
  // 按固定片区顺序对应 8 组初代数码宝贝搭档，确保每组片区清晰稳定、便于图鉴导航
  const zoneOrder = ['南坡', '西校门', '沫若湖', '图书馆与影院前坪', '一教', '二食堂', '运动场', '半亩园'];
  const pathByZone = new Map(rawPaths.map(p => [p.zone, p]));

  const digimonUnits = DIGIMON_PAIRS.map((meta, idx) => {
    const zName = zoneOrder[idx] || rawPaths[idx].zone;
    const walker = pathByZone.get(zName) || rawPaths[idx];
    return {
      kind: 'digimon',
      id: meta.id,
      meta,
      zone: walker.zone,
      walker,
      built: null,
      lineIdx: 0,
    };
  });

  const pokemonUnits = POKEMON_LANDMARKS.map(meta => ({
    kind: 'pokemon',
    id: meta.id,
    meta,
    zone: meta.place,
    x: meta.x,
    z: meta.z,
    yaw: meta.yaw,
    built: null,
    ball: null,
    lineIdx: 0,
  }));

  const allEntries = [...digimonUnits, ...pokemonUnits];

  function ensureDigimonBuilt(u) {
    if (!u.built) {
      u.built = buildDigimonPair(u.id);
      u.built.group.visible = false;
      castRoot.add(u.built.group);
    }
    return u.built;
  }

  function ensurePokemonBuilt(u) {
    if (!u.built) {
      u.built = buildPokemonSculpt(u.meta.species);
      u.built.root.visible = false;
      castRoot.add(u.built.root);
      if (u.meta.hasBall) {
        u.ball = buildPokeballSculpt(0.17);
        u.ball.root.visible = false;
        castRoot.add(u.ball.root);
      }
    }
    return u.built;
  }

  // 同行 / 并肩合影 / 西校门全员彩蛋状态
  let following = null;   // { unit, x, z, yaw, monX, monZ, monYaw, moving }
  let pairPhoto = null;   // { unit, camPos, camTgt, prevPlayerPos, prevPlayerYaw, prevAvatarVis }
  let eggState = {
    active: false,        // 西校门全员 20 位正在列队（自然触发或一键体验）
    modal: false,         // 锁定专属毕业合影机位态
    viewMode: 'wide',     // 'wide' | 'close'
  };

  function getUnitPos(u) {
    if (following && following.unit === u) {
      return { x: following.x, z: following.z, yaw: following.yaw };
    }
    if (u.kind === 'digimon') {
      return { x: u.walker.x, z: u.walker.z, yaw: u.walker.yaw };
    }
    return { x: u.x, z: u.z, yaw: u.yaw };
  }

  function canStand(x, z) {
    return !campus.blocksWalk(x, z) && !ctx.campus.terrain?.isWater?.(x, z);
  }

  // 开始简短同行（支持数码宝贝搭档或任意神奇宝贝）
  function startFollowing(entryId) {
    if (!fantasy() || eggState.modal) return null;
    const u = allEntries.find(e => e.id === entryId);
    if (!u) return null;
    if (pairPhoto) exitPairPhoto();
    if (u.kind === 'digimon') ensureDigimonBuilt(u);
    else ensurePokemonBuilt(u);

    const p = getUnitPos(u);
    following = {
      unit: u,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      monX: u.kind === 'digimon' ? u.walker.px : p.x,
      monZ: u.kind === 'digimon' ? u.walker.pz : p.z,
      monYaw: p.yaw,
      moving: false,
    };
    return u;
  }

  function stopFollowing() {
    if (!following) return null;
    const u = following.unit;
    following = null;
    return u;
  }

  // 并肩 3:4 合影机位（主角站一侧，搭档/宝可梦站另一侧，镜头正对微笑）
  function startPairPhoto(entryId) {
    if (!fantasy() || eggState.modal) return null;
    const u = allEntries.find(e => e.id === entryId);
    if (!u) return null;
    if (u.kind === 'digimon') ensureDigimonBuilt(u);
    else ensurePokemonBuilt(u);

    const p = getUnitPos(u);
    // 计算安全的相机方向（优先主角到伙伴的连线方向，否则按伙伴当前朝向）
    let dx = c.walkPos.x - p.x;
    let dz = c.walkPos.z - p.z;
    let d = Math.hypot(dx, dz);
    let faceYaw = d > 0.3 ? Math.atan2(dx, dz) : p.yaw;

    // 尝试几个角度找到镜头位置不被建筑遮挡的方位
    const fx = Math.sin(faceYaw), fz = Math.cos(faceYaw);
    const rx = Math.cos(faceYaw), rz = -Math.sin(faceYaw); // 镜头视角右侧

    const anchorX = p.x, anchorZ = p.z;
    const gy = floor(anchorX, anchorZ);

    // 备份玩家位置，并将玩家安排到并肩位
    const prevPlayerPos = c.walkPos.clone();
    const prevPlayerYaw = c.walkYaw;
    const prevAvatarYaw = c.avatarYaw;

    // 伙伴在左/中，主角站一侧并肩面朝镜头（walkAvatar 内部模型带 Math.PI 偏转，故 faceYaw + Math.PI 朝向镜头正面）
    const playerX = anchorX + rx * 0.92;
    const playerZ = anchorZ + rz * 0.92;
    const py = floor(playerX, playerZ);
    c.walkPos.set(playerX, py + c.walkEyeHeight, playerZ);
    c.walkYaw = c.walkYawTarget = c.avatarYaw = faceYaw + Math.PI;
    if (c.walkAvatar && c.walkAvatar.group) {
      c.walkAvatar.group.visible = true;
      c.walkAvatar.group.position.set(playerX, py, playerZ);
      c.walkAvatar.group.rotation.y = faceYaw + Math.PI;
    }

    const camDist = u.kind === 'digimon' ? 3.85 : 3.25;
    const camX = anchorX + rx * 0.32 + fx * camDist;
    const camZ = anchorZ + rz * 0.32 + fz * camDist;
    const camY = Math.max(gy, py) + (u.kind === 'digimon' ? 1.48 : 1.24);
    const tgtX = anchorX + rx * 0.25;
    const tgtZ = anchorZ + rz * 0.25;
    const tgtY = Math.max(gy, py) + (u.kind === 'digimon' ? 0.92 : 0.72);

    pairPhoto = {
      unit: u,
      anchorX, anchorZ, faceYaw, rx, rz,
      camPos: new T.Vector3(camX, camY, camZ),
      camTgt: new T.Vector3(tgtX, tgtY, tgtZ),
      prevPlayerPos, prevPlayerYaw, prevAvatarYaw,
    };

    camera.position.copy(pairPhoto.camPos);
    camera.lookAt(pairPhoto.camTgt);
    return u;
  }

  function exitPairPhoto() {
    if (!pairPhoto) return false;
    c.walkPos.copy(pairPhoto.prevPlayerPos);
    c.walkYaw = c.walkYawTarget = pairPhoto.prevPlayerYaw;
    c.avatarYaw = pairPhoto.prevAvatarYaw;
    pairPhoto = null;
    c._applyWalkCamera();
    return true;
  }

  // 西校门全员 20 位 + 精灵球列队排布
  function layoutWestGateEgg(t) {
    // 确保全部 8 组数码宝贝 + 4 位宝可梦 + 精灵球都已构建
    for (let i = 0; i < EGG_DIGIMON_ORDER.length; i++) {
      const id = EGG_DIGIMON_ORDER[i];
      const u = digimonUnits.find(e => e.id === id);
      if (!u) continue;
      const built = ensureDigimonBuilt(u);
      built.group.visible = true;
      built.group.position.set(0, 0, 0);
      built.group.rotation.set(0, 0, 0);

      const s = (i - 3.5) * 0.96; // 左右跨度约 6.7m
      const arc = Math.pow((i - 3.5) / 3.5, 2) * 0.42; // 微笑微弧
      // 后排孩子
      const kx = WGATE_CX + WGATE_TX * s + WGATE_NX * arc;
      const kz = WGATE_CZ + WGATE_TZ * s + WGATE_NZ * arc;
      const ky = floor(kx, kz);
      built.kid.root.position.set(kx, ky, kz);
      built.kid.root.rotation.set(0, WGATE_FACE_YAW, 0);

      // 前排数码宝贝
      const mx = WGATE_CX + WGATE_TX * (s + (i % 2 === 0 ? -0.05 : 0.05)) + WGATE_NX * (1.22 + arc * 0.72);
      const mz = WGATE_CZ + WGATE_TZ * (s + (i % 2 === 0 ? -0.05 : 0.05)) + WGATE_NZ * (1.22 + arc * 0.72);
      const my = floor(mx, mz);
      built.mon.root.position.set(mx, my, mz);
      built.mon.root.rotation.set(0, WGATE_FACE_YAW, 0);

      if (built.update) built.update(t + i * 0.35, { kidWave: 1.0, monHappy: true });
    }

    // 前排两侧 4 位初代神奇宝贝 + 经典精灵球（左：妙蛙种子、皮卡丘+精灵球；右：小火龙、杰尼龟）
    const pokeSlots = [
      { id: 'poke_bulbasaur',  s: -4.45, f: 1.65, dyaw:  0.18 },
      { id: 'poke_pikachu',    s: -3.55, f: 2.15, dyaw:  0.14 },
      { id: 'poke_charmander', s:  3.55, f: 2.15, dyaw: -0.14 },
      { id: 'poke_squirtle',   s:  4.45, f: 1.65, dyaw: -0.18 },
    ];
    for (let i = 0; i < pokeSlots.length; i++) {
      const slot = pokeSlots[i];
      const u = pokemonUnits.find(e => e.id === slot.id);
      if (!u) continue;
      const built = ensurePokemonBuilt(u);
      const px = WGATE_CX + WGATE_TX * slot.s + WGATE_NX * slot.f;
      const pz = WGATE_CZ + WGATE_TZ * slot.s + WGATE_NZ * slot.f;
      const py = floor(px, pz);
      built.root.visible = true;
      built.root.position.set(px, py, pz);
      built.root.rotation.set(0, WGATE_FACE_YAW + slot.dyaw, 0);
      if (built.update) built.update(t + i * 0.4);

      if (u.ball) {
        const bx = WGATE_CX + WGATE_TX * 0.0 + WGATE_NX * 2.45;
        const bz = WGATE_CZ + WGATE_TZ * 0.0 + WGATE_NZ * 2.45;
        u.ball.root.visible = true;
        u.ball.root.position.set(bx, floor(bx, bz), bz);
        u.ball.root.rotation.set(0, WGATE_FACE_YAW, 0);
        if (u.ball.update) u.ball.update(t);
      }
    }
  }

  function applyWestGateEggCamera() {
    const isWide = eggState.viewMode !== 'close';
    const isPortrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    const dist = isWide ? (isPortrait ? 11.4 : 10.6) : (isPortrait ? 8.2 : 6.6);
    const camYOff = isWide ? (isPortrait ? 2.25 : 2.18) : 1.56;
    const tgtYOff = isWide ? (isPortrait ? 1.48 : 1.45) : 1.05;
    const targetFov = (isWide && isPortrait) ? 72 : 60;
    if (camera.fov !== targetFov) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
    const baseY = floor(WGATE_CX, WGATE_CZ);
    const camX = WGATE_CX + WGATE_NX * dist;
    const camZ = WGATE_CZ + WGATE_NZ * dist;
    camera.position.set(camX, baseY + camYOff, camZ);
    camera.lookAt(WGATE_CX + WGATE_NX * 0.4, baseY + tgtYOff, WGATE_CZ + WGATE_NZ * 0.4);
  }

  function setWestGateEggModal(on, mode = 'wide') {
    if (on) {
      if (pairPhoto) exitPairPhoto();
      if (following) stopFollowing();
      eggState.modal = true;
      eggState.active = true;
      eggState.viewMode = mode;
      if (c.walkAvatar && c.walkAvatar.group) c.walkAvatar.group.visible = false;
      layoutWestGateEgg(performance.now() * 0.001);
      applyWestGateEggCamera();
    } else {
      eggState.modal = false;
      if (camera.fov !== 60) {
        camera.fov = 60;
        camera.updateProjectionMatrix();
      }
      if (c.walkAvatar && c.walkAvatar.group) c.walkAvatar.group.visible = true;
      c._applyWalkCamera();
    }
  }

  function toggleEggViewMode() {
    eggState.viewMode = eggState.viewMode === 'wide' ? 'close' : 'wide';
    if (eggState.modal) applyWestGateEggCamera();
    return eggState.viewMode;
  }

  let lastTick = 0;
  function updateChildhoodCast(t, dusk) {
    const dt = lastTick ? Math.min(.1, Math.max(0, t - lastTick)) : 0;
    lastTick = t;

    if (!fantasy()) {
      castRoot.visible = false;
      eggState.active = false;
      if (following) following = null;
      if (pairPhoto) exitPairPhoto();
      if (eggState.modal) setWestGateEggModal(false);
      return;
    }
    castRoot.visible = true;

    // 检查是否触发西校门全员集合彩蛋（一键模态，或毕业傍晚走到西校门 48m 内）
    const distWestGate = Math.hypot(c.walkPos.x - WGATE_CX, c.walkPos.z - WGATE_CZ);
    const shouldEgg = eggState.modal || (dusk && distWestGate < 48);
    eggState.active = shouldEgg;

    if (shouldEgg) {
      layoutWestGateEgg(t);
      if (eggState.modal) applyWestGateEggCamera();
      return;
    }

    // --- 1) 8 组初代数码宝贝搭档 ---
    for (let i = 0; i < digimonUnits.length; i++) {
      const u = digimonUnits[i];
      const isPhoto = pairPhoto && pairPhoto.unit === u;
      const isFollow = following && following.unit === u;

      if (isPhoto) {
        const built = ensureDigimonBuilt(u);
        built.group.visible = true;
        built.group.position.set(0, 0, 0);
        built.group.rotation.set(0, 0, 0);
        const kx = pairPhoto.anchorX - pairPhoto.rx * 0.45;
        const kz = pairPhoto.anchorZ - pairPhoto.rz * 0.45;
        const mx = pairPhoto.anchorX + pairPhoto.rx * 0.25;
        const mz = pairPhoto.anchorZ + pairPhoto.rz * 0.25;
        built.kid.root.position.set(kx, floor(kx, kz), kz);
        built.kid.root.rotation.set(0, pairPhoto.faceYaw, 0);
        built.mon.root.position.set(mx, floor(mx, mz), mz);
        built.mon.root.rotation.set(0, pairPhoto.faceYaw, 0);
        if (built.update) built.update(t + i * 0.3, { kidWave: 1.0, monHappy: true });
        camera.position.copy(pairPhoto.camPos);
        camera.lookAt(pairPhoto.camTgt);
        continue;
      }

      if (isFollow) {
        const built = ensureDigimonBuilt(u);
        built.group.visible = true;
        built.group.position.set(0, 0, 0);
        built.group.rotation.set(0, 0, 0);
        // 跟随目标：主角后方约 2.0m 偏左
        const backX = -Math.sin(c.avatarYaw), backZ = -Math.cos(c.avatarYaw);
        const leftX = -Math.cos(c.avatarYaw), leftZ = Math.sin(c.avatarYaw);
        const tkx = c.walkPos.x + backX * 2.05 + leftX * 0.65;
        const tkz = c.walkPos.z + backZ * 2.05 + leftZ * 0.65;
        const tmx = c.walkPos.x + backX * 2.25 - leftX * 0.65;
        const tmz = c.walkPos.z + backZ * 2.25 - leftZ * 0.65;

        const dKid = Math.hypot(tkx - following.x, tkz - following.z);
        const speed = dKid > 4.5 ? 5.2 : 3.0;
        let kidMoving = false;
        if (dKid > 0.35) {
          const step = Math.min(dKid, dt * speed);
          const nx = following.x + (tkx - following.x) / dKid * step;
          const nz = following.z + (tkz - following.z) / dKid * step;
          if (canStand(nx, nz)) {
            following.x = nx; following.z = nz;
            const tyaw = Math.atan2(tkx - following.x, tkz - following.z);
            following.yaw += Math.atan2(Math.sin(tyaw - following.yaw), Math.cos(tyaw - following.yaw)) * Math.min(1, dt * 8);
            kidMoving = true;
          }
        } else {
          const look = Math.atan2(c.walkPos.x - following.x, c.walkPos.z - following.z);
          following.yaw += Math.atan2(Math.sin(look - following.yaw), Math.cos(look - following.yaw)) * Math.min(1, dt * 6);
        }

        const dMon = Math.hypot(tmx - following.monX, tmz - following.monZ);
        let monMoving = false;
        if (dMon > 0.35) {
          const step = Math.min(dMon, dt * (dMon > 4.5 ? 5.4 : 3.1));
          const nx = following.monX + (tmx - following.monX) / dMon * step;
          const nz = following.monZ + (tmz - following.monZ) / dMon * step;
          if (canStand(nx, nz)) {
            following.monX = nx; following.monZ = nz;
            const tyaw = Math.atan2(tmx - following.monX, tmz - following.monZ);
            following.monYaw += Math.atan2(Math.sin(tyaw - following.monYaw), Math.cos(tyaw - following.monYaw)) * Math.min(1, dt * 8);
            monMoving = true;
          }
        } else {
          following.monYaw += Math.atan2(Math.sin(following.yaw - following.monYaw), Math.cos(following.yaw - following.monYaw)) * Math.min(1, dt * 6);
        }
        // 超远瞬移防走丢（比如用户点击传送）
        if (dKid > 22) {
          following.x = tkx; following.z = tkz;
          following.monX = tmx; following.monZ = tmz;
        }
        const ky = floor(following.x, following.z);
        const my = floor(following.monX, following.monZ);
        built.kid.root.position.set(following.x, ky + (kidMoving ? 0.04 * Math.abs(Math.sin(t * 9.5)) : 0), following.z);
        built.kid.root.rotation.set(0, following.yaw, 0);
        built.mon.root.position.set(following.monX, my + (monMoving ? 0.06 * Math.abs(Math.sin(t * 10.5)) : 0), following.monZ);
        built.mon.root.rotation.set(0, following.monYaw, 0);
        if (built.update) built.update(t + i * 0.3, { kidWalk: kidMoving ? 1 : 0, monHappy: !monMoving });
        continue;
      }

      // 常规片区漫步
      u.walker.step(dt, c.walkPos);
      const dist = Math.hypot(c.walkPos.x - u.walker.x, c.walkPos.z - u.walker.z);
      const visible = dist < 48;
      if (visible && !u.built) ensureDigimonBuilt(u);
      if (u.built) {
        u.built.group.visible = visible;
        if (visible) {
          u.built.group.position.set(0, 0, 0);
          u.built.group.rotation.set(0, 0, 0);
          const { x, z, px, pz, yaw, phase, walk, wave } = u.walker;
          const ky = floor(x, z);
          const my = floor(px, pz);
          const hop = Math.abs(Math.sin(phase + .52)) * walk;
          u.built.kid.root.position.set(x, ky + 0.032 * Math.abs(Math.sin(phase)) * walk, z);
          u.built.kid.root.rotation.set(0, yaw, 0);
          u.built.mon.root.position.set(px, my + 0.075 * hop, pz);
          u.built.mon.root.rotation.set(0, yaw, 0);
          if (u.built.update) u.built.update(t + i * 0.45, { kidWalk: walk, kidWave: wave, monHappy: wave > 0.1 });
        }
      }
    }

    // --- 2) 4 位初代神奇宝贝 + 经典精灵球 ---
    for (let i = 0; i < pokemonUnits.length; i++) {
      const u = pokemonUnits[i];
      const isPhoto = pairPhoto && pairPhoto.unit === u;
      const isFollow = following && following.unit === u;

      if (isPhoto) {
        const built = ensurePokemonBuilt(u);
        built.root.visible = true;
        const px = pairPhoto.anchorX - pairPhoto.rx * 0.12;
        const pz = pairPhoto.anchorZ - pairPhoto.rz * 0.12;
        built.root.position.set(px, floor(px, pz), pz);
        built.root.rotation.set(0, pairPhoto.faceYaw, 0);
        if (built.update) built.update(t + i * 0.5);
        if (u.ball) {
          const bx = px - pairPhoto.rx * 0.56;
          const bz = pz - pairPhoto.rz * 0.56;
          u.ball.root.visible = true;
          u.ball.root.position.set(bx, floor(bx, bz), bz);
          u.ball.root.rotation.set(0, pairPhoto.faceYaw, 0);
          if (u.ball.update) u.ball.update(t);
        }
        camera.position.copy(pairPhoto.camPos);
        camera.lookAt(pairPhoto.camTgt);
        continue;
      }

      if (isFollow) {
        const built = ensurePokemonBuilt(u);
        built.root.visible = true;
        const backX = -Math.sin(c.avatarYaw), backZ = -Math.cos(c.avatarYaw);
        const leftX = -Math.cos(c.avatarYaw), leftZ = Math.sin(c.avatarYaw);
        const tx = c.walkPos.x + backX * 1.75 + leftX * 0.65;
        const tz = c.walkPos.z + backZ * 1.75 + leftZ * 0.65;
        const d = Math.hypot(tx - following.x, tz - following.z);
        let moving = false;
        if (d > 22) { following.x = tx; following.z = tz; }
        else if (d > 0.32) {
          const step = Math.min(d, dt * (d > 4.2 ? 5.2 : 3.0));
          const nx = following.x + (tx - following.x) / d * step;
          const nz = following.z + (tz - following.z) / d * step;
          if (canStand(nx, nz)) {
            following.x = nx; following.z = nz;
            const tyaw = Math.atan2(tx - following.x, tz - following.z);
            following.yaw += Math.atan2(Math.sin(tyaw - following.yaw), Math.cos(tyaw - following.yaw)) * Math.min(1, dt * 8);
            moving = true;
          }
        } else {
          const look = Math.atan2(c.walkPos.x - following.x, c.walkPos.z - following.z);
          following.yaw += Math.atan2(Math.sin(look - following.yaw), Math.cos(look - following.yaw)) * Math.min(1, dt * 6);
        }
        const py = floor(following.x, following.z);
        built.root.position.set(following.x, py + (moving ? 0.065 * Math.abs(Math.sin(t * 10.5)) : 0), following.z);
        built.root.rotation.set(0, following.yaw, 0);
        if (built.update) built.update(t + i * 0.5);
        if (u.ball) u.ball.root.visible = false;
        continue;
      }

      const dist = Math.hypot(c.walkPos.x - u.x, c.walkPos.z - u.z);
      const visible = dist < 56;
      if (visible && !u.built) ensurePokemonBuilt(u);
      if (u.built) {
        u.built.root.visible = visible;
        if (visible) {
          const py = floor(u.x, u.z);
          u.built.root.position.set(u.x, py, u.z);
          const targetYaw = dist < 7.5 ? Math.atan2(c.walkPos.x - u.x, c.walkPos.z - u.z) : u.yaw;
          u.built.root.rotation.y += Math.atan2(Math.sin(targetYaw - u.built.root.rotation.y), Math.cos(targetYaw - u.built.root.rotation.y)) * Math.min(1, dt * 4.5);
          if (u.built.update) u.built.update(t + i * 0.5);
        }
        if (u.ball) {
          u.ball.root.visible = visible;
          if (visible) {
            const bx = u.x + u.meta.ballOffset[0];
            const bz = u.z + u.meta.ballOffset[1];
            u.ball.root.position.set(bx, floor(bx, bz), bz);
            u.ball.root.rotation.set(0, u.yaw + 0.35, 0);
            if (u.ball.update) u.ball.update(t);
          }
        }
      }
    }
  }

  // 查询主角附近可互动的童年伙伴或西校门全员彩蛋
  function getNearbyChildhood() {
    if (!fantasy()) return { entry: null, dist: Infinity, nearEgg: false, following: null, photoActive: false, eggModal: false };
    const distWestGate = Math.hypot(c.walkPos.x - WGATE_CX, c.walkPos.z - WGATE_CZ);
    const nearEgg = eggState.active && distWestGate < 26 && !eggState.modal;
    if (eggState.active || pairPhoto) {
      return { entry: null, dist: Infinity, nearEgg, following: following?.unit || null, photoActive: !!pairPhoto, eggModal: eggState.modal };
    }
    let best = null, bestD = 6.2;
    for (const u of allEntries) {
      const p = getUnitPos(u);
      const d = Math.hypot(c.walkPos.x - p.x, c.walkPos.z - p.z);
      if (d < bestD) { bestD = d; best = u; }
    }
    return { entry: best, dist: bestD, nearEgg, following: following?.unit || null, photoActive: false, eggModal: false };
  }

  // ---------------- 保留原山顶菜园 & 毕业傍晚氛围 ----------------
  function treeLabel(g, name) {
    const cv = document.createElement('canvas'); cv.width = 768; cv.height = 134;
    const a = cv.getContext('2d'); a.fillStyle = '#6a4027'; a.fillRect(0, 0, 768, 134);
    a.strokeStyle = '#efcc87'; a.lineWidth = 4; a.strokeRect(8, 8, 752, 118);
    a.font = 'bold 60px "Songti SC",serif'; a.textAlign = 'center'; a.fillStyle = '#fff1cb'; a.fillText(name, 384, 88, 718);
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
    const sign = new T.Sprite(new T.SpriteMaterial({ map: tex }));
    sign.scale.set(2.35, .41, 1); sign.position.set(0, 1.31, .23); g.add(sign);
  }
  const garden = site(810, 168, Math.PI, (g, season) => {
    const winter = season === 'winter', autumn = season === 'autumn', spring = season === 'spring';
    const green = winter ? 0x9bafa1 : autumn ? 0xa0a43c : 0x549d44;
    const at = (x, z) => floor(810 - x, 168 - z) - g.position.y;
    batch(g, (box, ball) => {
      const wood = 0xa46539;
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 3.05, y = at(x, 0), bed = state.beds[i];
        box(wood, x, y, 0, 2.68, .71, 2.34);
        box(winter ? 0xe2eef3 : 0x68432b, x, y + .36, 0, 2.45, .08, 2.1);
        for (let j = -1; j < 2; j++) for (const k of [-1, 1]) {
          const xx = x + j * .76, zz = k * .48;
          if (!bed) { box(0x825438, xx, y + .41, zz, .61, .06, .63); continue; }
          const age = (Date.now() - bed.at) / 86400000;
          const size = age >= 3 ? 1 : age >= 1 ? .78 : .52;
          const h = (bed.type === 1 ? 1.16 : .42) * size;
          box(leaf, xx, y + .4 + h / 2, zz, .036, h, .035);
          for (const s of [-1, 1]) ball(green, xx + s * size * .17, y + .4 + h * .68, zz, .47 * size, .1, .22 * size, s * .51);
          if (bed.type === 1) {
            for (let m = 0; m < 8; m++) ball(0xffbb20, xx + Math.sin(m * .785) * .16 * size, y + .4 + h + Math.cos(m * .785) * .16 * size, zz, .15 * size, .15 * size, .09);
            ball(0x773922, xx, y + .4 + h, zz + .03, .23 * size, .23 * size, .115);
          } else if (bed.type === 2) {
            ball(0x39784a, xx, y + .41 + .2 * size, zz + .14, .48 * size, .46 * size, .45 * size);
            for (const d of [-1, 0, 1]) ball(0x80ac51, xx + d * .106 * size, y + .41 + .2 * size, zz + .14, .035, .46 * size, .46 * size, d * .35);
          } else {
            for (const d of [-1, 1]) ball(0xd79c51, xx + d * .11 * size, y + .45, zz + .12, .24 * size, .21 * size, .27 * size);
            ball(0xf8e9fa, xx, y + .41 + h, zz, .125, .11, .12);
          }
        }
      }
      for (let i = -5; i <= 5; i++) {
        const y = at(i, -2);
        box(wood, i, y + .26, -2, .11, 1.28, .11);
        if (i < 5) for (const h of [.32, .67]) box(0xc48a4f, i + .5, y + h, -2, 1.08, .1, .075);
      }
    });
    const tx = 3.15, tz = -3.3;
    const tree = group(g, tx, at(tx, tz), tz);
    const age = state.tree ? (Date.now() - state.tree.at) / 86400000 : 0;
    if (state.tree) {
      batch(tree, (box, ball) => {
        box(0x714531, 0, 1.55, 0, .32, 3.4, .32);
        for (const s of [-1, 1]) box(0x714531, .42 * s, 2.35, 0, .2, 1.56, .2, -s * .68);
        const r = 1.4 + Math.min(1.25, age / 20);
        for (let j = 0; j < 9; j++) {
          const a = j * 2.4;
          ball((winter ? [0xe2ebf1, 0x7c978e] : spring ? [0xf4bfcc, 0xfdd8db] : autumn ? [0xe8943f, 0xc95a27] : [0x468948, 0x7fac48])[j % 2],
            Math.sin(a) * r * .49, 3.27 + (j % 3) * .54, Math.cos(a) * r * .39, r * 1.19, r, r * 1.13);
        }
      });
      treeLabel(tree, state.tree.name);
    } else {
      batch(tree, box => box(0x8d5c38, 0, .65, 0, .095, 1.4, .095));
      treeLabel(tree, '毕业纪念树 · 等你来种');
    }
  }, () => true, 65);

  const leaving = (_, dusk) => dusk;
  site(145, -84, 0, g => {
    const positions = new T.BufferAttribute(new Float32Array(72 * 3), 3);
    const geo = new T.BufferGeometry(); geo.setAttribute('position', positions);
    const glow = new T.Points(geo, new T.PointsMaterial({
      color: 0xffec85, transparent: true, opacity: .88,
      size: .074, blending: T.AdditiveBlending, depthWrite: false
    }));
    glow.frustumCulled = false; g.add(glow);
    return t => {
      for (let i = 0; i < 72; i++) {
        const phase = i * 2.4 + t * .55;
        positions.setXYZ(i, Math.sin(i * 17) * 8 + Math.cos(phase), 1.3 + Math.sin(phase * 1.4) * .74, -3 + Math.cos(i * 41) * 4 + Math.sin(phase));
      }
      positions.needsUpdate = true; glow.material.opacity = .69 + .26 * Math.sin(t * 2);
    };
  }, leaving);

  site(484, -45, 0, g => {
    const light = new T.PointLight(0xffbb66, 22, 8, 2);
    light.position.set(-1.3, 3.2, 2.1); g.add(light);
  }, leaving, 19);

  for (const [x, z, angle] of [[486, -42, .18], [12, -39, .48], [520, 289, .21]]) {
    site(x, z, angle, g => {
      batch(g, (box, ball) => {
        for (const [bx, by, bz] of [[0, .28, 0], [-.07, .82, 0], [.8, .28, .1]]) {
          box(0xb88854, bx, by, bz, .71, .53, .61);
          box(0xe9c896, bx, by + .01, bz, .11, .54, .62);
        }
        box(0x285e65, -.83, .49, .22, .58, .8, .37);
        for (const s of [-1, 1]) {
          ball(ink, -.83 + s * .2, .077, .22, .13, .16, .14);
          box(ink, -.83 + s * .13, 1.1, .22, .026, .48, .024);
        }
        box(ink, -.83, 1.34, .22, .32, .05, .044);
      });
    }, leaving);
  }

  for (const [x, z, yaw] of [[524, 294, -.22], [481, -42, 1.57], [144, -84, .6], [10, -25, -.55]]) {
    site(x, z, yaw, g => {
      const person = makePerson({ ...c.walkAvatar.role });
      const ghost = new T.MeshBasicMaterial({ color: 0xffefcf, transparent: true, opacity: .29, depthWrite: false });
      person.model.traverse(o => { if (o.isMesh) o.material = ghost; });
      g.add(person.model); let start = -1;
      return t => {
        if (start < 0) start = t;
        const f = ((t - start) % 34) / 8;
        person.model.visible = f < 1 && !eggState.active;
        if (!person.model.visible) return;
        ghost.opacity = .32 * Math.sin(f * Math.PI);
        const dz = 4 - f * 9;
        person.model.position.z = dz;
        person.model.position.y = floor(x + Math.sin(yaw) * dz, z + Math.cos(yaw) * dz) - g.position.y;
        person.model.rotation.y = Math.PI;
      };
    }, (season, dusk) => (dusk || campus.era === '2026') && !eggState.modal, 17);
  }

  let lastSeason = '', lastDay = -1;
  function refresh() { if (garden.node) { clear(garden.node); garden.build(garden.node, lastSeason); } }
  function update(t, season, dusk) {
    updateChildhoodCast(t, dusk);
    const today = Math.floor(Date.now() / 3600000);
    if (lastSeason !== season || today !== lastDay) { lastSeason = season; lastDay = today; refresh(); }
    for (const a of anchors) {
      const on = Math.hypot(c.walkPos.x - a.x, c.walkPos.z - a.z) < a.radius && a.condition(season, dusk);
      if (on && !a.node) {
        a.node = group(root, a.x, floor(a.x, a.z), a.z); a.node.rotation.y = a.yaw;
        a.tick = a.build(a.node, season);
      }
      if (a.node) a.node.visible = on;
      if (on && a.tick) a.tick(t, season);
    }
  }

  function getStats() {
    let builtDigimon = 0, builtPokemon = 0;
    for (const u of digimonUnits) if (u.built) builtDigimon++;
    for (const u of pokemonUnits) if (u.built) builtPokemon++;
    return {
      builtDigimon,
      builtPokemon,
      totalEntries: allEntries.length,
      followingId: following ? following.unit.id : null,
      photoEntryId: pairPhoto ? pairPhoto.unit.id : null,
      eggActive: eggState.active,
      eggModal: eggState.modal,
      eggViewMode: eggState.viewMode,
    };
  }

  return {
    root,
    update,
    refresh,
    allEntries,
    digimonUnits,
    pokemonUnits,
    getUnitPos,
    getNearbyChildhood,
    startFollowing,
    stopFollowing,
    startPairPhoto,
    exitPairPhoto,
    setWestGateEggModal,
    toggleEggViewMode,
    isCameraLocked: () => !!pairPhoto || eggState.modal,
    getPairPhotoUnit: () => pairPhoto ? pairPhoto.unit : null,
    getEggState: () => ({ ...eggState }),
    getStats,
    WGATE_CX,
    WGATE_CZ,
    WGATE_FACE_YAW,
  };
}
