// 统一照片解析与全站索引模块（v43）
// 保持原始归档 campus_web_bundle.json / goldmine_merged.json 只读不动，统一合并纠错表并驱动影集、灯箱、对照、年代浮标、返校手记、室内引用与 3D 双向联动。
import { cleanText } from './text_utils.js?v=45';

const RELATION_LABELS = {
  building_confirmed: '建筑已核',
  region: '片区定位',
  theme: '主题记忆',
  pending: '建筑待核',
};

const CAT_LABELS = {
  old_era: '老时光珍藏',
  nature: '山水园林',
  sport: '运动青春',
  teach: '教学科研',
  south: '南坡记忆',
  museum: '核工业记忆',
  life: '校园生活',
  dorm: '宿舍岁月',
  lib: '图书馆',
  gate: '校门印记',
  surroundings: '校园周边',
};

function computeUnifiedEra(rawYear, rawEra, overrideEra) {
  if (overrideEra) return overrideEra;
  const s = String(rawYear || '').trim();
  if (!s || s === 'undated' || /级$/.test(s)) return 'undated';
  const m = s.match(/(19\d{2}|20\d{2})/);
  if (m) {
    const y = Number(m[1]);
    if (y < 2000) return 'before_2000';
    if (y <= 2009) return '2000_2009';
    if (y <= 2014) return '2011_2014';
    if (y <= 2019) return '2015_2019';
    return '2020_2026';
  }
  if (/^2000s$/i.test(s) || rawEra === '2000_2009') return '2000_2009';
  if (rawEra === '2011_2014') return '2011_2014';
  if (rawEra === '2015_2019' || rawEra === '2010_2019') return '2015_2019';
  if (rawEra === '2020_2026') return '2020_2026';
  return 'undated';
}

export function stripRedundantYear(title, yearStr) {
  let s = cleanText(title || '校园记忆').trim();
  const yMatch = String(yearStr || '').match(/(19\d{2}|20\d{2})/);
  if (yMatch) {
    const y = yMatch[1];
    // 去掉开头重复的 “2019年 / 2019 年 · / 2019 ”
    const leadRe = new RegExp(`^${y}\\s*年?\\s*[·\\-—:：\\s]*`);
    if (leadRe.test(s) && s.replace(leadRe, '').trim().length >= 2) {
      s = s.replace(leadRe, '').trim();
    }
    // 去掉末尾括号中的同年份（含像素后缀如（2022，2436px）或（2019-09））
    const trailRe = new RegExp(`[（(]\\s*${y}(?:[-./年]\\d{1,2})?(?:[，,\\s]*\\d+px)?\\s*[）)]\\s*$`);
    if (trailRe.test(s) && s.replace(trailRe, '').trim().length >= 2) {
      s = s.replace(trailRe, '').trim();
    }
  }
  // 顺手清理残留的像素标注如 “，2436px”
  s = s.replace(/[，,]\s*\d{3,4}px(?=[）)])/g, '').trim();
  return s || cleanText(title || '校园记忆');
}

export class PhotoIndex {
  constructor(opts = {}) {
    const {
      bundle,
      goldmineData,
      photoErrata,
      auditOverrides,
      photoBase,
      thumbBase,
      goldminePhotoBase,
      goldmineThumbBase,
      assetVersion = 'v=43',
    } = opts;

    this.bundle = bundle || { photos: [], buildings: [], content: {} };
    this.goldmineData = goldmineData || { photos: [], verifiedEvents: [] };
    this.errata = photoErrata || { hide: [], retitle: {}, rebid: {}, featuredOrder: [], comparePairOverrides: {}, extraCompare: [] };
    this.overrides = auditOverrides || { regions: {}, verifiedCameras: {}, searchAliases: {}, photoOverrides: {}, eraMarkerOverrides: {}, compareOverrides: {} };
    this.photoBase = photoBase || './assets/photos/';
    this.thumbBase = thumbBase || './assets/web_ready_assets/thumbs_webp/';
    this.goldminePhotoBase = goldminePhotoBase || './assets/photos_goldmine/';
    this.goldmineThumbBase = goldmineThumbBase || './assets/thumbs_goldmine/';
    this.assetVersion = assetVersion;

    this.regions = this.overrides.regions || {};
    this.verifiedCameras = this.overrides.verifiedCameras || {};
    this.searchAliases = this.overrides.searchAliases || {};

    this.buildingNameMap = new Map();
    for (const b of (this.bundle.buildings || [])) {
      if (b && b.id) this.buildingNameMap.set(b.id, cleanText(b.name || b.id));
    }
    for (const lm of (this.bundle.landmarkFootprints || [])) {
      if (lm && lm.id) this.buildingNameMap.set(lm.id, cleanText(lm.name || lm.id));
    }

    this.hiddenIds = new Set(this.errata.hide || []);
    this.visiblePhotos = [];
    this.byId = new Map();
    this.byBuilding = new Map();
    this.byRegion = new Map();
    this.byEra = new Map();

    this._build();
  }

