// 成理工程 3D 校园 · 在线同屏大厅半透明面板与快捷互动微栏（延续 v30 轻 HUD 规范，不挡中轴跑酷视野）
import { COHORT_OPTIONS, QUICK_EMOTES } from './multiplayer.js?v=48';
import { escapeHtml } from './ui.js?v=48';

export class MultiplayerUI {
  constructor({ system, walkHudEl, onStatusHint, onGroupPhoto }) {
    this.system = system;
    this.walkHudEl = walkHudEl || document.getElementById('walkHud');
    this.onStatusHint = onStatusHint || (() => {});
    this.onGroupPhoto = onGroupPhoto || null;
    this.btnEl = document.getElementById('walkOnlineBtn');
    this.panelEl = null;
    this.isOpen = false;
    this._buildPanel();
    this._bindEvents();
    this.render(this.system.getSnapshot());
  }

  _buildPanel() {
    const panel = document.createElement('aside');
    panel.id = 'mpPanel';
    panel.className = 'mp-panel hidden';
    panel.setAttribute('aria-label', '校园在线同屏大厅');
    const cohortOpts = COHORT_OPTIONS.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    const emoteBtns = QUICK_EMOTES.map(e =>
      `<button type="button" class="mp-emote-btn" data-emote="${escapeHtml(e.id)}" title="${escapeHtml(e.label)}"><span>${e.icon}</span><span>${escapeHtml(e.label)}</span></button>`
    ).join('');

    panel.innerHTML = `
      <div class="mp-head">
        <div class="mp-title-wrap">
          <strong>🌐 校友同屏漫步</strong>
          <span id="mpStateBadge" class="mp-badge offline">单机漫步</span>
        </div>
        <button id="mpCloseBtn" type="button" class="mp-close" aria-label="收起同屏面板">×</button>
      </div>
      <div class="mp-profile-row">
        <select id="mpCohortSel" class="mp-select" aria-label="选择届别">${cohortOpts}</select>
        <input id="mpNickInput" class="mp-input" type="text" maxlength="10" placeholder="昵称（≤10字）" aria-label="校友昵称">
        <button id="mpToggleBtn" type="button" class="mp-toggle-btn">开启同屏</button>
      </div>
      <div id="mpStatusNote" class="mp-note">默认单机零消耗，点「开启同屏」与同游校友实时相遇。</div>
      <div class="mp-invite-row">
        <button id="mpInviteBtn" type="button" class="mp-invite-btn">🔗 复制同学结伴邀请链接</button>
        <button id="mpStopFollowBtn" type="button" class="mp-invite-btn hidden">✋ 停止跟随</button>
      </div>
      <div class="mp-section">
        <div class="mp-sec-title">快捷互动表情</div>
        <div class="mp-emotes" id="mpEmotes">${emoteBtns}</div>
      </div>
      <div class="mp-section">
        <div class="mp-sec-title"><span>在线校友</span><span id="mpRoomTag" class="mp-room-tag"></span></div>
        <div id="mpPeerList" class="mp-peer-list"></div>
      </div>
    `;
    (this.walkHudEl || document.body).appendChild(panel);
    this.panelEl = panel;
    this.stateBadge = panel.querySelector('#mpStateBadge');
    this.cohortSel = panel.querySelector('#mpCohortSel');
    this.nickInput = panel.querySelector('#mpNickInput');
    this.toggleBtn = panel.querySelector('#mpToggleBtn');
    this.statusNote = panel.querySelector('#mpStatusNote');
    this.roomTag = panel.querySelector('#mpRoomTag');
    this.peerListEl = panel.querySelector('#mpPeerList');
    this.inviteBtn = panel.querySelector('#mpInviteBtn');
    this.stopFollowBtn = panel.querySelector('#mpStopFollowBtn');
  }

