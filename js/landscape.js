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
  c.fillStyle = '#92b46e';
  c.fill();
  c.save();
  c.clip();
  const meadow = softDisc('198,216,126',.34);
  const deepGrass = softDisc('84,128,72',.24);
  for (let i=0;i<88;i++) {
    const x=480+521*Math.sin(38*i),z=-116+317*Math.cos(13*i);
    c.drawImage(i%3===0?deepGrass:meadow,x-70,z-46,140,92);
  }
  c.restore();
  c.lineJoin='round';
  for (const lake of terrain.waterBodies) {
    if (lake.id==='water_dadu_river') continue;
    polygon(lake.polygonXZ);
    c.lineWidth=14; c.strokeStyle='#79a473'; c.stroke();
    c.lineWidth=4; c.strokeStyle='#96b98b'; c.stroke();
    c.fillStyle='#599488'; c.fill();
  }
  // 南坡、南门外肖坝路两侧与东门外东门巷（学院街）连续绿化边坡过渡，彻底消除南门外与东门外惨白空地
  const south=bundle.roads.find(r=>r.id==='road_campus_lishi');
  if(south){
    const turf=softDisc('92,144,68',.78);
    for(const [x,,z] of south.points){
      if(z<95 || z>316) continue;
      c.drawImage(turf,x-48,z-22,108,52);
    }
  }
  // 肖坝路南门外两侧绿化带（对照实拍 P0273：满庭芳前坪与南坡路口两侧葱翠绿带）
  const southEntranceTurf = softDisc('102,148,74', .70);
  for (const [gx, gz, rw, rh] of [[472, 294, 82, 42], [582, 308, 108, 48], [642, 326, 92, 44], [521, 333, 52, 44]]) {
    c.drawImage(southEntranceTurf, gx - rw * 0.5, gz - rh * 0.5, rw, rh);
  }
  const eastRoad=bundle.roads.find(r=>r.id==='road_ext_xueyuan');
  if(eastRoad){
    const eastTurf=softDisc('106,148,78',.66);
    for(const [x,,z] of eastRoad.points){
      if(x<970 || z>290) continue;
      c.drawImage(eastTurf,x-54,z-36,108,72);
    }
  }
  const woodland = softDisc('52,98,64',.34);
  for (const t of campus.treePositions) {
    const r=t.scale*10;
    c.drawImage(woodland,t.x-r,t.z-r,2*r,2*r);
  }
  // 沿全部主干道、园区支路与大片广场庭院铺设清晰硬地过渡 + 乐山校园标志性麦冬深绿草坪滚边（对照 P0256）
  for (const road of bundle.roads) {
    c.beginPath();
    for (const [x,,z] of road.points) c.lineTo(x,z);
    const isMainCampus = !road.id.startsWith('road_ext_') && road.style !== 'branch' && road.style !== 'plaza';
    if (isMainCampus) {
      c.lineWidth = road.w + 7.2; c.strokeStyle = '#5f8754'; c.stroke();
    }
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
  const shadow = softDisc('24,48,40',.44);
  for (const t of [...campus.treePositions,...shrubs]) {
    const r=t.scale ? t.scale*4.9 : 2.1;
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
  terrain.climate={
    uMist:{value:new THREE.Color()},
    uSeason:{value:new THREE.Vector4()},
    uWind:{value:0},
    uSunDir:{value:new THREE.Vector3(-0.55,0.74,0.38).normalize()},
    uSunColor:{value:new THREE.Color(0xfff4dc)},
  };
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
      shader.vertexShader='varying vec3 vSite; uniform float uWind; uniform vec4 uSeason;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        ${foliage ? `
        {
          vec3 wRef = (modelMatrix * vec4(0., 0., 0., 1.)).xyz;
          #ifdef USE_INSTANCING
            wRef = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
          #endif
          float gust = 1.0 + uSeason.w * 2.4;
          float phase = wRef.x * 0.13 + wRef.z * 0.17 + uWind * (1.25 + uSeason.w * 1.1);
          float bend = clamp((position.y + 0.65) * 0.52, 0.0, 1.0) * 0.052 * gust;
          transformed.x += sin(phase) * bend;
          transformed.z += cos(phase * 0.83 + 1.1) * bend * 0.72;
        }
        ` : ''}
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
        ${foliage === 'winter' ? `
        float isEvergreen = step(0.06, diffuseColor.g - diffuseColor.r);
        float winterCut = mix(0.68, 0.36, isEvergreen);
        if (diffuseColor.a < winterCut) discard;
        ` : ''}
        diffuseColor.rgb/=max(diffuseColor.a,.42);
      `).replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        if(!gl_FrontFacing) normal=-normal;
      `).replace('#include <opaque_fragment>',`
        outgoingLight+=diffuseColor.rgb*.14;
        #include <opaque_fragment>
      `);
      if (foliage==='winter'||foliage==='hedge') fs=fs.replace('#include <lights_physical_fragment>',`
        float facing=(normal*mat3(viewMatrix)).y;
        float snow=smoothstep(.42,.82,facing+.14*sin(vSite.x*3.7+vSite.z*2.9));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.91,.96),.94*snow*uSeason.z);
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
        fs='varying float vShore; uniform float uClock; uniform vec3 uSunDir, uSunColor;\n'+fs.replace('#include <normal_fragment_maps>',`
          #include <normal_fragment_maps>
          vec2 w=vSite.xz;
          float isRiver=step(vSite.y, -4.0);
          vec2 flowW=mix(w, w + vec2(-uClock*1.35, uClock*0.25), isRiver);
          float r1=sin(dot(flowW,vec2(1.45,4.8))+uClock*1.15+sin(flowW.x*1.8))*.48;
          float r2=sin(dot(flowW,vec2(-2.1,9.6))-uClock*1.45)*.30;
          float r3=sin(flowW.y*16.5+flowW.x*2.4+uClock*1.9)*.22;
          float ripple=r1+r2+r3;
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
          vec3 waveOffset=vec3(.024*sin(flowW.x*5.2+uClock*1.2)+.014*r2, 0., .048*ripple);
          normal=normalize(normal+mat3(viewMatrix)*waveOffset);
          vec3 viewDirV=normalize(vViewPosition);
          float fresnel=pow(1.-clamp(abs(dot(normal,viewDirV)),0.,1.), 2.6);
          float sky=fresnel;
          // 对照 P0252 实拍还原沫若湖温润翡翠碧玉水深渐变 + 大渡河清碧宽江水色
          vec3 shallow=vec3(.145,.365,.275);
          vec3 deepLake=vec3(.085,.255,.305);
          vec3 riverCol=vec3(.145,.335,.365);
          float depth=smoothstep(.0,1.,vShore+.035*ripple);
          vec3 basin=mix(shallow,deepLake,depth);
          basin=mix(basin,riverCol,isRiver);
          // 湖心阴影微压与岸线清浅明暗层次
          basin*=.78+.24*smoothstep(.0,.18,vShore);
          // 岸边微白动态水波泡沫细线（仅沫若湖岸线）
          float shoreFoam=(1.-isRiver)*(1.-smoothstep(.0,.095,vShore+.018*sin(w.x*3.2+w.y*2.7+uClock*2.1)))*(1.-uSeason.z*.6);
          basin=mix(basin,vec3(.78,.89,.88),shoreFoam*.34);
          // 四季水色氛围联动（金秋暖映、冬雪清冽、雷雨沉郁）
          basin=mix(basin,uMist*.42,.42*uSeason.z+.38*uSeason.w);
          basin*=1.+vec3(.24,-.04,-.18)*uSeason.y+vec3(.04,.08,.04)*uSeason.x;
          vec3 skyTint=mix(vec3(.42,.68,.86),uMist,.52);
          diffuseColor.rgb=mix(basin,skyTint,fresnel*.48)+ripple*.016+scatter*.14;
        `).replace('#include <opaque_fragment>',`
          // 物理太阳波光碎金闪烁（桌面/手机与大渡河全水域生效）
          {
            vec3 wNorm=normalize(normal*mat3(viewMatrix));
            vec3 wView=normalize(cameraPosition-vSite);
            vec3 halfV=normalize(wView+normalize(uSunDir));
            float specWide=pow(max(dot(wNorm,halfV),0.),48.)*.24;
            float specSharp=pow(max(dot(wNorm,halfV),0.),260.)*1.05;
            float glintMask=(1.-uSeason.w*.85)*(1.-uSeason.z*.55);
            outgoingLight+=uSunColor*(specWide+specSharp)*glintMask;
          }
          #include <opaque_fragment>
        `);
      }
      if(water && terrain.reflection) {
        Object.assign(shader.uniforms,terrain.reflection);
        fs='uniform sampler2D uMirror; uniform mat4 uVP; uniform float uAmount,uLevel;\n'+
          fs.replace('#include <opaque_fragment>',`
            if(uAmount>0. && abs(vSite.y-uLevel)<.16){
              vec4 reflected=uVP*vec4(vSite,1.);
              if(reflected.w>0.01){
                vec2 st=reflected.xy/reflected.w*.5+.5;
                float rim=smoothstep(.0,.035,min(min(st.x,st.y),min(1.-st.x,1.-st.y)));
                st+=vec2(.0024*sin(w.y*9.5+uClock*.8),.0055*ripple+.0014*sin(w.x*4.2+uClock));
                vec3 reflection=texture2D(uMirror,clamp(st,0.002,0.998)).rgb;
                outgoingLight=mix(outgoingLight,reflection,uAmount*rim*(.34+.52*sky));
              }
            }
            #include <opaque_fragment>
          `);
      }
      shader.fragmentShader=fs.replace('#include <fog_fragment>',`
        #include <fog_fragment>
        vec2 gap=min(vSite.xz-vec2(-180.,-700.),vec2(1620.,800.)-vSite.xz);
        float edge=1.-smoothstep(0.,150.,min(gap.x,gap.y));
        float aerial=smoothstep(110.,580.,cameraPosition.y);
        float outer=smoothstep(680.,1080.,length((vSite.xz-vec2(492.,-105.))*vec2(.95,1.32)));
        float veil=max(edge,outer*aerial*.82);
        veil=max(veil,(1.-aerial)*smoothstep(480.,1450.,vFogDepth)*.30);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(uMist,1.)).rgb,veil);
      `);
    };
  });
}