  _build() {
    const hide = this.hiddenIds;
    const rt = this.errata.retitle || {};
    const rebid = this.errata.rebid || {};
    const povs = this.overrides.photoOverrides || {};

    const origById = new Map((this.bundle.photos || []).map(p => [p.id, p]));
    const feat = [];
    for (const id of (this.errata.featuredOrder || [])) {
      if (!hide.has(id) && origById.has(id)) feat.push(origById.get(id));
    }
    const restOrig = (this.bundle.photos || []).filter(p => !hide.has(p.id) && !feat.includes(p));

    const resolveOne = (raw, source) => {
      const id = raw.id;
      const ov = povs[id] || {};

      // 标题：纠错表 override > errata.retitle（兼容字符串与对象） > 原始题名
      const errTitleRaw = rt[id];
      const errTitle = typeof errTitleRaw === 'string' ? errTitleRaw : (errTitleRaw && errTitleRaw.title);
      const title = cleanText(ov.title || errTitle || raw.t || '校园记忆');

      // 建筑关联：显式 null 必须真正解绑（不回落到原始 raw.bid）
      let bid = raw.bid || null;
      if (Object.prototype.hasOwnProperty.call(rebid, id)) bid = rebid[id];
      if (Object.prototype.hasOwnProperty.call(ov, 'bid')) bid = ov.bid;
      if (bid === '' || bid === undefined) bid = null;

      let subjectIds = Array.isArray(ov.subjectIds) ? ov.subjectIds.filter(Boolean) : (bid ? [bid] : []);
      if (bid && !subjectIds.includes(bid)) subjectIds = [bid, ...subjectIds];

      const regionId = ov.regionId || null;
      const regionInfo = regionId && this.regions[regionId] ? this.regions[regionId] : null;
      const regionName = regionInfo ? regionInfo.name : '';

      const relation = ov.relation || (bid ? 'building_confirmed' : (regionId ? 'region' : 'theme'));
      const sourceYear = Object.prototype.hasOwnProperty.call(ov, 'sourceYear') ? ov.sourceYear : (raw.y && raw.y !== 'undated' ? String(raw.y) : null);
      const stampDate = ov.stampDate || null;
      const dateConflict = !!ov.dateConflict;
      const era = computeUnifiedEra(sourceYear, raw.era, ov.era);

      let displayYear = ov.displayYear;
      if (!displayYear) {
        if (sourceYear && /^\d{4}$/.test(sourceYear)) displayYear = `${sourceYear}年`;
        else if (sourceYear) displayYear = cleanText(sourceYear);
        else displayYear = '年代未标注';
      }

      const displayTitle = stripRedundantYear(title, sourceYear || displayYear);
      const isOldEra = Object.prototype.hasOwnProperty.call(ov, 'isOldEra')
        ? !!ov.isOldEra
        : (era === '2000_2009' || era === 'before_2000');
      const isSchool2011_2014 = era === '2011_2014' || (stampDate && /^201[1-4]/.test(stampDate));
      const isSouthSlope = !!raw.isSouthSlope || raw.cat === 'south' || regionId === 'south_slope' || title.includes('南坡');

      const fnEnc = encodeURIComponent(raw.fn || '');
      const thumbUrl = source === 'goldmine'
        ? `${this.goldmineThumbBase}${fnEnc}?${this.assetVersion}`
        : `${this.thumbBase}${fnEnc}?${this.assetVersion}`;
      const fullUrl = source === 'goldmine'
        ? `${this.goldminePhotoBase}${fnEnc}?${this.assetVersion}`
        : `${this.photoBase}${fnEnc}?${this.assetVersion}`;

      return {
        ...raw,
        id,
        source,
        t: title,
        displayTitle,
        bid,
        subjectIds,
        regionId,
        regionName,
        relation,
        relationLabel: RELATION_LABELS[relation] || '主题记忆',
        evidence: ov.evidence || '',
        confidence: ov.confidence || (bid ? 'medium' : 'low'),
        sourceYear,
        stampDate,
        displayYear,
        dateConflict,
        era,
        cameraId: ov.cameraId || null,
        historicalBuilding: ov.historicalBuilding || null,
        thumbUrl,
        fullUrl,
        isOldEra,
        isSchool2011_2014,
        isSouthSlope,
        catLabel: CAT_LABELS[raw.cat] || '',
      };
    };

    const origResolved = [...feat, ...restOrig].map(p => resolveOne(p, 'orig'));
    const gmResolved = (this.goldmineData.photos || [])
      .filter(p => !hide.has(p.id))
      .map(p => resolveOne(p, 'goldmine'));

    // 保持首格西校门 P0246，随后穿插官微核心老照
    const topGate = origResolved.slice(0, 1);
    const gmHighlights = gmResolved.filter(p => p.catalogId === 4 || p.catalogId === 10 || p.catalogId === 1 || p.catalogId === 3);
    const gmRest = gmResolved.filter(p => !gmHighlights.includes(p));
    this.visiblePhotos = [...topGate, ...gmHighlights, ...origResolved.slice(1), ...gmRest];

    // 仅由运行时最终结果构建全部正反索引
    this.byId.clear();
    this.byBuilding.clear();
    this.byRegion.clear();
    this.byEra.clear();

    for (const p of this.visiblePhotos) {
      this.byId.set(p.id, p);
      for (const sid of p.subjectIds) {
        if (!this.byBuilding.has(sid)) this.byBuilding.set(sid, []);
        this.byBuilding.get(sid).push(p);
      }
      if (p.regionId) {
        if (!this.byRegion.has(p.regionId)) this.byRegion.set(p.regionId, []);
        this.byRegion.get(p.regionId).push(p);
      }
      if (!this.byEra.has(p.era)) this.byEra.set(p.era, []);
      this.byEra.get(p.era).push(p);
    }
  }

