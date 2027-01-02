// 成理工程 · 安全本地存储工具（v50）
// 兼容隐私无痕模式、禁用 localStorage（抛 SecurityError / QuotaExceededError）等极端环境，零未捕获报错并自动回退内存态。

const memStore = new Map();

function getStorageSafe() {
  try {
    if (typeof window === 'undefined') return null;
    const s = window.localStorage;
    return s || null;
  } catch {
    return null;
  }
}

export function safeGet(key, fallback = null) {
  try {
    const s = getStorageSafe();
    if (s) {
      const v = s.getItem(key);
      if (v !== null && v !== undefined) return v;
    }
  } catch {
    // 隐私无痕模式自动回退内存态
  }
  return memStore.has(key) ? memStore.get(key) : fallback;
}

export function safeSet(key, value) {
  const str = String(value);
  memStore.set(key, str);
  try {
    const s = getStorageSafe();
    if (s) s.setItem(key, str);
    return true;
  } catch {
    return false;
  }
}

export function safeRemove(key) {
  memStore.delete(key);
  try {
    const s = getStorageSafe();
    if (s) s.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function safeGetJSON(key, fallback = null) {
  const raw = safeGet(key, null);
  if (raw === null || raw === undefined || raw === '') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch {
    return fallback;
  }
}

export function safeSetJSON(key, value) {
  try {
    return safeSet(key, JSON.stringify(value));
  } catch {
    return false;
  }
}

export function isStorageAvailable() {
  try {
    const s = getStorageSafe();
    if (!s) return false;
    const k = '__cdutetc_storage_probe__';
    s.setItem(k, '1');
    s.removeItem(k);
    return true;
  } catch {
    return false;
  }
}
