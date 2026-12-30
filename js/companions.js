// 每片区一条步行环线，按节点编号补上岔路。伴兽与少年共用路程参数，
// 各自独立采样地面。转身只改变朝向，伴兽不会绕着主人穿到路对面。
export const walks = [
  {name:'南坡', offset:[-.79,-.2], points:[
    [521.1,286],[519.85,291],[519.25,291],[520.4,286],
    [522.15,281],[525,268],[526,268],[522.9,280]], forks:[[0,3],[4,7]]},
  {name:'西校门', offset:[.66,.47], points:[
    [18,-34],[25,-43],[32,-52],[41,-63],[37,-63],[29,-53],[23,-46],[16,-37]], forks:[[1,6],[2,5]]},
  {name:'沫若湖', offset:[.15,-.81], points:[
    [146,-83],[157,-80.8],[174,-77],[182,-75.6],[174,-75.8],[157,-79.6],
    [144,-82],[129,-85.3],[112,-89],[129,-86.5]], forks:[[0,6],[1,5],[2,4]]},
  {name:'图书馆与影院前坪', offset:[0,.84], points:[
    [762,-59],[772,-61],[780,-54],[772,-51],[756,-53],[742,-53.8],
    [725,-57],[714,-60],[731,-63],[750,-61]], forks:[[0,4],[1,3],[5,9],[6,8]]},
  {name:'一教', offset:[.78,0], points:[
    [795.6,-220],[795.3,-209],[795,-197],[794.7,-186],[793.9,-197],
    [794.95,-209],[795,-220],[795,-234],[796,-241],[796.2,-232]], forks:[[0,6],[1,5],[2,4]]},
  {name:'二食堂', offset:[.63,-.49], points:[
    [602,-275],[608,-267],[614,-260],[619,-257],[615,-265],
    [609,-272],[603,-280],[596,-289],[593,-286],[597,-281]], forks:[[0,6],[1,5],[2,4]]},
  {name:'运动场', offset:[.81,0], points:[
    [799,132],[799,144],[799,155],[798,159],[798,148],
    [798,134],[798,120],[798,105],[799,111],[799,122]], forks:[[0,5],[1,4],[6,9]]},
  {name:'半亩园', offset:[0,.77], points:[
    [486,-48.5],[496,-48],[506,-47.8],[520,-48],[506,-50],[494,-50.2],
    [483,-50.4],[470,-50.6],[465,-48],[475,-48.6]], forks:[[0,6],[1,5],[2,4]]}
];

export function wanderers(random=Math.random){
  const pick=list=>list[Math.floor(random()*list.length)];
  const zones=walks.slice();
  const pairs=[];
  while(zones.length){
    const zone=zones.splice(Math.floor(random()*zones.length),1)[0];
    const {points,forks,offset}=zone, n=points.length;
    const links=points.map((_,i)=>[(i+n-1)%n,(i+1)%n]);
    for(const [a,b] of forks){links[a].push(b);links[b].push(a)}
    // 南坡先从红拱门附近向街口走，让初次进校就有机会遇见一对。
    let from=0,to=zone.name==='南坡'?1:pick(links[0]),distance=0,wait=0,cooldown=0,pace=1.15+.48*random();
    const pair={zone:zone.name,x:points[0][0],z:points[0][1],px:0,pz:0,phase:random()*6.28,
      yaw:0,walk:1,wave:0,step};
    function step(dt,viewer){
      const dx=viewer.x-pair.x,dz=viewer.z-pair.z,near=Math.hypot(dx,dz);
      cooldown=Math.max(0,cooldown-dt);
      if(near<5.2 && !cooldown && wait<=0){
        wait=1.6+random()*.8;cooldown=22+random()*12;
      }
      const greet=wait>0 && near<7 && cooldown>16;
      wait=Math.max(0,wait-dt);
      const [x,z]=points[from], [bx,bz]=points[to];
      const vx=bx-x,vz=bz-z,len=Math.hypot(vx,vz);
      const turn=greet && near>.5?Math.atan2(dx,dz):Math.atan2(vx,vz);
      const diff=turn-pair.yaw;
      pair.yaw+=Math.atan2(Math.sin(diff),Math.cos(diff))*(dt?1-Math.exp(-9*dt):1);
      const advance=wait>0?0:Math.min(len-distance,dt*pace);
      distance+=advance;
      pair.phase+=advance*5.7;
      const blend=1-Math.exp(-10*dt);
      pair.walk+=((advance>0?1:0)-pair.walk)*blend;
      pair.wave+=((greet?1:0)-pair.wave)*blend;
      pair.x=x+vx*distance/len;pair.z=z+vz*distance/len;
      pair.px=pair.x+offset[0];pair.pz=pair.z+offset[1];
      if(distance>=len){
        const prev=from;from=to;distance=0;
        to=pick(links[from].filter(i=>i!==prev));
        pace=1.06+.62*random();
        if(random()<.32)wait=.65+random()*1.8;
      }
    }
    step(0,{x:Infinity,z:Infinity});pairs.push(pair);
  }
  return pairs;
}