  // 同步运行时 bundle.buildings[].photoIds（只改内存，不回写磁盘档案），确保全站反查 100% 一致
  syncRuntimeBuildingPhotoIds(bundle = this.bundle) {
    if (!bundle) return;
    for (const b of (bundle.buildings || [])) {
      const list = this.byBuilding.get(b.id) || [];
      b.photoIds = list.map(p => p.id);
    }
    for (const lm of (bundle.landmarkFootprints || [])) {
      const list = this.byBuilding.get(lm.id) || [];
      lm.photoIds = list.map(p => p.id);
    }
  }

  getById(id) {
    return id ? (this.byId.get(id) || null) : null;
  }

  getForBuilding(bid) {
    return bid ? (this.byBuilding.get(bid) || []) : [];
  }

  getForRegion(regionId) {
    return regionId ? (this.byRegion.get(regionId) || []) : [];
  }

  getRelatedPhotos(photo, limit = 8) {
    if (!photo) return [];
    const out = [];
    const seen = new Set([photo.id]);
    const pushList = (arr) => {
      for (const item of arr) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(item);
        if (out.length >= limit) return true;
      }
      return false;
    };
    if (photo.bid && pushList(this.getForBuilding(photo.bid))) return out;
    if (photo.regionId && pushList(this.getForRegion(photo.regionId))) return out;
    return out;
  }

  getVerifiedCamera(photo) {
    if (!photo || !photo.cameraId) return null;
    return this.verifiedCameras[photo.cameraId] || null;
  }

  getRegionInfo(regionId) {
    return regionId ? (this.regions[regionId] || null) : null;
  }

  getBuildingName(bid) {
    return bid ? (this.buildingNameMap.get(bid) || '') : '';
  }

  formatDateLabel(p) {
    if (!p) return '';
    return cleanText(p.displayYear || '年代未标注');
  }

  formatTitle(p) {
    if (!p) return '';
    return cleanText(p.displayTitle || p.t || '校园记忆');
  }

  formatCaption(p) {
    if (!p) return '';
    const datePart = this.formatDateLabel(p);
    const titlePart = this.formatTitle(p);
    const bName = p.historicalBuilding
      ? `${p.historicalBuilding}（原址）`
      : (p.bid ? this.getBuildingName(p.bid) : '');
    const locPart = bName || p.regionName || '';
    const parts = [datePart, titlePart];
    if (p.catLabel && !titlePart.includes(p.catLabel)) parts.push(p.catLabel);
    if (locPart && !titlePart.includes(locPart)) parts.push(locPart);
    if (p.relation === 'pending') parts.push('待核');
    const creditSuffix = p.credit ? `　[${p.credit}]` : '';
    return cleanText(parts.filter(Boolean).join(' · ') + creditSuffix);
  }

  // 统一筛选器定义（单一来源计算，杜绝同年被拆散）
  getFilterDefinitions() {
    const all = this.visiblePhotos;
    const defs = [
      { key: 'all', label: '全部' },
      { key: 'school_2011_2014', label: '🎓 在校记忆 2011–2014' },
      { key: 'old_era', label: '✨ 2000–2009 老时光' },
      { key: 'south_slope', label: '🏮 南坡记忆' },
      { key: '2015_2019', label: '2015–2019' },
      { key: '2020_2026', label: '2020–2026' },
      { key: 'undated', label: '年代待核' },
    ];
    return defs.map(d => ({
      ...d,
      count: all.filter(p => this.matchesFilter(p, d.key)).length,
    })).filter(d => d.count > 0);
  }

  matchesFilter(p, filterKey) {
    if (!filterKey || filterKey === 'all') return true;
    if (filterKey === 'school_2011_2014') return !!p.isSchool2011_2014;
    if (filterKey === 'old_era') return !!p.isOldEra;
    if (filterKey === 'south_slope') return !!p.isSouthSlope;
    if (filterKey === '2011_2014') return !!p.isSchool2011_2014;
    return p.era === filterKey;
  }

  matchesSearch(p, rawQuery) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return true;
    const terms = q.split(/\s+/).filter(Boolean);
    const bNames = (p.subjectIds || []).map(id => this.getBuildingName(id)).join(' ');
    const hay = [
      p.id,
      p.t,
      p.displayTitle,
      p.sourceYear,
      p.stampDate,
      p.displayYear,
      p.era,
      p.cat,
      p.catLabel,
      p.bid,
      bNames,
      p.historicalBuilding,
      p.regionId,
      p.regionName,
      p.credit,
      p.evidence,
    ].filter(Boolean).join(' ').toLowerCase();

    return terms.every(tm => {
      if (hay.includes(tm)) return true;
      // 别名扩展（如 一教 ↔ 第一教学楼，老馆 ↔ 青年影院）
      for (const [aliasKey, aliasList] of Object.entries(this.searchAliases)) {
        const ak = aliasKey.toLowerCase();
        if (tm === ak || ak.includes(tm)) {
          if (aliasList.some(a => hay.includes(String(a).toLowerCase()))) return true;
        }
      }
      return false;
    });
  }

  // 统一解析 24 处年代浮标（支持原库图、GM 图、缺图与纯文字模式）
  resolveEraMarker(f) {
    if (!f) return null;
    const ov = (this.overrides.eraMarkerOverrides || {})[f.id] || {};
    const photoId = Object.prototype.hasOwnProperty.call(ov, 'photoId') ? ov.photoId : f.photoId;
    const photo = photoId ? this.getById(photoId) : null;
    return {
      ...f,
      title: cleanText(ov.title || f.title || '母校旧貌'),
      photoId: photo ? photo.id : null,
      photo,
      photoNote: cleanText(ov.photoNote || ''),
    };
  }

  // 统一生成今昔对照条目（默认并排，仅已校准同地同向条目开放滑块，并补齐老馆原址→影院同址对照）
  buildCompareItems() {
    const items = [];
    const ovErr = this.errata.comparePairOverrides || {};
    const ovAudit = this.overrides.compareOverrides || {};

    for (const cp of (this.bundle.content?.comparePairs || [])) {
      const o = ovErr[cp.id] || {};
      const a = ovAudit[cp.id] || {};
      const oldP = this.getById(cp.old?.photoId);
      const newP = this.getById(cp.new?.photoId);
      if (!oldP || !newP) continue;
      items.push({
        id: cp.id,
        chip: ({ cp_01: '运动场看台', cp_02: '主运动场', cp_03: '田径跑道' }[cp.id] || cleanText(o.caption || cp.caption || '今昔对照').slice(0, 8)),
        caption: cleanText(a.title || o.caption || cp.caption || ''),
        note: cleanText(a.note || o.note || ''),
        mode: a.mode || 'sidebyside',
        kindLabel: cleanText(a.kindLabel || '同地并排对照'),
        calibration: a.calibration || null,
        bid: cp.buildingId || oldP.bid || newP.bid || null,
        oldPhoto: oldP,
        newPhoto: newP,
        oldLabel: this.formatTitle(oldP),
        newLabel: this.formatTitle(newP),
        oldYear: this.formatDateLabel(oldP),
        newYear: this.formatDateLabel(newP),
        oldUrl: oldP.fullUrl,
        newUrl: newP.fullUrl,
      });
    }

    const shortMap = { cx_01: '西校门今昔', cx_02: '教学楼外廊', cx_03: '食堂空间', cx_04: '博物馆展厅' };
    const resolveUrl = (u) => {
      if (!u) return '';
      const abs = new URL(u, location.href).href;
      return abs + (abs.includes('?') ? '&' : '?') + this.assetVersion;
    };

    for (const ex of (this.errata.extraCompare || [])) {
      const a = ovAudit[ex.id] || {};
      const oldP = ex.oldPhotoId ? this.getById(ex.oldPhotoId) : null;
      const newP = ex.newPhotoId ? this.getById(ex.newPhotoId) : null;
      const oldYear = a.oldYear || (oldP ? this.formatDateLabel(oldP) : cleanText(ex.old?.year || ''));
      const newYear = a.newYear || (newP ? this.formatDateLabel(newP) : cleanText(ex.new?.year || ''));
      const oldLabel = a.oldLabel || (oldP ? this.formatTitle(oldP) : stripRedundantYear(ex.old?.label || '', oldYear));
      const newLabel = a.newLabel || (newP ? this.formatTitle(newP) : stripRedundantYear(ex.new?.label || '', newYear));
      items.push({
        id: ex.id,
        chip: a.chip || ex.chip || shortMap[ex.id] || cleanText(ex.title || '').slice(0, 8),
        caption: cleanText(a.title || ex.title || ''),
        note: cleanText(a.note || ex.note || ''),
        mode: a.mode || 'sidebyside',
        kindLabel: cleanText(a.kindLabel || '并排对照'),
        calibration: a.calibration || null,
        bid: ex.bid || oldP?.bid || newP?.bid || null,
        oldPhoto: oldP,
        newPhoto: newP,
        oldLabel,
        newLabel,
        oldYear,
        newYear,
        oldUrl: resolveUrl(ex.old?.src) || (oldP ? oldP.fullUrl : ''),
        newUrl: resolveUrl(ex.new?.src) || (newP ? newP.fullUrl : ''),
      });
    }

    // 补充新增的同址对照（如老图书馆原址 → 青年影院）
    for (const [cid, a] of Object.entries(ovAudit)) {
      if (!a.isNewPair) continue;
      const oldP = this.getById(a.oldPhotoId);
      const newP = this.getById(a.newPhotoId);
      if (!oldP || !newP) continue;
      items.push({
        id: cid,
        chip: a.chip || '同址沿革',
        caption: cleanText(a.title || ''),
        note: cleanText(a.note || ''),
        mode: a.mode || 'sidebyside',
        kindLabel: cleanText(a.kindLabel || '同址沿革'),
        calibration: a.calibration || null,
        bid: a.bid || oldP.bid || newP.bid || null,
        oldPhoto: oldP,
        newPhoto: newP,
        oldLabel: cleanText(a.oldLabel || this.formatTitle(oldP)),
        newLabel: cleanText(a.newLabel || this.formatTitle(newP)),
        oldYear: cleanText(a.oldYear || this.formatDateLabel(oldP)),
        newYear: cleanText(a.newYear || this.formatDateLabel(newP)),
        oldUrl: oldP.fullUrl,
        newUrl: newP.fullUrl,
      });
    }

    return items.filter(it => it.oldUrl && it.newUrl);
  }
}
