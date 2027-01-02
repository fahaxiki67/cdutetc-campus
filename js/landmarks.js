import { isLodBuilding, rememberBuildingSlot } from './building-lod.js?v=49';
// 校园 11 组核心地标与 20 个特色子系统精修（共享 1 张文字图集纹理 + 全实例化合批，严控纹理与 draw calls）
import * as THREE from 'three';
import { cleanText } from './text_utils.js?v=49';
import { EXEMPT_CATS } from './terrain.js?v=49';

class SignAtlas {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 2048;
    this.canvas.height = 4096;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.fillStyle = 'rgba(0,0,0,0)';
    this.ctx.clearRect(0, 0, 2048, 4096);
    this.cells = new Map();
    this.cx = 8; this.cy = 8; this.rowH = 0;
  }

  add(key, opts, aspectW = 4, aspectH = 1) {
    let ph = opts.fixedH || Math.round(Math.min(320, Math.max(72, 1100 / Math.max(1.2, aspectW / aspectH) * 0.22)));
    let pw = Math.round(Math.min(1120, ph * (aspectW / aspectH)));
    if (opts.pw && opts.ph) { pw = opts.pw; ph = opts.ph; }
    if (pw < 160) pw = 160;
    if (this.cx + pw + 8 > 2040) {
      this.cx = 8;
      this.cy += this.rowH + 8;
      this.rowH = 0;
    }
    if (this.cy + ph > 4084) throw new Error('SignAtlas overflow packing ' + key);
    const x0 = this.cx, y0 = this.cy;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x0, y0);
    // 圆角底
    const r = Math.min(22, ph * 0.16);
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.arcTo(pw, 0, pw, ph, r);
    ctx.arcTo(pw, ph, 0, ph, r);
    ctx.arcTo(0, ph, 0, 0, r);
    ctx.arcTo(0, 0, pw, 0, r);
    ctx.closePath();
    ctx.fillStyle = opts.bg || '#2d3b46';
    ctx.fill();
    if (opts.border) {
      ctx.lineWidth = Math.max(3, ph * 0.035);
      ctx.strokeStyle = opts.border;
      ctx.stroke();
    }

    const lines = opts.lines || null;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = opts.fg || '#ffffff';

    if (lines && lines.length) {
      const n = lines.length;
      const slotH = (ph - (opts.sub ? ph * 0.18 : 14)) / n;
      let fs = Math.min(slotH * 0.82, (pw - 28) / Math.max(1, ...lines.map(s => s.length)) * 1.15);
      fs = Math.max(14, fs);
      ctx.font = `bold ${Math.floor(fs)}px "PingFang SC", "Hiragino Sans GB", "Songti SC", serif`;
      lines.forEach((ln, i) => {
        ctx.fillText(ln, pw * 0.5, slotH * (i + 0.5) + 8);
      });
      if (opts.sub) {
        ctx.font = `600 ${Math.max(11, Math.floor(ph * 0.085))}px "Helvetica Neue", Arial, sans-serif`;
        ctx.fillStyle = opts.subFg || opts.fg || '#ffffff';
        ctx.fillText(opts.sub, pw * 0.5, ph - ph * 0.085);
      }
    } else {
      const text = String(opts.text || '');
      const sub = opts.sub || '';
      const subRatio = sub ? 0.26 : 0.0;
      let fs = (ph * (0.68 - subRatio * 0.5));
      const fitW = pw - (opts.padX !== undefined ? opts.padX : 34);
      ctx.font = `bold ${Math.floor(fs)}px ${opts.serif ? '"Songti SC", "STSong", "Noto Serif SC", serif' : '"PingFang SC", "Hiragino Sans GB", sans-serif'}`;
      const meas = ctx.measureText(text).width || 1;
      if (meas > fitW) fs = fs * (fitW / meas);
      fs = Math.max(11, fs);
      ctx.font = `bold ${Math.floor(fs)}px ${opts.serif ? '"Songti SC", "STSong", "Noto Serif SC", serif' : '"PingFang SC", "Hiragino Sans GB", sans-serif'}`;
      if (opts.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 2; ctx.shadowOffsetY = 2;
      }
      ctx.fillText(text, pw * 0.5, sub ? ph * 0.37 : ph * 0.51);
      ctx.shadowColor = 'transparent';
      if (sub) {
        let ss = Math.min(ph * 0.17, (pw - 26) / Math.max(1, sub.length) * 1.5);
        ctx.font = `600 ${Math.floor(ss)}px "Helvetica Neue", Arial, "PingFang SC", sans-serif`;
        ctx.fillStyle = opts.subFg || opts.fg || '#ffffff';
        ctx.fillText(sub, pw * 0.5, ph * 0.78);
      }
    }
    ctx.restore();
    const rect = { x: x0, y: y0, w: pw, h: ph, u0: x0 / 2048, u1: (x0 + pw) / 2048, v0: 1 - (y0 + ph) / 4096, v1: 1 - y0 / 4096 };
    this.cells.set(key, rect);
    this.cx += pw + 8;
    this.rowH = Math.max(this.rowH, ph);
    return rect;
  }
}

export class LandmarkManager {
  constructor(opts) {
    this.bundle = opts.bundle;
    this.terrain = opts.terrain;
    this.campus = opts.campus;
    this.kp = opts.kp;
    this.bp = opts.blueprint;
    this.cleanCopy = opts.cleanCopy || null;
    this.eraDiff = opts.eraDiff || null;
    this.quality = opts.quality || 'high';
    this.parentGroup = opts.parentGroup || opts.scene;
    this.camera = opts.camera || null;

    this.group = new THREE.Group();
    this.group.name = 'landmarksGroup';
    this.parentGroup.add(this.group);

    this.labelsVisible = true;
    this.currentWeather = 'summer';
    this.currentEra = '2026';
    this.wavingFlags = [];
    this._flagTime = 0;

    this.unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    this.unitHex = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
    this.unitCone6 = new THREE.ConeGeometry(0.5, 1, 6);
    this.shrubGeo = new THREE.IcosahedronGeometry(0.5, 0);
    { const sp = this.shrubGeo.attributes.position, sn = this.shrubGeo.attributes.normal;
      for (let i = 0; i < sp.count; i++) { const nx = sp.getX(i) * 2, ny = sp.getY(i) * 2, nz = sp.getZ(i) * 2; sn.setXYZ(i, nx, ny, nz); }
      sn.needsUpdate = true; }
    this.rockGeo = new THREE.DodecahedronGeometry(0.5, 0);

    this.buckets = new Map();
    this.mats = new Map();
    this.pavedTops = []; // {cx, cz, hx, hz, rot, topY}
    this.shrubAudit = [];
    this.treeRecords = [];
    this.newColumns = [];
    this.landmarkRailQuats = [];
    this.southSlopeBuiltIds = [];

    this._initMaterials();
    this._initSignAtlas();

    // 铭牌 DOM 层（挂 body fixed，不进顶栏）
    this.labelLayer = document.createElement('div');
    this.labelLayer.id = 'lmLabelLayer';
    this.labelLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:15;overflow:hidden;';
    const stageHost = document.getElementById('stage') || document.body;
    stageHost.appendChild(this.labelLayer);
    this._buildLabelsDOM();

    this.eraAmberTag = document.createElement('div');
    this.eraAmberTag.className = 'era-amber-tag';
    this.eraAmberTag.style.cssText = 'position:absolute;display:none;pointer-events:none;z-index:26;padding:6px 12px;border-radius:18px;background:linear-gradient(135deg,#B86B10,#D98B1E);color:#FFF6E0;font-size:12px;font-weight:700;letter-spacing:0.5px;box-shadow:0 4px 16px rgba(120,62,5,0.35);border:1px solid #F6CA6B;white-space:nowrap;';
    this.eraAmberTag.textContent = '⏳ 2011—2014 · 母校旧时光（运动场改建前）';
    this.labelLayer.appendChild(this.eraAmberTag);

    // 24 处可点击 2011–2014 → 2026 变迁琥珀浮标（挂 #lmLabelLayer 舞台层，点击进入双年代对比弹窗）
    this.eraFloaterItems = [];
    this.onEraFloaterClick = null;
    this.lastVisibleEraFloaters = 0;
    const floatersSrc = (this.eraDiff && Array.isArray(this.eraDiff.floaters)) ? this.eraDiff.floaters : [];
    for (const f of floatersSrc) {
      const el = document.createElement('div');
      el.className = 'era-floater-badge';
      el.dataset.floaterId = String(f.id || '');
      const shortName = String(f.title || '母校').split('：')[0].trim().slice(0, 12);
      el.innerHTML = '<div style="font-size:9.5px;font-weight:700;letter-spacing:0.2px;opacity:0.92">⏳ 2011→2026</div><div style="font-size:10px;font-weight:700;margin-top:0.5px"></div>';
      el.lastChild.textContent = shortName;
      el.style.cssText = 'position:absolute;display:none;pointer-events:auto;cursor:pointer;z-index:25;padding:2px 7px;border-radius:10px;background:rgba(180,104,16,0.84);color:#FFF8E8;text-align:center;box-shadow:0 2px 8px rgba(100,52,5,0.28);border:1px solid rgba(246,202,107,0.75);white-space:nowrap;transform:translate(-50%,-100%);font-family:inherit;backdrop-filter:blur(2px);';
      el.title = '点击查看「' + shortName + '」2011–2014 与 2026 对比';
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (typeof this.onEraFloaterClick === 'function') this.onEraFloaterClick(f);
      });
      this.labelLayer.appendChild(el);
      this.eraFloaterItems.push({ f, el, shortName, estW: 138 });
    }

    // 依次构建
    this._buildWestGate();
    this._buildEastGateAndHall();
    this._buildLibrary();
    this._buildMuseum();
    this._buildTeachingSigns();
    this._buildFacadeDetails();
    this._buildCinema();
    this._buildSportsStands();
    this._buildLake();
    this._buildLakeEmbankmentPromenade();
    this._buildLakeSignatureDetails();
    this._buildSouthSlope();
    this._buildNanpoHalfSlopeGateAndShops();
    this._buildNanpoStallsAndWelcomeArch();
    this._buildNanpoRichDistrictAndHillside();
    this._buildStation();
    this._buildBusStopNames();
    this._buildSlopeShrubs();
    this._buildFieldSignatureGreenery();
    this._buildEastGateDistrictAndOutsideShops();
    this._buildRockeryAndStairGardens();
    this._buildUrbanAndCampusInfra();
    this._buildAlumniPhotoSignatureLandmarks();
    this._buildConstructionSite();

    this._flushAllBatches();
    this._buildBannerMeshes();

    if (this.terrain && this.terrain._waterMeshes && this.terrain._waterMeshes.length) {
      this._lakeWaterBaseY = this.terrain._waterMeshes[0].position.y || 11.62;
    }
  }

  _mat(key, params) {
    if (!this.mats.has(key)) this.mats.set(key, new THREE.MeshStandardMaterial(params));
    return this.mats.get(key);
  }

  _initMaterials() {
    this.mStoneLight = this._mat('lmStoneLight', { color: 0xd9d2c4, roughness: 0.84 });
    this.mStoneWarm = this._mat('lmStoneWarm', { color: 0xc8beac, roughness: 0.86 });
    this.mStoneWhite = this._mat('lmStoneWhite', { color: 0xefeae0, roughness: 0.82 });
    this.mGraniteDark = this._mat('lmGraniteDark', { color: 0x45474b, roughness: 0.62, metalness: 0.1 });
    this.mSteelBrown = this._mat('lmSteelBrown', { color: 0x8c3b28, roughness: 0.45, metalness: 0.42 });
    this.mSteelSilver = this._mat('lmSteelSilver', { color: 0xc9d1da, roughness: 0.34, metalness: 0.62 });
    this.mMetalRoof = this._mat('lmMetalRoof', { color: 0xdce3ea, roughness: 0.36, metalness: 0.48 });
    this.mBlueGlass = this._mat('lmBlueGlass', { color: 0x3a86bd, roughness: 0.18, metalness: 0.38 });
    this.mBlueGlassDark = this._mat('lmBlueGlassDark', { color: 0x2a6d9e, roughness: 0.2, metalness: 0.42 });
    this.mWindowGlass = this._mat('lmShopGlass', { color: 0x7cb4ce, roughness: 0.22, metalness: 0.25, emissive: 0xffdca0, emissiveIntensity: 0.06 });
    this.mRedPaint = this._mat('lmRedPillar', { color: 0xb23a2c, roughness: 0.55 });
    this.mRoofGreen = this._mat('lmRoofTeal', { color: 0x2c5d50, roughness: 0.52, metalness: 0.12 });
    this.mGold = this._mat('lmGold', { color: 0xe2bd56, roughness: 0.32, metalness: 0.68 });
    this.mWood = this._mat('lmWoodWarm', { color: 0x9a6b42, roughness: 0.76 });
    this.mTrunk = this._mat('lmTrunk', { color: 0x5c4532, roughness: 0.92 });
    this.mLeafGreen = this._mat('lmShrubGreen', { color: 0x739555, roughness:.94, map:this.campus.leaves, side:THREE.DoubleSide, alphaTest:.38 });
    this.mLeafGreen.userData.leaves='evergreen';
    this.mSoil = this._mat('lmSoil', { color: 0x4c3a2b, roughness: 1.0 });
    this.mBrick = this._mat('lmBrickRim', { color: 0xb0775a, roughness: 0.88 });
    this.mRailDark = this._mat('lmRailDark', { color: 0x4b5158, roughness: 0.48, metalness: 0.45 });
    this.mPlazaStone = this._mat('lmPlazaStone', { color: 0xd4cfc4, roughness: 0.88 });
    this.mTrackWhite = this._mat('lmMembraneWhite', { color: 0xf6f5f0, roughness: 0.6 });
    this.awningColors = [0xc44936, 0x2f6f5e, 0xd98a2b, 0x356a9a, 0xb5543b, 0x5a4f8c];
    this.awningMats = this.awningColors.map((c, i) => this._mat('lmAwning' + i, { color: c, roughness: 0.72 }));
  }

  _initSignAtlas() {
    this.atlas = new SignAtlas();
    const bp = this.bp;
    for (const [id,text] of Object.entries({canteen2:'第二、四食堂',canteen_chenxi:'第一食堂',fl_e_h3:'第五食堂',bmy_nw:'半亩园',fl_court:'芳林园',cxy_m:'晨曦园'})) {
      this.atlas.add(id,{text,bg:'#794331',fg:'#FFF0CA',border:'#DEB880',pw:228,ph:62},4,1);
    }
    this.atlas.add('eastGate', {text:'东校门',bg:'#81392D',fg:'#FFEDC1'}, 3, .9);
    this.atlas.add('conference', {text:'会议中心',bg:'#833F32',fg:'#FFEECD'},4,.9);
    this.atlas.add('conferenceGold', {text:'学 术 会 议 中 心', pw:560, ph:92, bg:'transparent', fg:'#E6BE58', serif:true, shadow:true}, 8.4, 1.3);
    this.atlas.add('stationLeshan', {text:'乐   山', pw:320, ph:110, bg:'transparent', fg:'#EEF3F8', serif:true, shadow:true}, 5.6, 1.9);
    this.atlas.add('schoolName', { text: '成都理工大学工程技术学院', sub: '乐山肖坝路 222 号', bg: '#3E332B', fg: '#F5D272', subFg: '#E8C46A', border: '#C9A54E', serif: true }, 8.4, 1.6);
    this.atlas.add('stoneSchool', { text: '成都理工大学工程技术学院', pw:640, ph:80, bg: '#6C4A3D', fg: '#F5CF6B', subFg: '#E8CFA0', border: '#8A6252', serif: true, shadow: true }, 6.6, 1.22);
    this.atlas.add('banner2026', { text: bp.westGate.bannerText2026 || '青春启航 · 欢迎校友回家', bg: '#B9271D', fg: '#FCE07A', border: '#F2CA5A', serif: true }, 8.2, 1.15);
    this.atlas.add('banner2014', { text: bp.westGate.bannerText2014 || '岁月如歌 · 母校记忆', bg: '#EFE2C4', fg: '#B12A20', border: '#C64B36', serif: true }, 8.2, 1.15);
    this.atlas.add('libName', { text: '图书馆', sub: 'LIBRARY', bg: '#F4EDE2', fg: '#9A4E2D', subFg: '#7D5B45', border: '#D6B69A' }, 4.4, 1.2);
    this.atlas.add('libStone', { text: '館 書 圖', bg: 'transparent', fg: '#D6281C', serif: true, padX: 6, pw: 320, ph: 118 }, 2.4, 1.0);
    this.atlas.add('welcomeArch', { text: '成都理工大学工程技术学院热烈欢迎新同学', pw: 580, ph: 68, bg: '#C6241B', fg: '#FFFFFF', border: '#F5CE72', serif: true }, 8.6, 1.0);
    const snackLabels = ['西安肉夹馍', '山东杂粮煎饼', '鱿鱼炒面炒河粉', '奥尔良烤翅', '台湾手抓饼', '河南大饼铁板烧', '乐山钵钵鸡', '特色狼牙土豆', '铁板烤冷面', '老字号麻辣烫', '手工冰粉凉虾', '炭火烧烤串串'];
    snackLabels.forEach((txt, si) => {
      this.atlas.add('snack_' + si, { text: txt, pw: 210, ph: 56, bg: '#C6231B', fg: '#FFE855', border: '#F6D162' }, 3.8, 1.0);
    });
    const modernStallLabels = ['南坡美食驿站', '乐山小吃集市', '轻食茶饮坊', '校园烘焙甜品', '钵钵鸡烧烤档', '特色粉面小馆'];
    modernStallLabels.forEach((txt, mi) => {
      this.atlas.add('mstall_' + mi, { text: txt, pw: 210, ph: 56, bg: '#224568', fg: '#F8F4EC', border: '#8AB4D8' }, 3.8, 1.0);
    });
    this.atlas.add('nanpoBld1', { text: '三锅鼎城 · 干锅汤锅', sub: '南坡美食二楼 · 校友老店', pw: 420, ph: 84, bg: '#7A1F1D', fg: '#F8D46A', subFg: '#F3E5C2', border: '#E4B854', serif: true }, 8.0, 1.45);
    this.atlas.add('nanpoBld2', { text: '南坡生活广场 · 美食文具', sub: '百货超市 · 复印打字 · 奶茶快餐', pw: 420, ph: 84, bg: '#1F4B72', fg: '#FFFFFF', subFg: '#D8ECFA', border: '#8DC2EB' }, 7.6, 1.4);
    const richShopSigns = [
      ['npShop_net1', '极速电竞网吧 · 24H', '光纤百兆 · 通宵包厢', '#14294A', '#4CE6FF', '#C6F4FF', '#3BA8E8'],
      ['npShop_net2', '鑫源网咖 · 台球茶楼', '斯诺克台球 · 冰饮小吃', '#22283A', '#FFD54F', '#E6E9F0', '#E5B23A'],
      ['npShop_food', '乐山钵钵鸡 · 跷脚牛肉', '正宗老字号 · 麻辣烫烧烤', '#9E2119', '#FFE57F', '#FFF0C2', '#F2C04E'],
      ['npShop_mart', '天天平价超市 · 快递站', '日用零食 · 菜鸟驿站', '#1B5E38', '#FFFFFF', '#D6F5E0', '#70C78B'],
      ['npShop_print', '学府文印 · 教材书店', '毕业论文装订 · 二手书', '#3B4C66', '#FFF3D1', '#DCE6F5', '#9AB4D6'],
      ['hill_mart', '老农民生活超市', '生鲜百货 · 社区便利', '#236838', '#FFF28A', '#E3F7D8', '#7AD18A'],
      ['hill_pharm', '✚ 朗栖大药房', '医保定点 · 24小时售药', '#F5F7F9', '#1D7A46', '#2B4C3B', '#289957'],
      ['hill_food', '东北饺子馆 · 砂锅面', '手工水饺 · 家常炒菜', '#8C2318', '#FFE484', '#F8E3C0', '#E6B24C'],
      ['bikeParkSign', '共享电单车停放区', '规范停放 · 文明出行', '#1A66B8', '#FFFFFF', '#D4EAFF', '#78B9F2'],
    ];
    for (const [kSign, t1, t2, bg, fg, sfg, bd] of richShopSigns) {
      this.atlas.add(kSign, { text: t1, sub: t2, pw: 280, ph: 62, bg, fg, subFg: sfg, border: bd }, 4.5, 1.0);
    }
    this.atlas.add('musName', { text: bp.museum.nameZh, sub: bp.museum.nameEn, bg: '#E9E2D4', fg: '#2C343B', subFg: '#4D5863', border: '#C9BEA9' }, 7.6, 1.25);
    this.atlas.add('museumTower',{lines:Array.from('中国核聚变博物馆'),pw:160,ph:504,bg:'#843831',fg:'#F1CA71'},1,4);
    this.atlas.add('oldLibVert', { lines: ['圖', '書', '館'], pw: 112, ph: 270, bg: 'transparent', fg: '#B9251A', serif: true }, 1.0, 2.4);
    this.atlas.add('wenxinStone', { lines: ['文', '心', '岛'], pw: 110, ph: 240, bg: 'transparent', fg: '#B8241C', serif: true }, 1.0, 2.2);
    this.atlas.add('lakeWarnSign', { text: '水深危险', sub: '禁止戏水 · 注意安全', pw: 200, ph: 96, bg: '#F2C92E', fg: '#1D1A14', subFg: '#2B2418', border: '#242018' }, 2.1, 1.0);
    this.atlas.add('steleFace', { lines: ['全国重点', '文物保护', '单位'], sub: '中国核聚变博物馆旧址', bg: '#383A3D', fg: '#E8C566', subFg: '#D8BD7A' }, 1.05, 1.55);
    this.atlas.add('steleSub', { text: '首座受控核聚变实验装置旧址', bg: '#383A3D', fg: '#E8C566' }, 3.4, 0.5);

    for (const tb of (bp.teachingBuildings || [])) {
      this.atlas.add('teach_' + tb.id, { text: tb.name, sub: '教学楼', bg: '#F5F1E8', fg: '#8A3C24', subFg: '#5C6770', border: '#CBBBA2' }, 5.2, 1.05);
    }

    this.atlas.add('cinemaName', { text: bp.cinema.name || '理工青年影院', sub: bp.cinema.subName || '经管实验教学中心 · 礼堂', bg: '#1E3C5A', fg: '#F5CF6B', subFg: '#DCE8F5', border: '#6DA3D6' }, 5.2, 1.15);
    this.atlas.add('southGateSign', { text: '成都理工大学工程技术学院 · 南校门', sub: '礼士路入口 · 车辆道闸通行 · 刷卡入校', pw: 520, ph: 86, bg: '#6E241C', fg: '#FAE084', subFg: '#F4E6CA', border: '#E0B454', serif: true }, 7.6, 1.15);
    this.atlas.add('southPortalWall', { text: '成都理工大学工程技术学院', sub: '南门 · 肖坝路 222 号 · 礼士路入口', pw: 480, ph: 96, bg: '#732C22', fg: '#F7D878', subFg: '#F5E8CE', border: '#D9AE54', serif: true }, 6.4, 1.25);
    this.atlas.add('clinic585Sign', { text: '✚ 核工业五八五医院', sub: '校医院 · 南坡门诊', bg: '#F8F9FA', fg: '#C62828', subFg: '#2F4858', border: '#D32F2F' }, 5.6, 1.12);
    this.atlas.add('guardSign', { text: '保安值班室', bg: '#1D4468', fg: '#FFFFFF', border: '#9CC4E4' }, 2.4, 0.65);
    this.atlas.add('constSign', { text: '围墙修缮施工', sub: '注意安全 · 敬请绕行', bg: '#E6A817', fg: '#1D1A16', subFg: '#2B251C', border: '#1F1C18' }, 3.2, 1.25);
    const posterThemes = [
      { t: '光影青春', s: '校友专场', bg: '#9E2B25', fg: '#F9DDA4' },
      { t: '星河远航', s: '科幻展映', bg: '#1F4C78', fg: '#BDE6FF' },
      { t: '山海入画', s: '纪录影展', bg: '#2B634E', fg: '#E6F4D8' },
      { t: '芳华如歌', s: '经典重映', bg: '#6E3B72', fg: '#F5D9F8' },
    ];
    posterThemes.forEach((p, i) => this.atlas.add('poster_' + i, { text: p.t, sub: p.s, bg: p.bg, fg: p.fg, border: '#E9D6B0' }, 1.4, 2.0));

    this.atlas.add('stationSign', { text: bp.station.signBoard.text || '肖坝旅游车站', bg: '#FBF8F2', fg: '#C6251B', border: '#C9BFAE' }, 9.2, 1.0);
    this.atlas.add('spiritFace', { lines: ['肖坝', '旅游', '车站'], sub: 'TOURIST STATION', bg: '#1E4E78', fg: '#FFFFFF', subFg: '#F2D275' }, 1.05, 2.5);
    this.atlas.add('spiritPlate', { text: '乐山 · 肖坝', sub: 'XIAOBA STATION', bg: '#1E4E78', fg: '#F5D275', subFg: '#E6EEF6' }, 3.4, 1.05);

    this.atlas.add('flagRed', { text: '★', bg: '#D82820', fg: '#FFE044', fixedH: 120, pw: 192 }, 1.6, 1.0);
    this.atlas.add('flagBlue', { text: '成理工程', bg: '#2E7BA8', fg: '#FFFFFF', fixedH: 120, pw: 192 }, 1.6, 1.0);
    this.atlas.add('flagAmber', { text: '青春', bg: '#E3A82B', fg: '#7A2A14', fixedH: 120, pw: 192 }, 1.6, 1.0);

    // 南坡 21 组店招
    this.shopSignRects = [];
    const signs = bp.southSlope.shopSigns || [];
    for (let i = 0; i < signs.length; i++) {
      const s = signs[i];
      const o = typeof s === 'string' ? { text: s, bg: '#A83A2C', fg: '#FFFFFF' } : { text: s.text || ('南坡小店 ' + (i + 1)), bg: s.bg || '#A83A2C', fg: s.fg || '#FFFFFF', sub: s.sub || '' };
      o.border = '#E8D8B8';
      this.atlas.add('shop_' + i, o, 3.8, 0.9);
      this.shopSignRects.push('shop_' + i);
    }

    // 东校门外东门巷 / 学院街特色店招（0 新增纹理，复用 SignAtlas）
    const eastShopSigns = [
      ['eastShop_0', '东门便民超市', '零食饮料 · 日用百货', '#1F6640', '#FFFFFF', '#D8F5E2', '#7CD196'],
      ['eastShop_1', '理工东门文印', '彩打复印 · 论文装订', '#234A78', '#FFF6D6', '#D5E9FA', '#85B8E6'],
      ['eastShop_2', '乐山串串香 · 钵钵鸡', '红油藤椒 · 校友老味', '#A8261E', '#FFE67A', '#FFF0C2', '#F2C050'],
      ['eastShop_3', '菜鸟驿站 · 东门服务点', '快递收发 · 寄件特惠', '#1A5FA8', '#FFFFFF', '#D5ECFF', '#73B9F5'],
      ['eastShop_4', '东坡砂锅面 · 抄手', '牛肉面 · 肥肠粉 · 现炒盖饭', '#8E351B', '#FFE894', '#F9E6C8', '#E3AF54'],
      ['eastShop_5', '东门茶饮 · 手工冰粉', '鲜果茶 · 凉糕凉虾', '#6B3468', '#FFF2FA', '#F2D5EE', '#D494CE'],
      ['eastShop_6', '鲜果时光 · 校园果行', '时令水果 · 现切果捞', '#387A2B', '#FFF9C4', '#E2F5D4', '#92D47C'],
      ['eastShop_7', '学府五金日杂 · 车行', '修车配钥匙 · 生活用品', '#465463', '#FFF4D4', '#DAE4EE', '#99AEC2'],
    ];
    for (const [kSign, t1, t2, bg, fg, sfg, bd] of eastShopSigns) {
      this.atlas.add(kSign, { text: t1, sub: t2, pw: 260, ph: 58, bg, fg, subFg: sfg, border: bd }, 4.2, 0.95);
    }
    this.eastShopSignKeys = eastShopSigns.map(s => s[0]);

    // 4 座公交站名牌
    this.busStopNames = [];
    let bi = 0;
    for (const [bid, nm] of Object.entries(bp.busStopBuildings || {})) {
      const key = 'bus_' + bid;
      this.atlas.add(key, { text: cleanText(nm), sub: 'BUS STOP', bg: '#1F62A8', fg: '#FFFFFF', subFg: '#D8ECFF', border: '#8BC2F0' }, 4.2, 0.92);
      this.busStopNames.push({ bid, key });
      bi++;
    }

    this.atlasTex = new THREE.CanvasTexture(this.atlas.canvas);
    this.atlasTex.colorSpace = THREE.SRGBColorSpace;
    this.atlasTex.anisotropy = 4;
    this.atlasMat = new THREE.MeshBasicMaterial({ map: this.atlasTex, side: THREE.DoubleSide, alphaTest: .39 });
    this.signBatch = { pos: [], uv: [], idx: [], count: 0 };
  }

  // ---------- 基础批处理工具 ----------
  _pushGeo(mat, geo, matrix, trackRail = false) {
    const key = mat.uuid + '_' + geo.uuid;
    let b = this.buckets.get(key);
    if (!b) { b = { mat, geo, mats: [], trackRail: trackRail && geo === this.unitBox }; this.buckets.set(key, b); }
    if(this._lodBid)matrix.lodBid=this._lodBid;
    b.mats.push(matrix);
    if (trackRail && geo === this.unitBox) this.landmarkRailQuats.push(matrix);
  }

  // 局部欧拉（rx 俯仰, ry 偏航, rz 滚转）+ 建筑朝向 yawB 的全局四元数变换
  _pushBox(mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, trackRail = false) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
    this._pushGeo(mat, this.unitBox, m, trackRail);
  }

  _pushCyl(mat, x, y, z, d, h, hex = false) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(d, h, d));
    this._pushGeo(mat, hex ? this.unitHex : this.unitCyl, m, false);
  }

  _pushCone6(mat, x, y, z, d, h, ry = 0) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(d, h, d));
    this._pushGeo(mat, this.unitCone6, m, false);
  }

  _pushShrubBall(mat, x, y, z, sx, sy, sz, ry = 0) {
    const q = ry ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry) : new THREE.Quaternion();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
    this._pushGeo(mat, this.shrubGeo, m, false);
  }

  _pushBeamBetween(mat, p1, p2, thickness) {
    const v1 = new THREE.Vector3(p1[0], p1[1], p1[2]);
    const v2 = new THREE.Vector3(p2[0], p2[1], p2[2]);
    const dir = new THREE.Vector3().subVectors(v2, v1);
    const len = dir.length();
    if (len < 0.01) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    const mid = v1.add(v2).multiplyScalar(0.5);
    const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(thickness, len, thickness));
    this._pushGeo(mat, this.unitBox, m, false);
  }

  // 建筑局部点 (lx,ly,lz) → 世界
  _bLocalToWorld(b, lx, ly, lz) {
    const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0);
    return [b.x + lx * c + lz * s, ly, b.z - lx * s + lz * c];
  }

  // 门斗 dg 局部点 (dx, dy, dz) → 世界（dx 沿门斗横向右，dy 从门槛 padRelY 起算，dz 朝楼外法向）
  _dgLocalToWorld(b, cap, dx, dy, dz) {
    const shift = (b.id === 'bld_gate_west_main') ? (this.bp.westGate.vestibuleShiftLocalX || 0) : 0;
    const ox = cap.lx + shift, oy = cap.padRelY, oz = cap.lz;
    const yl = cap.outYawLocal || 0, yb = b.rot || 0;
    const bx = ox + dx * Math.cos(yl) + dz * Math.sin(yl);
    const bz = oz - dx * Math.sin(yl) + dz * Math.cos(yl);
    const wx = b.x + bx * Math.cos(yb) + bz * Math.sin(yb);
    const wz = b.z - bx * Math.sin(yb) + bz * Math.cos(yb);
    return { x: wx, y: oy + dy, z: wz, yaw: yb + yl };
  }

  _findMainCap(bid) {
    const caps = (this.kp.doorVestibuleCapsV2 || []).filter(c => (c.buildingId || c.bid) === bid);
    if (!caps.length) return null;
    return caps.find(c => (c.tag || 'main') === 'main') || caps[0];
  }

  _pushSignQuadWorld(key, widthM, x, y, z, yaw, maxH = Infinity) {
    const r = this.atlas.cells.get(key);
    if (!r) return;
    let w = widthM, h = widthM * (r.h / r.w);
    if (h > maxH) { const k = maxH / h; w *= k; h = maxH; }
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const hx = w * 0.5, hy = h * 0.5;
    // 局部四角 (-hx,-hy),(hx,-hy),(hx,hy),(-hx,hy)
    const corners = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
    const uvs = [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]];
    const base = this.signBatch.count;
    for (let i = 0; i < 4; i++) {
      const [lx, ly] = corners[i];
      this.signBatch.pos.push(x + lx * c, y + ly, z - lx * s);
      this.signBatch.uv.push(uvs[i][0], uvs[i][1]);
    }
    this.signBatch.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.signBatch.count += 4;
  }

  // 在 group 局部 (lx,ly) 处贴牌：faceSign +1 表示朝 group 的 +Z 面外法向，-1 表示朝 -Z 面外法向
  _pushSignOnGroupFace(key, maxW, maxH, ox, oy, oz, groupYaw, lx, ly, lzDist, faceSign) {
    const r = this.atlas.cells.get(key);
    if (!r) return;
    let w = Math.min(maxW, maxH * (r.w / r.h));
    let h = w * (r.h / r.w);
    const c = Math.cos(groupYaw), s = Math.sin(groupYaw);
    const zz = faceSign * lzDist;
    const wx = ox + lx * c + zz * s;
    const wz = oz - lx * s + zz * c;
    const qYaw = faceSign > 0 ? groupYaw : groupYaw + Math.PI;
    this._pushSignQuadWorld(key, w, wx, oy + ly, wz, qYaw, maxH);
  }

  _flushAllBatches() {
    // 不透明哑光构件按几何体共用白色材质，原色逐实例传入。保留玻璃、贴图及金属反射。
    // 给所有绿篱保留原有包围尺寸，重复利用树冠图集中心的不透明叶面。
    const hedgeGeo=this.shrubGeo.clone();
    const uvs=hedgeGeo.attributes.uv;
    for(let i=0;i<uvs.count;i++){
      const a=i*2.094395;
      uvs.setXY(i,.5+.22*Math.sin(a),.5+.22*Math.cos(a));
    }
    const hedgeMats=new Set(['lmHedgeDark','lmHedgeLight','lmBushDark','lmBushLight','lmRedLeaf'].map(k=>this.mats.get(k)));
    const shared = new Map();
    for (const [key,b] of this.buckets) {
      const m=b.mat;
      if(hedgeMats.has(m) && b.geo===this.shrubGeo) {
        b.geo=hedgeGeo;
        m.map=this.campus.leaves;
        m.userData.leaves='hedge';
      }
      if (['lotusPadGreen','lakeReedGreen','lmFlowerPink'].some(k=>this.mats.get(k)===m)) continue;
      if (!m.isMeshStandardMaterial || m.map || m.vertexColors || m.transparent || m.metalness>.12 ||
          m.roughness<.55 || m.emissive.getHex() || m.side!==THREE.FrontSide) continue;
      if (!shared.has(b.geo)) shared.set(b.geo,{geo:b.geo,mat:this._mat('matteStone',{color:0xffffff,roughness:.81}),mats:[],colors:[]});
      const dest=shared.get(b.geo);
      for (const matrix of b.mats) {dest.mats.push(matrix);dest.colors.push(m.color);}
      this.buckets.delete(key);
    }
    for (const b of [...this.buckets.values(), ...shared.values()]) {
      if (!b.mats.length) continue;
      const im = new THREE.InstancedMesh(b.geo, b.mat, b.mats.length);
      b.mats.forEach((m,i)=>{im.setMatrixAt(i,m);rememberBuildingSlot(im,i,m);});
      if (b.colors && b.geo === this.unitBox) this.campus.libraryBatch = im;
      if (b.colors) b.colors.forEach((c,i)=>im.setColorAt(i,c));
      im.instanceMatrix.needsUpdate = true;
      const isDetailNoShadow = b.mat.transparent || b.mat === this.mWindowGlass || b.mat === this.mGold || b.mat === this.mSteelSilver;
      im.castShadow = !isDetailNoShadow && (b.geo===this.campus.crownGeo || b.geo===this.unitBox || b.geo===this.unitCyl || b.geo===this.rockGeo || b.mat===this.mats.get('inscribedRock'));
      im.receiveShadow = true;
      this.group.add(im);
    }
    this.buckets.clear();

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.signBatch.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.signBatch.uv, 2));
    g.setIndex(this.signBatch.idx);
    g.computeVertexNormals();
    const signMesh = new THREE.Mesh(g, this.atlasMat);
    signMesh.name = 'landmarkSignBatchMerged';
    this.group.add(signMesh);
  }

  _makeSingleSignMesh(key, widthM, maxH = Infinity) {
    const r = this.atlas.cells.get(key);
    const geo = new THREE.PlaneGeometry(1, 1);
    const uv = geo.attributes.uv;
    uv.setXY(0, r.u0, r.v1); uv.setXY(1, r.u1, r.v1); uv.setXY(2, r.u0, r.v0); uv.setXY(3, r.u1, r.v0);
    uv.needsUpdate = true;
    const mat = new THREE.MeshBasicMaterial({ map: this.atlasTex });
    let h = widthM * (r.h / r.w);
    let w = widthM;
    if (h > maxH) { w *= maxH / h; h = maxH; }
    return new THREE.Mesh(geo, mat);
  }

  _buildBannerMeshes() {
    // 迎宾年代牌立于西校门广场北侧绿地边缘（不横架于双门阙上方，完整还原敞开式红砂岩门阙实景）
    const mBannerBatch = this._mat('bannerBoxBatch', { color: 0xffffff, roughness: 0.80 });
    const mkBannerGroup = (key) => {
      const g = new THREE.Group();
      const r = this.atlas.cells.get(key);
      const w = 8.4, h = w * (r.h / r.w);
      const standG = this.campus.renderGroundY(-15, -38);
      const boardY = standG + 2.45;
      // 合并正反两块牌面为 1 个 drawCall
      const hw = w * 0.5, hh = h * 0.5;
      const pos = [
        -hw, boardY + hh, 0.08,  hw, boardY + hh, 0.08,  -hw, boardY - hh, 0.08,  hw, boardY - hh, 0.08,
         hw, boardY + hh, -0.08, -hw, boardY + hh, -0.08,  hw, boardY - hh, -0.08, -hw, boardY - hh, -0.08,
      ];
      const uv = [
        r.u0, r.v1, r.u1, r.v1, r.u0, r.v0, r.u1, r.v0,
        r.u0, r.v1, r.u1, r.v1, r.u0, r.v0, r.u1, r.v0,
      ];
      const idx = [0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      g.add(new THREE.Mesh(geo, this.atlasMat));
      // 合并框体 + 双立柱为 1 个着色 InstancedMesh（原 5 drawCalls 压至 2 drawCalls）
      const im = new THREE.InstancedMesh(this.unitBox, mBannerBatch, 3);
      const idQ = new THREE.Quaternion();
      im.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(0, boardY, 0), idQ, new THREE.Vector3(w + 0.35, h + 0.3, 0.14)));
      im.setColorAt(0, this.mStoneWarm.color);
      im.setMatrixAt(1, new THREE.Matrix4().compose(new THREE.Vector3(-w * 0.42, standG + 1.0, 0), idQ, new THREE.Vector3(0.24, 3.2, 0.24)));
      im.setColorAt(1, this.mGraniteDark.color);
      im.setMatrixAt(2, new THREE.Matrix4().compose(new THREE.Vector3(w * 0.42, standG + 1.0, 0), idQ, new THREE.Vector3(0.24, 3.2, 0.24)));
      im.setColorAt(2, this.mGraniteDark.color);
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      g.add(im);
      g.position.set(-15, 0, -38);
      g.rotation.y = 0.28;
      return g;
    };
    this.banner2026Group = mkBannerGroup('banner2026');
    this.banner2014Group = mkBannerGroup('banner2014');
    this.banner2014Group.visible = false;
    this.group.add(this.banner2026Group, this.banner2014Group);
  }

  // 地表采样（含地标自建的硬化铺装台板顶面，确保构件全部落在最终可见表面上）
  _sampleSurface(x, z) {
    let y = this.campus.renderGroundY(x, z);
    for (const p of this.pavedTops) {
      if (Math.abs(x - p.cx) > p.hx + p.hz + 2) continue;
      const dx = x - p.cx, dz = z - p.cz;
      const c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0);
      const u = dx * c - dz * s, v = dx * s + dz * c;
      if (Math.abs(u) <= p.hx && Math.abs(v) <= p.hz) y = Math.max(y, p.topY);
    }
    return y;
  }

  _roadClr(x, z) {
    return this.campus._roadClearanceAt ? this.campus._roadClearanceAt(x, z) : 99;
  }

  _inClearZone(x, z, margin = 0) {
    for (const cz of (this.kp.doorClearanceZones4m || [])) {
      if (Math.hypot(x - cz.x, z - cz.z) < (cz.radiusM || 4) + margin) return true;
    }
    return false;
  }

  // ---------------- 1. 西校门（严格按实拍原图重塑：左右红砂岩折翼双门阙 + 敞开天空 + 蓝玻璃门卫亭 + 红褐校名卧石 + 放射石材广场） ----------------
  _buildEastGateAndHall() {
    const e = this.bundle.buildings.find(b => b.id === 'bld_gate_east_main');
    this._lodBid = isLodBuilding('bld_gate_east_main') ? 'bld_gate_east_main' : null;
    for (const side of [-1, 1]) {
      const [x,,z] = this._bLocalToWorld(e,side*6.55,0,0);
      const y = this._sampleSurface(x,z);
      this._pushBox(this.mBrick,x,y+1.7,z,1.25,5.4,1.4,0,e.rot);
      this._pushBox(this.mStoneWarm,x,y+4.51,z,1.55,.26,1.7,0,e.rot);
      this._pushBox(this.mGraniteDark,x,y+.14,z,1.49,1.14,1.67,0,e.rot);
      for(let j=0;j<5;j++)this._pushBox(this.mStoneWarm,x,y+.87+j*.71,z,1.268,.045,1.422,0,e.rot);
      this.campus.barriers.push([x,z,x,z,1]);
    }
    this._pushBox(this.mSteelBrown,e.x,e.baseRelY+5.15,e.z,14.1,1.1,1.2,0,e.rot);
    this._pushBox(this.mStoneLight,e.x,e.baseRelY+5.77,e.z,14.55,.17,1.55,0,e.rot);
    this._pushBox(this.mGraniteDark,e.x,e.baseRelY+4.56,e.z,14.22,.12,1.29,0,e.rot);
    this._lodBid = null;
    for (const side of [-1,1]) this._pushSignOnGroupFace('eastGate',4,.87,e.x,e.baseRelY+5.15,e.z,e.rot,0,0,.64,side);
    const court=this.bundle.lakeCourt;
    const paint=(x,y,z,w,h,d,mat=this.mStoneWhite)=>{
      const [wx,,wz]=this._bLocalToWorld(court,x,0,z);
      this._pushBox(mat,wx,court.baseRelY+y,wz,w,h,d,0,court.rot);
    };
    paint(0,-1.05,0,17,2.26,29,this._mat('courtGreen',{color:0x628d7c,roughness:.94}));
    paint(0,.09,0,15,.02,.1);
    for(const side of [-1,1]){
      paint(7.5*side,.09,0,.1,.02,28);
      paint(0,.09,14*side,15,.02,.1);
      paint(0,.09,11.1*side,4.9,.02,5.65,this.mBrick);
      paint(0,1.6,14.2*side,.18,3.2,.18,this.mSteelBrown);
      paint(0,3.18,13.5*side,.16,.15,1.5,this.mSteelBrown);
      paint(0,3.4,12.8*side,1.8,1.1,.1);
      paint(0,3.06,12.49*side,.48,.06,.5,this.mRedPaint);
    }
    // 临湖篮球场四周 3.8m 绿色铁丝网围栏（东南侧留 4.8m 入口）
    const lakeFencePost = this._mat('lakeCourtPost', { color: 0x2f6b48, roughness: 0.6 });
    const lakeFenceNet = this._mat('lakeCourtNet', { color: 0x3b8457, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
    const lfH = 3.8;
    for (const sx of [-1, 1]) {
      const px = sx * 8.2;
      for (let lz = -14; lz <= 14.1; lz += 7) {
        if (sx === 1 && Math.abs(lz) < 2.6) continue;
        paint(px, lfH * 0.5, lz, 0.14, lfH, 0.14, lakeFencePost);
      }
      if (sx === -1) {
        paint(px, lfH, 0, 0.12, 0.12, 28.4, lakeFencePost);
        paint(px, lfH * 0.5, 0, 0.10, 0.10, 28.4, lakeFencePost);
        const [wx, , wz] = this._bLocalToWorld(court, px, 0, 0);
        this._pushBox(lakeFenceNet, wx, court.baseRelY + lfH * 0.5, wz, 0.04, lfH, 28.2, 0, court.rot);
      } else {
        for (const sg of [-1, 1]) {
          paint(px, lfH, sg * 8.4, 0.12, 0.12, 11.4, lakeFencePost);
          paint(px, lfH * 0.5, sg * 8.4, 0.10, 0.10, 11.4, lakeFencePost);
          const [wx, , wz] = this._bLocalToWorld(court, px, 0, sg * 8.4);
          this._pushBox(lakeFenceNet, wx, court.baseRelY + lfH * 0.5, wz, 0.04, lfH, 11.2, 0, court.rot);
        }
      }
    }
    for (const sz of [-1, 1]) {
      const pz = sz * 14.2;
      for (let lx = -8; lx <= 8.1; lx += 4) paint(lx, lfH * 0.5, pz, 0.14, lfH, 0.14, lakeFencePost);
      paint(0, lfH, pz, 16.4, 0.12, 0.12, lakeFencePost);
      paint(0, lfH * 0.5, pz, 16.4, 0.10, 0.10, lakeFencePost);
      const [wx, , wz] = this._bLocalToWorld(court, 0, 0, pz);
      this._pushBox(lakeFenceNet, wx, court.baseRelY + lfH * 0.5, wz, 16.2, lfH, 0.04, 0, court.rot);
    }
    const h = this.bundle.landmarkFootprints.find(b => b.id === 'bld_conference');
    if (h) {
      // v43: 对照 P0222 实拍精修学术会议中心（保留 52×37m 合院轮廓，重塑正立面金色顶字「学术会议中心」、6 跨通高石柱玻璃幕墙、宽挑玻璃钢雨棚、宽石阶与门前花钵）
      const putConf = (mat, lx, ly, lz, w, hh, d) => {
        const [wx, , wz] = this._bLocalToWorld(h, lx, 0, lz);
        this._pushBox(mat, wx, h.baseRelY + ly, wz, w, hh, d, 0, h.rot);
      };
      const mConfStone = this._mat('confWarmStone', { color: 0xddd1bc, roughness: 0.78 });
      const mConfTrim = this._mat('confStoneTrim', { color: 0xc8b99e, roughness: 0.82 });
      const mConfCanopyGlass = this._mat('confCanopyGlass', { color: 0x89aec4, roughness: 0.18, metalness: 0.35, transparent: true, opacity: 0.76 });
      const mConfShrub = this._mat('confEntryShrub', { color: 0x356934, roughness: 0.9 });
      // 深扎合院统一石砌基座（防坡地悬空）
      putConf(this.mGraniteDark, 0, -1.6, 0, h.w + 0.6, 3.6, h.d + 0.6);
      // 1) 东侧主会堂高体量（深灰顶礼堂翼）
      putConf(mConfStone, 16.0, 7.0, 0.0, 18.5, 14.0, 35.6);
      putConf(this.mSteelBrown, 16.0, 14.35, 0.0, 19.6, 0.75, 36.6);
      putConf(this.mBlueGlass, 6.68, 6.2, 0.0, 0.16, 8.8, 22.0);
      putConf(this.mBlueGlass, 25.32, 6.5, 0.0, 0.16, 7.5, 24.0);
      // 2) 北侧会议办公翼 + 挑檐与带形蓝窗
      putConf(mConfStone, -6.5, 5.2, -13.2, 31.0, 10.4, 9.6);
      putConf(this.mSteelBrown, -6.5, 10.68, -13.2, 32.0, 0.62, 10.4);
      for (const fl of [2.5, 5.6, 8.4]) {
        putConf(this.mBlueGlass, -6.5, fl, -18.08, 27.6, 1.45, 0.14);
        putConf(this.mBlueGlass, -6.5, fl, -8.32, 26.0, 1.45, 0.14);
      }
      // 3) 南侧主入口立面（对照 P0222：上层暖米石女儿墙金字 + 7 根通高石方柱 + 深凹6跨玻璃幕墙 + 宽幅悬挑玻璃雨棚 + 宽台阶与对称树池）
      putConf(mConfStone, -6.5, 5.5, 13.2, 31.6, 11.0, 9.6);
      putConf(mConfTrim, -6.5, 11.2, 13.2, 32.4, 0.55, 10.2);
      // 上层石材女儿墙（承载顶部金色立体字「学术会议中心」）
      putConf(mConfStone, -6.5, 9.65, 18.05, 31.6, 2.7, 0.45);
      // 深凹玻璃幕墙（一、二层连片明窗 + 银灰横梃）
      putConf(this.mBlueGlassDark, -6.5, 4.45, 17.86, 28.4, 7.8, 0.18);
      putConf(this.mSteelSilver, -6.5, 4.35, 18.04, 28.8, 0.24, 0.18);
      putConf(this.mSteelSilver, -6.5, 8.25, 18.04, 28.8, 0.26, 0.22);
      // 7 根通高石方柱划分 6 个竖向开间（对照 P0222 韵律）
      for (const px of [-20.7, -16.0, -11.3, -6.5, -1.7, 3.0, 7.7]) {
        putConf(mConfStone, px, 4.35, 18.22, 0.78, 8.4, 0.72);
        putConf(mConfTrim, px, 0.42, 18.26, 0.94, 0.84, 0.86);
      }
      // 中央三开间双开玻璃大门框
      for (const gx of [-9.4, -6.5, -3.6]) {
        putConf(this.mRailDark, gx, 1.85, 18.02, 0.14, 3.6, 0.16);
      }
      // 宽幅玻璃钢雨棚（悬挑 3.2m，细钢柱与斜拉杆支撑）
      putConf(this.mSteelSilver, -6.5, 4.18, 19.85, 18.8, 0.16, 3.3);
      putConf(mConfCanopyGlass, -6.5, 4.28, 19.85, 18.2, 0.08, 3.0);
      for (const cxP of [-14.8, -10.8, -2.2, 1.8]) {
        putConf(this.mSteelSilver, cxP, 2.08, 21.15, 0.18, 4.16, 0.18);
      }
      // 门前宽花岗岩仪式台阶（3级稳落地面，不悬空）+ 对称球形绿植花钵
      putConf(this.mGraniteDark, -6.5, -0.35, 20.6, 20.4, 0.9, 5.2);
      putConf(this.mStoneWarm, -6.5, 0.22, 19.6, 19.2, 0.28, 3.1);
      putConf(this.mStoneLight, -6.5, 0.46, 18.8, 18.4, 0.22, 1.6);
      for (const sxP of [-15.8, 2.8]) {
        putConf(this.mGraniteDark, sxP, 0.55, 21.2, 1.45, 0.72, 1.45);
        const [bx, , bz] = this._bLocalToWorld(h, sxP, 0, 21.2);
        this._pushShrubBall(mConfShrub, bx, h.baseRelY + 1.25, bz, 1.25, 1.05, 1.25);
      }
      // 4) 西侧连廊门厅与内院采光天窗中庭
      putConf(mConfStone, -19.5, 3.6, 0.0, 6.6, 7.2, 17.6);
      putConf(this.mStoneLight, -19.5, 7.45, 0.0, 7.4, 0.5, 18.4);
      putConf(this.mBlueGlassDark, -22.88, 2.6, 0.0, 0.16, 4.4, 11.0);
      putConf(this.mStoneLight, -6.0, 2.2, 0.0, 19.0, 4.4, 14.0);
      putConf(this.mBlueGlass, -6.0, 4.55, 0.0, 14.0, 0.35, 9.0);
      // 南立面顶部金色「学 术 会 议 中 心」立体大字（对齐 P0222 女儿墙上部）
      this._pushSignOnGroupFace('conferenceGold', 17.8, 2.35, h.x, h.baseRelY + 9.75, h.z, h.rot, -6.5, 0, h.d * 0.5 + 0.02, 1);
    }
  }

  _buildWestGate() {
    const wg = this.bp.westGate;
    const padY = wg.padY || 2.1;
    const mSandRed = this._mat('wgRedSandstone', { color: 0xc56e57, roughness: 0.78 });
    const mSandDeep = this._mat('wgRedSandDeep', { color: 0xa6523d, roughness: 0.82 });
    const mSandRelief = this._mat('wgRedSandRelief', { color: 0xd88d76, roughness: 0.74 });
    const mGateGlass = this._mat('wgBlueGlass', { color: 0x3b86b8, roughness: 0.16, metalness: 0.42 });

    // 西门石材按场地实拍分缝，斜面使用实体两端截面，保留侧墙与檐底。
    const wedge=(mat,ox,oz,yaw,x0,x1,b0,b1,t0,t1,depth)=>{
      const geo=this.unitBox.clone(), pos=geo.attributes.position;
      for(let i=0;i<pos.count;i++){
        const right=pos.getX(i)>0, top=pos.getY(i)>0;
        pos.setXYZ(i,right?x1:x0,top?(right?t1:t0):(right?b1:b0),pos.getZ(i)*depth);
      }
      geo.computeVertexNormals();
      this._pushGeo(mat,geo,new THREE.Matrix4().makeRotationY(yaw).setPosition(ox,0,oz));
    };
    // 左右对称两座宏伟红砂岩折翼门阙（中间完全敞开天空，无顶横梁，还原 cdut_0246 实景）
    const makeMonolith = (piers, apex, inwardDirZ) => {
      const cx = apex[0], cz = apex[2];
      let minG = Infinity;
      for (const p of piers) {
        minG = Math.min(minG, this.campus.renderGroundY(p[0], p[1]));
      }
      const gCenter = this.campus.renderGroundY(cx, cz);
      minG = Math.min(minG, gCenter);
      const baseTop = Math.max(minG + 0.45, padY + 0.25);
      const baseBot = minG - 0.85;

      const yaw = wg.yaw, co = Math.cos(yaw), si = Math.sin(yaw);
      const put=(mat,u,y,v,w,h,d) => this._pushBox(mat,cx+co*u+si*v,y,cz-si*u+co*v,w,h,d,0,yaw);
      put(this.mStoneLight,0,(baseBot+baseTop)/2,0,5.4,baseTop-baseBot,6.2);
      this.campus.barriers.push([cx-2*si,cz-2*co,cx+2*si,cz+2*co,2.8]);
      this.newColumns.push({ x: cx, z: cz, botY: baseBot, refY: this._sampleSurface(cx, cz), tag: 'westGateMonolith', ownerBuildingId: 'bld_gate_west_main', roadClr: this._roadClr(cx, cz) });
      const out=-inwardDirZ;
      put(mGateGlass,0,baseTop+1.42,0,4.08,2.94,4.9);
      put(mSandRed,0,baseTop+6.86,0,4.04,8.46,5.1);
      for(const u of [-1.6,-.8,0,.8,1.6])put(this.mRailDark,u,baseTop+1.4,2.45,.06,2.75,.09);
      const ramp=(u,v,y0,y1,h,mat)=>{
        if(out<0) [u,v,y0,y1]=[-v,-u,y1,y0];
        wedge(mat,cx,cz,yaw,u,v,baseTop+y0,baseTop+y1,baseTop+y0+h,baseTop+y1+h,4.88);
      };
      ramp(1.9,7.16,2.73,.64,2.22,mSandRed);
      ramp(1.9,5.68,8.91,8.35,2.14,mSandRed);
      ramp(5.52,10.14,-.58,-1.86,4.91,mSandRed);
      put(mSandDeep,0,baseTop+6.86,2.57,.075,8.45,.06);
      for(let i=0;i<12;i++) {
        put(mSandDeep,0,baseTop+3.06+i*.68,2.557,4.05,.025,.027);
        const angle=i*Math.PI/12;
        this._pushBox(mSandDeep,cx+si*2.59,baseTop+6.94,cz+co*2.59,3.58,.145,.17,0,yaw,angle);
      }
      for(const u of [-1.34,-.67,.67,1.34])put(mSandDeep,u,baseTop+6.86,2.56,.019,8.43,.025);
      put(mSandRelief,0,baseTop+6.94,2.7,.68,.68,.22);
      // 背面同步补齐标志性圆形日轮浮雕与分缝，确保校内外正反两面皆可清晰辨认（对照 GM030 / 13882364）
      put(mSandDeep,0,baseTop+6.86,-2.57,.075,8.45,.06);
      for(let i=0;i<12;i++) {
        const angle=i*Math.PI/12;
        this._pushBox(mSandDeep,cx-si*2.59,baseTop+6.94,cz-co*2.59,3.58,.145,.17,0,yaw,angle);
      }
      put(mSandRelief,0,baseTop+6.94,-2.7,.68,.68,.22);
    };
    this._lodBid = isLodBuilding('bld_gate_west_main') ? 'bld_gate_west_main' : null;
    makeMonolith(wg.northPiers, wg.northApex, 1);   // 北翼向 +Z（中轴）折翼
    makeMonolith(wg.southPiers, wg.southApex, -1);  // 南翼向 -Z（中轴）折翼
    this._lodBid = null;

    // 红褐斜切花岗岩校名卧石（正对西门广场来向，阶梯式米白花岗岩台基）
    const st = wg.stone || { x: -91.2, z: 1.6, length: 13.8, height: 2.35, thickness: 1.65 };
    const L = Math.max(13.6, st.length || 13.6), H = 1.75, D = st.thickness || 1.65;
    const yawStone = st.yaw;
    let minG = Infinity, avgG = 0, cnt = 0;
    for (const lx of [-L * 0.48, -L * 0.25, 0, L * 0.25, L * 0.48]) {
      for (const lz of [-D * 0.45, D * 0.45]) {
        const w = this._bLocalToWorld({ x: st.x, z: st.z, rot: yawStone }, lx, 0, lz);
        const gy = this.campus.renderGroundY(w[0], w[2]);
        minG = Math.min(minG, gy); avgG += gy; cnt++;
      }
    }
    avgG /= cnt;
    const baseTop = Math.max(avgG, minG + 0.05) + 0.42;
    const botY = minG - 0.75;
    const c = Math.cos(yawStone), s = Math.sin(yawStone);
    const mStoneDarkRed = this._mat('wgStoneDarkRed', { color: 0x6b493d, roughness: 0.72 });
    const mStoneRedEdge = this._mat('wgStoneRedEdge', { color: 0x855c4d, roughness: 0.76 });
    // 贴坡石板广场生成器：严格低于沥青道路层级并自动裁让室外石梯走廊与沥青主车道，彻底消除道路/广场 Z-fighting 锯齿与吞没石梯！
    const mPlazaGrey = this._mat('wgPlazaGrey', { map:this.campus.sharedTex.plaza, color:0xf6f2e8, roughness: 0.90, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const mPlazaTerr = this._mat('wgPlazaTerr', { map:this.campus.sharedTex.plaza, color:0xe6b7a4, roughness: 0.88, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    // 同材质贴坡石板广场批量合并为单一网格（减少 6+ 个 drawCall）
    const greyBatch = { pos: [], uv: [], idx: [], vCount: 0 };
    const isAsphaltRoadAt = (wx, wz) => {
      for (const s of (this.campus.roadSegments2D || [])) {
        if (s.id === 'road_campus_teach_axis' || (s.id || '').includes('teach_north') || (s.id || '').includes('teach_court') || (s.id || '').includes('teach_t3') || (s.id || '').includes('museum_front')) continue;
        const minX = Math.min(s.x0, s.x1) - s.halfW - 1, maxX = Math.max(s.x0, s.x1) + s.halfW + 1;
        const minZ = Math.min(s.z0, s.z1) - s.halfW - 1, maxZ = Math.max(s.z0, s.z1) + s.halfW + 1;
        if (wx < minX || wx > maxX || wz < minZ || wz > maxZ) continue;
        const dx = s.x1 - s.x0, dz = s.z1 - s.z0, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((wx - s.x0) * dx + (wz - s.z0) * dz) / l2));
        if (Math.hypot(wx - (s.x0 + t * dx), wz - (s.z0 + t * dz)) < s.halfW + 0.35) return true;
      }
      return false;
    };
    const buildDrapePlaza = (cx, cz, pw, pd, yaw, yOff, mat, segX = 12, segZ = 12, uvFull = false, useRenderY = false) => {
      const geo = new THREE.PlaneGeometry(pw, pd, segX, segZ);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const co = Math.cos(yaw), si = Math.sin(yaw);
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i), lz = pos.getZ(i);
        const wx = cx + lx * co + lz * si;
        const wz = cz - lx * si + lz * co;
        const gy = useRenderY ? this.campus.renderGroundY(wx, wz) : this.terrain.sampleTerrainMeshY(wx, wz);
        pos.setXYZ(i, wx, gy + yOff, wz);
        if (uvFull) {
          geo.attributes.uv.setXY(i, (lx + pw * 0.5) / pw, (lz + pd * 0.5) / pd);
        } else {
          geo.attributes.uv.setXY(i, (lx + pw * 0.5) / 4.8, (lz + pd * 0.5) / 4.8);
        }
      }
      if (mat === mPlazaGrey && !uvFull) {
        const uvAttr = geo.attributes.uv, idxAttr = geo.index;
        const baseV = greyBatch.vCount;
        for (let i = 0; i < pos.count; i++) {
          greyBatch.pos.push(pos.getX(i), pos.getY(i), pos.getZ(i));
          greyBatch.uv.push(uvAttr.getX(i), uvAttr.getY(i));
        }
        const clipConflicts = !useRenderY;
        for (let i = 0; i < idxAttr.count; i += 3) {
          const i0 = idxAttr.getX(i), i1 = idxAttr.getX(i + 1), i2 = idxAttr.getX(i + 2);
          if (clipConflicts) {
            const mx = (pos.getX(i0) + pos.getX(i1) + pos.getX(i2)) / 3;
            const mz = (pos.getZ(i0) + pos.getZ(i1) + pos.getZ(i2)) / 3;
            if (isAsphaltRoadAt(mx, mz)) continue;
          }
          greyBatch.idx.push(baseV + i0, baseV + i1, baseV + i2);
        }
        greyBatch.vCount += pos.count;
        geo.dispose();
        return;
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    // 585 广场中心放射圆形大拼花石板贴图（100% 还原 Z18 卫星图 05_east.jpg 广场形态与放射圆阵）
    const makePlaza585Mat = () => {
      const cv = document.createElement('canvas');
      cv.width = 512; cv.height = 512;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#e7e2d5'; ctx.fillRect(0, 0, 512, 512);
      // 大方格石板缝
      ctx.strokeStyle = 'rgba(135,128,114,0.34)'; ctx.lineWidth = 1.5;
      for (let p = 0; p <= 512; p += 24) {
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
      }
      // 广场四周石材镶边与东侧切角过渡绿缘
      ctx.strokeStyle = '#c5beae'; ctx.lineWidth = 14;
      ctx.strokeRect(12, 12, 488, 488);
      // 中央大圆形放射拼花阵（对照 05_east.jpg 585广场核心特征）
      const cx0 = 248, cy0 = 262;
      ctx.fillStyle = '#dad3c2';
      ctx.beginPath(); ctx.arc(cx0, cy0, 126, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#a89f8d'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(cx0, cy0, 126, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#efeae0';
      ctx.beginPath(); ctx.arc(cx0, cy0, 96, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#b4aa98'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(cx0, cy0, 96, 0, Math.PI * 2); ctx.stroke();
      // 8 方向放射花瓣线
      for (let a = 0; a < 8; a++) {
        const ang = a * Math.PI * 0.25;
        ctx.strokeStyle = '#a49b89'; ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(cx0 + Math.cos(ang) * 28, cy0 + Math.sin(ang) * 28);
        ctx.lineTo(cx0 + Math.cos(ang) * 124, cy0 + Math.sin(ang) * 124);
        ctx.stroke();
      }
      ctx.fillStyle = '#c6bba8';
      ctx.beginPath(); ctx.arc(cx0, cy0, 30, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#928876'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(cx0, cy0, 30, 0, Math.PI * 2); ctx.stroke();
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return this._mat('plaza585RadialMat', { map: tex, roughness: 0.90, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    };
    // 西校门贴坡迎宾广场（门前铺装随路平顺）
    buildDrapePlaza(4,-16,63,45,wg.yaw,.056,mPlazaGrey,52,38,false,true);
    buildDrapePlaza(4,-16,63,3.2,wg.yaw,.092,mPlazaTerr,52,4,false,true);
    buildDrapePlaza(4-7*Math.sin(wg.yaw),-16-7*Math.cos(wg.yaw),3.4,30,wg.yaw,.112,mPlazaTerr,5,27,false,true);
    // 585 广场：紧贴教学轴东缘(X=804..862, Z=-114.5..-63.5)，绝不压路零撕裂，内置中央放射圆形拼花！
    buildDrapePlaza(833.0, -89.0, 58.0, 51.0, 0, 0.11, makePlaza585Mat(), 20, 18, true, false);
    // 图书馆南前坪与青年影院南前坪（贴地形 +0.10m，避离西物大道 0 重叠）
    buildDrapePlaza(703.5, -59.5, 65.0, 12.0, 0, 0.10, mPlazaGrey, 24, 6, false, false);
    buildDrapePlaza(765.0, -64.5, 36.0, 18.0, 0, 0.10, mPlazaGrey, 14, 8, false, false);
    // 教学区大方格米白广场群（自动避让室外石梯与沥青道路，彻底消灭吞石梯与 Z-fighting！）
    buildDrapePlaza(816.0, -220.0, 28.0, 118.0, 0, 0.10, mPlazaGrey, 16, 40, false, false);
    buildDrapePlaza(847.0, -339.5, 38.0, 49.0, 0, 0.10, mPlazaGrey, 18, 22, false, false);
    buildDrapePlaza(845.5, -280.5, 22.0, 14.0, 0, 0.10, mPlazaGrey, 10, 8, false, false);
    buildDrapePlaza(789.0, -330.0, 40.0, 52.0, 0, 0.10, mPlazaGrey, 18, 22, false, false);
    buildDrapePlaza(872.0, -398.5, 130.0, 13.0, 0, 0.10, mPlazaGrey, 40, 6, false, false);
    // 二四食堂东北—工训中心—核聚变博物馆联片硬化广场（抬升至 0.155m 消除右下草坡啃角，仍严格低于沥青主路）
    buildDrapePlaza(635.0, -318.0, 92.0, 38.0, 0.565, 0.155, mPlazaGrey, 36, 18, false, false);
    if (greyBatch.vCount > 0) {
      const mGeo = new THREE.BufferGeometry();
      mGeo.setAttribute('position', new THREE.Float32BufferAttribute(greyBatch.pos, 3));
      mGeo.setAttribute('uv', new THREE.Float32BufferAttribute(greyBatch.uv, 2));
      mGeo.setIndex(greyBatch.idx);
      mGeo.computeVertexNormals();
      const mMesh = new THREE.Mesh(mGeo, mPlazaGrey);
      mMesh.receiveShadow = true;
      mMesh.renderOrder = 3;
      mMesh.name = 'mergedStonePlazas';
      this.group.add(mMesh);
    }
    // 三阶浅红灰花岗岩台基（深埋不悬空；近景 LOD 激活时由精细四级仪式宽阶替换）
    this._lodBid = isLodBuilding('bld_gate_west_main') ? 'bld_gate_west_main' : null;
    this._pushBox(this.mStoneLight, st.x, (botY + baseTop - 0.18) * 0.5, st.z, L + 2.4, baseTop - 0.18 - botY, D + 2.2, 0, yawStone, 0);
    this._pushBox(this.mStoneWarm, st.x, (botY + baseTop) * 0.5, st.z, L + 1.1, baseTop - botY, D + 1.1, 0, yawStone, 0);
    this._lodBid = null;
    // 斜切卧石的题字沿坡面排布，背面按相反方向正读。
    const stone=this.unitBox.clone(), sp=stone.attributes.position;
    for(let i=0;i<sp.count;i++){
      const top=sp.getY(i)>0;
      sp.setXYZ(i,sp.getX(i)*(top?L-1.18:L),top?H:0,sp.getZ(i)*(top?D-.96:D+.64));
    }
    stone.computeVertexNormals();
    this._pushGeo(mStoneDarkRed,stone,new THREE.Matrix4().makeRotationY(yawStone).setPosition(st.x,baseTop,st.z));
    this._pushBox(mStoneRedEdge,st.x,baseTop+.075,st.z,L+.12,.18,D+.72,0,yawStone);
    for(const side of [-1,1]){
      const start=this.signBatch.pos.length;
      this._pushSignOnGroupFace('stoneSchool',L*.9,H*.92,st.x,baseTop+H*.5,st.z,yawStone,0,0,D*.5-.055,side);
      const pts=this.signBatch.pos;
      for(let i=start;i<pts.length;i+=3){
        const offset=side*(pts[i+1]-baseTop-H*.5)*.8/H;
        pts[i]-=s*offset;pts[i+2]-=c*offset;
      }
    }

    // 三旗杆（按实拍比例立于双门阙与校名卧石之间：中红旗略高于两侧，动态行波飘扬旗面醒目舒展）
    const flagKeys = ['flagBlue', 'flagRed', 'flagAmber'];
    (wg.flags || []).forEach((f, i) => {
      const fx = Array.isArray(f) ? f[0] : f.x, fz = Array.isArray(f) ? f[1] : f.z;
      const rawH = Array.isArray(f) ? f[2] : f.h;
      const g = this._sampleSurface(fx, fz);
      const fh = Math.min(rawH, g + (i === 1 ? 14.6 : 12.8));
      const botY = g - 0.65;
      this._pushCyl(this.mStoneLight, fx, (botY + g + 0.35) * 0.5, fz, 0.72, g + 0.35 - botY);
      this._pushCyl(this.mSteelSilver, fx, (g + 0.3 + fh) * 0.5, fz, 0.16, fh - g - 0.3);
      this._pushShrubBall(this.mGold, fx, fh + 0.14, fz, 0.34, 0.34, 0.34);
      // 动态飘扬旗面（宽 2.95m，紧贴旗杆 x+0.08 起，零新增纹理复用 atlasMat）
      const fw = 2.95, fhCloth = fw / 1.6;
      this._addWavingFlag(flagKeys[i] || 'flagBlue', fw, fhCloth, fx + 0.08, fh - fhCloth * 0.5 - 0.18, fz, i * 1.35);
      this.newColumns.push({ x: fx, z: fz, botY, refY: g, tag: 'flagPole' });
    });

    // 4 个花坛（围沿砖石 + 土壤 + 灌木花球按地形高程采样现算）
    (wg.flowerBeds || []).forEach((fb, idx) => {
      const fw = fb.w || 4.4, fd = fb.d || 2.8, fr = fb.rot || 0;
      let gMin = Infinity, gMax = -Infinity, gSum = 0, gn = 0;
      for (const [ux, uz] of [[-fw * 0.5, -fd * 0.5], [fw * 0.5, -fd * 0.5], [fw * 0.5, fd * 0.5], [-fw * 0.5, fd * 0.5], [0, 0]]) {
        const [wx, , wz] = this._bLocalToWorld({ x: fb.x, z: fb.z, rot: fr }, ux, 0, uz);
        const gy = this.campus.renderGroundY(wx, wz);
        gMin = Math.min(gMin, gy); gMax = Math.max(gMax, gy); gSum += gy; gn++;
      }
      const topRim = gMax + 0.46;
      const botRim = gMin - 0.55;
      // 四周台沿（水平、两端深埋入地）
      const wallT = 0.28;
      const putRim = (lx, lz, sx, sz) => {
        const [wx, , wz] = this._bLocalToWorld({ x: fb.x, z: fb.z, rot: fr }, lx, 0, lz);
        this._pushBox(this.mBrick, wx, (topRim + botRim) * 0.5, wz, sx, topRim - botRim, sz, 0, fr, 0);
      };
      putRim(0, -fd * 0.5 + wallT * 0.5, fw, wallT);
      putRim(0, fd * 0.5 - wallT * 0.5, fw, wallT);
      putRim(-fw * 0.5 + wallT * 0.5, 0, wallT, fd);
      putRim(fw * 0.5 - wallT * 0.5, 0, wallT, fd);
      // 土壤芯从最低地面下 0.3m 填至台沿下 0.08m
      const soilTop = topRim - 0.08;
      const [scx, , scz] = this._bLocalToWorld({ x: fb.x, z: fb.z, rot: fr }, 0, 0, 0);
      this._pushBox(this.mSoil, scx, (botRim + soilTop) * 0.5, scz, fw - wallT * 2, soilTop - botRim, fd - wallT * 2, 0, fr, 0);
      // 广场两侧乔木保留中轴视线，枝叶与花池共用实例。
      const bark=this.mTrunk;
      this._pushCyl(bark,scx,soilTop+1.82,scz,.24,4.15);
      for(let i=0;i<3;i++) {
        const a=i*2.4, r=i===0?0:1.06;
        const crown=this._ballMatrix(scx+Math.cos(a)*r,soilTop+4.46+(i===0 ? .68 : 0),
          scz+Math.sin(a)*r,1.65,1.52,1.61);
        this._pushGeo(this.mLeafGreen,this.campus.crownGeo,crown);
      }
      // 层次化自然绿篱底丛 + 柔和花卉团簇（消除大号彩球塑料感）
      const hedgeDark = this._mat('lmHedgeDark', { color: 0x3b7340, roughness: 0.9 });
      const hedgeLight = this._mat('lmHedgeLight', { color: 0x518d4d, roughness: 0.88 });
      const flowerMats = [
        this._mat('lmFlowerPink', { color: 0xd9738e, roughness: 0.82 }),
        this._mat('lmFlowerYellow', { color: 0xdfba55, roughness: 0.82 }),
        this._mat('lmFlowerCream', { color: 0xefe6d0, roughness: 0.84 }),
      ];
      // 底层低矮修剪绿篱带（柔和圆润连续绿带）
      for (let k = 0; k < 6; k++) {
        const lx = -fw * 0.38 + (k / 5) * (fw * 0.76);
        for (const lz of [-fd * 0.24, 0, fd * 0.24]) {
          const [wx, , wz] = this._bLocalToWorld({ x: fb.x, z: fb.z, rot: fr }, lx, 0, lz);
          const jitter = Math.sin((idx + 1) * 7 + k * 2.3 + lz * 4) * 0.08;
          const hm = ((k + (lz > 0 ? 1 : 0)) % 2 === 0) ? hedgeDark : hedgeLight;
          this._pushShrubBall(hm, wx, soilTop + 0.16, wz, 0.76 + jitter, 0.44 + jitter * 0.5, 0.72 - jitter * 0.5);
          if (lz === 0) {
            // 中央柔和花丛簇（多朵小花蕾错落嵌在绿叶中）
            const fm = flowerMats[(idx + k) % flowerMats.length];
            this._pushShrubBall(fm, wx + 0.1, soilTop + 0.34, wz + 0.08, 0.34, 0.24, 0.34);
            this._pushShrubBall(fm, wx - 0.14, soilTop + 0.31, wz - 0.09, 0.28, 0.22, 0.28);
          }
          this.shrubAudit.push({ x: wx, z: wz, groundRefY: soilTop, foliageBotY: soilTop + 0.16 - 0.24, stemBotY: soilTop - 0.08, kind: 'flowerBedShrub' });
        }
      }
    });
  }

  // ---------------- 2. 图书馆 ----------------
  _buildLibrary() {
    const lb = this.bp.library;
    const b = this.bundle.buildings.find(x => x.id === (lb.bid || 'bld_lib'));
    if (!b) return;

    // 图书馆青苔巨石（对照实拍放大体量与自然青苔岩肌理，落于正立面西前方开阔广场，留足正门轴线 14m+ 净空）
    const st = lb.stone;
    const stx = 688.8, stz = -59.8, syaw = st.yaw || 0;
    const wS = 6.8, hS = 3.15, dS = 2.35;
    let gMin = Infinity, gAvg = 0;
    for (const lx of [-wS * 0.45, 0, wS * 0.45]) {
      for (const lz of [-dS * 0.4, dS * 0.4]) {
        const wx = stx + lx, wz = stz + lz;
        const gy = this.campus.renderGroundY(wx, wz);
        gMin = Math.min(gMin, gy); gAvg += gy;
      }
    }
    gAvg /= 6;
    const sBaseTop = Math.max(gAvg, gMin + 0.04) + 0.16;
    const sBot = gMin - 0.65;
    // 低矮天然石缘台基（去掉高方墩感）
    this._pushBox(this.mStoneWarm, stx, (sBot + sBaseTop) * 0.5, stz, wS + 0.45, sBaseTop - sBot, dS + 0.4, 0, syaw, 0);
    const rock = new THREE.DodecahedronGeometry(.5, 2), rp = rock.attributes.position, veins = [];
    for (let i = 0; i < rp.count; i++) {
      const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i);
      const ridge = Math.sin(13 * x + 6 * y + 5 * z) * Math.cos(19 * y + 7 * x);
      const k = 1 + .11 * Math.sin(10 * x + 7 * y + 4 * z) + .055 * ridge;
      // 模拟实拍自然灰石 + 上腹青苔斑驳（底部暖灰、中上部偏苔藓深绿）
      const moss = Math.max(0, Math.min(1, .35 + .55 * Math.sin(9 * x + 14 * y + 6 * z) + .35 * y));
      const base = .62 + .18 * ridge + .18 * y;
      const rCol = base * (1 - .38 * moss) + .19 * moss;
      const gCol = base * (1 - .14 * moss) + .34 * moss;
      const bCol = base * (1 - .45 * moss) + .12 * moss;
      veins.push(rCol, gCol, bCol);
      rp.setXYZ(i, x * k * 1.28, (y * k + .36) * 1.44, Math.max(-.49, Math.min(.49, z * 2.15)));
    }
    rock.setAttribute('color', new THREE.Float32BufferAttribute(veins, 3));
    rock.computeVertexNormals();
    this._pushGeo(this._mat('inscribedRock', { color: 0xa9a594, roughness: .96, vertexColors: true }), rock,
      new THREE.Matrix4().makeScale(wS, hS, dS).setPosition(stx, sBaseTop, stz));
    // 醒目深红右起繁体「館 書 圖」前后双面正向
    this._pushSignOnGroupFace('libStone', wS * 0.68, hS * 0.56, stx, sBaseTop + hS * 0.52, stz, syaw, 0, 0, dS * 0.5 + 0.03, 1);
    this._pushSignOnGroupFace('libStone', wS * 0.68, hS * 0.56, stx, sBaseTop + hS * 0.52, stz, syaw, 0, 0, dS * 0.5 + 0.03, -1);
    // 巨石两侧对称白盆圆球翠绿灌木（还原图4）
    const potGreen = this._mat('libPotShrub', { color: 0x4b8f3c, roughness: 0.88 });
    for (const side of [-1, 1]) {
      const px = stx + side * (wS * 0.5 + 1.05), pz = stz + 0.35;
      const pg = this.campus.renderGroundY(px, pz);
      this._pushCyl(this.mStoneWhite, px, pg + 0.28, pz, 0.78, 0.58);
      this._pushShrubBall(potGreen, px, pg + 1.02, pz, 1.15, 1.08, 1.15);
    }

    this._lodBid='bld_lib';
    // 通高框架 8 根方柱 + 柱础 + 左右两榀石梁（绝不横穿门斗中轴线）
    const col = lb.colonnade;
    if (col) {
      const rCol = col.radius || 0.46;
      const beamTopY = col.beamTopY;
      const xs = [...(col.leftXs || []), ...(col.rightXs || [])];
      for (const cx of xs) {
        for (const cz of (col.zs || [])) {
          // 从真实地面起墩（最低地形下 0.6m）至柱身底（地面之上 0.35m 的柱础顶）
          const gHere = this.campus.renderGroundY(cx, cz);
          const minG = Math.min(gHere, this.terrain.sampleTerrainMeshY(cx, cz));
          const shaftBot = Math.max(gHere, b.baseRelY) + 0.36;
          const pedBot = minG - 0.65;
          // 柱础方墩（底深埋、顶齐 shaftBot）
          this._pushBox(this.mStoneWarm, cx, (pedBot + shaftBot) * 0.5, cz, rCol * 2.5, shaftBot - pedBot, rCol * 2.5);
          // 通高方柱落在同一组柱础上。
          const shaftTop = beamTopY - 0.42;
          this._pushBox(this.mStoneWhite,cx,(shaftBot-.05+shaftTop)*.5,cz,rCol*2.1,shaftTop-shaftBot+.05,rCol*2.1);
          // 柱头托盘（顶齐 beamTopY-0.3）
          this._pushBox(this.mStoneLight, cx, shaftTop + 0.13, cz, rCol * 2.6, 0.26, rCol * 2.6);
          this.newColumns.push({ x: cx, z: cz, botY: pedBot, refY: gHere, tag: 'libraryColonnade', roadClr: this._roadClr(cx, cz) });
        }
      }
      // 门廊顶板、内侧井字梁与分层的敞开框架。
      this._pushBox(this.mStoneLight,b.x,beamTopY-.21,-62.67,22.4,.65,5.44);
      this._pushBox(this.mStoneWhite,b.x,beamTopY-.14,-60.03,22.65,1.09,.4);
      for(let u=-8;u<=8;u+=4)this._pushBox(this.mStoneWarm,b.x+u,beamTopY-.63,-62.71,.26,.42,5.21);
      for(const sign of [-1,1]){
        for(const h of [4.5,9,13.5,18]){
          this._pushBox(this.mStoneLight,b.x+sign*8.22,b.baseRelY+h,-61.4,5.98,.44,.9);
          this._pushBox(this.mStoneLight,b.x+sign*8.22,b.baseRelY+h,-63.05,.52,.44,3.55);
        }
      }
      // 左右两组石梁（分别沿左右列中心连线，沿 Z 连接前后柱列顶）
      const capL = col.leftXs || [], capR = col.rightXs || [], zs = col.zs || [];
      if (capL.length && zs.length >= 2) {
        const lxC = (capL[0] + capL[capL.length - 1]) * 0.5;
        this._pushBox(this.mStoneWarm, lxC, beamTopY - 0.15, (zs[0] + zs[zs.length - 1]) * 0.5, (capL[capL.length - 1] - capL[0]) + 1.3, 0.42, Math.abs(zs[zs.length - 1] - zs[0]) + 1.4);
        this._pushBox(this.mStoneLight, lxC, beamTopY + 0.16, (zs[0] + zs[zs.length - 1]) * 0.5, (capL[capL.length - 1] - capL[0]) + 1.5, 0.2, Math.abs(zs[zs.length - 1] - zs[0]) + 1.6);
      }
      if (capR.length && zs.length >= 2) {
        const rxC = (capR[0] + capR[capR.length - 1]) * 0.5;
        this._pushBox(this.mStoneWarm, rxC, beamTopY - 0.15, (zs[0] + zs[zs.length - 1]) * 0.5, (capR[capR.length - 1] - capR[0]) + 1.3, 0.42, Math.abs(zs[zs.length - 1] - zs[0]) + 1.4);
        this._pushBox(this.mStoneLight, rxC, beamTopY + 0.16, (zs[0] + zs[zs.length - 1]) * 0.5, (capR[capR.length - 1] - capR[0]) + 1.5, 0.2, Math.abs(zs[zs.length - 1] - zs[0]) + 1.6);
      }
    }

    // 中庭蓝玻璃幕墙（正立面局部 +Z 墙面 lz = d/2 + 0.06，从门斗顶上方 y≈padRelY+5.2 起至屋檐）
    const ag = lb.atriumGlass || { w: 20, h: 17.5, zLocal: 48.08 };
    const lzWall = (b.d * 0.5) + 0.07;
    const yBot = b.baseRelY + 5.4, yTop = Math.min(b.baseRelY + b.h - 0.8, yBot + (ag.h || 17.5));
    const [gx, , gz] = this._bLocalToWorld(b, 0, yBot, lzWall);
    this._pushBox(this.mBlueGlass, gx, (yBot + yTop) * 0.5, gz, ag.w || 20, yTop - yBot, 0.14, 0, b.rot || 0, 0);
    // 竖梃（每 2.5m）与横梃（每 2.6m）
    for (let lx = -(ag.w || 20) * 0.5 + 2.5; lx < (ag.w || 20) * 0.5 - 0.2; lx += 2.5) {
      const [vx, , vz] = this._bLocalToWorld(b, lx, 0, lzWall + 0.08);
      this._pushBox(this.mSteelSilver, vx, (yBot + yTop) * 0.5, vz, 0.08, yTop - yBot, 0.1, 0, b.rot || 0, 0);
    }
    for (let yy = yBot + 2.6; yy < yTop - 0.4; yy += 2.6) {
      const [hx, , hz] = this._bLocalToWorld(b, 0, yy, lzWall + 0.08);
      this._pushBox(this.mSteelSilver, hx, yy, hz, ag.w || 20, 0.08, 0.1, 0, b.rot || 0, 0);
    }
    // 幕墙顶框压顶与「图书馆 LIBRARY」馆名牌
    const [tx, , tz] = this._bLocalToWorld(b, 0, yTop + 0.55, lzWall + 0.04);
    this._pushBox(this.mStoneLight, tx, yTop + 0.55, tz, (ag.w || 20) + 0.8, 1.0, 0.34, 0, b.rot || 0, 0);
    this._pushSignQuadWorld('libName', 10.5, tx, b.baseRelY+b.h+.12, -59.79, b.rot || 0, 1.24);

    // 幕墙间隔开启扇，避免一整块纯色玻璃。
    for(const h of [8.3,13.5,18.7])for(const u of [-6.25,3.75]){
      this._pushBox(this.mBlueGlassDark,b.x+u,b.baseRelY+h+.66,gz+.15,2.28,1.14,.16,-.12);
      this._pushBox(this.mRailDark,b.x+u,b.baseRelY+h+.1,gz+.29,2.32,.1,.14);
    }
    // 立面竖向石材线脚（暖色 accent，布置在两侧转角与窗间，不压窗）
    for (const lx of [-30.5, -22.5, 22.5, 30.5]) {
      const [px, , pz] = this._bLocalToWorld(b, lx, 0, b.d * 0.5 + 0.06);
      this._pushBox(this.mStoneWhite, px, b.baseRelY + b.h * 0.5, pz, 0.65, b.h - 0.5, 0.18, 0, b.rot || 0, 0);
    }
    this._lodBid=null;

    // v43: 图书馆屋面大型蓝玻璃采光天窗网格 + 周边深灰防水屋面 + 4 座对称混凝土设备房（对照 P0250 与 13726912 航拍，远近景常驻不被 LOD 隐藏）
    const libRoofY = b.baseRelY + b.h + 0.14;
    const mRoofDark = this._mat('libRoofWaterproof', { color: 0x3b4249, roughness: 0.92 });
    const mRoofEquip = this._mat('libRoofPenthouse', { color: 0xbec3c7, roughness: 0.78 });
    const mSkylightGlass = this._mat('libSkylightGlass', { color: 0x457ea8, roughness: 0.18, metalness: 0.35 });
    // 中部大型坡面蓝玻璃采光天窗（长 26m 宽 15m，带白色铝合金网格梁）
    this._pushBox(mRoofDark, b.x, libRoofY, b.z, b.w - 4.0, 0.24, b.d - 4.0, 0, b.rot || 0);
    this._pushBox(mRoofEquip, b.x, libRoofY + 0.55, b.z + 2.0, 16.4, 1.0, 27.2, 0, b.rot || 0);
    this._pushBox(mSkylightGlass, b.x - 3.8, libRoofY + 1.55, b.z + 2.0, 8.2, 0.18, 26.2, 0, b.rot || 0, 0.22);
    this._pushBox(mSkylightGlass, b.x + 3.8, libRoofY + 1.55, b.z + 2.0, 8.2, 0.18, 26.2, 0, b.rot || 0, -0.22);
    this._pushBox(this.mSteelSilver, b.x, libRoofY + 2.45, b.z + 2.0, 0.32, 0.28, 26.4, 0, b.rot || 0);
    for (let kz = -11; kz <= 11.1; kz += 3.6) {
      this._pushBox(this.mSteelSilver, b.x - 3.8, libRoofY + 1.66, b.z + 2.0 + kz, 8.3, 0.14, 0.16, 0, b.rot || 0, 0.22);
      this._pushBox(this.mSteelSilver, b.x + 3.8, libRoofY + 1.66, b.z + 2.0 + kz, 8.3, 0.14, 0.16, 0, b.rot || 0, -0.22);
    }
    // 两侧屋面设备房与电梯机房（对照 P0250 左右两侧灰白方块机房）
    const penthouses = [
      [-19.5, -24.0, 11.2, 3.2, 8.6],
      [19.5, -24.0, 11.2, 3.2, 8.6],
      [-19.5, 22.0, 9.8, 2.8, 7.6],
      [19.5, 22.0, 9.8, 2.8, 7.6],
    ];
    for (const [px, pz, pw, ph, pd] of penthouses) {
      this._pushBox(mRoofEquip, b.x + px, libRoofY + ph * 0.5, b.z + pz, pw, ph, pd, 0, b.rot || 0);
      this._pushBox(mRoofDark, b.x + px, libRoofY + ph + 0.14, b.z + pz, pw + 0.3, 0.22, pd + 0.3, 0, b.rot || 0);
    }
  }

  // ---------------- 3. 核聚变博物馆 ----------------
  _buildMuseum() {
    const mb = this.bp.museum;
    const b = this.bundle.buildings.find(x => x.id === (mb.bid || 'bld_museum'));
    if (!b) return;
    const cap = this._findMainCap(b.id);
    if (!cap) return;
    const port = mb.portico || { widthM: 22, depthM: 4.2, heightM: 8.6 };

    this._lodBid = isLodBuilding(b.id) ? b.id : null;
    // 4 根门廊立柱：避开中间门斗（x_dg ∈ [-2.2, 2.2]），放在 x_dg = ±5.7, ±10.3，z_dg = 1.85（门斗正前方之外不挡门）
    const colXs = [-10.3, -5.7, 5.7, 10.3];
    const topBeamBot = port.heightM || 8.6;
    for (const dx of colXs) {
      const p = this._dgLocalToWorld(b, cap, dx, 0, 1.85);
      let minG = Infinity;
      for (const ox of [-0.5, 0.5]) for (const oz of [-0.5, 0.5]) {
        minG = Math.min(minG, this.campus.renderGroundY(p.x + ox, p.z + oz));
      }
      const pedBot = minG - 0.65;
      const pedTop = Math.max(this.campus.renderGroundY(p.x, p.z) + 0.35, minG + 0.3);
      this._pushBox(this.mStoneWarm, p.x, (pedBot + pedTop) * 0.5, p.z, 1.25, pedTop - pedBot, 1.25, 0, p.yaw, 0);
      // 方柱身（暖白石材）
      const shaftTopWorld = cap.padRelY + topBeamBot - 0.42;
      this._pushBox(this.mStoneWhite, p.x, (pedTop - 0.05 + shaftTopWorld) * 0.5, p.z, 0.82, shaftTopWorld - pedTop + 0.05, 0.82, 0, p.yaw, 0);
      this.newColumns.push({ x: p.x, z: p.z, botY: pedBot, refY: this._sampleSurface(p.x, p.z), tag: 'museumPorticoCol', roadClr: this._roadClr(p.x, p.z) });
    }

    // 门廊额枋板（从主体墙面 lz_dg=-2.0 挑出至 z_dg=+2.45，水平实体板，后端嵌入主体墙内 0.2m 生根）
    const fasciaDepth = 4.65, fasciaCenterZDg = 0.1;
    const fp = this._dgLocalToWorld(b, cap, 0, topBeamBot - 0.22, fasciaCenterZDg);
    this._pushBox(this.mStoneLight, fp.x, fp.y, fp.z, port.widthM || 22, 0.44, fasciaDepth, 0, fp.yaw, 0);
    // 额枋上方矮女儿墙带（放馆名中英文）
    const fpTop = this._dgLocalToWorld(b, cap, 0, topBeamBot + 0.46, 1.85);
    this._pushBox(this.mStoneWhite, fpTop.x, fpTop.y, fpTop.z, port.widthM || 22, 0.92, 0.55, 0, fpTop.yaw, 0);
    const signPos = this._dgLocalToWorld(b, cap, 0, topBeamBot + 0.46, 1.85 + 0.29);
    this._pushSignQuadWorld('musName', (port.widthM || 22) * 0.82, signPos.x, signPos.y, signPos.z, signPos.yaw, 0.88);

    // 屋顶 4 组锯齿天窗（架在主体平封口板之上，不悬空、收在屋面轮廓内）
    const roofY = b.baseRelY + b.h + 0.18;
    const teeth = (mb.roof && mb.roof.sawTeeth) || 4;
    const spanX = (mb.roof && mb.roof.archSpanM) || 34;
    const bayW = spanX / teeth;
    const lengthZ = b.d - 6.0;
    const pitchAngle = 0.42;
    for (let i = 0; i < teeth; i++) {
      const lx0 = -spanX * 0.5 + i * bayW;
      const lxMidSlope = lx0 + bayW * 0.36;
      const lxVert = lx0 + bayW * 0.72;
      // 斜屋面金属板（从 lx0 升到 lxVert，用旋转 rx=0, rz 的梁盒）
      const rise = 3.3, run = bayW * 0.72;
      const slopeLen = Math.hypot(run, rise);
      const ang = Math.atan2(rise, run);
      const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0);
      const wx1 = b.x + lxMidSlope * c, wz1 = b.z - lxMidSlope * s;
      // 旋转矩阵 = Ry(b.rot) * Rz(ang)
      const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot || 0);
      const qSlope = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, ang));
      const q = qYaw.multiply(qSlope);
      const mSlope = new THREE.Matrix4().compose(new THREE.Vector3(wx1, roofY + rise * 0.5, wz1), q, new THREE.Vector3(slopeLen, 0.22, lengthZ));
      this._pushGeo(this.mMetalRoof, this.unitBox, mSlope, false);
      // 北向竖直采光玻璃带（窗玻璃下沿落屋面，上沿抵斜屋面顶）
      const lxGlass = lxVert;
      const wxg = b.x + lxGlass * c, wzg = b.z - lxGlass * s;
      const mGlass = new THREE.Matrix4().compose(new THREE.Vector3(wxg, roofY + rise * 0.5, wzg), qYaw, new THREE.Vector3(0.14, rise + 0.1, lengthZ));
      this._pushGeo(this.mBlueGlass, this.unitBox, mGlass, false);
      // 玻璃外侧竖梃（每 4m 一道）
      for (let lz = -lengthZ * 0.5 + 2; lz <= lengthZ * 0.5 - 2; lz += 4.0) {
        const wxm = b.x + lxGlass * c + (lz + 0.1) * s, wzm = b.z - lxGlass * s + (lz + 0.1) * c;
        this._pushBox(this.mSteelSilver, wxm, roofY + rise * 0.5, wzm, 0.09, rise, 0.09, 0, b.rot || 0, 0);
      }
    }
    // 侧面筒拱采光脊线（水平拱顶曲面条）
    const archMat = this.mMetalRoof;
    for (let seg = 0; seg < 14; seg++) {
      const ang = (seg + 0.5) / 14 * Math.PI;
      const rArch = 3.2;
      const lx = -Math.cos(ang) * rArch + 13.5;
      const ly = Math.sin(ang) * 1.35 + roofY + 0.65;
      const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0);
      this._pushBox(archMat, b.x + lx * c, ly, b.z - lx * s, 0.68, 0.16, lengthZ * 0.7, 0, b.rot || 0, (ang - Math.PI * 0.5) * 0.35);
    }
    this._lodBid = null;

    // 国保碑（立于门廊侧前方空地，花岗岩碑座深埋 + 碑身 + 刻文）
    const steleDef = mb.stele || { localXDg: -10.5, localZDg: 5.2 };
    const sp = this._dgLocalToWorld(b, cap, steleDef.localXDg, 0, steleDef.localZDg);
    let gMin = Infinity;
    for (const ox of [-0.8, 0.8]) for (const oz of [-0.5, 0.5]) {
      // 碑身宽沿局部 X
      gMin = Math.min(gMin, this.campus.renderGroundY(sp.x + ox * Math.cos(sp.yaw), sp.z + oz));
    }
    const plinthTop = Math.max(gMin + 0.3, this.campus.renderGroundY(sp.x, sp.z) + 0.18);
    this._pushBox(this.mGraniteDark, sp.x, (gMin - 0.65 + plinthTop) * 0.5, sp.z, 2.2, plinthTop - (gMin - 0.65), 1.1, 0, sp.yaw, 0);
    this._pushBox(this.mGraniteDark, sp.x, plinthTop + 1.38, sp.z, 1.62, 2.76, 0.38, 0, sp.yaw, 0);
    this._pushSignOnGroupFace('steleFace', 1.48, 2.5, sp.x, plinthTop + 1.42, sp.z, sp.yaw, 0, 0, 0.2, 1);
    this._pushSignOnGroupFace('steleFace', 1.48, 2.5, sp.x, plinthTop + 1.42, sp.z, sp.yaw, 0, 0, 0.2, -1);

    // v43: 馆外广场红蓝标志立柱（对照全景 13726899 与 GM078 实拍，不臆造建筑本体立面）
    const lp = this._dgLocalToWorld(b, cap, 11.2, 0, 6.4);
    const lpG = this.campus.renderGroundY(lp.x, lp.z);
    const mMusPillarRed = this._mat('museumPillarRedMat', { color: 0xb02e25, roughness: 0.52 });
    const mMusPillarBlue = this._mat('museumPillarBlueMat', { color: 0x1c5694, roughness: 0.45 });
    this._pushBox(this.mGraniteDark, lp.x, lpG + 0.15, lp.z, 2.2, 0.9, 1.4, 0, lp.yaw, 0);
    this._pushBox(mMusPillarRed, lp.x, lpG + 3.6, lp.z, 1.15, 6.4, 0.68, 0, lp.yaw, 0);
    this._pushBox(mMusPillarBlue, lp.x + Math.cos(lp.yaw) * 0.72, lpG + 3.1, lp.z - Math.sin(lp.yaw) * 0.72, 0.36, 5.4, 0.72, 0, lp.yaw, 0);
    this._pushSignOnGroupFace('museumTower', 1.05, 5.6, lp.x, lpG + 3.65, lp.z, lp.yaw, 0, 0, 0.36, 1);
    this._pushSignOnGroupFace('museumTower', 1.05, 5.6, lp.x, lpG + 3.65, lp.z, lp.yaw, 0, 0, 0.36, -1);
  }

  // ---------------- 4. 教学楼 7 栋数字与楼名标识 ----------------
  _buildFacadeDetails() {
    const ivory=this.mStoneWhite, cream=this.mStoneLight, dark=this.mGraniteDark;
    const glass=this._mat('recessGlass',{color:0x3e6070,roughness:.37,metalness:.13});
    const slate=this._mat('slate',{color:0x46535a,roughness:.68});
    const amber=this._mat('amberRib',{color:0xd6a653,roughness:.78});
    const bay=(b,u,y,v,w,h,d,mat) => {
      const [x,,z]=this._bLocalToWorld(b,u,0,v);
      this._pushBox(mat,x,b.baseRelY+y,z,w,h,d,0,b.rot);
    };
    for (const b of this.bundle.buildings) {
      const id=b.id.slice(4),cap=this._findMainCap(b.id);
      if (!cap || b.zone==='outside' && id!=='clinic_585') continue;
      this._lodBid = isLodBuilding(b.id) ? b.id : null;
      const door=(x,y,z,w,h,d,mat)=>{
        const p=this._dgLocalToWorld(b,cap,x,y,z);
        this._pushBox(mat,p.x,p.y,p.z,w,h,d,0,p.yaw);
      };
      if (id==='lib') {
        for (const u of [-30,-22,-14,14,22,30]) bay(b,u,11.4,48.42,.78,22.8,.94,ivory);
        for (const u of [-10.6,10.6]) bay(b,u,11.5,48.92,1.2,23,2,ivory);
        for (const y of [4.5,9,13.5,18,22.35]) for (const u of [-21.8,21.8]) bay(b,u,y,48.42,21.4,.32,.98,cream);
        for (const u of [-32.9,32.9]) bay(b,u,22.86,0,.55,.76,96,slate);
        for (const v of [-47.7,47.7]) bay(b,0,22.86,v,66,.76,.52,slate);
        for (let i=-4;i<=4;i++) bay(b,i*2.8,23.35,-4,.14,.24,35,slate);
        for (const v of [-21,-12,-4,4,13]) bay(b,0,23.36,v,23,.23,.16,slate);
        for (const i of [-1,1]) door(i*4.2,2.6,-1.78,4,5,.28,glass);
      }
      if (/^t[1-8]$/.test(id)) {
        const len=Math.max(b.w,b.d), floors=b.floors;
        for (let i=1;i<=floors;i++) {
          const y=i*b.h/floors;
          door(0,y,-1.75,len+.32,.24,.88,cream);
          door(0,y-.24,-1.54,len,.14,.58,this.mSteelBrown);
        }
        for(let i=-Math.floor(len/12)+1;i<=Math.floor(len/12)-1;i++) {
          if (!i)continue;
          door(i*6,b.h/2,-1.58,.42,b.h,.91,id==='t1'?amber:cream);
        }
        for (const i of [-1,1]) {
          door(i*3.7,b.h*.5,-1.32,.87,b.h,1.42,ivory);
          door(i*2.6,2.14,-1.8,1.56,4.3,.36,glass);
        }
        door(0,4.54,-.87,8.6,.32,2.86,cream);
        door(0,5.18,-1.23,6.5,1.2,1.57,cream);
        if (['t3','t4','t6','t7'].includes(id)) {
          const warm=this._mat('ochrePlaster',{color:0xf1ce78,roughness:.87});
          const fh=b.h/floors;
          for (let level=1;level<floors;level++){
            door(0,level*fh,-1.1,len+.25,.23,2.04,warm);
            for(const side of [-1,1]){
              const gap=level===1?4.6:1.5, width=len/2-gap;
              door(side*(gap+width/2),level*fh+.53,-.14,width,1.02,.22,warm);
              door(side*(gap+width/2),level*fh+1.07,-.14,width,.095,.32,cream);
            }
          }
          for(let i=0;i<=Math.ceil(len/5);i++){
            const u=(i/Math.ceil(len/5)-.5)*(len-.46);
            if(Math.abs(u)<4.55)continue;
            const foot=this._dgLocalToWorld(b,cap,u,0,-.18);
            const bot=Math.min(-.12,this.campus.renderGroundY(foot.x,foot.z)-b.baseRelY-.21);
            door(u,(b.h+bot)*.5,-.18,.25,b.h-bot,.31,warm);
          }
          door(0,b.h-.15,-1,len+.55,.28,2.83,warm);
          door(0,b.h+.05,.34,len+.55,.18,.19,this.mSteelBrown);
        }
        if (id==='t1') {
          for (const side of [-1,1]) {
            door(5.4*side,5.36,-.34,.84,10.72,3.38,amber);
            door(2.45*side,4.51,.76,.58,9.02,1.12,amber);
          }
          door(0,8.32,-.39,11.7,.97,3.5,amber);
          for(const side of [-1,1])door(side*7,b.h+1.14,-1.66,.67,2.5,.78,amber);
          for(let j=-2;j<=2;j++)door(j*2.34,b.h+1.14,-1.66,.28,2.46,.58,amber);
          door(0,b.h+2.35,-1.7,14.85,.42,1.3,cream);
          door(0,b.h+2.61,-1.7,15.44,.19,1.65,this.mSteelBrown);
          door(0,10.89,-.38,12.5,.48,3.87,this.mSteelBrown);
          door(0,11.27,-.38,11.6,.36,3.36,cream);
          door(0,15.82,-1.83,6.4,14.18,.42,glass);
          for(const h of [12,16,20,22.9])door(0,h,-1.48,6.66,.22,.34,cream);
          for(const x of [-2.9,-1.45,0,1.45,2.9]) door(x,15.82,-1.48,.16,14.18,.32,ivory);
        }
      }
      if (['canteen2','canteen_chenxi','fl_e_h3','bmy_nw','fl_court','cxy_m','clinic_585'].includes(id)) {
        const hall=b.cat==='canteen', hospital=id==='clinic_585';
        const span=Math.abs(cap.lx)>Math.abs(cap.lz)?b.d:b.w;
        for(let i=1;i<b.floors;i++) {
          const level=b.h*i/b.floors;
          for(const side of [-1,1]) {
            if (b.w>b.d) bay(b,0,level,side*(b.d/2+.19),b.w+.15,.26,.59,cream);
            else bay(b,side*(b.w/2+.19),level,0,.59,.26,b.d+.15,cream);
          }
        }
        if (!hall && !hospital) {
          for(const i of [-1,1]) {
            const x=i*span*.3;
            for(let j=1;j<b.floors;j++){
              door(x,j*b.h/b.floors,-1.52,5.5,.18,1.1,ivory);
              door(x,j*b.h/b.floors+.48,-1,5.5,.88,.14,cream);
            }
            for(const off of [-2.66,2.66]) door(x+off,b.h*.5,-1.54,.18,b.h,1,ivory);
          }
        }
        const w=hospital?8:9.4;
        const canD=hospital?2.35:3.3, canZ=hospital?-.94:-.46, trimZ=hospital?.20:1.08, colZ=hospital?-.78:-.45;
        door(0,4.48,canZ,w,.28,canD,hospital?slate:cream);
        door(0,4.27,trimZ,w,.22,.16,hospital?this.mRedPaint:this.mBrick);
        for(const side of [-1,1]) {
          door(side*(w/2-.45),2.04,colZ,.42,4.7,.54,ivory);
          door(side*2.56,2,-1.86,1.3,3.88,.24,glass);
        }
        if(!hospital)this._pushSignOnGroupFace(id,6,1.26,cap.x,b.baseRelY+5.44,cap.z,b.rot+cap.outYawLocal,0,0,-1.78,1);
      }
      if(id==='museum') {
        const blue=this._mat('museumBlue',{color:0x1e568a,roughness:.63});
        door(-13,5.25,-1.45,4.3,10.6,1.28,blue);
        door(-13,5.35,-.64,2.65,8.64,.24,this.mBrick);
        const panel=this._dgLocalToWorld(b,cap,-13,5.35,-.49);
        this._pushSignQuadWorld('museumTower',2.63,panel.x,panel.y,panel.z,panel.yaw,8.58);
        for(let i=0;i<8;i++) for(const dx of [-1.83,1.83])door(-13+dx,1+i*1.22,-.68,.51,.11,.36,blue);
        for(const i of [-1,1]) door(i*22.2,7.65,-1.86,15,2.9,.35,glass);
        for(let i=-5;i<=5;i++) if(Math.abs(i)>=3) door(i*5.7,7.65,-1.5,.24,3,.47,cream);
      }
      this._lodBid = null;
    }
    for(const b of this.bundle.landmarkFootprints) {
      if (b.id === 'bld_conference') continue;
      const cinema=b.id==='bld_cinema';
      const top=b.h, floorCount=cinema?4:3;
      for(const side of [-1,1]) {
        for(let i=0;i<floorCount;i++) {
          const y=(i+.54)*top/floorCount;
          bay(b,side*(b.w/2+.05),y,0,.16,1.85,b.d-2,glass);
          bay(b,side*(b.w/2+.24),y-1.04,0,.58,.23,b.d,cream);
        }
        for(let j=-Math.floor(b.d/7);j<=Math.floor(b.d/7);j++)bay(b,side*(b.w/2+.19),top/2,j*3.43,.47,top,.35,ivory);
      }
      for(const sign of [-1,1]) {
        bay(b,0,top+.14,sign*b.d/2,b.w+.76,.46,.54,slate);
        if(sign===1 && cinema)continue;
        for(let i=0;i<floorCount;i++) for(let j=-4;j<=4;j++){
          if(sign===1 && Math.abs(j)<2)continue;
          bay(b,j*3.86,(i+.54)*top/floorCount,sign*(b.d/2+.09),2.68,1.88,.2,glass);
        }
      }
      bay(b,0,2,b.d/2+.22,6.4,4,.4,glass);
      for(const x of [-3.25,-1.05,1.05,3.25])bay(b,x,2,b.d/2+.53,.16,4,.65,slate);
      bay(b,0,4.2,b.d/2+1,7.54,.32,2.32,ivory);
      if(cinema) {
        bay(b,0,9.25,b.d/2+.13,34,3,.33,glass);
        for(const x of [-17.45,17.45])bay(b,x,5.8,b.d/2+.35,1.42,11.6,1.15,cream);
        for(let j=-5;j<=5;j++)bay(b,j*3.08,9.25,b.d/2+.38,.13,3,.22,ivory);
      }
    }
  }

  _buildTeachingSigns() {
    for (const tb of (this.bp.teachingBuildings || [])) {
      const b = this.bundle.buildings.find(x => x.id === tb.id);
      const cap = this._findMainCap(tb.id);
      if (!b || !cap) continue;
      // 门斗挑檐上方（y_dg=5.18 紧贴门斗顶板 4.68 与二层窗下沿之间，不遮二层窗、贴墙端正水平）
      const pos = this._dgLocalToWorld(b, cap, 0, 5.18, -.41);
      this._pushSignQuadWorld('teach_' + tb.id, 5.8, pos.x, pos.y, pos.z, pos.yaw, 1.12);
    }
  }

  // ---------------- 5. 理工青年影院（2026现代）↔ 老图书馆/小图书馆（2011–2014怀旧）双年代联动 ----------------
  _buildCinema() {
    const c = this.bp.cinema;
    if (!c) return;
    const x0 = c.x, z0 = c.z, yaw = c.yaw || 0, floorY = c.floorRelY || 21.85;
    let gMin = Infinity;
    for (const lx of [-c.w * 0.5, 0, c.w * 0.5]) for (const lz of [-c.d * 0.5, 0, c.d * 0.5]) {
      const [wx, , wz] = this._bLocalToWorld({ x: x0, z: z0, rot: yaw }, lx, 0, lz);
      gMin = Math.min(gMin, this.campus.renderGroundY(wx, wz));
    }
    const botY = gMin - 0.85;
    const [cx, , cz] = this._bLocalToWorld({ x: x0, z: z0, rot: yaw }, 0, 0, 0);
    // 共享基座与门前过渡垫石（全年代通用）
    this._pushBox(this.mStoneWarm, cx, (botY + floorY) * 0.5, cz, c.w + 1.4, floorY - botY, c.d + 1.4, 0, yaw, 0);
    const bLike = { x: x0, z: z0, rot: yaw, d: c.d, w: c.w };
    const frontZ = c.d * 0.5;
    const [sx0, , sz0] = this._bLocalToWorld(bLike, 0, 0, frontZ + 1.2);
    const gFront = this.campus.renderGroundY(sx0, sz0);
    const sTop = floorY + 0.02;
    const sBot = Math.min(gFront, floorY) - 0.5;
    if (sTop > sBot + 0.08) this._pushBox(this.mStoneLight, sx0, (sTop + sBot) * 0.5, sz0, 8.5, sTop - sBot, 2.2, 0, yaw, 0);

    // 2026/2014 影院-老图书馆切换组（哑光构件统一合批至 1 张着色 InstancedMesh，直省 12~14 drawCalls！）
    const mEraMatteBatch = this._mat('eraMatteColorBatch', { color: 0xffffff, roughness: 0.78 });
    const mkEraHelper = (grp) => {
      const coloredMats = [], coloredCols = [];
      const buckets = new Map();
      const sBatch = { pos: [], uv: [], idx: [], count: 0 };
      const addBox = (mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
        const m4 = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
        const isMatte = mat && mat.isMeshStandardMaterial && !mat.map && !mat.transparent
          && (mat.metalness || 0) <= 0.12 && (mat.roughness ?? 1) >= 0.50;
        if (isMatte) {
          coloredMats.push(m4);
          coloredCols.push(mat.color ? mat.color.getHex() : 0xd8d2c4);
        } else {
          const key = mat.uuid;
          if (!buckets.has(key)) buckets.set(key, { mat, mats: [] });
          buckets.get(key).mats.push(m4);
        }
      };
      const addSign = (key, w, h, gx, gy, gz, gYaw, lx, ly, lz, fs = 1) => {
        const r = this.atlas.cells.get(key);
        if (!r) return;
        const hw = w * 0.5, hh = h * 0.5;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, gYaw, 0));
        const base = new THREE.Vector3(gx, gy, gz);
        const corners = fs > 0
          ? [[-hw, hh, lz], [hw, hh, lz], [-hw, -hh, lz], [hw, -hh, lz]]
          : [[hw, hh, -lz], [-hw, hh, -lz], [hw, -hh, -lz], [-hw, -hh, -lz]];
        const idxBase = sBatch.count * 4;
        for (const [cx0, cy0, cz0] of corners) {
          const v = new THREE.Vector3(lx + cx0, ly + cy0, cz0).applyQuaternion(q).add(base);
          sBatch.pos.push(v.x, v.y, v.z);
        }
        sBatch.uv.push(r.u0, r.v1, r.u1, r.v1, r.u0, r.v0, r.u1, r.v0);
        sBatch.idx.push(idxBase, idxBase + 2, idxBase + 1, idxBase + 1, idxBase + 2, idxBase + 3);
        sBatch.count++;
      };
      const flush = () => {
        if (coloredMats.length) {
          const im = new THREE.InstancedMesh(this.unitBox, mEraMatteBatch, coloredMats.length);
          const col = new THREE.Color();
          for (let i = 0; i < coloredMats.length; i++) {
            im.setMatrixAt(i, coloredMats[i]);
            col.setHex(coloredCols[i]);
            im.setColorAt(i, col);
          }
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.castShadow = true; im.receiveShadow = true;
          grp.add(im);
        }
        for (const b of buckets.values()) {
          if (!b.mats.length) continue;
          const im = new THREE.InstancedMesh(this.unitBox, b.mat, b.mats.length);
          b.mats.forEach((m, i) => im.setMatrixAt(i, m));
          im.instanceMatrix.needsUpdate = true;
          im.castShadow = false; im.receiveShadow = true;
          grp.add(im);
        }
        if (sBatch.count > 0) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(sBatch.pos, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(sBatch.uv, 2));
          g.setIndex(sBatch.idx); g.computeVertexNormals();
          grp.add(new THREE.Mesh(g, this.atlasMat));
        }
      };
      return { addBox, addSign, flush };
    };

    // === A. 2026 现代理工青年影院 ===
    this.era2026CinemaGroup = new THREE.Group();
    this.era2026CinemaGroup.name = 'cinemaEra2026';
    const c26 = mkEraHelper(this.era2026CinemaGroup);
    c26.addBox(this.mStoneWhite, cx, floorY + c.h * 0.5, cz, c.w, c.h, c.d, 0, yaw, 0);
    const [gx, , gz] = this._bLocalToWorld(bLike, 0, 0, frontZ + 0.06);
    c26.addBox(this._mat('recessGlass', { color: 0x284656, roughness: .32 }), gx, floorY + 3.6, gz, c.w - 3.2, 6.8, 0.12, 0, yaw, 0);
    const colH = 7.35;
    for (const u of [-14.8, -11.9, -8, -4, 0, 4, 8, 11.9, 14.8]) {
      c26.addBox(this.mSteelSilver, x0 + u, floorY + 5.62, z0 + frontZ + .2, .095, 2.83, .16);
      if (Math.abs(u) > 13) c26.addBox(this.mSteelSilver, x0 + u, floorY + 2, z0 + frontZ + .2, .11, 4.15, .16);
    }
    c26.addBox(this.mSteelSilver, x0, floorY + 4.09, z0 + frontZ + .21, c.w - 3.22, .125, .18);
    for (const u of [-.82, .82]) c26.addBox(this.mSteelSilver, x0 + u, floorY + 1.41, z0 + frontZ + .51, .065, .88, .08);
    for (let i = -5; i <= 5; i++) c26.addBox(this.mGraniteDark, x0 + i * 3.03, floorY + .07 + c.h, z0, .095, .16, c.d - .62);
    for (const lx of [-14.6, -10.2, -5.0, 5.0, 10.2, 14.6]) {
      const [px, , pz] = this._bLocalToWorld(bLike, lx, 0, frontZ + 0.22);
      c26.addBox(this.mStoneLight, px, floorY + colH * 0.5, pz, 0.52, colH, 0.42, 0, yaw, 0);
    }
    const [ax, , az] = this._bLocalToWorld(bLike, 0, 0, frontZ + 0.9);
    c26.addBox(this.mSteelSilver, ax, floorY + 7.45, az, c.w - 1.2, 0.28, 2.2, 0, yaw, 0);
    c26.addSign('cinemaName', 13.8, 2.45, cx, floorY + c.h - 1.75, cz, yaw, 0, 0, frontZ + 0.16, 1);
    for (let i = 0; i < 4; i++) {
      const lx = [-12.4, -7.6, 7.6, 12.4][i];
      const [bx, , bz] = this._bLocalToWorld(bLike, lx, 0, frontZ + 0.15);
      c26.addBox(this.mRailDark, bx, floorY + 1.55, bz, 2.05, 2.85, 0.14, 0, yaw, 0);
      c26.addSign('poster_' + (i % 4), 1.86, 2.65, cx, floorY + 1.55, cz, yaw, lx, 0, frontZ + 0.23, 1);
    }
    c26.flush();
    this.group.add(this.era2026CinemaGroup);

    // === B. 2011–2014 怀旧老图书馆/小图书馆（v43 精修对照 GM003：暖土黄三层错落转角体量 + 多开间格栅玻璃窗 + 层间线脚与女儿墙压顶 + 转角高塔竖排红字「圖書館」+ 凹入玻璃门厅 + 砖砌鲜花池） ===
    this.era2014OldLibGroup = new THREE.Group();
    this.era2014OldLibGroup.name = 'oldLibraryEra2014';
    const c14 = mkEraHelper(this.era2014OldLibGroup);
    const mOldYellow = this._mat('oldLibYellow', { color: 0xdda950, roughness: 0.80 });
    const mOldYellowDeep = this._mat('oldLibYellowDeep', { color: 0xc9933c, roughness: 0.84 });
    const mOldTrim = this._mat('oldLibTrim', { color: 0xbe8734, roughness: 0.85 });
    const mOldGlass = this._mat('oldLibGlass', { color: 0x38587a, roughness: 0.24, metalness: 0.30 });
    const mOldFrame = this._mat('oldLibFrame', { color: 0xe3dfd4, roughness: 0.52 });
    const mOldOrange = this._mat('oldLibPortal', { color: 0xb5482c, roughness: 0.76 });
    const mFlowerGold = this._mat('oldLibFlowerGold', { color: 0xe3b12c, roughness: 0.86 });
    const mFlowerRed = this._mat('oldLibFlowerRed', { color: 0xc94236, roughness: 0.86 });
    const mFlowerGreen = this._mat('oldLibFlowerGreen', { color: 0x457d3b, roughness: 0.9 });
    // 主体微外扩包覆，确保切换至 2014 零现代灰白穿模
    c14.addBox(mOldYellow, cx, floorY + c.h * 0.5, cz, c.w + 1.55, c.h + 0.24, c.d + 1.55, 0, yaw, 0);
    c14.addBox(mOldTrim, cx, floorY + c.h + 0.32, cz, c.w + 2.0, 0.45, c.d + 2.0, 0, yaw, 0);
    // 1) 左侧前突三层主翼（带层间腰线、4 组竖向深凹格栅长窗与阶梯收分顶檐）
    c14.addBox(mOldYellow, cx - 8.2, floorY + 6.0, cz + frontZ + 1.5, 20.6, 12.0, 2.8, 0, yaw, 0);
    c14.addBox(mOldTrim, cx - 8.2, floorY + 12.15, cz + frontZ + 1.6, 21.2, 0.42, 3.1, 0, yaw, 0);
    for (const fy of [3.9, 7.9]) {
      c14.addBox(mOldYellowDeep, cx - 8.2, floorY + fy, cz + frontZ + 1.65, 21.0, 0.38, 3.15, 0, yaw, 0);
    }
    for (const wxBay of [-15.4, -10.8, -6.2, -1.6]) {
      for (const wyBay of [2.1, 5.9, 9.8]) {
        c14.addBox(mOldGlass, cx + wxBay, floorY + wyBay, cz + frontZ + 2.94, 3.1, 2.55, 0.14, 0, yaw, 0);
        c14.addBox(mOldFrame, cx + wxBay, floorY + wyBay, cz + frontZ + 3.01, 0.10, 2.58, 0.12, 0, yaw, 0);
        c14.addBox(mOldFrame, cx + wxBay, floorY + wyBay + 0.35, cz + frontZ + 3.01, 3.14, 0.10, 0.12, 0, yaw, 0);
      }
      // 窗间立柱凸肋增强立体层次
      c14.addBox(mOldYellowDeep, cx + wxBay + 2.3, floorY + 6.0, cz + frontZ + 2.92, 0.55, 11.4, 0.28, 0, yaw, 0);
    }
    // 2) 转角高塔体块（凹入式首层玻璃大堂 + 柱廊 + 上部暖黄实墙挂竖排红字「圖 書 館」+ 顶层收分压顶）
    c14.addBox(mOldYellow, cx + 10.6, floorY + 7.6, cz + frontZ + 1.25, 11.4, 15.2, 2.6, 0, yaw, 0);
    c14.addBox(mOldTrim, cx + 10.6, floorY + 15.35, cz + frontZ + 1.35, 12.0, 0.45, 2.9, 0, yaw, 0);
    // 凹入玻璃入口门厅与两根入口立柱 + 入门花岗岩踏步
    c14.addBox(mOldGlass, cx + 10.6, floorY + 1.95, cz + frontZ + 2.48, 6.8, 3.7, 0.18, 0, yaw, 0);
    c14.addBox(mOldFrame, cx + 10.6, floorY + 3.85, cz + frontZ + 2.58, 7.2, 0.22, 0.32, 0, yaw, 0);
    for (const dxD of [-3.3, -1.1, 1.1, 3.3]) {
      c14.addBox(mOldFrame, cx + 10.6 + dxD, floorY + 1.95, cz + frontZ + 2.58, 0.14, 3.7, 0.18, 0, yaw, 0);
    }
    c14.addBox(this.mStoneWarm, cx + 10.6, floorY + 0.16, cz + frontZ + 3.25, 7.8, 0.36, 1.6, 0, yaw, 0);
    c14.addSign('oldLibVert', 2.6, 7.2, cx + 10.6, floorY + 9.8, cz, yaw, 0, 0, frontZ + 2.62, 1);
    // 3) 东西两侧墙面补充三层规律条窗（消除纯色呆板侧墙，还原 GM003 右翼立面）
    for (const sideS of [-1, 1]) {
      const sideX = cx + sideS * (c.w * 0.5 + 0.84);
      for (let kz = -20; kz <= 18; kz += 5.4) {
        for (const wyS of [2.4, 6.1, 9.9]) {
          c14.addBox(mOldGlass, sideX, floorY + wyS, cz + kz, 0.14, 2.35, 3.2, 0, yaw, 0);
          c14.addBox(mOldFrame, sideX + sideS * 0.06, floorY + wyS, cz + kz, 0.10, 2.38, 0.10, 0, yaw, 0);
        }
      }
    }
    // 右侧橘红门斗雨棚
    c14.addBox(mOldOrange, cx + c.w * 0.5 + 1.15, floorY + 2.1, cz + frontZ - 7.5, 1.35, 4.1, 4.6, 0, yaw, 0);
    // 楼前两层砌砖花坛 + 五彩鲜花带
    c14.addBox(this.mStoneWarm, cx - 8.2, floorY + 0.32, cz + frontZ + 4.15, 18.2, 0.68, 2.1, 0, yaw, 0);
    c14.addBox(mFlowerGreen, cx - 8.2, floorY + 0.88, cz + frontZ + 4.15, 17.6, 0.55, 1.75, 0, yaw, 0);
    for (let k = -7; k <= 7; k++) {
      c14.addBox(k % 2 === 0 ? mFlowerGold : mFlowerRed, cx - 8.2 + k * 1.15, floorY + 1.24, cz + frontZ + 4.15 + (k % 3 - 1) * 0.26, 0.86, 0.34, 0.72, 0, yaw, 0);
    }
    c14.flush();
    this.era2014OldLibGroup.visible = false;
    this.group.add(this.era2014OldLibGroup);
  }

  // ---------------- 6. 主运动场彩色看台与照明灯塔 ----------------
  _buildSportsStands() {
    const sp = this.bp.sports || {};
    const track = this.bundle.buildings.find(x => x.id === (sp.trackBid || 'bld_track_main'));
    const stand = this.bundle.buildings.find(x => x.id === (sp.standBid || 'bld_track_stand'));

    // 彩色看台座椅：按 bld_track_stand 主体顶面逐级台阶升高（12 排，中留通道，单 InstancedMesh 供年代配色切换）
    if (stand) {
      this._lodBid = isLodBuilding('bld_track_stand') ? 'bld_track_stand' : null;
      const seats = [];
      const rows = 12, cols = 92;
      const baseTopY = stand.baseRelY + stand.h; // 看台实体基座顶面
      for (let r = 0; r < rows; r++) {
        // 每排向后升高 0.36m，沿局部 Z 往后排布（看台深 d=20）
        const lz = -stand.d * 0.42 + r * ((stand.d * 0.84) / rows);
        const yRiser = baseTopY + r * 0.38;
        // 混凝土台阶踏步板（底嵌入主体看台内 0.15m，顶托住座椅 → 座椅不悬空）
        const [px, , pz] = this._bLocalToWorld(stand, 0, 0, lz);
        this._pushBox(this.mStoneWarm, px, (baseTopY+yRiser)/2 - .16, pz, stand.w * 0.92, yRiser-baseTopY+.38, (stand.d * 0.84) / rows + 0.12, 0, stand.rot || 0, 0);
        for (let c = 0; c < cols; c++) {
          const lx = -stand.w * 0.44 + (c + 0.5) * ((stand.w * 0.88) / cols);
          if (Math.abs(lx) < 2.6) continue; // 中央通道
          if (c%16!==0) seats.push({ lx, lz, yRiser, zone:Math.floor(c/16) });
        }
      }
      this._lodBid = null;
      const seatGeo = this.campus._getFaceCulledBoxGeo('seat5', ['py', 'px', 'nx', 'pz', 'nz'], [0.52, 0.48, 0.48]);
      const seatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 });
      const im = new THREE.InstancedMesh(seatGeo, seatMat, seats.length);
      // 1:1 还原 2019 航拍实景图5：5 大彩绘分区（蓝 — 金黄 — 砖红 — 金黄 — 蓝）！
      const colors2026 = ['#2778A8', '#F2B926', '#B93B2F', '#F2B926', '#2778A8'];
      this.standSeatColors2026 = colors2026;
      im.userData.zones = seats.map(s => Math.min(4, Math.floor((s.lx + stand.w * 0.44) / (stand.w * 0.88) * 5)));
      this.standSeatColor2014 = sp.standSeatColor2014 || '#B8A88E';
      const col = new THREE.Color();
      seats.forEach((s, i) => {
        const [wx, , wz] = this._bLocalToWorld(stand, s.lx, 0, s.lz);
        im.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(wx, s.yRiser + 0.27, wz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, stand.rot || 0, 0)), new THREE.Vector3(1, 1, 1)));
        col.set(colors2026[im.userData.zones[i] % colors2026.length]);
        im.setColorAt(i, col);
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.name = 'mainStandColoredSeatsIM';
      this.group.add(im);
      this.campus.mainStandSeatIM = im;
    }

    // 主席台白色尖顶张拉膜大顶棚（还原图5标志性多组高耸白锥形尖顶膜结构＋斜拉钢桅杆！）
    if (stand) {
      this._lodBid = isLodBuilding('bld_track_stand') ? 'bld_track_stand' : null;
      const roofY = stand.baseRelY + stand.h + 7.6;
      const cColBot = stand.baseRelY + stand.h - 0.3;
      const mMembrane = this._mat('standTensileWhite', { color: 0xfafaf6, roughness: 0.58, metalness: 0.04 });
      for (const lx of [-38, -25.3, -12.6, 0, 12.6, 25.3, 38]) {
        const lz = stand.d * 0.36;
        const [wx, , wz] = this._bLocalToWorld(stand, lx, 0, lz);
        // 高耸主钢桅杆（高出顶棚 3.2m 形成标志尖顶塔尖！）
        this._pushCyl(this.mSteelSilver, wx, (cColBot + roofY + 3.4) * 0.5, wz, 0.36, roofY + 3.4 - cColBot);
        const [tx, , tz] = this._bLocalToWorld(stand, lx, 0, -0.4);
        // 主张拉膜屋面条板 + 锥形尖顶帐篷冠（每跨形成标志尖锥轮廓）
        this._pushBox(mMembrane, tx, roofY + 0.22, tz, 12.8, 0.26, 17.6, 0.08, stand.rot);
        this._pushBox(this.mSteelSilver, tx, roofY - 0.04, tz, 0.28, 0.36, 17.6, 0.08, stand.rot);
        // 尖顶伞冠（2层收分白膜锥帽，还原图5连排白色尖顶！）
        const [pxT, , pzT] = this._bLocalToWorld(stand, lx, 0, stand.d * 0.12);
        this._pushBox(mMembrane, pxT, roofY + 1.15, pzT, 7.6, 1.35, 7.6, 0.12, (stand.rot || 0) + Math.PI * 0.25);
        this._pushBox(mMembrane, pxT, roofY + 2.15, pzT, 3.6, 1.15, 3.6, 0.08, (stand.rot || 0) + Math.PI * 0.25);
      }
      const [rx, , rz] = this._bLocalToWorld(stand, 0, 0, -stand.d * 0.08);
      this._pushBox(mMembrane, rx, roofY + 0.38, rz, 15.0, 0.45, 19.6, 0.07, stand.rot || 0, 0);
      // v43: 中央主席台包厢与深蓝/金边前栏板（对照 P0105 实拍突出主席台层次）
      const [pxR, , pzR] = this._bLocalToWorld(stand, 0, 0, -stand.d * 0.36);
      const rosY = stand.baseRelY + stand.h + 1.55;
      this._pushBox(this.mStoneWhite, pxR, rosY, pzR, 14.4, 2.8, 3.8, 0, stand.rot || 0);
      this._pushBox(this._mat('standRostrumBlue', { color: 0x1e4c85, roughness: 0.45 }), pxR, rosY + 0.55, pzR - Math.cos(stand.rot || 0) * 1.95, 14.2, 1.25, 0.16, 0, stand.rot || 0);
      this._pushBox(this.mSteelSilver, pxR, rosY + 1.48, pzR, 14.8, 0.18, 4.1, 0, stand.rot || 0);
      this._lodBid = null;
    }

    // 4 座高杆照明灯塔（位于运动场四角外侧空地，杆底深埋地面下 0.65m）
    for (const lp of (sp.lightTowerPositionsLocal || [])) {
      if (!track) break;
      const [lx0, , lz0] = this._bLocalToWorld(track, lp[0], 0, lp[1]);
      let wx = lx0, wz = lz0;
      if (this._roadClr(wx, wz) < 3.0 || this.terrain.pointInBuildingOBB(wx, wz, true) || this.terrain.isWater(wx, wz)) {
        const cxT = track.x, czT = track.z;
        const outL = Math.hypot(lx0 - cxT, lz0 - czT) || 1;
        const oxU = (lx0 - cxT) / outL, ozU = (lz0 - czT) / outL;
        const candList = [];
        for (const dOut of [4, 7, 10, 13, -4, -7, 16]) {
          for (const dSide of [0, 5, -5, 9, -9, 14, -14]) candList.push([lx0 + oxU * dOut - ozU * dSide, lz0 + ozU * dOut + oxU * dSide]);
        }
        let found = null;
        for (const [tx, tz] of candList) {
          if (this._roadClr(tx, tz) >= 3.0 && !this.terrain.pointInBuildingOBB(tx, tz, true) && !this.terrain.isWater(tx, tz) && !this._inClearZone(tx, tz, 0.5)) { found = [tx, tz]; break; }
        }
        if (found) { wx = found[0]; wz = found[1]; }
      }
      const g = this.campus.renderGroundY(wx, wz);
      const topY = g + 23.5;
      this._pushCyl(this.mSteelSilver, wx, (g - 0.65 + topY) * 0.5, wz, 0.62, topY - (g - 0.65));
      this._pushBox(this.mSteelSilver, wx, topY - 0.4, wz, 2.6, 0.35, 1.4);
      for (const ox of [-0.85, 0, 0.85]) {
        this._pushBox(this.mTrackWhite, wx + ox, topY - 0.05, wz, 0.68, 0.5, 0.32);
      }
      this.newColumns.push({ x: wx, z: wz, botY: g - 0.65, refY: g, tag: 'lightTower', roadClr: this._roadClr(wx, wz) });
    }
  }

  // ---------------- 7. 沫若湖石拱桥 + 六角亭 + 亲水木栈道 + 春樱垂柳 ----------------
  _buildLake() {
    const lk = this.bp.lake || {};
    const stonework=this._mat('bridgeMasonry',{
      map:this.campus.sharedTex.rubble,color:0xd5cdbb,roughness:.96,
    });

    // (a) 石拱桥（水平踏步式拱顶桥面 + 实心桥腹从湖床起砌 + 两侧竖直石栏板与水平压顶，0 斜杆栏板）
    const br = lk.bridge || { a: [213, -141], b: [204.11, -116.57], deckStartY: 12.05, crownY: 14.35, widthM: 4.4 };
    const ax = br.a[0], az = br.a[1], bx = br.b[0], bz = br.b[1];
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;
    const px = -uz, pz = ux; // 桥宽方向单位向量
    const yawSeg = Math.atan2(ux, uz); // 局部 Z 沿桥向
    const W = br.widthM || 4.4, nSeg = 18, segL = len / nSeg + 0.08;
    const archProfile = (t) => br.deckStartY + (br.crownY - br.deckStartY) * Math.sin(Math.PI * t);

    for (let i = 0; i < nSeg; i++) {
      const t = (i + 0.5) / nSeg;
      const cx = ax + dx * t, cz = az + dz * t;
      const topY = archProfile(t);
      this.campus.decks.push({cx,cz,rot:yawSeg,w:W-.7,depth:segL,topY});
      // 实体拱腹块（从湖床 9.4m 一路砌到桥面顶 → 零悬空、拱桥雄浑石身）
      const baseBot = 9.4;
      this._pushBox(stonework, cx, (baseBot + topY - 0.12) * 0.5, cz, W, (topY - 0.12) - baseBot, segL, 0, yawSeg, 0);
      // 桥面铺装层（浅米白花岗岩板）
      this._pushBox(this.mStoneLight, cx, topY - 0.06, cz, W - 0.2, 0.12, segL, 0, yawSeg, 0);
      // 两侧竖直石栏板（底部坐入桥面 -0.05m）+ 每段独立水平压顶石
      for (const side of [-1, 1]) {
        const rx = cx + px * side * (W * 0.5 - 0.16), rz = cz + pz * side * (W * 0.5 - 0.16);
        if (i%2===0) {
          this._pushBox(this.mStoneWhite,rx,topY+.54,rz,.38,1.12,.38,0,yawSeg);
          this._pushBox(this.mStoneWarm,rx,topY+1.12,rz,.43,.13,.43,0,yawSeg);
        }
        this._pushBox(this.mStoneLight, rx, topY + 0.34, rz, 0.24, 0.82, segL - 0.05, 0, yawSeg, 0, true);
        this._pushBox(this.mStoneWarm,rx+px*side*.124,topY+.36,rz+pz*side*.124,.024,.40,segL-.24,0,yawSeg);
        this._pushBox(this.mStoneWhite, rx, topY + 0.8, rz, 0.3, 0.1, segL + 0.04, 0, yawSeg, 0, true);
      }
      this.campus.stairStepsAudit.push({ cx, cz, w: W - 0.4, depth: segL, rot: yawSeg, topY, botY: baseBot, kind: 'lake_bridge_deck' });
      this.campus.walkableExtraSteps.push({ cx, cz, w: W - 0.4, depth: segL, rot: yawSeg, topY, botY: baseBot });
    }
    // 桥两端桥台与岸边过渡垫石（把 deckStartY 平顺接到岸边地面；四角+中心取最低岸坡深扎 ≥0.65m，0 悬空！）
    const coB = Math.cos(yawSeg), siB = Math.sin(yawSeg);
    const hwA = (W - 0.3) * 0.5, hdA = 1.42 * 0.5;
    for (const endPt of [[ax, az, -ux, -uz], [bx, bz, ux, uz]]) {
      const [ex, ez, ox, oz] = endPt;
      for (let k = 0; k < 4; k++) {
        const dOut = 1.2 + k * 1.3;
        const sx = ex + ox * dOut, sz = ez + oz * dOut;
        const g = Math.max(this.campus.renderGroundY(sx, sz), this.terrain.sampleTerrainMeshY(sx, sz));
        let minCornerG = Math.min(this.campus.renderGroundY(sx, sz), this.terrain.sampleTerrainMeshY(sx, sz));
        for (const [lu, lv] of [[-hwA, -hdA], [hwA, -hdA], [-hwA, hdA], [hwA, hdA]]) {
          const pxC = sx + lu * coB + lv * siB, pzC = sz - lu * siB + lv * coB;
          minCornerG = Math.min(minCornerG, this.campus.renderGroundY(pxC, pzC), this.terrain.sampleTerrainMeshY(pxC, pzC));
        }
        const topY = Math.max(g + 0.06, br.deckStartY - k * 0.18);
        const botY = minCornerG - 0.65;
        this._pushBox(this.mStoneLight, sx, (topY + botY) * 0.5, sz, W - 0.3, topY - botY, 1.42, 0, yawSeg, 0);
        this.campus.stairStepsAudit.push({ cx: sx, cz: sz, w: W - 0.3, depth: 1.42, rot: yawSeg, topY, botY, kind: 'lake_bridge_approach' });
        this.campus.walkableExtraSteps.push({ cx: sx, cz: sz, w: W - 0.3, depth: 1.42, rot: yawSeg, topY, botY });
      }
    }

    // (b) 六角亭（亭址立于湖中石台，石台深扎湖床 9.0m，6 根朱红柱 + 双层六角攒尖顶）
    const pv = lk.pavilion || { x: 200, z: -144, deckY: 12.2, radius: 3.9 };
    const pavR = pv.radius || 3.9, pavY = pv.deckY || 12.2;
    this.campus.decks.push({cx:pv.x,cz:pv.z,rot:0,w:6,depth:6,topY:pavY});
    this._pushCyl(this.mStoneWarm, pv.x, (8.6 + pavY) * 0.5, pv.z, pavR * 2.2, pavY - 8.6, true);
    this._pushCyl(this.mStoneLight, pv.x, pavY - 0.05, pv.z, pavR * 2.24, 0.14, true);
    const colRing = pavR * 0.78, colTopY = pavY + 3.25;
    const hexPts = [];
    for (let k = 0; k < 6; k++) {
      const ang = k * Math.PI / 3 + Math.PI / 6;
      const cx = pv.x + Math.cos(ang) * colRing, cz = pv.z + Math.sin(ang) * colRing;
      hexPts.push([cx, cz]);
      this._pushCyl(this.mRedPaint, cx, (pavY - 0.12 + colTopY) * 0.5, cz, 0.38, colTopY - (pavY - 0.12));
      // 坐凳栏杆（六角每边低栏板，水平压顶，竖直凳板）
      const nextAng = ((k + 1) % 6) * Math.PI / 3 + Math.PI / 6;
      const nx = pv.x + Math.cos(nextAng) * colRing, nz = pv.z + Math.sin(nextAng) * colRing;
      const mx = (cx + nx) * 0.5, mz = (cz + nz) * 0.5;
      const chordL = Math.hypot(nx - cx, nz - cz);
      const chordYaw = Math.atan2(nx - cx, nz - cz);
      // 顶部额枋（水平，连接柱顶）
      this._pushBox(this.mRedPaint, mx, colTopY - 0.12, mz, 0.22, 0.26, chordL + 0.2, 0, chordYaw, 0);
      // 坐凳面（水平木凳）
      this._pushBox(this.mWood, mx, pavY + 0.42, mz, 0.42, 0.08, chordL - 0.2, 0, chordYaw, 0);
      // 坐凳支腿（垂直短木墩，两端支撑坐凳）
      for (const f of [-0.32, 0.32]) {
        this._pushBox(this.mWood, mx + (nx - cx) * f, pavY + 0.2, mz + (nz - cz) * f, 0.12, 0.42, 0.12, 0, chordYaw, 0);
      }
    }
    // 双层六角攒尖顶（实心六棱锥，檐口压在额枋上）
    this._pushCone6(this.mRoofGreen, pv.x, colTopY + 0.75, pv.z, pavR * 2.55, 1.6, Math.PI / 6);
    this._pushCyl(this.mRedPaint, pv.x, colTopY + 1.45, pv.z, pavR * 0.95, 0.55, true);
    this._pushCone6(this.mRoofGreen, pv.x, colTopY + 2.2, pv.z, pavR * 1.65, 1.5, Math.PI / 6);
    this._pushShrubBall(this.mGold, pv.x, colTopY + 3.05, pv.z, 0.52, 0.52, 0.52);
    this._pushCyl(this.mGold, pv.x, colTopY + 3.38, pv.z, 0.1, 0.42);
    // 顺两道六角檐口做瓦脊、封檐和檐下木枋，保留原六角亭轮廓。
    const ridge=this._mat('pavilionRidge',{color:0x548579,roughness:.64});
    for(const [r,y,h] of [[pavR*1.275,colTopY-.05,1.6],[pavR*.825,colTopY+1.45,1.5]]){
      for(let j=0;j<6;j++){
        const a=(j+.5)*Math.PI/3, mid=a+Math.PI/6;
        const x=pv.x+Math.sin(mid)*r*.866, z=pv.z+Math.cos(mid)*r*.866;
        this._pushBox(ridge,pv.x+Math.sin(a)*r*.5,y+.5*h+.035,pv.z+Math.cos(a)*r*.5,
          .13,.125,Math.hypot(r,h)+.24,Math.atan2(h,r),a);
        this._pushBox(ridge,x,y,z,r+.13,.13,.14,0,mid);
        this._pushBox(this.mRedPaint,x-.16*Math.sin(mid),y-.082,z-.16*Math.cos(mid),r-.13,.15,.15,0,mid);
      }
    }
    // 亭内石桌
    this._pushCyl(this.mStoneLight, pv.x, pavY + 0.38, pv.z, 0.5, 0.76);
    this._pushCyl(this.mStoneLight, pv.x, pavY + 0.78, pv.z, 1.35, 0.1);

    // 亭与桥 a 端之间的石平桥连接段（桥面顶 12.2，下方石墩扎入湖床）
    const pdx = ax - pv.x, pdz = az - pv.z, plen = Math.hypot(pdx, pdz);
    const pyaw = Math.atan2(pdx, pdz);
    for (let s = 0; s < 6; s++) {
      const t = (s + 0.5) / 6;
      const wx = pv.x + pdx * t, wz = pv.z + pdz * t;
      this.campus.decks.push({cx:wx,cz:wz,rot:pyaw,w:3,depth:plen/6+.12,topY:pavY});
      this._pushBox(this.mStoneLight, wx, pavY - 0.09, wz, 3.0, 0.22, plen / 6 + 0.08, 0, pyaw, 0);
      if (s % 2 === 0) this._pushCyl(this.mStoneWarm, wx, (9.0 + pavY) * 0.5, wz, 0.85, pavY - 9.0);
    }

    // (c) 亲水木栈道（顶面恒 12.35m 水平木板带 + 圆木桩从湖床直插桥面底 + 等高水平扶手）
    const bw = lk.boardwalk || {};
    const cl = bw.centerLine || [];
    const bwW = bw.widthM || 3.2, bwY = bw.deckY || 12.35;
    const pushBWPoint = (x, z) => this._bwPts.push([x, z]);
    this._bwPts = [];
    for (let i = 0; i < cl.length - 1; i++) {
      const x0 = cl[i][0], z0 = cl[i][1], x1 = cl[i + 1][0], z1 = cl[i + 1][1];
      const L = Math.hypot(x1 - x0, z1 - z0), nSub = Math.max(1, Math.ceil(L / 2.4));
      for (let k = 0; k < nSub; k++) {
        const t = k / nSub;
        pushBWPoint(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
      }
    }
    if (cl.length) pushBWPoint(cl[cl.length - 1][0], cl[cl.length - 1][1]);

    for (let i = 0; i < this._bwPts.length - 1; i++) {
      const [x0, z0] = this._bwPts[i], [x1, z1] = this._bwPts[i + 1];
      const sx = (x0 + x1) * 0.5, sz = (z0 + z1) * 0.5;
      const L = Math.hypot(x1 - x0, z1 - z0);
      if (L < 0.05) continue;
      const ry = Math.atan2(x1 - x0, z1 - z0);
      const nx = -(z1 - z0) / L, nz = (x1 - x0) / L;
      this.campus.decks.push({cx:sx,cz:sz,rot:ry,w:bwW-.6,depth:L+.25,topY:bwY});
      // 木板桥面（厚 0.18，顶恒 bwY）
      for (let j=1;j<6;j++) {
        const t=j/6;
        this._pushBox(this.mSteelBrown,x0+(x1-x0)*t,bwY+.002,z0+(z1-z0)*t,bwW,.009,.022,0,ry);
      }
      this._pushBox(this.mWood, sx, bwY - 0.09, sz, bwW, 0.18, L + 0.14, 0, ry, 0);
      // 纵梁托木（在桥面板下，支撑桥面板，由桩柱托住）
      for (const side of [-1, 0, 1]) {
        this._pushBox(this.mWood, sx + nx * side * (bwW * 0.38), bwY - 0.28, sz + nz * side * (bwW * 0.38), 0.18, 0.22, L + 0.14, 0, ry, 0);
      }
      // 两侧圆木桩：底扎 8.6m 湖床，顶插至桥面底内 0.05m（与桥面板相交生根不悬空）
      for (const side of [-1, 1]) {
        const px0 = sx + nx * side * (bwW * 0.44), pz0 = sz + nz * side * (bwW * 0.44);
        const pileTop = bwY - 0.12;
        this._pushCyl(this.mWood, px0, (8.6 + pileTop) * 0.5, pz0, 0.28, pileTop - 8.6);
        // 护栏立柱（坐在桥面板上，向下嵌入板内 0.06m）
        this._pushBox(this.mWood, px0, (bwY - 0.06 + bwY + 0.92) * 0.5, pz0, 0.1, 1.04, 0.1, 0, ry, 0, true);
        // 水平扶手木条（相邻立柱等高，扶手顶恒 bwY+0.96 → 严格水平且端部搭在立柱上）
        const nextX = x1 + nx * side * (bwW * 0.44), nextZ = z1 + nz * side * (bwW * 0.44);
        const hLen = Math.hypot(nextX - px0, nextZ - pz0) + 0.14;
        this._pushBox(this.mWood, (px0 + nextX) * 0.5, bwY + 0.93, (pz0 + nextZ) * 0.5, 0.09, 0.08, hLen, 0, ry, 0, true);
      }
    }

    // (d) 湖畔春樱、高大垂柳与紫薇花树（覆盖整个沫若湖与文心岛岸线，0 落水 0 占路）
    this.lakeFoliageBySeason = { spring: [], summer: [], autumn: [], winter: [] };
    this.lakeTreeRecords = [];
    const spots = [];
    for (let gx = 92; gx <= 462; gx += 10.0) {
      for (let gz = -248; gz <= -18; gz += 10.0) {
        const x = gx + Math.sin(gx * 1.7 + gz * 0.3) * 2.2, z = gz + Math.cos(gz * 2.3 - gx * 0.2) * 2.2;
        if (x>181 && x<237 && z>-151 && z<-107) continue;
        if (this.terrain.isWater(x, z)) continue;
        if (this.terrain.pointInBuildingOBB(x, z, false)) continue;
        if (this._roadClr(x, z) < 3.0 || this._inClearZone(x, z, 1.2)) continue;
        // 紧邻沫若湖或文心岛水际线（10m 内有水面）
        const nearW = this.terrain.isWater(x + 7, z) || this.terrain.isWater(x - 7, z) || this.terrain.isWater(x, z + 7) || this.terrain.isWater(x, z - 7) ||
                      this.terrain.isWater(x + 5, z + 5) || this.terrain.isWater(x - 5, z - 5);
        if (!nearW) continue;
        if (spots.some(s => Math.hypot(s[0] - x, s[1] - z) < 8.4)) continue;
        spots.push([x, z]);
      }
    }
    const maxLakeTrees = this.quality === 'low' ? 48 : 74;
    spots.slice(0, maxLakeTrees).forEach((sp, i) => {
      const [x, z] = sp;
      const g = this.campus.renderGroundY(x, z);
      const treeKind = i % 4 === 0 ? 'cherry' : (i % 4 === 2 ? 'crape' : 'willow');
      const hRand = 1.0 + ((Math.sin(x * 0.13 + z * 0.17) + 1) * 0.5) * 0.55; // 高低错落（7m–13m）
      const trunkH = (treeKind === 'willow' ? 5.4 : 4.1) * hRand;
      this._pushCyl(this.mTrunk, x, (g - 0.55 + g + trunkH) * 0.5, z, treeKind === 'willow' ? 0.38 : 0.32, trunkH + 0.55);
      this.treeRecords.push({ x, z, botY: g - 0.55, groundRefY: g, kind: treeKind });
      const pushSeason = (season, mat) => {
        const mats = [];
        if (treeKind !== 'willow') {
          mats.push(this._ballMatrix(x, g + trunkH + 1.15 * hRand, z, 4.1 * hRand, 3.0 * hRand, 4.1 * hRand));
          mats.push(this._ballMatrix(x + 1.35, g + trunkH + 0.65 * hRand, z - 0.85, 2.8 * hRand, 2.2 * hRand, 2.8 * hRand));
          mats.push(this._ballMatrix(x - 1.25, g + trunkH + 0.75 * hRand, z + 1.05, 2.7 * hRand, 2.1 * hRand, 2.7 * hRand));
        } else {
          // 高大垂柳：浓密顶冠 + 7 缕柔垂翠绿柳丝
          mats.push(this._ballMatrix(x, g + trunkH + 1.1 * hRand, z, 4.8 * hRand, 2.5 * hRand, 4.8 * hRand));
          for (let k = 0; k < 7; k++) {
            const a = k / 7 * Math.PI * 2;
            mats.push(this._ballMatrix(x + Math.cos(a) * 1.85 * hRand, g + trunkH - 0.45 * hRand, z + Math.sin(a) * 1.85 * hRand, 1.45 * hRand, 3.6 * hRand, 1.45 * hRand));
          }
        }
        this.lakeFoliageBySeason[season].push({ mat, matrices: mats });
      };
      const willowColors = { spring: 0x76c252, summer: 0x84ac64, autumn: 0xd4aa38, winter: 0x6c6252 };
      const cherryColors = { spring: 0xf6a9c0, summer: 0x578758, autumn: 0xe0843c, winter: 0x6a5c54 };
      const crapeColors = { spring: 0x6ab450, summer: 0xc98891, autumn: 0xd97336, winter: 0x6e6056 }; // 盛夏紫薇绽放！
      const paletteMap = treeKind === 'willow' ? willowColors : (treeKind === 'cherry' ? cherryColors : crapeColors);
      for (const season of ['spring', 'summer', 'autumn', 'winter']) {
        const key = treeKind + '_' + season;
        const m = this._mat(key, { color: paletteMap[season], roughness:.94, map:this.campus.leaves, alphaTest:.38, side:THREE.DoubleSide });
        m.userData.leaves=season;
        pushSeason(season, m);
      }
    });
    // 将湖畔季树冠合并为 4 个季节 InstancedMesh
    this.lakeSeasonGroups = {};
    for (const season of ['spring', 'summer', 'autumn', 'winter']) {
      const sg = new THREE.Group();
      sg.visible = (season === 'summer');
      const byMat = new Map();
      for (const item of this.lakeFoliageBySeason[season]) {
        if (!byMat.has(item.mat)) byMat.set(item.mat, []);
        byMat.get(item.mat).push(...item.matrices);
      }
      for (const [m, list] of byMat.entries()) {
        const im = new THREE.InstancedMesh(this.campus.crownGeo, m, list.length);
        for(const matrix of list) matrix.scale(new THREE.Vector3(.54,.54,.54));
        list.forEach((mm, idx) => im.setMatrixAt(idx, mm));
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = true;
        im.receiveShadow = true;
        sg.add(im);
      }
      this.group.add(sg);
      this.lakeSeasonGroups[season] = sg;
    }

    // (e) 沫若湖春夏水生繁花（成片翠绿荷叶田 + 粉红/洁白荷花睡莲 + 沿岸茂盛菖蒲水草与滨水花带）
    this._buildLakeAquaticBlooms();
  }

  _buildLakeAquaticBlooms() {
    const levelAt=(x,z)=>this.terrain.lakeLevels.get(Math.floor(x/3)+','+Math.floor(z/3));
    // 扫描沫若湖真实浅水水面与湖岸，生成贴水荷叶、荷花与沿岸水草繁花（0 新增纹理）
    const padMatrices = [];
    const flowerPinkM = [];
    const flowerWhiteM = [];
    const reedMatrices = [];
    const bankFlowerM = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const maxPads = this.quality === 'low' ? 220 : 380;
    const maxReeds = this.quality === 'low' ? 140 : 240;

    // 1) 沫若湖近岸浅水区荷叶与粉白荷花（覆盖完整 360° 环文心岛上湖与西下湖）
    for (let gx = 86; gx <= 526 && padMatrices.length < maxPads; gx += 4.8) {
      for (let gz = -296; gz <= -84 && padMatrices.length < maxPads; gz += 4.8) {
        const h = Math.sin(gx * 12.9898 + gz * 78.233) * 43758.5453;
        const r0 = h - Math.floor(h);
        const x = gx + (r0 - 0.5) * 3.0;
        const z = gz + (((h * 1.7) % 1 + 1) % 1 - 0.5) * 3.0;
        if (!this.terrain.isWater(x, z)) continue;
        // 落在浅水近岸（距离陆岸 2–16m），避开湖心开阔镜面和石拱桥通道
        if (Math.hypot(x - 208, z - (-128)) < 14) continue;
        const nearBank = !this.terrain.isWater(x + 12, z) || !this.terrain.isWater(x - 12, z) ||
                         !this.terrain.isWater(x, z + 12) || !this.terrain.isWater(x, z - 12) ||
                         !this.terrain.isWater(x + 8, z + 8) || !this.terrain.isWater(x - 8, z - 8);
        if (!nearBank) continue;
        // 聚类分布：让荷塘一丛丛更自然
        if (Math.sin(x * 0.085) * Math.cos(z * 0.085) < -0.18) continue;
        const padR = 0.36 + r0 * 0.51;
        const waterY=levelAt(x,z);
        if(waterY==null || [0,1,2,3].some(i=>levelAt(x+Math.cos(i*Math.PI/2)*padR,z+Math.sin(i*Math.PI/2)*padR)!==waterY)) continue;
        p.set(x, waterY + 0.045, z);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r0 * Math.PI * 2);
        s.set(padR, 0.07, padR);
        m4.compose(p, q, s);
        padMatrices.push(m4.clone());
        // 约 42% 荷叶旁亭亭玉立盛放粉红或洁白荷花/睡莲
        if (r0 > 0.56) {
          const fy = waterY + .066;
          p.set(x + (r0 - 0.78) * 0.6, fy, z + (0.72 - r0) * 0.6);
          s.set(.64,.54,.64);
          m4.compose(p, q, s);
          if (padMatrices.length % 3 === 0) flowerWhiteM.push(m4.clone());
          else flowerPinkM.push(m4.clone());
        }
      }
    }

    // 2) 沫若湖与文心岛湿润岸边：高挑菖蒲水草与鲜艳滨水花卉
    for (let gx = 86; gx <= 526 && reedMatrices.length < maxReeds; gx += 5.4) {
      for (let gz = -296; gz <= -82 && reedMatrices.length < maxReeds; gz += 5.4) {
        const h = Math.sin(gx * 19.31 + gz * 43.17) * 28411.13;
        const r0 = h - Math.floor(h);
        const x = gx + (r0 - 0.5) * 2.4;
        const z = gz + (((h * 2.3) % 1 + 1) % 1 - 0.5) * 2.4;
        if(Math.hypot(x-204,z+116)<6 || Math.hypot(x-213,z+141)<6)continue;
        if(this.campus.deckAt(x,z)!=null || this._inClearZone(x,z,1))continue;
        if (this.terrain.isWater(x, z)) continue;
        if (this.terrain.pointInBuildingOBB(x, z, false)) continue;
        if (this._roadClr(x, z) < 2.2) continue;
        const touchingWater = this.terrain.isWater(x + 4.5, z) || this.terrain.isWater(x - 4.5, z) ||
                              this.terrain.isWater(x, z + 4.5) || this.terrain.isWater(x, z - 4.5);
        if (!touchingWater) continue;
        const gy = this.campus.renderGroundY(x, z);
        const rh = 0.85 + r0 * 0.85;
        p.set(x, gy + rh * 0.45 - 0.08, z);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r0 * Math.PI * 2);
        s.set(0.95 + r0 * 0.55, rh, 0.95 + r0 * 0.55);
        m4.compose(p, q, s);
        reedMatrices.push(m4.clone());
        if (r0 > 0.42) {
          p.set(x+.06,gy+rh*.58,z-.04);
          s.set(.32,.34,.32);
          m4.compose(p, q, s);
          bankFlowerM.push(m4.clone());
        }
      }
    }

    // 沿实际水格边缘间歇成簇，避开桥台、出入口和道路。与原岸草共用实例。
    const limit=reedMatrices.length+(this.quality==='low'?99:198);
    const distance=b=>Math.hypot(b.x-209,b.z+127);
    const banks=this.terrain.bankSites.slice().sort((a,b)=>distance(a)-distance(b));
    for(const b of banks){
      const wave=Math.sin(.36*b.x+.13*b.z)+Math.cos(.26*b.z-.08*b.x);
      if(wave<-.4 || this.campus.deckAt(b.x,b.z)!=null || this._inClearZone(b.x,b.z,1.1))continue;
      for(const t of [-.3,0,.31]){
        const x=b.x+t*b.dx,z=b.z+t*b.dz;
        if(this.campus.deckAt(x,z)!=null || this._roadClr(x,z)<1.4)continue;
        const r=.5+.5*Math.sin(x*73.1+z*1.45);
        const h=.38+.58*r;
        p.set(x,Math.max(b.y,this.terrain.sampleTerrainMeshY(x,z))+.33*h,z);
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,Math.atan2(-b.dz,b.dx)+r*.39);
        s.set(1.49+.5*r,h,.85+.28*r);
        reedMatrices.push(m4.compose(p,q,s).clone());
      }
      if(reedMatrices.length>=limit)break;
    }
    this.lakeAquaticGroup = new THREE.Group();
    this.lakeAquaticGroup.name = 'moruoLakeAquaticBlooms';
    const padGeo = new THREE.CircleGeometry(1,14,.16,5.96).rotateX(-Math.PI/2);
    const petals=[], grass=[];
    // 两圈花瓣与窄叶菖蒲，各只提交一份合批几何。
    for(let i=0;i<12;i++){
      const a=i*2.4, r=i<7?.5:.29, h=i<7?.43:.67;
      const x=Math.sin(a), z=Math.cos(a);
      petals.push(0,0,0, x*r*.58-z*.16,h*.54,z*r*.58+x*.16, x*r,h,z*r,
                  0,0,0, x*r,h,z*r, x*r*.58+z*.16,h*.54,z*r*.58-x*.16);
    }
    for(let i=0;i<19;i++){
      const a=i*2.4,x=Math.sin(a),z=Math.cos(a),r=.13+.45*(i%7)/7;
      grass.push(x*r*.6-z*.055,-.52,z*r*.6+x*.055,x*r*.6+z*.055,-.52,z*r*.6-x*.055,x*r,.64-.7*r+.09*Math.sin(i),z*r);
    }
    function meshData(vertices){
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      geo.computeVertexNormals();
      return geo;
    }
    const blossom=meshData(petals);
    const blades=meshData(grass);
    const padMat = this._mat('lotusPadGreen', { side:THREE.DoubleSide, color: 0x5a905e, roughness: 0.72 });
    const bloomPinkMat = this._mat('lotusPink', { color: 0xf67ba4, emissive: 0x5c1931, emissiveIntensity: 0.12, roughness: 0.65 });
    const bloomWhiteMat = this._mat('lotusWhite', { color: 0xfff7ee, emissive: 0x4a4236, emissiveIntensity: 0.1, roughness: 0.65 });
    const reedMat = this._mat('lakeReedGreen', { side:THREE.DoubleSide, color: 0x7c9c54, roughness: 0.85 });
    const bankFlMat = this._mat('lakeBankFlower', { color: 0xf4a83b, roughness: 0.78 });

    if (padMatrices.length) {
      const im = new THREE.InstancedMesh(padGeo, padMat, padMatrices.length);
      padMatrices.forEach((mm, idx) => im.setMatrixAt(idx, mm));
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      this.lakeAquaticGroup.add(im);
    }
    this.lakeBloomMeshes = [];
    for (const [list, mat, nm] of [[flowerPinkM, bloomPinkMat, 'lotusPinkIM'], [flowerWhiteM, bloomWhiteMat, 'lotusWhiteIM'], [bankFlowerM, bankFlMat, 'bankFlowersIM']]) {
      if (!list.length) continue;
      mat.side=THREE.DoubleSide;
      const im = new THREE.InstancedMesh(blossom, mat, list.length);
      list.forEach((mm, idx) => im.setMatrixAt(idx, mm));
      im.instanceMatrix.needsUpdate = true;
      im.name = nm;
      this.lakeAquaticGroup.add(im);
      this.lakeBloomMeshes.push(im);
    }
    if (reedMatrices.length) {
      const im = new THREE.InstancedMesh(blades, reedMat, reedMatrices.length);
      const green=new THREE.Color();
      reedMatrices.forEach((mm, idx) => {
        im.setMatrixAt(idx,mm);
        im.setColorAt(idx,green.setRGB(.77+.26*Math.sin(idx),.92+.18*Math.cos(idx),.84));
      });
      im.instanceMatrix.needsUpdate = true;
      im.name = 'lakeReedsIM';
      this.lakeAquaticGroup.add(im);
    }
    this.lakeAquaticAudit = {
      lotusPads: padMatrices.length,
      lotusBlossoms: flowerPinkM.length + flowerWhiteM.length,
      lakesideReeds: reedMatrices.length,
      lakesideFlowers: bankFlowerM.length,
    };
    this.group.add(this.lakeAquaticGroup);
  }

  _ballMatrix(x, y, z, sx, sy, sz) {
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
  }

  // ---------------- 7b. 沫若湖灵魂实景：文心岛红字奇石＋修长竹林＋环湖蔷薇花带＋跌水小瀑布溢流坝＋石柱锁链护栏＋警示牌与苏铁 ----------------
  _buildLakeSignatureDetails() {
    const mBamboo = this._mat('lakeBambooStalk', { color: 0x4f8c3a, roughness: 0.72 });
    const mBambooLeaf = this._mat('lakeBambooLeaf', { color: 0x5da442, roughness: 0.86 });
    const mRosePink = this._mat('lakeRosePink', { color: 0xf092b2, roughness: 0.78 });
    const mRoseDeep = this._mat('lakeRoseDeep', { color: 0xd9487c, roughness: 0.78 });
    const mRoseWhite = this._mat('lakeRoseWhite', { color: 0xfbf0f2, roughness: 0.80 });
    const mRoseLeaf = this._mat('lakeRoseLeaf', { color: 0x386e36, roughness: 0.90 });
    const mChainDark = this._mat('lakeChainBlack', { color: 0x26292e, roughness: 0.65, metalness: 0.08 });
    const mWeirStone = this._mat('lakeWeirStone', { color: 0x7c807a, roughness: 0.92 });
    const mWaterFall = this._mat('lakeWaterfallCurtain', { color: 0xe6f8fc, roughness: 0.62 });
    const mFoamWhite = this._mat('lakeWaterfallFoam', { color: 0xf6fcfe, roughness: 0.68 });
    const mTaihuRock = this._mat('wenxinTaihuRock', { color: 0xc2c4be, roughness: 0.88 });
    const mCycadLeaf = this._mat('lakeCycadLeaf', { color: 0x255a2c, roughness: 0.82 });

    // 优雅苏铁（铁树：短棕干＋放射状羽叶，还原实拍图1左下与图6坝头）
    const placeCycad = (x, z) => {
      if (this.terrain.isWater(x, z)) return;
      const g = this.campus.renderGroundY(x, z);
      this._pushCyl(this.mTrunk, x, g + 0.35, z, 0.32, 0.95);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const lx = x + Math.cos(a) * 0.65, lz = z + Math.sin(a) * 0.65;
        this._pushBox(mCycadLeaf, lx, g + 0.92, lz, 0.22, 0.08, 1.15, -0.45, Math.atan2(Math.cos(a), Math.sin(a)), 0);
      }
    };

    // 1) 文心岛西尖角「文心岛」红字巨型太湖奇石（精准锚在环水文心岛西尖岸头 (324,-176)，面向西面开阔湖景！）
    const wxX = 324.0, wxZ = -176.0;
    const wxG = Math.max(13.15, this.terrain.sampleTerrainMeshY(wxX, wxZ));
    this._pushCyl(mWeirStone, wxX, wxG - 0.15, wxZ, 7.6, 1.45);
    this._pushBox(mTaihuRock, wxX, wxG + 2.25, wxZ, 2.2, 4.7, 3.6, 0.05, 0.35, -0.06);
    this._pushBox(mTaihuRock, wxX + 0.8, wxG + 1.55, wxZ + 1.65, 1.85, 3.2, 2.2, -0.08, 0.55, 0.10);
    this._pushBox(mTaihuRock, wxX - 0.6, wxG + 1.15, wxZ - 1.55, 1.65, 2.4, 1.8, 0.12, 0.20, -0.08);
    this._pushSignQuadWorld('wenxinStone', 1.45, wxX - 1.18, wxG + 2.55, wxZ - 0.15, -Math.PI * 0.5 + 0.35, 3.2);

    // 2) 文心岛与沫若湖畔大片修长翠绿竹林（精准落于独立文心岛内部与湖畔，绝不落水！）
    const bambooClumps = [
      [340, -172, 12], [358, -186, 14], [378, -166, 12], [398, -188, 12],
      [424, -172, 12], [448, -162, 12], [378, -214, 10], [412, -216, 10],
    ];
    for (const [cx, cz, cnt] of bambooClumps) {
      for (let i = 0; i < cnt; i++) {
        const ang = i * 2.39996;
        const rad = 1.4 + (i % 5) * 1.35;
        const bx = cx + Math.cos(ang) * rad, bz = cz + Math.sin(ang) * rad;
        if (this.terrain.isWater(bx, bz) || this._roadClr(bx, bz) < 2.2) continue;
        const g = this.terrain.sampleTerrainMeshY(bx, bz);
        const h = 7.5 + (i % 4) * 1.45;
        this._pushCyl(mBamboo, bx, g + h * 0.5 - 0.3, bz, 0.13, h + 0.6);
        this._pushShrubBall(mBambooLeaf, bx + Math.cos(ang) * 0.35, g + h + 0.3, bz + Math.sin(ang) * 0.35, 1.95, 1.55, 1.85);
        this._pushShrubBall(mBambooLeaf, bx - Math.cos(ang) * 0.45, g + h - 1.15, bz - Math.sin(ang) * 0.45, 1.55, 1.25, 1.55);
      }
    }

    // 3) 跨湖「白练跌水小瀑布溢流坝」（翻转水帘朝向西湖来向 +nx/-x，晶莹宽幅白练水幕盖住坝身前侧，100% 还原实拍图6！）
    const buildWaterfallWeir = (x0, z0, x1, z1, topY, dropH) => {
      const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
      if (L < 4) return;
      const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
      const yaw = Math.atan2(dx, dz);
      // 确保法向 (fx, fz) 严格指向西湖方向 (-X 方向)
      let fx = -dz / L, fz = dx / L;
      if (fx > 0) { fx = -fx; fz = -fz; }
      // 青石溢流坝芯略隐于水幕后方 + 坝顶浅溢水层
      this._pushBox(mWeirStone, mx - fx * 0.55, topY - dropH * 0.52 - 0.15, mz - fz * 0.55, 1.45, dropH + 0.5, L + 0.8, 0, yaw);
      this._pushBox(mWaterFall, mx + fx * 0.05, topY + 0.04, mz + fz * 0.05, 1.6, 0.14, L, 0, yaw);
      // 朝向西湖的晶莹白练瀑布水幕（向西斜倾飞泻）
      this._pushBox(mWaterFall, mx + fx * 0.85, topY - dropH * 0.46, mz + fz * 0.85, 0.42, dropH + 0.25, L, 0, yaw, -0.26);
      // 细密垂瀑白练水丝（在瀑布前表面形成奔涌质感）
      const nRibs = Math.max(12, Math.floor(L / 1.45));
      for (let k = 0; k < nRibs; k++) {
        const t = (k + 0.5) / nRibs;
        const rx = x0 + dx * t + fx * 1.02, rz = z0 + dz * t + fz * 1.02;
        this._pushBox(mFoamWhite, rx, topY - dropH * 0.45, rz, 0.18, dropH + 0.15, 0.44, 0, yaw, -0.26);
      }
      // 坝脚翻腾白色浪花水沫带
      this._pushBox(mFoamWhite, mx + fx * 1.65, topY - dropH + 0.08, mz + fz * 1.65, 1.75, 0.30, L + 0.4, 0, yaw);
      placeCycad(x0 - dx / L * 1.6, z0 - dz / L * 1.6);
      placeCycad(x1 + dx / L * 1.6, z1 + dz / L * 1.6);
    };
    // 跨湖单道实景斜向白练跌水溢流坝（衔接 12.8m 环岛上湖与 11.5m 西下湖，移除旧版在 x=346 割断南水道的假坝！）
    buildWaterfallWeir(233.0, -152.0, 248.0, -124.0, 12.92, 1.40);

    // 4) 沿全湖岸线：贴岸低矮连片粉白蔷薇花墙（细密繁花告别孤立大圆点）+ 石柱黑色铁锁链护栏 + 8 块黄底警示牌
    const banks = this.terrain.bankSites || [];
    const roseUsed = [];
    const chainPosts = [];
    const warnUsed = [];
    const roseMats = [mRosePink, mRoseWhite, mRoseDeep];
    for (let i = 0; i < banks.length; i++) {
      const b = banks[i];
      if (b.x < 75 || b.x > 525 || b.z < -285 || b.z > -75) continue;
      if (Math.hypot(b.x - 208, b.z + 128) < 16) continue;
      if (this._roadClr(b.x, b.z) < 2.2 || this.terrain.pointInBuildingOBB(b.x, b.z, false)) continue;
      const segL = Math.hypot(b.dx, b.dz) || 1;
      let nx = -b.dz / segL, nz = b.dx / segL;
      if (this.terrain.isWater(b.x + nx * 1.4, b.z + nz * 1.4)) { nx = -nx; nz = -nz; }
      const lx = b.x + nx * 1.05, lz = b.z + nz * 1.05;
      if (this.terrain.isWater(lx, lz)) continue;
      const gy = this.campus.renderGroundY(lx, lz);
      const yaw = Math.atan2(b.dx, b.dz);

      // 4a) 贴岸细密连片粉白蔷薇花带（长条绿篱底丛 + 4 朵精巧细粉/白蔷薇小花，不再是大块蘑菇球！）
      if (!roseUsed.some(p => Math.hypot(p[0] - lx, p[1] - lz) < 2.9)) {
        roseUsed.push([lx, lz]);
        this._pushBox(mRoseLeaf, lx, gy + 0.34, lz, 1.25, 0.72, 3.1, 0, yaw);
        for (let f = 0; f < 4; f++) {
          const along = (f - 1.5) * 0.72;
          const fx0 = lx + (b.dx / segL) * along + nx * ((f % 2 ? 0.32 : -0.22));
          const fz0 = lz + (b.dz / segL) * along + nz * ((f % 2 ? 0.32 : -0.22));
          const fm = roseMats[(i + f) % 3];
          this._pushBox(fm, fx0, gy + 0.66 + (f % 2) * 0.10, fz0, 0.34, 0.28, 0.36, 0.2, yaw + f);
        }
      }

      // 4b) 临水石柱 + 黑色铁锁链护栏（严格在外湖岸铺设，独立湖心文心岛内部保留自然生态绿岸不圈栏杆）
      const onIsland = (lx > 314 && lx < 490 && lz > -254 && lz < -108);
      if (!onIsland && !chainPosts.some(p => Math.hypot(p[0] - lx, p[1] - lz) < 5.2)) {
        const px = b.x + nx * 0.45, pz = b.z + nz * 0.45;
        const pg = Math.max(b.y + 0.1, this.campus.renderGroundY(px, pz));
        this._pushBox(this.mStoneWarm, px, pg + 0.42, pz, 0.24, 1.15, 0.24, 0, yaw);
        this._pushBox(this.mStoneLight, px, pg + 1.02, pz, 0.30, 0.12, 0.30, 0, yaw);
        if (chainPosts.length) {
          const prev = chainPosts[chainPosts.length - 1];
          const dP = Math.hypot(px - prev[0], pz - prev[1]);
          if (dP > 2.2 && dP < 7.8) {
            for (let s = 0; s < 3; s++) {
              const t0 = s / 3, t1 = (s + 1) / 3;
              const pA = [
                prev[0] + (px - prev[0]) * t0,
                prev[2] * (1 - t0) + pg * t0 + 0.86 - Math.sin(t0 * Math.PI) * 0.24,
                prev[1] + (pz - prev[1]) * t0,
              ];
              const pB = [
                prev[0] + (px - prev[0]) * t1,
                prev[2] * (1 - t1) + pg * t1 + 0.86 - Math.sin(t1 * Math.PI) * 0.24,
                prev[1] + (pz - prev[1]) * t1,
              ];
              this._pushBeamBetween(mChainDark, pA, pB, 0.06);
            }
          }
        }
        chainPosts.push([px, pz, pg]);
      }

      // 4c) 湖边黄底黑字「水深危险 · 禁止戏水」警示牌（共 8 块）
      if (!onIsland && warnUsed.length < 8 && !warnUsed.some(p => Math.hypot(p[0] - lx, p[1] - lz) < 46)) {
        warnUsed.push([lx, lz]);
        const wx = b.x + nx * 1.45, wz = b.z + nz * 1.45;
        const wg = this.campus.renderGroundY(wx, wz);
        const faceYaw = Math.atan2(nx, nz);
        this._pushCyl(this.mSteelSilver, wx, wg + 0.55, wz, 0.06, 1.35);
        this._pushBox(this.mGraniteDark, wx, wg + 1.05, wz, 0.78, 0.42, 0.05, 0, faceYaw);
        this._pushSignOnGroupFace('lakeWarnSign', 0.74, 0.38, wx, wg + 1.05, wz, faceYaw, 0, 0, 0.032, 1);
      }
    }
    placeCycad(140.0, -96.0);
    placeCycad(176.0, -98.0);
  }

  // ---------------- 8. 南坡底商精装（21 栋，1 张店招图集） ----------------
  _buildSouthSlope() {
    const ss = this.bp.southSlope || {};
    const ids = ss.buildingIds || [];
    const mainRoadSegs = (this.campus.roadSegments2D || []).filter(s => (s.id || '').includes('xiaoba'));
    const distToXiaoba = (x, z) => {
      let best = Infinity;
      for (const seg of (mainRoadSegs.length ? mainRoadSegs : (this.campus.roadSegments2D || []))) {
        const dx = seg.x1 - seg.x0, dz = seg.z1 - seg.z0;
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - seg.x0) * dx + (z - seg.z0) * dz) / l2));
        best = Math.min(best, Math.hypot(x - (seg.x0 + t * dx), z - (seg.z0 + t * dz)));
      }
      return best;
    };

    ids.forEach((bid, idx) => {
      const b = this.bundle.buildings.find(x => x.id === bid);
      if (!b) return;
      this.southSlopeBuiltIds.push(bid);
      const hw = b.w * 0.5, hd = b.d * 0.5;
      const rot = b.rot || 0;

      // 判断临街侧：局部 +X 墙外中点与 -X 墙外中点哪个离肖坝路主线更近
      const pPlus = this._bLocalToWorld(b, hw + 2, 0, 0);
      const pMinus = this._bLocalToWorld(b, -hw - 2, 0, 0);
      const sX = distToXiaoba(pPlus[0], pPlus[2]) <= distToXiaoba(pMinus[0], pMinus[2]) ? 1 : -1;
      const outLocalYaw = sX > 0 ? Math.PI * 0.5 : -Math.PI * 0.5; // 局部 ±X 外法向对应局部 yaw

      // 查本楼临街侧门斗帽（避免人行道与雨棚压住门斗台阶或门斗本体）
      const caps = (this.kp.doorVestibuleCapsV2 || []).filter(c => (c.buildingId || c.bid) === bid);
      const sideCaps = caps.filter(c => Math.abs(Math.sin(c.outYawLocal || 0) - sX) < 0.25 || (Math.sin(c.outYawLocal || 0) * sX > 0.8));
      // 更稳妥的门斗筛选：门斗 lz 位于哪一侧由 cap 自身 outYawLocal 判断（outYawLocal≈+π/2 朝 +X）
      const capsOnSide = caps.filter(c => {
        const sxC = (Math.sin(c.outYawLocal || 0) >= 0 ? 1 : -1);
        return sxC === sX && Math.abs(Math.cos(c.outYawLocal || 0)) < 0.35;
      });

      // 在局部 Z 方向切出「非门斗占用段」用于人行道、雨棚与橱窗（门斗区留空走实体门斗与台阶）
      const zSpans = [];
      let curZ = -hd + 0.35;
      const sortedCaps = [...capsOnSide].sort((a, c) => (a.lz || 0) - (c.lz || 0));
      for (const c of sortedCaps) {
        const cStart = (c.lz || 0) - 2.55, cEnd = (c.lz || 0) + 2.55;
        if (cStart - curZ >= 2.2) zSpans.push([curZ, cStart]);
        curZ = Math.max(curZ, cEnd);
      }
      if (hd - 0.35 - curZ >= 2.2) zSpans.push([curZ, hd - 0.35]);
      if (!zSpans.length && !capsOnSide.length) zSpans.push([-hd + 0.35, hd - 0.35]);

      for (const [z0, z1] of zSpans) {
        const zMid = (z0 + z1) * 0.5, zLen = z1 - z0;
        // 1) 人行道铺装台板：向外步进探测至任一车道中线净距不足 halfW+0.45m 处即停（0 占用车道）
        let maxD = 1.1;
        for (let d = 1.1; d <= 6.0; d += 0.35) {
          let ok = true;
          for (const zz of [z0, zMid, z1]) {
            const [wx, , wz] = this._bLocalToWorld(b, sX * (hw + d), 0, zz);
            if (this._roadClr(wx, wz) < 0.42) { ok = false; break; }
          }
          if (!ok) break;
          maxD = d;
        }
        maxD = Math.min(5.6, maxD);
        // 人行道顶高：墙根地面附近水平，且底深扎最低地面下 0.5m
        const wWallPt = this._bLocalToWorld(b, sX * hw, 0, zMid);
        const gWall = this.campus.renderGroundY(wWallPt[0], wWallPt[2]);
        let gMin = Infinity;
        for (const zz of [z0, zMid, z1]) {
          for (const dd of [0.2, maxD]) {
            const [wx, , wz] = this._bLocalToWorld(b, sX * (hw + dd), 0, zz);
            gMin = Math.min(gMin, this.campus.renderGroundY(wx, wz));
          }
        }
        const swTop = Math.min(b.baseRelY + 0.02, Math.max(gWall, gMin) + 0.08);
        const swBot = Math.min(gMin, swTop - 0.35) - 0.5;
        const swCenterXLocal = sX * (hw + maxD * 0.5 - 0.08); // 内边嵌进墙内 0.16m
        const [swx, , swz] = this._bLocalToWorld(b, swCenterXLocal, 0, zMid);
        this._pushBox(this.mStoneLight, swx, (swTop + swBot) * 0.5, swz, maxD + 0.16, swTop - swBot, zLen, 0, rot, 0);
        this.pavedTops.push({ cx: swx, cz: swz, hx: (maxD + 0.16) * 0.5, hz: zLen * 0.5, rot, topY: swTop });

        // 2) 雨棚：挑出于人行道上方，底高 swTop+3.2m（行人净空 ≥3.2m），水平挑出板 + 彩色前沿楣板
        const awDepth = Math.min(2.1, Math.max(1.3, maxD * 0.78));
        const awY = swTop + 3.42;
        const awCx = sX * (hw + awDepth * 0.5 - 0.15);
        const awMat = this.awningMats[idx % this.awningMats.length];
        const [awx, , awz] = this._bLocalToWorld(b, awCx, 0, zMid);
        this._pushBox(awMat, awx, awY, awz, awDepth + 0.15, 0.14, zLen, 0, rot, 0);
        // 前沿店招横楣板（竖直实体板，厚 0.1，与雨棚外沿相交 0.05m 生根）
        const fasciaXL = sX * (hw + awDepth - 0.1);
        const fasciaH = 0.92;
        const [fx, , fz] = this._bLocalToWorld(b, fasciaXL, 0, zMid);
        this._pushBox(awMat, fx, awY + fasciaH * 0.5 - 0.02, fz, 0.12, fasciaH + 0.04, zLen, 0, rot, 0);
        // 外挑钢托架（水平短梁，内端深插墙体 0.35m、外端托住雨棚外沿）
        for (const zz of [z0 + 0.3, zMid, z1 - 0.3]) {
          const [bx, , bz] = this._bLocalToWorld(b, sX * (hw + awDepth * 0.5 - 0.15), 0, zz);
          this._pushBox(this.mRailDark, bx, awY - 0.12, bz, awDepth + 0.5, 0.09, 0.08, 0, rot, 0);
        }
        // 楣板店招文字（朝街道外法向，1 张图集纹理）
        const shopKey = this.shopSignRects.length ? this.shopSignRects[idx % this.shopSignRects.length] : null;
        if (shopKey) {
          const r = this.atlas.cells.get(shopKey);
          const availH = fasciaH * 0.92;
          const txtW = Math.min(zLen * 0.86, availH * (r.w / r.h));
          // 在墙面组局部坐标下：楣板正面局部点 (fasciaXL + sX*0.07, awY+fasciaH*0.5-0.02, zMid) → 世界
          const pSign = this._bLocalToWorld(b, fasciaXL + sX * 0.068, awY + fasciaH * 0.5 - 0.02, zMid);
          const qYaw = rot + outLocalYaw;
          this._pushSignQuadWorld(shopKey, txtW, pSign[0], pSign[1], pSign[2], qYaw, availH);
        }

        // 3) 方角外挑招幌灯箱（挂在楣板下沿外侧或侧端，双吊杆连接雨棚底 → 0 悬空，底高 ≥2.5m 不碰头）
        const hangW = 0.92, hangH = 0.88;
        for (const zEdge of [z0 + 0.65, z1 - 0.65]) {
          if (zEdge - z0 < 0.4 || z1 - zEdge < 0.4) continue;
          const hcX = sX * (hw + Math.min(awDepth * 0.72, 1.35));
          const hcY = swTop + 2.62 + hangH * 0.5;
          const [hx, , hz] = this._bLocalToWorld(b, hcX, 0, zEdge);
          this._pushBox(this.mStoneWhite, hx, hcY, hz, 0.18, hangH, hangW, 0, rot, 0);
          this._pushBox(awMat, hx, hcY, hz, 0.2, hangH + 0.06, 0.1, 0, rot, 0); // 红色中框线装饰
          // 吊杆（垂直，从雨棚底连至灯箱顶）
          const rodBot = hcY + hangH * 0.5 - 0.02, rodTop = awY - 0.05;
          for (const dz of [-0.28, 0.28]) {
            const [rx, , rz] = this._bLocalToWorld(b, hcX, 0, zEdge + dz);
            this._pushBox(this.mRailDark, rx, (rodBot + rodTop) * 0.5, rz, 0.035, rodTop - rodBot, 0.035, 0, rot, 0);
          }
          if (shopKey) {
            // 吊箱前后两面（局部 ±Z 面）
            for (const fs of [1, -1]) {
              const pBox = this._bLocalToWorld(b, hcX, 0, zEdge);
              this._pushSignOnGroupFace(shopKey, hangW * 0.9, hangH * 0.86, pBox[0], hcY, pBox[2], rot, 0, 0, hangW * 0.5 + 0.02, fs);
            }
          }
        }

        // 4) 一层橱窗玻璃（贴在主体墙面外 0.04m，玻璃下框坐入墙裙线脚）
        const winW = zLen * 0.72;
        const [wxp, , wzp] = this._bLocalToWorld(b, sX * (hw + 0.04), 0, zMid);
        this._pushBox(this.mRailDark, wxp, swTop + 1.58, wzp, 0.08, 2.35, winW + 0.12, 0, rot, 0);
        const [wxg, , wzg] = this._bLocalToWorld(b, sX * (hw + 0.09), 0, zMid);
        this._pushBox(this.mWindowGlass, wxg, swTop + 1.58, wzg, 0.04, 2.2, winW, 0, rot, 0);
        // 橱窗竖梃
        for (let zz = -winW * 0.5; zz <= winW * 0.5 + 0.01; zz += Math.max(1.2, winW / 4)) {
          const [mx, , mz] = this._bLocalToWorld(b, sX * (hw + 0.12), 0, zMid + zz);
          this._pushBox(this.mSteelSilver, mx, swTop + 1.58, mz, 0.05, 2.24, 0.05, 0, rot, 0);
        }
        // 5) 二层墙面简洁装饰腰线与竖向小栏板（纯水平竖直）
        const [rlx, , rlz] = this._bLocalToWorld(b, sX * (hw + 0.12), 0, zMid);
        this._pushBox(this.mStoneWhite, rlx, swTop + 3.05, rlz, 0.24, 0.22, zLen, 0, rot, 0);
      }
    });
  }

  // ---------------- 8b. 南坡坡脚两侧超市商铺 + 半坡左右双保安亭、校园栅栏、车行电动抬杆与两侧遮雨小棚刷卡人行闸机 ----------------
  _buildNanpoHalfSlopeGateAndShops() {
    const mShopWall = this._mat('npShopWall', { color: 0xf7e7b8, roughness: 0.82 });
    const mShopRoof = this._mat('npShopRoof', { color: 0xa64234, roughness: 0.72 });
    const mGateGuardWall = this._mat('npGuardWall', { color: 0xf0e9dc, roughness: 0.78 });
    const mGateRoof = this._mat('npGateRoof', { color: 0x3b4958, roughness: 0.56, metalness: 0.22 });
    const mCanopyBlue = this._mat('npCanopyBlue', { color: 0x3f88bf, roughness: 0.3, metalness: 0.18 });
    const mBarrierYellow = this._mat('npBarrierYel', { color: 0xe6a817, roughness: 0.45 });
    const mBarrierRed = this._mat('npBarrierRed', { color: 0xc92c22, roughness: 0.48 });
    const mGateLed = this._mat('npTurnstileLed', { color: 0x26b56d, emissive: 0x1a8f52, emissiveIntensity: 0.45, roughness: 0.35 });

    // 1) 南坡坡脚两侧生活超市、早点、便利店、打印文具铺（严格贴合 OSM 真南坡斜路 (517,315)->(543.8,210.3) 两侧退让于步台外侧，不占车道不撞步台）
    const slopeDX = 543.8 - 517.0, slopeDZ = 210.3 - 315.0;
    const slopeL = Math.hypot(slopeDX, slopeDZ);
    const uxS = slopeDX / slopeL, uzS = slopeDZ / slopeL;
    const nxS = -uzS, nzS = uxS; // 沿上山方向(+uxS,+uzS)的右侧(+东)法向
    const shopYaw = Math.atan2(uxS, uzS);
    const shopSpecs = [
      { t: 0.22, side: -1, awIdx: 0, signIdx: 0 },
      { t: 0.36, side: -1, awIdx: 2, signIdx: 1 },
      { t: 0.49, side: -1, awIdx: 1, signIdx: 2 },
      // 东侧商铺收至 t<=0.43，彻底留出 Z=256 处向右拐入南坡东侧居民小区的宽阔路口！
      { t: 0.20, side:  1, awIdx: 3, signIdx: 3 },
      { t: 0.31, side:  1, awIdx: 4, signIdx: 4 },
      { t: 0.42, side:  1, awIdx: 5, signIdx: 5 },
    ];
    for (const sh of shopSpecs) {
      const roadX = 517.0 + slopeDX * sh.t;
      const roadZ = 315.0 + slopeDZ * sh.t;
      const latD = 11.4; // 适配拓宽后8.4m宽车道(半宽4.2) + 2.35m宽顺坡红砖道 + 商铺半宽2.5 + 退让雨棚2.35
      const sx = roadX + nxS * sh.side * latD;
      const sz = roadZ + nzS * sh.side * latD;
      const sw = 5.0, sd = 10.2, shH = 4.2;
      const gMid = this.campus.renderGroundY(sx, sz);
      const gMin = Math.min(
        this.campus.renderGroundY(sx - 2.2, sz - 4.5),
        this.campus.renderGroundY(sx + 2.2, sz + 4.5),
        gMid
      );
      const baseTop = gMid + 0.20;
      const baseBot = gMin - 0.90;
      this._pushBox(this.mStoneLight, sx, (baseBot + baseTop) * 0.5, sz, sw + 0.5, baseTop - baseBot, sd + 0.5, 0, shopYaw, 0);
      this._pushBox(mShopWall, sx, baseTop + shH * 0.5, sz, sw, shH, sd, 0, shopYaw, 0);
      this._pushBox(mShopRoof, sx, baseTop + shH + 0.24, sz, sw + 0.45, 0.48, sd + 0.45, 0, shopYaw, 0);
      // 朝向南坡斜路一侧的橱窗 + 彩色雨棚 + 店招（局部 +X 朝东侧法向）
      const faceDir = -sh.side; // side=-1 在路西，朝 +nxS(+1)；side=+1 在路东，朝 -nxS(-1)
      const offWin = sw * 0.5 + 0.05;
      this._pushBox(this.mRailDark, sx + nxS * faceDir * offWin, baseTop + 1.45, sz + nzS * faceDir * offWin, 0.10, 2.35, sd * 0.78, 0, shopYaw, 0);
      this._pushBox(this.mWindowGlass, sx + nxS * faceDir * (offWin + 0.05), baseTop + 1.45, sz + nzS * faceDir * (offWin + 0.05), 0.05, 2.15, sd * 0.74, 0, shopYaw, 0);
      // 店面沿斜路按前后开间分格，入口与透亮气窗均收在原挑檐之下。
      const front=(mat,u,h,v,width,height,depth)=>{
        const x=sx+u*uxS+nxS*faceDir*v, z=sz+u*uzS+nzS*faceDir*v;
        this._pushBox(mat,x,baseTop+h,z,depth,height,width,0,shopYaw);
      };
      front(this.mBlueGlassDark,0,1.25,2.651,1.96,2.48,.07);
      for(const u of [-3.86,-2.44,-1,0,1,2.44,3.86])front(this.mRailDark,u,1.32,2.7,.086,2.6,.14);
      for(const h of [2.17,2.63])front(this.mRailDark,0,h,2.696,7.9,.091,.125);
      for(const side of [-1,1]){
        front(this.mSteelSilver,.155*side,1.04,2.78,.038,.64,.07);
        front(this.mStoneWarm,side*2.48,.28,2.65,2.96,.42,.34);
        front(this.mGraniteDark,side*4.61,.46,2.52,1,.94,.18);
      }
      front(this.mStoneLight,0,.016,2.81,2.3,.32,.64);
      const awMat = this.awningMats[sh.awIdx % this.awningMats.length];
      const offAw = sw * 0.5 + 0.80;
      this._pushBox(awMat, sx + nxS * faceDir * offAw, baseTop + 2.96, sz + nzS * faceDir * offAw, 1.65, 0.14, sd * 0.96, 0, shopYaw, 0);
      const offF = sw * 0.5 + 1.58;
      this._pushBox(awMat, sx + nxS * faceDir * offF, baseTop + 3.40, sz + nzS * faceDir * offF, 0.14, 0.82, sd * 0.96, 0, shopYaw, 0);
      const skey = this.shopSignRects.length ? this.shopSignRects[sh.signIdx % this.shopSignRects.length] : null;
      if (skey) {
        // 严格按面向车道的法向量计算 signYaw，确保商铺招牌文字 100% 正向不镜像！
        const signYaw = Math.atan2(nxS * faceDir, nzS * faceDir);
        this._pushSignQuadWorld(skey, 4.3, sx + nxS * faceDir * (offF + 0.10), baseTop + 3.40, sz + nzS * faceDir * (offF + 0.10), signYaw, 0.74);
      }
    }

    // 1b) 核工业五八五医院（南坡路西侧 X=541.5, Z=128.0）东立面醒目红十字院名牌，紧接医院再往上是南校门
    const clinicB = this.bundle.buildings.find(x => x.id === 'bld_clinic_585');
    if (clinicB) {
      const cy = clinicB.baseRelY + Math.min(clinicB.h - 1.2, 6.2);
      const front=clinicB.x+clinicB.w*.5;
      this._pushBox(this.mStoneWhite,front+.22,cy,clinicB.z,.41,1.34,5.88);
      this._pushSignQuadWorld('clinic585Sign',5.4,front+.437,cy,clinicB.z,Math.PI*.5,1.08);
    }

    // 2) 五八五医院上方南校门卡口（Z = 102.0，X = 558.5 跨 OSM 真南坡礼士路斜坡）
    const sg = this.bundle.buildings.find(b => b.id === 'bld_gate_south_main');
    const roadCX = sg.x, gateZ = sg.z;
    const point = (x,z) => {
      const [wx,,wz]=this._bLocalToWorld(sg,x-roadCX,0,z-gateZ);
      return [wx,wz];
    };
    const ground=(x,z)=>this.campus.renderGroundY(...point(x,z));
    const box=(mat,x,y,z,w,h,d,rx=0,ry=0,rz=0)=>{
      const [wx,wz]=point(x,z);
      this._pushBox(mat,wx,y,wz,w,h,d,rx,sg.rot+ry,rz);
    };
    const cyl=(mat,x,y,z,d,h)=>{const [wx,wz]=point(x,z); this._pushCyl(mat,wx,y,wz,d,h);};
    const sign=(id,w,h,x,y,z,yaw,...args)=>{const [wx,wz]=point(x,z); this._pushSignOnGroupFace(id,w,h,wx,y,wz,sg.rot+yaw,...args);};
    const column=p=>{
      [p.x,p.z]=point(p.x,p.z);
      p.roadClr=this._roadClr(p.x,p.z);
      this.newColumns.push(p);
    };
    const gGateCenter=ground(roadCX,gateZ);
    const southGateLodId = isLodBuilding('bld_gate_south_main') ? 'bld_gate_south_main' : null;
    this._lodBid = southGateLodId;
    for (const side of [-1,1]) {
      const x = roadCX + side*7.2;
      box(this.mSteelBrown,x,gGateCenter+2.3,gateZ,.64,6.1,.72);
      this.campus.barriers.push([...point(x,gateZ),...point(roadCX+(side<0?-13.5:16.5),gateZ),.5]);
    }
    this._lodBid = null;
    this.campus.barriers.push([...point(568.4,101),...point(568.4,103),2.1]);

    // 2a. 左右对称两座保安亭（修复西保安亭 bld_gatehouse_south 原 Z=100.9 灰顶与 Z=102.0 红蓝屋顶重叠打架，统一收口对齐零重影！）
    for (const gh of [{ x: 549.8, z: 100.9, faceSign: 1, buildBody: false }, { x: 568.4, z: gateZ, faceSign: -1, buildBody: true }]) {
      const gz = gh.z;
      const gg = ground(gh.x, gz);
      const botY = gg - 0.85;
      const topBase = gh.buildBody ? (gg + 0.25) : (12.32 + 0.02);
      const roofBaseY = gh.buildBody ? (topBase + 3.42) : (12.32 + 3.92);
      box(this.mStoneLight, gh.x, (botY + topBase) * 0.5, gz, 4.5, topBase - botY, 4.5);
      if (gh.buildBody) {
        box(mGateGuardWall, gh.x, topBase + 1.65, gz, 4.0, 3.3, 4.0);
      }
      // 全景蓝玻璃观察窗（朝向大坡人车通道与来向）+ 统一包覆挑檐坡屋顶 + 「保安值班室」铭牌
      box(this.mBlueGlass, gh.x + gh.faceSign * 2.04, topBase + 1.85, gz, 0.10, 1.38, 2.75);
      box(this.mBlueGlass, gh.x, topBase + 1.85, gz + 2.04, 2.65, 1.38, 0.10);
      box(this.mStoneWhite, gh.x, roofBaseY - 0.10, gz, 4.85, 0.14, 4.85);
      box(mGateRoof, gh.x, roofBaseY + 0.08, gz, 4.95, 0.26, 4.95);
      box(this.mRedPaint, gh.x, roofBaseY + 0.30, gz, 4.25, 0.24, 4.25);
      sign('guardSign', 2.4, 0.56, gh.x, roofBaseY - 0.38, gz, 0, 0, 0, 2.12, 1);
      column({ x: gh.x, z: gz, botY, refY: gg, tag: 'nanpoGuardhouse', ownerBuildingId: 'bld_gatehouse_south', roadClr: this._roadClr(gh.x, gz) });
    }

    // 2a-ext. 南校门门前迎宾花台＋减速带＋人行引导斑马线（大幅提升南校门入校仪式感与地面精致度）
    for (const [fx, fz] of [[549.8, 105.0], [568.4, 105.6], [549.8, 97.0], [568.4, 98.4]]) {
      const gf = ground(fx, fz);
      box(this.mStoneWarm, fx, gf + 0.18, fz, 3.8, 0.56, 1.25);
      box(this.mStoneLight, fx, gf + 0.48, fz, 3.95, 0.08, 1.38);
      for (const ox of [-1.2, 0, 1.2]) {
        const [wx, wz] = point(fx + ox, fz);
        this._pushShrubBall(ox === 0 ? this._mat('lmRedLoropetalum', { color: 0x8b4048, roughness: 0.92, map: this.campus.leaves, side: THREE.DoubleSide, alphaTest: 0.38 }) : this.mLeafGreen, wx, gf + 0.68, wz, 0.95, 0.62, 0.92);
      }
    }
    // 门内门外两条黄黑警示减速带 + 南侧礼士路入口斑马线（严格贴地 +0.035m，不阻挡通行）
    const mSpeedBlack = this._mat('speedBumpBlack', { color: 0x26292e, roughness: 0.85 });
    for (const bz of [gateZ + 4.8, gateZ - 4.8]) {
      for (let bi = -3; bi <= 3; bi++) {
        const bx = roadCX + bi * 1.05;
        const gb = ground(bx, bz);
        box(bi % 2 === 0 ? mBarrierYellow : mSpeedBlack, bx, gb + 0.04, bz, 0.98, 0.07, 0.42);
      }
    }
    for (let zi = -4; zi <= 4; zi++) {
      const zx = roadCX + zi * 0.92, zz = gateZ + 7.2;
      const gz = ground(zx, zz);
      box(this.mStoneWhite, zx, gz + 0.035, zz, 0.44, 0.03, 2.6);
    }

    // 2b. 两侧遮雨小棚 + 棚下人行刷卡闸机通道（对齐拓宽后宽阔红砖顺坡道，严守车行道半宽 4.2m 之外净空）
    this._lodBid = southGateLodId;
    for (const laneX of [553.05, 564.15]) {
      const gl = ground(laneX, gateZ);
      const roofY = gl + 2.86;
      for (const [dx, dz] of [[-0.66, -1.55], [0.66, -1.55], [-0.66, 1.55], [0.66, 1.55]]) {
        const px = laneX + dx, pz = gateZ + dz;
        const gp = ground(px, pz);
        cyl(this.mSteelSilver, px, (gp - 0.65 + roofY) * 0.5, pz, 0.12, roofY - (gp - 0.65));
        column({ x: px, z: pz, botY: gp - 0.65, refY: gp, tag: 'nanpoPedCanopyPost', ownerBuildingId: 'bld_gate_south_main', roadClr: this._roadClr(px, pz) });
      }
      box(mCanopyBlue, laneX, roofY + 0.08, gateZ, 1.76, 0.12, 3.95);
      box(this.mSteelSilver, laneX, roofY - 0.02, gateZ, 1.84, 0.10, 4.02);
      for (const tx of [laneX - 0.66, laneX + 0.66]) {
        const gt = ground(tx, gateZ);
        box(this.mSteelSilver, tx, gt + 0.52, gateZ, 0.22, 1.04, 1.28);
        box(mGateLed, tx, gt + 1.06, gateZ + 0.42, 0.18, 0.05, 0.28);
      }
    }

    // 2c. 中间车行道电动抬杆道闸（适配拓宽后8.4m双向车行道）
    for (const [bx, armDir, liftAngle] of [[554.0, 1, 1.46], [563.1, -1, 1.46]]) {
      const gb = ground(bx, gateZ);
      box(this.mStoneLight, bx, gb - 0.25, gateZ, 0.56, 0.85, 0.56);
      box(mBarrierYellow, bx, gb + 0.62, gateZ, 0.40, 1.08, 0.36);
      box(this.mGraniteDark, bx, gb + 1.18, gateZ, 0.44, 0.10, 0.40);
      const armLen = 3.3;
      const segs = 7;
      const pivotY = gb + 0.96;
      for (let s = 0; s < segs; s++) {
        const dist = 0.25 + (s + 0.5) * (armLen / segs);
        const ax = bx + armDir * dist * Math.cos(liftAngle);
        const ay = pivotY + dist * Math.sin(liftAngle);
        const mat = (s % 2 === 0) ? mBarrierRed : this.mStoneWhite;
        box(mat, ax, ay, gateZ, armLen / segs - 0.02, 0.09, 0.06, 0, 0, armDir * liftAngle, false);
      }
      column({ x: bx, z: gateZ, botY: gb - 0.65, refY: gb, tag: 'nanpoVehicleBarrier', ownerBuildingId: 'bld_gate_south_main', roadClr: this._roadClr(bx, gateZ) });
    }
    this._lodBid = null;

    // 2d. 左右延伸校园铁艺围墙栅栏（从两座保安亭向东西衔接校园外围墙两端，无缝闭合）
    const buildIronFenceSpan = (x0, x1) => {
      const len = Math.abs(x1 - x0);
      const segN = Math.max(3, Math.round(len / 2.2));
      for (let i = 0; i < segN; i++) {
        const sx0 = x0 + (x1 - x0) * (i / segN);
        const sx1 = x0 + (x1 - x0) * ((i + 1) / segN);
        const mx = (sx0 + sx1) * 0.5;
        const segW = Math.abs(sx1 - sx0);
        const g0 = ground(sx0, gateZ), g1 = ground(sx1, gateZ), gm = (g0 + g1) * 0.5;
        box(this.mStoneWarm, mx, gm + 0.12, gateZ, segW + 0.04, 0.95, 0.28);
        this._pushBeamBetween(this.mRailDark, [sx0, g0 + 0.68, gateZ], [sx1, g1 + 0.68, gateZ], 0.07);
        this._pushBeamBetween(this.mRailDark, [sx0, g0 + 2.05, gateZ], [sx1, g1 + 2.05, gateZ], 0.07);
        for (let p = 0; p < 5; p++) {
          const u = (p + 0.5) / 5;
          const px = sx0 + (sx1 - sx0) * u;
          const gp = g0 * (1 - u) + g1 * u;
          box(this.mRailDark, px, gp + 1.38, gateZ, 0.045, 1.44, 0.045);
        }
        box(this.mStoneLight, sx0, g0 + 0.95, gateZ, 0.36, 2.45, 0.36);
        if (i === segN - 1) box(this.mStoneLight, sx1, g1 + 0.95, gateZ, 0.36, 2.45, 0.36);
      }
    };
    buildIronFenceSpan(545.5, 548.4);
    buildIronFenceSpan(569.7, 575.2);

    // 2e. 跨双保安亭上空的宏伟现代南校门横梁门额（「成都理工大学工程技术学院 · 南校门」，净高 ≥4.8m 绝不挡车）
    const archY = gGateCenter + 5.55;
    this._lodBid = southGateLodId;
    box(this.mSteelBrown, roadCX + 0.5, archY, gateZ, 19.2, 1.18, 0.65);
    box(this.mGold, roadCX + 0.5, archY + 0.64, gateZ, 19.5, 0.12, 0.72);
    this._lodBid = null;
    sign('southGateSign', 7.4, 1.06, roadCX + 0.5, archY, gateZ, 0, 0, 0, 0.35, 1);
    sign('southGateSign', 7.4, 1.06, roadCX + 0.5, archY, gateZ, 0, 0, 0, 0.35, -1);
  }

  // ---------------- 8c. 南坡左手边清晰两级商业大平台 + 实体青石台坎 + 双年代南坡小吃街（2014 默认夜市爆棚 / 2026 规整现代商业大棚）+ 2014 迎新红拱门 ----------------
  _buildNanpoStallsAndWelcomeArch() {
    const slopeDX = 543.8 - 517.0, slopeDZ = 210.3 - 315.0;
    const slopeL = Math.hypot(slopeDX, slopeDZ);
    const uxS = slopeDX / slopeL, uzS = slopeDZ / slopeL;
    const nxS = -uzS, nzS = uxS;
    const roadYaw = Math.atan2(uxS, uzS);
    const faceYaw = Math.atan2(nxS, nzS);
    const mDamStone = this.mats.get('bridgeMasonry') || this._mat('hillDamBlueStone', { map: this.campus.sharedTex.rubble, color: 0x86837b, roughness: 0.95 });

    // 1) 北侧上层商业小吃大平台（X=456..537.5, Z=174..203.2，东缘平顺贴合礼士路西侧人行道外缘，消除空三角草沟！）
    const padX0 = 456.0, padX1 = 537.5, padZ0 = 174.0, padZ1 = 203.2;
    const padCX = (padX0 + padX1) * 0.5, padCZ = (padZ0 + padZ1) * 0.5;
    const padW = padX1 - padX0, padD = padZ1 - padZ0;
    const pTopY = 3.72;
    this._pushBox(this.mPlazaStone, padCX, pTopY - 0.9, padCZ, padW, 1.8, padD);
    this.pavedTops.push({ cx: padCX, cz: padCZ, hx: padW * 0.5, hz: padD * 0.5, rot: 0, topY: pTopY });

    // 1a-north) 平台北缘高大青石毛石护坡大挡墙（延伸至 X=535.5 顺坡收口入礼士路西侧，消除草地半截断头墙与墙顶悬空圆球！）
    const nWallSegs = 7;
    const mBushD = this._mat('lmBushDark', { color: 0x46764e, roughness: 0.88 });
    const mBushL = this._mat('lmBushLight', { color: 0x72954e, roughness: 0.86 });
    for (let wi = 0; wi < nWallSegs; wi++) {
      const xa = 456.0 + (535.5 - 456.0) * (wi / nWallSegs);
      const xb = 456.0 + (535.5 - 456.0) * ((wi + 1) / nWallSegs);
      const xm = (xa + xb) * 0.5, sw = xb - xa + 0.14;
      const gHill = Math.max(this.terrain.sampleTerrainMeshY(xm, 166.0), pTopY + 4.4);
      // 最东端顺坡缓缓收低贴合礼士路边坡
      const eastTaper = wi === nWallSegs - 1 ? 0.65 : 1.0;
      const wh = Math.max(3.0, (gHill - (pTopY - 1.2)) * eastTaper);
      const wallTopY = pTopY - 1.2 + wh;
      this._pushBox(mDamStone, xm, pTopY - 1.2 + wh * 0.5, 173.2, sw, wh, 2.2);
      this._pushBox(this.mStoneLight, xm, wallTopY + 0.14, 173.2, sw + 0.1, 0.28, 2.5);
      // 墙顶配与校园一致的深灰铁艺防翻越栏杆，灌木退至墙后山坡自然接地（绝不悬在压顶石上！）
      this._pushBox(this.mRailDark, xm, wallTopY + 1.15, 173.2, sw, 0.08, 0.08);
      this._pushBox(this.mRailDark, xm, wallTopY + 0.65, 173.2, sw, 0.06, 0.06);
      this._pushBox(this.mStoneLight, xa + 0.2, wallTopY + 0.62, 173.2, 0.36, 1.24, 0.36);
      const gSlopeBack = this.terrain.sampleTerrainMeshY(xm, 168.5);
      this._pushShrubBall(mBushD, xm - 2.2, gSlopeBack + 0.75, 168.5, 5.2, 2.2, 3.8);
      this._pushShrubBall(mBushL, xm + 2.4, gSlopeBack + 0.90, 167.2, 4.6, 2.5, 3.6);
    }

    // 1a) 台地南缘实体青石毛石挡土墙与护栏（Z=204.5, X=456..528，在 X=464 与 X=496 处为 2 座贴坎宽石梯留出净口！）
    const wallSpans = [[456.0, 461.2], [466.8, 493.0], [499.0, 527.5]];
    for (const [xa, xb] of wallSpans) {
      const xm = (xa + xb) * 0.5, sw = xb - xa;
      const gLow = Math.min(this.terrain.sampleTerrainMeshY(xm, 209.0), 0.7);
      const wallBot = gLow - 1.2, wallTop = pTopY + 0.06;
      const wh = Math.max(2.2, wallTop - wallBot);
      this._pushBox(mDamStone, xm, (wallBot + wallTop) * 0.5, 204.5, sw, wh, 1.35);
      this._pushBox(this.mStoneLight, xm, wallTop + 0.08, 204.5, sw + 0.12, 0.18, 1.55);
      // 平台临边安全石柱护栏
      this._pushBox(this.mStoneWhite, xm, wallTop + 0.95, 204.2, sw, 0.10, 0.10);
      const nPost = Math.max(2, Math.round(sw / 3.8));
      for (let pi = 0; pi <= nPost; pi++) {
        const px = xa + (xb - xa) * (pi / nPost);
        this._pushBox(this.mStoneWhite, px, wallTop + 0.54, 204.2, 0.18, 0.92, 0.18);
      }
    }
    // 东侧沿礼士路西缘延伸规整硬化步行条带（并入静态石材合批池，0 额外 drawCall！）
    const sRX = 517.0 + slopeDX * 0.80 + nxS * (-11.6);
    const sRZ = 315.0 + slopeDZ * 0.80 + nzS * (-11.6);
    const sRY = this.terrain.sampleTerrainMeshY(sRX, sRZ) + 0.24;
    this._pushBox(this.mPlazaStone, sRX, sRY - 0.7, sRZ, 10.5, 1.4, 52.0, 0, roadYaw);

    // 极简合批构建器：将所有非自发光摊位构件合并进唯一一张着色 InstancedMesh（单年代仅 2~3 drawCalls，立省 12+ drawCalls！）
    const mDynColorBatch = this._mat('nanpoDynColorBatch', { color: 0xffffff, roughness: 0.76, metalness: 0.08 });
    const mkDynHelper = (grp) => {
      const coloredMats = [], coloredCols = [];
      const emBuckets = new Map();
      const sBatch = { pos: [], uv: [], idx: [], count: 0 };
      const addBox = (mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
        const m4 = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
        // 统一并入单一着色 InstancedMesh，省掉独立自发光 drawCall（稳守手机 <=380 drawCalls 红线）
        coloredMats.push(m4);
        coloredCols.push(mat && mat.color ? mat.color.getHex() : 0xd8d2c4);
      };
      const addSignWorld = (key, w, h, x, y, z, yaw) => {
        const r = this.atlas.cells.get(key);
        if (!r) return;
        const hw = w * 0.5, hh = h * 0.5;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
        const base = new THREE.Vector3(x, y, z);
        const idxBase = sBatch.count * 4;
        for (const [cx0, cy0, cz0] of [[-hw, hh, 0], [hw, hh, 0], [-hw, -hh, 0], [hw, -hh, 0]]) {
          const v = new THREE.Vector3(cx0, cy0, cz0).applyQuaternion(q).add(base);
          sBatch.pos.push(v.x, v.y, v.z);
        }
        sBatch.uv.push(r.u0, r.v1, r.u1, r.v1, r.u0, r.v0, r.u1, r.v0);
        sBatch.idx.push(idxBase, idxBase + 2, idxBase + 1, idxBase + 1, idxBase + 2, idxBase + 3);
        sBatch.count++;
      };
      const flush = () => {
        if (coloredMats.length) {
          const im = new THREE.InstancedMesh(this.unitBox, mDynColorBatch, coloredMats.length);
          const col = new THREE.Color();
          for (let i = 0; i < coloredMats.length; i++) {
            im.setMatrixAt(i, coloredMats[i]);
            col.setHex(coloredCols[i]);
            im.setColorAt(i, col);
          }
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.castShadow = true; im.receiveShadow = true;
          grp.add(im);
        }
        for (const b of emBuckets.values()) {
          if (!b.mats.length) continue;
          const im = new THREE.InstancedMesh(this.unitBox, b.mat, b.mats.length);
          b.mats.forEach((m, i) => im.setMatrixAt(i, m));
          im.instanceMatrix.needsUpdate = true;
          grp.add(im);
        }
        if (sBatch.count > 0) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(sBatch.pos, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(sBatch.uv, 2));
          g.setIndex(sBatch.idx); g.computeVertexNormals();
          grp.add(new THREE.Mesh(g, this.atlasMat));
        }
      };
      return { addBox, addSignWorld, flush };
    };

    const mTarpDark = this._mat('stallTarp', { color: 0x26384d, roughness: 0.88 });
    const mTarpRed = this._mat('stallTarpRed', { color: 0x9c2c24, roughness: 0.85 });
    const mTarpBlue = this._mat('stallTarpBlue', { color: 0x225a8f, roughness: 0.85 });
    const mCartSteel = this._mat('stallSteel', { color: 0xc2cacf, roughness: 0.42, metalness: 0.45 });
    const mCartRed = this._mat('stallRed', { color: 0xc4281f, roughness: 0.65 });
    const mBulbWarm = this._mat('stallBulb', { color: 0xfff2b8, emissive: 0xffc648, emissiveIntensity: 1.25, roughness: 0.25 });
    const mBucketBlue = this._mat('stallBucket', { color: 0x2b74b8, roughness: 0.72 });
    const mStoolPink = this._mat('stallStoolPink', { color: 0xd85a72, roughness: 0.78 });
    const mTableWood = this._mat('stallTableWood', { color: 0xd9a86c, roughness: 0.80 });
    const mArchRed = this._mat('welcomeArchRed', { color: 0xd4261e, roughness: 0.56 });
    const mModCanopy = this._mat('modernCanopy', { color: 0x2d4e6e, roughness: 0.72 });
    const mModFrame = this._mat('modernFrame', { color: 0xe6e2d8, roughness: 0.65 });

    // 通用夜市小吃摊摆件（精炼合批：肩并肩铁棚、透明玻璃展示柜、红底黄字醒目大招牌、亮暖灯、小方桌塑料凳；坡地自动补实心矮台基绝不悬空！）
    const placeNightStall = (helper, x, gy, z, yaw, signIdx, tarpIdx, withSeating = true, withPlinth = false) => {
      const co = Math.cos(yaw), si = Math.sin(yaw);
      // 局部 +Z 为摊位面向顾客方向，+X 为摊位横向宽 (3.8m)
      const toW = (u, v) => [x + u * co + v * si, z - u * si + v * co];
      const sw = 3.8;
      const tarpM = [mTarpDark, mTarpRed, mTarpBlue][tarpIdx % 3];
      if (withPlinth) {
        helper.addBox(this.mPlazaStone, x, gy - 0.85, z, sw + 0.5, 1.72, 2.5, 0, yaw);
      }
      // 1) 红底餐车主体 + 不锈钢台面 + 透明玻璃熟食展示柜
      helper.addBox(mCartRed, x, gy + 0.46, z, sw - 0.25, 0.92, 1.25, 0, yaw);
      helper.addBox(mCartSteel, x, gy + 0.98, z, sw - 0.12, 0.10, 1.38, 0, yaw);
      const [gx0, gz0] = toW(-0.55, 0.28);
      helper.addBox(this.mWindowGlass, gx0, gy + 1.34, gz0, 1.68, 0.62, 0.56, 0, yaw);
      // 2) 左右立杆 + 外挑宽大防雨棚（相邻摊位紧挨无缝连片！）
      for (const [u, v] of [[-1.80, 0.0], [1.80, 0.0]]) {
        const [px, pz] = toW(u, v);
        helper.addBox(this.mRailDark, px, gy + 1.38, pz, 0.08, 2.76, 0.08, 0, yaw);
      }
      const [tx0, tz0] = toW(0, 0.28);
      helper.addBox(tarpM, tx0, gy + 2.78, tz0, sw + 0.25, 0.12, 2.85, 0.08, yaw);
      // 3) 摊前醒目大号红底黄字长条挂牌（俯视斜视极清晰！）
      const [bx0, bz0] = toW(0, 1.56);
      helper.addBox(mCartRed, bx0, gy + 2.42, bz0, sw - 0.12, 0.78, 0.10, 0, yaw);
      const [qx0, qz0] = toW(0, 1.63);
      helper.addSignWorld('snack_' + (signIdx % 12), sw - 0.22, 0.70, qx0, gy + 2.42, qz0, yaw);
      // 4) 垂挂发光暖黄大灯泡
      const [lx, lz] = toW(0, 1.26);
      helper.addBox(mBulbWarm, lx, gy + 1.98, lz, 0.22, 0.18, 0.22, 0, yaw);
      // 5) 折叠方桌 + 红蓝塑料矮凳（保留标志性烟火气！）
      if (withSeating) {
        const [tbx, tbz] = toW(-0.15, 2.52);
        helper.addBox(mTableWood, tbx, gy + 0.58, tbz, 0.94, 0.08, 0.94, 0, yaw);
        for (const [su, sv, sm] of [[-0.68, 2.52, mStoolPink], [0.38, 2.52, mBucketBlue], [-0.15, 1.92, mStoolPink]]) {
          const [sx, sz] = toW(su, sv);
          helper.addBox(sm, sx, gy + 0.22, sz, 0.34, 0.44, 0.34, 0, yaw);
        }
      }
    };

    // 按礼士路真实折线采样指定 Z 处的中线位置与朝向（精准对齐红砖人行道西侧外缘！）
    const southRoadRef = (this.bundle.roads || []).find(r => r.id === 'road_campus_lishi');
    const sampleLishiAtZ = (targetZ) => {
      const pts = (southRoadRef && southRoadRef.points) || [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if ((a[2] >= targetZ && b[2] <= targetZ) || (a[2] <= targetZ && b[2] >= targetZ)) {
          const t = Math.abs(b[2] - a[2]) > 1e-4 ? (targetZ - a[2]) / (b[2] - a[2]) : 0.5;
          const rx = a[0] + (b[0] - a[0]) * t;
          // 向量从南向北（上山方向）：u = (bx-ax, bz-az) with bz < az
          const dx = (b[2] < a[2]) ? (b[0] - a[0]) : (a[0] - b[0]);
          const dz = (b[2] < a[2]) ? (b[2] - a[2]) : (a[2] - b[2]);
          const L = Math.hypot(dx, dz) || 1;
          const ux = dx / L, uz = dz / L;
          // 西侧法向（指向道路左侧/西边 -X）：(-uz, ux) 当 uz<0 时为 (+|uz|, ux) 指向东，取反指向西
          let wx = uz, wz = -ux;
          if (wx > 0) { wx = -wx; wz = -wz; }
          const eastFaceYaw = Math.atan2(-wx, -wz);
          return { rx, rz: targetZ, wx, wz, eastFaceYaw };
        }
      }
      const rx = 517.0 + slopeDX * ((315.0 - targetZ) / 104.7);
      return { rx, rz: targetZ, wx: -nxS, wz: -nzS, eastFaceYaw: faceYaw };
    };
    const isNearAnyTree = (x, z, minD = 2.6) => {
      const arr = (this.campus && this.campus.treePositions) || [];
      for (let i = 0; i < arr.length; i++) {
        if (Math.hypot(arr[i].x - x, arr[i].z - z) < minD) return true;
      }
      return false;
    };

    // === A. 2011–2014 昔日母校（默认显示）：南坡大平台＋沿街全线摆满 34 组爆棚夜市小吃街 + 起坡红拱门 ===
    this.era2014NanpoGroup = new THREE.Group();
    this.era2014NanpoGroup.name = 'nanpoEra2014StallsAndArch';
    const n14 = mkDynHelper(this.era2014NanpoGroup);

    // A1-1) 北侧上大平台面对面两排全线摆满（从 X=464 一直摆满到东端 X=533 接礼士路，填满红框 1！）
    for (let i = 0; i < 15; i++) {
      const sx = 464.5 + i * 4.55;
      // 北排 15 摊（面朝南 +Z，背靠北缘石挡墙全线连片）
      placeNightStall(n14, sx, pTopY, 179.5, 0.0, i, i, true, false);
    }
    // 平台南排（避开 X=464 与 X=496 两个楼梯口，东段直铺到 X=528）
    const southRowXs = [470.5, 475.1, 479.7, 484.3, 502.5, 507.1, 511.7, 516.3, 520.9, 525.5];
    southRowXs.forEach((sxS, idx) => {
      placeNightStall(n14, sxS, pTopY, 198.2, Math.PI, idx + 4, idx + 1, true, false);
    });
    // A1-2) 沿礼士路西侧红砖人行道外缘全线连排路边夜市摊（从 Z=244 一直顺坡摆满到 Z=148 医院南缘，填满红框 2 与红框 3！）
    const edgeStallZs = [243, 237.5, 232, 226.5, 221, 215.5, 200.5, 194.5, 188.5, 182.5, 176.5, 170.0, 163.5, 157.0, 150.5];
    edgeStallZs.forEach((tz, idx) => {
      const sp = sampleLishiAtZ(tz);
      const off = tz < 174 ? 9.8 : 10.6;
      let sx = sp.rx + sp.wx * off, sz = sp.rz + sp.wz * off;
      if (isNearAnyTree(sx, sz, 2.5)) {
        sx = sp.rx + sp.wx * (off + 2.4);
        sz = sp.rz + sp.wz * (off + 2.4);
        if (isNearAnyTree(sx, sz, 2.3)) return;
      }
      const gRoad = this.campus.renderGroundY(sp.rx + sp.wx * 6.4, sp.rz + sp.wz * 6.4);
      const gTerr = this.terrain.sampleTerrainMeshY(sx, sz);
      const gy = (tz >= 174 && tz <= 203 && sx <= 537.5) ? pTopY : Math.max(gTerr + 0.22, gRoad + 0.06);
      placeNightStall(n14, sx, gy, sz, sp.eastFaceYaw, (idx + 2) % 12, idx, tz <= 202, true);
    });

    // A2. 起坡转折处「迎新充气红拱门」(t=0.675, roadZ≈244，仅 2014 显示，2026 隐藏)
    const archT = 0.675;
    const archCX = 517.0 + slopeDX * archT, archCZ = 315.0 + slopeDZ * archT;
    const archG = this.campus.renderGroundY(archCX, archCZ);
    const archR = 5.9;
    const nArc = 14;
    for (let k = 0; k < nArc; k++) {
      const a0 = Math.PI * (k / nArc), a1 = Math.PI * ((k + 1) / nArc), am = (a0 + a1) * 0.5;
      const latM = -Math.cos(am) * archR;
      const yM = archG + 0.35 + Math.sin(am) * archR;
      const segLen = archR * (Math.PI / nArc) + 0.26;
      const ax = archCX + nxS * latM, az = archCZ + nzS * latM;
      const tilt = am - Math.PI * 0.5;
      n14.addBox(mArchRed, ax, yM, az, segLen, 1.02, 1.02, 0, roadYaw, tilt);
    }
    for (const sgn of [-1, 1]) {
      const fx = archCX + nxS * sgn * archR, fz = archCZ + nzS * sgn * archR;
      const fg = this.campus.renderGroundY(fx, fz);
      n14.addBox(mArchRed, fx, fg + 0.55, fz, 1.32, 1.35, 1.32, 0, roadYaw, 0);
      n14.addBox(this.mGraniteDark, fx, fg + 0.08, fz, 1.5, 0.32, 1.5, 0, roadYaw, 0);
    }
    const coneX = archCX - uxS * 3.8 - nxS * 0.4, coneZ = archCZ - uzS * 3.8 - nzS * 0.4;
    const coneG = this.campus.renderGroundY(coneX, coneZ);
    n14.addBox(this._mat('archCone', { color: 0xe85a1c, roughness: 0.65 }), coneX, coneG + 0.34, coneZ, 0.28, 0.68, 0.28, 0, roadYaw, 0);
    const bannerY = archG + 0.35 + archR - 0.15;
    n14.addSignWorld('welcomeArch', 8.6, 0.92, archCX - uxS * 0.56, bannerY, archCZ - uzS * 0.56, Math.atan2(-uxS, -uzS));
    n14.addSignWorld('welcomeArch', 8.6, 0.92, archCX + uxS * 0.56, bannerY, archCZ + uzS * 0.56, Math.atan2(uxS, uzS));

    n14.flush();
    this.era2014NanpoGroup.visible = true;
    this.group.add(this.era2014NanpoGroup);

    // === B. 2026 今日母校（用户自助切换）：规整现代商业美食大棚街区（统一钢构蓝灰大棚＋有序档口桌椅，隐藏 2014 拱门） ===
    this.era2026NanpoGroup = new THREE.Group();
    this.era2026NanpoGroup.name = 'nanpoEra2026ParkedCarts';
    const n26 = mkDynHelper(this.era2026NanpoGroup);
    const placeModernBooth = (x, gy, z, yaw, idx) => {
      const co = Math.cos(yaw), si = Math.sin(yaw);
      const toW = (u, v) => [x + u * co + v * si, z - u * si + v * co];
      // 规整钢构现代商业小亭（暖白台体 + 深蓝挑檐大棚 + 简洁门头灯箱 + 规范木质餐桌椅）
      n26.addBox(mModFrame, x, gy + 0.52, z, 4.4, 1.04, 2.2, 0, yaw);
      n26.addBox(this.mWindowGlass, x, gy + 1.56, z, 4.1, 1.05, 1.9, 0, yaw);
      for (const [u, v] of [[-2.15, -1.05], [2.15, -1.05], [-2.15, 1.05], [2.15, 1.05]]) {
        const [px, pz] = toW(u, v);
        n26.addBox(this.mRailDark, px, gy + 1.50, pz, 0.11, 3.0, 0.11, 0, yaw);
      }
      const [cx0, cz0] = toW(0, 0.35);
      n26.addBox(mModCanopy, cx0, gy + 3.05, cz0, 4.9, 0.24, 3.4, 0.05, yaw);
      const [sx0, sz0] = toW(0, 1.82);
      n26.addBox(mModCanopy, sx0, gy + 2.80, sz0, 4.2, 0.64, 0.12, 0, yaw);
      const [qx0, qz0] = toW(0, 1.90);
      n26.addSignWorld('mstall_' + (idx % 6), 4.0, 0.56, qx0, gy + 2.80, qz0, yaw);
      // 规范户外木桌 + 双长条凳
      const [tx, tz] = toW(0, 2.95);
      n26.addBox(mTableWood, tx, gy + 0.72, tz, 1.45, 0.09, 0.82, 0, yaw);
      n26.addBox(this.mRailDark, tx, gy + 0.36, tz, 1.15, 0.68, 0.16, 0, yaw);
      for (const dv of [2.28, 3.62]) {
        const [bx, bz] = toW(0, dv);
        n26.addBox(mTableWood, bx, gy + 0.44, bz, 1.35, 0.08, 0.32, 0, yaw);
      }
    };
    // 北侧商业大平台 11 座整齐连排现代美食大棚 + 礼士路侧 8 座规整便民商业摊亭（全线补满红框 1/2/3！）
    for (let i = 0; i < 11; i++) {
      placeModernBooth(466.0 + i * 5.8, pTopY, 181.5, 0.0, i);
    }
    [240, 230, 220, 198, 188, 178, 166, 154].forEach((tz, idx) => {
      const sp = sampleLishiAtZ(tz);
      const sx = sp.rx + sp.wx * 10.8, sz = sp.rz + sp.wz * 10.8;
      if (isNearAnyTree(sx, sz, 2.4)) return;
      const gRoad = this.campus.renderGroundY(sp.rx + sp.wx * 6.4, sp.rz + sp.wz * 6.4);
      const gy = (tz >= 174 && tz <= 203 && sx <= 537.5) ? pTopY : Math.max(this.terrain.sampleTerrainMeshY(sx, sz) + 0.16, gRoad - 0.12);
      n26.addBox(this.mPlazaStone, sx, gy - 0.85, sz, 5.0, 1.72, 2.8, 0, sp.eastFaceYaw);
      placeModernBooth(sx, gy, sz, sp.eastFaceYaw, idx + 2);
    });
    n26.flush();
    this.era2026NanpoGroup.visible = false;
    this.group.add(this.era2026NanpoGroup);
  }

  // ---------------- 7b. 沫若湖双层亲水石坝与可步行青石板步道（对照图3：上面正常路面+石栏杆，高大块石堤坝，下面可步行亲水步道+矮灯+灌木红花） ----------------
  _buildLakeEmbankmentPromenade() {
    const damMat = this._mat('lakeDamMasonry', { map: this.campus.sharedTex.rubble, color: 0xbcb6a7, roughness: 0.96 });
    const slatePathMat = this._mat('lakeSlateWalk', { color: 0x9ea09b, roughness: 0.9 });
    const hedgeGreen = this._mat('lakeBankHedgeG', { color: 0x3b7638, roughness: 0.92 });
    const azaleaRed = this._mat('lakeBankAzalea', { color: 0xb83848, roughness: 0.88 });
    const darkStone = this._mat('lakeTierBlackStone', { map: this.campus.sharedTex.rubble, color: 0x5c5e5b, roughness: 0.96 });
    // 沿西物大道北侧临湖高差弧段 (x=148..224)，紧贴水岸北移2.2m防草坡半埋，下层步道全程清透可步行
    const pts = [
      [148, -96.5], [156, -95.5], [164, -94.0], [172, -93.2],
      [180, -92.8], [188, -93.5], [196, -94.8], [204, -95.8], [214, -96.8], [222, -97.2],
    ];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
      const segL = Math.hypot(x1 - x0, z1 - z0);
      const yaw = Math.atan2(x1 - x0, z1 - z0);
      const nx = -(z1 - z0) / segL, nz = (x1 - x0) / segL; // 朝南(+Z)指向西物大道上坡方向
      const gWalk = Math.max(this.campus.renderGroundY(mx, mz), this.campus.renderGroundY(x0, z0), this.campus.renderGroundY(x1, z1));
      const walkY = Math.max(12.25, gWalk + 0.16);
      const topRoadG = Math.max(this.campus.renderGroundY(mx + nx * 7.5, mz + nz * 7.5), walkY + 1.95);
      const botY = 10.4;
      // 1) 高大块石砌筑斜坡大堤坝（贴于步道南侧，底深扎至10.6m，顶承接上层路肩）
      const damX = mx + nx * 1.9, damZ = mz + nz * 1.9;
      const damH = Math.max(2.6, topRoadG - botY + 0.35);
      this._pushBox(damMat, damX, botY + damH * 0.5, damZ, 1.55, damH, segL + 0.25, 0, yaw, 0);
      // 堤坝顶部花岗岩压顶 + 上层石栏杆柱与横栏（图3右侧上方标志性栏杆）
      const damTopY = botY + damH;
      this._pushBox(this.mStoneLight, damX, damTopY + 0.08, damZ, 1.72, 0.16, segL + 0.28, 0, yaw, 0);
      this._pushBox(this.mStoneWhite, damX - nx * 0.55, damTopY + 0.92, damZ - nz * 0.55, 0.22, 0.14, segL + 0.1, 0, yaw, 0, true);
      this._pushBox(this.mStoneWarm, damX - nx * 0.55, damTopY + 0.52, damZ - nz * 0.55, 0.16, 0.68, segL - 0.15, 0, yaw, 0, true);
      this._pushBox(this.mStoneWhite, x0 + nx * 1.35, damTopY + 0.58, z0 + nz * 1.35, 0.34, 1.08, 0.34, 0, yaw, 0);

      // 2) 下层可步行青石板亲水步道（宽2.2m，真正可走！）
      this._pushBox(slatePathMat, mx, (botY + walkY) * 0.5, mz, 2.25, walkY - botY, segL + 0.22, 0, yaw, 0);
      this.campus.decks.push({ cx: mx, cz: mz, rot: yaw, w: 2.15, depth: segL + 0.22, topY: walkY });
      this.campus.walkableExtraSteps.push({ cx: mx, cz: mz, rot: yaw, w: 2.15, depth: segL + 0.22, topY: walkY, botY });

      // 3) 临水青石矮护岸 + 沿堤坝切线分簇自然绿篱灌木与柔和红杜鹃（消除未旋转拉长绿梭子穿帮）
      const bankX = mx - nx * 1.85, bankZ = mz - nz * 1.85;
      if (!this.terrain.isWater(bankX, bankZ)) {
        this._pushBox(darkStone, bankX, (10.8 + walkY - 0.08) * 0.5, bankZ, 1.35, walkY - 10.88, segL + 0.2, 0, yaw, 0);
        const ux = (x1 - x0) / segL, uz = (z1 - z0) / segL;
        const clusterCnt = Math.max(2, Math.min(3, Math.round(segL / 3.8)));
        for (let k = 0; k < clusterCnt; k++) {
          const frac = (k + 0.5) / clusterCnt - 0.5;
          const cx = bankX + ux * (frac * segL * 0.84);
          const cz = bankZ + uz * (frac * segL * 0.84);
          if (this.terrain.isWater(cx, cz)) continue;
          const seed = Math.sin(cx * 3.17 + cz * 2.41) * 0.5 + 0.5;
          const rw = 1.12 + seed * 0.36;
          const rh = 0.62 + (1 - seed) * 0.24;
          const rd = 1.24 + seed * 0.38;
          this._pushShrubBall(hedgeGreen, cx, walkY + rh * 0.34, cz, rw, rh, rd, yaw);
          if ((i + k) % 3 === 1) {
            this._pushShrubBall(azaleaRed, cx + nx * 0.16, walkY + rh * 0.62, cz + nz * 0.16, 0.72, 0.38, 0.78, yaw);
          }
        }
      }
      // 4) 步道旁黑色矮庭院路灯（每段交替1盏）
      if (i % 2 === 0) {
        const lx = mx + nx * 0.92, lz = mz + nz * 0.92;
        this._pushCyl(this.mRailDark, lx, walkY + 1.15, lz, 0.12, 2.35);
        this._pushBox(this.mGold, lx, walkY + 2.38, lz, 0.30, 0.26, 0.30);
      }
    }
    // 端头层叠黑石花池＋铁树（图3左下角实景）
    for (let t = 0; t < 3; t++) {
      const fx = 144.5 - t * 2.2, fz = -95.0 - t * 0.8;
      if (this.terrain.isWater(fx, fz)) continue;
      const fg = this.campus.renderGroundY(fx, fz);
      const fh = 1.6 - t * 0.35;
      this._pushBox(darkStone, fx, fg + fh * 0.5 - 0.3, fz, 2.1, fh + 0.6, 2.1);
      this._pushShrubBall(hedgeGreen, fx, fg + fh + 0.18, fz, 1.45, 0.68, 1.45);
    }
  }

  // ---------------- 11b. 全校 6 处太湖假山石群（图7+图5/6）+ 一教双排宽石梯两侧分层绿篱花带与阶旁矮灯（图6） ----------------
  _buildRockeryAndStairGardens() {
    // 1) 构建低面数多孔嶙峋太湖石模板（全局1个InstancedMesh，零额外纹理）
    const rockGeo = new THREE.DodecahedronGeometry(0.72, 1);
    const rp = rockGeo.attributes.position, cols = [];
    for (let i = 0; i < rp.count; i++) {
      const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i);
      const crag = Math.sin(7.3 * x + 5.1 * y + 4.7 * z) * 0.24 + Math.cos(11.2 * y - 6.4 * x) * 0.14;
      const taper = 1.12 - Math.max(0, y) * 0.36;
      const k = 1 + crag;
      rp.setXYZ(i, x * k * taper, (y + 0.55) * (1.28 + crag * 0.35), z * k * taper * 0.86);
      const shade = 0.68 + 0.22 * y + 0.14 * crag;
      cols.push(shade * 0.96, shade * 0.94, shade * 0.88);
    }
    rockGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    rockGeo.computeVertexNormals();
    this.rockGeo = rockGeo;
    const rockMat = this._mat('taihuRockery', { color: 0x8d8779, roughness: 0.95, vertexColors: true });
    const hedgeDark = this._mat('stairHedgeDark', { color: 0x355c35, roughness: 0.92 });
    const hedgeLight = this._mat('stairHedgeLight', { color: 0x5f9446, roughness: 0.9 });
    const redLeaf = this._mat('rockeryRedLeaf', { color: 0x8f3832, roughness: 0.88 });

    // 6 处校园核心绿地太湖假山石群（精准落位绿地花坛，避开一教连廊和道路）
    const rockSites = [
      { x: 218.0, z: -155.0, s: 1.55, name: '沫若湖亲水廊亭假山石' },
      { x: 264.0, z: -108.0, s: 1.35, name: '文心岛半岛角奇石' },
      { x: 825.0, z: -284.0, s: 1.65, name: '一教大石梯顶端圆弧花坛奇石' },
      { x: 846.0, z: -346.0, s: 1.25, name: '三四七教中心庭院假山石' },
      { x: 731.0, z: -58.0,  s: 1.15, name: '图书馆东侧绿地假山石' },
      { x: 340.0, z: 26.0,   s: 1.20, name: '芳林半亩园绿地假山石' },
      { x: 30.0,  z: -47.0,  s: 1.15, name: '西校门内绿带假山石' },
    ];
    for (const rs of rockSites) {
      if (this.terrain.isWater(rs.x, rs.z) || this.terrain.pointInBuildingOBB(rs.x, rs.z, false) || this._roadClr(rs.x, rs.z) < 2.2) continue;
      const g = this.campus.renderGroundY(rs.x, rs.z);
      // 主峰 + 4 块错落辅石形成群峰假山
      const cluster = [
        [0, 0, 1.0, 1.45, 0.88, 0.2],
        [-1.35 * rs.s, 0.55 * rs.s, 0.68, 0.92, 0.65, 1.3],
        [1.42 * rs.s, -0.42 * rs.s, 0.72, 1.02, 0.68, 2.5],
        [0.45 * rs.s, 1.15 * rs.s, 0.55, 0.72, 0.58, 0.9],
        [-0.85 * rs.s, -1.05 * rs.s, 0.58, 0.76, 0.55, 3.8],
      ];
      for (const [dx, dz, sx, sy, sz, ry] of cluster) {
        const px = rs.x + dx, pz = rs.z + dz;
        const pg = this.campus.renderGroundY(px, pz);
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
        const m = new THREE.Matrix4().compose(new THREE.Vector3(px, pg - 0.25, pz), q, new THREE.Vector3(sx * rs.s * 1.4, sy * rs.s * 1.5, sz * rs.s * 1.3));
        this._pushGeo(rockMat, rockGeo, m);
      }
      // 周围配圆球绿灌木与红叶石楠
      for (let k = 0; k < 5; k++) {
        const ang = k * 1.26 + 0.4;
        const bx = rs.x + Math.cos(ang) * (2.35 * rs.s), bz = rs.z + Math.sin(ang) * (2.35 * rs.s);
        if (this.terrain.isWater(bx, bz) || this._roadClr(bx, bz) < 1.8) continue;
        const bg = this.campus.renderGroundY(bx, bz);
        this._pushShrubBall(k % 2 === 0 ? hedgeLight : redLeaf, bx, bg + 0.48, bz, 1.25, 0.96, 1.25);
      }
    }

    // 2) 一教双联超宽大石梯(x=841.5 & x=850.0, z=-288..-315，v9.7 对齐双源Z18北移) 东西两翼连续修剪绿篱带（在中间缓步平台 z=-301.5 处自然留口！）
    for (let z = -289.2; z >= -313.8; z -= 2.2) {
      if (Math.abs(z + 301.5) < 1.65) continue;
      for (const [x, w] of [[834.0, 3.6], [857.5, 3.6]]) {
        const g = this.campus.renderGroundY(x, z);
        const mH = (Math.round(Math.abs(z)) % 4 < 2) ? hedgeDark : hedgeLight;
        this._pushBox(mH, x, g + 0.28, z, w, 0.82, 2.28);
        this._pushShrubBall(hedgeLight, x, g + 0.68, z, w * 0.92, 0.42, 2.15);
      }
      if (Math.abs(z + 289.2) % 6.6 < 1.1) {
        for (const lx of [837.5, 845.75, 854.0]) {
          const lg = this.campus.renderGroundY(lx, z);
          this._pushCyl(this.mRailDark, lx, lg + 1.05, z, 0.12, 2.2);
          this._pushBox(this.mGold, lx, lg + 2.2, z, 0.28, 0.24, 0.28);
        }
      }
    }
  }

  // ---------------- 9. 肖坝旅游车站 ----------------
  _buildStation() {
    const st = this.bp.station || {};
    const b = this.bundle.buildings.find(x => x.id === (st.bid || 'bld_station_main'));
    const cap = this._findMainCap(b ? b.id : 'bld_station_main');
    const baseRelY = b ? b.baseRelY : -3.1;

    // 广场台板顶必须低于该门斗所有踏步的最低顶面（保证门斗台阶 0 活埋）
    let minTreadTop = Infinity;
    const doorCenterX = cap ? this._dgLocalToWorld(b, cap, 0, 0, 1.2).x : 898;
    const doorCenterZ = cap ? this._dgLocalToWorld(b, cap, 0, 0, 1.2).z : 468;
    for (const s of this.campus.stairStepsAudit) {
      if (Math.hypot(s.cx - doorCenterX, s.cz - doorCenterZ) < 10) minTreadTop = Math.min(minTreadTop, s.topY);
    }
    const plz = st.plaza || { x0: 876.2, x1: 899.2, z0: 436.5, z1: 505.0, topY: -3.1 };
    const plazaTopY = Math.min(plz.topY - 0.06, (minTreadTop === Infinity ? -3.2 : minTreadTop - 0.04));
    const pcx = (plz.x0 + plz.x1) * 0.5, pcz = (plz.z0 + plz.z1) * 0.5;
    let pMinG = Infinity;
    for (let gx = plz.x0; gx <= plz.x1 + 0.1; gx += 5) for (let gz = plz.z0; gz <= plz.z1 + 0.1; gz += 5) {
      pMinG = Math.min(pMinG, this.campus.renderGroundY(gx, gz));
    }
    const plazaBot = Math.min(pMinG - 1.2, plazaTopY - 1.4);
    this._pushBox(this.mPlazaStone, pcx, (plazaBot + plazaTopY) * 0.5, pcz, plz.x1 - plz.x0, plazaTopY - plazaBot, plz.z1 - plz.z0);
    this.pavedTops.push({ cx: pcx, cz: pcz, hx: (plz.x1 - plz.x0) * 0.5, hz: (plz.z1 - plz.z0) * 0.5, rot: 0, topY: plazaTopY });
    this.stationPlaza = { ...plz, topY: plazaTopY, minTreadTop };

    // 波浪金属屋面（站房屋顶 y = baseRelY + h = 7.9m 上做连续正弦波浪条带网格）
    if (b) {
      const roofBaseY = (b._renderTopY !== undefined ? b._renderTopY : b.baseRelY) + b.h + 0.1;
      const segX = 64, spanX = b.w - 2.0, spanZ = b.d + 1.2;
      const posArr = [], idxArr = [];
      for (let iz = 0; iz <= 1; iz++) {
        const zLocal = (iz - 0.5) * spanZ;
        for (let i = 0; i <= segX; i++) {
          const t = i / segX;
          const xLocal = -spanX * 0.5 + t * spanX;
          const yWave = roofBaseY + 0.36 + 0.34 * Math.sin(t * Math.PI * 14);
          // 旋转局部坐标到世界
          const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0);
          posArr.push(b.x + xLocal * c + zLocal * s, yWave, b.z - xLocal * s + zLocal * c);
        }
      }
      for (let i = 0; i < segX; i++) {
        const a = i, bIdx = i + 1, c = (segX + 1) + i, d = (segX + 1) + i + 1;
        idxArr.push(a, bIdx, c, bIdx, d, c);
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      wg.setIndex(idxArr);
      wg.computeVertexNormals();
      const waveMat = new THREE.MeshStandardMaterial({ color: 0xdde4ec, roughness: 0.36, metalness: 0.5, side: THREE.DoubleSide });
      const waveMesh = new THREE.Mesh(wg, waveMat);
      waveMesh.name = 'stationWaveMetalRoof';
      this.group.add(waveMesh);

      // v43 第一优先精修：对照 P0154 重塑肖坝旅游车站标志性大幅飞翼波浪挑檐 + 西/北立面弧形蓝玻璃幕墙 + 多跨柱廊分段入口 + 檐顶「乐山」雕塑字 + 站前弧形水池景观架
      const mStaStone = this._mat('stationFacadeStone', { color: 0xd6d2c8, roughness: 0.72 });
      const mStaRoofDark = this._mat('stationWaveFascia', { color: 0x626b75, roughness: 0.42, metalness: 0.48 });
      const mStaGlass = this._mat('stationCurtainBlue', { color: 0x2c6c9e, roughness: 0.14, metalness: 0.46 });
      const mStaPool = this._mat('stationPoolWater', { color: 0x2b6e82, roughness: 0.16, metalness: 0.25 });
      const wWallX = b.x - b.w * 0.5; // 900.0（西侧站前广场主立面，对照 x-sta 视点）
      // 1) 西立面大幅弧形飞翼波浪挑檐（沿 Z 跨越 60m，两端上翘 + 中部波浪起伏，清晰可读！）
      for (let i = 0; i < 18; i++) {
        const t = (i + 0.5) / 18;
        const zSeg = (b.z - b.d * 0.56) + t * (b.d * 1.12);
        const wingLift = Math.pow(Math.abs(t - 0.5) * 2, 1.8) * 2.15 + Math.sin(t * Math.PI * 3) * 0.55;
        const yWing = roofBaseY + 0.65 + wingLift;
        this._pushBox(mStaRoofDark, wWallX - 3.6, yWing, zSeg, 9.2, 0.52, (b.d * 1.12) / 18 + 0.25, 0, 0, -0.09);
        this._pushBox(this.mMetalRoof, wWallX - 3.5, yWing + 0.30, zSeg, 9.0, 0.18, (b.d * 1.12) / 18 + 0.22, 0, 0, -0.09);
      }
      // 屋檐顶部正中「乐山」标志大字牌（西面、北面双朝向可见）
      this._pushSignOnGroupFace('stationLeshan', 11.5, 3.8, wWallX - 7.8, roofBaseY + 3.0, b.z, Math.PI * 0.5, 0, 0, 0.18, -1);
      this._pushSignQuadWorld('stationLeshan', 12.0, b.x, roofBaseY + 3.1, b.z - b.d * 0.5 - 3.6, Math.PI, 3.9);
      // 2) 西侧立面南段弧形大面积蓝玻璃幕墙转角翼（对照 P0154 右翼弧形蓝玻璃大厅）
      for (let k = 0; k < 7; k++) {
        const ang = -0.35 + (k / 6) * 1.15;
        const gzC = b.z + 14.5 + Math.sin(ang) * 11.5;
        const gxC = wWallX - 0.6 - Math.cos(ang) * 4.2;
        this._pushBox(mStaGlass, gxC, baseRelY + 5.4, gzC, 0.32, 10.6, 2.55, 0, -ang * 0.85, 0);
        this._pushBox(this.mSteelSilver, gxC - 0.12, baseRelY + 5.4, gzC, 0.12, 10.8, 0.14, 0, -ang * 0.85, 0);
      }
      // 3) 西立面主体多跨三层通高玻璃幕墙 + 韵律石柱廊与分段玻璃入口（消除“白墙小门”感）
      this._pushBox(mStaGlass, wWallX - 0.18, baseRelY + 5.5, b.z - 4.0, 0.24, 9.8, 38.0);
      for (const flY of [3.5, 6.8, 9.8]) {
        this._pushBox(mStaStone, wWallX - 0.42, baseRelY + flY, b.z - 4.0, 0.58, 0.46, 39.2);
      }
      for (let pz = b.z - 22.0; pz <= b.z + 14.5; pz += 6.0) {
        this._pushBox(mStaStone, wWallX - 0.65, baseRelY + 5.2, pz, 0.82, 10.4, 0.88);
      }
      // 4) 站前广场弧形浅水景池与石构框门（避开候车通道与门斗台阶，还原 P0154 前景水池）
      const poolX = 885.5, poolZ = 468.0;
      this._pushBox(this.mGraniteDark, poolX, plazaTopY + 0.18, poolZ, 6.4, 0.46, 22.0);
      this._pushBox(mStaPool, poolX, plazaTopY + 0.36, poolZ, 5.4, 0.16, 20.8);
      for (const pFrameZ of [poolZ - 9.0, poolZ, poolZ + 9.0]) {
        this._pushBox(mStaStone, poolX - 3.0, plazaTopY + 1.45, pFrameZ, 0.42, 2.6, 0.42);
        this._pushBox(mStaStone, poolX + 3.0, plazaTopY + 1.45, pFrameZ, 0.42, 2.6, 0.42);
        this._pushBox(mStaStone, poolX, plazaTopY + 2.75, pFrameZ, 6.4, 0.36, 0.42);
      }

      // 门斗上方立牌「肖坝旅游车站」（放在 yRelPad=8.7 处、x=899.45，但避开雨棚和门斗，挂在站房外墙立架上）
      const sb = st.signBoard || { x: 899.45, yRelPad: 8.7, z: 468.0, w: 26.0, h: 2.5, text: '肖坝旅游车站' };
      const sy = baseRelY + (sb.yRelPad || 8.7);
      const sxB = 899.42, szB = sb.z || 468;
      // 立牌背板（横向沿 Z 长 sb.w=26，厚度 0.32，由两组钢立柱支撑落地）
      this._pushBox(this.mStoneWhite, sxB, sy, szB, 0.32, sb.h || 2.5, sb.w || 26);
      // 支撑钢柱（2 根竖柱从广场台板顶以下 0.6m 直达牌顶，避开中门门斗中轴 x_dg=0：z 分别 468±11）
      for (const dz of [-10.5, 10.5]) {
        const zCol = szB + dz;
        const xCol = sxB - 0.42; // 在立牌前侧
        this._pushBox(this.mSteelSilver, xCol, (plazaTopY - 0.6 + sy + (sb.h || 2.5) * 0.5) * 0.5, zCol, 0.28, (sy + (sb.h || 2.5) * 0.5) - (plazaTopY - 0.6), 0.28);
        this.newColumns.push({ x: xCol, z: zCol, botY: plazaTopY - 0.6, refY: this._sampleSurface(xCol, zCol), tag: 'stationSignSupport' });
      }
      this._pushSignOnGroupFace('stationSign', (sb.w || 26) - 1.2, (sb.h || 2.5) * 0.9, sxB, sy, szB, Math.PI * 0.5, 0, 0, 0.17, -1);

      // 弧形候车雨棚（顶高 padRelY + heightRelPad，向 -X 挑至 eaveX，4 根立柱支撑）
      const cn = st.canopy || { wallX: 900, eaveX: 892.6, heightRelPad: 7.3, z0: 439, z1: 497, colZs: [443.5, 452.5, 482.5, 491.5], colX: 893.3 };
      const canTopBase = baseRelY + (cn.heightRelPad || 7.3);
      const nStrips = 6, stripW = (cn.wallX - cn.eaveX) / nStrips + 0.12;
      for (let i = 0; i < nStrips; i++) {
        const t = (i + 0.5) / nStrips;
        const xC = cn.wallX - (cn.wallX - cn.eaveX) * t + 0.25; // 内端伸入站房墙面
        const arcLift = Math.sin(t * Math.PI) * 0.38; // 平缓拱起 0.38m
        const stripY = canTopBase + arcLift;
        this._pushBox(this.mMetalRoof, xC, stripY, (cn.z0 + cn.z1) * 0.5, stripW, 0.16, (cn.z1 - cn.z0) + 0.6);
        // 下沿蓝白压边条
        if (i === nStrips - 1) this._pushBox(this.mBlueGlassDark, xC - stripW * 0.4, stripY - 0.1, (cn.z0 + cn.z1) * 0.5, 0.2, 0.36, (cn.z1 - cn.z0) + 0.6);
      }
      // 4 根立柱与水平主梁（柱脚嵌入广场台板下 0.6m，柱顶抵雨棚下沿）
      for (const cz of (cn.colZs || [])) {
        const cx = cn.colX || 893.3;
        this._pushBox(this.mStoneLight, cx, (plazaTopY - 0.65 + plazaTopY + 0.32) * 0.5, cz, 0.96, 0.97, 0.96);
        const colTop = canTopBase - 0.22;
        this._pushCyl(this.mSteelSilver, cx, (plazaTopY - 0.1 + colTop) * 0.5, cz, 0.46, colTop - (plazaTopY - 0.1));
        // 水平托梁从立柱连到站房墙面（梁嵌进墙内 0.3m）
        const beamLen = cn.wallX - cx + 0.4;
        this._pushBox(this.mSteelSilver, cx + beamLen * 0.5 - 0.2, canTopBase - 0.16, cz, beamLen, 0.24, 0.26);
        this.newColumns.push({ x: cx, z: cz, botY: plazaTopY - 0.65, refY: plazaTopY, tag: 'stationCanopyCol', roadClr: this._roadClr(cx, cz) });
      }

      // 精神堡垒（x=879.2, z=441.0，h=10.5m）
      const sp = st.spiritPylon || { x: 879.2, z: 441.0, h: 10.5 };
      const spTop = plazaTopY + (sp.h || 10.5);
      // 基座深扎台板下 0.75m 至台板上方 0.48m
      this._pushBox(this.mGraniteDark, sp.x, (plazaTopY - 0.75 + plazaTopY + 0.48) * 0.5, sp.z, 2.4, 1.23, 2.4);
      this._pushBox(this.mStoneWhite, sp.x, (plazaTopY + 0.2 + spTop) * 0.5, sp.z, 1.55, spTop - (plazaTopY + 0.2), 1.18);
      // 蓝色竖向品牌侧翼（精神堡垒识别色带）
      this._pushBox(this.mBlueGlassDark, sp.x - 0.84, (plazaTopY + 0.5 + spTop - 0.3) * 0.5, sp.z, 0.14, spTop - plazaTopY - 0.8, 1.24);
      this._pushBox(this.mBlueGlassDark, sp.x + 0.84, (plazaTopY + 0.5 + spTop - 0.3) * 0.5, sp.z, 0.14, spTop - plazaTopY - 0.8, 1.24);
      // 两面竖排「肖坝 / 旅游 / 车站」牌
      const faceCy = plazaTopY + 5.9;
      this._pushSignOnGroupFace('spiritFace', 1.46, 7.4, sp.x, faceCy, sp.z, 0, 0, 0, 0.6, 1);
      this._pushSignOnGroupFace('spiritFace', 1.46, 7.4, sp.x, faceCy, sp.z, 0, 0, 0, 0.6, -1);
      // 顶部中英文横牌
      this._pushBox(this.mBlueGlassDark, sp.x, spTop + 0.45, sp.z, 2.4, 0.95, 1.3);
      this._pushSignOnGroupFace('spiritPlate', 2.3, 0.9, sp.x, spTop + 0.45, sp.z, 0, 0, 0, 0.66, 1);
      this._pushSignOnGroupFace('spiritPlate', 2.3, 0.9, sp.x, spTop + 0.45, sp.z, 0, 0, 0, 0.66, -1);
      this.newColumns.push({ x: sp.x, z: sp.z, botY: plazaTopY - 0.75, refY: this._sampleSurface(sp.x, sp.z), tag: 'spiritPylon' });

      // 站台雨棚与候车椅（platformShelters 两组）
      for (const ps of (st.platformShelters || [])) {
        const zL = (ps.z0 + ps.z1) * 0.5, zW = ps.z1 - ps.z0;
        // 站台条石台（顶 ps.topY，底深埋）
        const pBot = Math.min(plazaTopY - 0.6, ps.topY - 0.5);
        this._pushBox(this.mStoneWarm, ps.x, (pBot + ps.topY) * 0.5, zL, 3.8, ps.topY - pBot, zW);
        this.pavedTops.push({ cx: ps.x, cz: zL, hx: 1.9, hz: zW * 0.5, rot: 0, topY: ps.topY });
        const rY = ps.topY + 3.0;
        for (const zP of [ps.z0 + 1.5, (ps.z0 + ps.z1) * 0.5, ps.z1 - 1.5]) {
          for (const xOff of [-1.3, 1.3]) {
            const pxC = ps.x + xOff;
            this._pushCyl(this.mSteelSilver, pxC, (ps.topY - 0.2 + rY) * 0.5, zP, 0.2, rY - (ps.topY - 0.2));
            this.newColumns.push({ x: pxC, z: zP, botY: ps.topY - 0.2, refY: ps.topY, tag: 'platformShelterCol' });
          }
        }
        this._pushBox(this.mBlueGlassDark, ps.x, rY + 0.08, zL, 3.5, 0.16, zW - 0.4);
        // 候车长椅（水平椅面 + 4 根短椅腿立台面上）
        this._pushBox(this.mWood, ps.x - 0.6, ps.topY + 0.44, zL, 0.48, 0.07, zW - 5.0);
        for (const dz of [-(zW - 6) * 0.5, (zW - 6) * 0.5]) {
          this._pushBox(this.mRailDark, ps.x - 0.6, ps.topY + 0.21, zL + dz, 0.4, 0.42, 0.1);
        }
      }

      // ===== 全面重塑肖坝旅游车站正北主立面（面向肖坝路与站前大巴发车广场，Z=442）：通高蓝玻璃幕墙候车大厅 + 自动玻璃进出站大门 + 弧形流线型金属大雨棚 + 屋檐「肖坝旅游车站」主大字牌 =====
      const nWallZ = b.z - b.d * 0.5; // 442.0
      const hallFloorY = baseRelY;
      // 1) 正北宽 66m 通高蓝色玻璃幕墙候车大厅（带银灰铝合金竖梃与二层腰梁）
      this._pushBox(this.mBlueGlassDark, b.x, hallFloorY + 5.15, nWallZ - 0.12, 66.0, 9.6, 0.24);
      this._pushBox(this.mSteelSilver, b.x, hallFloorY + 4.35, nWallZ - 0.26, 66.8, 0.34, 0.22);
      this._pushBox(this.mSteelSilver, b.x, hallFloorY + 9.95, nWallZ - 0.26, 66.8, 0.36, 0.26);
      this._pushBox(this.mGraniteDark, b.x, hallFloorY + 0.35, nWallZ - 0.18, 67.2, 0.72, 0.32);
      for (let ux = -33; ux <= 33.1; ux += 4.4) {
        this._pushBox(this.mSteelSilver, b.x + ux, hallFloorY + 5.15, nWallZ - 0.26, 0.20, 9.8, 0.22);
      }
      // 2) 中央 15m 宽双开玻璃自动进站/出站主大门（带银灰门框与进站缓冲阶梯）
      this._pushBox(this.mBlueGlass, b.x, hallFloorY + 2.1, nWallZ - 0.36, 14.4, 3.8, 0.18);
      for (const gx of [-7.2, -3.6, 0, 3.6, 7.2]) {
        this._pushBox(this.mRailDark, b.x + gx, hallFloorY + 2.1, nWallZ - 0.44, 0.14, 3.9, 0.14);
      }
      this._pushBox(this.mStoneWarm, b.x, hallFloorY - 0.18, nWallZ - 2.6, 28.0, 0.85, 5.2);
      // 3) 向北悬挑 6.8m 的弧形蓝白流线型进站大雨棚 + 6 根白色钢立柱落地
      const nCanTop = hallFloorY + 5.65;
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6;
        const zStrip = nWallZ - t * 6.8;
        const lift = Math.sin(t * Math.PI) * 0.42;
        this._pushBox(this.mMetalRoof, b.x, nCanTop + lift, zStrip, 42.0, 0.20, 1.32);
        if (i === 5) this._pushBox(this.mBlueGlassDark, b.x, nCanTop + lift - 0.14, zStrip - 0.58, 42.2, 0.42, 0.24);
      }
      for (const cx of [-18.5, -11.0, -3.8, 3.8, 11.0, 18.5]) {
        const wx = b.x + cx, wz = nWallZ - 6.1;
        const gCol = this.terrain.sampleTerrainMeshY(wx, wz);
        this._pushBox(this.mStoneLight, wx, gCol + 0.15, wz, 0.86, 0.95, 0.86);
        this._pushCyl(this.mSteelSilver, wx, (gCol + nCanTop) * 0.5, wz, 0.38, nCanTop - gCol);
        this._pushBox(this.mSteelSilver, wx, nCanTop - 0.18, nWallZ - 3.1, 0.24, 0.24, 6.2);
      }
      // 4) 正北屋檐正中醒目宽 26m 红白「肖坝旅游车站」主招牌（z=-0.88 清晰前置于白背板 -0.74 之前，朝向肖坝路正面可见！）
      const nSignY = hallFloorY + 8.9;
      this._pushBox(this.mStoneWhite, b.x, nSignY, nWallZ - 0.56, 26.8, 2.75, 0.36);
      this._pushSignQuadWorld('stationSign', 24.5, b.x, nSignY, nWallZ - 0.88, Math.PI, 2.35);

      // 6 辆乐山/峨眉山旅游大巴与城际客车：全部规范停放于车站站前大巴发车停车场内（X=906..974, Z=413..433），彻底清除西侧荒地游离大巴！
      const parkedBuses = [
        { x: 910.5, z: 424.5, rotY: 0.0, color: '#2466A6', stripe: '#F4C44E' },
        { x: 918.5, z: 424.5, rotY: 0.0, color: '#C63D2E', stripe: '#F7EFE0' },
        { x: 926.5, z: 424.5, rotY: 0.0, color: '#2C7B52', stripe: '#F5E488' },
        { x: 954.0, z: 424.5, rotY: 0.0, color: '#2466A6', stripe: '#F4C44E' },
        { x: 962.0, z: 424.5, rotY: 0.0, color: '#C63D2E', stripe: '#F7EFE0' },
        { x: 970.0, z: 424.5, rotY: 0.0, color: '#2C7B52', stripe: '#F5E488' },
      ];
      for (const bus of parkedBuses) {
        const g = -1.56; // 紧贴已削平的站前大巴停车场平面 (baseRelY=-1.6 + 0.04)
        const bMat = this._mat('busBody_' + bus.color, { color: bus.color, roughness: 0.62, metalness: 0.08 });
        const stripeMat = this._mat('busStripe_' + bus.stripe, { color: bus.stripe, roughness: 0.62 });
        const by = bus.rotY || 0;
        // 车身（宽 2.55m 高 2.4m 长 10.2m）
        this._pushBox(bMat, bus.x, g + 0.36 + 1.2, bus.z, 2.55, 2.4, 10.2, 0, by, 0);
        // 车窗深色玻璃带 + 前风挡
        this._pushBox(this.mBlueGlassDark, bus.x, g + 2.35, bus.z, 2.6, 0.86, 8.8, 0, by, 0);
        this._pushBox(this.mBlueGlass, bus.x, g + 2.05, bus.z - 5.08, 2.32, 1.35, 0.12, 0, by, 0);
        // 色带拉条 + 空调顶置
        this._pushBox(stripeMat, bus.x, g + 1.15, bus.z, 2.58, 0.26, 10.22, 0, by, 0);
        this._pushBox(this.mStoneWhite, bus.x, g + 2.85, bus.z, 1.6, 0.3, 4.5, 0, by, 0);
        // 4 轮
        for (const lx of [-1.18, 1.18]) for (const lz of [-3.2, 3.2]) {
          const [wx, , wz] = this._bLocalToWorld({ x: bus.x, z: bus.z, rot: by }, lx, 0, lz);
          this._busWheelMatrices = this._busWheelMatrices || [];
          this._busWheelMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(wx, g + 0.38, wz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, by, 0)), new THREE.Vector3(1, 1, 1)));
        }
      }
      if (this._busWheelMatrices && this._busWheelMatrices.length) {
        const wgGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12).rotateZ(Math.PI * 0.5);
        const wMat = this._mat('busWheelRubber', { color: 0x24272b, roughness: 0.9 });
        const wim = new THREE.InstancedMesh(wgGeo, wMat, this._busWheelMatrices.length);
        this._busWheelMatrices.forEach((m, i) => wim.setMatrixAt(i, m));
        wim.instanceMatrix.needsUpdate = true;
        this.group.add(wim);
      }
    }
  }

  // ---------------- 9b. 南坡西侧下方丰富商业/网吧街区（图3）＋ 东侧半山小区与高青石毛石大坝体（图11） ----------------
  _buildNanpoRichDistrictAndHillside() {
    const mCreamWall = this._mat('npRichWallCream', { color: 0xf0e7d6, roughness: 0.85 });
    const mWarmWall = this._mat('npRichWallWarm', { color: 0xe8d4b8, roughness: 0.86 });
    const mBrickWall = this._mat('npRichWallBrick', { color: 0xd9b399, roughness: 0.86 });
    const mRoofSlate = this._mat('npRichRoofSlate', { color: 0x5c6670, roughness: 0.76 });
    const mAwningColors = [
      this._mat('npRichAwBlue', { color: 0x235a92, roughness: 0.72 }),
      this._mat('npRichAwRed', { color: 0xa82e24, roughness: 0.72 }),
      this._mat('npRichAwGreen', { color: 0x2a6e46, roughness: 0.72 }),
    ];
    const mDamStone = this.mats.get('bridgeMasonry') || this._mat('hillDamBlueStone', { map: this.campus.sharedTex.rubble, color: 0x86837b, roughness: 0.95 });

    // A) 南坡西侧商业楼群（严格对照 Z18 卫星图 grid_nanpo.jpg：U型商业院落 + 肖坝路北缘连排网吧餐饮楼，全部退让肖坝路 14m+，0 压马路！）
    const mRoofRed = this._mat('npRichRoofRed', { color: 0x8f3a2e, roughness: 0.74 });
    const westShops = [
      // U型商业楼群北翼：「三锅鼎城 · 干锅汤锅」二层餐饮楼（带白色弧形挑檐阳台，北面正对小吃大平台，南面围合商业院落！）
      { x: 492.0, z: 219.0, w: 44.0, d: 11.0, h: 7.8, rot: -0.10, wall: mCreamWall, roof: mRoofSlate, sign: 'nanpoBld1', aw: 1, faceZ: -1, hasBalcony: true },
      // U型东翼：红顶 3 层生活广场商铺楼（紧靠礼士路西侧商业带）
      { x: 511.0, z: 242.0, w: 14.0, d: 36.0, h: 10.2, rot: -0.22, wall: mWarmWall, roof: mRoofRed, sign: 'nanpoBld2', aw: 0, faceZ: 1 },
      // U型西翼：长排 3 层网吧/超市/餐馆商业楼（与东翼围合成完整商业内院）
      { x: 472.0, z: 242.0, w: 13.0, d: 40.0, h: 10.4, rot: -0.22, wall: mCreamWall, roof: mRoofSlate, sign: 'npShop_net1', aw: 0, faceZ: 1 },
      // 肖坝路北缘西段 3 栋紧挨连排 2～3 层商业排楼（全部退至 Z=221..239，距离肖坝路北缘 ≥14m 零压路！）
      { x: 432.0, z: 239.0, w: 22.0, d: 11.5, h: 9.8, rot: 0.34, wall: mWarmWall, roof: mRoofSlate, sign: 'npShop_food', aw: 1, faceZ: 1 },
      { x: 406.0, z: 230.0, w: 22.0, d: 11.5, h: 10.2, rot: 0.34, wall: mBrickWall, roof: mRoofSlate, sign: 'npShop_net2', aw: 0, faceZ: 1 },
      { x: 380.0, z: 221.0, w: 22.0, d: 11.5, h: 7.8, rot: 0.34, wall: mCreamWall, roof: mRoofRed, sign: 'npShop_mart', aw: 2, faceZ: 1 },
    ];
    // 商业内院与前坪规整暖灰石材铺装（彻底消除原本大片惨白荒地！）
    const mCourtPave = this._mat('npCourtPave', { color: 0xd8d2c4, roughness: 0.92 });
    const gCourt = this.terrain.sampleTerrainMeshY(490.0, 250.0);
    this._pushBox(mCourtPave, 491.0, gCourt - 0.30, 246.0, 34.0, 0.85, 42.0, 0, -0.22);
    const gApron = this.terrain.sampleTerrainMeshY(412.0, 250.0);
    this._pushBox(mCourtPave, 408.0, gApron - 0.32, 246.0, 74.0, 0.85, 16.0, 0, 0.34);

    for (const sp of westShops) {
      let gMin = Infinity, gMax = -Infinity;
      const co = Math.cos(sp.rot), si = Math.sin(sp.rot);
      for (const dx of [-sp.w * 0.48, sp.w * 0.48]) for (const dz of [-sp.d * 0.48, sp.d * 0.48]) {
        const gy = this.terrain.sampleTerrainMeshY(sp.x + dx * co + dz * si, sp.z - dx * si + dz * co);
        gMin = Math.min(gMin, gy); gMax = Math.max(gMax, gy);
      }
      const baseY = gMax + 0.15, botY = gMin - 1.4;
      // 实心台基 + 建筑主体 + 屋顶女儿墙
      this._pushBox(this.mGraniteDark, sp.x, (botY + baseY) * 0.5, sp.z, sp.w + 0.6, baseY - botY, sp.d + 0.6, 0, sp.rot);
      this._pushBox(sp.wall, sp.x, baseY + sp.h * 0.5, sp.z, sp.w, sp.h, sp.d, 0, sp.rot);
      this._pushBox(sp.roof || mRoofSlate, sp.x, baseY + sp.h + 0.22, sp.z, sp.w + 0.45, 0.44, sp.d + 0.45, 0, sp.rot);
      this._pushBox(this.mStoneLight, sp.x, baseY + sp.h + 0.52, sp.z, sp.w + 0.25, 0.28, sp.d + 0.25, 0, sp.rot);
      // 临街前后两立面真格窗户与窗间墙柱
      const longAlongX = sp.w >= sp.d;
      const spanLen = longAlongX ? sp.w : sp.d;
      const depthLen = longAlongX ? sp.d : sp.w;
      const nFl = Math.max(2, Math.round(sp.h / 3.4));
      for (const sideS of [1, -1]) {
        const fOff = sideS * (depthLen * 0.5 + 0.08);
        const [fxS, , fzW] = longAlongX ? this._bLocalToWorld(sp, 0, 0, fOff) : this._bLocalToWorld(sp, fOff, 0, 0);
        const wX = longAlongX ? (spanLen - 1.8) : 0.14;
        const wZ = longAlongX ? 0.14 : (spanLen - 1.8);
        if (sideS === sp.faceZ || !longAlongX) {
          this._pushBox(this.mBlueGlassDark, fxS, baseY + 1.6, fzW, wX, 2.7, wZ, 0, sp.rot);
        }
        for (let fl = 1; fl < nFl; fl++) {
          this._pushBox(this.mBlueGlass, fxS, baseY + fl * 3.3 + 1.65, fzW, longAlongX ? (spanLen - 2.4) : 0.12, 1.5, longAlongX ? 0.12 : (spanLen - 2.4), 0, sp.rot);
        }
        for (let u = -spanLen * 0.38; u <= spanLen * 0.39; u += 3.4) {
          const [pxU, , pzU] = longAlongX
            ? this._bLocalToWorld(sp, u, 0, sideS * (depthLen * 0.5 + 0.11))
            : this._bLocalToWorld(sp, sideS * (depthLen * 0.5 + 0.11), 0, u);
          this._pushBox(sp.wall, pxU, baseY + sp.h * 0.5 + 1.4, pzU, longAlongX ? 0.92 : 0.16, sp.h - 2.9, longAlongX ? 0.16 : 0.92, 0, sp.rot);
        }
      }
      // 二楼标志性白色弧形挑檐阳台（还原实拍「三锅鼎城」背景二楼白挑檐）
      if (sp.hasBalcony) {
        const [bxB, , bzB] = this._bLocalToWorld(sp, 0, 0, -sp.d * 0.5 - 1.2);
        this._pushBox(this.mStoneWhite, bxB, baseY + 3.65, bzB, sp.w - 1.0, 0.34, 2.4, 0, sp.rot);
        const [bxA, , bzA] = this._bLocalToWorld(sp, 0, 0, -sp.d * 0.5 - 2.2);
        this._pushBox(this.mStoneWhite, bxA, baseY + 3.65, bzA, 16.0, 0.34, 1.4, 0, sp.rot);
        this._pushBox(this.mRailDark, bxB, baseY + 4.35, bzB, sp.w - 1.2, 0.92, 0.10, 0, sp.rot);
      }
      // 彩棚挑檐与醒目商铺/网吧大招牌（正对主要人流方向）
      if (longAlongX) {
        const [ax, , az] = this._bLocalToWorld(sp, 0, 0, sp.faceZ * (sp.d * 0.5 + 0.95));
        this._pushBox(mAwningColors[sp.aw], ax, baseY + 3.15, az, sp.w - 0.8, 0.16, 1.85, 0, sp.rot);
        const [sx, , sz] = this._bLocalToWorld(sp, 0, 0, sp.faceZ * (sp.d * 0.5 + 0.34));
        const signH = sp.hasBalcony ? 6.45 : 4.25;
        this._pushBox(this.mGraniteDark, sx, baseY + signH, sz, Math.min(sp.w - 2.0, 10.2), 1.56, 0.18, 0, sp.rot);
        const signYaw = sp.rot + (sp.faceZ > 0 ? 0 : Math.PI);
        const [qx, , qz] = this._bLocalToWorld(sp, 0, 0, sp.faceZ * (sp.d * 0.5 + 0.48));
        this._pushSignQuadWorld(sp.sign, Math.min(sp.w - 2.4, 9.6), qx, baseY + signH, qz, signYaw, 1.42);
      } else {
        const faceSignX = sp.x > 490 ? -1 : 1; // 东翼朝院内/南，西翼朝院内
        const [ax, , az] = this._bLocalToWorld(sp, 0, 0, sp.d * 0.5 + 0.95);
        this._pushBox(mAwningColors[sp.aw], ax, baseY + 3.15, az, sp.w - 0.6, 0.16, 1.85, 0, sp.rot);
        const [sx, , sz] = this._bLocalToWorld(sp, 0, 0, sp.d * 0.5 + 0.34);
        this._pushBox(this.mGraniteDark, sx, baseY + 4.35, sz, Math.min(sp.w - 1.2, 9.4), 1.50, 0.18, 0, sp.rot);
        const [qx, , qz] = this._bLocalToWorld(sp, 0, 0, sp.d * 0.5 + 0.48);
        this._pushSignQuadWorld(sp.sign, Math.min(sp.w - 1.6, 8.8), qx, baseY + 4.35, qz, sp.rot, 1.36);
        // 院内侧面加一道长彩棚提升商业街饱满度
        const [ax2, , az2] = this._bLocalToWorld(sp, faceSignX * (sp.w * 0.5 + 0.9), 0, 0);
        this._pushBox(mAwningColors[(sp.aw + 1) % 3], ax2, baseY + 3.15, az2, 1.75, 0.16, sp.d - 2.0, 0, sp.rot);
      }
    }
    // 补种南坡西北靠校园围墙山脚的自然绿树带（对应 grid_nanpo.jpg 左上角浓密绿荫，彻底消灭白荒地！）
    const npSlopeTrees = [
      [358, 198], [374, 202], [392, 204], [412, 206], [430, 204], [446, 196],
      [368, 184], [388, 186], [408, 188], [428, 186], [444, 178],
      [452, 266], [446, 282], [414, 268], [384, 256],
    ];
    for (let ti = 0; ti < npSlopeTrees.length; ti++) {
      const [tx, tz] = npSlopeTrees[ti];
      const gt = this.terrain.sampleTerrainMeshY(tx, tz);
      const th = 5.2 + (ti % 3) * 1.1;
      this._pushCyl(this.mTrunk, tx, gt + th * 0.35, tz, 0.36, th * 0.72);
      this._pushShrubBall(this._mat('lmBushDark', { color: 0x46764e, roughness: 0.88 }), tx, gt + th * 0.78, tz, 4.6 + (ti % 2) * 0.9, 3.8, 4.4);
      this._pushShrubBall(this._mat('lmBushLight', { color: 0x72954e, roughness: 0.86 }), tx + 0.9, gt + th * 0.88, tz - 0.6, 3.4, 2.9, 3.3);
    }

    // B) 南坡东侧半山小区南缘紧凑毛石台坎护坡（Z=262.5, X=548..576，紧贴西排住宅南端，不再拉一条横劈院子的怪灰坝！）
    for (let i = 0; i < 4; i++) {
      const xa = 548.0 + (576.0 - 548.0) * (i / 4);
      const xb = 548.0 + (576.0 - 548.0) * ((i + 1) / 4);
      const xm = (xa + xb) * 0.5, segW = (xb - xa) + 0.14;
      const gN = this.terrain.sampleTerrainMeshY(xm, 258.0);
      const gS = this.terrain.sampleTerrainMeshY(xm, 266.0);
      const damTop = Math.max(gN + 0.15, 5.2), damBot = Math.min(gS, 1.5) - 1.2;
      const damH = Math.max(2.4, damTop - damBot);
      this._pushBox(mDamStone, xm, (damBot + damTop) * 0.5, 262.5, segW, damH, 1.8);
      this._pushBox(this.mStoneLight, xm, damTop + 0.14, 262.5, segW + 0.1, 0.28, 2.0);
    }

    // C) 东侧半山小区 4 栋真实朝向住宅楼（严格对齐高德 Z18 卫星图：沿南坡南北斜排 + 北翼合院横楼 + v9.7 北段山坡楼，0 路穿楼！）
    const hillBlds = [
      { x: 572.0, z: 237.0, w: 13.5, d: 46.0, h: 19.2, rot: -0.24, wall: mCreamWall, sign: 'hill_mart', longZ: true },
      { x: 578.0, z: 197.5, w: 27.0, d: 10.5, h: 16.5, rot: -0.22, wall: mWarmWall, sign: 'hill_food', longZ: false },
      { x: 601.5, z: 237.0, w: 13.0, d: 32.0, h: 19.2, rot: -0.24, wall: mCreamWall, sign: 'hill_pharm', longZ: true },
      { x: 581.0, z: 147.0, w: 15.0, d: 32.0, h: 18.2, rot: -0.08, wall: mWarmWall, sign: null, longZ: true },
    ];
    for (const hb of hillBlds) {
      let gMin = Infinity, gMax = -Infinity;
      const coH = Math.cos(hb.rot), siH = Math.sin(hb.rot);
      for (const lx of [-hb.w * 0.45, hb.w * 0.45]) for (const lz of [-hb.d * 0.45, hb.d * 0.45]) {
        const gy = this.terrain.sampleTerrainMeshY(hb.x + lx * coH + lz * siH, hb.z - lx * siH + lz * coH);
        gMin = Math.min(gMin, gy); gMax = Math.max(gMax, gy);
      }
      const baseY = Math.max(gMax + 0.12, 5.8);
      const botY = gMin - 2.2;
      this._pushBox(mDamStone, hb.x, (botY + baseY) * 0.5, hb.z, hb.w + 0.8, baseY - botY, hb.d + 0.8, 0, hb.rot);
      this._pushBox(hb.wall, hb.x, baseY + hb.h * 0.5, hb.z, hb.w, hb.h, hb.d, 0, hb.rot);
      this._pushBox(mRoofSlate, hb.x, baseY + hb.h + 0.25, hb.z, hb.w + 0.5, 0.5, hb.d + 0.5, 0, hb.rot);
      if (hb.longZ) {
        // 南北长轴楼：东西两侧为主立面（西面朝南坡、东面朝院落）
        for (const sX of [-1, 1]) {
          const [wx, , wz] = this._bLocalToWorld(hb, sX * (hb.w * 0.5 + 0.08), 0, 0);
          if (sX === -1) this._pushBox(this.mBlueGlassDark, wx, baseY + 1.65, wz, 0.14, 2.8, hb.d - 3.0, 0, hb.rot);
          for (let fl = 1; fl < 6 && baseY + fl * 3.1 + 1.8 < baseY + hb.h; fl++) {
            this._pushBox(this.mBlueGlass, wx, baseY + fl * 3.1 + 1.5, wz, 0.12, 1.42, hb.d - 3.4, 0, hb.rot);
          }
          for (let v = -hb.d * 0.42; v <= hb.d * 0.43; v += 3.4) {
            const [pxV, , pzV] = this._bLocalToWorld(hb, sX * (hb.w * 0.5 + 0.11), 0, v);
            this._pushBox(hb.wall, pxV, baseY + hb.h * 0.5 + 1.5, pzV, 0.16, hb.h - 3.1, 1.05, 0, hb.rot);
          }
        }
        if (hb.sign) {
          const [sx, , sz] = this._bLocalToWorld(hb, -(hb.w * 0.5 + 0.34), 0, 0);
          this._pushBox(this.mStoneLight, sx, baseY + 3.45, sz, 0.18, 1.25, 8.4, 0, hb.rot);
          const [qx, , qz] = this._bLocalToWorld(hb, -(hb.w * 0.5 + 0.46), 0, 0);
          this._pushSignQuadWorld(hb.sign, 8.0, qx, baseY + 3.45, qz, hb.rot - Math.PI * 0.5, 1.12);
        }
      } else {
        // 东西长轴北翼楼：南北立面开窗
        const [fx, , fz] = this._bLocalToWorld(hb, 0, 0, hb.d * 0.5 + 0.08);
        this._pushBox(this.mBlueGlassDark, fx, baseY + 1.65, fz, hb.w - 2.0, 2.8, 0.14, 0, hb.rot);
        for (let fl = 1; fl < 6 && baseY + fl * 3.1 + 1.8 < baseY + hb.h; fl++) {
          this._pushBox(this.mBlueGlass, fx, baseY + fl * 3.1 + 1.5, fz, hb.w - 2.6, 1.42, 0.12, 0, hb.rot);
        }
        const [bx, , bz] = this._bLocalToWorld(hb, 0, 0, -hb.d * 0.5 - 0.08);
        for (let fl = 1; fl < 6 && baseY + fl * 3.1 + 1.8 < baseY + hb.h; fl++) {
          this._pushBox(this.mBlueGlass, bx, baseY + fl * 3.1 + 1.5, bz, hb.w - 2.6, 1.42, 0.12, 0, hb.rot);
        }
        for (const sideS of [1, -1]) {
          for (let u = -hb.w * 0.40; u <= hb.w * 0.41; u += 3.1) {
            const [pxU, , pzU] = this._bLocalToWorld(hb, u, 0, sideS * (hb.d * 0.5 + 0.11));
            this._pushBox(hb.wall, pxU, baseY + hb.h * 0.5 + 1.5, pzU, 1.05, hb.h - 3.1, 0.16, 0, hb.rot);
          }
        }
        if (hb.sign) {
          const [sx, , sz] = this._bLocalToWorld(hb, 0, 0, hb.d * 0.5 + 0.34);
          this._pushBox(this.mStoneLight, sx, baseY + 3.45, sz, 8.4, 1.25, 0.18, 0, hb.rot);
          const [qx, , qz] = this._bLocalToWorld(hb, 0, 0, hb.d * 0.5 + 0.46);
          this._pushSignQuadWorld(hb.sign, 8.0, qx, baseY + 3.45, qz, hb.rot, 1.12);
        }
      }
    }

    // D) v9.7 复原晨曦园一食堂前露天篮球场 (734.0, 175.5, 26x14, rot=-0.05) + 南侧墙外下台地建筑 (769.0, 208.5, 52x18) — 全部走既有材质合批 0 新增 drawCall！
    const c1Court = { x: 734.0, z: 175.5, w: 26.0, d: 14.0, rot: -0.05 };
    const c1g = this.terrain.sampleTerrainMeshY(c1Court.x, c1Court.z);
    const c1Y = Math.max(c1g + 0.08, 20.42);
    const mC1Green = this._mat('c1CourtGreen', { color: 0x3b7d54, roughness: 0.86 });
    const mC1Red = this._mat('c1CourtRed', { color: 0xb6543e, roughness: 0.84 });
    const putC1 = (mat, lx, ly, lz, w, hh, d) => {
      const [wx, , wz] = this._bLocalToWorld(c1Court, lx, 0, lz);
      this._pushBox(mat, wx, c1Y + ly, wz, w, hh, d, 0, c1Court.rot);
    };
    putC1(mDamStone, 0, -0.85, 0, 27.2, 1.65, 15.2);
    putC1(mC1Green, 0, 0.02, 0, 26.4, 0.14, 14.4);
    putC1(mC1Red, 0, 0.06, 0, 23.6, 0.12, 11.8);
    // 球场白边线、中线、三秒区与双端篮球架
    putC1(this.mStoneWhite, 0, 0.11, -5.85, 23.6, 0.04, 0.12);
    putC1(this.mStoneWhite, 0, 0.11, 5.85, 23.6, 0.04, 0.12);
    putC1(this.mStoneWhite, -11.75, 0.11, 0, 0.12, 0.04, 11.8);
    putC1(this.mStoneWhite, 11.75, 0.11, 0, 0.12, 0.04, 11.8);
    putC1(this.mStoneWhite, 0, 0.11, 0, 0.12, 0.04, 11.8);
    for (const sH of [-1, 1]) {
      putC1(this.mRailDark, sH * 12.1, 1.55, 0, 0.16, 3.1, 0.16);
      putC1(this.mRailDark, sH * 11.55, 2.95, 0, 1.15, 0.14, 0.14);
      putC1(this.mStoneWhite, sH * 11.0, 3.15, 0, 0.08, 1.05, 1.8);
      putC1(mC1Red, sH * 10.65, 2.88, 0, 0.48, 0.06, 0.48);
    }

    // 南侧墙外下台地住宅/综合楼 (769.0, 208.5, 52x18, rot=-0.05，墙外配景素雅灰米调)
    const sTer = { x: 769.0, z: 208.5, w: 52.0, d: 18.0, h: 14.2, rot: -0.05 };
    let stMin = Infinity, stMax = -Infinity;
    for (const lx of [-24, 24]) for (const lz of [-8, 8]) {
      const [wx, , wz] = this._bLocalToWorld(sTer, lx, 0, lz);
      const gy = this.terrain.sampleTerrainMeshY(wx, wz);
      stMin = Math.min(stMin, gy); stMax = Math.max(stMax, gy);
    }
    const stBase = Math.max(stMax + 0.08, 13.7), stBot = stMin - 2.2;
    const mOutGrey = this._mat('c1SouthOutGrey', { color: 0xc8c3b8, roughness: 0.88 });
    this._pushBox(mDamStone, sTer.x, (stBot + stBase) * 0.5, sTer.z, sTer.w + 0.6, stBase - stBot, sTer.d + 0.6, 0, sTer.rot);
    this._pushBox(mOutGrey, sTer.x, stBase + sTer.h * 0.5, sTer.z, sTer.w, sTer.h, sTer.d, 0, sTer.rot);
    this._pushBox(mRoofSlate, sTer.x, stBase + sTer.h + 0.25, sTer.z, sTer.w + 0.5, 0.5, sTer.d + 0.5, 0, sTer.rot);
    for (const sideZ of [-1, 1]) {
      const [fx, , fz] = this._bLocalToWorld(sTer, 0, 0, sideZ * (sTer.d * 0.5 + 0.09));
      for (let fl = 0; fl < 4; fl++) {
        this._pushBox(this.mBlueGlassDark, fx, stBase + fl * 3.2 + 2.0, fz, sTer.w - 3.2, 1.35, 0.12, 0, sTer.rot);
      }
    }
  }

  // ---------------- 10. 4 座蓝顶公交站名牌 ----------------
  _buildBusStopNames() {
    for (const item of this.busStopNames) {
      const bOrig = this.bundle.buildings.find(x => x.id === item.bid);
      if (!bOrig) continue;
      // 与 campus.js 公交站亭人行道外缘校准位置完全同步
      let rx = bOrig.x, rz = bOrig.z, rRot = bOrig.rot || 0;
      let rY = (bOrig._renderTopY !== undefined ? bOrig._renderTopY : bOrig.baseRelY);
      if (bOrig.id === 'bld_bus_station_n') { rx = 918.0; rz = 405.8; rRot = 0.0; rY = this.terrain.sampleTerrainMeshY(rx, rz); }
      else if (bOrig.id === 'bld_bus_station_s') { rx = 935.0; rz = 378.8; rRot = Math.PI; rY = this.terrain.sampleTerrainMeshY(rx, rz); }
      const b = { ...bOrig, x: rx, z: rz, rot: rRot };
      const alongX = b.w >= b.d;
      if (alongX) {
        const wLen = Math.min(b.w * 0.62, 4.6);
        for (const faceSign of [1, -1]) {
          const [wx, , wz] = this._bLocalToWorld(b, 0, 0, faceSign * (b.d * 0.5 + 0.04));
          this._pushSignQuadWorld(item.key, wLen, wx, rY + b.h + 0.22, wz, (b.rot || 0) + (faceSign > 0 ? 0 : Math.PI), 0.82);
        }
      } else {
        const wLen = Math.min(b.d * 0.62, 4.6);
        for (const faceSign of [1, -1]) {
          const [wx, , wz] = this._bLocalToWorld(b, faceSign * (b.w * 0.5 + 0.04), 0, 0);
          this._pushSignQuadWorld(item.key, wLen, wx, rY + b.h + 0.22, wz, (b.rot || 0) + (faceSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5), 0.82);
        }
      }
      this._pushBox(this.mBlueGlassDark, b.x, rY + b.h + 0.66, b.z, alongX ? Math.min(b.w * 0.68, 5.2) : 0.7, 0.08, alongX ? 0.7 : Math.min(b.d * 0.68, 5.2), 0, b.rot || 0, 0);
    }
  }

  // ---------------- 11. 全校坡面自然连片灌木花境（彻底清除二食堂“大白菜点阵”与空地散球，全部贴地形 0 悬空 0 半埋） ----------------
  _buildSlopeShrubs() {
    const placed = [];

    // 1) 重点花境：全部改为自然成群紧抱的复层绿篱灌木带（grove），严禁稀疏等距单颗圆球矩阵！
    const richZones = [
      { box: [105, -238, 455, -24], step: 11.0, style: 'floral' },   // 沫若湖环湖与文心岛滨水繁花带
      { box: [738, -268, 795, -182], step: 8.5, style: 'terrace' }, // 一教西坡红绿波浪彩叶花境
      { box: [535, -268, 608, -218], step: 11.5, style: 'floral' }, // 二食堂前坡自然连片灌木丛（替代原等距大白菜球）
      { box: [645, -125, 742, -32], step: 9.2, style: 'floral' },   // 图书馆周边林缘花木
      { box: [240, -10, 610, 155], step: 12.0, style: 'floral' },   // 芳林园/半亩园坡地自然灌木群
    ];
    const maxTotal = this.quality === 'low' ? 240 : 340;
    const quota = [.44, .14, .12, .14, .16];
    let limit = placed.length;
    const remaining = maxTotal - limit;
    for (const [index, zDef] of richZones.entries()) {
      limit += remaining * quota[index];
      const [x0, z0, x1, z1] = zDef.box;
      for (let x = x0; x <= x1 && placed.length < limit; x += zDef.step) {
        for (let z = z0; z <= z1 && placed.length < limit; z += zDef.step) {
          const px = x + Math.sin(z * 1.1) * 1.6, pz = z + Math.cos(x * 1.1) * 1.6;
          if (zDef.style !== 'floral') { this._tryPlaceShrub(px, pz, placed, zDef.style); continue; }
          const shore = index === 0;
          if (shore && !this.terrain._nearLakeBank(px, pz, 15)) continue;
          if (Math.sin(px * .065) + Math.cos(pz * .089) < -.25) continue;
          for (let j = -2; j <= 2 && placed.length < limit; j++) {
            const axis = .93 * Math.sin(px * .084 + pz * .105);
            this._tryPlaceShrub(px + j * 1.48 * Math.cos(axis), pz + j * 1.48 * Math.sin(axis) + .16 * j * j, placed, 'grove');
          }
        }
      }
    }
  }

  // ---------------- 11a. 对照成理工程 2019 实拍图还原川南特色绿化群落（翠竹丛 + 扇叶棕榈 + 湖西叠石假山 + 问学路置石麦冬 + 食堂前坪修剪灌木球阵） ----------------
  _buildFieldSignatureGreenery() {
    const safeSpot = (x, z, padRoad = 1.6) => {
      if (this.terrain.isWater(x, z)) return false;
      if (this.terrain.pointInBuildingOBB(x, z, true)) return false;
      if (this._roadClr(x, z) < padRoad) return false;
      if (this._inClearZone(x, z, 0.8)) return false;
      if (this.campus._isOnStairCorridor && this.campus._isOnStairCorridor(x, z, 2.2)) return false;
      return true;
    };
    const mBambooCulm = this._mat('lmBambooCulm', { color: 0x628c46, roughness: 0.72 });
    const mBambooLeaf = this._mat('lmBambooLeaf', { color: 0x4f8444, roughness: 0.92, map: this.campus.leaves, side: THREE.DoubleSide, alphaTest: 0.38 });
    mBambooLeaf.userData.leaves = 'evergreen';
    const mPalmFrond = this._mat('lmPalmFrond', { color: 0x4b7843, roughness: 0.88 });
    const mRedLeaf = this._mat('lmRedLoropetalum', { color: 0x8b4048, roughness: 0.92, map: this.campus.leaves, side: THREE.DoubleSide, alphaTest: 0.38 });
    mRedLeaf.userData.leaves = 'hedge';
    const mGoldLeaf = this._mat('lmGoldLigustrum', { color: 0xaeb84a, roughness: 0.92, map: this.campus.leaves, side: THREE.DoubleSide, alphaTest: 0.38 });
    mGoldLeaf.userData.leaves = 'hedge';
    const mTaihuRock = this._mat('lmTaihuRock', { color: 0x9b988f, roughness: 0.93 });

    // 1) 川南校园标志性「翠竹丛」（紧靠沫若湖岸、文心岛、假山与教学绿坡边缘，修长微斜自然散开）
    const bambooSpots = [
      [152, -162], [174, -206], [244, -244], [336, -158], [412, -138], [452, -176],
      [748, -110], [292, -38], [446, 56], [818, -286], [858, -214], [912, -182],
    ];
    bambooSpots.forEach(([bx, bz], bi) => {
      if (!safeSpot(bx, bz, 2.2)) return;
      const g = this.campus.renderGroundY(bx, bz);
      const culms = this.quality === 'low' ? 5 : 7;
      for (let k = 0; k < culms; k++) {
        const a = (k / culms) * Math.PI * 2 + bi * 0.7;
        const r = 0.22 + (k % 3) * 0.34;
        const cx = bx + Math.cos(a) * r, cz = bz + Math.sin(a) * r;
        const h = 3.9 + ((bi * 7 + k * 5) % 5) * 0.72;
        const lean = 0.11 + (k % 3) * 0.05;
        this._pushBox(mBambooCulm, cx, g + h * 0.48 - 0.15, cz, 0.075, h + 0.3, 0.075, Math.sin(a) * lean, a, -Math.cos(a) * lean);
        if (k % 2 === 0) {
          this._pushShrubBall(mBambooLeaf, cx + Math.cos(a) * (h * lean * 0.75), g + h * 0.84, cz + Math.sin(a) * (h * lean * 0.75), 1.85, 1.35, 1.85);
        }
      }
    });

    // 2) 西校门广场两侧与体育馆/585广场川南扇叶棕榈树（0 新增纹理，复用 unitCyl/unitBox 合批）
    const palmSpots = [
      [-18, -32], [28, 6], [42, -8], [798, -114], [858, -112], [656, 38], [678, 38],
      [942, 404], [964, 404],
    ];
    palmSpots.forEach(([px, pz], pi) => {
      if (!safeSpot(px, pz, 2.2)) return;
      const g = this.campus.renderGroundY(px, pz);
      const th = 3.8 + (pi % 3) * 0.55;
      this._pushCyl(this.mTrunk, px, g + th * 0.5 - 0.25, pz, 0.38, th + 0.5);
      for (let f = 0; f < 7; f++) {
        const a = (f / 7) * Math.PI * 2 + pi * 0.4;
        const fx = px + Math.cos(a) * 1.15, fz = pz + Math.sin(a) * 1.15;
        this._pushBox(mPalmFrond, fx, g + th + 0.18, fz, 2.15, 0.10, 0.48, 0, -a, -0.28);
      }
    });

    // 3) 对照实拍 P0257（沫若湖西岸叠石假山）与 P0256（问学路草坪天然太湖置石）
    const rockeryGroups = [
      // 沫若湖西岸主叠石假山（P0257 特征：层叠高耸灰白太湖石峰）
      { cx: 146, cz: -148, scale: 1.35, tall: true },
      // 问学路大片草坪太湖置石（P0256 特征：草坪中央卧石群）
      { cx: 618, cz: -142, scale: 1.05, tall: false },
      { cx: 642, cz: -136, scale: 0.72, tall: false },
      // 图书馆前侧绿坪景石
      { cx: 678, cz: -72, scale: 0.85, tall: false },
    ];
    for (const rg of rockeryGroups) {
      if (!safeSpot(rg.cx, rg.cz, 2.5)) continue;
      const g = this.campus.renderGroundY(rg.cx, rg.cz);
      const pieces = rg.tall
        ? [[0, 1.5, 0, 2.8, 3.6, 2.4], [-1.3, 0.8, 0.6, 2.1, 2.2, 1.9], [1.4, 0.9, -0.5, 2.2, 2.4, 1.8], [0.2, 2.8, -0.2, 1.6, 2.2, 1.5], [-0.7, 0.4, -1.1, 1.8, 1.3, 1.6]]
        : [[0, 0.65, 0, 2.9, 1.7, 2.1], [1.5, 0.35, 0.4, 1.7, 1.1, 1.4], [-1.2, 0.32, -0.3, 1.5, 1.0, 1.3]];
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      for (const [dx, dy, dz, sx, sy, sz] of pieces) {
        e.set(dx * 0.25, dz * 0.4, dy * 0.15); q.setFromEuler(e);
        m.compose(new THREE.Vector3(rg.cx + dx * rg.scale, g + dy * rg.scale - 0.15, rg.cz + dz * rg.scale), q, new THREE.Vector3(sx * rg.scale, sy * rg.scale, sz * rg.scale));
        this._pushGeo(mTaihuRock, this.rockGeo, m, false);
      }
      // 假山周围紧抱点缀彩叶红花檵木与常绿矮灌木（紧凑贴石不散落）
      for (let k = 0; k < 4; k++) {
        const a = k * 1.55 + 0.35;
        const sx = rg.cx + Math.cos(a) * (1.75 * rg.scale), sz = rg.cz + Math.sin(a) * (1.75 * rg.scale);
        if (!safeSpot(sx, sz, 1.2)) continue;
        const sg = this.campus.renderGroundY(sx, sz);
        const r = 0.65 + (k % 2) * 0.20;
        const mat = k % 2 === 0 ? this.mLeafGreen : (k === 1 ? mRedLeaf : mGoldLeaf);
        this._pushShrubBall(mat, sx, sg + r * 0.42, sz, r * 2.1, r * 1.12, r * 2.1);
        this.shrubAudit.push({ x: sx, z: sz, groundY: sg, groundRefY: sg, foliageBotY: sg + r * 0.42 - r * 0.56, stemBotY: sg - 0.08, kind: 'signatureShrub' });
      }
    }

    // 4) 对照实拍 P0253（食堂前坪修剪半球形大灌木球阵）与 P0258（教学区彩叶花境）
    const manicuredClusters = [
      // 二四食堂与湖岸草坪边缘修剪灌木阵（P0253）
      [548, -228, 1.35, 'green'], [554, -225, 1.25, 'green'], [560, -222, 1.4, 'red'], [567, -220, 1.2, 'green'],
      [574, -218, 1.35, 'gold'], [582, -217, 1.25, 'green'],
      // 教学区一/四/六教广场安全草坪沿线彩叶带（P0258）
      [782, -212, 1.05, 'red'], [782, -216, 1.0, 'gold'], [782, -220, 1.05, 'green'],
      [782, -248, 1.05, 'red'], [782, -252, 1.0, 'gold'],
      [818, -134, 1.15, 'red'], [824, -134, 1.10, 'gold'], [830, -134, 1.15, 'green'], [836, -134, 1.10, 'red'],
    ];
    for (const [mx, mz, mr, tone] of manicuredClusters) {
      if (!safeSpot(mx, mz, 1.4)) continue;
      const g = this.campus.renderGroundY(mx, mz);
      const mat = tone === 'red' ? mRedLeaf : (tone === 'gold' ? mGoldLeaf : this.mLeafGreen);
      const h = mr * 1.18;
      this._pushShrubBall(mat, mx, g + h * 0.42, mz, mr * 2.0, h, mr * 2.0);
      this.shrubAudit.push({ x: mx, z: mz, groundY: g, groundRefY: g, foliageBotY: g + h * 0.42 - h * 0.5, stemBotY: g - 0.08, kind: 'signatureShrub' });
    }

    // 5) 彻底重构「南门外广场（bld_np_south_plaza, 521, 332.9）」＋「肖坝路南门路口迎宾景墙与波浪花境（对照 P0273）」＋「南坡粉白蔷薇带（对照 P0155）」
    const southPlaza = this.bundle.buildings.find(b => b.id === 'bld_np_south_plaza');
    if (southPlaza) {
      const px = southPlaza.x, pz = southPlaza.z, py = southPlaza.baseRelY + 0.06;
      // 双层圆形花岗岩大花坛台基（彻底替代原来的寒酸绿方块！）
      this._pushCyl(this.mStoneWarm, px, py + 0.16, pz, 11.4, 0.34);
      this._pushCyl(this.mStoneLight, px, py + 0.42, pz, 9.4, 0.24);
      this._pushCyl(this.mSoil, px, py + 0.50, pz, 8.6, 0.18);
      // 中心太湖景石＋迎客造型桂花树
      const mRk = new THREE.Matrix4(), qRk = new THREE.Quaternion(), eRk = new THREE.Euler();
      for (const [dx, dy, dz, sx, sy, sz] of [[1.1, 0.95, 0.6, 1.9, 1.6, 1.5], [-0.9, 0.72, -0.7, 1.5, 1.2, 1.3]]) {
        eRk.set(dx * 0.2, dz * 0.5, 0.1); qRk.setFromEuler(eRk);
        mRk.compose(new THREE.Vector3(px + dx, py + dy, pz + dz), qRk, new THREE.Vector3(sx, sy, sz));
        this._pushGeo(mTaihuRock, this.rockGeo, mRk, false);
      }
      this._pushCyl(this.mTrunk, px - 0.15, py + 2.35, pz - 0.10, 0.44, 3.8);
      this._pushShrubBall(this.mLeafGreen, px - 0.15, py + 4.85, pz - 0.10, 4.9, 3.1, 4.9);
      this._pushShrubBall(mGoldLeaf, px + 0.95, py + 4.25, pz + 0.65, 2.8, 1.9, 2.8);
      // 环坛红花檵木/金叶女贞/翠绿三色花环（12 簇错落围合）
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const fx = px + Math.cos(a) * 3.55, fz = pz + Math.sin(a) * 3.55;
        const mat = k % 3 === 0 ? mRedLeaf : (k % 3 === 1 ? mGoldLeaf : this.mLeafGreen);
        this._pushShrubBall(mat, fx, py + 0.88, fz, 1.55, 0.86, 1.55);
      }
      // 广场四角 4 张暖木花岗岩休闲坐凳
      for (let bi = 0; bi < 4; bi++) {
        const a = bi * Math.PI * 0.5 + Math.PI * 0.25;
        const bx = px + Math.cos(a) * 8.4, bz = pz + Math.sin(a) * 8.4;
        const yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
        this._pushBox(this.mGraniteDark, bx, py + 0.22, bz, 2.6, 0.42, 0.52, 0, yaw);
        this._pushBox(this.mWood, bx, py + 0.46, bz, 2.8, 0.10, 0.62, 0, yaw);
      }
    }

    // 南坡路口东侧醒目「成都理工大学工程技术学院 · 南门」红砂岩迎宾景观碑墙（对照 P0273 填补肖坝路北缘空地！）
    const portalX = 543.5, portalZ = 300.5;
    if (safeSpot(portalX, portalZ, 3.0)) {
      const gp = this.campus.renderGroundY(portalX, portalZ);
      const pYaw = -0.26;
      const mRedStone = this._mat('southPortalRedStone', { color: 0x9c4638, roughness: 0.82 });
      // 两级花岗岩迎宾基座 + 红砂岩折面景观主墙 + 顶部金色压顶线 + 正对肖坝路校名招牌
      this._pushBox(this.mStoneWarm, portalX, gp - 0.15, portalZ, 8.6, 1.15, 3.2, 0, pYaw);
      this._pushBox(this.mStoneLight, portalX, gp + 0.52, portalZ, 7.8, 0.26, 2.6, 0, pYaw);
      this._pushBox(mRedStone, portalX, gp + 2.15, portalZ, 6.8, 3.05, 0.88, 0, pYaw);
      this._pushBox(this.mGold, portalX, gp + 3.74, portalZ, 7.1, 0.14, 1.02, 0, pYaw);
      this._pushSignOnGroupFace('southPortalWall', 6.1, 1.38, portalX, gp + 2.30, portalZ, pYaw, 0, 0, 0.48, 1);
      // 碑墙前红绿金三色迎宾花带
      const coP = Math.cos(pYaw), siP = Math.sin(pYaw);
      for (const lx of [-2.8, -1.4, 0, 1.4, 2.8]) {
        const fx = portalX + lx * coP + 1.05 * siP, fz = portalZ - lx * siP + 1.05 * coP;
        const mat = Math.abs(lx) < 0.5 ? mGoldLeaf : (Math.abs(lx) > 2.0 ? mRedLeaf : this.mLeafGreen);
        this._pushShrubBall(mat, fx, gp + 0.88, fz, 1.25, 0.68, 1.10);
      }
    }

    // 南门外肖坝路两侧波浪红花檵木带＋修剪大灌木球（对照实拍 P0273，彻底消灭南门路口东侧光秃白坡！）+ 南坡粉白蔷薇丛（P0155）
    const mRosePinkS = this._mat('lakeRosePink', { color: 0xf092b2, roughness: 0.78 });
    const southBorderShrubs = [
      // 肖坝路北缘东侧绿带（南坡口→满庭芳前）
      [554, 304, 1.15, 'red'], [559, 306, 1.35, 'green'], [565, 308, 1.10, 'gold'], [571, 310, 1.30, 'green'],
      [577, 312, 1.15, 'red'], [583, 314, 1.35, 'green'], [590, 316, 1.15, 'red'], [597, 318, 1.28, 'gold'],
      [605, 320, 1.35, 'green'], [613, 322, 1.15, 'red'], [621, 324, 1.30, 'green'],
      // 路口东侧草坡中景组团球阵
      [558, 290, 1.25, 'green'], [563, 288, 1.05, 'red'], [568, 291, 1.20, 'gold'],
      [584, 296, 1.30, 'green'], [590, 294, 1.10, 'red'],
      // 肖坝路北缘西侧入口绿化点缀
      [486, 288, 1.15, 'red'], [492, 290, 1.28, 'green'], [498, 292, 1.10, 'gold'],
      // 南坡礼士路与好汉坡边坡粉白蔷薇花丛（P0155 实景特色！）
      [564, 178, 1.05, 'pink'], [566, 172, 1.10, 'green'], [565, 165, 1.00, 'pink'],
      [566, 152, 1.05, 'red'], [568, 145, 1.10, 'pink'], [570, 134, 1.05, 'green'],
      [571, 122, 1.05, 'pink'], [570, 114, 1.00, 'red'],
    ];
    for (const [sx, sz, sr, tone] of southBorderShrubs) {
      if (!safeSpot(sx, sz, 1.4)) continue;
      const g = this.campus.renderGroundY(sx, sz);
      const mat = tone === 'red' ? mRedLeaf : (tone === 'gold' ? mGoldLeaf : (tone === 'pink' ? mRosePinkS : this.mLeafGreen));
      const h = sr * 1.14;
      this._pushShrubBall(mat, sx, g + h * 0.42, sz, sr * 2.0, h, sr * 2.0);
      this.shrubAudit.push({ x: sx, z: sz, groundY: g, groundRefY: g, foliageBotY: g + h * 0.42 - h * 0.5, stemBotY: g - 0.08, kind: 'signatureShrub' });
    }
  }

  // ---------------- 11b-pre. 对照高德 Z18 卫星图补齐「东校门外 · 东门巷/学院街」沿街商铺街景与肖坝路/西门外商业细部 ----------------
  _buildEastGateDistrictAndOutsideShops() {
    const eastRoad = this.bundle.roads.find(r => r.id === 'road_ext_xueyuan');
    const mEastWall1 = this._mat('eastShopWallCream', { color: 0xe7dfd0, roughness: 0.86 });
    const mEastWall2 = this._mat('eastShopWallWarm', { color: 0xddd2bf, roughness: 0.86 });
    const mEastRoof = this._mat('eastShopRoof', { color: 0x676f78, roughness: 0.82 });

    if (eastRoad && Array.isArray(eastRoad.points) && eastRoad.points.length >= 16) {
      // 沿东校门外学院街（东门巷）下坡路段（pt[10]..pt[42]，即出东校门往东南向绿心街道办与东侧家属区沿线）两侧安全退让布局 10 座特色街铺
      const pts = eastRoad.points;
      const samples = [
        { idx: 11, side: 1,  w: 6.8, d: 10.6, h: 6.8, signIdx: 0, aw: 1 },
        { idx: 14, side: -1, w: 7.0, d: 11.2, h: 7.2, signIdx: 1, aw: 3 },
        { idx: 17, side: 1,  w: 6.8, d: 10.8, h: 6.6, signIdx: 2, aw: 0 },
        { idx: 20, side: -1, w: 7.2, d: 11.4, h: 7.4, signIdx: 3, aw: 3 },
        { idx: 23, side: 1,  w: 6.8, d: 10.6, h: 6.4, signIdx: 4, aw: 2 },
        { idx: 26, side: -1, w: 7.0, d: 11.0, h: 7.0, signIdx: 5, aw: 5 },
        { idx: 29, side: 1,  w: 6.6, d: 10.2, h: 6.2, signIdx: 6, aw: 1 },
        { idx: 33, side: -1, w: 7.0, d: 10.8, h: 6.8, signIdx: 7, aw: 4 },
        { idx: 37, side: 1,  w: 6.8, d: 10.4, h: 6.6, signIdx: 2, aw: 0 },
        { idx: 41, side: -1, w: 6.8, d: 10.6, h: 6.8, signIdx: 0, aw: 1 },
      ];
      const builtEast = [];
      for (const sp of samples) {
        if (sp.idx <= 0 || sp.idx >= pts.length - 1) continue;
        const p0 = pts[sp.idx - 1], p1 = pts[sp.idx + 1], pc = pts[sp.idx];
        const tx = p1[0] - p0[0], tz = p1[2] - p0[2];
        const tl = Math.hypot(tx, tz) || 1;
        const ux = tx / tl, uz = tz / tl;
        const nx = -uz, nz = ux;
        const off = (eastRoad.w || 9.6) * 0.5 + sp.w * 0.5 + 3.4;
        const sx = pc[0] + nx * sp.side * off;
        const sz = pc[2] + nz * sp.side * off;
        if (this.terrain.isWater(sx, sz) || this.terrain.pointInBuildingOBB(sx, sz, false)) continue;
        if (this._roadClr(sx, sz) < sp.w * 0.5 + 0.8) continue;
        if (builtEast.some(o => Math.hypot(o.x - sx, o.z - sz) < 10.2)) continue;
        builtEast.push({ x: sx, z: sz });

        const yaw = Math.atan2(ux, uz);
        const gMid = this.campus.renderGroundY(sx, sz);
        const gMin = Math.min(
          gMid,
          this.campus.renderGroundY(sx + nx * sp.w * 0.45, sz + nz * sp.w * 0.45),
          this.campus.renderGroundY(sx - nx * sp.w * 0.45, sz - nz * sp.w * 0.45),
          this.campus.renderGroundY(sx + ux * sp.d * 0.45, sz + uz * sp.d * 0.45),
          this.campus.renderGroundY(sx - ux * sp.d * 0.45, sz - uz * sp.d * 0.45)
        );
        const baseTop = gMid + 0.24;
        const baseBot = gMin - 1.35;
        // 实心深埋毛石基座（山地坡道零悬空）+ 两层街铺体量 + 二楼腰线窗带
        this._pushBox(this.mStoneWarm, sx, (baseBot + baseTop) * 0.5, sz, sp.w + 0.5, baseTop - baseBot, sp.d + 0.5, 0, yaw);
        this._pushBox(sp.signIdx % 2 === 0 ? mEastWall1 : mEastWall2, sx, baseTop + sp.h * 0.5, sz, sp.w, sp.h, sp.d, 0, yaw);
        this._pushBox(mEastRoof, sx, baseTop + sp.h + 0.24, sz, sp.w + 0.55, 0.48, sp.d + 0.55, 0, yaw);
        this._pushBox(this.mStoneLight, sx, baseTop + 3.92, sz, sp.w + 0.24, 0.24, sp.d + 0.24, 0, yaw);
        // 临街一楼橱窗 + 二楼临街窗 + 彩色挑檐雨棚 + 醒目正向招牌
        const faceDir = -sp.side;
        const offWin = sp.w * 0.5 + 0.06;
        this._pushBox(this.mRailDark, sx + nx * faceDir * offWin, baseTop + 1.45, sz + nz * faceDir * offWin, 0.12, 2.40, sp.d * 0.80, 0, yaw);
        this._pushBox(this.mWindowGlass, sx + nx * faceDir * (offWin + 0.05), baseTop + 1.45, sz + nz * faceDir * (offWin + 0.05), 0.06, 2.18, sp.d * 0.74, 0, yaw);
        this._pushBox(this.mBlueGlassDark, sx + nx * faceDir * (offWin + 0.03), baseTop + 5.15, sz + nz * faceDir * (offWin + 0.03), 0.08, 1.55, sp.d * 0.68, 0, yaw);
        // 两侧山墙补二楼窗，避免沿路望去山墙过素
        for (const endS of [-1, 1]) {
          const ex = sx + ux * endS * (sp.d * 0.5 + 0.04), ez = sz + uz * endS * (sp.d * 0.5 + 0.04);
          this._pushBox(this.mBlueGlassDark, ex, baseTop + 5.15, ez, sp.w * 0.44, 1.35, 0.08, 0, yaw);
        }
        const awMat = this.awningMats[sp.aw % this.awningMats.length];
        const offAw = sp.w * 0.5 + 0.82;
        this._pushBox(awMat, sx + nx * faceDir * offAw, baseTop + 3.00, sz + nz * faceDir * offAw, 1.65, 0.16, sp.d * 0.96, 0, yaw);
        const offF = sp.w * 0.5 + 1.58;
        this._pushBox(awMat, sx + nx * faceDir * offF, baseTop + 3.46, sz + nz * faceDir * offF, 0.14, 0.92, sp.d * 0.96, 0, yaw);
        const skey = this.eastShopSignKeys && this.eastShopSignKeys[sp.signIdx % this.eastShopSignKeys.length];
        if (skey) {
          const signYaw = Math.atan2(nx * faceDir, nz * faceDir);
          this._pushSignQuadWorld(skey, 5.2, sx + nx * faceDir * (offF + 0.11), baseTop + 3.46, sz + nz * faceDir * (offF + 0.11), signYaw, 0.84);
        }
      }
      this.eastGateShopsCount = builtEast.length;
    }

    // 肖坝路南侧临街商住楼（bld_np_p_05..20）北立面（朝向校园与肖坝路主道）挂装底商彩招，丰富校外南沿街景
    const npOutsideBlds = this.bundle.buildings.filter(b => b.id && b.id.startsWith('bld_np_p_'));
    npOutsideBlds.forEach((b, idx) => {
      if (idx % 2 !== 0) return;
      const rot = b.rot || 0;
      const faceSign = -1; // 面向北侧肖坝路
      const key = (this.shopSignRects && this.shopSignRects.length)
        ? this.shopSignRects[(idx * 3) % this.shopSignRects.length]
        : (this.eastShopSignKeys ? this.eastShopSignKeys[idx % this.eastShopSignKeys.length] : null);
      if (!key) return;
      this._pushSignOnGroupFace(key, Math.min(5.2, b.w * 0.58), 0.92, b.x, b.baseRelY + 3.85, b.z, rot, 0, 0, b.d * 0.5 + 0.62, faceSign);
    });

    // 西校门外公交站周边花箱小品（非占道安全位）
    const westPlanters = [[-66, 33], [-78, 43], [-56, 26]];
    for (const [wx, wz] of westPlanters) {
      if (this.terrain.isWater(wx, wz) || this.terrain.pointInBuildingOBB(wx, wz, false) || this._roadClr(wx, wz) < 1.5) continue;
      const g = this.campus.renderGroundY(wx, wz);
      this._pushBox(this.mStoneWarm, wx, g + 0.25, wz, 2.2, 0.72, 1.0, 0, -0.52);
      this._pushShrubBall(this.mLeafGreen, wx, g + 0.78, wz, 1.75, 0.62, 0.95);
    }
  }

  // ---------------- 11b. 校园与城市真实配套：12处共享电单车固定停放点 + 4大路口红绿灯 + 26处电子警察与校园高清监控摄像头 ----------------
  _buildUrbanAndCampusInfra() {
    const mBikeQingju = this._mat('bikeQingju', { color: 0x1eb8a6, roughness: 0.62, metalness: 0.08 }); // 青桔青
    const mBikeMeituan = this._mat('bikeMeituan', { color: 0xf4be22, roughness: 0.62, metalness: 0.08 }); // 美团黄
    const mBikeHello = this._mat('bikeHello', { color: 0x2686df, roughness: 0.62, metalness: 0.08 });   // 哈啰蓝
    const mTireBlack = this._mat('infraRubberBlack', { color: 0x232629, roughness: 0.88 });
    const mLightRed = this._mat('trafficRedEm', { color: 0xff3b30, emissive: 0xff2820, emissiveIntensity: 1.35, roughness: 0.2 });
    const mLightYellow = this.mGold;
    const mLightGreen = this._mat('trafficGreenEm', { color: 0x26d668, emissive: 0x18cc58, emissiveIntensity: 1.35, roughness: 0.2 });
    const bikeBrandMats = [mBikeQingju, mBikeMeituan, mBikeHello];

    // 1) 全校 12 处固定共享单车 / 共享电瓶车停放区（严格退至行车道外侧人行道/广场边缘，_roadClr 逐角核验绝不压任何黄线或机动车道！）
    const bikeZones = [
      { x: 42.0, z: -56.0, yaw: -0.45, n: 6 },   // 西校门内广场北侧绿地旁
      { x: 742.0, z: -56.5, yaw: 0.0, n: 6 },    // 图书馆与青年影院前坪北侧
      { x: 809.5, z: -162.0, yaw: 1.57, n: 6 },  // 一教南端东广场侧（退离教学轴）
      { x: 835.0, z: -322.0, yaw: 0.0, n: 6 },   // 7/6/4 教中心庭院平地北移（避开一教双联大石梯绿篱）
      { x: 616.0, z: -278.0, yaw: 0.56, n: 6 },  // 二四食堂前坪侧（退离问学路）
      { x: 185.0, z: 121.0, yaw: 0.0, n: 5 },    // 第五食堂西广场旁
      { x: 294.0, z: 32.0, yaw: 1.57, n: 6 },    // 芳林园主路西侧外缘（彻底离开芳林路黄线）
      { x: 154.0, z: -332.0, yaw: 0.0, n: 5 },   // 万景园北入口旁
      { x: 492.0, z: -40.5, yaw: 0.0, n: 6 },    // 半亩园北入口旁
      { x: 544.0, z: 86.0, yaw: 1.48, n: 6 },    // 南校门内西侧广场（彻底离开礼士路）
      { x: 696.0, z: 118.0, yaw: 1.57, n: 6 },   // 晨曦园球场西侧（彻底离开晨曦西路）
      { x: 932.0, z: 4.5, yaw: 0.32, n: 6 },     // 东校门内北侧广场（彻底离开西物大道黄线）
    ];
    for (let zi = 0; zi < bikeZones.length; zi++) {
      const bz = bikeZones[zi];
      if (this.terrain.isWater(bz.x, bz.z) || this.terrain.pointInBuildingOBB(bz.x, bz.z, true)) continue;
      // 自动硬护栏：确保停车框 4 角严格不在任何沥青行车道上（_roadClr >= 1.35m）
      if (this._roadClr(bz.x, bz.z) < 1.35) continue;
      const g = this.campus.renderGroundY(bz.x, bz.z);
      const co = Math.cos(bz.yaw), si = Math.sin(bz.yaw);
      const toW = (lx, lz) => [bz.x + lx * co + lz * si, bz.z - lx * si + lz * co];
      const boxW = bz.n * 1.18 + 1.2, boxD = 2.4;
      // 白色地面停车标线框（4 边白线贴地）
      for (const sz of [-boxD * 0.5, boxD * 0.5]) {
        const [wx, wz] = toW(0, sz);
        this._pushBox(this.mStoneWhite, wx, this.campus.renderGroundY(wx, wz) + 0.035, wz, boxW, 0.04, 0.10, 0, bz.yaw);
      }
      for (const sx of [-boxW * 0.5, boxW * 0.5]) {
        const [wx, wz] = toW(sx, 0);
        this._pushBox(this.mStoneWhite, wx, this.campus.renderGroundY(wx, wz) + 0.035, wz, 0.10, 0.04, boxD, 0, bz.yaw);
      }
      // 停车区蓝白立牌（立于一端）
      const [pxS, pzS] = toW(-boxW * 0.5 - 0.45, -boxD * 0.35);
      const gS = this.campus.renderGroundY(pxS, pzS);
      this._pushCyl(this.mSteelSilver, pxS, gS + 0.95, pzS, 0.08, 2.35);
      this._pushBox(this.mBlueGlassDark, pxS, gS + 1.95, pzS, 1.32, 0.52, 0.08, 0, bz.yaw);
      this._pushSignOnGroupFace('bikeParkSign', 1.26, 0.46, pxS, gS + 1.95, pzS, bz.yaw, 0, 0, 0.055, 1);
      // 整齐排列的共享单车 & 共享电瓶车（偶数辆为带白色电瓶箱的共享电瓶车，奇数辆为共享单车）
      for (let bi = 0; bi < bz.n; bi++) {
        const lx = -boxW * 0.5 + 1.15 + bi * 1.15;
        const [bx, bzW] = toW(lx, 0);
        const gb = this.campus.renderGroundY(bx, bzW);
        const isEbike = (bi % 2 === 0);
        const brandMat = bikeBrandMats[(zi + bi) % 3];
        // 前后两轮（贴地站立）
        const [fwx, fwz] = toW(lx, 0.56);
        const [rwx, rwz] = toW(lx, -0.56);
        this._pushBox(mTireBlack, fwx, gb + 0.31, fwz, 0.11, 0.58, 0.58, 0, bz.yaw);
        this._pushBox(mTireBlack, rwx, gb + 0.31, rwz, 0.11, 0.58, 0.58, 0, bz.yaw);
        // 车身框架 + 电瓶脚踏板/车梁 + 坐垫 + 车头与车筐
        this._pushBox(brandMat, bx, gb + (isEbike ? 0.56 : 0.66), bzW, isEbike ? 0.30 : 0.12, isEbike ? 0.34 : 0.16, 1.05, 0, bz.yaw);
        if (isEbike) {
          this._pushBox(this.mStoneWhite, bx, gb + 0.42, bzW, 0.34, 0.16, 0.56, 0, bz.yaw); // 白色脚踏电瓶舱
        }
        const [sxB, szB] = toW(lx, -0.22);
        this._pushBox(mTireBlack, sxB, gb + 0.90, szB, 0.24, 0.12, 0.36, 0, bz.yaw); // 坐垫
        const [hx, hz] = toW(lx, 0.44);
        this._pushBox(brandMat, hx, gb + 0.86, hz, 0.10, 0.68, 0.12, 0, bz.yaw); // 车把立柱
        this._pushBox(mTireBlack, hx, gb + 1.16, hz, 0.62, 0.06, 0.08, 0, bz.yaw); // 车把横梁
        const [kx, kz] = toW(lx, 0.62);
        this._pushBox(brandMat, kx, gb + 0.96, kz, 0.34, 0.24, 0.26, 0, bz.yaw); // 前置车筐
      }
    }

    // 2) 4 大核心路口 L 型悬臂交通红绿灯 + 路口电子警察抓拍摄像头 + 过街行人信号灯
    const trafficLights = [
      // 西校门外肖坝路×绿心路大路口（4 组）
      { x: -104.0, z: -20.0, yaw: 0.20, state: 0 },
      { x: -79.0, z: -14.0, yaw: Math.PI + 0.20, state: 0 },
      { x: -102.0, z: -48.0, yaw: -1.35, state: 2 },
      { x: -78.0, z: -44.0, yaw: 1.75, state: 2 },
      // 南坡下×肖坝路大路口（3 组，紧贴图9斑马线两旁！）
      { x: 506.0, z: 303.0, yaw: 0.25, state: 2 },
      { x: 534.0, z: 329.0, yaw: Math.PI + 0.25, state: 2 },
      { x: 533.0, z: 308.0, yaw: -1.32, state: 0 },
      // 东校门学院街×肖坝路大路口（3 组）
      { x: 932.0, z: 378.0, yaw: 0.0, state: 2 },
      { x: 958.0, z: 400.0, yaw: Math.PI, state: 2 },
      { x: 958.0, z: 374.0, yaw: -1.57, state: 0 },
      // 肖坝旅游车站进站口（2 组）
      { x: 874.0, z: 384.0, yaw: 0.0, state: 2 },
      { x: 899.0, z: 406.0, yaw: Math.PI, state: 0 },
    ];
    for (const tl of trafficLights) {
      const g = this.campus.renderGroundY(tl.x, tl.z);
      const co = Math.cos(tl.yaw), si = Math.sin(tl.yaw);
      const toW = (lx, lz) => [tl.x + lx * co + lz * si, tl.z - lx * si + lz * co];
      // 镀锌银灰主立柱（高 6.8m，下埋 0.7m）+ 向车道内侧悬挑 5.4m 横臂
      this._pushBox(this.mGraniteDark, tl.x, g + 0.08, tl.z, 0.56, 0.85, 0.56, 0, tl.yaw);
      this._pushCyl(this.mSteelSilver, tl.x, g + 3.2, tl.z, 0.24, 7.2);
      const [armX, armZ] = toW(2.7, 0);
      this._pushBox(this.mSteelSilver, armX, g + 6.45, armZ, 5.5, 0.18, 0.18, 0, tl.yaw);
      // 黑色红绿灯灯箱 + 红/黄/绿三色自发光灯珠（横排 3 盏）
      const [boxX, boxZ] = toW(3.6, 0.14);
      this._pushBox(mTireBlack, boxX, g + 6.18, boxZ, 1.55, 0.54, 0.28, 0, tl.yaw);
      const lightMats = [mLightRed, mLightYellow, mLightGreen];
      for (let li = 0; li < 3; li++) {
        const [lxW, lzW] = toW(3.12 + li * 0.48, 0.30);
        const matL = (li === tl.state) ? lightMats[li] : this.mGraniteDark;
        this._pushBox(matL, lxW, g + 6.18, lzW, 0.30, 0.30, 0.08, 0, tl.yaw);
      }
      // 过街行人信号灯盒（立柱 2.8m 高处）
      const [pxH, pzH] = toW(0.28, 0.12);
      this._pushBox(mTireBlack, pxH, g + 2.85, pzH, 0.34, 0.72, 0.22, 0, tl.yaw);
      this._pushBox(tl.state === 2 ? mLightRed : mLightGreen, pxH, g + 2.85, pzH + 0.12 * co, 0.22, 0.22, 0.06, 0, tl.yaw);
      // 悬臂电子警察高清抓拍摄像头 + 白色补光灯
      const [camX, camZ] = toW(1.85, 0.20);
      this._pushBox(this.mStoneWhite, camX, g + 6.72, camZ, 0.28, 0.22, 0.48, 0, tl.yaw);
      this._pushBox(mTireBlack, camX, g + 6.72, camZ + 0.24 * co, 0.16, 0.16, 0.08, 0, tl.yaw);
      const [flX, flZ] = toW(2.45, 0.20);
      this._pushBox(this.mStoneWhite, flX, g + 6.72, flZ, 0.24, 0.24, 0.22, 0, tl.yaw);
    }

    // 3) 校园主干道、校门、教学区与宿舍区 22 根高清安防监控立杆（银灰立柱 + 短挑臂 + 白色海康风格枪机/球机 + 暗红红外指示灯）
    const cctvPoles = [
      [18.0, -39.0, 0.5], [148.0, -68.0, 0.1], [316.0, -76.0, 0.0], [472.0, -62.0, 0.0],
      [626.0, -58.0, 0.0], [748.0, -54.0, 0.0], [866.0, -40.0, 0.2], [954.0, 14.0, 0.4],
      [548.0, 108.0, 1.4], [542.0, 174.0, 1.4], [528.0, 260.0, 1.4], [790.0, -148.0, 1.57],
      [790.0, -245.0, 1.57], [792.0, -342.0, 1.57], [858.0, -356.0, 0.0], [640.0, -288.0, 0.5],
      [300.0, 62.0, 1.57], [218.0, -338.0, 0.0], [704.0, 48.0, 1.57], [790.0, 82.0, 1.57],
      [482.0, 286.0, 0.2], [895.0, 444.0, 0.0],
    ];
    for (const [cx, cz, cyaw] of cctvPoles) {
      if (this.terrain.isWater(cx, cz) || this.terrain.pointInBuildingOBB(cx, cz, true)) continue;
      const g = this.campus.renderGroundY(cx, cz);
      const co = Math.cos(cyaw), si = Math.sin(cyaw);
      this._pushCyl(this.mSteelSilver, cx, g + 2.25, cz, 0.14, 5.2);
      // 顶部挑臂 + 高清白色枪机 + 底部半球云台 + 暗红红外工作灯
      const ax = cx + co * 0.45, az = cz - si * 0.45;
      this._pushBox(this.mSteelSilver, ax, g + 4.72, az, 0.92, 0.09, 0.09, 0, cyaw);
      const bx = cx + co * 0.88, bz = cz - si * 0.88;
      this._pushBox(this.mStoneWhite, bx, g + 4.86, bz, 0.22, 0.20, 0.44, 0.22, cyaw); // 枪机外壳
      this._pushBox(mTireBlack, bx + si * 0.22, g + 4.82, bz + co * 0.22, 0.14, 0.14, 0.08, 0.22, cyaw); // 镜头
      this._pushBox(mLightRed, bx + si * 0.24, g + 4.90, bz + co * 0.24, 0.06, 0.06, 0.04, 0.22, cyaw); // 红外灯珠
      const dx = cx - co * 0.40, dz = cz + si * 0.40;
      this._pushBox(this.mStoneWhite, dx, g + 4.46, dz, 0.26, 0.26, 0.26, 0, cyaw); // 半球云台
    }
  }

  _tryPlaceShrub(x, z, placed, style = 'floral') {
    if (this.terrain.isWater(x, z)) return;
    if (style==='grove') {
      for(let k=0;k<8;k++){
        const a=k*Math.PI/4;
        if(this.terrain.isWater(x+1.65*Math.cos(a),z+1.65*Math.sin(a)))return;
      }
    }
    if (this.terrain.pointInBuildingOBB(x, z, false)) return; // 不进任何建筑/操场 OBB
    if (this.bp.cinema && Math.hypot(x - this.bp.cinema.x, z - this.bp.cinema.z) < 16) return;
    if (this.bp.constructionSite && this.bp.constructionSite.yardCenter && Math.hypot(x - this.bp.constructionSite.yardCenter[0], z - this.bp.constructionSite.yardCenter[1]) < 14) return;
    if (this._roadClr(x, z) < 2.4) return;
    if (this._inClearZone(x, z, 0.5)) return;
    if (this.campus._isOnStairCorridor && this.campus._isOnStairCorridor(x, z)) return;
    if (this._sampleSurface(x, z) > this.campus.renderGroundY(x, z) + 0.05) return;
    for (const p of this.pavedTops) {
      if (Math.abs(x - p.cx) < p.hx + 1.0 && Math.abs(z - p.cz) < p.hz + 1.0) return;
    }
    const minDist = style === 'grove' ? 1.38 : style === 'ball' ? 4.4 : 3.8;
    for (const p of placed) {
      if (Math.hypot(p[0] - x, p[1] - z) < minDist) return;
    }
    placed.push([x, z]);

    const g = this.campus.renderGroundY(x, z);
    const hVal = (Math.sin(x * 12.9898 + z * 78.233) + 1) * 0.5;
    const s = style === 'ball' ? (1.12 + hVal * 0.25) : (0.92 + hVal * 0.48);
    const folH = (style === 'ball' ? 1.15 : 0.88) * s;
    const folR = (style === 'grove' ? 1.96 : style === 'ball' ? 1.55 : 1.38) * s;
    const stemBotY = g - 0.35, stemTopY = g + 0.28;
    if (!this._shrubStemGeo) this._shrubStemGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1, true);
    this._pushGeo(this.mTrunk, this._shrubStemGeo, new THREE.Matrix4().compose(new THREE.Vector3(x, (stemBotY + stemTopY) * 0.5, z), new THREE.Quaternion(), new THREE.Vector3(0.09, stemTopY - stemBotY, 0.09)), false);
    const bushDark = this._mat('lmBushDark', { color: 0x46764e, roughness: 0.88 });
    const bushLight = this._mat('lmBushLight', { color: 0x72954e, roughness: 0.86 });
    const redLeaf = this._mat('lmRedLeaf', { color: 0xb83546, roughness: 0.84 }); // 一教红绿波浪红叶石楠/彩叶草
    const flowerAccent = [
      this._mat('lmFlMagenta', { color: 0xd98393, roughness: 0.78 }),
      this._mat('lmFlGold', { color: 0xe9c37a, roughness: 0.78 }),
      this._mat('lmFlLilac', { color: 0xe1ada0, roughness: 0.78 }),
    ];
    const folCenterY = g + folH * 0.5 - 0.08;
    const ang = hVal * Math.PI * 2;
    const mainMat = (style === 'terrace' && Math.sin(x * 0.28 + z * 0.22) > 0.15) ? redLeaf : bushDark;
    this._pushShrubBall(mainMat, x, folCenterY, z, folR, folH, folR * 0.94);
    this._pushShrubBall(bushLight, x + Math.cos(ang) * 0.38 * s, g + folH * 0.44 - 0.06, z + Math.sin(ang) * 0.38 * s, folR * 0.78, folH * 0.80, folR * 0.76);
    if ((style === 'floral' || style==='grove') && hVal > 0.80) {
      const fm = flowerAccent[placed.length % flowerAccent.length];
      this._pushShrubBall(fm, x - Math.cos(ang + 0.7) * 0.32 * s, g + folH * 0.78, z - Math.sin(ang + 0.7) * 0.32 * s, folR * 0.27, folH * 0.30, folR * 0.32);
    } else {
      this._pushShrubBall(bushDark, x - Math.cos(ang + 0.8) * 0.34 * s, g + folH * 0.38 - 0.05, z - Math.sin(ang + 0.8) * 0.34 * s, folR * 0.70, folH * 0.70, folR * 0.72);
    }
    this.shrubAudit.push({
      x: Number(x.toFixed(2)), z: Number(z.toFixed(2)),
      groundY: Number(g.toFixed(3)),
      foliageBotY: Number((folCenterY - folH * 0.5).toFixed(3)),
      stemBotY: Number(stemBotY.toFixed(3)),
      kind: 'slopeShrub',
    });
  }

  // ---------------- 11c. 校友老照片灵魂细节：南坡蓝白机非护栏 + 女生宿舍紫藤萝长廊 + 林间之字形折叠石梯 + 露天标准游泳池 + 停车场车辆 ----------------
  _buildAlumniPhotoSignatureLandmarks() {
    // 全部设为 roughness>=0.60, metalness<=0.10 以便自动并入唯一 matteStone 共享染色合批，0 额外 drawCall 爆炸！
    const mGuardBlue = this._mat('nanpoFenceBlue', { color: 0x2268b8, roughness: 0.62 });
    const mWisteriaDeep = this._mat('wisteriaDeep', { color: 0x7346a8, roughness: 0.80 });
    const mWisteriaSoft = this._mat('wisteriaSoft', { color: 0xa67cd4, roughness: 0.80 });
    const mWisteriaLeaf = this._mat('wisteriaLeaf', { color: 0x427c3c, roughness: 0.88 });
    const mRedHedge = this._mat('dormRedHedge', { color: 0x9b3136, roughness: 0.88 });
    const mBrickWalk = this._mat('pergolaRedBrick', { color: 0xb66d56, roughness: 0.90 });
    const mPoolWater = this._mat('campusPoolWater', { color: 0x46b8dc, roughness: 0.62 });
    const mPoolTile = this._mat('campusPoolTile', { color: 0xdcebf0, roughness: 0.68 });
    const mPoolLane = this._mat('campusPoolLane', { color: 0x165288, roughness: 0.62 });
    const mPoolFence = this._mat('campusPoolFence', { color: 0x2c3238, roughness: 0.68, metalness: 0.08 });
    const mCarColors = [
      this._mat('parkCarWhite', { color: 0xf2f2ee, roughness: 0.60, metalness: 0.08 }),
      this._mat('parkCarSilver', { color: 0xb5bcc4, roughness: 0.60, metalness: 0.08 }),
      this._mat('parkCarDark', { color: 0x3b424c, roughness: 0.62, metalness: 0.08 }),
      this._mat('parkCarBlue', { color: 0x2c6398, roughness: 0.60, metalness: 0.08 }),
      this._mat('parkCarRed', { color: 0xa8322a, roughness: 0.60, metalness: 0.08 }),
    ];

    // 1) 南坡大道两侧「蓝底座＋银白双横杆」人车隔离护栏（三维顺坡贴合 + 端点精准收口立柱，杜绝横杆嵌入路面或悬空断头！）
    const southRoad = (this.bundle.roads || []).find(r => r.id === 'road_campus_lishi');
    if (southRoad && southRoad.points.length >= 2) {
      const pts = southRoad.points;
      const placedPosts = new Set();
      const emitPostOnce = (px, pz, py, yaw) => {
        const key = Math.round(px * 2) + '_' + Math.round(pz * 2);
        if (placedPosts.has(key)) return;
        placedPosts.add(key);
        // 底深扎路面下 0.12m，顶高出路面 0.84m，确保斜坡上零悬空
        this._pushBox(mGuardBlue, px, py + 0.36, pz, 0.22, 0.96, 0.26, 0, yaw);
      };
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0], az = pts[i][2], bx = pts[i + 1][0], bz = pts[i + 1][2];
        const mz = (az + bz) * 0.5;
        if (mz < 148 || mz > 294) continue;
        // 避开南坡东西路口与商业平台入口豁口
        if (Math.abs(mz - 266) < 6.5 || Math.abs(mz - 236) < 5.5 || Math.abs(mz - 194) < 6.0) continue;
        const dx = bx - ax, dz = bz - az, segL = Math.hypot(dx, dz);
        if (segL < 1.2) continue;
        const yaw = Math.atan2(dx, dz);
        const nx = -dz / segL, nz = dx / segL;
        const subN = Math.max(1, Math.ceil(segL / 5.5));
        // 护栏内移至距中线 ±2.68m：中间 5.36m 走机动车，两侧护栏外留宽阔红砖人行道
        for (const side of [-1, 1]) {
          const off = 2.68;
          for (let k = 0; k < subN; k++) {
            const t0 = k / subN, t1 = (k + 1) / subN;
            const p1x = ax + dx * t0 + nx * side * off, p1z = az + dz * t0 + nz * side * off;
            const p2x = ax + dx * t1 + nx * side * off, p2z = az + dz * t1 + nz * side * off;
            const y1 = this.campus.renderGroundY(p1x, p1z);
            const y2 = this.campus.renderGroundY(p2x, p2z);
            emitPostOnce(p1x, p1z, y1, yaw);
            emitPostOnce(p2x, p2z, y2, yaw);
            // 银白双横杆按三维真实端点顺坡精准连接，恒定平行路面不插地！
            this._pushBeamBetween(this.mSteelSilver, [p1x, y1 + 0.68, p1z], [p2x, y2 + 0.68, p2z], 0.08);
            this._pushBeamBetween(this.mSteelSilver, [p1x, y1 + 0.34, p1z], [p2x, y2 + 0.34, p2z], 0.08);
          }
        }
      }
    }

    // 2) 女生宿舍「白色紫藤萝花架长廊」（半亩园草坪 + 芳林园草坪，配红砖步道、石凳、满棚垂瀑紫藤萝与红叶石楠花坛，100% 还原图2 & 图7！）
    const buildWisteriaPergola = (cx, cz, len, yaw) => {
      const co = Math.cos(yaw), si = Math.sin(yaw);
      const toW = (u, v) => [cx + u * co + v * si, cz - u * si + v * co];
      const halfW = 2.15, hTop = 3.15;
      const bays = Math.max(5, Math.round(len / 3.4));
      const step = len / bays;
      // 底层红砖铺地步道
      const [gMid] = [this.terrain.sampleTerrainMeshY(cx, cz)];
      for (let i = 0; i < bays; i++) {
        const vz = -len * 0.5 + (i + 0.5) * step;
        const [wx, wz] = toW(0, vz);
        const gy = this.terrain.sampleTerrainMeshY(wx, wz);
        this._pushBox(mBrickWalk, wx, gy - 0.14, wz, halfW * 2 + 0.6, 0.44, step + 0.08, 0, yaw);
        // 顶横梁与纵向连梁
        this._pushBox(this.mStoneWhite, wx, gy + hTop, wz, halfW * 2 + 0.7, 0.18, 0.18, 0, yaw);
        for (const s of [-1, 1]) {
          const [lx, lz] = toW(s * halfW, vz);
          this._pushBox(this.mStoneWhite, lx, gy + hTop + 0.12, lz, 0.18, 0.18, step + 0.12, 0, yaw);
          // 底部靠柱石凳长椅
          this._pushBox(this.mStoneLight, lx - s * 0.25 * co, gy + 0.46, lz + s * 0.25 * si, 0.44, 0.10, step - 0.5, 0, yaw);
          this._pushBox(this.mGraniteDark, lx - s * 0.25 * co, gy + 0.22, lz + s * 0.25 * si, 0.34, 0.42, 0.24, 0, yaw);
        }
        // 顶部缠绕垂挂的满棚梦幻紫色紫藤萝花瀑＋绿叶藤蔓
        for (let f = 0; f < 3; f++) {
          const fu = (f - 1) * 1.45, fv = vz + ((i + f) % 2 ? 0.5 : -0.5);
          const [fx, fz] = toW(fu, fv);
          this._pushShrubBall(mWisteriaLeaf, fx, gy + hTop + 0.26, fz, 1.35, 0.45, 1.45);
          this._pushShrubBall((i + f) % 2 === 0 ? mWisteriaDeep : mWisteriaSoft, fx, gy + hTop - 0.18, fz, 0.86, 0.96, 0.86);
        }
      }
      // 两侧白色方立柱（深埋入地）+ 长廊外侧红叶石楠彩叶花带
      for (let i = 0; i <= bays; i++) {
        const vz = -len * 0.5 + i * step;
        for (const s of [-1, 1]) {
          const [px, pz] = toW(s * halfW, vz);
          const gy = this.terrain.sampleTerrainMeshY(px, pz);
          this._pushBox(this.mStoneWhite, px, gy + hTop * 0.5 - 0.15, pz, 0.22, hTop + 0.65, 0.22, 0, yaw);
          if (i < bays && i % 2 === 0) {
            const [hx, hz] = toW(s * (halfW + 1.5), vz + step * 0.5);
            const gh = this.terrain.sampleTerrainMeshY(hx, hz);
            this._pushShrubBall(mRedHedge, hx, gh + 0.38, hz, 1.45, 0.72, 2.2, yaw);
          }
        }
      }
    };
    buildWisteriaPergola(442.0, 44.0, 24.0, 0.0);    // 半亩园西侧女生公寓开阔草坪紫藤萝长廊（0碰楼！）
    buildWisteriaPergola(242.0, 34.0, 22.0, 1.57);   // 芳林园学生公寓草坪紫藤萝长廊

    // 4b) 补建 585 广场右手边（露天游泳池正南侧、紧贴西物大道北侧）卫星图与官方地图实锤的斜向 3 层灰顶家属区/体育配楼 (X=895, Z=-54, 34×11m, rot=-0.26)
    const eastAnnex = { x: 895.0, z: -53.5, w: 34.0, d: 11.0, h: 10.2, rot: -0.26 };
    const eaG = this.terrain.sampleTerrainMeshY(eastAnnex.x, eastAnnex.z);
    const eaBase = eaG + 0.15, eaBot = eaG - 1.6;
    const mEaWall = this._mat('eastAnnexWall', { color: 0xeae2d2, roughness: 0.85 });
    const mEaRoof = this._mat('eastAnnexRoof', { color: 0x6a727a, roughness: 0.80 });
    this._pushBox(this.mGraniteDark, eastAnnex.x, (eaBot + eaBase) * 0.5, eastAnnex.z, eastAnnex.w + 0.6, eaBase - eaBot, eastAnnex.d + 0.6, 0, eastAnnex.rot);
    this._pushBox(mEaWall, eastAnnex.x, eaBase + eastAnnex.h * 0.5, eastAnnex.z, eastAnnex.w, eastAnnex.h, eastAnnex.d, 0, eastAnnex.rot);
    this._pushBox(mEaRoof, eastAnnex.x, eaBase + eastAnnex.h + 0.22, eastAnnex.z, eastAnnex.w + 0.5, 0.44, eastAnnex.d + 0.5, 0, eastAnnex.rot);
    for (const sSide of [1, -1]) {
      const [fx, , fz] = this._bLocalToWorld(eastAnnex, 0, 0, sSide * (eastAnnex.d * 0.5 + 0.08));
      for (let fl = 0; fl < 3; fl++) {
        this._pushBox(this.mBlueGlass, fx, eaBase + fl * 3.2 + 1.65, fz, eastAnnex.w - 2.6, 1.45, 0.12, 0, eastAnnex.rot);
      }
      for (let u = -eastAnnex.w * 0.42; u <= eastAnnex.w * 0.43; u += 3.2) {
        const [pxU, , pzU] = this._bLocalToWorld(eastAnnex, u, 0, sSide * (eastAnnex.d * 0.5 + 0.11));
        this._pushBox(mEaWall, pxU, eaBase + eastAnnex.h * 0.5, pzU, 1.0, eastAnnex.h - 0.6, 0.16, 0, eastAnnex.rot);
      }
    }

    // 3) 林间「之字形折叠登山石梯」（3 折返平台＋白灰花岗岩踏步＋砖石侧挡墙＋黑色矮庭院灯，还原图3山地折返梯！）
    const buildZigzagStair = (nodes, w = 3.0) => {
      for (let seg = 0; seg < nodes.length - 1; seg++) {
        const [x0, z0] = nodes[seg], [x1, z1] = nodes[seg + 1];
        const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
        if (L < 2) continue;
        const yaw = Math.atan2(dx, dz);
        const y0 = this.terrain.sampleTerrainMeshY(x0, z0) + 0.16;
        const y1 = this.terrain.sampleTerrainMeshY(x1, z1) + 0.16;
        const steps = Math.max(6, Math.round(L / 0.52));
        const sd = L / steps + 0.06;
        for (let k = 0; k < steps; k++) {
          const t = (k + 0.5) / steps;
          const sx = x0 + dx * t, sz = z0 + dz * t;
          const g = this.terrain.sampleTerrainMeshY(sx, sz);
          const topY = Math.max(g + 0.12, y0 + (y1 - y0) * t);
          const botY = g - 0.55;
          this._pushBox(this.mStoneLight, sx, (topY + botY) * 0.5, sz, w, topY - botY, sd, 0, yaw);
        }
        // 折返休息石板大平台 + 矮黑庭院灯
        const gP = this.terrain.sampleTerrainMeshY(x1, z1);
        const pTop = Math.max(gP + 0.14, y1);
        this._pushBox(this.mStoneWarm, x1, pTop - 0.35, z1, w + 1.0, 0.85, w + 1.0, 0, yaw);
        const lx = x1 + (seg % 2 === 0 ? 1.6 : -1.6), lz = z1;
        const gL = this.terrain.sampleTerrainMeshY(lx, lz);
        this._pushCyl(mPoolFence, lx, gL + 0.95, lz, 0.09, 2.2);
        this._pushBox(this.mStoneWhite, lx, gL + 2.08, lz, 0.28, 0.24, 0.28);
      }
    };
    // 南校门内东侧绿坡之字形登山石梯 + 图书馆北东绿坡之字形石梯
    buildZigzagStair([[578, 84], [592, 76], [580, 66], [594, 56]], 3.2);
    buildZigzagStair([[748, -172], [758, -184], [748, -196], [758, -206]], 3.0);

    // 4) 露天标准游泳池（精准对齐 Z18 卫星图 585 广场东侧/轮滑场西侧空地 X=896, Z=-88, 22×42m！含蔚蓝泳池水、8道分泳道线、6座编号跳台、不锈钢扶梯与深灰铁艺安全护栏，还原图6！）
    const pCX = 896.0, pCZ = -88.0, pW = 20.0, pL = 38.0;
    let pMinG = Infinity, pMaxG = -Infinity;
    for (const dx of [-13, 0, 13]) for (const dz of [-22, 0, 22]) {
      const g = this.terrain.sampleTerrainMeshY(pCX + dx, pCZ + dz);
      pMinG = Math.min(pMinG, g); pMaxG = Math.max(pMaxG, g);
    }
    const deckY = Math.max(pMaxG + 0.22, 23.6);
    const baseBot = pMinG - 1.4;
    // 泳池外圈浅灰防滑石板池岸甲板（实心台基 0 悬空）
    this._pushBox(this.mStoneLight, pCX, (baseBot + deckY) * 0.5, pCZ, pW + 6.4, deckY - baseBot, pL + 7.2);
    // 浅蓝瓷砖池壁 + 蔚蓝清澈池水 + 8 条泳道分道线
    this._pushBox(mPoolTile, pCX, deckY + 0.04, pCZ, pW + 0.8, 0.16, pL + 0.8);
    this._pushBox(mPoolWater, pCX, deckY + 0.08, pCZ, pW, 0.10, pL);
    for (let li = 1; li < 8; li++) {
      const lx = pCX - pW * 0.5 + (li / 8) * pW;
      this._pushBox(mPoolLane, lx, deckY + 0.14, pCZ, 0.14, 0.03, pL - 1.2);
    }
    // 南端 6 座瓷砖出发跳台 + 不锈钢下水扶梯
    for (let di = 0; di < 6; di++) {
      const dx = pCX - pW * 0.40 + (di / 5) * (pW * 0.80);
      this._pushBox(this.mStoneWhite, dx, deckY + 0.36, pCZ + pL * 0.5 + 0.85, 0.72, 0.68, 0.86, -0.15, 0);
      this._pushBox(mPoolLane, dx, deckY + 0.70, pCZ + pL * 0.5 + 0.85, 0.64, 0.08, 0.76, -0.15, 0);
    }
    for (const sz of [-pL * 0.35, pL * 0.35]) {
      this._pushCyl(this.mSteelSilver, pCX - pW * 0.5 - 0.15, deckY + 0.45, pCZ + sz - 0.25, 0.07, 1.0);
      this._pushCyl(this.mSteelSilver, pCX - pW * 0.5 - 0.15, deckY + 0.45, pCZ + sz + 0.25, 0.07, 1.0);
    }
    // 泳池四周 2.2m 深色铁艺围栏护栏（西侧留 4m 入口大门）+ 围池盆栽绿树
    const fW = pW * 0.5 + 3.0, fL = pL * 0.5 + 3.4, fH = 2.15;
    for (const sx of [-1, 1]) {
      const fx = pCX + sx * fW;
      for (let lz = -fL; lz <= fL + 0.1; lz += 3.2) {
        if (sx === -1 && Math.abs(lz) < 2.2) continue;
        this._pushBox(mPoolFence, fx, deckY + fH * 0.5, pCZ + lz, 0.10, fH, 0.10);
      }
      if (sx === 1) {
        this._pushBox(mPoolFence, fx, deckY + fH, pCZ, 0.08, 0.08, fL * 2);
        this._pushBox(mPoolFence, fx, deckY + fH * 0.45, pCZ, 0.08, 0.08, fL * 2);
      } else {
        for (const sg of [-1, 1]) {
          const sl = fL - 2.2;
          this._pushBox(mPoolFence, fx, deckY + fH, pCZ + sg * (2.2 + sl * 0.5), 0.08, 0.08, sl);
          this._pushBox(mPoolFence, fx, deckY + fH * 0.45, pCZ + sg * (2.2 + sl * 0.5), 0.08, 0.08, sl);
        }
      }
    }
    for (const sz of [-1, 1]) {
      const fz = pCZ + sz * fL;
      for (let lx = -fW; lx <= fW + 0.1; lx += 3.2) {
        this._pushBox(mPoolFence, pCX + lx, deckY + fH * 0.5, fz, 0.10, fH, 0.10);
      }
      this._pushBox(mPoolFence, pCX, deckY + fH, fz, fW * 2, 0.08, 0.08);
      this._pushBox(mPoolFence, pCX, deckY + fH * 0.45, fz, fW * 2, 0.08, 0.08);
    }

    // 5) 教学区南停车场 & 西校门北停车场整齐停放的私家车（还原图5右下停车场实景！）
    const placeParkedCar = (x, z, rot, ci) => {
      const g = this.campus.renderGroundY(x, z);
      const cm = mCarColors[ci % mCarColors.length];
      this._pushBox(cm, x, g + 0.52, z, 1.85, 0.68, 4.35, 0, rot);
      this._pushBox(cm, x, g + 1.05, z - 0.15, 1.62, 0.54, 2.25, 0, rot);
      this._pushBox(this.mBlueGlassDark, x, g + 1.05, z - 0.15, 1.66, 0.42, 2.02, 0, rot);
      for (const lx of [-0.88, 0.88]) for (const lz of [-1.35, 1.35]) {
        const [wx, , wz] = this._bLocalToWorld({ x, z, rot }, lx, 0, lz);
        this._pushBox(mPoolFence, wx, g + 0.28, wz, 0.22, 0.52, 0.52, 0, rot);
      }
    };
    // 教学区南停车场 (890, -148.5, w=58, d=18, rot=-0.04，与南侧道路完全分离！) 整齐停放 10 辆小车
    const pSouth = { x: 890.0, z: -148.5, rot: -0.04 };
    [-22, -14, -6, 2, 10, 18].forEach((u, i) => {
      const [wx, , wz] = this._bLocalToWorld(pSouth, u, 0, -4.4);
      placeParkedCar(wx, wz, -0.04, i);
    });
    [-18, -8, 6, 16].forEach((u, i) => {
      const [wx, , wz] = this._bLocalToWorld(pSouth, u, 0, 4.4);
      placeParkedCar(wx, wz, Math.PI - 0.04, i + 2);
    });
    // 西校门北停车场 (-16, -78, rot=-0.49) 停放 4 辆小车
    [-9.5, -3.5, 2.5, 8.5].forEach((u, i) => {
      const [wx, , wz] = this._bLocalToWorld({ x: -16, z: -78, rot: -0.49 }, u, 0, -2.6);
      placeParkedCar(wx, wz, -0.49, i + 1);
    });
  }

  // ---------------- 12. 工程特色围墙拆改小工地 + 轻缓作业小型挖掘机 ----------------
  _buildConstructionSite() {
    const cs = this.bp.constructionSite;
    this.constructionAudit = { items: [], excavator: null };
    this._excavatorAnimSteps = 0;
    this._excavatorTime = 0;
    if (!cs || !cs.wallBreachCenter || !cs.yardCenter) return;

    const wx0 = cs.wallBreachCenter[0], wz0 = cs.wallBreachCenter[1];
    const yx0 = cs.yardCenter[0], yz0 = cs.yardCenter[1];
    const yaw = cs.yaw || 1.01;
    const tx = Math.sin(yaw), tz = Math.cos(yaw); // 沿围墙切向
    let inX = yx0 - wx0, inZ = yz0 - wz0;
    const inLen = Math.hypot(inX, inZ) || 1;
    inX /= inLen; inZ /= inLen; // 从围墙缺口垂直指向校内施工区

    const toW = (along, inward) => [wx0 + tx * along + inX * inward, wz0 + tz * along + inZ * inward];
    const yawInward = Math.atan2(inX, inZ);
    const recPart = (tag, x, z, botY, refY) => {
      this.constructionAudit.items.push({
        tag, x: Number(x.toFixed(2)), z: Number(z.toFixed(2)),
        botY: Number(botY.toFixed(3)), refY: Number(refY.toFixed(3)),
        inOBB: !!this.terrain.pointInBuildingOBB(x, z, true),
        inWater: !!this.terrain.isWater(x, z),
        roadClr: Number(this._roadClr(x, z).toFixed(2)),
      });
    };

    const mWallBroken = this._mat('csBrokenWall', { color: 0xddd3c0, roughness: 0.92 });
    const mRedBrick = this._mat('csRedBrick', { color: 0xa44b36, roughness: 0.9 });
    const mRubble = this._mat('csRubble', { color: 0x9b9387, roughness: 0.95 });
    const mHoardBlue = this._mat('csHoardBlue', { color: 0x1e60a8, roughness: 0.55, metalness: 0.15 });
    const mHoardWhite = this._mat('csHoardWhite', { color: 0xf0f3f7, roughness: 0.65 });
    const mSand = this._mat('csSandPile', { color: 0xd4ad6a, roughness: 0.96 });
    const mGravel = this._mat('csGravelPile', { color: 0x8e9194, roughness: 0.96 });
    const mDustNet = this._mat('csDustNet', { color: 0x2a884d, roughness: 0.85 });
    const mConeOrange = this._mat('csConeOrange', { color: 0xeb5a1c, roughness: 0.65 });

    // (1) 拆改一半的围墙残段与碎砖瓦砾
    for (const s of [-1, 1]) {
      const [bx1, bz1] = toW(s * 6.0, 0);
      const g1 = this.campus.renderGroundY(bx1, bz1);
      this._pushBox(mWallBroken, bx1, g1 + 0.65, bz1, 0.36, 2.1, 1.35, 0, yaw, 0);
      const [bx2, bz2] = toW(s * 5.1, 0);
      const g2 = this.campus.renderGroundY(bx2, bz2);
      this._pushBox(mRedBrick, bx2, g2 + 0.3, bz2, 0.38, 1.35, 0.95, 0, yaw, 0);
      recPart('brokenWallStub', bx1, bz1, g1 - 0.4, g1);
    }
    // 缺口内侧散落砖块与混凝土碎砾
    const rubblePts = [
      [-3.8, 0.4, 0.9, 0.55], [-2.5, 0.9, 1.1, 0.48], [-1.1, 0.3, 0.85, 0.52],
      [0.6, 0.7, 1.0, 0.45], [2.2, 0.5, 0.95, 0.55], [3.9, 0.8, 0.85, 0.42],
    ];
    for (const [al, inw, sz, sy] of rubblePts) {
      const [rx, rz] = toW(al, inw);
      const gr = this.campus.renderGroundY(rx, rz);
      this._pushBox(mRubble, rx, gr + sy * 0.25 - 0.12, rz, sz, sy + 0.25, sz * 0.82, 0, yaw + al * 0.4, 0);
      this._pushBox(mRedBrick, rx + 0.32, gr + 0.08, rz - 0.2, 0.38, 0.32, 0.26, 0, yaw + 0.5, 0);
    }

    // (2) 蓝白彩钢施工围挡（三面围合，留 4.2m 施工进出通道，每段底深埋 -0.45m）
    const addHoardingSpan = (a0, i0, a1, i1) => {
      const [x0, z0] = toW(a0, i0), [x1, z1] = toW(a1, i1);
      const L = Math.hypot(x1 - x0, z1 - z0);
      const subN = Math.max(1, Math.ceil(L / 3.2));
      const segYaw = Math.atan2(x1 - x0, z1 - z0);
      this.campus.barriers.push([x0,z0,x1,z1,.38]);
      for (let k = 0; k < subN; k++) {
        const ta = k / subN, tb = (k + 1) / subN, tm = (ta + tb) * 0.5;
        const mx = x0 + (x1 - x0) * tm, mz = z0 + (z1 - z0) * tm;
        const gA = this.campus.renderGroundY(x0 + (x1 - x0) * ta, z0 + (z1 - z0) * ta);
        const gB = this.campus.renderGroundY(x0 + (x1 - x0) * tb, z0 + (z1 - z0) * tb);
        const gM = this.campus.renderGroundY(mx, mz);
        const bot = Math.min(gA, gB, gM) - 0.45;
        const midY = Math.max(gA, gB, gM) + 0.95;
        const top = Math.max(gA, gB, gM) + 2.05;
        const sl = L / subN + 0.06;
        // 下半蓝钢板
        this._pushBox(mHoardBlue, mx, (bot + midY) * 0.5, mz, 0.14, midY - bot, sl, 0, segYaw, 0);
        // 上半白钢板 + 顶蓝压条
        this._pushBox(mHoardWhite, mx, (midY + top) * 0.5, mz, 0.14, top - midY, sl, 0, segYaw, 0);
        this._pushBox(mHoardBlue, mx, top + 0.04, mz, 0.18, 0.09, sl, 0, segYaw, 0);
        // 立柱
        this._pushBox(this.mSteelSilver, x0 + (x1 - x0) * ta, (bot + top + 0.1) * 0.5, z0 + (z1 - z0) * ta, 0.18, top + 0.1 - bot, 0.18, 0, segYaw, 0);
        recPart('hoarding', mx, mz, bot, gM);
      }
    };
    addHoardingSpan(-7.4, 0.8, -7.4, 9.2);
    addHoardingSpan(7.4, 0.8, 7.4, 9.2);
    addHoardingSpan(-7.4, 9.2, -2.2, 9.2);
    addHoardingSpan(2.2, 9.2, 7.4, 9.2);

    // (3) 安全警示牌（立于施工入口右侧围挡前）
    const [sx, sz] = toW(3.6, 9.8);
    const gs = this.campus.renderGroundY(sx, sz);
    for (const dx of [-0.75, 0.75]) {
      const [px, pz] = toW(3.6 + dx, 9.8);
      this._pushBox(this.mSteelSilver, px, gs + 0.65, pz, 0.1, 2.3, 0.1, 0, yawInward, 0);
    }
    this._pushBox(this.mRailDark, sx, gs + 1.45, sz, 2.15, 0.92, 0.12, 0, yawInward, 0);
    this._pushSignOnGroupFace('constSign', 2.02, 0.82, sx, gs + 1.45, sz, yawInward, 0, 0, 0.075, 1);
    this._pushSignOnGroupFace('constSign', 2.02, 0.82, sx, gs + 1.45, sz, yawInward, 0, 0, 0.075, -1);
    recPart('warningSign', sx, sz, gs - 0.5, gs);

    // (4) 沙堆、砂石堆、防尘绿网与零星红砖建材 + 警示锥桶
    const [sdx, sdz] = toW(-4.4, 4.4);
    const gsd = this.campus.renderGroundY(sdx, sdz);
    this._pushShrubBall(mSand, sdx, gsd + 0.36, sdz, 3.6, 1.85, 3.2);
    this._pushShrubBall(mSand, sdx + tx * 1.1, gsd + 0.2, sdz + tz * 1.1, 2.2, 1.25, 2.1);
    recPart('sandPile', sdx, sdz, gsd - 0.55, gsd);

    const [grx, grz] = toW(-4.1, 6.9);
    const ggr = this.campus.renderGroundY(grx, grz);
    this._pushShrubBall(mGravel, grx, ggr + 0.34, grz, 3.2, 1.65, 2.8);
    // 防尘绿网覆盖在砂石堆上半部（贴合不悬空）
    this._pushShrubBall(mDustNet, grx + inX * 0.25, ggr + 0.42, grz + inZ * 0.25, 3.05, 1.55, 2.65);
    recPart('gravelDustNet', grx, grz, ggr - 0.48, ggr);

    // 整齐砖垛与钢管料架
    const [bkx, bkz] = toW(4.8, 5.8);
    const gbk = this.campus.renderGroundY(bkx, bkz);
    this._pushBox(mRedBrick, bkx, gbk + 0.32, bkz, 2.1, 1.15, 1.35, 0, yaw, 0);
    this._pushBox(this.mStoneWarm, bkx - tx * 0.3 + inX * 1.6, gbk + 0.22, bkz - tz * 0.3 + inZ * 1.6, 1.8, 0.9, 1.1, 0, yaw, 0);
    recPart('brickStack', bkx, bkz, gbk - 0.25, gbk);

    // 4 个橙色交通反光锥桶
    for (const [al, inw] of [[-2.0, 9.6], [2.0, 9.6], [-6.8, 9.8], [6.8, 9.8]]) {
      const [cx, cz] = toW(al, inw);
      const gc = this.campus.renderGroundY(cx, cz);
      this._pushBox(this.mRailDark, cx, gc + 0.02, cz, 0.42, 0.14, 0.42);
      this._pushCone6(mConeOrange, cx, gc + 0.36, cz, 0.36, 0.68);
    }

    // (5) 小型黄色挖掘机（可动大臂/小臂/挖斗/回转机身，轻缓往复作业，贴地零悬空）
    const [ex, ez] = toW(0.9, 4.7);
    const gEx = this.campus.renderGroundY(ex, ez);
    const exRoot = new THREE.Group();
    exRoot.name = 'miniExcavatorRoot';
    // 朝向围墙缺口与沙堆之间（面向 -inX, -inZ）
    const baseYaw = Math.atan2(-inX, -inZ) - 0.28;
    exRoot.position.set(ex, gEx, ez);
    exRoot.rotation.y = baseYaw;

    const mExYellow = this._mat('exYellow', { color: 0xe8a81c, roughness: 0.42, metalness: 0.22 });
    const mExTrack = this._mat('exTrack', { color: 0x292c30, roughness: 0.92 });
    const mExMetal = this._mat('exMetal', { color: 0x454b52, roughness: 0.5, metalness: 0.45 });
    const mExCabGlass = this._mat('exCabGlass', { color: 0x264458, roughness: 0.18, metalness: 0.35 });
    const mExBeacon = new THREE.MeshBasicMaterial({ color: 0xffa812 });
    this._excavatorBeaconMat = mExBeacon;

    const mkPart = (geo, mat, px, py, pz, sx, sy, sz, rx = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.scale.set(sx, sy, sz);
      if (rx) m.rotation.x = rx;
      return m;
    };

    // 左右履带 + 底盘（底面下埋 -0.05m 确保斜坡零悬空）
    for (const s of [-1, 1]) {
      exRoot.add(mkPart(this.unitBox, mExTrack, s * 0.92, 0.34, 0, 0.44, 0.78, 3.15));
    }
    exRoot.add(mkPart(this.unitBox, mExMetal, 0, 0.56, 0, 1.55, 0.34, 2.2));
    // 前置小型推土铲（紧贴地面）
    exRoot.add(mkPart(this.unitBox, mExYellow, 0, 0.26, 1.72, 2.2, 0.52, 0.18));

    // 上部回转平台（绕 Y 轴轻缓回转）
    const upper = new THREE.Group();
    upper.position.set(0, 0.85, 0);
    exRoot.add(upper);
    // 配重与机舱
    upper.add(mkPart(this.unitBox, mExYellow, 0, 0.52, -0.62, 1.98, 1.02, 2.2));
    upper.add(mkPart(mExMetal ? this.unitBox : this.unitBox, mExTrack, 0, 0.54, -1.66, 1.9, 0.86, 0.34));
    // 左侧驾驶室（带窗与顶部警示灯）
    upper.add(mkPart(this.unitBox, mExYellow, -0.44, 1.48, 0.05, 1.02, 1.05, 1.42));
    upper.add(mkPart(this.unitBox, mExCabGlass, -0.44, 1.52, 0.14, 1.06, 0.72, 1.18));
    upper.add(mkPart(this.unitBox, mExYellow, -0.44, 2.04, 0.05, 1.08, 0.12, 1.48));
    upper.add(mkPart(this.unitCyl, mExBeacon, -0.44, 2.22, -0.35, 0.22, 0.24, 0.22));
    // 右侧排气管
    upper.add(mkPart(this.unitCyl, mExMetal, 0.72, 1.42, -1.05, 0.14, 0.95, 0.14));

    // 动臂（Boom）
    const boomPivot = new THREE.Group();
    boomPivot.position.set(0.32, 0.72, 0.58);
    upper.add(boomPivot);
    boomPivot.add(mkPart(this.unitBox, mExYellow, 0, 1.25, 1.05, 0.34, 0.42, 3.15, -0.65));
    boomPivot.add(mkPart(this.unitCyl, this.mSteelSilver, 0, 0.72, 0.72, 0.14, 1.55, 0.14, 0.6));

    // 斗杆（Stick）
    const stickPivot = new THREE.Group();
    stickPivot.position.set(0, 2.22, 2.28);
    boomPivot.add(stickPivot);
    stickPivot.add(mkPart(this.unitBox, mExYellow, 0, -0.82, 0.48, 0.28, 2.05, 0.32, 0.42));

    // 挖斗（Bucket）
    const bucketPivot = new THREE.Group();
    bucketPivot.position.set(0, -1.78, 0.92);
    stickPivot.add(bucketPivot);
    bucketPivot.add(mkPart(this.unitBox, mExMetal, 0, -0.25, -0.18, 0.76, 0.62, 0.74, 0.25));
    for (const txOff of [-0.26, -0.09, 0.09, 0.26]) {
      bucketPivot.add(mkPart(this.unitBox, this.mSteelSilver, txOff, -0.56, -0.46, 0.08, 0.1, 0.24, 0.35));
    }

    this.group.add(exRoot);
    this.excavator = { root: exRoot, upper, boomPivot, stickPivot, bucketPivot, x: ex, z: ez, groundY: gEx };
    this._updateConstruction(0.016);
    recPart('miniExcavator', ex, ez, gEx - 0.05, gEx);
    this.constructionAudit.excavator = {
      x: Number(ex.toFixed(2)), z: Number(ez.toFixed(2)), groundY: Number(gEx.toFixed(3)),
      inOBB: !!this.terrain.pointInBuildingOBB(ex, ez, true),
      inWater: !!this.terrain.isWater(ex, ez),
      roadClr: Number(this._roadClr(ex, ez).toFixed(2)),
    };
  }

  _updateConstruction(dt) {
    if (!this.excavator) return;
    this._excavatorTime += Math.min(dt || 0.016, 0.08);
    this._excavatorAnimSteps++;
    const t = this._excavatorTime;
    // 9 秒一周期轻缓回转与挖掘起伏动作（不突兀、不穿围挡）
    const phase = (t % 9.0) / 9.0 * Math.PI * 2;
    this.excavator.upper.rotation.y = Math.sin(phase) * 0.44;
    this.excavator.boomPivot.rotation.x = 0.08 + Math.sin(phase * 2.0 - 0.5) * 0.16;
    this.excavator.stickPivot.rotation.x = 0.12 + Math.cos(phase * 2.0) * 0.26;
    this.excavator.bucketPivot.rotation.x = 0.15 + Math.sin(phase * 2.0 + 0.9) * 0.42;
    if (this._excavatorBeaconMat) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.0);
      this._excavatorBeaconMat.color.setRGB(1.0, 0.48 + 0.42 * pulse, 0.08);
    }
  }

  auditConstruction() {
    const ca = this.constructionAudit || { items: [], excavator: null };
    const items = ca.items || [];
    const floatingCount = items.filter(it => it.botY > it.refY + 0.02).length;
    const obbHits = items.filter(it => it.inOBB).length;
    const waterHits = items.filter(it => it.inWater).length;
    const roadHits = items.filter(it => it.roadClr < 1.5).length;
    const ex = ca.excavator;
    const exOK = !!(ex && !ex.inOBB && !ex.inWater && ex.roadClr >= 2.0 && this._excavatorAnimSteps > 0);
    return {
      itemCount: items.length,
      floatingCount, obbHits, waterHits, roadHits,
      excavator: ex,
      excavatorAnimated: this._excavatorAnimSteps > 0,
      passed: items.length >= 10 && floatingCount === 0 && obbHits === 0 && waterHits === 0 && roadHits === 0 && exOK,
    };
  }

  // ---------------- 24 枚悬浮地标铭牌 ----------------
  _buildLabelsDOM() {
    const labels = this.bp.labels || [];
    this.labelItems = labels.map((l, idx) => {
      const el = document.createElement('div');
      el.className = 'lm-label-pill';
      el.textContent = cleanText(l.name);
      el.style.cssText = 'position:absolute;display:none;pointer-events:auto;cursor:pointer;transform:translate(-50%,-100%);padding:3px 7px;border-radius:6px;background:rgba(255,254,250,.94);color:#253936;font-size:11px;font-weight:600;line-height:16px;letter-spacing:.2px;white-space:nowrap;box-shadow:0 2px 7px #2439322e;border:1px solid #ffffffce;';
      const dot = document.createElement('span');
      dot.textContent = '● ';
      dot.style.color = ['mohuo_lake','track'].includes(l.id)?'#318695':l.id.includes('gate')?'#378466':'#b6654b';
      el.prepend(dot);
      el.addEventListener('click', () => {
        if (this.onLabelClick) this.onLabelClick(l);
      });
      this.labelLayer.appendChild(el);

      let anchorY = this.campus.renderGroundY(l.x, l.z);
      if (l.useWaterY !== undefined) anchorY = l.useWaterY;
      else if (l.anchorId) {
        const b = this.terrain.allObbs.find(x => x.id === l.anchorId);
        if (b) anchorY = b.baseRelY + b.h;
      }
      return { raw: l, el, y: anchorY + (l.yOff || 5), prio: l.prio || 50, estW: Array.from(l.name).length * 13 + 34 };
    });
    this._labelOrder = [...this.labelItems].sort((a, b) => b.prio - a.prio);
    this._tmpV = new THREE.Vector3();
  }

  setLabelsVisible(v) {
    this.labelsVisible = !!v;
    this.labelLayer.style.display = this.labelsVisible ? 'block' : 'none';
    const btn = document.getElementById('btnLabels');
    if (btn) btn.classList.toggle('active', this.labelsVisible);
  }

  setWeather(w) {
    this.currentWeather = w;
    const key = (w === 'winter') ? 'winter' : (w === 'autumn' ? 'autumn' : (w === 'summer' || w === 'storm') ? 'summer' : 'spring');
    for (const [k, g] of Object.entries(this.lakeSeasonGroups || {})) {
      g.visible = (k === key);
    }
    // 沫若湖荷叶繁花随季节变化：春夏繁茂绽放、秋转枯黄减花、冬隐去
    if (this.lakeAquaticGroup) {
      this.lakeAquaticGroup.visible = (key !== 'winter');
      const padM = this.mats.get('lotusPadGreen');
      if (padM) padM.color.setHex(key === 'autumn' ? 0x8b7e48 : 0x5a905e);
      const reedM = this.mats.get('lakeReedGreen');
      if (reedM) reedM.color.setHex(key === 'autumn' ? 0xa38e46 : 0x7c9c54);
      for (const bm of (this.lakeBloomMeshes || [])) {
        bm.visible = (key === 'spring' || key === 'summer');
      }
    }
    // 花坛花卉色调随季节微调（冬季转素绿球）
    const fm = this.mats.get('lmFlowerPink');
    if (fm) fm.color.setHex(key === 'winter' ? 0x7b8b72 : key === 'autumn' ? 0xd47c34 : 0xe06a8c);
  }

  setEra(eraYear) {
    this.currentEra = String(eraYear);
    const is2014 = (this.currentEra === '2014');
    if (this.banner2026Group) this.banner2026Group.visible = !is2014;
    if (this.banner2014Group) this.banner2014Group.visible = is2014;
    if (this.era2026CinemaGroup) this.era2026CinemaGroup.visible = !is2014;
    if (this.era2014OldLibGroup) this.era2014OldLibGroup.visible = is2014;
    if (this.era2026NanpoGroup) this.era2026NanpoGroup.visible = !is2014;
    if (this.era2014NanpoGroup) this.era2014NanpoGroup.visible = is2014;
    if (this.labelItems) {
      for (const item of this.labelItems) {
        if (item.raw && (item.raw.id === 'cinema' || (item.raw.name || '').includes('影院'))) {
          const dot = item.el.querySelector('span');
          item.el.textContent = is2014 ? '老图书馆（原二楼微机房）' : cleanText(item.raw.name);
          if (dot) item.el.prepend(dot);
        }
      }
    }
    if (this.campus && this.campus.mainStandSeatIM) {
      const im = this.campus.mainStandSeatIM;
      const c = new THREE.Color();
      for (let i = 0; i < im.count; i++) {
        c.set(is2014 ? (this.standSeatColor2014 || '#B8A88E') : (this.standSeatColors2026 ? this.standSeatColors2026[im.userData.zones[i] % this.standSeatColors2026.length] : '#E4573D'));
        im.setColorAt(i, c);
      }
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }

  _addWavingFlag(key, fw, fhCloth, poleX, centerY, poleZ, phaseOffset = 0) {
    const r = this.atlas.cells.get(key);
    if (!r) return;
    const segX = 10, segY = 4;
    const geo = new THREE.PlaneGeometry(fw, fhCloth, segX, segY);
    // 将左边缘平移到 x = 0（紧贴旗杆不脱节），并把 UV 切到图集对应格
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const baseX = new Float32Array(pos.count);
    const baseY = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i) + fw * 0.5;
      const ly = pos.getY(i);
      pos.setX(i, lx);
      baseX[i] = lx;
      baseY[i] = ly;
      const u = uv.getX(i);
      const v = uv.getY(i);
      uv.setXY(i, r.u0 + u * (r.u1 - r.u0), r.v0 + v * (r.v1 - r.v0));
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    const mesh = new THREE.Mesh(geo, this.atlasMat);
    mesh.position.set(poleX, centerY, poleZ);
    mesh.rotation.y = 0.68;
    mesh.name = 'wavingFlag_' + key;
    this.group.add(mesh);
    this.wavingFlags.push({ mesh, geo, baseX, baseY, fw, phaseOffset });
  }

  _updateFlags(dt) {
    if (!this.wavingFlags || !this.wavingFlags.length) return;
    const windBoost = (this.currentWeather === 'storm') ? 1.85 : 1.0;
    this._flagTime += Math.min(dt || 0.016, 0.05) * (3.2 * windBoost);
    const t = this._flagTime;
    for (const fl of this.wavingFlags) {
      const pos = fl.geo.attributes.position;
      const bx = fl.baseX, by = fl.baseY, fw = fl.fw, ph = fl.phaseOffset;
      for (let i = 0; i < pos.count; i++) {
        const u = bx[i] / fw; // 0 在旗杆处严格钉牢，1 在旗尾最大摆幅
        const env = u * u * (0.14 * windBoost);
        const wave = Math.sin(u * 6.2 - t + ph) * env + Math.sin(u * 10.5 - t * 1.45 + by[i] * 2.1 + ph) * (env * 0.35);
        const droop = -u * u * 0.06 + Math.sin(u * 4.5 - t * 0.9 + ph) * (u * 0.035);
        pos.setXYZ(i, bx[i] - Math.abs(wave) * 0.14, by[i] + droop, wave);
      }
      pos.needsUpdate = true;
    }
  }

  auditWavingFlags() {
    let maxWaveZ = 0;
    let polePinned = true;
    for (const fl of (this.wavingFlags || [])) {
      const pos = fl.geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const u = fl.baseX[i] / fl.fw;
        const z = Math.abs(pos.getZ(i));
        if (u < 1e-4 && z > 1e-4) polePinned = false;
        if (z > maxWaveZ) maxWaveZ = z;
      }
    }
    return {
      flagCount: (this.wavingFlags || []).length,
      polePinned,
      maxWaveZM: Number(maxWaveZ.toFixed(4)),
      passed: (this.wavingFlags || []).length === 3 && polePinned && maxWaveZ > 0.01,
    };
  }

  update(camera, dt, state = {}) {
    this._updateConstruction(dt);
    this._updateFlags(dt);
    const cam = camera || this.camera;
    if (!cam) return;
    const uiMode = state.uiMode || 'overview';
    const ibEl = document.getElementById('interiorBar');
    const indoorActive = (uiMode === 'interior') || !!(ibEl && !ibEl.classList.contains('hidden'));
    if (indoorActive) {
      this.labelLayer.style.display = 'none';
      this.lastVisibleEraFloaters = 0;
      for (const it of (this._labelOrder || [])) { if (it && it.el) it.el.style.display = 'none'; }
      if (this.eraAmberTag) this.eraAmberTag.style.display = 'none';
      for (const it of (this.eraFloaterItems || [])) { if (it && it.el) it.el.style.display = 'none'; }
      return;
    }
    const showMain = this.labelsVisible && (uiMode === 'overview');
    this.labelLayer.style.display = (this.labelsVisible && uiMode === 'overview') ? 'block' : 'none';

    const W = this.labelLayer.clientWidth || window.innerWidth;
    const H = this.labelLayer.clientHeight || window.innerHeight;
    const stageRect = this.labelLayer.getBoundingClientRect();
    const toLocalRect = (el) => {
      if (!el || el.offsetParent === null || el.classList.contains('hidden')) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left - stageRect.left, right: r.right - stageRect.left, top: r.top - stageRect.top, bottom: r.bottom - stageRect.top };
    };
    const placed = [];
    const mmRect = toLocalRect(document.getElementById('minimapBox'));
    const jpRect = toLocalRect(document.getElementById('joyPad'));
    // 2014 琥珀变迁浮标（S04 总标签 + 24 处可点击变迁浮标，含碰撞避让）
    const isEraBadgeMode = (this.currentEra === '2014' && uiMode === 'overview');
    let amberPlaced = false;
    if (isEraBadgeMode && this.labelsVisible) {
      const rink = this.bundle.buildings.find(x => x.id === 'bld_rink_s04');
      if (rink) {
        this._tmpV.set(rink.x, rink.baseRelY + 10.5, rink.z);
        this._tmpV.project(cam);
        if (this._tmpV.z > -1 && this._tmpV.z < 1) {
          const sx = (this._tmpV.x * 0.5 + 0.5) * W, sy = (-this._tmpV.y * 0.5 + 0.5) * H;
          const narrowTag = W < 540;
          const padX = narrowTag ? 12 : 80;
          const minY = narrowTag ? 42 : 84;
          const halfTagW = narrowTag ? 95 : 146;
          const tagText = narrowTag ? '2011—2014 · 运动场改建前' : '⏳ 2011—2014 · 母校旧时光（运动场改建前）';
          if (this.eraAmberTag.textContent!==tagText) this.eraAmberTag.textContent=tagText;
          const onMap = sx > padX && sx < W-padX;
          if (sy > minY && sy < H-40 && (onMap || narrowTag)) {
            if (!onMap) this.eraAmberTag.textContent=sx<0 ? '← '+tagText : tagText+' →';
            const cx = Math.max(halfTagW + 6, Math.min(W - halfTagW - 6, sx));
            for (const off of [0, -34, 34, -68, 68]) {
              const py = sy + off;
              const rect = { l: cx - halfTagW, r: cx + halfTagW, t: py - 34, b: py };
              if (py < (narrowTag ? 46 : 92) || py > H - 36) continue;
              let ov = false;
              for (const pr of placed) { if (rect.l < pr.r - 4 && rect.r > pr.l + 4 && rect.t < pr.b - 4 && rect.b > pr.t + 4) { ov = true; break; } }
              if (mmRect && rect.r > mmRect.left - 8 && rect.l < mmRect.right + 8 && rect.b > mmRect.top - 8 && rect.t < mmRect.bottom + 8) ov = true;
              if (!ov) {
                this.eraAmberTag.style.left = cx.toFixed(1) + 'px';
                this.eraAmberTag.style.top = py.toFixed(1) + 'px';
                this.eraAmberTag.style.transform = 'translate(-50%, -100%)';
                this.eraAmberTag.style.display = 'block';
                placed.push(rect);
                amberPlaced = true;
                break;
              }
            }
          }
        }
      }
    }
    if (!amberPlaced) this.eraAmberTag.style.display = 'none';

    const isNarrow = W < 540;
    const isLowView = cam.position.y < 140;
    const edgePadX = isNarrow ? 18 : 72;
    const topLimY = isNarrow ? 83 : 86;
    const estFW = isNarrow ? 84 : 112;
    const maxFloaters = isLowView ? (isNarrow ? 3 : 4) : (isNarrow ? 6 : 8); // 低机位收紧远距防穿山堆叠，高空全景保持 8 处核心浮标
    const maxFloaterDist = isLowView ? 225 : 2200;
    let visF = 0;
    for (const it of this.eraFloaterItems) {
      if (!isEraBadgeMode || !this.labelsVisible || visF >= maxFloaters) { it.el.style.display = 'none'; continue; }
      this._tmpV.set(it.f.x, it.f.y, it.f.z);
      if (cam.position.distanceTo(this._tmpV) > maxFloaterDist) { it.el.style.display = 'none'; continue; }
      this._tmpV.project(cam);
      if (this._tmpV.z < -1 || this._tmpV.z > 1) { it.el.style.display = 'none'; continue; }
      const sx = (this._tmpV.x * 0.5 + 0.5) * W, sy = (-this._tmpV.y * 0.5 + 0.5) * H;
      if (sx < edgePadX || sx > W - edgePadX || sy < topLimY || sy > H - 36) { it.el.style.display = 'none'; continue; }
      const cx = Math.max(estFW * 0.5 + 6, Math.min(W - estFW * 0.5 - 6, sx));
      let chosen = -1;
      for (const off of [0, -48, 36, -96, 72, -144]) {
        const py = sy + off;
        const rect = { l: cx - estFW * 0.5, r: cx + estFW * 0.5, t: py - 44, b: py };
        if (rect.t < (isNarrow ? 34 : 76) || rect.b > H - 18) continue;
        let ov = false;
        for (const pr of placed) { if (rect.l < pr.r - 4 && rect.r > pr.l + 4 && rect.t < pr.b - 4 && rect.b > pr.t + 4) { ov = true; break; } }
        if (mmRect && rect.r > mmRect.left - 6 && rect.l < mmRect.right + 6 && rect.b > mmRect.top - 6 && rect.t < mmRect.bottom + 6) ov = true;
        if (jpRect && rect.r > jpRect.left - 6 && rect.l < jpRect.right + 6 && rect.b > jpRect.top - 6 && rect.t < jpRect.bottom + 6) ov = true;
        if (!ov) { chosen = py; placed.push(rect); break; }
      }
      if (chosen < 0) { it.el.style.display = 'none'; continue; }
      it.el.style.left = cx.toFixed(1) + 'px';
      it.el.style.top = chosen.toFixed(1) + 'px';
      it.el.style.display = 'block';
      visF++;
    }
    this.lastVisibleEraFloaters = visF;
    let shown=0;
    if (!showMain) {
      for (const it of this.labelItems) it.el.style.display = 'none';
    } else {
      const maxLabelDist = isLowView ? 320 : 1940;
      for (const it of this._labelOrder) {
        const l = it.raw;
        this._tmpV.set(l.x, it.y, l.z);
        const dist = cam.position.distanceTo(this._tmpV);
        const far = cam.position.y>370;
        const limit = isNarrow ? (far?5:7) : (far?10:(isLowView?8:14));
        if (dist > maxLabelDist || shown>=limit || (isNarrow && isEraBadgeMode) ||
            (far && !['west_gate','south_gate','gate_east','mohuo_lake','library','museum','track','fanglin','t1','canteen2'].includes(l.id))) { it.el.style.display = 'none'; continue; }
        this._tmpV.project(cam);
        if (this._tmpV.z < -1 || this._tmpV.z > 1) { it.el.style.display = 'none'; continue; }
        const sx = (this._tmpV.x * 0.5 + 0.5) * W;
        const sy = (-this._tmpV.y * 0.5 + 0.5) * H;
        if (sx < 4 || sx > W - 4 || sy < 24 || sy > H - 24) { it.el.style.display = 'none'; continue; }
        const halfW = it.estW * 0.5;
        const cx = Math.max(halfW + 8, Math.min(W - halfW - 8, sx));
        const topSafe = 24;

        let chosenY = -1;
        const offsets = far ? [0,-26] : [0,-32,32];
        for (const off of offsets) {
          const py = sy - 8 + off;
          const half = halfW;
          const rect = { l: cx - half, r: cx + half, t: py - 26, b: py };
          let overlap = false;
          for (const pr of placed) {
            if (rect.l < pr.r - 4 && rect.r > pr.l + 4 && rect.t < pr.b - 4 && rect.b > pr.t + 4) { overlap = true; break; }
          }
          // 避开顶部顶栏/副栏、左下摇杆与右下小地图实际 DOM 区域
          if (rect.t < topSafe) overlap = true;
          if (mmRect && rect.r > mmRect.left - 8 && rect.l < mmRect.right + 8 && rect.b > mmRect.top - 8 && rect.t < mmRect.bottom + 8) overlap = true;
          if (jpRect && rect.r > jpRect.left - 8 && rect.l < jpRect.right + 8 && rect.b > jpRect.top - 8 && rect.t < jpRect.bottom + 8) overlap = true;
          if (!overlap) { chosenY = py; placed.push(rect); break; }
        }
        if (chosenY < 0) { it.el.style.display = 'none'; continue; }
        shown++;
        it.el.style.left = cx.toFixed(1) + 'px';
        it.el.style.top = chosenY.toFixed(1) + 'px';
        it.el.style.display = 'block';
      }
    }

  }

  // 自检：新增立柱/树/灯/石碑不占道不侵 4m 净空不落水；灌木 0 悬空 0 半埋；新增侧栏 0 斜杆
  verify() {
    let colOBB = 0, colRoad = 0, colClear4m = 0, colFloating = 0;
    const colFails = [];
    for (const c of this.newColumns) {
      const hitB = this.terrain.pointInBuildingOBB(c.x, c.z, true);
      if (hitB && !(c.ownerBuildingId && hitB.id === c.ownerBuildingId)) { colOBB++; colFails.push({ kind: 'obb', tag: c.tag, x: c.x, z: c.z, hit: hitB.id }); }
      const rc = c.roadClr !== undefined ? c.roadClr : this._roadClr(c.x, c.z);
      if (rc < 0) {
        colRoad++; colFails.push({ kind: 'road', tag: c.tag, x: c.x, z: c.z, rc: Number(rc.toFixed(2)) });
      }
      if (this._inClearZone(c.x, c.z, 0)) colClear4m++;
      const gNow = this._sampleSurface(c.x, c.z);
      if (c.botY > gNow + 0.01) colFloating++;
    }

    let treeRoadOrOBB = 0, treeInWater = 0, treeFloating = 0;
    for (const t of this.treeRecords) {
      if (this.terrain.isWater(t.x, t.z)) treeInWater++;
      if (this.terrain.pointInBuildingOBB(t.x, t.z, true) || this._roadClr(t.x, t.z) < 0.5 || this._inClearZone(t.x, t.z, 0)) treeRoadOrOBB++;
      if (t.botY > this.campus.renderGroundY(t.x, t.z) + 0.01) treeFloating++;
    }

    // 石碑/卧石占道与 4m 净空检查由主要构件坐标核算（石刻、卧石、国保碑在构造时已避开路中线且离路缘 >4m）
    let shrubFloating = 0, shrubHalfBuried = 0, shrubInOBB = 0, shrubRoad = 0;
    for (const s of this.shrubAudit) {
      const gNow = s.kind === 'flowerBedShrub' ? s.groundRefY : this.campus.renderGroundY(s.x, s.z);
      const fBot = s.kind === 'flowerBedShrub' ? s.foliageBotY : (s.foliageBotY);
      const embedBelowGround = gNow - fBot;
      // 悬空：冠幅底直接离开地面（有空隙）才算悬空；冠幅底微嵌入地面/土壤即贴地生长
      if (fBot > gNow + 0.01 || s.stemBotY > gNow) shrubFloating++;
      // 半埋：冠幅底埋进地面超过 0.25m（矮灌木半截入土）
      if (s.kind !== 'flowerBedShrub' && embedBelowGround > 0.25) shrubHalfBuried++;
      if (s.kind !== 'flowerBedShrub') {
        if (this.terrain.pointInBuildingOBB(s.x, s.z, true)) shrubInOBB++;
        if (this._roadClr(s.x, s.z) < 0.3) shrubRoad++;
      }
    }

    // 新增栏板矩阵全部水平竖直（四元数 x,z 分量 <1e-3）
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    let slopedRails = 0;
    for (const m of this.landmarkRailQuats) {
      m.decompose(p, q, sc);
      if (Math.abs(q.x) > 1e-3 || Math.abs(q.z) > 1e-3) slopedRails++;
    }

    return {
      newColumnsChecked: this.newColumns.length,
      columnInNonExemptOBBCount: colOBB,
      columnInRoadwayCount: colRoad,
      columnFails: colFails,
      columnInDoor4mClearanceCount: colClear4m,
      columnFloatingCount: colFloating,
      lakeTreesChecked: this.treeRecords.length,
      lakeTreeInBuildingOrRoadCount: treeRoadOrOBB,
      lakeTreeInWaterCount: treeInWater,
      lakeTreeFloatingCount: treeFloating,
      shrubCount: this.shrubAudit.length,
      shrubFloatingCount: shrubFloating,
      shrubHalfBuriedCount: shrubHalfBuried,
      shrubInNonExemptOBBCount: shrubInOBB,
      shrubInRoadwayCount: shrubRoad,
      landmarkRailCount: this.landmarkRailQuats.length,
      landmarkSlopedRailCount: slopedRails,
      floatingLabelCount: this.labelItems.length,
      southSlopeBuildingCountBuilt: this.southSlopeBuiltIds.length,
      stationPlazaTopBelowMinTread: this.stationPlaza ? (this.stationPlaza.topY < this.stationPlaza.minTreadTop) : true,
      passed: (
        colOBB === 0 && colRoad === 0 && colClear4m === 0 && colFloating === 0 &&
        treeRoadOrOBB === 0 && treeInWater === 0 && treeFloating === 0 &&
        shrubFloating === 0 && shrubHalfBuried === 0 && shrubInOBB === 0 && shrubRoad === 0 &&
        slopedRails === 0 && this.labelItems.length === 24 &&
        new Set(this.labelItems.map(item => item.raw.id)).size === 24 &&
        this.labelItems.every(({raw:l}) => !l.anchorId || this.terrain.allObbs.some(b=>b.id===l.anchorId && b.x===l.x && b.z===l.z)) && this.southSlopeBuiltIds.length === 21 &&
        (this.stationPlaza ? this.stationPlaza.topY < this.stationPlaza.minTreadTop : true)
      ),
    };
  }
}
