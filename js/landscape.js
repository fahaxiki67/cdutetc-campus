// 以米制坐标绘制地被，贴合既有 DEM，不增加路面或碰撞体。
import * as THREE from 'three';

function canvas(size) {
  const el = document.createElement('canvas');
  el.width = el.height = size;
  return el.getContext('2d');
}

function texture(ctx) {
  const tex = new THREE.CanvasTexture(ctx.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function softDisc(rgb, alpha) {
  const c = canvas(96);
  const g = c.createRadialGradient(48,48,0,48,48,48);
  g.addColorStop(0, 'rgba('+rgb+','+alpha+')');
  g.addColorStop(.48, 'rgba('+rgb+','+alpha*.55+')');
  g.addColorStop(1, 'rgba('+rgb+',0)');
  c.fillStyle = g;
  c.fillRect(0,0,96,96);
  return c.canvas;
}

function groundMap(terrain, campus, shrubs) {
  const size = campus.quality === 'low' ? 1536 : 2048;
  const c = canvas(size);
  const {minX,minZ,maxX,maxZ,bundle} = terrain;
  c.scale(size/(maxX-minX),size/(maxZ-minZ));
  c.translate(-minX,-minZ);
  c.fillStyle = '#c4cbbc';
  c.fillRect(minX,minZ,maxX-minX,maxZ-minZ);
  const park = c.createLinearGradient(0,-630,0,-265);
  park.addColorStop(0,'#94ac97');
  park.addColorStop(1,'#d4d6cb');
  c.fillStyle = park;
  c.fillRect(minX,minZ,maxX-minX,-265-minZ);
  function polygon(points) {
    c.beginPath();
    for (const [x,z] of points) c.lineTo(x,z);
    c.closePath();
  }
  polygon(bundle.campusBoundary2D);
  c.fillStyle = '#a4bd7d';
  c.fill();
  c.save();
  c.clip();
  const meadow = softDisc('212,220,139',.32);
  for (let i=0;i<88;i++) {
    const x=480+521*Math.sin(38*i),z=-116+317*Math.cos(13*i);
    c.drawImage(meadow,x-70,z-46,140,92);
  }
  c.restore();
  c.lineJoin='round';
  for (const lake of terrain.waterBodies) {
    if (lake.id==='water_dadu_river') continue;
    polygon(lake.polygonXZ);
    c.lineWidth=14; c.strokeStyle='#92b488'; c.stroke();
    c.lineWidth=4; c.strokeStyle='#b1c6a2'; c.stroke();
    c.fillStyle='#83ada1'; c.fill();
  }
  // 南坡处在校界外，坡脚街铺上方仍有连续的绿化边坡（含礼士路东侧上坡绿林坡面）。
  const south=bundle.roads.find(r=>r.id==='road_campus_lishi');
  if(south){
    const turf=softDisc('97,147,67',.72);
    for(const [x,,z] of south.points){
      if(z<100 || z>265) continue;
      c.drawImage(turf,x-42,z-19,96,44);
    }
  }
  const woodland = softDisc('63,109,75',.28);
  for (const t of campus.treePositions) {
    const r=t.scale*10;
    c.drawImage(woodland,t.x-r,t.z-r,2*r,2*r);
  }
  // 沿全部主干道、园区支路与大片广场庭院铺设清晰硬地过渡，消除“森林直贴楼墙”感
  for (const road of bundle.roads) {
    c.beginPath();
    for (const [x,,z] of road.points) c.lineTo(x,z);
    const padOuter = road.style === 'branch' ? 3.0 : 5.4;
    const padInner = road.style === 'branch' ? 2.0 : 4.0;
    c.lineWidth = road.w + padOuter; c.strokeStyle = '#9eab8c'; c.stroke();
    c.lineWidth = road.w + padInner; c.strokeStyle = road.style === 'plaza' ? '#e5dfd1' : '#dcd6c4'; c.stroke();
  }
  // 教学区广场、585广场、博物馆—二四食堂前坪、晨曦中片球场、南坡西侧小吃广场与商业街区、东侧半山小区院坪（退至 X=566 保留礼士路东侧绿坡）与满庭芳前院、肖坝车站前坪硬地衔接
  const hardZones = [
    [790, -280, 44, 126], [826, -366, 44, 62], [768, -358, 44, 58], [802, -405, 138, 16],
    [798, -116, 66, 54], [670, -68, 122, 18], [646, 46, 46, 82],
    [378, 194, 152, 108], [456, 173, 84, 34], [566, 184, 56, 66], [590, 298, 162, 36], [898, 404, 86, 42],
  ];
  c.fillStyle = '#ddd7c8';
  for (const [hx, hz, hw, hd] of hardZones) c.fillRect(hx, hz, hw, hd);
  for(const b of bundle.buildings) {
    if(!['sports_ground','open_paved','parking'].includes(b.cat))continue;
    c.save(); c.translate(b.x,b.z); c.rotate(-b.rot||0);
    c.fillStyle=b.id==='bld_rink_s04'?'#aaba82':'#d4d0bb';
    c.fillRect(-b.w/2-1,-b.d/2-1,b.w+2,b.d+2);
    c.restore();
  }
  for (const b of terrain.houseObbs) {
    if (!b.w || !b.d || !b.h || b.cat==='monument') continue;
    c.save(); c.translate(b.x,b.z); c.rotate(-b.rot||0);
    const rect=(d,color)=>{
      c.fillStyle=color;
      c.fillRect(-b.w/2-d,-b.d/2-d,b.w+2*d,b.d+2*d);
    };
    rect(3.5,'#a8ad94'); rect(3,'#dfd8c7');
    for(let i=6;i>0;i--) rect(i*.46,'rgba(43,50,49,.095)');
    c.restore();
  }
  const shadow = softDisc('28,55,46',.39);
  for (const t of [...campus.treePositions,...shrubs]) {
    const r=t.scale ? t.scale*4.6 : 1.9;
    c.drawImage(shadow,t.x-r,t.z-r,2*r,2*r);
  }
  const tex=texture(c);
  tex.flipY=false;
  return tex;
}

// 用固定的世界坐标做远缘消隐，移动相机时不会把校内建筑一起雾化。
export function finishLandscape(root, terrain, campus, landmarks) {
  const cover=groundMap(terrain,campus,landmarks.shrubAudit);
  const seen=new Set();
  terrain.climate={uMist:{value:new THREE.Color()},uSeason:{value:new THREE.Vector4()}};
  root.traverse(obj=>{
    const m=obj.material;
    if (!m?.isMeshStandardMaterial || seen.has(m)) return;
    seen.add(m);
    const foliage=obj.userData.isCanopyForSeason || m.userData.leaves;
    const masonry=m===landmarks.mats.get('bridgeMasonry');
    const ground=m===terrain.terrainMat;
    const water=m===terrain.waterMat;
    const lishi=obj.name==='roadsMerged_lishi';
    const branchRoad=obj.name==='roadsMerged_branch';
    const road=obj.name.startsWith('roadsMerged_') && !obj.name.endsWith('gatePaving') && !obj.name.endsWith('plazaRoad');
    const windowPane=m===campus.windowMat;
    const glass=m===landmarks.mBlueGlass || m===landmarks.mBlueGlassDark || m.userData.skylight;
    const facade=!!m.userData.baseColorHex, roof=m.userData.membrane;
    m.customProgramCacheKey=()=>windowPane?'window9':glass?'glass9':facade?'facade9':roof?'roof9':ground?'lawn9':water?'lake9':lishi?'lishi9':branchRoad?'branch9':road?'road9':masonry?'stone9':(foliage==='winter'||foliage==='hedge')?'snow9':foliage?'leaf9':'valley9';
    m.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 vSite;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        vSite = cameraPosition + mvPosition.xyz * mat3(viewMatrix);
      `);
      Object.assign(shader.uniforms,terrain.climate);
      let fs='varying vec3 vSite; uniform vec3 uMist; uniform vec4 uSeason;\n'+shader.fragmentShader;
      if(facade || roof){
        shader.vertexShader='varying vec3 localM, halfSize;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          halfSize=.5*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          localM=2.*position*halfSize;
        `);
        fs='varying vec3 localM, halfSize;\n'+fs.replace('#include <map_fragment>',facade?`
          vec3 extent=halfSize-abs(localM);
          float base=localM.y+halfSize.y;
          vec2 wall=vec2(extent.z<extent.x ? localM.x : localM.z,base);
          vec2 panel=wall/vec2(1.2,.6);
          vec2 fw=max(fwidth(panel),.001);
          vec2 groove=1.-smoothstep(vec2(0.),fw,abs(fract(panel+.5)-.5));
          float joint=max(groove.x,groove.y)*(1.-smoothstep(.05,.5,max(fw.x,fw.y)));
          float reveal=smoothstep(.06,.92,extent.y);
          diffuseColor.rgb*=.75+.25*reveal-.105*joint;
          if(base<.66)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.235,.208),.65);
        `:`
          vec2 panel=localM.xz/vec2(1.3,2.6);
          vec2 fw=max(fwidth(panel),.001);
          vec2 seam=1.-smoothstep(vec2(.0),fw+.008,abs(fract(panel+.5)-.5));
          vec2 e=halfSize.xz-abs(localM.xz);
          float roofEdge=smoothstep(.0,1.,min(e.x,e.y));
          diffuseColor.rgb*=.73+.27*roofEdge-.21*max(seam.x,seam.y)*(1.-smoothstep(.04,.48,max(fw.x,fw.y)));
          diffuseColor.rgb*=1.-uSeason.w*.23;
        `);
      }
      if(windowPane || glass) fs=fs.replace('#include <opaque_fragment>',`
        vec3 view=normalize(vViewPosition);
        vec3 ray=reflect(-view,normal)*mat3(viewMatrix);
        float shine=pow(1.-clamp(dot(view,normal),0.,1.),3.);
        float horizon=smoothstep(-.06,.15,ray.y+.042*sin(ray.x*28.+ray.z*7.));
        vec3 tint=mix(vec3(.045,.092,.089),uMist*vec3(.65,.84,1.),horizon);
        tint=mix(tint,vec3(.96,.56,.22),.25*uSeason.y*horizon);
        ${windowPane ? `
        float frame=step(.06,vMapUv.x)*step(vMapUv.x,.94)*step(.105,vMapUv.y)*step(vMapUv.y,.94);
        frame*=smoothstep(.01,.025,abs(vMapUv.y-.735))*smoothstep(.015,.03,abs(abs(vMapUv.x-.5)-.16));
        outgoingLight=mix(outgoingLight,tint,frame*(.19+.38*shine));
        `:`
        outgoingLight=mix(outgoingLight,tint,.33+.43*shine);
        outgoingLight+=vec3(.028,.06,.084)*smoothstep(10.,50.,vSite.y);
        `}
        #include <opaque_fragment>
      `);
      if (foliage) fs=fs.replace('#include <map_fragment>',`
        #include <map_fragment>
        diffuseColor.rgb/=max(diffuseColor.a,.42);
      `).replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        if(!gl_FrontFacing) normal=-normal;
      `).replace('#include <opaque_fragment>',`
        outgoingLight+=diffuseColor.rgb*.13;
        #include <opaque_fragment>
      `);
      if (foliage==='winter'||foliage==='hedge') fs=fs.replace('#include <lights_physical_fragment>',`
        float facing=(normal*mat3(viewMatrix)).y;
        float snow=smoothstep(.46,.85,facing+.12*sin(vSite.x*4.+vSite.z*3.));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.81,.88,.94),.92*snow*uSeason.z);
        #include <lights_physical_fragment>
      `);
      if (masonry) fs=fs.replace('#include <map_fragment>',`
        vec2 course=vec2(dot(vSite.xz,vec2(-.342,.94))/.92,vSite.y/.38);
        course.x+=.5*mod(floor(course.y),2.);
        vec2 joint=abs(fract(course)-.5);
        float shade=fract(sin(dot(floor(course),vec2(3.71,9.85)))*127.1);
        float seam=smoothstep(.455,.497,max(joint.x,joint.y));
        diffuseColor.rgb*=(.79+.12*shade-.16*seam+.19*texture2D(map,vMapUv).r)
                          *mix(.64,1.,smoothstep(11.62,12.27,vSite.y));
      `);
      if (ground) {
        shader.uniforms.uCover={value:cover};
        const bounds=new THREE.Vector4(terrain.minX,terrain.minZ,terrain.maxX-terrain.minX,terrain.maxZ-terrain.minZ);
        shader.uniforms.uBounds={value:bounds};
        fs='uniform sampler2D uCover; uniform vec4 uBounds;\n'+fs.replace('#include <map_fragment>',`
          vec3 lawn = texture2D(uCover,(vSite.xz-uBounds.xy)/uBounds.zw).rgb;
          float grain=1.0;
          #ifdef USE_MAP
            grain=.963+.53*texture2D(map,vMapUv).g;
          #endif
          vec2 field=vSite.xz;
          float mottling=sin(field.x*.71+sin(field.y*1.14))*cos(.68*field.y+sin(field.x*.47));
          lawn*=vec3(1.)+uSeason.y*vec3(.28,-.02,-.22)+uSeason.x*vec3(.09,.11,.025)-uSeason.w*.22;
          float frost=smoothstep(.09,.34,lawn.g+.036*mottling);
          lawn=mix(lawn,vec3(.82,.875,.92),uSeason.z*(.46+.47*frost));
          diffuseColor.rgb=lawn*(grain+.026*mottling);
        `).replace('#include <color_fragment>',`
          diffuseColor.rgb *= .90 + .21*vColor.g;
        `);
      }
      if (road) fs=fs.replace('#include <map_fragment>',`
        #include <map_fragment>
        ${lishi ? `
          vec2 joint=vec2(vSite.x-.224*(250.-vSite.z)-535.,vSite.z+.218*(vSite.x-535.));
          vec2 grid=joint/vec2(3.18,4.8);
          vec2 lines=1.-smoothstep(vec2(.001),.003+fwidth(grid),abs(fract(grid+.5)-.5));
          float seam=max(lines.x,lines.y)*(1.-smoothstep(.015,.2,fwidth(grid.y)));
          diffuseColor.rgb=(.74*diffuseColor.rgb+vec3(.435,.422,.391))*(1.-.22*seam);
        ` : branchRoad ? `diffuseColor.rgb = .62*diffuseColor.rgb + vec3(.285,.280,.262);` : `diffuseColor.rgb = .52*diffuseColor.rgb + vec3(.112,.126,.135);`}
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.67,.72,.77),.26*uSeason.z);
        diffuseColor.rgb*=1.-.39*uSeason.w;
      `).replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.27,uSeason.w);
      `).replace('#include <opaque_fragment>',`
        float wet=uSeason.w*pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);
        outgoingLight=mix(outgoingLight,uMist,.47*wet);
        #include <opaque_fragment>
      `);
      if (water) {
        shader.uniforms.uClock=terrain.waveTime;
        shader.vertexShader='attribute float shore; varying float vShore;\n'+shader.vertexShader.replace(
          '#include <begin_vertex>','#include <begin_vertex>\n vShore=shore;');
        fs='varying float vShore; uniform float uClock;\n'+fs.replace('#include <normal_fragment_maps>',`
          #include <normal_fragment_maps>
          vec2 w=vSite.xz;
          float ripple=sin(dot(w,vec2(1.8,6.3))+uClock+sin(w.x*3.))*.54
                     +sin(dot(w,vec2(-2.2,11.1))-uClock*1.3)*.28
                     +sin(w.y*19.+w.x+uClock*1.6)*.18;
          float scatter=0.;
          if(uSeason.w>.5){
            vec2 grid=w*1.45;
            float rnd=fract(52.982*fract(dot(floor(grid),vec2(.06711,.00583))));
            float age=fract(uClock*1.72+rnd);
            vec2 r=fract(grid)-.5+.18*vec2(sin(rnd*51.),cos(rnd*29.));
            float d=length(r)-age*.32;
            scatter=(1.-age)*exp(-750.*d*d)*cos(99.*d);
            ripple=ripple*1.52+scatter*2.;
          }
          normal=normalize(normal+mat3(viewMatrix)*vec3(.018*sin(w.x*6.+uClock),0.,.042*ripple));
          float sky=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
          vec3 shallow=vec3(.112,.318,.242);
          float depth=smoothstep(.0,1.,vShore+.04*ripple);
          vec3 basin=mix(shallow,diffuseColor.rgb*vec3(.54,.77,.89),depth);
          basin*=.73+.27*smoothstep(.0,.12,vShore);
          basin=mix(basin,uMist*.45,.47*uSeason.z+.38*uSeason.w);
          basin*=1.+vec3(.33,-.1,-.24)*uSeason.y;
          diffuseColor.rgb=mix(basin,uMist,sky*.54)+ripple*.013+scatter*.13;
        `);
      }
      if(water && terrain.reflection) {
        Object.assign(shader.uniforms,terrain.reflection);
        fs='uniform sampler2D uMirror; uniform mat4 uVP; uniform float uAmount,uLevel;\n'+
          fs.replace('#include <opaque_fragment>',`
            if(uAmount>0. && abs(vSite.y-uLevel)<.08){
              vec4 reflected=uVP*vec4(vSite,1.);
              vec2 st=reflected.xy/reflected.w*.5+.5;
              float rim=smoothstep(.0,.04,min(min(st.x,st.y),min(1.-st.x,1.-st.y)));
              st+=vec2(.002*sin(w.y*11.),.005*ripple+.001*sin(w.x*4.+uClock));
              vec3 reflection=texture2D(uMirror,st).rgb;
              outgoingLight=mix(outgoingLight,reflection,uAmount*rim*(.33+.50*sky));
            }
            #include <opaque_fragment>
          `);
      }
      shader.fragmentShader=fs.replace('#include <fog_fragment>',`
        #include <fog_fragment>
        vec2 gap=min(vSite.xz-vec2(-180.,-700.),vec2(1620.,800.)-vSite.xz);
        float edge=1.-smoothstep(0.,160.,min(gap.x,gap.y));
        float aerial=smoothstep(90.,550.,cameraPosition.y);
        float outer=smoothstep(560.,860.,length((vSite.xz-vec2(492.,-105.))*vec2(.96,1.38)));
        float veil=max(edge,outer*aerial*.88);
        veil=max(veil,(1.-aerial)*smoothstep(420.,1350.,vFogDepth)*.35);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(uMist,1.)).rgb,veil);
      `);
    };
  });
}

