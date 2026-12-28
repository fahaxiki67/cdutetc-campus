// 色值按 sRGB 指定，主视图和湖面反射都在线性空间计算天空。
import * as THREE from 'three';

const SKIES = {
  // 天顶、中天、云底、云顶、云量阈值、日光强度
  summer: [0x397ac3,0x83c7f1,0xbacfe2,0xfffdfa,.49,1],
  spring: [0x5a99cf,0x9fcff1,0xd8d6e0,0xfffaf7,.46,.8],
  autumn: [0x4876a9,0x9ebed6,0xb49bad,0xffdfad,.50,1.28],
  winter: [0x778da7,0xb8cbdc,0xc0ccda,0xf2f5fc,.35,.28],
  storm:  [0x303e54,0x627b92,0x465667,0x889aaa,.27,.04],
};

export class CampusAtmosphere {
  constructor(scene) {
    const tint=()=>({value:new THREE.Color()});
    this.skyUniforms={
      zenith:tint(), middle:tint(), shadowTint:tint(), brightTint:tint(), mist:tint(), sunTint:tint(),
      sunDir:{value:new THREE.Vector3()}, strength:{value:1}, threshold:{value:.5}, seconds:{value:0}
    };
    const skyMat=new THREE.ShaderMaterial({
      uniforms:this.skyUniforms, side:THREE.BackSide, depthWrite:false, fog:false,
      vertexShader:`
        varying vec3 ray;
        void main(){
          ray=position;
          vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
          gl_Position=p.xyww;
        }
      `,
      fragmentShader:`
        varying vec3 ray;
        uniform vec3 zenith,middle,shadowTint,brightTint,mist,sunDir,sunTint;
        uniform float strength,threshold,seconds;
        float hash(vec2 v){
          vec3 p=fract(v.xyx*vec3(.1031,.1030,.0973));
          p+=dot(p,p.yzx+33.33);
          return fract((p.x+p.y)*p.z);
        }
        float clouds(vec2 uv){
          vec2 a=floor(uv), f=fract(uv);
          f=f*f*(3.-2.*f);
          return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),
                     mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
        }
        void main(){
          vec3 d=normalize(ray);
          float h=max(d.y,0.);
          vec3 col=mix(mist,middle,smoothstep(.02,.38,h));
          col=mix(col,zenith,smoothstep(.2,.9,h));
          float s=clamp(dot(d,sunDir),0.,1.);
          if(h>.05){
            vec2 p=2.2*d.xz/(h+.094)+vec2(seconds*.015,3.);
            mat2 rot=mat2(1.69,1.15,-1.15,1.69);
            float low=clouds(p);
            float n=.49*low+.26*clouds(rot*p)+.145*clouds(rot*rot*p)
                    +.075*clouds(rot*rot*rot*p)+.03*clouds(18.*p);
            float cover=smoothstep(threshold-.04,threshold+.135,n)*smoothstep(.05,.21,h);
            vec3 cloud=mix(shadowTint,brightTint,smoothstep(.15,.83,n+.38*(n-low)));
            col=mix(col,cloud,cover*.95);
            float halo=.22*pow(s,14.)+.73*pow(s,220.)+2.*smoothstep(.99965,.99993,s);
            col+=sunTint*strength*halo*(1.-.58*cover);
          }
          // 远山只补足天际线，不将配景写入地形和碰撞数据。
          float a=atan(d.x,d.z);
          float ridge=.087+.023*sin(7.*a)+.014*sin(14.*a+1.)+.006*sin(39.*a)+.002*cos(102.*a);
          float foothill=.048+.02*sin(5.*a-1.)+.009*cos(23.*a)+.003*sin(65.*a);
          col=mix(col,mist*vec3(.61,.73,.84),.8*(1.-smoothstep(ridge-.003,ridge+.003,d.y)));
          col=mix(col,mist*vec3(.32,.52,.52),.72*(1.-smoothstep(foothill-.002,foothill+.002,d.y)));
          col=mix(col,mist,1.-smoothstep(-.10,.014,d.y));
          col=mix(col,mist,smoothstep(35.,520.,cameraPosition.y)*(1.-smoothstep(-.43,.15,d.y)));
          gl_FragColor=vec4(col,1.);
          #include <colorspace_fragment>
        }
      `
    });
    const sky=new THREE.Mesh(new THREE.SphereGeometry(1,20,12),skyMat);
    sky.name='campusAtmosphere';
    sky.renderOrder=1000;
    sky.frustumCulled=false;
    scene.add(sky);
  }

  setWeather(weather,sun,fog) {
    const u=this.skyUniforms, [top,mid,shade,light,amount,power]=SKIES[weather];
    u.zenith.value.setHex(top); u.middle.value.setHex(mid);
    u.shadowTint.value.setHex(shade); u.brightTint.value.setHex(light);
    u.mist.value.copy(fog.color);
    u.sunTint.value.copy(sun.color);
    u.sunDir.value.subVectors(sun.position,sun.target.position).normalize();
    u.strength.value=power; u.threshold.value=amount;
  }
  update(dt) {
    this.skyUniforms.seconds.value+=Math.min(dt,.08);
  }
}
