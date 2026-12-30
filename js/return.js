// 返校手记。坐标为已有校园世界坐标，信件、种植和落款仅存本机。
import { makeMemories } from './return-scene.js?v=41';
import { campusSounds } from './return-sounds.js?v=40';

const spots = {
  home: ['南坡街口',521.5,300,-.24,-.055,'头一回上南坡，谁帮你提的箱子？','GM004 GM012 GM010'],
  shop: ['南坡早点铺',519,296,.75,-.12,'“虽然吃不到叔的饼，但也要好好吃早饭。”','GM062 GM061 GM010'],
  library: ['老图书馆',768,-48,0,.11,'靠窗那个位子，还有人吗？','GM003 GM042','2014'],
  cinema: ['青年影院',768,-48,0,.11,'散场以后，你们走的哪条路？','GM068 GM067 GM065','2026'],
  dorm: ['半亩园',484,-45,Math.PI,-.015,'熄灯以后，谁还在小声说话？','GM058 GM063 GM064'],
  lake: ['沫若湖',143,-80,-.4,-.05,'绕了一圈又一圈，还舍不得回去。','P0127 P0115 GM086'],
  gate: ['西校门',8,-18,-.36,.08,'后来，我们在校门口拍了最后一张合照。','GM001 GM013 P0246'],
  class: ['第一教学楼',802,-220,1.24,.14,'你还记得第一节课坐在哪一排吗？','GM005 GM002'],
  canteen:['二食堂',603,-272,1.44,.08,'毕业这么久，最想再吃一口什么？','GM009 GM057'],
  garden: ['山顶菜园',810,162,Math.PI,-.19,'在操场边，留下一棵属于你的树。','GM015 GM014'],
  track: ['主运动场',806,127,-1.05,.04,'那天的风，把毕业帽吹向了哪一边？','GM015 GM014'],
  station: ['肖坝车站',883,470,-1.5,.09,'那天以为只是放了一个很长的暑假。','GM011 GM004'],
};
const $ = id => document.getElementById(id);
const key = 'cdutetc.return.v1';
const labels = {places:'重游',garden:'菜园',mail:'信箱',prefs:'偏好'};
const day = 86400000;
const crops = ['土豆','向日葵','西瓜'];

