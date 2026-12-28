// 电影级程序化天空穹顶 + 漂浮柔云 + 太阳光晕（零新增纹理、五态天气无缝联动）
import * as THREE from 'three';

const SKY_PRESETS = {
  summer: { top: 0x568abd, mid: 0x93c4e5, horizon: 0xdff2fc, sun: 0xfff7dc, cloudOpacity: 0.92, cloudTint: 0xffffff },
  spring: { top: 0x2f82cf, mid: 0x82c2ef, horizon: 0xf4ecec, sun: 0xfff3d4, cloudOpacity: 0.88, cloudTint: 0xfff9fb },
  autumn: { top: 0x2a69a8, mid: 0x7cb0d8, horizon: 0xf5e2c6, sun: 0xffe4aa, cloudOpacity: 0.85, cloudTint: 0xfff5e6 },
  winter: { top: 0x5c7794, mid: 0x9ab0c4, horizon: 0xe6edf4, sun: 0xf4f7fc, cloudOpacity: 0.78, cloudTint: 0xeff3f7 },
  storm:  { top: 0x253242, mid: 0x455668, horizon: 0x7b8996, sun: 0xbac4cf, cloudOpacity: 0.95, cloudTint: 0x8a95a1 },
};

export class CampusAtmosphere {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'campusAtmosphereGroup';
    scene.add(this.group);

    // 1. 着色器渐变天空穹顶（半径 3600m，极低面数 16x10）
    const skyGeo = new THREE.SphereGeometry(3600, 20, 12);
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(SKY_PRESETS.summer.top) },
      uMidColor: { value: new THREE.Color(SKY_PRESETS.summer.mid) },
      uHorizonColor: { value: new THREE.Color(SKY_PRESETS.summer.horizon) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
      uSunColor: { value: new THREE.Color(SKY_PRESETS.summer.sun) },
      uSunPower: { value: 1.0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunPower;
        varying vec3 vWorldDir;
        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.24, h));
          col = mix(col, uTopColor, smoothstep(0.18, 0.78, h));
          float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunAmt, 14.0) * 0.28 * uSunPower;
          col += uSunColor * pow(sunAmt, 180.0) * 0.65 * uSunPower;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.renderOrder = -10;
    this.skyMesh.frustumCulled = false;
    this.group.add(this.skyMesh);

    // 2. 22 团立体柔云（InstancedMesh 合批，零纹理，随微风慢飘）
    const cloudGeo = this._makeCloudClusterGeo();
    this.cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.90,
      depthWrite: false,
      fog: false,
    });
    this.clouds = [];
    let seed = 918273;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const count = 22;
    this.cloudIM = new THREE.InstancedMesh(cloudGeo, this.cloudMat, count);
    this.cloudIM.frustumCulled = false;
    this._m4 = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._e = new THREE.Euler();

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + rand() * 0.3;
      const dist = 850 + rand() * 1450;
      const cx = 460 + Math.cos(ang) * dist;
      const cz = -40 + Math.sin(ang) * dist;
      const cy = 420 + rand() * 240;
      const sx = 85 + rand() * 95;
      const sy = 22 + rand() * 22;
      const sz = 55 + rand() * 65;
      this.clouds.push({ x: cx, y: cy, z: cz, sx, sy, sz, ry: rand() * Math.PI * 2, spd: 3.2 + rand() * 3.8 });
    }
    this.group.add(this.cloudIM);
    this._refreshClouds(0);
  }

  _makeCloudClusterGeo() {
    const parts = [
      { p: [0, 0, 0], s: [1.0, 0.56, 0.78] },
      { p: [0.68, -0.06, 0.14], s: [0.68, 0.44, 0.62] },
      { p: [-0.65, -0.05, -0.10], s: [0.72, 0.46, 0.60] },
      { p: [0.18, 0.22, -0.08], s: [0.58, 0.42, 0.55] },
    ];
    const pos = [];
    for (const pt of parts) {
      const g = new THREE.IcosahedronGeometry(1, 0);
      const a = g.attributes.position;
      for (let i = 0; i < a.count; i++) {
        pos.push(
          a.getX(i) * pt.s[0] + pt.p[0],
          a.getY(i) * pt.s[1] + pt.p[1],
          a.getZ(i) * pt.s[2] + pt.p[2]
        );
      }
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    return geo;
  }

  _refreshClouds(dt) {
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.x += c.spd * dt;
      if (c.x > 2500) c.x = -1600;
      this._p.set(c.x, c.y, c.z);
      this._e.set(0, c.ry, 0);
      this._q.setFromEuler(this._e);
      this._s.set(c.sx, c.sy, c.sz);
      this._m4.compose(this._p, this._q, this._s);
      this.cloudIM.setMatrixAt(i, this._m4);
    }
    this.cloudIM.instanceMatrix.needsUpdate = true;
  }

  setWeather(weather) {
    const p = SKY_PRESETS[weather] || SKY_PRESETS.summer;
    this.skyUniforms.uTopColor.value.setHex(p.top);
    this.skyUniforms.uMidColor.value.setHex(p.mid);
    this.skyUniforms.uHorizonColor.value.setHex(p.horizon);
    this.skyUniforms.uSunColor.value.setHex(p.sun);
    this.skyUniforms.uSunPower.value = (weather === 'storm') ? 0.12 : (weather === 'winter' ? 0.55 : 1.0);
    this.cloudMat.color.setHex(p.cloudTint);
    this.cloudMat.opacity = p.cloudOpacity * .31;
  }

  update(camera, dt) {
    if (camera) {
      this.skyMesh.position.set(camera.position.x, 0, camera.position.z);
    }
    this._refreshClouds(Math.min(dt || 0.016, 0.08));
  }
}