  _bindEvents() {
    if (this.btnEl) {
      this.btnEl.addEventListener('click', (e) => {
        e.stopPropagation();
        this.togglePanel();
      });
    }
    this.panelEl.querySelector('#mpCloseBtn').addEventListener('click', () => this.close());
    this.panelEl.addEventListener('pointerdown', (e) => e.stopPropagation());

    const commitProfile = () => {
      const updated = this.system.setProfile({
        nick: this.nickInput.value,
        cohort: this.cohortSel.value,
      });
      this.nickInput.value = updated.nick;
      this.cohortSel.value = updated.cohort;
    };
    this.cohortSel.addEventListener('change', () => {
      commitProfile();
      this.cohortSel.blur();
    });
    this.nickInput.addEventListener('change', commitProfile);
    this.nickInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        commitProfile();
        this.nickInput.blur();
      }
    });

    this.toggleBtn.addEventListener('click', () => {
      commitProfile();
      if (this.system.status === 'offline') {
        this.system.connect();
      } else {
        this.system.disconnect({ reason: '已切回单机漫步' });
      }
    });

    this.panelEl.querySelectorAll('.mp-emote-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.system.sendQuickEmote(btn.dataset.emote);
        if (res.ok && res.emote) {
          this.onStatusHint(this.system.status === 'online'
            ? `已向同屏校友发送「${res.emote.text}」`
            : `单机预览「${res.emote.text}」（开启同屏可实时互动）`);
        }
      });
    });

    this.inviteBtn.addEventListener('click', async () => {
      commitProfile();
      if (this.system.status === 'offline') this.system.connect();
      const url = this.system.getInviteRoomUrl();
      try {
        await navigator.clipboard.writeText(`一起来成理工程 3D 母校结伴逛逛吧！点链接进同一个校园房间：${url}`);
        this.onStatusHint('已复制好友同行房间链接，发到同学群即可一起逛母校！');
      } catch (_) {
        this.onStatusHint(`结伴链接：${url}`);
      }
    });
    this.stopFollowBtn.addEventListener('click', () => {
      this.system.stopFollowing();
      this.onStatusHint('已停止结伴跟随，随时可以自由漫步。');
    });

    this.peerListEl.addEventListener('click', (e) => {
      const tpBtn = e.target && e.target.closest ? e.target.closest('[data-tp-peer]') : null;
      if (tpBtn) {
        const r = this.system.teleportToPeer(tpBtn.dataset.tpPeer);
        if (r.ok) {
          this.close();
          this.onStatusHint('已传送到校友附近，挥个手打招呼吧！');
        }
        return;
      }
      const flBtn = e.target && e.target.closest ? e.target.closest('[data-follow-peer]') : null;
      if (flBtn) {
        const pid = flBtn.dataset.followPeer;
        if (this.system.followingPeerId === pid) {
          this.system.stopFollowing();
          this.onStatusHint('已取消结伴跟随。');
        } else {
          const r = this.system.followPeer(pid);
          if (r.ok) {
            this.close();
            this.onStatusHint('已开启结伴同走！动摇杆或方向键随时恢复自由行走。');
          }
        }
        return;
      }
      const phBtn = e.target && e.target.closest ? e.target.closest('[data-photo-peer]') : null;
      if (phBtn) {
        const r = this.system.prepareGroupPhoto(phBtn.dataset.photoPeer);
        if (r.ok) {
          this.close();
          this.onStatusHint(`已与 ${r.peerCohort} ${r.peerNick} 并肩站位，正在准备校友合影明信片…`);
          if (this.onGroupPhoto) this.onGroupPhoto(r);
        }
      }
    });

    document.addEventListener('pointerdown', (e) => {
      if (!this.isOpen) return;
      if (this.panelEl.contains(e.target) || (this.btnEl && this.btnEl.contains(e.target))) return;
      this.close();
    }, true);
    document.addEventListener('keydown', (e) => {
      if (this.isOpen && e.code === 'Escape') this.close();
    });
  }

  open() {
    this.isOpen = true;
    this.panelEl.classList.remove('hidden');
    document.body.classList.add('mp-panel-open');
    if (this.btnEl) this.btnEl.setAttribute('aria-expanded', 'true');
    this.render(this.system.getSnapshot());
  }

  close() {
    this.isOpen = false;
    this.panelEl.classList.add('hidden');
    document.body.classList.remove('mp-panel-open');
    if (this.btnEl) this.btnEl.setAttribute('aria-expanded', 'false');
  }

  togglePanel() {
    if (this.isOpen) this.close();
    else this.open();
  }

  render(snap) {
    if (!snap) return;
    // 1. 漫步顶栏胶囊文案与状态色
    if (this.btnEl) {
      this.btnEl.classList.toggle('is-online', snap.status === 'online');
      this.btnEl.classList.toggle('is-busy', snap.status === 'connecting' || snap.status === 'reconnecting');
      if (snap.status === 'online') {
        this.btnEl.innerHTML = `<span class="mp-dot"></span><span class="mp-btn-lbl">在线</span> ${snap.onlineCount}`;
      } else if (snap.status === 'connecting') {
        this.btnEl.textContent = '⏳ 连接中';
      } else if (snap.status === 'reconnecting') {
        this.btnEl.textContent = '🔄 重连中';
      } else {
        this.btnEl.innerHTML = `🌐 <span class="mp-btn-lbl">同屏</span>`;
      }
    }

    // 2. 面板头部与输入框同步（不打断正在输入）
    if (document.activeElement !== this.nickInput) this.nickInput.value = snap.profile.nick;
    if (document.activeElement !== this.cohortSel) this.cohortSel.value = snap.profile.cohort;

    this.stateBadge.className = 'mp-badge ' + snap.status;
    if (snap.status === 'online') {
      this.stateBadge.textContent = `在线 ${snap.onlineCount} 人`;
      this.toggleBtn.textContent = '退出同屏';
      this.toggleBtn.classList.add('is-danger');
      this.roomTag.textContent = `${snap.roomIndex}号校园`;
      this.statusNote.textContent = '已连入校友同屏大厅 · 仅同步位置与预设表情，不存聊天记录。';
    } else if (snap.status === 'connecting') {
      this.stateBadge.textContent = '连接中…';
      this.toggleBtn.textContent = '取消连接';
      this.toggleBtn.classList.add('is-danger');
      this.roomTag.textContent = '';
      this.statusNote.textContent = snap.reason || '正在连接校园实时大厅…';
    } else if (snap.status === 'reconnecting') {
      this.stateBadge.textContent = '离线重连';
      this.toggleBtn.textContent = '退回单机';
      this.toggleBtn.classList.add('is-danger');
      this.roomTag.textContent = '';
      this.statusNote.textContent = snap.reason || '网络波动，正在尝试重新连接…';
    } else {
      this.stateBadge.textContent = '单机漫步';
      this.toggleBtn.textContent = '开启同屏';
      this.toggleBtn.classList.remove('is-danger');
      this.roomTag.textContent = '';
      this.statusNote.textContent = snap.reason || '默认单机零消耗，点「开启同屏」与同游校友实时相遇。';
    }

    if (this.stopFollowBtn) {
      this.stopFollowBtn.classList.toggle('hidden', !snap.followingPeerId);
    }

    // 3. 在线校友列表（按 peer.id 原地复用节点，严禁高频 innerHTML 重建导致「找TA」按钮点击失灵）
    if (snap.status !== 'online') {
      if (this._peerListMode !== 'offline') {
        this._peerListMode = 'offline';
        this.peerListEl.innerHTML = `<div class="mp-empty">当前为单机漫步；开启同屏后可看到此刻同游校园的校友，并一键传送到 TA 身边。</div>`;
      }
      return;
    }
    if (!snap.peers.length) {
      const emptyKey = `empty:${snap.profile.cohort}:${snap.profile.nick}`;
      if (this._peerListMode !== emptyKey) {
        this._peerListMode = emptyKey;
        this.peerListEl.innerHTML = `<div class="mp-empty">房间里暂时只有你 1 人（${escapeHtml(snap.profile.cohort)} · ${escapeHtml(snap.profile.nick)}），分享网页链接给校友就能同屏逛母校！</div>`;
      }
      return;
    }
    if (this._peerListMode !== 'list') {
      this._peerListMode = 'list';
      this.peerListEl.innerHTML = '';
    }
    const aliveIds = new Set(snap.peers.map(p => p.id));
    for (const child of Array.from(this.peerListEl.children)) {
      const cid = child.dataset ? child.dataset.peerRow : '';
      if (!cid || !aliveIds.has(cid)) child.remove();
    }
    for (let i = 0; i < snap.peers.length; i++) {
      const p = snap.peers[i];
      let row = this.peerListEl.querySelector(`[data-peer-row="${CSS.escape(p.id)}"]`);
      if (!row) {
        row = document.createElement('div');
        row.className = 'mp-peer-row';
        row.dataset.peerRow = p.id;
        row.innerHTML = `
          <div class="mp-peer-meta">
            <span class="mp-peer-name"><span class="mp-peer-cohort"></span><span class="mp-peer-nick"></span></span>
            <span class="mp-peer-sub"></span>
          </div>
          <div class="mp-peer-acts">
            <button type="button" class="mp-tp-btn" data-tp-peer="${escapeHtml(p.id)}">📍 找TA</button>
            <button type="button" class="mp-tp-btn mp-sub-btn" data-follow-peer="${escapeHtml(p.id)}">🚶 同走</button>
            <button type="button" class="mp-tp-btn mp-sub-btn" data-photo-peer="${escapeHtml(p.id)}">📸 合影</button>
          </div>
        `;
        this.peerListEl.appendChild(row);
      }
      const cEl = row.querySelector('.mp-peer-cohort');
      const nEl = row.querySelector('.mp-peer-nick');
      const sEl = row.querySelector('.mp-peer-sub');
      if (cEl && cEl.textContent !== p.cohort) cEl.textContent = p.cohort;
      if (nEl && nEl.textContent !== p.nick) nEl.textContent = p.nick;
      const subTxt = `${p.roleName} · 距你 ${Math.round(p.dist)}m${p.emoteText ? ' · ' + p.emoteText : ''}`;
      if (sEl && sEl.textContent !== subTxt) sEl.textContent = subTxt;
      const flBtn = row.querySelector('[data-follow-peer]');
      if (flBtn) flBtn.textContent = snap.followingPeerId === p.id ? '✓ 同走中' : '🚶 同走';
    }
  }
}
