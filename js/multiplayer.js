// 成理工程 3D 校园 · 零费用轻量多人在线同屏引擎（支持 Supabase Realtime 原生 WebSocket 与通用 WS 中转）
// 默认单机零连接、0 新增三角面、0 新增纹理；仅在漫步态主动开启在线后建连并按需复用 people.js 角色网格。
import * as THREE from 'three';
import { makePerson, poseWalk, guideProxy } from './people.js?v=46';
import { WALK_ROLES } from './avatar.js?v=46';
import { cleanText, countForbiddenTerms } from './text_utils.js?v=46';
import { filterSensitive } from './ui.js?v=46';

export const MULTIPLAYER_CONFIG = {
  provider: 'supabase', // 'supabase' | 'ws'
  endpoint: 'https://zlumapstyianhbmdyxnm.supabase.co',
  anonKey: 'sb_publishable_fLI1Db4Agu99AdJKGH1syQ_ULWYM0QP',
  roomPrefix: 'cdutetc_campus',
  roomCapacity: 36,
  maxVisiblePeers: 24,
  nearDetailDist: 32,
  farProxyDist: 120,
  labelDist: 28,
};

export const COHORT_OPTIONS = [
  '校友', '11级', '12级', '13级', '14级', '15级', '16级', '17级', '18级',
  '19级', '20级', '21级', '22级', '23级', '24级', '25级', '26级', '05级', '95级', '85级',
];

export const QUICK_EMOTES = [
  { id: 'wave', icon: '👋', label: '打个招呼', text: '👋 打个招呼', anim: 'wave' },
  { id: 'climb', icon: '🏃', label: '一起爬好汉坡', text: '🏃 一起爬好汉坡', anim: 'cheer' },
  { id: 'photo', icon: '📷', label: '拍照比耶', text: '📷 拍照比耶', anim: 'wave' },
  { id: 'canteen', icon: '🍜', label: '约二食堂', text: '🍜 约二食堂', anim: 'cheer' },
  { id: 'parkour', icon: '✨', label: '跑酷冲呀', text: '✨ 跑酷冲呀', anim: 'cheer' },
];

const QUICK_EMOTE_MAP = new Map(QUICK_EMOTES.map(e => [e.id, e]));
const DEFAULT_NICKS = ['沫若校友', '肖坝同窗', '好汉坡友', '南坡校友', '荷风书友', '工程学子'];
const PROFILE_STORAGE_KEY = 'cdutetc_mp_profile_v1';

export function sanitizeNickname(raw, fallback = '') {
  const cleaned = filterSensitive(cleanText(String(raw || '')))
    .replace(/[\r\n\t<>]/g, '')
    .trim()
    .slice(0, 10);
  if (cleaned) return cleaned;
  return fallback || DEFAULT_NICKS[Math.floor(Math.random() * DEFAULT_NICKS.length)];
}

export function sanitizeCohort(raw) {
  const s = cleanText(String(raw || '')).trim().slice(0, 6);
  return COHORT_OPTIONS.includes(s) ? s : '校友';
}

function genClientId() {
  const rnd = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-4);
  return `p_${ts}${rnd}`;
}

function shortAngleDiff(from, to) {
  const d = to - from;
  return Math.atan2(Math.sin(d), Math.cos(d));
}

function readRuntimeOverrideConfig() {
  const cfg = { ...MULTIPLAYER_CONFIG };
  try {
    const sp = new URLSearchParams(location.search || '');
    const wsOverride = sp.get('mp_ws');
    const supaUrl = sp.get('mp_supa_url');
    const supaKey = sp.get('mp_supa_key');
    const roomOverride = sp.get('mp_room');
    const offlineSim = sp.get('mp_offline');
    if (offlineSim === '1') {
      cfg.endpoint = '';
      cfg.anonKey = '';
      cfg.runtimeOverride = 'offline_sim';
    } else if (wsOverride) {
      cfg.provider = 'ws';
      cfg.endpoint = wsOverride;
      cfg.runtimeOverride = 'ws';
    } else if (supaUrl) {
      cfg.provider = 'supabase';
      cfg.endpoint = supaUrl;
      if (supaKey !== null) cfg.anonKey = supaKey;
      cfg.runtimeOverride = 'supabase';
    }
    if (roomOverride) {
      cfg.fixedRoom = roomOverride.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    }
  } catch (_) {}
  return cfg;
}

export class CampusMultiplayerSystem {
  constructor(ctx) {
    this.terrain = ctx.terrain;
    this.campus = ctx.campus;
    this.camCtrl = ctx.camCtrl;
    this.walkAvatar = ctx.walkAvatar;
    this.camera = ctx.camera;
    this.stageEl = ctx.stageEl || document.getElementById('stage');
    this.labelLayer = ctx.labelLayer || document.getElementById('peerLabelLayer');
    this.onStateChange = ctx.onStateChange || (() => {});

    this.config = readRuntimeOverrideConfig();
    this.clientId = genClientId();
    this.profile = this._loadProfile();
    this.status = 'offline'; // offline | connecting | online | reconnecting
    this.statusReason = '';
    this.roomIndex = 1;
    this.roomId = this.config.fixedRoom || `${this.config.roomPrefix}_1`;

    // 3D 远端分身根组：离线态保持空组且不可见，严格 0 三角面 / 0 drawCall / 0 纹理增量
    this.group = new THREE.Group();
    this.group.name = 'multiplayerPeersGroup';
    this.group.visible = false;

    this._sharedShadowGeo = null;
    this._sharedShadowMat = null;
    this.peers = new Map(); // id -> peer record

    this.ws = null;
    this._phxRef = 1;
    this._joinRef = null;
    this._hbTimer = null;
    this._reconnectTimer = null;
    this._reconnectAttempts = 0;
    this._maxReconnects = 3;
    this._manualDisconnect = true;

    this._sendAccum = 0;
    this._lastSentSig = '';
    this._lastSentAt = 0;
    this._clock = 0;
    this._selfEmote = null; // { text, until }
    this._selfBubbleEl = null;
    this._projVec = new THREE.Vector3();
    this._lastEmoteSentAt = 0;
    this._stats = { sentPackets: 0, recvPackets: 0, lastPacketBytes: 0 };

    this._onPageHide = () => {
      if (this.status !== 'offline') this.disconnect({ silent: true, reason: '' });
    };
    window.addEventListener('pagehide', this._onPageHide);
    window.addEventListener('beforeunload', this._onPageHide);
  }

