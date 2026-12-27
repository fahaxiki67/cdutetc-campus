// 前台校友文案清洗与 1:1 室内文案键映射（所有前端可见文本统一出口，确保工程内部词零外显）
export const FORBIDDEN_TERMS = ['人工平场', '不取反', 'local原点', 'hallWidthM', '🔴待核', '已退役', '封库', '空间口径说明', '口径说明', '非工程施工测量'];

// 数据空间 id -> alumni_copy_clean.json 键
export const CLEAN_INT_KEY = {
  int_classroom: 'int_t1',
  int_museum_hl1: 'int_museum',
  int_library: 'int_library',
  int_canteen: 'int_canteen',
  int_dorm: 'int_dorm',
  int_auditorium: 'int_auditorium',
  int_t1: 'int_t1',
  int_museum: 'int_museum',
};

export function cleanIntKey(id) {
  return CLEAN_INT_KEY[id] || id;
}

export function cleanText(input) {
  if (input === null || input === undefined) return '';
  let s = String(input);
  // 先长后短替换，避免残词
  const pairs = [
    ['人工平场山地校园', '沫若湖畔山地校园'],
    ['人工平场', '山地修整'],
    ['平场标高', '场地标高'],
    ['平场', '台地'],
    ['不取反·纯水平', '水平移动'],
    ['不取反', '正向'],
    ['local原点', '校园基准'],
    ['local', ''],
    ['原点', '基准点'],
    ['hallWidthM', '空间宽度'],
    ['clearHeightM', '净高'],
    ['🔴待核', ''],
    ['🔴', ''],
    ['待核', '待考'],
    ['已退役', '已更新'],
    ['封库实证', '实景记录'],
    ['封库', '校史资料'],
    ['非豁免', '校园'],
    ['豁免', '露天'],
    ['OBB', '轮廓'],
    ['SRTM', '地形'],
    ['DEM', '地形'],
    ['relY', '标高'],
    ['懒渲染防闪退', '分页加载'],
    ['懒渲染', '分页加载'],
    ['防闪退', '省流'],
    ['91113-1', '（一）'],
    ['91113-2', '（二）'],
    ['91113', ''],
    ['靠靠', '靠'],
    ['估算示意', '空间示意'],
    ['估算', '示意'],
    ['1:1', '实景比例'],
    ['P\\d{4}', ''],
    ['OSM', ''],
  ];
  for (const [k, v] of pairs) {
    s = s.split(k).join(v);
  }
  s = s.replace(/P\d{4}/g, '')
    .replace(/^(\d{4}年)\s*·\s*\1/g, '$1 ')
    .replace(/^\s*·\s*/gm, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s*·\s*·\s*/g, ' · ')
    .replace(/（\s*）/g, '')
    .replace(/，\s*。/g, '。')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
  return s;
}

// 严格断言用：统计文本中 7 个禁词出现总次数
export function countForbiddenTerms(text) {
  const s = String(text || '');
  let n = 0;
  for (const w of FORBIDDEN_TERMS) {
    let idx = 0;
    while ((idx = s.indexOf(w, idx)) !== -1) { n++; idx += w.length; }
  }
  return n;
}
