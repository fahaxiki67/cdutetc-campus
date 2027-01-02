// 人物统一面向 +Z，以米为单位。每个活动关节合并成一份带顶点色的几何体。
import * as T from 'three';
import { mergeGeometries } from '../vendor/utils/BufferGeometryUtils.js?v=49';

const cloth = new T.MeshStandardMaterial({ vertexColors: true, roughness: .82 });
const ivory = 0xfff6e7, ink = 0x272330, tan = 0xc78549, brass = 0xf9bf61;
const mix = (a,b,t) => new T.Color(a).lerp(new T.Color(b),t).getHex();
const dark = (c,t=.38) => new T.Color(c).multiplyScalar(1-t).getHex();
const at = (parent, x=0,y=0,z=0) => {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x,y,z);
  return g;
};

// 水平截面由下到上；每层可独立偏移中心、改变半径与圆角。
function loft(rows, n=16, power=1, warp=null) {
  const xyz=[], ids=[];
  const round = v => Math.sign(v)*Math.pow(Math.abs(v),power);
  rows.forEach(([y,w,d,x=0,z=0],j)=>{
    for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n, s=Math.sin(a), c=Math.cos(a);
      xyz.push(x+w*round(s), y+(warp?warp(c,s,j):0), z+d*round(c));
      if(j){
        const l=(j-1)*n+i, r=(j-1)*n+(i+1)%n;
        ids.push(l,r,l+n, r,r+n,l+n);
      }
    }
  });
  const end=(rows.length-1)*n;
  for(let i=1;i<n-1;i++) ids.push(0,i+1,i,end,end+i,end+i+1);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setIndex(ids);
  g.computeVertexNormals();
  return g;
}

class Batch {
  shapes=[];
  add(geo,col,x=0,y=0,z=0,rx=0,ry=0,rz=0) {
    geo.deleteAttribute('uv');
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    const rgb=new T.Color(col), colors=new Float32Array(geo.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3) rgb.toArray(colors,i);
    geo.setAttribute('color',new T.BufferAttribute(colors,3));
    this.shapes.push(geo);
  }
  oval(c,x,y,z,w,h,d,tilt=0,n=12) {
    this.add(new T.SphereGeometry(1,n,Math.max(6,n/2)).scale(w,h,d),c,x,y,z,0,0,tilt);
  }
  trim(c,pts,r,n=6) {
    const path=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p)));
    this.add(new T.TubeGeometry(path,Math.max(3,pts.length*(n<6?1:2)),r,n,false),c);
  }
  panel(c,x,y,z,w,h,d,tilt=0) {
    const k=Math.min(h*.24,w*.32,d*.45);
    this.add(loft([[-h/2,w*.43,d*.4],[-h/2+k,w/2,d/2],[h/2-k,w/2,d/2],[h/2,w*.43,d*.4]],12,.42),c,x,y,z,0,0,tilt);
  }
  geometry(){return mergeGeometries(this.shapes);}
  mount(node){node.add(new T.Mesh(this.geometry(),cloth));}
}

