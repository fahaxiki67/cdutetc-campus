import * as THREE from 'three';

// The campus shares instanced draw calls across buildings. Record only the
// library's original instance slots so a failed or late fetch never blanks it.
const slots = new Map();
export function rememberLibrary(mesh, index, matrix) {
  if (!matrix.libraryFacade) return;
  if (!slots.has(mesh)) slots.set(mesh, []);
  slots.get(mesh).push([index, matrix]);
}
const hidden = new THREE.Matrix4().makeScale(0,0,0);
export function installLibrary({campus, camera, bundle, worldRoot}) {
  const b=bundle.buildings.find(b=>b.id==='bld_lib');
  const state={mode:'auto',near:false,status:'idle',count:[...slots.values()].reduce((n,a)=>n+a.length,0)};
  const original=campus.libraryBatch;
  let model, retryAt=0;
  async function load() {
    state.status='loading';
    try {
      const {GLTFLoader}=await import('../vendor/loaders/GLTFLoader.js?v=16');
      const gltf=await new GLTFLoader().loadAsync(new URL('../assets/moruo-exterior.glb?v=16',import.meta.url).href);
      const root=gltf.scene;
      if (!root.getObjectByName('Shell')?.isInstancedMesh || !root.getObjectByName('Porch')) throw Error('incomplete GLB');
      // All exported instances use a unit cube. Reuse the opaque landmark
      // material and preserve every non-library instance in its existing order.
      if(!original?.instanceColor || !original.parent)throw Error('missing landmark batch');
      const parts=root.children.filter(m=>m.isInstancedMesh);
      if(parts.length!==4||parts.some(m=>!m.instanceColor))throw Error('unexpected geometry');
      const count=parts.reduce((n,m)=>n+m.count,original.count);
      const combined=new THREE.InstancedMesh(original.geometry,original.material,count);
      combined.name='MoruoDetail';
      combined.receiveShadow=original.receiveShadow;combined.castShadow=original.castShadow;
      combined.instanceMatrix.array.set(original.instanceMatrix.array);
      combined.setColorAt(0,new THREE.Color());
      combined.instanceColor.array.set(original.instanceColor.array);
      for(const [index] of slots.get(original)||[])combined.setMatrixAt(index,hidden);
      const origin=new THREE.Matrix4().makeRotationY(b.rot||0).setPosition(b.x,b.baseRelY,b.z);
      const transform=new THREE.Matrix4(),color=new THREE.Color();
      let dst=original.count;
      for(const part of parts){
        for(let j=0;j<part.count;j++){
          part.getMatrixAt(j,transform);part.getColorAt(j,color);
          combined.setMatrixAt(dst,transform.premultiply(origin));
          combined.setColorAt(dst++,color);
        }
        part.geometry.dispose();part.material.dispose();part.dispose();
      }
      combined.visible=false;
      original.parent.add(combined);
      model=combined;
      state.status='ready';
    } catch(err) {
      state.status='fallback'; retryAt=performance.now()+30000;
      console.warn('图书馆保留原模型',err);
    }
  }
  function update(){
    const p=camera.position;
    const distance=Math.hypot(Math.max(0,Math.abs(p.x-b.x)-b.w/2),Math.max(0,Math.abs(p.z-b.z)-b.d/2),p.y-b.baseRelY-10);
    state.distance=distance;
    const wanted=state.mode!=='original' && distance<(state.near?78:60);
    if(wanted && !model && state.status!=='loading' && performance.now()>=retryAt)load();
    if(!model||wanted===state.near)return;
    for (const [mesh,entries] of slots) {
      if(mesh===original)continue;
      for (const [index,matrix] of entries)mesh.setMatrixAt(index,wanted?hidden:matrix);
      mesh.instanceMatrix.needsUpdate=true;
    }
    original.visible=!wanted;
    model.visible=state.near=wanted;
  }
  return {state,update};
}
