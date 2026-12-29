const locations=['kitchen','market','pier']
const library=['slap','air','coin','spring','paper','splash','crash','knife','gull','ferry','cart','bell','reel','boat',...locations,'caper']

export function soundtrack(settings){
  let ctx,master,music,atmos,foley,scene=0,quiet=false
  const sounds={},beds={},transients=new Set()
  function mix(){
    if(!ctx)return
    const set=(gain,v)=>gain.gain.setTargetAtTime(v,ctx.currentTime,.095)
    set(master,settings.sound?1:0)
    set(music,(quiet?.26:.55)*settings.music)
    set(atmos,(quiet?.095:.16)*settings.effects)
    set(foley,settings.effects)
    for(const id of locations)if(beds[id])set(beds[id],id===locations[scene]?1:0)
  }
  function channel(output,level=1){
    const gain=ctx.createGain()
    gain.gain.value=level;gain.connect(output)
    return gain
  }
  function source(key,output,rate=1,loop=false){
    const node=ctx.createBufferSource()
    node.buffer=sounds[key];node.playbackRate.value=rate;node.loop=loop
    node.connect(output);node.start()
    return node
  }
  async function start(){
    if(!ctx){
      ctx=new AudioContext({latencyHint:'interactive'})
      const limiter=ctx.createDynamicsCompressor()
      limiter.threshold.value=-8;limiter.ratio.value=8;limiter.connect(ctx.destination)
      master=channel(limiter,settings.sound?1:0)
      music=channel(master,0);atmos=channel(master,0);foley=channel(master)
      mix()
      for(const key of library){
        fetch('./audio/'+key+'.mp3').then(r=>r.arrayBuffer()).then(data=>ctx.decodeAudioData(data)).then(b=>{
          sounds[key]=b
          if(key==='caper')source(key,music,1,true)
          if(locations.includes(key)){
            beds[key]=channel(atmos,0);source(key,beds[key],1,true);mix()
          }
        }).catch(()=>console.warn('Audio unavailable',key))
      }
    }
    if(ctx.state==='suspended')await ctx.resume()
  }
  function sound(key,volume=1,rate=1,pan=0){
    if(!ctx||!sounds[key]||!settings.sound)return
    const pos=ctx.createStereoPanner()
    pos.pan.value=Math.min(1,Math.max(-1,pan));pos.connect(foley)
    const gain=channel(pos,volume)
    const src=source(key,gain,rate)
    transients.add(src)
    src.onended=()=>{transients.delete(src);gain.disconnect();pos.disconnect()}
  }
  function chirp(from,to,length=.17,vol=.1,delay=0){
    if(!ctx||!settings.sound)return
    const t=ctx.currentTime+delay,osc=ctx.createOscillator(),amp=channel(foley,0)
    osc.frequency.setValueAtTime(from,t)
    osc.frequency.exponentialRampToValueAtTime(to,t+length)
    amp.gain.setValueAtTime(.0001,t);amp.gain.exponentialRampToValueAtTime(vol,t+.012)
    amp.gain.exponentialRampToValueAtTime(.0001,t+length)
    osc.connect(amp);osc.start(t);osc.stop(t+length+.02)
    osc.onended=()=>amp.disconnect()
  }
  return {start,sound,chirp,mix,cut(){for(const clip of transients)clip.stop()},quiet(on){quiet=on;mix()},location(i){scene=i;mix()},
    background(hidden){if(ctx){if(hidden)ctx.suspend();else ctx.resume()}}}
}