function portrait(node,p) {
  const b=new Batch(), {hair,skin,cut,glasses}=p;
  const cap=p.style==='cap', long=cut==='bob'||cut==='long';
  const sheen=mix(hair,0x795040,.12), fringe=cut==='crop'?.024:0;
  b.add(loft([[-.166,.046,.062,0,.025],[-.15,.092,.10,0,.018],[-.115,.13,.13,0,.01],
    [-.052,.156,.151],[.027,.162,.154],[.105,.146,.134],[.157,.084,.085]],24,.92),skin);
  for(const s of [-1,1]){
    b.oval(skin,s*.155,-.032,-.002,.031,.045,.026);
    b.oval(0xd98971,s*.165,-.035,.016,.013,.023,.008);
    b.oval(0xe99d83,s*.091,-.071,.123,.026,.011,.007,s*-.12);
    b.oval(ink,s*.063,-.026,.142,.014,.023,.009);
    b.oval(ivory,s*.063-.003,-.018,.15,.0046,.005,.002);
    b.trim(hair,[[s*.036,.014,.152],[s*.064,.022,.143],[s*.09,.017,.132]],.005);
    if(glasses){
      b.add(new T.TorusGeometry(.046,.005,6,24).scale(1.16,.95,1),ink,s*.066,-.027,.158,0,s*.22);
      b.trim(ink,[[s*.116,-.02,.147],[s*.164,-.013,.064],[s*.17,.002,-.018]],.004);
    }
  }
  if(glasses) b.trim(ink,[[-.016,-.019,.166],[0,-.014,.169],[.016,-.019,.166]],.0045);
  b.oval(mix(skin,0xe59779,.4),0,-.056,.149,.014,.013,.012);
  b.trim(0x914f44,[[-.029,-.093,.14],[0,-.102,.14],[.029,-.093,.14]],.0046);

  // 后脑到前额的连续发际线，侧分刘海与鬓角。
  b.add(loft([[-.014,.145,.117,0,-.015],[.002,.171,.172,0,-.007],[.038,.183,.18,0,-.007],[.098,.173,.17,0,-.009],
    [.16,.133,.136,-.01,-.008],[.193,.074,.08,-.014,-.008],[.202,.013,.013,-.015,0]],28,1,
    (c,s,j)=>(Math.max(-.133,Math.min(.08,c*.168-.071))+.013*s)*[1,.92,.78,.43,.1,0,0][j]),hair);
  for(const s of [-1,1]){
    b.oval(hair,s*.155,.032,.041,.025,.077,.05,s*.11);
    if(long) b.oval(hair,s*.157,-.042,.015,.034,.156,.078,s*.06);
  }
  if(!cap){
    b.oval(sheen,-.05,.109+fringe,.118,.128,.051,.061,.39,20);
    b.oval(hair,.105,.096+fringe,.106,.082,.042,.055,-.78,16);
    if(cut==='tousled'){
      b.oval(sheen,-.073,.154,.036,.126,.044,.087,.21);
      b.oval(hair,.063,.164,.048,.09,.045,.078,-.38);
      b.oval(hair,-.043,.19,-.017,.061,.02,.022,-.51);
    }
    if(cut==='crop') b.oval(sheen,.04,.173,.075,.107,.051,.084,-.23);
  } else {
    b.add(loft([[.046,.19,.199],[.105,.192,.195],[.17,.156,.16],[.223,.058,.058]],20),p.accent);
    b.oval(p.accent,0,.052,.169,.162,.017,.125);
    b.oval(ivory,0,.11,.193,.027,.028,.005);
  }
  if(long){
    const bottom=cut==='long'?-.321:-.195;
    b.add(loft([[bottom,.13,.048,0,-.13],[bottom+.03,.18,.083,0,-.114],
      [-.086,.188,.113,0,-.079],[.062,.172,.133,0,-.063],[.142,.121,.095,0,-.045]],20),hair);
    for(const s of [-1,1]) b.oval(sheen,s*.158,-.113,-.086,.023,.135,.059,s*.075);
    if(cut==='long') {
      b.oval(0x952f35,-.14,-.065,-.174,.054,.031,.023,.38);
      b.oval(0xba4049,-.07,-.071,-.202,.052,.031,.024,-.45);
      b.oval(brass,-.105,-.068,-.211,.015,.017,.012);
    }
  }
  if(cut==='pony'||cut==='bun'){
    b.oval(hair,0,.076,-.18,.089,.088,.089);
    b.oval(p.accent,0,.075,-.235,.069,.057,.035);
  }
  b.mount(node);
}

function rucksack(b,p) {
  const c=p.bagColor||p.accent, edge=dark(c,.5), flap=mix(c,0xb8c5d8,.12);
  for(const s of [-1,1]){
    const x=s*.125;
    b.trim(edge,[[x,.15,.112],[x,.38,.11],[x,.522,.071],[x,.547,-.008],[x,.46,-.142]],.022);
    b.panel(tan,x,.283,.133,.038,.054,.014);
  }
  b.trim(edge,[[-.048,.45,-.172],[-.043,.524,-.174],[.043,.524,-.174],[.048,.45,-.172]],.013);
  b.panel(edge,0,.272,-.17,.359,.453,.155);
  b.panel(c,0,.266,-.203,.35,.435,.152);
  b.panel(flap,0,.369,-.231,.353,.192,.121);
  b.panel(tan,0,.36,-.297,.073,.064,.015,Math.PI/4);
  for(const s of [-1,1]){
    b.panel(edge,s*.011,.36,-.306,.007,.027,.004);
    b.panel(tan,s*.118,.28,-.293,.028,.097,.018);
    b.panel(brass,s*.118,.278,-.304,.034,.024,.007);
    b.panel(edge,s*.118,.278,-.308,.02,.011,.003);
  }
  b.panel(flap,0,.162,-.255,.269,.149,.105);
  b.panel(edge,0,.194,-.31,.246,.01,.008);
  b.panel(brass,.092,.178,-.318,.014,.042,.008,-.25);
  b.panel(tan,0,.075,-.208,.34,.057,.152);
}