// 灰阶写实枝叶图集（0 新增纹理，升级 512 细腻多层明暗叶簇与细枝阴影，告别生硬团块感）。
export function leafTexture() {
  const c=canvas(512);
  let seed=27081;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function leaf(x,y,rx,ry,ang,v) {
    const a=Math.max(40,Math.min(255,Math.round(v*255)));
    c.fillStyle='rgb('+a+','+a+','+a+')';
    c.beginPath();
    c.ellipse(x,y,rx,ry,ang,0,Math.PI*2);
    c.fill();
  }
  // 底层暗部细枝与深阴影叶簇，撑出冠内纵深
  c.strokeStyle='rgba(88,88,88,0.85)';
  c.lineWidth=4;
  for(let b=0;b<10;b++){
    const ang=b*0.628+0.2, len=150+random()*45;
    c.beginPath(); c.moveTo(256,256); c.lineTo(256+Math.cos(ang)*len,256+Math.sin(ang)*len); c.stroke();
  }
  for(let i=0;i<195;i++){
    const t=i*2.39996, r=196*Math.sqrt((i+1)/198), cx=256+Math.cos(t)*r, cy=256+Math.sin(t)*r;
    const distRatio=r/200;
    const baseVal=.56+(1-distRatio)*.20+random()*.18;
    const clusterSz=16+random()*24;
    leaf(cx,cy,clusterSz*.78,clusterSz*.54,random()*Math.PI,baseVal);
    const subN=distRatio>.72?32:44;
    for(let j=0;j<subN;j++){
      const a=random()*Math.PI*2, k=clusterSz*Math.sqrt(random());
      const lx=cx+Math.cos(a)*k, ly=cy+Math.sin(a)*k;
      const lr=3.2+random()*6.8;
      const shade=baseVal+.19*random()-.14*Math.sin(a)-.08*distRatio;
      leaf(lx,ly,lr,lr*(.42+.36*random()),a+random()*.6,shade);
    }
  }
  // 中心不透明实心区（供绿篱与树芯复用）
  leaf(256,256,14,14,0,.92);
  return texture(c);
}

