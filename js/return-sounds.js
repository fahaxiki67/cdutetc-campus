// 只在用户主动开启后创建声源。滤波噪声、夏蝉脉冲和球落地的短促撞击。
export function campusSounds(){
  let ctx,enabled=false,layer='',source,master,timer,noise;
  function stop(){
    clearTimeout(timer);
    if(master){
      const t=ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(0,t,.04);
      source.stop(t+.22);
      const old=master;setTimeout(()=>old.disconnect(),300);
    }
    layer='';master=source=null;
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  async function toggle(){
    if(enabled){enabled=false;stop();return}
    ctx ||= new AudioContext();
    await ctx.resume();
    if(!noise){
      noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate);
      const a=noise.getChannelData(0);
      for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1;
    }
    enabled=true;
  }
  function update(x,z,weather){
    if(!enabled||document.hidden)return;
    const kind=weather==='storm'?'rain':Math.hypot(x-810,z-150)<50?'court':
      Math.hypot(x-150,z+94)<80?'water':weather==='summer'?'summer':'wind';
    if(kind===layer)return;
    stop();layer=kind;
    master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination);
    master.gain.setTargetAtTime(.17,ctx.currentTime,.3);
    source=ctx.createBufferSource();source.buffer=noise;source.loop=true;
    const filter=ctx.createBiquadFilter();
    filter.type='lowpass';filter.frequency.value={rain:3900,water:840,court:190,summer:320,wind:410}[kind];
    source.connect(filter).connect(master);source.start();
    function pulse(){
      const t=ctx.currentTime,hit=ctx.createGain();
      const node=kind==='court'?ctx.createOscillator():ctx.createBiquadFilter();
      if(kind==='court'){
        node.frequency.setValueAtTime(146,t);node.frequency.exponentialRampToValueAtTime(58,t+.09);
        node.start(t);node.stop(t+.21);
      }else{
        node.type='bandpass';node.Q.value=kind==='summer'?22:3;
        node.frequency.value=kind==='summer'?4050:1250+Math.random()*400;
        source.connect(node);
      }
      node.connect(hit).connect(master);
      hit.gain.value=0;
      if(kind==='summer'){
        for(let i=0;i<28;i++){
          hit.gain.setTargetAtTime(.38,t+i*.045,.006);
          hit.gain.setTargetAtTime(.01,t+i*.045+.021,.006);
        }
      }else{
        hit.gain.linearRampToValueAtTime(.54,t+(kind==='court'?.009:.38));
        hit.gain.exponentialRampToValueAtTime(.0001,t+(kind==='court'?.18:1.55));
      }
      const src=source;
      setTimeout(()=>{if(kind!=='court')src.disconnect(node);node.disconnect();hit.disconnect()},1900);
      timer=setTimeout(pulse,kind==='court'?590+Math.random()*320:2250+Math.random()*2600);
    }
    if(['court','summer','water'].includes(kind))pulse();
  }
  return {stop,toggle,update,get enabled(){return enabled}};
}
