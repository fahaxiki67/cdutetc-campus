// 漫步模式 6 位成理工程师生角色替身（零新增纹理、超低面数、步态摆臂摆腿）
import * as THREE from 'three';

export const WALK_ROLES = [
  {
    id: 'male_2011', name: '2011级男生', badge: '工科男生', speedMult: 1.0,
    shirt: 0x3b6796, pants: 0x2f3b4a, hair: 0x221d1a, skin: 0xefc7a3,
    style: 'backpack', bagColor: 0x3d4854,
  },
  {
    id: 'female_2011', name: '2011级女生', badge: '校园女生', speedMult: 0.98,
    shirt: 0xd98a7c, pants: 0x2c3c54, hair: 0x251c18, skin: 0xf4cfb0,
    style: 'skirt', skirtColor: 0x2f4362,
  },
  {
    id: 'male_nuclear', name: '核工学长', badge: '实验大褂', speedMult: 1.0,
    shirt: 0xf1f3f5, pants: 0x324154, hair: 0x1f1b18, skin: 0xecc39d,
    style: 'labcoat', innerColor: 0x4174a8,
  },
  {
    id: 'female_geo', name: '地质学姐', badge: '户外装', speedMult: 1.02,
    shirt: 0xc29356, pants: 0x3e463b, hair: 0x2a1f19, skin: 0xf0c9a5,
    style: 'ponytail_pack', bagColor: 0x8b3a2b,
  },
  {
    id: 'teacher_m', name: '青年男师', badge: '从容步速', speedMult: 0.78,
    shirt: 0x394452, pants: 0x252b34, hair: 0x1e1b18, skin: 0xe9be97,
    style: 'briefcase', innerColor: 0xeceae3,
  },
  {
    id: 'teacher_f', name: '辅导女师', badge: '从容步速', speedMult: 0.78,
    shirt: 0xd8c3a5, pants: 0x343235, hair: 0x211915, skin: 0xf3ceb0,
    style: 'longcoat', skirtColor: 0xcab292,
  },
];

export class WalkAvatar {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'walkAvatarGroup';
    this.group.visible = false;
    this.roleId = WALK_ROLES[0].id;
    this.phase = 0;

    // 共享低模几何体（零新增纹理，整体 <240 三角面）
    this._box = new THREE.BoxGeometry(1, 1, 1);
    this._headGeo = new THREE.SphereGeometry(0.155, 8, 6);
    this._matCache = new Map();