// 多团簇立体树冠：内收柔化树芯（彻底藏入蓬松叶簇内零八面体硬角）+ 三层错落叶簇（严控 22/20 tris）。
export function crownGeometry(spire) {
  const pos=[],norm=[],uv=[],colors=[];
  function vertex(x,y,z,u,v,brightness) {
    const h=spire?y:.5+.5*y;
    const n=new THREE.Vector3(x,(h-.30)*1.78,z).normalize();
    const tone=(.64+.72*h)*brightness;
    pos.push(x,y,z); norm.push(n.x,n.y,n.z);
    uv.push(u,v); colors.push(tone*(.88+.22*h),tone,tone*(1.06-.22*h));
  }
  const core=new THREE.OctahedronGeometry(1,0);
  const p=core.attributes.position;
  for(let i=0;i<p.count;i++){
    const x0=p.getX(i), y0=p.getY(i), z0=p.getZ(i);
    // 树芯半径收敛至 0.72，保证近景彻底被蓬松圆润的 512 写实叶簇包裹不露三角尖角
    const k=spire ? (.64-.24*y0) : .72;
    const angle=(i%3)*2.094;
    vertex(x0*k, spire ? .48+.42*y0 : .70*y0, z0*k, .5+.15*Math.cos(angle), .5+.15*Math.sin(angle), .88);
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
    // 川南自然卵锥/水杉香樟分层树冠（冠幅舒展自然不瘦尖，20 tris）
    for(let i=0;i<3;i++) spray(i*2.094+.25,.60,.24+.04*i,1.42,.88,.42,.95);
    for(let i=0;i<2;i++) spray(i*3.141+.95,.36,.58+.05*i,1.16,.70,.38,1.05);
    spray(.35,.02,.86,.82,.48,.16,1.10);
  } else {
    // 阔叶大乔木：下层 4 片饱满垂裙 + 中上层 2 片错落团簇 + 顶盖 1 片亮冠（22 tris）
    for(let i=0;i<4;i++) spray(i*1.5708+.22,.70+.06*Math.sin(i*2.1),-.08+.14*Math.cos(i*2.5),1.64,1.44,.16+.30*(i%2),.92+.06*(i%3));
    for(let i=0;i<2;i++) spray(i*3.141+.95,.40,.42+.06*i,1.54,1.04,.70,1.05+.03*i);
    spray(.5,.08,.74,1.46,.78,1.02,1.10);
  }
  const geo=new THREE.BufferGeometry();
  for(const [name,arr,n] of [['position',pos,3],['normal',norm,3],['color',colors,3],['uv',uv,2]])
    geo.setAttribute(name,new THREE.Float32BufferAttribute(arr,n));
  return geo;
}