function jacket(node,p,hemPivot) {
  const b=new Batch(), {shirt:c,style,accent}=p, edge=dark(c), slim=p.slim;
  const formal=style==='briefcase'||style==='labcoat'||style==='longcoat';
  const w=slim?.18:.202;
  b.add(loft([[-.024,.19,.129],[.006,.201,.141],[.078,w,.133],[.19,w*.89,.12],
    [.37,w*1.04,.133],[.454,w*1.07,.119],[.501,w*.91,.097],[.54,.098,.082]],18,.83),c);
  b.add(loft([[.492,.073,.068],[.675,.068,.063]],16),p.skin);
  b.add(loft([[.508,.116,.097],[.55,.098,.089],[.567,.084,.08]],16),formal?ivory:edge);
  if(style==='backpack'||style==='ponytail_pack') rucksack(b,p);
  if(style==='skirt'||style==='labcoat'||style==='longcoat'){
    const hem=new Batch();
    const skirt=style==='skirt', low=skirt?-.226:-.185;
    const cc=p.skirtColor||c;
    hem.add(loft([[low,.254,.21],[low+.024,.251,.209],[.01,.219,.162],[.1,w*1.09,.149]],24,.83,
      (co,si,j)=>j<2?-.03*Math.abs(co):0),cc);
    hem.add(loft([[.07,w*1.15,.162],[.109,w*1.105,.151]],20,.8),style==='longcoat'?0x9c6744:dark(cc));
    if(skirt){
      hem.add(loft([[low+.002,.257,.213],[low+.015,.257,.213]],24,.83,(co)=>-.03*Math.abs(co)),0x8397ac);
      for(const s of [-1,1]) b.oval(0x922e3b,s*.041,.449,.126,.053,.028,.023,s*.41);
      b.oval(brass,0,.451,.148,.015,.015,.009);
    }
    hem.mount(hemPivot);
  }
  if(formal){
    b.add(loft([[.266,.012,.015,0,.124],[.486,.091,.026,0,.102],[.518,.069,.027,0,.082]],12),p.innerColor||ivory);
    for(const s of [-1,1]) b.panel(mix(c,ivory,.18),s*.058,.397,.125,.049,.27,.026,-s*.41);
    if(style==='briefcase') b.panel(0x923941,0,.411,.14,.033,.176,.014);
    if(style==='labcoat'){
      b.panel(0x557899,-.116,.321,.119,.083,.063,.014);
      b.panel(ivory,-.116,.315,.131,.071,.03,.009);
      b.trim(edge,[[-.154,.212,-.089],[0,.212,-.129],[.154,.212,-.089]],.014);
    }
    for(let j=0;j<3;j++) b.oval(style==='labcoat'?0x9facbe:brass,0,.225-j*.071,.135,.012,.012,.007);
  } else if(style==='apron'){
    for(const s of [-1,1]) b.trim(accent,[[s*.12,.527,0],[s*.108,.48,.11],[s*.081,.328,.143]],.018);
    b.panel(accent,0,.136,.134,.307,.574,.045);
    b.panel(dark(accent,.16),0,.046,.16,.2,.122,.015);
    b.panel(c,0,.103,.17,.208,.011,.008);
  } else if(style==='badge'||style==='book'||style==='longhair'){
    for(const s of [-1,1]) b.trim(accent,[[s*.084,.52,.075],[s*.062,.41,.136],[0,.282,.14]],.008);
    b.panel(accent,0,.243,.143,.099,.088,.014);
    b.panel(ivory,0,.235,.155,.079,.048,.008);
  } else if(style!=='skirt'){
    b.trim(edge,[[0,.015,.145],[0,.19,.122],[0,.36,.135],[0,.5,.107]],.005);
    b.panel(brass,0,.451,.14,.017,.045,.013);
  }
  b.mount(node);
}

