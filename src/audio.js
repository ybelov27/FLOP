export function soundtrack(enabled){
  let ctx,master,loop,active=false
  const sounds={}
  async function start(){
    if(!ctx){
      ctx=new AudioContext()
      master=ctx.createGain()
      master.gain.value=enabled?1:0;master.connect(ctx.destination)
      for(const key of ['slap','splash','crash','caper']){
        fetch('./audio/'+key+'.mp3').then(r=>r.arrayBuffer()).then(data=>ctx.decodeAudioData(data)).then(b=>{
          sounds[key]=b
          if(key==='caper'){
            loop=ctx.createGain();loop.gain.value=.54;loop.connect(master)
            const source=ctx.createBufferSource();source.buffer=b;source.loop=true;source.connect(loop);source.start()
          }
        }).catch(()=>{})
      }
    }
    if(ctx.state==='suspended')await ctx.resume()
    active=true
  }
  function sound(key,volume=1,rate=1){
    if(!ctx||!sounds[key]||!enabled)return
    const src=ctx.createBufferSource(),gain=ctx.createGain()
    gain.gain.value=volume;src.buffer=sounds[key];src.playbackRate.value=rate;src.connect(gain);gain.connect(master);src.start()
  }
  function chirp(from,to,length=.17,vol=.1,delay=0){
    if(!ctx||!enabled)return
    const t=ctx.currentTime+delay,osc=ctx.createOscillator(),amp=ctx.createGain()
    osc.frequency.setValueAtTime(from,t)
    osc.frequency.exponentialRampToValueAtTime(to,t+length)
    amp.gain.setValueAtTime(.0001,t);amp.gain.exponentialRampToValueAtTime(vol,t+.012)
    amp.gain.exponentialRampToValueAtTime(.0001,t+length)
    osc.connect(amp);amp.connect(master);osc.start(t);osc.stop(t+length+.02)
  }
  function toggle(on){enabled=on;if(!ctx)start();else master.gain.setTargetAtTime(on?1:0,ctx.currentTime,.03)}
  function quiet(on){if(loop)loop.gain.setTargetAtTime(on?.18:.54,ctx.currentTime,.1)}
  function background(hidden){if(!active)return;if(hidden)ctx.suspend();else ctx.resume()}
  return {start,sound,chirp,toggle,quiet,background}
}