export function installReturnBook(ctx) {
  const {camCtrl:c,ui,campus,guideSystem,markerRoot,applyEra,applyWeather,switchMode,renderer,scene,camera} = ctx;
  let state = {letters:{},beds:[null,null,null],tree:null,fantasy:true};
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (data?.letters && Array.isArray(data.beds) && data.beds.length===3) Object.assign(state,data);
  } catch {}
  // V40 存信或种菜也会写入默认的 false，并不能表示用户主动关闭过。
  // 迁移时保留旧信件和种植数据，此后只认用户在新版明确设置的开关。
  state.fantasy=state.fantasyChoice!==false;
  const sound = campusSounds();
  const dialog = document.createElement('dialog');
  dialog.id='returnBook';
  dialog.setAttribute('aria-labelledby','rbHeading');
  dialog.innerHTML = `<header><div><small>乐山　肖坝路 222 号</small><h2 id="rbHeading">返校手记</h2></div>
    <button data-action="close" aria-label="合上手记">×</button></header>
    <nav>${Object.entries(labels).map(([k,t])=>`<button data-page="${k}">${t}</button>`).join('')}</nav>
    <section id="rbContent"></section><div id="rbMsg" role="status"></div>`;
  document.body.append(dialog);
  const body=$('rbContent'), here=$('memoryHere'), hud=$('walkHud');
  const hashes=Object.keys(spots).map(k=>'#return-'+k).concat('#graduation');
  let coins=false, dusk=false, lastWeather='summer', near='', place='home', index=0, art, page='', paused=true;
  let lastSeason='', nextCheck=0, shot='', mounted=false;
  const drafts = {};
  function save(message){
    try{localStorage.setItem(key,JSON.stringify(state));$('rbMsg').textContent=message}
    catch{$('rbMsg').textContent='当前浏览器不能保存数据，本次更改仅保留到关闭页面。'}
  }
  function toggleCoins(on){
    coins=on; hud.classList.toggle('has-coins',on);
    ctx.parkourSystem.setVisible(on && c.mode==='walk');
    if(on)ctx.parkourSystem.ensureNearby(c.walkPos,c.walkYaw);
    else for(const id of ['parkourCombo','parkourToast'])$(id)?.classList.add('hidden');
  }
  const route = ['dorm','track','shop','lake','gate'];
  const story = document.createElement('button');
  story.id='lastSummer';story.hidden=true;hud.append(story);
  let leg=0;
  function moveOn(){
    if(leg===route.length){evening(false);return}
    visit(route[leg++]);
    story.textContent=leg===route.length?'那天以为只是放了一个很长的暑假。　合上':'下一站 · '+spots[route[leg]][0]+'　→';
  }
  story.onclick=moveOn;
  function resetDusk(){story.hidden=true;dusk=false;hud.classList.remove('graduation')}
  function evening(on){
    if(!on){if(dusk)applyWeather(lastWeather);return}
    if(dusk)return;
    lastWeather=ctx.weather();applyWeather('summer');
    dusk=true;hud.classList.add('graduation');
    const {atmosphere,sun,hemi}=ctx, sky=atmosphere.skyUniforms;
    sky.zenith.value.set(0x454574);sky.middle.value.set(0xffa875);
    sky.shadowTint.value.set(0xb56e80);sky.brightTint.value.set(0xffd099);
    scene.fog.color.set(0xf7b096);sky.mist.value.copy(scene.fog.color);
    sky.sunDir.value.set(-1,.16,-.55).normalize();
    sun.color.set(0xffb16e);sun.intensity*=.62;
    hemi.color.set(0xeabceb);hemi.intensity*=.73;
    renderer.toneMappingExposure*=.88;
    renderer.shadowMap.needsUpdate=true;
  }
  function visit(id){
    if(!Object.hasOwn(spots,id))return;
    dialog.close();ctx.setPureView(false);
    if(c.mode!=='walk')switchMode('walk');
    const [,x,z,yaw,pitch,,,year]=spots[id];
    if(year)applyEra(year);
    const atDoor=id==='cinema' && state.fantasy;
    c.teleportTo(atDoor?765:x,atDoor?-63:z,yaw);
    c.pitch=c.pitchTarget=atDoor?-.045:pitch;
    c._applyWalkCamera();
    nextCheck=0;
  }
  function fromHash(){
    if(!hashes.includes(location.hash))return;
    ui.switchView('campus');
    if(location.hash==='#graduation'){leg=0;moveOn();evening(true)}
    else visit(location.hash.slice(8));
  }
  window.addEventListener('hashchange',fromHash);
  function options(id){
    return Object.entries(spots).map(([k,s])=>`<option value="${k}" ${k===id?'selected':''}>${s[0]}${state.letters[k]?' · 有信':''}</option>`).join('');
  }
  function toggle(action,title,desc,on){
    return `<button class="rbSwitch" data-action="${action}" aria-pressed="${on}"><span><b>${title}</b><small>${desc}</small></span><i>${on?'开':'关'}</i></button>`;
  }
  function draw(){
    dialog.querySelectorAll('[data-page]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.page===(page==='photo'?'places':page))));
    $('rbMsg').textContent='';
    if(page==='places'){
      body.innerHTML=`<button class="rbEvening" data-action="dusk"><span><b>毕业前的最后一个傍晚</b><small>${dusk?'回到白天，留在原地':'从半亩园出发，去西校门道别'}</small></span><strong>${dusk?'结束':'出发'} →</strong></button>
      <p>选个地方走走。到达后点画面下方的地名，就能翻看实拍。</p>
      <div class="rbPlaces">${Object.entries(spots).map(([k,s])=>`<button data-go="${k}">${s[0]}<small>${s[7]||''} ↗</small></button>`).join('')}</div>
      <p>同一个位置，2014 年是老图书馆，2026 年是青年影院。试试站在门口切换年代。</p>`;
    } else if(page==='prefs'){
      body.innerHTML=toggle('fantasy','童年幻想','八个孩子各带一只小伙伴在校园里散步，走近会和你打招呼。青年影院门口还有两只守卫。',state.fantasy)+
        toggle('sound','校园原声','合成的湖水、夏蝉、球场和雨声，随地点与天气变化。',sound.enabled)+
        toggle('coins','跑酷和收集','显示金币、跳跃键、图鉴与向导标记，保留以往进度。',coins)+
        `<p>自动步速从散步开始，1.5 秒后正常行走，4 秒后达到 3 倍速。点击摇杆上方的按钮可以锁定步速。</p>
        <div class="rbRow"><button data-action="help">操作说明</button><button data-action="quiet">纯净视角</button><button data-action="quests">校园向导</button></div>`;
    } else if(page==='mail'){
      body.innerHTML=`<label>把信留在 <select id="rbTo">${options(place)}</select></label>
      <p>${spots[place][5]}</p><textarea id="rbLetter" rows="6" maxlength="1200" placeholder="给那年的自己，或许久未见的人……" aria-label="信件内容"></textarea>
      <div class="rbRow"><button class="rbPrimary" data-action="store">存到本机</button><button data-go="${place}">去这里</button><button data-action="remove" ${state.letters[place]?'':'disabled'}>删除</button></div>
      <p>每个地点一封信。仅保存在当前浏览器，不会发送。共用设备上的其他人也能看到，清除网站数据会删除记录。</p>`;
      $('rbLetter').value=drafts[place]??state.letters[place]??'';
      $('rbLetter').oninput=e=>drafts[place]=e.target.value;
      $('rbTo').onchange=e=>{place=e.target.value;draw()};
    } else if(page==='garden'){
      body.innerHTML=`<div class="rbRow"><b>操场边的三畦地</b><button data-go="garden">去山顶看看 ↗</button></div>
      <p>这是想象中的毕业菜园。按真实时间生长，三天长成，不会枯萎。换季时也会换上不同的颜色。</p>
      ${state.beds.map((b,i)=>`<div class="rbRow rbBed"><b>第${'一二三'[i]}畦</b>${b?`<span>${crops[b.type]} · ${Date.now()-b.at>=3*day?'已长成':Date.now()-b.at>=day?'生长中':'新芽'}</span><button data-clear="${i}">换种</button>`:
      crops.map((t,j)=>`<button data-plant="${i},${j}">${t}</button>`).join('')}</div>`).join('')}
      <label>毕业纪念树 <input id="rbName" maxlength="18" placeholder="写下届别或寝室名" /></label>
      <div class="rbRow"><button data-action="tree" class="rbPrimary">${state.tree?'更新树牌':'种下纪念树'}</button><small>${state.tree?'种于 '+new Date(state.tree.at).toLocaleDateString():'树会随时间长大'}</small></div>
      <p>菜园与树牌只存在这个浏览器，不与同屏校友共享。</p>
      <button data-action="gardenMail">给山顶的自己写封信</button>`;
      $('rbName').value=state.tree?.name||'';
    } else {
      const s=spots[place];
      const photos=s[6].split(' ').map(id=>ui.visiblePhotos.find(p=>p.id===id)).filter(Boolean);
      if(!photos.length){body.textContent='这里暂时没有实拍。';return}
      const p=photos[index%photos.length];
      body.innerHTML=`<div class="rbRow"><b>${s[0]}</b><button data-action="next">换一张　${index%photos.length+1} / ${photos.length}</button></div>
        <img id="rbPhoto" alt="校园实拍"><small id="rbCredit"></small><h3>${s[5]}</h3>
        <input id="rbReply" aria-label="明信片寄语" placeholder="写一句话，和眼前的校园一起留念" maxlength="38">
        <div class="rbRow"><button data-action="card" class="rbPrimary">保存今昔明信片</button><button data-page="mail">${state.letters[place]?'读信':'写封信'}</button>
        ${place==='garden'?'<button data-page="garden">种菜</button>':''}</div>`;
      const im=$('rbPhoto');im.alt=p.t;im.src=p.fullUrl;
      im.onerror=()=>{im.onerror=null;im.src=p.thumbUrl};
      $('rbCredit').textContent=p.t+'　·　'+(p.credit||'成理工程时光影集');
      $('rbReply').value=drafts['reply'+place]||'';
      $('rbReply').oninput=e=>drafts['reply'+place]=e.target.value;
    }
    body.scrollTop=0;
  }
  function open(tab='places',id=near||place){
    if(!spots[id])return;
    index=0;place=id;page=tab;
    c.keys.clear();c.joyVec.x=c.joyVec.y=0;c._resetWalkSprint();
    if(page==='photo'){
      // Capture only the local WebGL view, without the overlays or any letter text.
      shot='';
      try{renderer.render(scene,camera);shot=renderer.domElement.toDataURL('image/jpeg',.91)}catch{}
    }
    draw();if(!dialog.open)dialog.showModal();
  }
  async function postcard(){
    const img=$('rbPhoto'),caption=$('rbCredit').textContent,line=$('rbReply').value.trim()||spots[place][5];
    const live=new Image(),name=spots[place][0],year=campus.era;
    try{
      live.src=shot;await Promise.all([live.decode(),img.decode()]);
      const card=document.createElement('canvas');card.width=1200;card.height=1600;
      const g=card.getContext('2d');
      g.fillStyle='#fff9ed';g.fillRect(0,0,1200,1600);g.fillStyle='#204b40';
      g.font='bold 48px "Songti SC",serif';g.fillText('回到肖坝路 222 号',54,78);
      function fit(pic,y,h){
        const scale=Math.min(1092/pic.naturalWidth,h/pic.naturalHeight),w=scale*pic.naturalWidth,hh=scale*pic.naturalHeight;
        g.drawImage(pic,600-w/2,y+(h-hh)/2,w,hh);
      }
      fit(live,110,490);g.font='25px sans-serif';g.fillText(name+' · '+year+' 校园模型',54,639);
      fit(img,674,605);g.fillText(caption,54,1322,1092);
      g.font='42px "Kaiti SC",serif';const chars=Array.from(line);
      for(let i=0;i<chars.length;i+=24)g.fillText(chars.slice(i,i+24).join(''),54,1415+i/24*60,1092);
      g.font='24px sans-serif';g.fillText('成理工程 · 返校手记',54,1550);
      const a=document.createElement('a');a.download=name+'-今昔明信片.png';a.href=card.toDataURL();a.click();
      $('rbMsg').textContent='明信片已生成，请查看浏览器下载。';
    }catch{$('rbMsg').textContent='画面尚未加载完成，请收起照片后再试。'}
  }
  dialog.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    const {page:tab,action,go,plant,clear}=b.dataset;
    if(tab){page=tab;draw();return}
    if(go){visit(go);return}
    if(plant){
      const [i,type]=plant.split(',').map(Number);state.beds[i]={type,at:Date.now()};
      art?.refresh();draw();save('种好了。到山顶看看新芽吧。');return;
    }
    if(clear!==undefined){
      if(!confirm('要移除这畦作物，重新选择种子吗？'))return;
      state.beds[Number(clear)]=null;art?.refresh();draw();save('已经腾出一畦地。');return;
    }
    switch(action){
      case 'close':dialog.close();break;
      case 'gardenMail':open('mail','garden');break;
      case 'dusk':if(dusk){evening(false);dialog.close()}else{leg=0;moveOn();evening(true)}break;
      case 'tree':{
        const name=$('rbName').value.trim();
        if(!name){$('rbMsg').textContent='请先给纪念树写个名字。';return}
        state.tree={name,at:state.tree?.at||Date.now()};art?.refresh();draw();save('树牌已挂好。');break;
      }
      case 'store':{
        const v=$('rbLetter').value.trim();if(!v){$('rbMsg').textContent='请先写下想说的话。';return}
        state.letters[place]=v;draw();save('信已留在'+spots[place][0]+'。');break;
      }
      case 'remove':if(confirm('删除这个地点的信件？')){delete state.letters[place];delete drafts[place];draw();save('这封信已删除。')}break;
      case 'card':await postcard();break;
      case 'next':index++;draw();break;
      case 'fantasy':state.fantasyChoice=state.fantasy=!state.fantasy;draw();save(state.fantasy?'去青年影院或南坡早点铺看看吧。':'已收起童年伙伴。');break;
      case 'sound':try{await sound.toggle();draw()}catch{$('rbMsg').textContent='浏览器暂时无法开启原声。'}break;
      case 'coins':toggleCoins(!coins);draw();break;
      case 'help':dialog.close();$('walkNoticeBtn').click();break;
      case 'quiet':dialog.close();ctx.setPureView(true);break;
      case 'quests':dialog.close();$('walkQuestQuickBtn').click();break;
    }
  });
  dialog.addEventListener('close',()=>{if(dialog.open)return;shot='';body.replaceChildren()});
  $('returnBtn').onclick=()=>open();
  here.onclick=()=>open(near==='garden'?'garden':'photo',near);
  function update(active,t,season,pure){
    if(!active && paused)return;
    if(!active){
      if(dusk)evening(false);
      paused=true;if(art)art.root.visible=false;
      markerRoot.visible=true;here.hidden=true;sound.stop();
      for(const g of guideSystem.guides)g.badge.visible=g.ring.visible=true;
      return;
    }
    paused=false;
    if(!art)art=makeMemories(ctx,state);
    art.root.visible=true;
    const show=coins&&!pure;
    if(!mounted||markerRoot.visible!==show){
      mounted=true;markerRoot.visible=show;
      for(const g of guideSystem.guides)g.badge.visible=g.ring.visible=show;
    }
    art.update(t,season,dusk);
    if(t<nextCheck&&lastSeason===season)return;
    nextCheck=t+.17;lastSeason=season;
    const {x,z}=c.walkPos;
    let distance=Infinity;near='';
    for(const [id,s] of Object.entries(spots)){
      if(s[7]&&s[7]!==campus.era)continue;
      const d=Math.hypot(x-s[1],z-s[2]);
      const r=id==='garden'?10:id==='home'?16:id==='shop'?8:id==='library'||id==='cinema'?28:id==='track'?36:22;
      if(d<r&&d<distance){near=id;distance=d}
    }
    sound.update(x,z,season);
    story.hidden=!dusk||pure||dialog.open||!!ui.activePanel||!!c.orbit;
    here.hidden=!near||pure||!!c.orbit||!!ui.activePanel||dialog.open||coins;
    if(near){
      const text=spots[near][0]+' · '+(near==='garden'?'种菜':state.letters[near]?'有信':'看照片');
      if(here.textContent!==text)here.textContent=text;
    }
  }
  return {update,dialog,visit,open,get coins(){return coins},get dusk(){return dusk},resetDusk,hashes,fromHash};
}