    this.parts = {};
    this.setRole(this.roleId);
  }

  _mat(hex, rough = 0.8) {
    const k = hex + '_' + rough;
    if (!this._matCache.has(k)) {
      this._matCache.set(k, new THREE.MeshStandardMaterial({ color: hex, roughness: rough }));
    }
    return this._matCache.get(k);
  }

  _boxPart(sx, sy, sz, hex, rough = 0.82) {
    const m = new THREE.Mesh(this._box, this._mat(hex, rough));
    m.scale.set(sx, sy, sz);
    return m;
  }

  setRole(roleId) {
    const role = WALK_ROLES.find(r => r.id === roleId) || WALK_ROLES[0];
    this.roleId = role.id;
    this.role = role;
    while (this.group.children.length) this.group.remove(this.group.children[0]);

    const isTall = role.id.startsWith('teacher_');
    const hScale = isTall ? 1.05 : 1.0;

    const root = new THREE.Group();
    root.scale.set(0.84, hScale * 0.92, 0.84);
    this.group.add(root);

    // 双腿（以髋部为旋转枢轴，脚底微埋 -0.02m 贴地不悬空）
    const makeLeg = (xOff) => {
      const piv = new THREE.Group();
      piv.position.set(xOff, 0.76, 0);
      const leg = this._boxPart(0.145, 0.72, 0.16, role.pants, 0.88);
      leg.position.set(0, -0.36, 0);
      const shoe = this._boxPart(0.155, 0.08, 0.23, 0x26292e, 0.85);
      shoe.position.set(0, -0.74, -0.03);
      piv.add(leg, shoe);
      root.add(piv);
      return piv;
    };
    const legL = makeLeg(-0.11);
    const legR = makeLeg(0.11);

    // 躯干与特色着装
    const torso = this._boxPart(0.42, 0.56, 0.24, role.shirt, 0.78);
    torso.position.set(0, 1.04, 0);
    root.add(torso);

    if (role.style === 'skirt') {
      const skirt = this._boxPart(0.46, 0.34, 0.30, role.skirtColor, 0.84);
      skirt.position.set(0, 0.68, 0);
      root.add(skirt);
    } else if (role.style === 'longcoat') {
      const coat = this._boxPart(0.45, 0.44, 0.28, role.skirtColor, 0.8);
      coat.position.set(0, 0.66, 0);
      root.add(coat);
    } else if (role.style === 'labcoat') {
      const coatLow = this._boxPart(0.44, 0.34, 0.26, role.shirt, 0.75);
      coatLow.position.set(0, 0.68, 0);
      const inner = this._boxPart(0.16, 0.44, 0.255, role.innerColor, 0.78);
      inner.position.set(0, 1.04, -0.01);
      root.add(coatLow, inner);
    } else if (role.style === 'backpack' || role.style === 'ponytail_pack') {
      const bag = this._boxPart(0.32, 0.40, 0.16, role.bagColor, 0.84);
      bag.position.set(0, 1.04, 0.18);
      root.add(bag);
    } else if (role.style === 'briefcase') {
      const shirtFront = this._boxPart(0.14, 0.44, 0.255, role.innerColor, 0.75);
      shirtFront.position.set(0, 1.06, -0.01);
      root.add(shirtFront);
    }

    // 双臂（以肩部为枢轴）
    const makeArm = (xOff, withBriefcase = false) => {
      const piv = new THREE.Group();
      piv.position.set(xOff, 1.28, 0);
      const arm = this._boxPart(0.12, 0.50, 0.13, role.shirt, 0.8);
      arm.position.set(0, -0.25, 0);
      const hand = this._boxPart(0.10, 0.10, 0.10, role.skin, 0.82);
      hand.position.set(0, -0.52, 0);
      piv.add(arm, hand);
      if (withBriefcase) {
        const bc = this._boxPart(0.08, 0.26, 0.34, 0x5c3a21, 0.65);
        bc.position.set(0.05, -0.64, -0.02);
        piv.add(bc);
      }
      root.add(piv);
      return piv;
    };
    const armL = makeArm(-0.27, false);
    const armR = makeArm(0.27, role.style === 'briefcase');

    // 头部与发型
    const head = new THREE.Mesh(this._headGeo, this._mat(role.skin, 0.8));
    head.position.set(0, 1.50, 0);
    root.add(head);

    const hairTop = this._boxPart(0.31, 0.13, 0.31, role.hair, 0.85);
    hairTop.position.set(0, 1.60, 0.01);
    root.add(hairTop);

    if (role.style === 'skirt' || role.style === 'longcoat') {
      const longHair = this._boxPart(0.31, 0.34, 0.14, role.hair, 0.85);
      longHair.position.set(0, 1.41, 0.12);
      root.add(longHair);
    } else if (role.style === 'ponytail_pack') {
      const pony = this._boxPart(0.11, 0.26, 0.11, role.hair, 0.85);
      pony.position.set(0, 1.44, 0.19);
      pony.rotation.x = 0.25;
      root.add(pony);
    } else {
      const backHair = this._boxPart(0.29, 0.16, 0.12, role.hair, 0.85);
      backHair.position.set(0, 1.50, 0.11);
      root.add(backHair);
    }

    this.parts = { legL, legR, armL, armR, root };
    return role;
  }

  getSpeedMult() {
    return (this.role && this.role.speedMult) || 1.0;
  }

  update(x, groundY, z, yawRad, moving, dt, jumpState = null) {
    const jy = (jumpState && jumpState.y) ? jumpState.y : 0;
    const jCount = (jumpState && jumpState.count) ? jumpState.count : 0;
    const jFlip = (jumpState && jumpState.flip) ? jumpState.flip : 0;
    const jSquash = (jumpState && jumpState.landSquash) ? jumpState.landSquash : 0;
    const spdMul = (jumpState && jumpState.speedMul) ? Math.min(2.4, jumpState.speedMul) : 1.0;

    this.group.position.set(x, groundY + jy, z);
    // Walk 相机 yaw=0 面向 -Z，本替身正面亦朝 -Z
    this.group.rotation.set(0, yawRad, 0);
    const sqY = 1 - Math.sin(jSquash * Math.PI) * 0.14;
    const sqXZ = 1 + Math.sin(jSquash * Math.PI) * 0.08;
    this.group.scale.set(sqXZ, sqY, sqXZ);

    if (this.parts.root) {
      // 第三跳高空 360° 前空翻（正面朝 -Z，绕 +X 负向翻转即向前翻腾）
      this.parts.root.rotation.x = -jFlip;
      this.parts.root.position.y = jFlip > 0.001 ? Math.sin(jFlip * 0.5) * 0.45 : 0;
    }

    if (jy > 0.05) {
      // 空中腾跃舒展姿态（第 2/3 跳抬手抬膝更有动感）
      const airBoost = jCount >= 2 ? 1.25 : 1.0;
      if (this.parts.legL) this.parts.legL.rotation.x = -0.52 * airBoost;
      if (this.parts.legR) this.parts.legR.rotation.x = 0.42 * airBoost;
      if (this.parts.armL) this.parts.armL.rotation.x = -1.15 * airBoost;
      if (this.parts.armR) this.parts.armR.rotation.x = -1.15 * airBoost;
      return;
    }

    if (moving) {
      this.phase += dt * 8.5 * this.getSpeedMult() * spdMul;
    } else {
      this.phase *= Math.max(0, 1 - dt * 10);
    }
    const amp = moving ? 0.52 : 0.0;
    const sw = Math.sin(this.phase) * amp;
    if (this.parts.legL) this.parts.legL.rotation.x = sw;
    if (this.parts.legR) this.parts.legR.rotation.x = -sw;
    if (this.parts.armL) this.parts.armL.rotation.x = -sw * 0.72;
    if (this.parts.armR) this.parts.armR.rotation.x = sw * 0.72;
  }
}
