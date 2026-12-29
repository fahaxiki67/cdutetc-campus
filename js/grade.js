// Only edit render heights. The source DEM and survey/annotation coordinates stay intact.
// A point is supported by exactly three grid vertices. Project positive penetrations
// onto those vertices with barycentric weights. Lowering cannot undo a previous cut.
export function lowerAt(t,x,z,limit){
 const a=(x-t.renderMinX)/t.renderStepX,b=(z-t.renderMinZ)/t.renderStepZ;
 const i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j,n=t.renderNZ;
 if(i<0||i>=t.renderNX-1||j<0||j>=n-1)return;
 const k=i*n+j,H=t.meshVertY;
 const left=u+v<=1,ia=left?k:k+n+1,ib=k+n,ic=k+1;
 const wa=left?1-u-v:u+v-1,wb=left?u:1-v,wc=left?v:1-u;
 const over=wa*H[ia]+wb*H[ib]+wc*H[ic]-limit;
 if(over<.0001)return;
 const scale=over/(wa*wa+wb*wb+wc*wc);
 H[ia]-=scale*wa;H[ib]-=scale*wb;H[ic]-=scale*wc;
}
export function seatPads(t,doors){
 function footprint(x,z,w,d,y,yaw){
   const c=Math.cos(yaw),s=Math.sin(yaw);
   const cut=(u,v)=>lowerAt(t,x+c*u+s*v,z-s*u+c*v,y);
   const n=Math.ceil(w/.35),m=Math.ceil(d/.35);
   for(let i=0;i<=n;i++){const u=w*(i/n-.5);cut(u,-d/2);cut(u,d/2)}
   for(let j=0;j<=m;j++){const v=d*(j/m-.5);cut(-w/2,v);cut(w/2,v)}
   const R=Math.hypot(w,d)*.5;
   for(let a=Math.ceil((x-R-t.renderMinX)/t.renderStepX);a<=(x+R-t.renderMinX)/t.renderStepX;a++)
   for(let b=Math.ceil((z-R-t.renderMinZ)/t.renderStepZ);b<=(z+R-t.renderMinZ)/t.renderStepZ;b++){
     const X=t.renderMinX+a*t.renderStepX,Z=t.renderMinZ+b*t.renderStepZ;
     if(t.pointInOBB(X,Z,x,z,w,d,yaw))lowerAt(t,X,Z,y);
   }
 }
 for(const b of t.houseObbs)if(Number.isFinite(b.baseRelY))footprint(b.x,b.z,b.w+.32,b.d+.32,b.baseRelY-.028,b.rot||0);
 for(const p of doors){
   const a=(t.bundle.buildings.find(b=>b.id===p.bid)?.rot||0)+(p.outYawLocal||0);
   footprint(p.x+Math.sin(a)*1.2,p.z+Math.cos(a)*1.2,p.bid==='bld_lib'?10.45:4.25,7.4,p.padRelY-.32,a);
 }
}
export function finishRoadBed(campus){
 const t=campus.terrain,triangles=new Set();
 for(const group of campus._roadTriBuckets.values())for(const f of group)triangles.add(f);
 for(const p of triangles){
   for(let i=0;i<=8;i++)for(let j=0;j<=8-i;j++){
     const k=8-i-j,x=(i*p.ax+j*p.bx+k*p.cx)/8,z=(i*p.az+j*p.bz+k*p.cz)/8;
     lowerAt(t,x,z,(i*p.ay+j*p.by+k*p.cy)/8-.05);
   }
 }
 const g=t.mesh.geometry;
 for(let i=0;i<t.meshVertY.length;i++)g.attributes.position.setY(i,t.meshVertY[i]);
 g.attributes.position.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();
}
export function smoothRows(rows){
 // Limit crossfall while respecting the overall uphill/downhill alignment.
 const axis=rows.map(([a,m,b])=>({x:m.x,z:m.z,y:(a.y+2*m.y+b.y)/4}));
 for(let i=0;i<rows.length;i++){
   const [a,m,b]=rows[i],p=axis[i];let sum=0,weight=0;
   for(let j=Math.max(0,i-8);j<=Math.min(rows.length-1,i+8);j++){
     const q=axis[j],w=Math.max(0,1-Math.hypot(q.x-p.x,q.z-p.z)/7);
     sum+=w*q.y;weight+=w;
   }
   const y=sum/weight;
   const bank=Math.min(.12,Math.hypot(a.x-b.x,a.z-b.z)*.012);
   const slope=Math.max(-bank,Math.min(bank,(b.y-a.y)/2));
   a.y=y-slope;b.y=y+slope;m.y=y+.012;
 }
}
