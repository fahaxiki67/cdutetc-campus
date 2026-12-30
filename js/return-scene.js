import {wanderers} from './companions.js?v=41';
import * as T from 'three';
import {makePerson,poseGuide,poseWalk} from './people.js?v=40';

// 同一地标的相同几何合为一批。漫步接近时再建模，远离时整组隐藏。
export function makeMemories(ctx,state){
  const {worldRoot,camCtrl:c,campus}=ctx;
  const root=new T.Group();root.name='returnMemories';worldRoot.add(root);
  const shapes=[new T.BoxGeometry(),new T.SphereGeometry(.5,10,7),new T.ConeGeometry(.5,1,8)];
  const mat=new T.MeshStandardMaterial({roughness:.84});
  const dummy=new T.Object3D(),color=new T.Color();
  const anchors=[];
  function group(parent,x=0,y=0,z=0){
    const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;
  }
  function batch(parent,build){
    const parts=[[],[],[]];
    function part(kind){
      return (hex,x,y,z,w,h,d,rz=0,rx=0,ry=0)=>{
        dummy.position.set(x,y,z);dummy.scale.set(w,h,d);
        dummy.rotation.set(rx,ry,rz);dummy.updateMatrix();
        parts[kind].push([dummy.matrix.clone(),hex]);
      };
    }
    build(part(0),part(1),part(2));
    parts.forEach((list,k)=>{
      if(!list.length)return;
      const mesh=new T.InstancedMesh(shapes[k],mat,list.length);
      list.forEach(([m,h],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,color.set(h))});
      mesh.receiveShadow=true;
      parent.add(mesh);
    });
  }
  const floor=(x,z)=>c.getWalkSurfaceY(x,z);
  function site(x,z,yaw,build,condition=()=>true,radius=46){
    const item={x,z,yaw,build,condition,radius};anchors.push(item);return item;
  }
  function clear(g){
    g.traverse(o=>{
      if(o.isInstancedMesh)o.dispose();
      if(o.isSprite){o.material.map.dispose();o.material.dispose()}
    });
    g.clear();
  }
  const cream=0xfff1cc,ink=0x312737,leaf=0x468141;
  function animal(g,fur,kind){
    const dog=kind==='dog',spirit=kind==='spirit';
    const head=group(g,0,.55,.13);
    batch(g,(box,ball)=>{
      ball(fur,0,.27,0,.52,.5,.52);
      ball(cream,0,.255,.135,.37,.38,.32);
      for(const i of [-1,1]){
        ball(fur,i*.23,.24,.045,.15,.25,.18,i*.4);
        ball(cream,i*.15,.09,.17,.21,.17,.24);
      }
      ball(fur,.24,.31,-.19,.14,.46,.14,-.57);
      ball(cream,.36,.51,-.19,.145,.156,.145);
    });
    batch(head,(box,ball,cone)=>{
      ball(fur,0,0,0,.66,.55,.56);
      for(const i of [-1,1]){
        if(dog)ball(0x875333,i*.30,.05,-.02,.19,.38,.25,.22*i);
        else{
          cone(fur,.205*i,.241,0,.23,.28,.21,-i*.35);
          cone(0xeb9870,.20*i,.237,.044,.13,.175,.16,-i*.35);
        }
        ball(ink,.128*i,.006,.263,.067,.092,.047);
        ball(0xffffff,.128*i-.007,.027,.287,.022,.024,.014);
        ball(0xec906b,i*.198,-.055,.22,.093,.04,.03);
        ball(cream,.05*i,-.082,.249,.15,.112,.09);
      }
      ball(ink,0,-.05,.30,.056,.042,.035);
      if(spirit){
        ball(leaf,.045,.34,0,.055,.26,.045,-.5);
        ball(0x9ecb55,-.06,.39,0,.26,.103,.106,-.4);
        ball(0xffce4d,.12,.435,0,.14,.14,.14);
      }
    });
    return t=>{head.rotation.set(.046*Math.sin(t*2),.23*Math.sin(t*.8),.072*Math.cos(t*1.4))};
  }
  // 檐下躲雨，晴天靠近时短暂跟随，不进车道或水面。
  function pet(x,z,yaw,coat,kind){
    site(x,z,yaw,g=>{
      const nod=animal(g,coat,kind);
      let last=0;
      return (t,season)=>{
        const dt=Math.min(.08,t-last);last=t;
        const dx=c.walkPos.x-x,dz=c.walkPos.z-z;
        const d=Math.hypot(dx,dz),rain=season==='storm';
        const reach=!rain && d<6 ? Math.min(1.35,Math.max(0,d-1.3)) : 0;
        let tx=x+dx*reach/(d||1),tz=z+dz*reach/(d||1);
        if(rain && kind==='cat'){tx=x-1.18;tz=z-.24}
        if(ctx.campus.blocksWalk(tx,tz)||ctx.campus.roadHeightAt(tx,tz)!=null){tx=x;tz=z}
        const moving=Math.hypot(tx-g.position.x,tz-g.position.z)>.06;
        g.position.x+=(tx-g.position.x)*dt*3;
        g.position.z+=(tz-g.position.z)*dt*3;
        g.position.y=floor(g.position.x,g.position.z)+(moving?.038*Math.abs(Math.sin(9*t)):0);
        const a=d<6?Math.atan2(dx,dz):yaw;
        g.rotation.y+=Math.atan2(Math.sin(a-g.rotation.y),Math.cos(a-g.rotation.y))*dt*3;
        nod(t);
      };
    });
  }
  pet(517.4,296.3,1.06,0xef993f,'cat');
  pet(144,-85,-.92,0xe8b169,'dog');
  site(517,292.8,1.32,g=>{
    batch(g,(box,ball)=>{
      box(0x517f6a,0,.4,0,1.3,.79,.64);
      box(cream,0,.81,0,1.38,.09,.7);
      for(let i=-2;i<=2;i++){
        box(i%2?0xde632b:0x599d75,i*.186,.963,0,.105,.23,.105);
        box(0xffe9b3,i*.186,1.117,0,.062,.1,.062);
        box(0xfec058,i*.186,1.18,0,.07,.03,.07);
      }
      for(const x of [-1,1]){
        box(0xc54231,x,.37,0,.43,.07,.43);
        for(const dx of [-.15,.15])for(const z of [-.15,.15])box(0xb33927,x+dx,.17,z,.043,.36,.043);
      }
    });
  });
  const fantasy=()=>state.fantasy;
  for(const i of [-1,1])site(765+i*3.3,-71.2,-i*.32,g=>{
    g.scale.setScalar(1.65);
    if(i<0){
      batch(g,(box,ball)=>{
        for(const side of [-1,1])ball(0xbce8d9,.34*side,.38,-.13,.23,.48,.12,-side*.78);
        ball(0x286990,0,.37,.01,.575,.095,.58);
      });
    }else{
      batch(g,(box,ball)=>{ball(0xa13d28,0,.37,.01,.575,.095,.58);ball(0xf9c650,0,.33,.29,.105,.11,.1)});
    }
    return animal(g,i<0?0x49ada9:0xe69059,'spirit');
  },()=>fantasy()&&campus.era==='2026');
  site(516,297.5,1.07,g=>animal(g,0x82b991,'spirit'),fantasy);

  // 远处只更新行程，接近时才装配关节与伴兽。每名孩子的配色、伙伴固定。
  const pairs=wanderers();
  const palette=[0xcb6648,0x36807f,0xd3a443,0x5473a8,0x875684,0x789a53,0xc8798e,0x35586c];
  function buildPair(pair,i){
    const g=group(root);
    g.name='friend-'+i+'-'+pair.zone;
    const person=makePerson({cut:['bob','tousled','pony','crop','bun','long','side','bob'][i],
      height:.72+i%3*.04,style:'backpack',hair:[0x33241c,0x402629,0x241e26][i%3],skin:0xefbf94,
      shirt:palette[i],bagColor:palette[(i+3)%8],pants:0x303754,glasses:i===1||i===6});
    g.add(person.model);
    const pet=group(g);pet.scale.setScalar(.86);
    const wag=animal(pet,palette[(i+2)%8],'spirit');
    batch(pet,(box,ball)=>{
      ball(palette[i],0,.39,.02,.56,.107,.54);
      ball(0xffcd67,0,.34,.294,.097,.12,.08);
      for(const side of [-1,1]){
        if(i%4===0)ball(cream,.315*side,.38,-.12,.19,.4,.12,-side*.76);
        if(i%4===1)ball(palette[(i+2)%8],side*.2,.82,0,.135,.34,.12,-side*.25);
        if(i%4===2)ball(cream,.26*side,.795,0,.164,.173,.15);
        if(i%4===3)ball(palette[i],.094*side,.355,.283,.18,.115,.064,side*.3);
      }
    });
    pair.model=g;
    pair.pose=t=>{
      const {x,z,px,pz,yaw,phase,walk,wave}=pair;
      g.position.set(x,floor(x,z),z);
      person.model.rotation.y=yaw;
      poseWalk(person,phase,walk,0,0,0,t+i);
      if(wave>.025)poseGuide(person,t+i,wave,{});
      const hop=Math.abs(Math.sin(phase+.52))*walk;
      pet.position.set(px-x,floor(px,pz)-g.position.y+.105*hop,pz-z);
      pet.rotation.set(.09*Math.sin(phase*2)*walk,yaw,.095*Math.sin(phase)*walk);
      wag(t+i);
    };
  }
  let lastTick=0;
  function walkTogether(t){
    const dt=lastTick?Math.min(.1,Math.max(0,t-lastTick)):0;
    lastTick=t;
    for(let i=0;i<pairs.length;i++){
      const pair=pairs[i];
      if(fantasy())pair.step(dt,c.walkPos);
      const visible=fantasy()&&Math.hypot(c.walkPos.x-pair.x,c.walkPos.z-pair.z)<42;
      if(visible&&!pair.model)buildPair(pair,i);
      if(pair.model)pair.model.visible=visible;
      if(visible)pair.pose(t);
    }
  }
  function treeLabel(g,name){
    const cv=document.createElement('canvas');cv.width=768;cv.height=134;
    const a=cv.getContext('2d');a.fillStyle='#6a4027';a.fillRect(0,0,768,134);
    a.strokeStyle='#efcc87';a.lineWidth=4;a.strokeRect(8,8,752,118);
    a.font='bold 60px "Songti SC",serif';a.textAlign='center';a.fillStyle='#fff1cb';a.fillText(name,384,88,718);
    const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;
    const sign=new T.Sprite(new T.SpriteMaterial({map:tex}));
    sign.scale.set(2.35,.41,1);sign.position.set(0,1.31,.23);g.add(sign);
  }
  const garden=site(810,168,Math.PI,(g,season)=>{
    const winter=season==='winter',autumn=season==='autumn',spring=season==='spring';
    const green=winter?0x9bafa1:autumn?0xa0a43c:0x549d44;
    const at=(x,z)=>floor(810-x,168-z)-g.position.y;
    batch(g,(box,ball,cone)=>{
      const wood=0xa46539;
      for(let i=0;i<3;i++){
        const x=(i-1)*3.05,y=at(x,0),bed=state.beds[i];
        box(wood,x,y,0,2.68,.71,2.34);
        box(winter?0xe2eef3:0x68432b,x,y+.36,0,2.45,.08,2.1);
        for(let j=-1;j<2;j++)for(let k of [-1,1]){
          const xx=x+j*.76,zz=k*.48;
          if(!bed){box(0x825438,xx,y+.41,zz,.61,.06,.63);continue}
          const age=(Date.now()-bed.at)/86400000;
          const size=age>=3?1:age>=1?.78:.52;
          const h=(bed.type===1?1.16:.42)*size;
          box(leaf,xx,y+.4+h/2,zz,.036,h,.035);
          for(const s of [-1,1])ball(green,xx+s*size*.17,y+.4+h*.68,zz,.47*size,.1,.22*size,s*.51);
          if(bed.type===1){
            for(let j=0;j<8;j++)ball(0xffbb20,xx+Math.sin(j*.785)*.16*size,y+.4+h+Math.cos(j*.785)*.16*size,zz,.15*size,.15*size,.09);
            ball(0x773922,xx,y+.4+h,zz+.03,.23*size,.23*size,.115);
          }else if(bed.type===2){
            ball(0x39784a,xx,y+.41+.2*size,zz+.14,.48*size,.46*size,.45*size);
            for(const d of [-1,0,1])ball(0x80ac51,xx+d*.106*size,y+.41+.2*size,zz+.14,.035,.46*size,.46*size,d*.35);
          }else{
            for(const d of [-1,1])ball(0xd79c51,xx+d*.11*size,y+.45,zz+.12,.24*size,.21*size,.27*size);
            ball(0xf8e9fa,xx,y+.41+h,zz,.125,.11,.12);
          }
        }
      }
      for(let i=-5;i<=5;i++){
        const y=at(i,-2);
        box(wood,i,y+.26,-2,.11,1.28,.11);
        if(i<5)for(const h of [.32,.67])box(0xc48a4f,i+.5,y+h,-2,1.08,.1,.075);
      }
    });
    const tx=3.15,tz=-3.3;
    const tree=group(g,tx,at(tx,tz),tz);
    const age=state.tree?(Date.now()-state.tree.at)/86400000:0;
    if(state.tree){
      batch(tree,(box,ball)=>{
        box(0x714531,0,1.55,0,.32,3.4,.32);
        for(const s of [-1,1])box(0x714531,.42*s,2.35,0,.2,1.56,.2,-s*.68);
        const r=1.4+Math.min(1.25,age/20);
        for(let j=0;j<9;j++){
          const a=j*2.4;
          ball((winter?[0xe2ebf1,0x7c978e]:spring?[0xf4bfcc,0xfdd8db]:autumn?[0xe8943f,0xc95a27]:[0x468948,0x7fac48])[j%2],
           Math.sin(a)*r*.49,3.27+(j%3)*.54,Math.cos(a)*r*.39,r*1.19,r,r*1.13);
        }
      });
      treeLabel(tree,state.tree.name);
    }else{
      batch(tree,box=>box(0x8d5c38,0,.65,0,.095,1.4,.095));
      treeLabel(tree,'毕业纪念树 · 等你来种');
    }
  },()=>true,65);
  const leaving=(_,dusk)=>dusk;
  // 湖边的萤火只在毕业傍晚出现。共用一个点云，避免逐盏增加光源。
  site(145,-84,0,g=>{
    const positions=new T.BufferAttribute(new Float32Array(72*3),3);
    const geo=new T.BufferGeometry();geo.setAttribute('position',positions);
    const glow=new T.Points(geo,new T.PointsMaterial({color:0xffec85,transparent:true,opacity:.88,
      size:.074,blending:T.AdditiveBlending,depthWrite:false}));
    glow.frustumCulled=false;g.add(glow);
    return t=>{
      for(let i=0;i<72;i++){
        const phase=i*2.4+t*.55;
        positions.setXYZ(i,Math.sin(i*17)*8+Math.cos(phase),1.3+Math.sin(phase*1.4)*.74,-3+Math.cos(i*41)*4+Math.sin(phase));
      }
      positions.needsUpdate=true;glow.material.opacity=.69+.26*Math.sin(t*2);
    };
  },leaving);
  site(484,-45,0,g=>{
    // 门边的暖灯和窗户透出的光。
    const light=new T.PointLight(0xffbb66,22,8,2);
    light.position.set(-1.3,3.2,2.1);g.add(light);
  },leaving,19);
  for(const [x,z,angle] of [[486,-42,.18],[12,-39,.48],[520,289,.21]]){
    site(x,z,angle,g=>{
      batch(g,(box,ball)=>{
        for(const [x,y,z] of [[0,.28,0],[-.07,.82,0],[.8,.28,.1]]){
          box(0xb88854,x,y,z,.71,.53,.61);
          box(0xe9c896,x,y+.01,z,.11,.54,.62);
        }
        box(0x285e65,-.83,.49,.22,.58,.8,.37);
        for(const s of [-1,1]){
          ball(ink,-.83+s*.2,.077,.22,.13,.16,.14);
          box(ink,-.83+s*.13,1.1,.22,.026,.48,.024);
        }
        box(ink,-.83,1.34,.22,.32,.05,.044);
      });
    },leaving);
  }
  // 从宿舍一路走到校门的身影，只在今天或毕业傍晚出现。
  for(const [x,z,yaw] of [[524,294,-.22],[481,-42,1.57],[144,-84,.6],[10,-25,-.55]]){
    site(x,z,yaw,g=>{
      const person=makePerson({...c.walkAvatar.role});
      const ghost=new T.MeshBasicMaterial({color:0xffefcf,transparent:true,opacity:.29,depthWrite:false});
      person.model.traverse(o=>{if(o.isMesh)o.material=ghost});
      g.add(person.model);let start=-1;
      return t=>{
        if(start<0)start=t;
        const f=((t-start)%34)/8;
        person.model.visible=f<1;
        if(f>=1)return;
        ghost.opacity=.32*Math.sin(f*Math.PI);
        const dz=4-f*9;
        person.model.position.z=dz;
        person.model.position.y=floor(x+Math.sin(yaw)*dz,z+Math.cos(yaw)*dz)-g.position.y;
        person.model.rotation.y=Math.PI;
        poseWalk(person,t*6,1,0,0,0,t);
      };
    },(season,dusk)=>dusk||campus.era==='2026',17);
  }
  let lastSeason='',lastDay=-1;
  function refresh(){if(garden.node){clear(garden.node);garden.build(garden.node,lastSeason)}}
  function update(t,season,dusk){
    walkTogether(t);
    const today=Math.floor(Date.now()/3600000);
    if(lastSeason!==season||today!==lastDay){lastSeason=season;lastDay=today;refresh()}
    for(const a of anchors){
      const on=Math.hypot(c.walkPos.x-a.x,c.walkPos.z-a.z)<a.radius && a.condition(season,dusk);
      if(on&&!a.node){
        a.node=group(root,a.x,floor(a.x,a.z),a.z);a.node.rotation.y=a.yaw;
        a.tick=a.build(a.node,season);
      }
      if(a.node)a.node.visible=on;
      if(on&&a.tick)a.tick(t,season);
    }
  }
  return {root,update,refresh};
}
