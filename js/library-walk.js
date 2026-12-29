import * as THREE from 'three';

export function libraryWalk({camCtrl:ctrl,interiors:room,walkAvatar:hero,worldRoot,camera,campus,ui,
  enterInterior,exitInterior,syncModeUI,updateInteriorBarText,switchMode}) {
  const $=id=>document.getElementById(id);
  const stage=$('webgl').parentElement;
  const key='cdutetc.library.read.v1';
  let done=false;
  try {done=localStorage.getItem(key)==='1'}catch{}
  let inside=false,phase=null,action='',lastExit=false,third=true,prev=null;
  const task=document.createElement('button'),act=document.createElement('button');
  task.id='readTask';act.id='libraryAction';
  task.type='button';act.type='button';
  task.title='点击展开或前往图书馆看书';
  task.hidden=act.hidden=true;
  let taskExpanded=false;
  stage.append(task,act);
  const book=document.createElement('dialog');
  book.id='libraryBook';
  book.innerHTML='<small>成理工程　/　校园随笔</small><h2>靠窗的位置</h2><p>从南坡走上来，鞋底还带着一点潮气。推门时，风把借书单折了个角。窗边的同学挪开书包，给我留下一张椅子。</p><p>那天下午，我只记得阳光从书脊上慢慢挪到桌沿。离开前，我把那张借书单夹在读到的地方。</p><form method="dialog"><button>合上书</button></form>';
  document.body.append(book);
  const resetInput=()=>{ctrl.keys.clear();room.keys.clear();ctrl.joyVec.x=ctrl.joyVec.y=0;$('joyKnob').style.transform='none'};
  window.addEventListener('blur',resetInput);
  // The close event is queued. Clear on submit/cancel so it cannot
  // swallow the first movement key pressed just after the book closes.
  book.addEventListener('submit',e=>{
    e.preventDefault();resetInput();book.close();
    const canvas=$('webgl');
    canvas.tabIndex=-1;
    canvas.focus({preventScroll:true});
  });
  book.addEventListener('cancel',resetInput);
  book.addEventListener('keydown',e=>{if(book.open)e.stopPropagation()});
  const prompt=(a,label)=>{
    action=a;act.hidden=!a;
    if(a&&act.textContent!==label)act.textContent=label;
  };
  const step=()=>done?'✓ 图书馆':'! 图书馆';
  const stepFull=()=>done?'✓ 已在图书馆看书':'01 去图书馆看书 ›';
  const isNear=()=>Math.abs(ctrl.walkPos.x-703.5)<2.55 && ctrl.walkPos.z>=-62.72 && ctrl.walkPos.z< -55.1;
  function approach(){
    if(phase||room.current)return;
    ui.closeDrawer();
    if(ctrl.mode!=='walk')switchMode('walk');
    resetInput();
    ctrl.teleportTo(703.5,-51,0);
    ctrl.pitch=ctrl.pitchTarget=-.08;
    lastExit=false;
    taskExpanded=false;
    syncModeUI();
  }
  ui.readingQuest={step:stepFull,approach};
  task.onclick=()=>{
    if(inside)return;
    if(!taskExpanded){
      taskExpanded=true;
      task.classList.add('expanded');
      task.textContent=stepFull();
      return;
    }
    approach();
  };
  document.addEventListener('pointerdown',e=>{
    if(taskExpanded && !task.contains(e.target)){
      taskExpanded=false;
      task.classList.remove('expanded');
    }
  },true);
  function slide(amount) {
    const m=new THREE.Matrix4();
    for(const [mesh,i,original,side] of campus.libraryLeaves||[]){
      m.copy(original);m.elements[12]+=side*.92*amount;
      mesh.setMatrixAt(i,m);mesh.instanceMatrix.needsUpdate=true;
    }
  }
  function begin(kind) {
    ctrl.resetWalkOrbit();
    resetInput();prompt('');task.hidden=true;
    phase={kind,t:0,x:inside?room.walkPos.x:ctrl.walkPos.x,z:inside?room.walkPos.z:ctrl.walkPos.z};
  }
  function use(){
    if(phase||book.open||ui.activeView!=='campus'||ui.activePanel)return;
    if(action==='open'&&ctrl.mode==='walk'&&isNear())begin('enter');
    else if(action==='exit'&&inside)begin('leave');
    else if(action==='read'&&inside){
      resetInput();book.showModal();done=true;
      try{localStorage.setItem(key,'1')}catch{}
      prompt('');
    }
  }
  act.onclick=use;
  window.addEventListener('keydown',e=>{
    if(!action||e.repeat||e.code!=='KeyE'||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||book.open)return;
    e.preventDefault();e.stopImmediatePropagation();use();
  },true);
  function attach(){
    inside=true;third=ctrl.walkViewMode==='third';
    room.root.add(hero.group);
    room.autoTour=false;room.yaw=Math.PI;room.pitch=-.055;room.walkPos.set(0,1.62,.54);
    const mat=room._mat('entryTint',{color:0x558297,transparent:true,opacity:.65});
    const edge=room._mat('entryEdge',{color:0x35474c});
    const doors=[];
    for(const side of [-1,1]){
      const g=new THREE.Group();room.root.add(g);doors.push(g);
      for(const [x,y,w,h,m] of [[0,1.5,1.47,2.98,mat],[-.71,1.5,.065,3,edge],[.71,1.5,.065,3,edge],[0,2.92,1.5,.12,edge],[-.51*side,1.22,.055,.7,edge]]){
        const pane=new THREE.Mesh(room.unitBox,m);pane.scale.set(w,h,.06);pane.position.set(x,y,m===mat?0:.07);g.add(pane);
      }
    }
    room.slideExit=f=>doors.forEach((g,i)=>g.position.x=(i?1:-1)*(.75+f*1.45));
    room.slideExit(1);
    for(const item of room.current.furniture){
      const [cx,,cz]=item.p,[sx,,sz]=item.s;
      room.wallColliders.push({cx,cz,sx,sz,rotY:item.rotY||0});
    }
    stage.classList.add('library-inside');
    $('ibExitBtn').textContent='回到门口';
    $('ibTourBtn').textContent=third?'第一视角':'肩后视角';
    $('joyPad').classList.remove('hidden');$('joyLbl').textContent='行走';
    begin('arrive');
  }
  function detach(){
    if(!inside)return false;
    worldRoot.add(hero.group);hero.group.visible=false;
    stage.classList.remove('library-inside');$('ibExitBtn').textContent='返回校园 3D';
    room.slideExit=null;inside=false;phase=null;prev=null;prompt('');task.hidden=true;
    resetInput();return true;
  }
  function outside(){
    ctrl.mode='walk';ctrl.controls.enabled=false;lastExit=true;
    ctrl.teleportTo(703.5,-56.3,Math.PI);
    ctrl.pitch=ctrl.pitchTarget=-.08;ctrl._applyWalkCamera();syncModeUI();slide(0);
  }
  function animateHero(dt){
    const p=room.walkPos,fx=-Math.sin(room.yaw),fz=-Math.cos(room.yaw);
    const moving=prev&&Math.hypot(p.x-prev.x,p.z-prev.z)>.0001;
    hero.update(p.x,p.y-1.62,p.z,room.yaw,moving,dt);
    prev={x:p.x,z:p.z};
    let d=0;
    if(third)for(let r=.16;r<=2.65;r+=.16){
      if(room._hitsWall(p.x-r*fx,p.z-r*fz))break;
      d=r;
    }
    hero.group.visible=d>1.05;
    if(hero.group.visible){
      camera.position.set(p.x-d*fx,p.y+.66,p.z-d*fz);
      camera.lookAt(p.x+3.5*fx,p.y-.28+Math.sin(room.pitch)*4.8,p.z+3.5*fz);
    }else room._applyCam();
  }
  function update(dt){
    const walking=ctrl.mode==='walk'&&!room.current;
    const blocked=ui.activeView!=='campus'||ui.activePanel||book.open||document.querySelector('.pc-modal-mask:not(.hidden)');
    if(!walking&&!inside||blocked){
      if(!walking&&!inside&&phase){phase=null;slide(0)}
      prompt('');task.hidden=true;return false;
    }
    if(phase){
      phase.t=Math.min(1,phase.t+dt/(phase.kind==='enter'?1.35:.88));
      const {t,kind,x,z}=phase, k=t*t*(3-2*t);
      if(kind==='enter'){
        slide(Math.min(1,t*2.4));
        const p=ctrl.walkPos;p.x=x+(703.5-x)*k;p.z=z+(-62.77-z)*k;
        p.y=ctrl.getWalkSurfaceY(p.x,p.z)+ctrl.walkEyeHeight;
        ctrl.walkYaw=ctrl.walkYawTarget=0;ctrl._applyWalkCamera();
        hero.update(p.x,p.y-ctrl.walkEyeHeight,p.z,0,true,dt);
        if(t>=1){
          slide(0);phase=null;
          if(enterInterior('int_library').ok)attach();
        }
      }else{
        const enter=kind==='arrive';
        room.walkPos.set(x*(1-k),1.62,z+((enter?4.35:.5)-z)*k);
        room.yaw=enter?Math.PI:0;
        room.slideExit(enter?Math.min(1,2-2*t):Math.min(1,t*2));
        animateHero(dt);
        if(t>=1){phase=null;if(!enter){resetInput();exitInterior()}}
      }
      return true;
    }
    task.hidden=false;task.disabled=inside;
    if(inside){
      room.update(dt,ctrl.joyVec);
      animateHero(dt);
      const {x,z}=room.walkPos;
      const door=Math.hypot(x,z);
      const dist=Math.min(...room.current.furniture.filter(i=>i.c===34&&i.p[2]>25).map(i=>Math.hypot(x-i.p[0],z-i.p[2])));
      const reading=dist<2.55;
      if(door<2.6)prompt('exit','出门');
      else if(reading)prompt('read',done?'再读一次':'看书');
      else prompt('');
      task.textContent=done?'✓ 看书完成 · 返回正门 '+Math.ceil(door)+' 米':reading?'01　点「看书」翻开书页':z<27?'01　沿中间过道到阅览桌 · '+Math.ceil(dist)+' 米':'01　走近两侧的木桌 · '+Math.ceil(dist)+' 米';
      return true;
    }
    const dist=Math.hypot(ctrl.walkPos.x-703.5,ctrl.walkPos.z+62.5);
    if(!isNear())lastExit=false;
    const near=isNear()&&!lastExit;
    prompt(near?'open':'','开门');
    const isClose = near || (dist<16&&!lastExit);
    task.classList.toggle('expanded', taskExpanded || isClose);
    task.textContent=near?'! 沫若图书馆 · 正门':dist<16&&!lastExit?'! 走向图书馆正门 · '+Math.ceil(dist)+' 米':(taskExpanded?stepFull():step());
    task.disabled=dist<16&&!lastExit;
    return false;
  }
  function returnDoor(){
    if(phase)return;
    resetInput();room.walkPos.set(0,1.62,2);room.yaw=0;room.pitch=-.05;
  }
  function view(){third=!third;$('ibTourBtn').textContent=third?'第一视角':'肩后视角'}
  return {get inside(){return inside},update,detach,outside,returnDoor,view,approach};
}