// 川南校园真实 Y 形分叉树干（底部 y=0 落地，顶 y=1 接入树冠，支持下段刷白防虫涂白；仅 26 tris/棵，彻底告别 3 棱光杆）。
export function branchedTrunkGeometry(whitewashed = false) {
  const pos=[], norm=[], col=[];
  function pushTube(p0, p1, r0, r1, segs, c0, c1) {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    if (len < 1e-4) return;
    dir.normalize();
    const up = Math.abs(dir.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(dir, up).normalize();
    const fwd = new THREE.Vector3().crossVectors(side, dir).normalize();
    const ring = (center, r) => {
      const pts = [], nms = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const nx = side.x * Math.cos(a) + fwd.x * Math.sin(a);
        const ny = side.y * Math.cos(a) + fwd.y * Math.sin(a);
        const nz = side.z * Math.cos(a) + fwd.z * Math.sin(a);
        pts.push([center.x + nx * r, center.y + ny * r, center.z + nz * r]);
        nms.push([nx, ny, nz]);
      }
      return { pts, nms };
    };
    const b = ring(p0, r0), t = ring(p1, r1);
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      const verts = [
        [b.pts[i], b.nms[i], c0], [b.pts[j], b.nms[j], c0], [t.pts[j], t.nms[j], c1],
        [b.pts[i], b.nms[i], c0], [t.pts[j], t.nms[j], c1], [t.pts[i], t.nms[i], c1],
      ];
      for (const [vp, vn, vc] of verts) {
        pos.push(vp[0], vp[1], vp[2]);
        norm.push(vn[0], vn[1], vn[2]);
        col.push(vc[0], vc[1], vc[2]);
      }
    }
  }
  const barkLo = [0.30, 0.22, 0.17];
  const barkHi = [0.40, 0.31, 0.24];
  const limeLo = [0.87, 0.84, 0.78];
  const limeHi = [0.92, 0.89, 0.84];
  const forkY = 0.64;
  if (whitewashed) {
    // 乐山高校行道树标志性下段石灰涂白（0..0.28 ≈ 地上 1.1m）+ 上段深褐树皮（0.28..0.64），4 边平滑柱体兼顾圆润与低面数
    pushTube(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.28, 0), 0.60, 0.49, 4, limeLo, limeHi);
    pushTube(new THREE.Vector3(0, 0.28, 0), new THREE.Vector3(0, forkY, 0), 0.49, 0.38, 4, barkLo, barkHi);
  } else {
    pushTube(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, forkY, 0), 0.60, 0.38, 4, barkLo, barkHi);
  }
  // 舒展 Y 形双主枝分叉（还原 P0256 问学路大树优雅 Y 形树杈，兼顾低面数与立体骨架）
  const forkPt = new THREE.Vector3(0, forkY - 0.04, 0);
  const branches = whitewashed
    ? [[0.2, 1.03, 0.62, 0.24, 0.10], [3.32, 1.02, 0.58, 0.22, 0.09]]
    : [[0.4, 1.02, 0.56, 0.22, 0.09], [3.54, 1.00, 0.54, 0.20, 0.09]];
  for (const [ang, tipY, spread, r0, r1] of branches) {
    const tip = new THREE.Vector3(Math.cos(ang) * spread, tipY, Math.sin(ang) * spread);
    pushTube(forkPt, tip, r0, r1, 3, barkLo, barkHi);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

// 全沫若湖三水域（12.8m 上湖 / 11.5m 下湖 / 2.0m 西池）自适应平面镜面倒影。
// 单 RenderTarget（768×480，0 新增纹理）按相机位置与视锥自动切换当前主湖水位，上下湖全享清晰倒影。
export function lakeReflection(terrain, mobile, canvas) {
  const basins = terrain.group.children
    .filter(o => o.name && o.name.startsWith('water_mohuo_group_') && o.geometry?.attributes?.position?.count > 0)
    .map(mesh => {
      mesh.geometry.computeBoundingSphere();
      mesh.geometry.computeBoundingBox();
      const center = new THREE.Vector3();
      mesh.geometry.boundingBox.getCenter(center);
      return {
        mesh,
        level: mesh.geometry.attributes.position.getY(0),
        center,
        priority: Math.abs((mesh.userData?.waterRelY || 0) - 12.8) < 0.2 ? 1.0 : (Math.abs((mesh.userData?.waterRelY || 0) - 11.5) < 0.2 ? 0.92 : 0.65),
      };
    });
  if (!basins.length || mobile) return () => {};

  const rt = new THREE.WebGLRenderTarget(768, 480);
  const mirror = new THREE.PerspectiveCamera();
  const vp = new THREE.Matrix4(), last = new THREE.Matrix4(), proj = new THREE.Matrix4();
  const amount = { value: 0 };
  const uLevel = { value: basins[0].level };
  terrain.reflection = { uMirror: { value: rt.texture }, uVP: { value: vp }, uAmount: amount, uLevel };
  const eye = new THREE.Vector3(), dir = new THREE.Vector3(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const up = new THREE.Vector3(0, 1, 0);
  const visible = new THREE.Frustum(), vpTemp = new THREE.Matrix4();
  let prevTime = -Infinity, prevWeather = '', prevLevel = -999;
  canvas.addEventListener('webglcontextrestored', () => { prevWeather = ''; prevLevel = -999; });

  return (renderer, scene, cam, weather) => {
    const pos = cam.position;
    amount.value = 0;
    if (pos.y > 168 || pos.x < -80 || pos.x > 610 || pos.z > 135 || pos.z < -380) return;
    cam.updateMatrixWorld();
    visible.setFromProjectionMatrix(vpTemp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));

    // 自动挑选视锥内最贴近当前相机与视线落点的主湖面（彻底打通 12.8m 上湖与 11.5m 下湖倒影）
    cam.getWorldDirection(dir);
    const lookT = Math.max(12, Math.min(110, (pos.y - 12) / Math.max(0.18, -dir.y || 0.25)));
    const focusX = pos.x + dir.x * lookT, focusZ = pos.z + dir.z * lookT;
    let chosen = null, bestScore = Infinity;
    const tmpClamped = new THREE.Vector3();
    for (const b of basins) {
      if (pos.y < b.level + 0.14) continue;
      if (!visible.intersectsObject(b.mesh)) continue;
      b.mesh.geometry.boundingBox.clampPoint(new THREE.Vector3(focusX, b.level, focusZ), tmpClamped);
      const distFocus = Math.hypot(focusX - tmpClamped.x, focusZ - tmpClamped.z);
      const distCam = Math.hypot(pos.x - b.center.x, pos.z - b.center.z);
      const score = distFocus * 2.2 + distCam * 0.28 / b.priority;
      if (score < bestScore) { bestScore = score; chosen = b; }
    }
    if (!chosen) return;
    const level = chosen.level;
    uLevel.value = level;
    amount.value = (1 - THREE.MathUtils.smoothstep(pos.y, 72, 168)) * 0.96;
    if (amount.value <= 0.01) return;

    const now = performance.now();
    if (prevLevel === level && prevWeather === weather && proj.equals(cam.projectionMatrix) &&
        (last.equals(cam.matrixWorld) || (now - prevTime < 85 && eye.distanceToSquared(pos) < 6))) return;
    prevTime = now; prevWeather = weather; prevLevel = level;
    last.copy(cam.matrixWorld); proj.copy(cam.projectionMatrix); eye.copy(pos);

    mirror.position.copy(pos); mirror.position.y = 2 * level - pos.y;
    cam.getWorldDirection(dir); dir.y *= -1;
    mirror.up.set(0, 1, 0).applyQuaternion(cam.quaternion); mirror.up.y *= -1;
    mirror.lookAt(dir.add(mirror.position)); mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(cam.projectionMatrix);
    vp.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
    plane.set(up, -level + 0.025).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(...plane.normal.toArray(), plane.constant);
    const p = mirror.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();

    const previous = renderer.getRenderTarget();
    const mat = terrain.waterMat;
    mat.visible = false;
    try {
      renderer.setRenderTarget(rt);
      renderer.render(scene, mirror);
    } finally {
      mat.visible = true;
      renderer.setRenderTarget(previous);
    }
  };
}
