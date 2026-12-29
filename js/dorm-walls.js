import * as THREE from 'three';

// Trial alignments in the campus coordinate system. P0223 shows a low open
// parapet, P0237 a planted court, P0240 an open forecourt. These photos do
// not resolve the rear boundaries. Keep shared lanes outside the enclosures.
const plans={
  半亩园:[
    [[468,-42],[501,-42],[501,51],[498,51],[498,97],[464,97],[464,1],[468,1],[468,-42]],
    [[510,-44],[545,-44]],
    [[510,-44],[510,10],[505,10],[505,58],[507,58],[507,98]]],
  晨曦园:[
    [[642,-43],[675,-43],[675,18],[642,18],[642,-43]],
    [[680,-41],[709,-41],[709,21],[680,21],[680,-41]],
    [[708,-42],[735,-42],[735,16],[711,16]]],
  芳林园:[
    [[86,-44],[166,-57],[170,-30],[154,-27]],
    [[88,-43],[91,-15],[127,-20]],
    [[93,28],[125,-15],[165,-41],[220,-5],[207,15]],
    [[92,31],[143,64],[156,47],[170,42],[192,17]],
    [[194,24],[251,24],[251,51],[247,57],[247,80],[181,80],[181,55],[194,54],[194,24]],
    [[163,87],[241,87],[241,114],[199,114],[163,103],[163,87]],
    [[236,7],[236,-60],[305,-60],[305,7],[236,7]]],
  万景园:[
    [[20,-342],[80,-342],[80,-303],[29,-303],[20,-326],[20,-342]],
    [[35,-286],[79,-286],[79,-263],[35,-263],[35,-286]],
    [[80,-339],[145,-339],[145,-280],[84,-280],[84,-300]],
    [[149,-340],[179,-340],[179,-309],[208,-309],[208,-195],[174,-195],[174,-291],[149,-291],[149,-340]],
    [[244,-314],[292,-337],[354,-329],[366,-282],[317,-261],[288,-273],[268,-276],[244,-300],[244,-314]]]
};
export function buildDormWalls(campus,wallM,capM,ironM){
 const {terrain,kp}=campus;
 const portals=[...kp.doorVestibuleCapsV2,...kp.interiorTriggers,...(kp.teleportSpots||[]),...(kp.stamps||[]),...(kp.npcs||[])];
 const obstacles=[...campus.walkableExtraSteps,...campus.stairStepsAudit.map(s=>({...s,depth:s.depth||s.d}))];
 const dist=(x,z,[ax,az,bx,bz])=>{
   const dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
   return Math.hypot(x-ax-dx*t,z-az-dz*t);
 };
 // 南校门内的宿舍路段。西侧以临路高墙替代原院墙，东侧在折返石梯前留口。
 // 坡脚商铺、医院一段沿用原状。高度和开口依据回忆与现有模型推定。
 const audit=campus.dormWalls=[],slope=campus.slopeWalls=[];
 const road=campus.bundle.roads.find(r=>r.id==='road_campus_lishi');
 const routes={...plans};
 if(road)for(const side of [-1,1]){
   const spans=side<0?[[92,41],[35,20]]:[[96,87],[81,27]];
   routes[side<0?'南坡西':'南坡东']=spans.map(([from,to])=>{
     const n=Math.ceil((from-to)/9);
     return Array.from({length:n+1},(_,i)=>{
       const z=from+(to-from)*i/n;
       const j=road.points.findIndex(p=>p[2]<=z);
       const [x0,,z0]=road.points[j-1],[x1,,z1]=road.points[j];
       const dx=(x1-x0)/(z1-z0);
       return [x0+(z-z0)*dx+side*7.64*Math.hypot(1,dx),z];
     });
   });
 }
 let uphill=false,height=1.86,sign=1;
 const clear=(x,z)=>{
   if(campus._roadClearanceAt(x,z)<1.06||terrain.isWater(x,z)||campus.deckAt(x,z))return false;
   if(portals.some(p=>Math.abs(x-p.x)<5.3&&Math.hypot(x-p.x,z-p.z)<5.3))return false;
   if(campus.entrancePaths.some(p=>dist(x,z,p)<2.3))return false;
   if(terrain.allObbs.some(b=>Math.abs(b.x-x)<Math.max(b.w,b.d)+2&&terrain.pointInOBB(x,z,b.x,b.z,b.w+3,b.d+3,b.rot||0)))return false;
   if(obstacles.some(b=>Math.abs(x-b.cx)<18&&terrain.pointInOBB(x,z,b.cx,b.cz,b.w+2,b.depth+2,b.rot||0)))return false;
   return !campus.barriers.some(p=>Math.abs(x-p[0])<Math.abs(p[2]-p[0])+2.5&&dist(x,z,p)<1.65);
 };
 const heights=(x,z)=>{
   const g=terrain.sampleTerrainMeshY(x,z);
   if(!uphill)return g;
   const y=campus.roadHeightAt(x-sign*6,z);
   return Math.max(g,y===null?g:y+.14);
 };
 const pillar=(x,z,y,rot)=>{
   const post=(w,h,at)=>new THREE.Matrix4().compose(new THREE.Vector3(x,at,z),rot,new THREE.Vector3(w,h,w));
   const depth=Math.max(.55,y-terrain.sampleTerrainMeshY(x,z)+.46);
   wallM.push(post(.46,height+depth+.04,y+(height-depth)/2+.02));capM.push(post(.56,.13,y+height+.10));
 };
 for(const [area,paths] of Object.entries(routes))for(const path of paths){
   uphill=area.startsWith('南坡');
   sign=area==='南坡西'?-1:1;
   height=uphill?3.35:1.86;
   const runs=[];
   for(let j=1;j<path.length;j++){
     const [x,z]=path[j-1],[endX,endZ]=path[j],dx=endX-x,dz=endZ-z,L=Math.hypot(dx,dz);
     const N=Math.ceil(L/.42),point=i=>[x+dx*i/N,z+dz*i/N];
     let start=-1;
     for(let i=0;i<=N+1;i++){
       const [u,v]=point(i);
       if(i<=N&&clear(u,v)){if(start<0)start=i;continue}
       if(start>=0&&(i-1-start)*L/N>=3.2)runs.push([...point(start),...point(i-1)]);
       start=-1;
     }
   }
   for(const [index,[x,z,endX,endZ]] of runs.entries()){
     const dx=endX-x,dz=endZ-z,L=Math.hypot(dx,dz),N=Math.ceil(L/9.4);
     const rot=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.atan2(dx,dz));
     function section(ax,az,bx,bz,start,end){
       const ay=heights(ax,az),by=heights(bx,bz),my=(ay+by)/2,span=Math.hypot(bx-ax,bz-az);
       if(span>1.1&&[.25,.5,.75].some(t=>Math.abs(heights(ax+(bx-ax)*t,az+(bz-az)*t)-ay-(by-ay)*t)>.23)){
         const mx=(ax+bx)/2,mz=(az+bz)/2;
         section(ax,az,mx,mz,start,false);
         section(mx,mz,bx,bz,false,end);
         return;
       }
       const panel=(w,h,y)=>{
         const m=new THREE.Matrix4().compose(new THREE.Vector3((ax+bx)/2,my+y,(az+bz)/2),rot,new THREE.Vector3(w,h,span+.04));
         m.elements[9]=(by-ay)*(span+.04)/span;return m;
       };
       const solid=uphill?2.08:area==='万景园'?.87:.62;
       let depth=.8;
       for(let j=0;j<=16;j++){
         const f=j/16;
         depth=Math.max(depth,ay+(by-ay)*f-terrain.sampleTerrainMeshY(ax+(bx-ax)*f,az+(bz-az)*f)+.48);
       }
       wallM.push(panel(uphill ? .36 : .28,solid+depth,(solid-depth)/2));capM.push(panel(uphill ? .44 : .36,.12,solid+.06));ironM.push(panel(1,height-.12-solid,(solid+.12+height)/2));
       if(start&&(!uphill||!index))pillar(ax,az,ay,rot);
       if(end)pillar(bx,bz,by,rot);
       (uphill?slope:audit).push({area,ax,az,bx,bz,ay,by,height,depth});
     }
     for(let i=0;i<N;i++)section(x+dx*i/N,z+dz*i/N,x+dx*(i+1)/N,z+dz*(i+1)/N,!i,i===N-1||i%2===1);
     campus.barriers.push([x,z,endX,endZ,.44]);
   }
 }
}