function limbs(hips,torso,p,s){
  const arm=at(torso,s*(p.slim?.205:.23),.443), elbow=at(arm,0,-.266);
  const sleeve=new Batch(), fore=new Batch(), c=p.shirt;
  sleeve.add(loft([[-.303,.061,.063],[-.26,.064,.067],[-.08,.074,.079],[0,.074,.073],[.045,.057,.056],[.065,.025,.027]],12),c);
  fore.add(loft([[-.232,.049,.052],[-.193,.054,.06],[-.052,.065,.069],[.006,.061,.063]],12),c);
  fore.add(loft([[-.249,.054,.057],[-.211,.058,.063]],12),p.style==='briefcase'?ivory:dark(c));
  fore.oval(p.skin,0,-.29,.007,.048,.076,.052);
  fore.oval(p.skin,-s*.029,-.279,.044,.023,.039,.024);
  if(s<0 && p.style==='briefcase'){
    const leather=p.accent||0x704129;
    fore.trim(leather,[[0,-.397,-.066],[0,-.306,-.055],[0,-.306,.055],[0,-.397,.066]],.014);
    fore.panel(leather,0,-.498,0,.103,.26,.354);
    fore.panel(dark(leather),-.042,-.442,0,.036,.125,.35);
    fore.panel(brass,-.063,-.495,0,.012,.038,.053);
  }
  if(s<0 && p.style==='book'){
    fore.panel(0x294857,0,-.3,.081,.21,.29,.059,.16);
    fore.panel(p.accent,0,-.296,.087,.213,.274,.043,.16);
    fore.panel(0x386678,0,-.3,.114,.21,.29,.012,.16);
    fore.panel(brass,-.008,-.246,.123,.129,.024,.006,.16);
  }
  sleeve.mount(arm); fore.mount(elbow);
  const leg=at(hips,s*.093), knee=at(leg,0,-.366);
  const thigh=new Batch(), shin=new Batch(), trousers=p.pants;
  thigh.add(loft([[-.409,.061,.064],[-.37,.078,.079],[-.21,.085,.092],[-.04,.09,.102],[.046,.076,.075]],12,.85),trousers);
  shin.add(loft([[-.335,.065,.071],[-.295,.069,.075],[-.143,.077,.088,0,-.009],[-.025,.075,.078],[.015,.07,.072]],12,.85),trousers);
  shin.add(loft([[-.322,.071,.076],[-.29,.073,.078]],12),mix(trousers,0xffffff,.06));
  const formal=p.style==='briefcase'||p.style==='longcoat', sole=formal?0x211f22:ivory;
  shin.add(loft([[-.429,.076,.133,0,.039],[-.42,.084,.145,0,.039],[-.389,.085,.145,0,.039]],16,.7),sole);
  shin.add(loft([[-.394,.084,.144,0,.039],[-.36,.081,.141,0,.036],[-.33,.074,.096],[-.304,.069,.079]],16,.75),formal?0x503831:0x313748);
  if(!formal){
    shin.panel(ivory,0,-.355,-.099,.064,.043,.019);
    shin.panel(ivory,0,-.348,.125,.098,.013,.026);
  }
  thigh.mount(leg); shin.mount(knee);
  return {s,arm,elbow,leg,knee};
}

export function makePerson(p){
  const model=new T.Group(), pivot=at(model,0,.795), torso=at(pivot), head=at(torso,0,.739);
  model.scale.set(.84,p.height||.92,.84);
  portrait(head,p);
  const hemPivot=at(pivot);
  jacket(torso,p,hemPivot);
  const sides=[-1,1].map(s=>limbs(pivot,torso,p,s));
  let tail;
  if(p.cut==='pony'){
    tail=at(head,0,.076,-.229);
    const b=new Batch();
    b.add(loft([[-.295,.034,.025,.033,-.052],[-.258,.062,.041,.012,-.067],[-.14,.078,.064,0,-.068],[-.045,.067,.056,0,-.039],[.012,.04,.036]],14),p.hair);
    b.mount(tail);
  }
  return {model,pivot,torso,head,sides,tail,hemPivot};
}

