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
  c.fillStyle = '#739856';
  c.fill();
  c.save();
  c.clip();
  const meadow = softDisc('168,194,104', .36);
  const deepGrass = softDisc('58,98,52', .34);
  const soilPatch = softDisc('122,112,84', .22);
  for (let i = 0; i < 145; i++) {
    const x = 480 + 530 * Math.sin(38.3 * i + 0.7), z = -116 + 325 * Math.cos(13.7 * i + 1.2);
    const w = 85 + (i % 5) * 26, h = 58 + (i % 4) * 22;
    const brush = i % 7 === 0 ? soilPatch : (i % 3 === 0 ? deepGrass : meadow);
    c.drawImage(brush, x - w * 0.5, z - h * 0.5, w, h);
  }
  c.restore();
  c.lineJoin = 'round';
  for (const lake of terrain.waterBodies) {
    if (lake.id === 'water_dadu_river') continue;
    polygon(lake.polygonXZ);
    c.lineWidth = 18; c.strokeStyle = '#587d56'; c.stroke();
    c.lineWidth = 7.5; c.strokeStyle = '#485f54'; c.stroke();
    c.lineWidth = 3.2; c.strokeStyle = '#384e49'; c.stroke();
    c.fillStyle = '#467d73'; c.fill();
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
  const woodland = softDisc('36,74,46', .46);
  for (const t of campus.treePositions) {
    const r = t.scale * 11.2;
    c.drawImage(woodland, t.x - r, t.z - r, 2 * r, 2 * r);
  }
  // 沿全部主干道、园区支路与大片广场庭院铺设清晰硬地过渡 + 乐山校园标志性麦冬深绿草坪滚边与路肩积灰压暗
  for (const road of bundle.roads) {
    c.beginPath();
    for (const [x, , z] of road.points) c.lineTo(x, z);
    const isMainCampus = !road.id.startsWith('road_ext_') && road.style !== 'branch' && road.style !== 'plaza';
    if (isMainCampus) {
      c.lineWidth = road.w + 8.4; c.strokeStyle = '#476e40'; c.stroke();
    }
    const padOuter = road.style === 'branch' ? 3.2 : 5.8;
    const padInner = road.style === 'branch' ? 2.1 : 4.1;
    c.lineWidth = road.w + padOuter; c.strokeStyle = '#7e8c72'; c.stroke();
    c.lineWidth = road.w + padInner; c.strokeStyle = road.style === 'plaza' ? '#dad3c4' : '#cfc8b8'; c.stroke();
    c.lineWidth = road.w + 1.0; c.strokeStyle = 'rgba(34,40,38,0.22)'; c.stroke();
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
    if (!b.w || !b.d || !b.h || b.cat === 'monument') continue;
    c.save(); c.translate(b.x, b.z); c.rotate(-b.rot || 0);
    const rect = (d, color) => {
      c.fillStyle = color;
      c.fillRect(-b.w / 2 - d, -b.d / 2 - d, b.w + 2 * d, b.d + 2 * d);
    };
    rect(4.2, '#8b937c'); rect(3.1, '#d1cab9');
    // 多层接地接触阴影（Ground Contact AO），紧贴墙脚扎实压暗消除沙盘浮空感
    for (let i = 8; i > 0; i--) rect(i * 0.48, i <= 2 ? 'rgba(20,27,26,.22)' : 'rgba(28,36,34,.115)');
    c.restore();
  }
  const shadow = softDisc('16,34,26', .58);
  for (const t of [...campus.treePositions, ...shrubs]) {
    const r = t.scale ? t.scale * 5.2 : 2.3;
    c.drawImage(shadow, t.x - r, t.z - r, 2 * r, 2 * r);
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
    uNight:{value:0},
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
    m.customProgramCacheKey=()=>windowPane?'window10':glass?'glass10':facade?'facade10':roof?'roof10':ground?'lawn10':water?'lake10':lishi?'lishi10':branchRoad?'branch10':road?'road10':masonry?'stone10':(foliage==='winter'||foliage==='hedge')?'snow10':foliage?'leaf10':'valley10';
    m.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 vSite; varying vec3 vWorldNorm; uniform float uWind; uniform vec4 uSeason;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        ${foliage ? `
        {
          vec3 wRef = (modelMatrix * vec4(0., 0., 0., 1.)).xyz;
          #ifdef USE_INSTANCING
            wRef = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
          #endif
          float gust = 1.0 + uSeason.w * 2.4;
          float phase = wRef.x * 0.13 + wRef.z * 0.17 + uWind * (1.25 + uSeason.w * 1.1);
          float bend = clamp((position.y + 0.65) * 0.52, 0.0, 1.0) * 0.055 * gust;
          transformed.x += sin(phase) * bend;
          transformed.z += cos(phase * 0.83 + 1.1) * bend * 0.72;
        }
        ` : ''}
        #include <project_vertex>
        vSite = cameraPosition + mvPosition.xyz * mat3(viewMatrix);
        vWorldNorm = normalize(mat3(modelMatrix) * normal);
      `);
      Object.assign(shader.uniforms,terrain.climate);
      let fs=`varying vec3 vSite; varying vec3 vWorldNorm; uniform vec3 uMist; uniform vec4 uSeason; uniform float uNight; uniform vec3 uSunDir, uSunColor;
        float v48Hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float v48Noise(vec2 p){
          vec2 i=floor(p), f=fract(p);
          f=f*f*(3.0-2.0*f);
          return mix(mix(v48Hash(i), v48Hash(i+vec2(1.,0.)), f.x),
                     mix(v48Hash(i+vec2(0.,1.)), v48Hash(i+vec2(1.,1.)), f.x), f.y);
        }
      \n`+shader.fragmentShader;
      if(facade || roof){
        shader.vertexShader='varying vec3 localM, halfSize;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          halfSize=.5*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          localM=2.*position*halfSize;
        `);
        fs='varying vec3 localM, halfSize;\n'+fs.replace('#include <map_fragment>',facade?`
          vec3 extent=halfSize-abs(localM);
          float base=localM.y+halfSize.y;
          float topDist=max(0., halfSize.y - localM.y);
          vec2 wall=vec2(extent.z<extent.x ? localM.x : localM.z,base);
          vec2 panel=wall/vec2(1.2,.6);
          vec2 fw=max(fwidth(panel),.001);
          vec2 groove=1.-smoothstep(vec2(0.),fw,abs(fract(panel+.5)-.5));
          float joint=max(groove.x,groove.y)*(1.-smoothstep(.05,.48,max(fw.x,fw.y)));
          float reveal=smoothstep(.05,.98,extent.y);
          // 乐山潮湿气候立面老化：逐格温差色差 + 檐口向下垂直雨痕 + 墙根返潮发黑渐变
          float stainN=v48Noise(vec2(wall.x*0.36 + floor(vSite.x*0.04)*3.1, wall.y*0.18));
          float rainStreak=v48Noise(vec2(wall.x*1.15, wall.y*0.08)) * smoothstep(4.2, 0.0, topDist) * 0.14;
          float plasterVar=(v48Noise(wall*0.65)-0.5)*0.085;
          float cornerAO=0.88 + 0.12*smoothstep(0.0, 1.4, min(extent.x, extent.z));
          diffuseColor.rgb *= (0.76 + 0.24*reveal - 0.09*joint + plasterVar - rainStreak) * cornerAO;
          // 自然波浪状墙根返潮与溅水暗带（0..1.45m 柔和过渡，告别生硬切线）
          float dampLine = 1.25 + 0.35*stainN;
          float damp = (1.0 - smoothstep(0.0, dampLine, base));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.23, 0.205), damp * 0.62);
          diffuseColor.rgb *= 1.0 - uSeason.w * 0.12;
        `:`
          vec2 panel=localM.xz/vec2(1.3,2.6);
          vec2 fw=max(fwidth(panel),.001);
          vec2 seam=1.-smoothstep(vec2(.0),fw+.008,abs(fract(panel+.5)-.5));
          vec2 e=halfSize.xz-abs(localM.xz);
          float roofEdge=smoothstep(.0,1.2,min(e.x,e.y));
          float grime=(v48Noise(vSite.xz*0.18)-0.5)*0.11;
          diffuseColor.rgb*=.72+.28*roofEdge-.19*max(seam.x,seam.y)*(1.-smoothstep(.04,.48,max(fw.x,fw.y)))+grime;
          diffuseColor.rgb*=1.-uSeason.w*.23;
        `);
      }
      if(windowPane || glass) fs=fs.replace('#include <opaque_fragment>',`
        vec3 view=normalize(vViewPosition);
        vec3 ray=reflect(-view,normal)*mat3(viewMatrix);
        float shine=pow(1.-clamp(dot(view,normal),0.,1.),2.6);
        float horizon=smoothstep(-.08,.18,ray.y+.05*sin(ray.x*22.+ray.z*9.));
        vec3 skyRefl=mix(vec3(.042,.082,.092),mix(uMist*vec3(.58,.78,1.), vec3(.14,.20,.30), uNight),horizon);
        skyRefl=mix(skyRefl,vec3(.96,.56,.22),.25*uSeason.y*horizon);
        ${windowPane ? `
        float frame=step(.06,vMapUv.x)*step(vMapUv.x,.94)*step(.105,vMapUv.y)*step(vMapUv.y,.94);
        frame*=smoothstep(.01,.025,abs(vMapUv.y-.735))*smoothstep(.015,.03,abs(abs(vMapUv.x-.5)-.16));
        // 程序化室内纵深：每扇窗按世界位置随机呈现深暗室内、拉半帘米白/浅蓝窗帘或夜间书桌暖灯
        vec2 winCell=floor(vec2((vSite.x+vSite.z)*0.38, vSite.y*0.33));
        float roomRnd=v48Hash(winCell);
        float hasCurtain=step(0.62, roomRnd) * step(vMapUv.x, 0.36 + fract(roomRnd*7.3)*0.32);
        vec3 interiorCol=mix(vec3(0.055,0.075,0.095), vec3(0.32,0.31,0.28), hasCurtain*0.55);
        outgoingLight=mix(outgoingLight, interiorCol, frame * 0.42 * (1.0 - uNight * 0.5));
        outgoingLight=mix(outgoingLight, skyRefl, frame*(.26+.46*shine));
        // 夜间随机亮灯窗户（无额外网格，营造真实教学楼与宿舍错落万家灯火）
        float litWindow = step(0.46, roomRnd) * smoothstep(0.18, 0.72, uNight);
        vec3 warmLampCol = mix(vec3(1.0, 0.78, 0.46), vec3(0.86, 0.92, 1.0), step(0.82, roomRnd));
        outgoingLight += warmLampCol * frame * litWindow * 0.58;
        `:`
        outgoingLight=mix(outgoingLight,skyRefl,.38+.48*shine);
        outgoingLight+=vec3(.026,.056,.082)*smoothstep(10.,50.,vSite.y)*(1.0-uNight*0.7);
        `}
        #include <opaque_fragment>
      `);
      if (foliage) fs=fs.replace('#include <map_fragment>',`
        #include <map_fragment>
        ${foliage === 'winter' ? `
        float isEvergreen = step(0.06, diffuseColor.g - diffuseColor.r);
        float winterCut = mix(0.66, 0.34, isEvergreen);
        if (diffuseColor.a < winterCut) discard;
        ` : ''}
        diffuseColor.rgb/=max(diffuseColor.a,.38);
      `).replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        if(!gl_FrontFacing) normal=-normal;
      `).replace('#include <opaque_fragment>',`
        // 树冠次表面透光与立体明暗（迎光暖绿透亮、树肚深荫层次，告别扁平塑料绿团）
        {
          vec3 wN = normalize(normal * mat3(viewMatrix));
          float topLight = clamp(wN.y * 0.5 + 0.5, 0.0, 1.0);
          float sunSide = clamp(dot(wN, normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);
          float sss = pow(sunSide, 2.0) * (0.45 + 0.55 * topLight) * (1.0 - uSeason.w * 0.65) * (1.0 - uNight * 0.85);
          outgoingLight *= (0.82 + 0.24 * topLight);
          outgoingLight += diffuseColor.rgb * uSunColor * (0.14 * sss + 0.05 * topLight * (1.0 - uNight * 0.7));
        }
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
        diffuseColor.rgb*=(.77+.14*shade-.18*seam+.19*texture2D(map,vMapUv).r)
                          *mix(.56,1.,smoothstep(11.55,12.35,vSite.y));
      `);
      if (ground) {
        shader.uniforms.uCover={value:cover};
        const bounds=new THREE.Vector4(terrain.minX,terrain.minZ,terrain.maxX-terrain.minX,terrain.maxZ-terrain.minZ);
        shader.uniforms.uBounds={value:bounds};
        fs='uniform sampler2D uCover; uniform vec4 uBounds;\n'+fs.replace('#include <map_fragment>',`
          vec3 lawn = texture2D(uCover,(vSite.xz-uBounds.xy)/uBounds.zw).rgb;
          float grain=1.0;
          #ifdef USE_MAP
            grain=.94+.56*texture2D(map,vMapUv).g;
          #endif
          // 多频有机值噪点草斑 + 乐山陡坡红砂岩裸岩与深苔藓自动显露（消灭台球桌绿地毯）
          float nLarge = v48Noise(vSite.xz * 0.055);
          float nMid   = v48Noise(vSite.xz * 0.24 + vec2(17.3, 9.1));
          float nFine  = v48Noise(vSite.xz * 1.15);
          float grassMask = smoothstep(0.02, 0.14, lawn.g - max(lawn.r, lawn.b) * 0.88);
          vec3 dryGrass = lawn * vec3(1.12, 1.03, 0.78);
          vec3 lushGrass = lawn * vec3(0.76, 0.94, 0.76);
          vec3 organicLawn = mix(lushGrass, dryGrass, smoothstep(0.32, 0.74, nLarge * 0.65 + nMid * 0.35));
          lawn = mix(lawn, organicLawn, grassMask * 0.78);
          // 山地陡坡裸露红砂岩与青灰湿苔（仅在草坡区自动切出，不影响硬地/操场）
          float slope = 1.0 - clamp(abs(vWorldNorm.y), 0.0, 1.0);
          float cliffMask = smoothstep(0.14, 0.38, slope) * grassMask;
          vec3 sandstone = mix(vec3(0.42, 0.34, 0.27), vec3(0.31, 0.34, 0.29), nMid);
          vec3 mossRock = mix(sandstone, vec3(0.22, 0.33, 0.20), smoothstep(0.42, 0.76, nLarge));
          lawn = mix(lawn, mossRock, cliffMask * 0.74);
          // 细微地表颗粒与四季调色
          float microTex = 0.93 + 0.14 * nFine;
          lawn*=vec3(1.)+uSeason.y*vec3(.28,-.02,-.22)+uSeason.x*vec3(.09,.11,.025)-uSeason.w*.22;
          float frost=smoothstep(.09,.34,lawn.g+.04*(nMid-0.5));
          lawn=mix(lawn,vec3(.82,.875,.92),uSeason.z*(.46+.47*frost));
          diffuseColor.rgb=lawn*grain*microTex;
        `).replace('#include <color_fragment>',`
          diffuseColor.rgb *= .88 + .23*vColor.g;
        `);
      }
      if (road) fs=fs.replace('#include <map_fragment>',`
        #include <map_fragment>
        float aspFine = v48Noise(vSite.xz * 2.6);
        float aspPatch = v48Noise(vSite.xz * 0.22);
        float wear = 0.91 + 0.14 * aspPatch + (aspFine - 0.5) * 0.085;
        ${lishi ? `
          vec2 joint=vec2(vSite.x-.224*(250.-vSite.z)-535.,vSite.z+.218*(vSite.x-535.));
          vec2 grid=joint/vec2(3.18,4.8);
          vec2 lines=1.-smoothstep(vec2(.001),.003+fwidth(grid),abs(fract(grid+.5)-.5));
          float seam=max(lines.x,lines.y)*(1.-smoothstep(.015,.2,fwidth(grid.y)));
          float slabShade=0.93 + 0.12*v48Hash(floor(grid));
          diffuseColor.rgb=(.70*diffuseColor.rgb+vec3(.385,.375,.348))*slabShade*wear*(1.-.25*seam);
        ` : branchRoad ? `diffuseColor.rgb = (.58*diffuseColor.rgb + vec3(.255,.252,.238)) * wear;` : `diffuseColor.rgb = (.46*diffuseColor.rgb + vec3(.105,.118,.128)) * wear;`}
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.67,.72,.77),.26*uSeason.z);
        float puddle=smoothstep(0.46, 0.72, aspPatch) * uSeason.w;
        diffuseColor.rgb*=1.-.38*uSeason.w - .14*puddle;
      `).replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        float rPatch = v48Noise(vSite.xz * 0.22);
        float wetRough = mix(0.24, 0.10, smoothstep(0.44, 0.72, rPatch));
        roughnessFactor = mix(roughnessFactor, wetRough, max(uSeason.w, uNight * 0.35));
      `).replace('#include <opaque_fragment>',`
        {
          float fres = pow(1.-abs(dot(normalize(vViewPosition),normal)), 2.8);
          float rPatch = v48Noise(vSite.xz * 0.22);
          float wetAmt = uSeason.w * (0.42 + 0.45 * smoothstep(0.44, 0.72, rPatch));
          vec3 wetSky = mix(uMist * 0.92, vec3(0.22, 0.30, 0.44), uNight);
          outgoingLight = mix(outgoingLight, wetSky, clamp(wetAmt * fres, 0.0, 0.68));
          // 乐山夜间湿润路面对街灯/南坡灯火的柔和暖色地面微反射
          float nightSheen = uNight * fres * (0.14 + 0.24 * uSeason.w);
          outgoingLight += vec3(0.42, 0.30, 0.16) * nightSheen * (0.55 + 0.45 * rPatch);
        }
        #include <opaque_fragment>
      `);
      if (water) {
        shader.uniforms.uClock=terrain.waveTime;
        shader.vertexShader='attribute float shore; varying float vShore;\n'+shader.vertexShader.replace(
          '#include <begin_vertex>','#include <begin_vertex>\n vShore=shore;');
        fs='varying float vShore; uniform float uClock;\n'+fs.replace('#include <normal_fragment_maps>',`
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

// 写实镂空枝叶簇图集（0 新增纹理，512 高清发散枝条 + 尖椭圆分离叶束 + 真实边缘透光空隙，告别实心棉花团）。
export function leafTexture() {
  const c = canvas(512);
  let seed = 480222;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);

  function drawPointedLeaf(x, y, len, wid, ang, v) {
    const a = Math.max(36, Math.min(255, Math.round(v * 255)));
    c.save();
    c.translate(x, y);
    c.rotate(ang);
    c.fillStyle = `rgb(${a},${a},${a})`;
    c.beginPath();
    c.moveTo(-len, 0);
    c.quadraticCurveTo(0, -wid, len, 0);
    c.quadraticCurveTo(0, wid, -len, 0);
    c.closePath();
    c.fill();
    c.restore();
  }

  // 1. 中心向外发散的多级自然细枝骨架（深暗树荫，赋予树冠内部真实木质层次）
  const mainBranches = 11;
  const twigTips = [];
  for (let b = 0; b < mainBranches; b++) {
    const baseAng = (b / mainBranches) * Math.PI * 2 + (random() - 0.5) * 0.28;
    const len = 148 + random() * 68;
    const midX = 256 + Math.cos(baseAng) * len * 0.52;
    const midY = 256 + Math.sin(baseAng) * len * 0.52;
    const endX = 256 + Math.cos(baseAng + (random() - 0.5) * 0.2) * len;
    const endY = 256 + Math.sin(baseAng + (random() - 0.5) * 0.2) * len;
    c.strokeStyle = 'rgba(72,72,72,0.92)';
    c.lineWidth = 4.2;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(256, 256);
    c.quadraticCurveTo(midX, midY, endX, endY);
    c.stroke();
    twigTips.push([midX, midY, baseAng, 0.55], [endX, endY, baseAng, 1.0]);
    // 侧生小叉枝
    for (const sgn of [-1, 1]) {
      const subAng = baseAng + sgn * (0.45 + random() * 0.35);
      const subLen = 46 + random() * 44;
      const sx = midX + Math.cos(subAng) * subLen;
      const sy = midY + Math.sin(subAng) * subLen;
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(midX, midY);
      c.lineTo(sx, sy);
      c.stroke();
      twigTips.push([sx, sy, subAng, 0.85]);
    }
  }

  // 2. 冠内中深影叶群（稍密，撑住树冠厚实感但保留缝隙）
  for (let i = 0; i < 115; i++) {
    const a = i * 2.39996;
    const r = 128 * Math.sqrt((i + 1) / 118);
    const cx = 256 + Math.cos(a) * r + (random() - 0.5) * 14;
    const cy = 256 + Math.sin(a) * r + (random() - 0.5) * 14;
    const val = 0.44 + random() * 0.24;
    drawPointedLeaf(cx, cy, 11 + random() * 11, 5.5 + random() * 5, a + (random() - 0.5) * 1.4, val);
  }

  // 3. 沿各枝梢自然生长成束的分离尖椭圆叶片（边缘镂空发散、自然锯齿，彻底去圆球感）
  for (const [tx, ty, tang, distFac] of twigTips) {
    const count = distFac > 0.8 ? 22 : 16;
    for (let k = 0; k < count; k++) {
      const spread = (random() - 0.5) * 2.2;
      const rad = random() * (distFac > 0.8 ? 38 : 30);
      const lx = tx + Math.cos(tang + spread) * rad;
      const ly = ty + Math.sin(tang + spread) * rad;
      const dCenter = Math.hypot(lx - 256, ly - 256);
      if (dCenter > 240) continue;
      const leafLen = 9 + random() * 11;
      const leafWid = leafLen * (0.36 + random() * 0.22);
      const edgeBright = 0.62 + 0.34 * (dCenter / 240) + (random() - 0.35) * 0.18;
      drawPointedLeaf(lx, ly, leafLen, leafWid, tang + spread * 0.85, edgeBright);
    }
  }

  // 4. 少量高光受光叶尖与中心小实心点（兼顾绿篱复用）
  for (let i = 0; i < 65; i++) {
    const a = random() * Math.PI * 2;
    const r = 40 + random() * 168;
    const lx = 256 + Math.cos(a) * r;
    const ly = 256 + Math.sin(a) * r;
    drawPointedLeaf(lx, ly, 8 + random() * 8, 3.6 + random() * 3.2, a + (random() - 0.5) * 0.9, 0.84 + random() * 0.15);
  }
  drawPointedLeaf(256, 256, 15, 13, 0, 0.88);
  return texture(c);
}

// 彻底告别实心八面体球壳！全镂空多角度空间交叉枝叶簇树冠（阔叶 24 tris / 尖塔水杉 22 tris，严守移动端总面数预算）。
export function crownGeometry(spire) {
  const pos = [], norm = [], uv = [], colors = [];
  function vertex(x, y, z, u, v, brightness) {
    const h = spire ? Math.max(0, Math.min(1, y)) : Math.max(0, Math.min(1, 0.5 + 0.48 * y));
    const n = new THREE.Vector3(x * 0.85, (h - 0.26) * 1.65, z * 0.85).normalize();
    // 强立体感树冠垂直色温梯度：树顶暖亮受光、树腹深暗冷青
    const tone = (0.54 + 0.72 * h) * brightness;
    pos.push(x, y, z);
    norm.push(n.x, n.y, n.z);
    uv.push(u, v);
    colors.push(tone * (0.86 + 0.22 * h), tone * (0.94 + 0.10 * h), tone * (1.06 - 0.24 * h));
  }
  function card(angle, r, y, width, height, lean, tiltRoll, light) {
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const cr = Math.cos(tiltRoll), sr = Math.sin(tiltRoll);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const lu = (u - 0.5) * width;
      const lv = (v - 0.5) * height;
      const ru = lu * cr - lv * sr;
      const rv = lu * sr + lv * cr;
      const d = r - (v - 0.5) * lean;
      vertex(ca * d - sa * ru, y + rv, sa * d + ca * ru, u, v, light);
    }
  }
  if (spire) {
    // 水杉 / 针叶 / 尖塔香樟：9 片分层收尖交叉枝叶簇（18 tris，严控全校总面数 < 620k）
    for (let i = 0; i < 3; i++) card(i * 2.094 + 0.25, 0.42, 0.18 + 0.03 * (i % 2), 1.62, 0.98, 0.34, (i % 2 ? 0.12 : -0.12), 0.86 + 0.04 * (i % 2));
    for (let i = 0; i < 3; i++) card(i * 2.094 + 0.92, 0.28, 0.50 + 0.04 * i, 1.28, 0.84, 0.30, (i % 2 ? -0.14 : 0.14), 0.98 + 0.04 * (i % 2));
    card(0.40, 0.10, 0.78, 0.96, 0.64, 0.22, 0.08, 1.08);
    // 中心垂直十字防高空穿帮骨架
    card(0.35, 0.0, 0.48, 1.34, 1.20, 0.0, 0.0, 0.78);
    card(1.92, 0.0, 0.52, 1.28, 1.16, 0.0, 0.0, 0.82);
  } else {
    // 川南阔叶大乔木（黄葛树 / 香樟 / 银杏）：10 片错落舒展蓬松叶簇（20 tris，严控全校总面数 < 620k）
    for (let i = 0; i < 4; i++) {
      const ang = i * 1.5708 + 0.22;
      const rad = 0.54 + 0.14 * Math.sin(i * 2.3);
      const yy = -0.15 + 0.14 * Math.cos(i * 1.9);
      card(ang, rad, yy, 1.82, 1.40, 0.24 + 0.22 * (i % 2), (i % 2 ? 0.16 : -0.16), 0.84 + 0.05 * (i % 3));
    }
    for (let i = 0; i < 3; i++) {
      const ang = i * 2.094 + 0.68;
      card(ang, 0.36, 0.36 + 0.07 * i, 1.66, 1.16, 0.68, (i % 2 ? -0.14 : 0.14), 1.00 + 0.04 * i);
    }
    card(0.42, 0.10, 0.74, 1.56, 0.90, 1.06, 0.10, 1.12);
    // 冠内 2 片垂直交叉暗部枝叶芯（确保任意角度看浓密自然不露空洞）
    card(0.55, 0.0, 0.14, 1.72, 1.46, 0.0, 0.06, 0.70);
    card(2.12, 0.0, 0.18, 1.66, 1.42, 0.0, -0.06, 0.74);
  }
  const geo = new THREE.BufferGeometry();
  for (const [name, arr, n] of [['position', pos, 3], ['normal', norm, 3], ['color', colors, 3], ['uv', uv, 2]])
    geo.setAttribute(name, new THREE.Float32BufferAttribute(arr, n));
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