// 灰阶枝叶图集。树芯取中心不透明像素，外围叶簇共用一张带缺口的贴图。
export function leafTexture() {
  const c=canvas(384);
  let seed=27081;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function leaf(x,y,r,v) {
    const a=Math.round(v*255);
    c.fillStyle='rgb('+a+','+a+','+a+')';
    c.beginPath();
    c.ellipse(x,y,r,r*(.48+.47*random()),random()*Math.PI,0,Math.PI*2);
    c.fill();
  }
  for(let i=0;i<155;i++){
    const t=i*2.4,r=146*Math.sqrt(random()),cx=192+Math.cos(t)*r,cy=192+Math.sin(t)*r;
    const size=17+random()*23, value=.76+random()*.22;
    leaf(cx,cy,size*.8,value);
    for(let j=0;j<60;j++){
      const a=random()*Math.PI*2,k=size*Math.sqrt(random());
      leaf(cx+Math.cos(a)*k,cy+Math.sin(a)*k,2+random()*6,value+.14*random()-.12*Math.sin(a));
    }
  }
  leaf(192,192,6,.94);
  return texture(c);
}

// 树芯挡住透视空洞。外层叶片沿冠缘倾斜排布，俯视与步行均能看到自然轮廓。
export function crownGeometry(spire) {
  const pos=[],norm=[],uv=[],colors=[];
  function vertex(x,y,z,u,v,brightness) {
    const h=spire?y:.5+.5*y;
    const n=new THREE.Vector3(x,(h-.35)*1.85,z).normalize();
    const tone=(.72+.68*h)*brightness;
    pos.push(x,y,z); norm.push(n.x,n.y,n.z);
    uv.push(u,v); colors.push(tone*(.86+.24*h),tone,tone*(1.12-.28*h));
  }
  const core=new THREE.OctahedronGeometry(1,0);
  const p=core.attributes.position;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),k=spire ? .88-.34*y : 1.04;
    const angle=(i%3)*2.094;
    vertex(p.getX(i)*k,spire ? .5+.52*y : .95*y,p.getZ(i)*k,.5+.21*Math.cos(angle),.5+.21*Math.sin(angle),1.1);
  }
  core.dispose();
  function spray(angle,r,y,width,height,lean,light){
    const a=Math.cos(angle),b=Math.sin(angle);
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
      const d=r-(v-.5)*lean,s=(u-.5)*width;
      vertex(a*d-b*s,y+(v-.5)*height,b*d+a*s,u,v,light);
    }
  }
  if(spire){
    for(let i=0;i<5;i++) spray(i*2.51,.51,.34+.042*i,1.12,.68,.65,1.02);
    spray(0,.02,.82,.76,.42,.2,1.08);
    spray(1.57,.02,.82,.76,.42,.2,1.08);
  } else {
    for(let i=0;i<5;i++) spray(i*2.51,.68+.07*Math.sin(i*2),-.09+.24*Math.cos(i*3),1.39,1.35,.17+.42*(i%2),.94+.06*(i%4));
    for(let i=0;i<2;i++) spray(i*2.92,.38,.61+.05*i,1.46,.78,1.03,1.05);
  }
  const geo=new THREE.BufferGeometry();
  for(const [name,arr,n] of [['position',pos,3],['normal',norm,3],['color',colors,3],['uv',uv,2]])
    geo.setAttribute(name,new THREE.Float32BufferAttribute(arr,n));
  return geo;
}