// 正向为 +Z，肩关节绕 X 正转将双手带到背后；三倍速才切入俯身冲刺。
export function poseWalk(person,phase,move,run,air,flip,clock,coat=false) {
  const {pivot,torso,head,sides,tail}=person;
  const stride=Math.sin(phase), beat=Math.cos(phase*2);
  const step=move*(1-air);
  pivot.position.y=.795 + step*(-.019+.018*beat+run*.018) + .004*Math.sin(clock*2.4);
  pivot.rotation.x=flip;
  // 下摆随迈步向前摆动，跨步或抬膝时为大腿留出额外空间。
  if (coat) {
    person.hemPivot.rotation.x = -step*(.07+.095*run)-.31*air;
    person.hemPivot.scale.z = 1 + step*(.085+.15*run)*Math.abs(stride)+.46*air;
  }
  const lean=.057*step+run*(.64+.025*beat)+air*.13;
  torso.rotation.set(lean,.105*step*stride*(1-run*.7),.037*step*stride);
  head.rotation.set(-lean*.76,-torso.rotation.y*.65,-torso.rotation.z*.72);
  if(tail) tail.rotation.x=-.14-.14*move-.73*run+.11*beat*step;
  for(const {s,arm,elbow,leg,knee} of sides){
    const swing=s*stride, bend=Math.max(0,s*Math.cos(phase));
    const drive=coat?.29:.49;
    leg.rotation.x=step*(-swing*(drive+run*(coat?.095:.29))-.07-run*(coat?.1:.25))+air*(s<0?-.95:.34);
    knee.rotation.x=.055+step*(.12+bend*(.48+.88*run))+air*(s<0?.9:1.1);
    const sweep=swing*.41*step+.06;
    arm.rotation.x=sweep*(1-run-air)+run*(1.06+.052*beat+s*.034*stride)-air*1.19;
    arm.rotation.z=s*(.098+run*.32+air*.44);
    elbow.rotation.x=-.15-.19*step*(1-run)+run*.09-air*.27;
  }
}

export function guideProfile(p){
  const cut=['tousled','bun','crop','side','bob','crop','long','pony','bun','side'][p.order-1]||'side';
  return {...p,style:p.accessory,skin:0xf2bf99,cut,glasses:[2,4,5,7].includes(p.order),
    slim:['bun','bob','long','pony'].includes(cut),height:.9};
}
export function poseGuide(person,t,wave,p){
  person.head.rotation.set(.035*Math.sin(t*2),.08*Math.sin(t),-.07*wave);
  person.torso.rotation.y=.034*Math.sin(t*1.3);
  for(const {s,arm,elbow} of person.sides){
    const w=s>0?wave:0;
    arm.rotation.set(-.06-w*.36,0,s*(.105+1.29*w));
    elbow.rotation.set(p.accessory==='book'&&s<0?-1.12:-.15,0,w*(1.43+.31*Math.sin(t*7.2)));
  }
}

// 远处每人 40 面；衣服和肤色分层合批，保留原来的各色上装。
export function farShapes(){
  const top=new Batch(), base=new Batch();
  const open=(y,w,d,h,W,D,n)=>{
    const g=loft([[y,w,d],[h,W,D]],n,.7);
    g.setIndex(Array.from(g.index.array.slice(0,n*6)));
    return g.rotateY(Math.PI/n);
  };
  top.add(open(.69,.22,.14,1.21,.255,.148,4),0xffffff);
  for(const s of [-1,1]){
    top.add(open(.67,.077,.083,1.19,.088,.09,3),0xffffff,s*.208);
    base.add(open(0,.092,.1,.74,.116,.13,3),0x384253,s*.087);
  }
  const head = new T.OctahedronGeometry(.169).scale(.94,1.26,.98);
  head.setIndex(Array.from({length:head.attributes.position.count},(_,i)=>i));
  base.add(head,0xedbc96,0,1.348,0);
  const hair = new T.Color(0x302529);
  for(let i=0;i<head.attributes.position.count;i+=3){
    if(head.attributes.position.getY(i) > 1.35 || head.attributes.position.getY(i+1) > 1.35 || head.attributes.position.getY(i+2) > 1.35) {
      for(let j=i;j<i+3;j++) head.attributes.color.setXYZ(j,hair.r,hair.g,hair.b);
    }
  }
  return [top.geometry(),base.geometry()];
}
let farGuideParts;
export function guideProxy(c){
  farGuideParts ||= farShapes();
  const g=new T.Group();
  g.add(new T.Mesh(farGuideParts[0],new T.MeshStandardMaterial({color:c})), new T.Mesh(farGuideParts[1],cloth));
  return g;
}