  _loadProfile() {
    let saved = null;
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (_) {}
    const cohort = sanitizeCohort(saved && saved.cohort ? saved.cohort : '14级');
    const nick = sanitizeNickname(saved && saved.nick ? saved.nick : '', DEFAULT_NICKS[Math.floor(Math.random() * DEFAULT_NICKS.length)]);
    return { nick, cohort };
  }

  _saveProfile() {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(this.profile));
    } catch (_) {}
  }

  setProfile({ nick, cohort } = {}) {
    if (nick !== undefined) this.profile.nick = sanitizeNickname(nick, this.profile.nick);
    if (cohort !== undefined) this.profile.cohort = sanitizeCohort(cohort);
    this._saveProfile();
    if (this.status === 'online') {
      this._sendPresenceTrack();
      this._sendLocalState(true);
    }
    this._emitState();
    return { ...this.profile };
  }

  getLocalRoleIndex() {
    const id = this.walkAvatar ? this.walkAvatar.roleId : WALK_ROLES[0].id;
    const idx = WALK_ROLES.findIndex(r => r.id === id);
    return idx >= 0 ? idx : 0;
  }

  getOnlineCount() {
    if (this.status !== 'online') return 0;
    return 1 + this.peers.size;
  }

  getPeerList() {
    const px = this.camCtrl ? this.camCtrl.walkPos.x : 0;
    const pz = this.camCtrl ? this.camCtrl.walkPos.z : 0;
    const arr = [];
    for (const peer of this.peers.values()) {
      const dist = Math.hypot(peer.curX - px, peer.curZ - pz);
      const role = WALK_ROLES[peer.roleIdx] || WALK_ROLES[0];
      arr.push({
        id: peer.id,
        nick: peer.nick,
        cohort: peer.cohort,
        roleIdx: peer.roleIdx,
        roleName: role.name,
        x: +peer.curX.toFixed(2),
        y: +peer.curY.toFixed(2),
        z: +peer.curZ.toFixed(2),
        dist: +dist.toFixed(1),
        emoteText: peer.emoteText && performance.now() < peer.emoteUntil ? peer.emoteText : '',
      });
    }
    arr.sort((a, b) => a.dist - b.dist);
    return arr;
  }

  getSnapshot() {
    return {
      status: this.status,
      reason: this.statusReason,
      provider: this.config.provider,
      roomId: this.roomId,
      roomIndex: this.roomIndex,
      clientId: this.clientId,
      profile: { ...this.profile },
      onlineCount: this.getOnlineCount(),
      peerCount: this.peers.size,
      peers: this.getPeerList(),
      configured: this.isConfigured(),
      followingPeerId: this.followingPeerId || null,
      stats: { ...this._stats },
    };
  }

  getInviteRoomUrl() {
    const room = this.roomId || `cdutetc-room-${this.roomIndex || 1}`;
    const url = new URL(location.href);
    url.searchParams.set('mp_room', room);
    url.hash = '#nanpo';
    return url.toString();
  }

  followPeer(peerId) {
    if (!peerId || !this.peers.has(peerId)) {
      this.followingPeerId = null;
      this._emitState();
      return { ok: false };
    }
    this.followingPeerId = peerId;
    this._emitState();
    return { ok: true, peerId };
  }

  stopFollowing() {
    if (!this.followingPeerId) return;
    this.followingPeerId = null;
    this._emitState();
  }

  prepareGroupPhoto(peerId) {
    const peer = this.peers.get(peerId);
    if (!peer || !this.camCtrl) return { ok: false };
    this.stopFollowing();
    const px = peer.curX, pz = peer.curZ;
    const pyaw = peer.curYaw || 0;
    // 并肩站在好友身旁 1.55m 处，共同面向同一方向
    const rx = Math.cos(pyaw), rz = -Math.sin(pyaw);
    const tx = px + rx * 1.55, tz = pz + rz * 1.55;
    this.camCtrl.teleportTo(tx, tz, pyaw);
    this._sendLocalState(true);
    return { ok: true, peerNick: peer.nick, peerCohort: peer.cohort };
  }

  isConfigured() {
    if (!this.config.endpoint) return false;
    if (this.config.provider === 'supabase' && !this.config.anonKey) return false;
    return true;
  }

  _emitState() {
    try { this.onStateChange(this.getSnapshot()); } catch (_) {}
  }

  _setStatus(status, reason = '') {
    this.status = status;
    this.statusReason = reason;
    this.group.visible = (status === 'online' || status === 'reconnecting') && this.camCtrl && this.camCtrl.mode === 'walk';
    this._emitState();
  }

  connect(opts = {}) {
    if (opts.endpoint !== undefined || opts.provider !== undefined || opts.anonKey !== undefined || opts.roomId !== undefined) {
      if (opts.provider) this.config.provider = opts.provider;
      if (opts.endpoint !== undefined) this.config.endpoint = opts.endpoint;
      if (opts.anonKey !== undefined) this.config.anonKey = opts.anonKey;
      if (opts.roomId) this.config.fixedRoom = opts.roomId;
    }
    if (!this.isConfigured()) {
      this._manualDisconnect = true;
      this._setStatus('offline', '在线通道暂未配置，当前为单机漫步');
      return { ok: false, reason: 'not_configured' };
    }
    if (this.status === 'online' || this.status === 'connecting') {
      return { ok: true, status: this.status };
    }
    this._manualDisconnect = false;
    this._reconnectAttempts = 0;
    this.roomIndex = opts.roomIndex || 1;
    this.roomId = this.config.fixedRoom || `${this.config.roomPrefix}_${this.roomIndex}`;
    this._openSocket();
    return { ok: true, status: this.status, roomId: this.roomId };
  }

  disconnect({ silent = false, reason = '' } = {}) {
    this._manualDisconnect = true;
    clearTimeout(this._reconnectTimer);
    this._reconnectTimer = null;
    clearInterval(this._hbTimer);
    this._hbTimer = null;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        if (this.config.provider === 'supabase') {
          this._sendPhx(`realtime:${this.roomId}`, 'broadcast', {
            type: 'broadcast', event: 'leave', payload: { id: this.clientId },
          });
          this._sendPhx(`realtime:${this.roomId}`, 'presence', {
            type: 'presence', event: 'untrack', payload: {},
          });
        } else {
          this.ws.send(JSON.stringify({ t: 'leave', id: this.clientId }));
        }
      } catch (_) {}
    }
    this._teardownSocket();
    this._clearAllPeers();
    this._clearSelfBubble();
    if (!silent) this._setStatus('offline', reason);
    else {
      this.status = 'offline';
      this.statusReason = reason;
      this.group.visible = false;
    }
    return { ok: true, status: this.status };
  }

  _teardownSocket() {
    clearInterval(this._hbTimer);
    this._hbTimer = null;
    const sock = this.ws;
    this.ws = null;
    if (sock) {
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      try { sock.close(); } catch (_) {}
    }
  }

  _buildWsUrl() {
    if (this.config.provider === 'supabase') {
      const base = this.config.endpoint.replace(/\/+$/, '').replace(/^http/, 'ws');
      return `${base}/realtime/v1/websocket?apikey=${encodeURIComponent(this.config.anonKey)}&vsn=1.0.0`;
    }
    const base = this.config.endpoint.replace(/^http/, 'ws');
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}room=${encodeURIComponent(this.roomId)}&id=${encodeURIComponent(this.clientId)}`;
  }

  _sendPhx(topic, event, payload) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return null;
    const ref = String(this._phxRef++);
    const str = JSON.stringify({ topic, event, payload, ref });
    this.ws.send(str);
    return ref;
  }

  _sendPresenceTrack() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const meta = {
      id: this.clientId,
      n: this.profile.nick,
      c: this.profile.cohort,
      r: this.getLocalRoleIndex(),
    };
    if (this.config.provider === 'supabase') {
      this._sendPhx(`realtime:${this.roomId}`, 'presence', {
        type: 'presence', event: 'track', payload: meta,
      });
    } else {
      this.ws.send(JSON.stringify({ t: 'join', ...meta }));
    }
  }

  _openSocket() {
    this._teardownSocket();
    this._setStatus(this._reconnectAttempts > 0 ? 'reconnecting' : 'connecting',
      this._reconnectAttempts > 0 ? `正在尝试重连（${this._reconnectAttempts}/${this._maxReconnects}）` : '正在连接校园在线大厅…');
    let sock;
    try {
      sock = new WebSocket(this._buildWsUrl());
    } catch (_) {
      this._handleSocketFailure();
      return;
    }
    this.ws = sock;
    const connectTimeout = setTimeout(() => {
      if (this.ws === sock && sock.readyState !== WebSocket.OPEN) {
        try { sock.close(); } catch (_) {}
      }
    }, 8000);

    sock.onopen = () => {
      clearTimeout(connectTimeout);
      if (this.ws !== sock) return;
      if (this.config.provider === 'supabase') {
        this._phxRef = 1;
        this._joinRef = this._sendPhx(`realtime:${this.roomId}`, 'phx_join', {
          config: {
            broadcast: { ack: false, self: false },
            presence: { key: this.clientId },
          },
        });
        this._hbTimer = setInterval(() => {
          this._sendPhx('phoenix', 'heartbeat', {});
        }, 25000);
      } else {
        this._reconnectAttempts = 0;
        this._setStatus('online', '');
        this._sendPresenceTrack();
        this._sendLocalState(true);
        this._hbTimer = setInterval(() => {
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            try { this.ws.send(JSON.stringify({ t: 'ping' })); } catch (_) {}
          }
        }, 25000);
      }
    };

    sock.onmessage = (ev) => {
      if (this.ws !== sock) return;
      let msg;
      try { msg = JSON.parse(String(ev.data)); } catch (_) { return; }
      this._stats.recvPackets++;
      if (this.config.provider === 'supabase') this._handleSupabaseMessage(msg);
      else this._handleGenericWsMessage(msg);
    };

    sock.onerror = () => {
      clearTimeout(connectTimeout);
      // 静默交由 onclose 统一退避重连或降级，绝不抛未捕获异常刷 console error
    };

    sock.onclose = () => {
      clearTimeout(connectTimeout);
      if (this.ws !== sock) return;
      this._teardownSocket();
      if (this._manualDisconnect) return;
      this._handleSocketFailure();
    };
  }

  _handleSocketFailure() {
    if (this._manualDisconnect) return;
    if (this._reconnectAttempts < this._maxReconnects) {
      this._reconnectAttempts++;
      const delay = 1200 * Math.pow(2, this._reconnectAttempts - 1);
      this._setStatus('reconnecting', `网络波动，${Math.round(delay / 1000)} 秒后重试（${this._reconnectAttempts}/${this._maxReconnects}）`);
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = setTimeout(() => {
        if (!this._manualDisconnect) this._openSocket();
      }, delay);
    } else {
      this._clearAllPeers();
      this._setStatus('offline', '暂未连上在线服务，已切回单机漫步');
    }
  }

  _handleSupabaseMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    const ev = msg.event;
    if (ev === 'phx_reply' && msg.ref === this._joinRef) {
      if (msg.payload && msg.payload.status === 'ok') {
        this._reconnectAttempts = 0;
        this._setStatus('online', '');
        this._sendPresenceTrack();
        this._sendLocalState(true);
      } else {
        this._teardownSocket();
        this._handleSocketFailure();
      }
      return;
    }
    if (ev === 'presence_state' && msg.payload && typeof msg.payload === 'object') {
      const keys = Object.keys(msg.payload);
      // 超额自动分流至 2 号校园房间（仅未手动固定房间且在 1 号房时触发）
      if (!this.config.fixedRoom && this.roomIndex === 1 && keys.length >= this.config.roomCapacity) {
        this.roomIndex = 2;
        this.roomId = `${this.config.roomPrefix}_2`;
        this._clearAllPeers();
        this._openSocket();
        return;
      }
      let changed = false;
      for (const [k, entry] of Object.entries(msg.payload)) {
        if (k === this.clientId) continue;
        const meta = entry && Array.isArray(entry.metas) && entry.metas[0] ? entry.metas[0] : null;
        if (meta) {
          this._upsertPeerMeta(k, meta);
          changed = true;
        }
      }
      if (changed) this._emitState();
      return;
    }
    if (ev === 'presence_diff' && msg.payload) {
      let changed = false;
      const joins = msg.payload.joins || {};
      const leaves = msg.payload.leaves || {};
      for (const [k, entry] of Object.entries(joins)) {
        if (k === this.clientId) continue;
        const meta = entry && Array.isArray(entry.metas) && entry.metas[0] ? entry.metas[0] : null;
        if (meta) {
          this._upsertPeerMeta(k, meta);
          changed = true;
        }
      }
      for (const k of Object.keys(leaves)) {
        if (this._removePeer(k)) changed = true;
      }
      if (changed) {
        this._sendLocalState(true);
        this._emitState();
      }
      return;
    }
    if (ev === 'broadcast' && msg.payload) {
      const bEv = msg.payload.event;
      const data = msg.payload.payload;
      if (!data || data.id === this.clientId) return;
      if (bEv === 'state') this._applyPeerState(data);
      else if (bEv === 'emote') this._applyPeerEmote(data);
      else if (bEv === 'leave') {
        if (this._removePeer(data.id)) this._emitState();
      }
    }
  }

  _handleGenericWsMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'roster' && Array.isArray(msg.peers)) {
      let changed = false;
      for (const p of msg.peers) {
        if (!p || p.id === this.clientId) continue;
        this._upsertPeerMeta(p.id, p);
        changed = true;
      }
      if (changed) this._emitState();
    } else if (msg.t === 'join' && msg.id && msg.id !== this.clientId) {
      this._upsertPeerMeta(msg.id, msg);
      this._sendLocalState(true);
      this._emitState();
    } else if (msg.t === 'state' && msg.d && msg.d.id !== this.clientId) {
      this._applyPeerState(msg.d);
    } else if (msg.t === 'emote' && msg.id && msg.id !== this.clientId) {
      this._applyPeerEmote(msg);
    } else if (msg.t === 'leave' && msg.id) {
      if (this._removePeer(msg.id)) this._emitState();
    }
  }

  _ensureShadowAssets() {
    if (this._sharedShadowGeo) return;
    const disc = new THREE.CircleGeometry(0.39, 24).rotateX(-Math.PI / 2);
    const colors = new Float32Array(disc.attributes.position.count * 4);
    colors[3] = 0.42;
    disc.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    this._sharedShadowGeo = disc;
    this._sharedShadowMat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    });
  }

  _buildPeerVisual(peer) {
    this._ensureShadowAssets();
    const role = WALK_ROLES[peer.roleIdx] || WALK_ROLES[0];
    const root = new THREE.Group();
    root.name = 'remotePeer_' + peer.id;

    const detailHolder = new THREE.Group();
    const parts = makePerson(role);
    parts.model.rotation.y = Math.PI;
    detailHolder.add(parts.model);

    const proxyHolder = new THREE.Group();
    const proxy = guideProxy(role.shirt);
    proxy.rotation.y = Math.PI;
    proxyHolder.add(proxy);
    proxyHolder.visible = false;

    const shadow = new THREE.Mesh(this._sharedShadowGeo, this._sharedShadowMat);
    shadow.position.y = 0.018;

    root.add(detailHolder, proxyHolder, shadow);
    this.group.add(root);

    peer.root = root;
    peer.detailHolder = detailHolder;
    peer.proxyHolder = proxyHolder;
    peer.parts = parts;
    peer.shadow = shadow;
    peer.builtRoleIdx = peer.roleIdx;
  }

  _disposePeerVisual(peer) {
    if (peer.root) {
      this.group.remove(peer.root);
      peer.root.traverse((obj) => {
        if (obj.isMesh && obj.geometry && obj.geometry !== this._sharedShadowGeo) {
          // proxy 共享 farGuideParts 几何体，不销毁远景代理的共享几何体；只释放精细分身的独立合批几何
          if (peer.detailHolder && this._isDescendantOf(obj, peer.detailHolder)) {
            try { obj.geometry.dispose(); } catch (_) {}
          }
        }
      });
      peer.root = null;
      peer.detailHolder = null;
      peer.proxyHolder = null;
      peer.parts = null;
      peer.shadow = null;
    }
  }

  _isDescendantOf(child, parent) {
    let cur = child;
    while (cur) {
      if (cur === parent) return true;
      cur = cur.parent;
    }
    return false;
  }

  _ensurePeerLabelEl(peer) {
    if (peer.labelEl || !this.labelLayer) return;
    const wrap = document.createElement('div');
    wrap.className = 'peer-tag hidden';
    wrap.innerHTML = `<div class="peer-emote hidden"></div><div class="peer-pill"><span class="peer-cohort"></span><span class="peer-nick"></span></div>`;
    this.labelLayer.appendChild(wrap);
    peer.labelEl = wrap;
    peer.emoteEl = wrap.querySelector('.peer-emote');
    peer.cohortEl = wrap.querySelector('.peer-cohort');
    peer.nickEl = wrap.querySelector('.peer-nick');
    this._syncPeerLabelText(peer);
  }

  _syncPeerLabelText(peer) {
    if (!peer.labelEl) return;
    if (peer.cohortEl) peer.cohortEl.textContent = peer.cohort;
    if (peer.nickEl) peer.nickEl.textContent = peer.nick;
  }

  _upsertPeerMeta(id, meta) {
    let peer = this.peers.get(id);
    const hasRole = meta && meta.r !== undefined && meta.r !== null && Number.isFinite(Number(meta.r));
    const roleIdx = hasRole ? Math.max(0, Math.min(WALK_ROLES.length - 1, Number(meta.r))) : (peer ? peer.roleIdx : 0);
    const nick = (meta && meta.n) ? sanitizeNickname(meta.n, peer ? peer.nick : '校园校友') : (peer ? peer.nick : '校园校友');
    const cohort = (meta && meta.c) ? sanitizeCohort(meta.c) : (peer ? peer.cohort : '校友');
    const now = performance.now();
    if (!peer) {
      const defX = this.camCtrl ? this.camCtrl.walkPos.x : 532;
      const defZ = this.camCtrl ? this.camCtrl.walkPos.z : 261;
      const defY = this.campus ? this.campus.renderGroundY(defX, defZ) : 0;
      peer = {
        id, nick, cohort, roleIdx,
        hasPose: false,
        curX: defX, curY: defY, curZ: defZ, curYaw: 0,
        tgtX: defX, tgtY: defY, tgtZ: defZ, tgtYaw: 0,
        curJumpY: 0, tgtJumpY: 0, curFlip: 0, tgtFlip: 0,
        moving: false, sprinting: false,
        phase: Math.random() * Math.PI * 2, moveSmooth: 0, runSmooth: 0, airSmooth: 0,
        emoteText: '', emoteAnim: '', emoteUntil: 0,
        lastSeen: now,
        root: null, detailHolder: null, proxyHolder: null, parts: null, shadow: null,
        builtRoleIdx: -1,
        labelEl: null, emoteEl: null, cohortEl: null, nickEl: null,
      };
      this.peers.set(id, peer);
    } else {
      peer.nick = nick;
      peer.cohort = cohort;
      if (hasRole) peer.roleIdx = roleIdx;
      peer.lastSeen = now;
      this._syncPeerLabelText(peer);
    }
    return peer;
  }

  _applyPeerState(d) {
    const peer = this._upsertPeerMeta(d.id, d);
    const x = Number(d.x), z = Number(d.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const rawY = Number.isFinite(Number(d.y)) ? Number(d.y) : (this.campus ? this.campus.renderGroundY(x, z) : 0);
    const yaw = Number.isFinite(Number(d.yaw)) ? Number(d.yaw) : 0;
    const jy = Math.max(0, Math.min(12, Number(d.jy) || 0));
    const fl = Number.isFinite(Number(d.fl)) ? Number(d.fl) : 0;

    if (!peer.hasPose) {
      peer.curX = x; peer.curY = rawY; peer.curZ = z; peer.curYaw = yaw;
      peer.curJumpY = jy; peer.curFlip = fl;
      peer.hasPose = true;
    }
    peer.tgtX = x; peer.tgtY = rawY; peer.tgtZ = z; peer.tgtYaw = yaw;
    peer.tgtJumpY = jy; peer.tgtFlip = fl;
    peer.moving = Boolean(d.mv);
    peer.sprinting = Boolean(d.sp);
    peer.lastSeen = performance.now();

    if (d.em) {
      this._applyPeerEmote({ id: d.id, em: d.em, n: peer.nick, c: peer.cohort });
    }
  }

  _applyPeerEmote(data) {
    const em = QUICK_EMOTE_MAP.get(data.em);
    if (!em) return;
    const peer = this._upsertPeerMeta(data.id, data);
    peer.emoteText = em.text;
    peer.emoteAnim = em.anim || 'wave';
    peer.emoteUntil = performance.now() + 3500;
    peer.lastSeen = performance.now();
    this._emitState();
  }

  _removePeer(id) {
    const peer = this.peers.get(id);
    if (!peer) return false;
    this._disposePeerVisual(peer);
    if (peer.labelEl && peer.labelEl.parentNode) peer.labelEl.parentNode.removeChild(peer.labelEl);
    this.peers.delete(id);
    return true;
  }

  _clearAllPeers() {
    for (const id of Array.from(this.peers.keys())) this._removePeer(id);
    this.peers.clear();
  }

  _clearSelfBubble() {
    this._selfEmote = null;
    if (this._selfBubbleEl && this._selfBubbleEl.parentNode) {
      this._selfBubbleEl.parentNode.removeChild(this._selfBubbleEl);
    }
    this._selfBubbleEl = null;
  }

  sendQuickEmote(emoteId) {
    const em = QUICK_EMOTE_MAP.get(emoteId);
    if (!em) return { ok: false, reason: 'unknown_emote' };
    const now = performance.now();
    if (now - this._lastEmoteSentAt < 600) return { ok: false, reason: 'cooldown' };
    this._lastEmoteSentAt = now;
    this._selfEmote = { text: em.text, anim: em.anim, until: now + 3500 };

    if (this.status === 'online' && this.ws && this.ws.readyState === WebSocket.OPEN) {
      const payload = { id: this.clientId, em: em.id, n: this.profile.nick, c: this.profile.cohort };
      if (this.config.provider === 'supabase') {
        this._sendPhx(`realtime:${this.roomId}`, 'broadcast', {
          type: 'broadcast', event: 'emote', payload,
        });
      } else {
        this.ws.send(JSON.stringify({ t: 'emote', ...payload }));
      }
      this._stats.sentPackets++;
    }
    return { ok: true, emote: em };
  }

  teleportToPeer(peerId) {
    const peer = this.peers.get(peerId);
    if (!peer || !this.camCtrl) return { ok: false, reason: 'peer_not_found' };
    const px = peer.curX, pz = peer.curZ;
    let tx = px, tz = pz;
    const isSafe = (x, z) => {
      const hb = this.terrain ? this.terrain.pointInBuildingOBB(x, z, true) : null;
      if (hb && hb.cat !== 'gate') return false;
      if (this.campus && this.campus.pointInVestibuleOBB && this.campus.pointInVestibuleOBB(x, z)) return false;
      if (this.terrain && this.terrain.isWater(x, z) && !(this.campus && this.campus.deckAt(x, z))) return false;
      if (this.campus && this.campus.blocksWalk && this.campus.blocksWalk(x, z)) return false;
      return true;
    };
    let placed = false;
    for (const radius of [2.6, 3.6, 1.8, 4.8]) {
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const cx = px + Math.cos(ang) * radius;
        const cz = pz + Math.sin(ang) * radius;
        if (isSafe(cx, cz)) {
          tx = cx; tz = cz; placed = true;
          break;
        }
      }
      if (placed) break;
    }
    const lookYaw = Math.atan2(-(px - tx), -(pz - tz));
    this.camCtrl.teleportTo(tx, tz, lookYaw);
    this._sendLocalState(true);
    return { ok: true, targetPeerId: peerId, x: +tx.toFixed(2), z: +tz.toFixed(2) };
  }

  _buildLocalStatePacket(includeIdentity = false) {
    const wp = this.camCtrl.walkPos;
    const footY = wp.y - (this.camCtrl.walkEyeHeight || 1.68);
    const jump = this.camCtrl.walkJump || {};
    const sprintOn = Boolean(this.camCtrl.walkSprint && this.camCtrl.walkSprint.ready && this.camCtrl.walkSprint.enabled);
    const pkt = {
      id: this.clientId,
      r: this.getLocalRoleIndex(),
      x: +wp.x.toFixed(1),
      y: +footY.toFixed(1),
      z: +wp.z.toFixed(1),
      yaw: +(this.camCtrl.avatarYaw || 0).toFixed(2),
      mv: this.camCtrl.walkMoving ? 1 : 0,
      sp: sprintOn ? 1 : 0,
      jy: +(jump.y || 0).toFixed(1),
      fl: +(jump.flip || 0).toFixed(2),
    };
    if (includeIdentity) {
      pkt.n = this.profile.nick;
      pkt.c = this.profile.cohort;
    }
    return pkt;
  }

  _sendLocalState(force = false) {
    if (this.status !== 'online' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (!this.camCtrl || this.camCtrl.mode !== 'walk') return;
    const now = performance.now();
    const isHeartbeat = (now - this._lastSentAt) >= 2500;
    const pkt = this._buildLocalStatePacket(false);
    const sig = `${pkt.r}|${pkt.x}|${pkt.y}|${pkt.z}|${pkt.yaw}|${pkt.mv}|${pkt.sp}|${pkt.jy}|${pkt.fl}|${this.profile.nick}|${this.profile.cohort}`;
    if (!force && sig === this._lastSentSig && !isHeartbeat) return;
    this._lastSentSig = sig;
    this._lastSentAt = now;

    const rawBytes = JSON.stringify(pkt).length;
    this._stats.lastPacketBytes = rawBytes;
    this._stats.sentPackets++;

    try {
      if (this.config.provider === 'supabase') {
        this._sendPhx(`realtime:${this.roomId}`, 'broadcast', {
          type: 'broadcast', event: 'state', payload: pkt,
        });
      } else {
        this.ws.send(JSON.stringify({ t: 'state', d: pkt }));
      }
    } catch (_) {}
  }

  update(dt, inWalkNow) {
    // 切出漫步（室内/全景/总览）时立刻通知离场并清理全部远端网格与 DOM 标签
    if (!inWalkNow) {
      if (this.status !== 'offline') {
        this.disconnect({ reason: '' });
      }
      this.group.visible = false;
      this._clearSelfBubble();
      return;
    }

    this._clock += dt;
    this._updateSelfBubble();

    if (this.status !== 'online') {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    // 10Hz 节流发包（静止时自动降频至 2.5s 心跳）
    this._sendAccum += dt;
    if (this._sendAccum >= 0.1) {
      this._sendAccum = 0;
      this._sendLocalState(false);
    }

    const now = performance.now();
    const px = this.camCtrl.walkPos.x, pz = this.camCtrl.walkPos.z;
    const smoothK = 1 - Math.exp(-dt * 12);
    const animK = 1 - Math.exp(-dt * 14);
    const airK = 1 - Math.exp(-dt * 24);

    // 清理超 18 秒无响应僵尸节点
    let removedAny = false;
    for (const [id, peer] of Array.from(this.peers.entries())) {
      if (now - peer.lastSeen > 18000) {
        this._removePeer(id);
        removedAny = true;
      }
    }
    if (removedAny) this._emitState();

    // 结伴同走跟随逻辑：保持 2.3m 礼貌距离自动跟走，用户主动按键或推摇杆立刻平滑交回控制权
    if (this.followingPeerId) {
      const fPeer = this.peers.get(this.followingPeerId);
      const userDriving = this.camCtrl && (
        Math.hypot(this.camCtrl.joyVec?.x || 0, this.camCtrl.joyVec?.y || 0) > 0.12 ||
        ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some(k => this.camCtrl.keys?.has(k))
      );
      if (!fPeer || userDriving) {
        this.followingPeerId = null;
        this._emitState();
      } else {
        const dx = fPeer.curX - px, dz = fPeer.curZ - pz;
        const dist = Math.hypot(dx, dz);
        if (dist > 2.35) {
          const step = Math.min(dist - 2.2, dt * (dist > 8 ? 5.8 : 3.2));
          const nx = px + (dx / dist) * step;
          const nz = pz + (dz / dist) * step;
          const blocked = this.campus?.blocksWalk && this.campus.blocksWalk(nx, nz);
          if (!blocked) {
            const gy = this.camCtrl.getWalkSurfaceY ? this.camCtrl.getWalkSurfaceY(nx, nz) : this.camCtrl.walkPos.y;
            this.camCtrl.walkPos.set(nx, gy + (this.camCtrl.walkEyeHeight || 1.68), nz);
            this.camCtrl.avatarYaw = Math.atan2(dx, dz);
            this.camCtrl.walkYaw = this.camCtrl.avatarYaw;
            this.camCtrl.walkMoving = true;
          }
        }
      }
    }

    // 按距离排序，只渲染最近 maxVisiblePeers (24) 位校友
    const sorted = Array.from(this.peers.values());
    for (const peer of sorted) {
      peer._dist = Math.hypot(peer.tgtX - px, peer.tgtZ - pz);
    }
    sorted.sort((a, b) => a._dist - b._dist);

    const stageW = this.stageEl ? this.stageEl.clientWidth : window.innerWidth;
    const stageH = this.stageEl ? this.stageEl.clientHeight : window.innerHeight;

    for (let idx = 0; idx < sorted.length; idx++) {
      const peer = sorted[idx];
      const withinCap = idx < this.config.maxVisiblePeers && peer.hasPose && peer._dist <= this.config.farProxyDist;

      // 平滑插值位置、朝向与跳跃
      if (peer.hasPose) {
        const jumpDist = Math.hypot(peer.tgtX - peer.curX, peer.tgtZ - peer.curZ);
        if (jumpDist > 22) {
          peer.curX = peer.tgtX; peer.curY = peer.tgtY; peer.curZ = peer.tgtZ;
          peer.curYaw = peer.tgtYaw; peer.curJumpY = peer.tgtJumpY; peer.curFlip = peer.tgtFlip;
        } else {
          peer.curX += (peer.tgtX - peer.curX) * smoothK;
          peer.curY += (peer.tgtY - peer.curY) * smoothK;
          peer.curZ += (peer.tgtZ - peer.curZ) * smoothK;
          peer.curYaw += shortAngleDiff(peer.curYaw, peer.tgtYaw) * smoothK;
          peer.curJumpY += (peer.tgtJumpY - peer.curJumpY) * Math.min(1, dt * 18);
          peer.curFlip += (peer.tgtFlip - peer.curFlip) * Math.min(1, dt * 18);
        }
      }

      if (!withinCap) {
        if (peer.root) peer.root.visible = false;
        if (peer.labelEl) peer.labelEl.classList.add('hidden');
        continue;
      }

      if (!peer.root || peer.builtRoleIdx !== peer.roleIdx) {
        this._disposePeerVisual(peer);
        this._buildPeerVisual(peer);
      }

      const groundY = this.campus ? Math.max(this.campus.renderGroundY(peer.curX, peer.curZ), peer.curY) : peer.curY;
      peer.root.visible = true;
      peer.root.position.set(peer.curX, groundY + peer.curJumpY, peer.curZ);
      peer.root.rotation.y = peer.curYaw;
      if (peer.shadow) {
        peer.shadow.position.y = 0.018 - peer.curJumpY;
        peer.shadow.material.opacity = 1 / (1 + peer.curJumpY * 0.67);
      }

      const useDetail = peer._dist <= this.config.nearDetailDist;
      peer.detailHolder.visible = useDetail;
      peer.proxyHolder.visible = !useDetail;

      if (useDetail && peer.parts) {
        peer.moveSmooth += (Number(peer.moving) - peer.moveSmooth) * animK;
        peer.airSmooth += (Number(peer.curJumpY > 0.05) - peer.airSmooth) * airK;
        peer.runSmooth += (Number(peer.moving && peer.sprinting && peer.curJumpY <= 0.05) - peer.runSmooth) * animK;
        const role = WALK_ROLES[peer.roleIdx] || WALK_ROLES[0];
        peer.phase += dt * (8.5 + peer.runSmooth * 5) * (role.speedMult || 1) * peer.moveSmooth;
        poseWalk(
          peer.parts, peer.phase, peer.moveSmooth,
          peer.runSmooth * (1 - peer.airSmooth), peer.airSmooth, peer.curFlip,
          this._clock, ['skirt', 'labcoat', 'longcoat'].includes(role.style)
        );
        // 快捷挥手/欢呼动作叠加
        if (peer.emoteUntil > now && peer.parts.sides) {
          const remain = Math.min(1, (peer.emoteUntil - now) / 600);
          for (const { s, arm, elbow } of peer.parts.sides) {
            if (s > 0 || peer.emoteAnim === 'cheer') {
              arm.rotation.z = s * (0.12 + 1.35 * remain);
              arm.rotation.x = -0.25 * remain;
              elbow.rotation.z = s * (1.2 + 0.35 * Math.sin(this._clock * 9.5)) * remain;
            }
          }
        }
      }

      // 仅对距离 <= 28m 的近身校友显示半透明头顶铭牌与 3.5s 快捷气泡
      if (peer._dist <= this.config.labelDist && this.labelLayer) {
        this._ensurePeerLabelEl(peer);
        this._projVec.set(peer.curX, groundY + peer.curJumpY + 1.88, peer.curZ).project(this.camera);
        const onScreen = this._projVec.z >= -1 && this._projVec.z <= 1 &&
          this._projVec.x >= -1.05 && this._projVec.x <= 1.05 &&
          this._projVec.y >= -1.05 && this._projVec.y <= 1.05;
        if (onScreen) {
          const sx = Math.max(46, Math.min(stageW - 46, (this._projVec.x * 0.5 + 0.5) * stageW));
          const showEmote = peer.emoteText && now < peer.emoteUntil;
          const sy = Math.max(showEmote ? 98 : 74, (-this._projVec.y * 0.5 + 0.5) * stageH);
          peer.labelEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
          peer.labelEl.classList.remove('hidden');
          if (peer.emoteEl) {
            peer.emoteEl.classList.toggle('hidden', !showEmote);
            if (showEmote && peer.emoteEl.textContent !== peer.emoteText) {
              peer.emoteEl.textContent = peer.emoteText;
            }
          }
        } else {
          peer.labelEl.classList.add('hidden');
        }
      } else if (peer.labelEl) {
        peer.labelEl.classList.add('hidden');
      }
    }
  }

  _updateSelfBubble() {
    const now = performance.now();
    if (!this._selfEmote || now >= this._selfEmote.until || !this.labelLayer) {
      if (this._selfBubbleEl) this._selfBubbleEl.classList.add('hidden');
      return;
    }
    if (!this._selfBubbleEl) {
      const el = document.createElement('div');
      el.className = 'peer-tag self-tag hidden';
      el.innerHTML = `<div class="peer-emote"></div>`;
      this.labelLayer.appendChild(el);
      this._selfBubbleEl = el;
    }
    const wp = this.camCtrl.walkPos;
    const footY = wp.y - (this.camCtrl.walkEyeHeight || 1.68);
    const jy = (this.camCtrl.walkJump && this.camCtrl.walkJump.y) || 0;
    const stageW = this.stageEl ? this.stageEl.clientWidth : window.innerWidth;
    const stageH = this.stageEl ? this.stageEl.clientHeight : window.innerHeight;
    if (this.camCtrl.walkViewMode === 'first') {
      this._selfBubbleEl.style.transform = `translate3d(${(stageW * 0.5).toFixed(1)}px, ${Math.round(stageH * 0.24)}px, 0) translate(-50%, -100%)`;
      this._selfBubbleEl.querySelector('.peer-emote').textContent = this._selfEmote.text;
      this._selfBubbleEl.classList.remove('hidden');
      return;
    }
    this._projVec.set(wp.x, footY + jy + 1.92, wp.z).project(this.camera);
    if (this._projVec.z >= -1 && this._projVec.z <= 1) {
      const sx = (this._projVec.x * 0.5 + 0.5) * stageW;
      const sy = (-this._projVec.y * 0.5 + 0.5) * stageH;
      this._selfBubbleEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      this._selfBubbleEl.querySelector('.peer-emote').textContent = this._selfEmote.text;
      this._selfBubbleEl.classList.remove('hidden');
    } else {
      this._selfBubbleEl.classList.add('hidden');
    }
  }

  audit() {
    const cleanNickTest = sanitizeNickname('测试sb昵称超长123456789');
    const nickFilteredOK = !cleanNickTest.includes('sb') && cleanNickTest.length <= 10;
    const emotesText = QUICK_EMOTES.map(e => e.label + e.text).join(' ');
    const forbiddenZero = countForbiddenTerms(emotesText) === 0;
    const offlineZeroFootprint = this.status === 'offline'
      ? (this.group.children.length === 0 && !this.group.visible && this.ws === null)
      : true;
    return {
      status: this.status,
      provider: this.config.provider,
      configured: this.isConfigured(),
      peerCount: this.peers.size,
      groupChildren: this.group.children.length,
      groupVisible: this.group.visible,
      quickEmoteCount: QUICK_EMOTES.length,
      nickFilteredOK,
      forbiddenZero,
      offlineZeroFootprint,
      passed: QUICK_EMOTES.length === 5 && nickFilteredOK && forbiddenZero && offlineZeroFootprint,
    };
  }
}
