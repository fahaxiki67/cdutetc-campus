// 漫步角色沿用原有配色、身高和速度。
import { makePerson, poseWalk } from './people.js?v=26';
import * as THREE from 'three';

export const WALK_ROLES = [
  {
    id: 'male_2011', cut: 'tousled', name: '2011级男生', badge: '工科男生', speedMult: 1.0,
    shirt: 0x3b6796, pants: 0x2f3b4a, hair: 0x221d1a, skin: 0xefc7a3,
    style: 'backpack', bagColor: 0x3d4854,
  },
  {
    id: 'female_2011', cut: 'long', slim: true, name: '2011级女生', badge: '校园女生', speedMult: 0.98,
    shirt: 0xd98a7c, pants: 0x2c3c54, hair: 0x251c18, skin: 0xf4cfb0,
    style: 'skirt', skirtColor: 0x2f4362,
  },
  {
    id: 'male_nuclear', cut: 'crop', glasses: true, name: '核工学长', badge: '实验大褂', speedMult: 1.0,
    shirt: 0xf1f3f5, pants: 0x324154, hair: 0x1f1b18, skin: 0xecc39d,
    style: 'labcoat', innerColor: 0x4174a8,
  },
  {
    id: 'female_geo', cut: 'pony', slim: true, accent: 0xb84b31, name: '地质学姐', badge: '户外装', speedMult: 1.02,
    shirt: 0xc29356, pants: 0x3e463b, hair: 0x2a1f19, skin: 0xf0c9a5,
    style: 'ponytail_pack', bagColor: 0x8b3a2b,
  },
  {
    id: 'teacher_m', cut: 'side', glasses: true, height: .966, name: '青年男师', badge: '从容步速', speedMult: 0.78,
    shirt: 0x394452, pants: 0x252b34, hair: 0x1e1b18, skin: 0xe9be97,
    style: 'briefcase', innerColor: 0xeceae3,
  },
  {
    id: 'teacher_f', cut: 'bob', slim: true, height: .966, name: '辅导女师', badge: '从容步速', speedMult: 0.78,
    shirt: 0xd8c3a5, pants: 0x343235, hair: 0x211915, skin: 0xf3ceb0,
    style: 'longcoat', skirtColor: 0xcab292,
  },
];

export class WalkAvatar {
  constructor(){
    this.group=new THREE.Group();
    this.group.name='walkAvatarGroup';
    this.group.visible=false;
    // 脚下软阴影使用顶点透明度，跳跃时留在地上，不增加贴图。
    const disc=new THREE.CircleGeometry(.392,32).rotateX(-Math.PI/2);
    const colors=new Float32Array(disc.attributes.position.count*4);
    colors[3]=.46;
    disc.setAttribute('color',new THREE.BufferAttribute(colors,4));
    this.shadow=new THREE.Mesh(disc,new THREE.MeshBasicMaterial({
      vertexColors:true, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1
    }));
    this.models=new Map();
    this.phase=this.clock=this.move=this.run=this.air=0;
    this.setRole(WALK_ROLES[0].id);
  }

  setRole(id){
    const role=WALK_ROLES.find(r=>r.id===id)||WALK_ROLES[0];
    this.roleId=role.id;
    this.role=role;
    if(!this.models.has(role.id)) this.models.set(role.id,makePerson(role));
    this.parts=this.models.get(role.id);
    this.group.clear().add(this.parts.model,this.shadow);
    this.parts.model.rotation.y=Math.PI;
    return role;
  }

  getSpeedMult(){return this.role.speedMult;}

  update(x,groundY,z,yaw,moving,dt,jump={}){
    const {y=0,flip=0,landSquash=0,speedMul=1,direction=0}=jump||{};
    this.group.position.set(x,groundY+y,z);
    this.group.rotation.y=yaw;
    this.shadow.position.y=.018-y;
    this.shadow.scale.set(1,1,.72+.31*this.move);
    this.shadow.material.opacity=1/(1+y*.67);
    const squash=Math.sin(landSquash*Math.PI);
    this.group.scale.set(1+.055*squash,1-.1*squash,1+.055*squash);
    const k=1-Math.exp(-dt*14);
    this.move+=(Number(!!moving)-this.move)*k;
    this.air+=(Number(y>.05)-this.air)*(1-Math.exp(-dt*24));
    this.run+=(Number(!!moving && speedMul===5 && y<=.05)-this.run)*k;
    this.clock+=dt;
    this.phase+=dt*(8.5+this.run*8+Number(speedMul===2.2)*3)*this.getSpeedMult()*this.move;
    const angle=Math.PI+(moving?direction:0)-this.parts.model.rotation.y;
    this.parts.model.rotation.y+=Math.atan2(Math.sin(angle),Math.cos(angle))*k;
    poseWalk(this.parts,this.phase,this.move,this.run*(1-this.air),this.air,flip,this.clock,
      ['skirt','labcoat','longcoat'].includes(this.role.style));
  }
}