// 近景师生复用衣服、手臂、头部和下肢。每一类只提交一次实例绘制。
export function crowdShapes(){
  const shirt=new Batch(), sleeve=new Batch(), leg=new Batch();
  const heads=[new Batch(),new Batch()];
  shirt.add(loft([[.67,.158,.104],[.71,.175,.11],[.865,.156,.106],[1.09,.183,.113],[1.16,.157,.097],[1.205,.071,.063]],10),0xffffff);
  shirt.add(loft([[1.168,.09,.083],[1.218,.072,.071]],10),0xbebebe);
  sleeve.add(loft([[-.464,.042,.047],[-.226,.054,.055],[0,.062,.067],[.054,.032,.033]],8),0xffffff);
  sleeve.add(loft([[-.483,.042,.045],[-.447,.048,.05]],8),0xbdbdbd);
  leg.add(loft([[-.639,.058,.061],[-.46,.063,.067],[-.36,.063,.067],[-.119,.074,.091],[.018,.078,.085]],8),0x384253);
  leg.add(loft([[-.716,.066,.114,0,.03],[-.683,.069,.12,0,.03],[-.628,.058,.071]],8),0x282c34);
  leg.add(loft([[-.714,.067,.115,0,.03],[-.695,.07,.12,0,.03]],8),ivory);
  heads.forEach((b,i)=>{
    const skin=i?0xf1bf97:0xe9ad85, hair=i?0x402c25:0x282128;
    b.add(loft([[1.177,.053,.053],[1.27,.052,.05]],8),skin);
    b.oval(skin,0,1.35,0,.138,.147,.137,0,12);
    b.add(loft([[1.327,.141,.112,0,-.034],[1.404,.153,.147,0,-.003],[1.485,.128,.13],[1.525,.068,.073]],12,1,(c,s,j)=>j===0?.101*c:0),hair);
    b.oval(hair,-.042,1.446,.094,.111,.044,.056,.36,8);
    for(const s of [-1,1]) {
      b.oval(ink,s*.053,1.34,.124,.011,.018,.008,0,6);
      b.oval(skin,s*.132,1.328,0,.022,.033,.023,0,6);
    }
    b.trim(0x904039,[[-.02,1.29,.124],[0,1.284,.123],[.02,1.29,.124]],.004);
    if(i){
      b.oval(hair,0,1.413,-.143,.066,.059,.063,0,8);
      b.oval(hair,0,1.309,-.18,.07,.144,.049,-.1,8);
      b.oval(0xb42c3a,0,1.399,-.18,.06,.026,.05,0,8);
    }else{
      b.panel(0x3f4b60,0,.908,-.133,.291,.367,.155);
      b.panel(0x526075,0,.861,-.201,.229,.167,.074);
      for(const s of [-1,1]) b.trim(0x354059,[[s*.109,.832,.087],[s*.11,1.107,.094],[s*.11,1.185,0],[s*.11,1.065,-.12]],.018);
    }
  });
  const hand=new Batch();
  hand.oval(0xedb68e,0,-.511,0,.04,.061,.045,0,8);
  return [shirt,sleeve,hand,leg,...heads].map(b=>b.geometry());
}

// 反光背心及弯曲握住扫帚的手臂与躯干合批。
export function workerShapes(){
  const vest=new Batch(),hat=new Batch(),face=new Batch(),legs=new Batch();
  vest.add(loft([[-.51,.452,.463],[-.44,.485,.5],[.32,.485,.5],[.43,.399,.38],[.5,.174,.24]],12),0xf27316);
  for(const s of [-1,1]){
    const target=s>0?[.61,-.194,.785]:[-.589,-.49,.19];
    vest.trim(0x375774,[[s*.405,.354,0],[s*.596,.063,.056],target],.137,5);
    vest.oval(0xedb494,...target,.112,.093,.207,0,7);
    vest.trim(0xd7e856,[[s*.26,.389,-.29],[s*.26,.45,0],[s*.26,.37,.32],[s*.26,-.352,.42]],.042,4);
  }
  face.oval(0xe9b28c,0,0,0,.526,.554,.523,0,10);
  face.oval(0x332a28,0,.19,-.128,.54,.434,.478,0,8);
  for(const s of [-1,1]) face.oval(ink,s*.191,-.04,.484,.046,.068,.037,0,6);
  face.trim(0x8f503e,[[-.119,-.207,.461],[0,-.239,.466],[.119,-.207,.461]],.017,4);
  hat.add(loft([[-.48,.49,.49],[-.2,.51,.51],[.13,.341,.341],[.79,.272,.272]],14),0xd8bc7a);
  hat.add(loft([[-.04,.354,.354],[.24,.338,.338]],14),0xbb5624);
  legs.add(loft([[-.47,.4,.419],[-.21,.424,.44],[.44,.53,.536],[.54,.41,.42]],8),0x2f435c);
  legs.add(loft([[-.52,.511,.738,0,.14],[-.438,.52,.761,0,.15],[-.373,.406,.49]],10),ink);
  return [vest,face,hat,legs].map(b=>b.geometry());
}