// 仅在主湖近岸启用镜像相机。镜面与相机共用投影宽高比，裁掉水位以下的地形。
// 缓存相机矩阵；静止时只更新波纹。低配端直接使用天空散射。
export function lakeReflection(terrain, mobile, canvas) {
  const water=terrain.group.children.find(o=>o.name.startsWith('water_mohuo_group_')&&
    Math.abs(o.userData.waterRelY-11.5)<.01);
  if (!water || mobile) return ()=>{};
  const level=water.geometry.attributes.position.getY(0);

  const rt=new THREE.WebGLRenderTarget(512,320);
  const mirror=new THREE.PerspectiveCamera();
  const vp=new THREE.Matrix4(), last=new THREE.Matrix4(), proj=new THREE.Matrix4();
  const amount={value:0};
  terrain.reflection={uMirror:{value:rt.texture},uVP:{value:vp},uAmount:amount,uLevel:{value:level}};
  const eye=new THREE.Vector3(),dir=new THREE.Vector3(),plane=new THREE.Plane(),clip=new THREE.Vector4(),q=new THREE.Vector4();
  const up=new THREE.Vector3(0,1,0);
  const visible=new THREE.Frustum(),vpTemp=new THREE.Matrix4();
  let prevTime=-Infinity, prevWeather='';
  canvas.addEventListener('webglcontextrestored',()=>{prevWeather='';});
  return (renderer,scene,cam,weather)=>{
    const pos=cam.position;
    amount.value=0;
    if(pos.y<level+.12 || pos.y>92 || pos.x<14 || pos.x>537 || pos.z>85 || pos.z<-343) return;
    cam.updateMatrixWorld();
    if(!visible.setFromProjectionMatrix(vpTemp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)).intersectsObject(water))return;
    amount.value=1-THREE.MathUtils.smoothstep(pos.y,47,92);
    const now=performance.now();
    if (prevWeather===weather && proj.equals(cam.projectionMatrix) &&
        (last.equals(cam.matrixWorld) || now-prevTime<90 && eye.distanceToSquared(pos)<9)) return;
    prevTime=now; prevWeather=weather;
    last.copy(cam.matrixWorld); proj.copy(cam.projectionMatrix); eye.copy(pos);
    mirror.position.copy(pos); mirror.position.y=2*level-pos.y;
    cam.getWorldDirection(dir); dir.y*=-1;
    mirror.up.set(0,1,0).applyQuaternion(cam.quaternion); mirror.up.y*=-1;
    mirror.lookAt(dir.add(mirror.position)); mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(cam.projectionMatrix);
    vp.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    plane.set(up,-level+.025).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(...plane.normal.toArray(),plane.constant);
    const p=mirror.projectionMatrix.elements;
    q.set((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
    clip.multiplyScalar(2/clip.dot(q));
    p[2]=clip.x;p[6]=clip.y;p[10]=clip.z+1;p[14]=clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    const previous=renderer.getRenderTarget();
    const mat=terrain.waterMat;
    mat.visible=false;
    try {
      renderer.setRenderTarget(rt);
      renderer.render(scene,mirror);
    } finally {
      mat.visible=true;
      renderer.setRenderTarget(previous);
    }
  };
}
