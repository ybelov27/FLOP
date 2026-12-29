import {addSupport} from './supports.js'
import {loadAsset} from './assets.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { ocean, water } from './light.js'
import { hazard, hasHazard, px } from './sim.js'
import { chapters } from './story.js'
import { modelGroup } from './world.js'
import { platform, ferryDeck } from './props.js'
const PI=Math.PI
const cream=0xfff2ca,ink=0x133345,red=0xf1371c,gold=0xffad0e,steel=0xacc4cf
function solid(g,geo,c,x,y,z,options={}){
  const m=new T.Mesh(geo,new T.MeshStandardMaterial({color:c,roughness:.34,...options}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m
}
function ball(g,x,y,z,w,h,d,c){
  const m=solid(g,new T.SphereGeometry(1,18,12),c,x,y,z)
  m.scale.set(w,h,d);return m
}
function box(g,x,y,z,w,h,d,c,r=.04,options){
  return solid(g,new RoundedBoxGeometry(w,h,d,2,r),c,x,y,z,options)
}
function sign(g,label,y,w,color){
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=192
  const c=canvas.getContext('2d')
  c.fillStyle=color;c.beginPath();c.roundRect(0,0,768,192,34);c.fill()
  c.strokeStyle='#fff6cf';c.lineWidth=7;c.beginPath();c.roundRect(12,12,744,168,26);c.stroke()
  c.fillStyle='#fff6cf';c.font='112px "Anton"';c.textAlign='center';c.textBaseline='middle'
  c.fillText(label,384,96,690)
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace
  const m=solid(g,new T.PlaneGeometry(w,w/4),0xffffff,0,y,.1,{map,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.25})
  m.castShadow=false
}
function arch(g,label,w){
  for(const s of [-1,1]){
    box(g,w*s/2,2.8,0,.17,5.6,.17,red)
    ball(g,w*s/2,5.65,0,.18,.18,.18,gold)
    for(let i=0;i<7;i++)box(g,w*s/2,.45+i*.72,0,.18,.32,.18,cream)
  }
  box(g,0,5,0,w+.44,1.27,.17,ink)
  sign(g,label,5,5,'#0d5959')
}
let coinFace,rind,gullModel
export async function loadFixtures(){
  gullModel=(await loadAsset(new GLTFLoader(), './models/herring_gull.glb')).scene
  gullModel.traverse(m=>{if(m.isMesh){m.castShadow=m.receiveShadow=true;m.material.side=T.DoubleSide}})
  const canvas=document.createElement('canvas');canvas.width=canvas.height=512
  const ctx=canvas.getContext('2d');ctx.translate(256,256)
  ctx.fillStyle='#151515';ctx.fillRect(-256,-256,512,512)
  ctx.strokeStyle='#bbb';ctx.lineWidth=6
  for(const r of [188,227]){ctx.beginPath();ctx.arc(0,0,r,0,PI*2);ctx.stroke()}
  ctx.fillStyle='#eee'
  for(let i=0;i<48;i++){
    ctx.rotate(PI/24);ctx.beginPath();ctx.arc(0,207,5,0,PI*2);ctx.fill()
  }
  ctx.beginPath();ctx.moveTo(160,0);ctx.bezierCurveTo(84,-90,-22,-78,-104,-14)
  ctx.lineTo(-162,-66);ctx.lineTo(-147,0);ctx.lineTo(-162,69)
  ctx.lineTo(-104,16);ctx.bezierCurveTo(-23,78,74,81,160,0);ctx.fill()
  ctx.fillStyle='#222';ctx.beginPath();ctx.arc(100,-10,9,0,PI*2);ctx.fill()
  ctx.lineWidth=8;ctx.strokeStyle='#222';ctx.beginPath();ctx.arc(120,0,56,2.36,3.95);ctx.stroke()
  ctx.fillStyle='#bbb';ctx.font='48px "Anton"';ctx.textAlign='center'
  ctx.fillText('FIN & SON',0,-87);ctx.fillText('01',0,138)
  coinFace=new T.CanvasTexture(canvas)
  const melon=document.createElement('canvas');melon.width=1024;melon.height=512
  const c=melon.getContext('2d'), pixels=c.createImageData(1024,512)
  for(let y=0;y<512;y++)for(let x=0;x<1024;x++){
    const i=(y*1024+x)*4
    const streak=Math.cos(x/1024*PI*24+Math.sin(y*.057+.02454*x)*.56+.45*Math.sin(y*.25+.092*x)+Math.random()*.54)
    const v=(.68+.27*Math.sin(x*.11+y*.12)+.17*Math.random())*(streak>.16?.23:1)
    pixels.data.set([23+107*v,56+116*v,23+35*v,255],i)
  }
  c.putImageData(pixels,0,0);rind=new T.CanvasTexture(melon);rind.colorSpace=T.SRGBColorSpace
}
function medal(g){
  const metal={metalness:.81,roughness:.29,emissive:0xc67918,emissiveIntensity:.28}
  solid(g,new T.CylinderGeometry(.515,.515,.105,52),0xf0b954,0,0,0,metal).rotation.x=PI/2
  for(const s of [-1,1]){
    solid(g,new T.TorusGeometry(.495,.022,8,44),0xffcf7a,0,0,s*.05,metal)
    solid(g,new T.CircleGeometry(.49,48),0xffcc7c,0,0,s*.056,{...metal,map:coinFace,bumpMap:coinFace,bumpScale:.74,emissiveMap:coinFace,emissiveIntensity:.83}).rotation.y=s===1?0:PI
  }
}
function dishes(g){
  const profile=[[0,.011],[.3,.011],[.315,0],[.34,.002],[.348,.019],[.467,.034],[.589,.093],[.613,.115],[.611,.137],[.595,.144],[.581,.14],[.471,.084],[.35,.059],[0,.059]]
  const ceramic=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),40)
  for(let i=0;i<5;i++){
    const m=solid(g,ceramic,0xe5e4da,0,.087*i,0,{roughness:.16})
    m.rotation.z=Math.sin(i)*.041
    const rim=solid(g,new T.TorusGeometry(.596,.007,5,42),0x2d526a,0,.14+.087*i,0)
    rim.rotation.set(PI/2,Math.sin(i)*.041,0)
  }
}
function knife(g){
  const shape=new T.Shape()
  shape.moveTo(-1.36,.1);shape.quadraticCurveTo(-.25,-.09,1.32,.048)
  shape.lineTo(1.32,.97);shape.lineTo(-1.32,.97);shape.closePath()
  shape.holes.push(new T.Path().absarc(-1.065,.73,.088,0,2*PI,false))
  const geo=new T.ExtrudeGeometry(shape,{depth:.063,bevelEnabled:true,bevelSegments:3,bevelSize:.022,bevelThickness:.02})
  solid(g,geo,steel,0,0,-.033,{metalness:.92,roughness:.23})
  box(g,.16,.083,0,2.36,.071,.105,0xf5fbff,.022,{metalness:.8,roughness:.19})
  box(g,2.17,.82,0,1.75,.32,.25,0x392019,.11)
  box(g,1.44,.82,0,.29,.328,.258,steel,.056,{metalness:.82})
  for(let i=0;i<3;i++)ball(g,1.8+i*.48,.82,.125,.042,.042,.013,0xd5b985)
}
function melon(g){
  const m=solid(g,new T.SphereGeometry(.71,48,28),0xffffff,0,0,0,{map:rind,bumpMap:rind,bumpScale:.013,roughness:.41})
  m.scale.z=1.14
  ball(g,0,0,.80,.05,.046,.027,0x7c6426)
}
function gull(g){
  g.add(gullModel.clone())
}
function transport(i,p){
  const root=new T.Group()
  if(i===0){
    const cart=modelGroup('cart')
    cart.position.y=-3.88;cart.scale.set(1.49,1.15,2.67)
    root.add(cart)
    const steel={roughness:.23,metalness:.85}
    box(root,0,-.012,0,p.w,.08,p.d,0xb8bdc1,.038,steel)
    for(const side of [-1,1]){
      const stack=new T.Group()
      dishes(stack);stack.position.set(2.06*side,-1.44,1.1);root.add(stack)
      stack.scale.y=1.24
    }
    const plate=new T.Group();root.add(plate)
    plate.position.set(0,-.85,2.92);sign(plate,'FIN & SON',.36,2.76,'#353e3c')
  }else{
    const boat=modelGroup('dory')
    boat.rotation.y=PI;boat.scale.set(2.43,2.96,1.73);boat.position.y=-3.57;root.add(boat)
    root.add(ferryDeck())
    for(const side of [-1,1]){
      box(root,side*3.3,.22,0,.14,.49,5.7,0xcfc7a9)
      const life=solid(root,new T.TorusGeometry(.53,.132,10,36),0xb6441d,side*3.16,.57,.57)
      life.rotation.y=PI/2
    }
  }
  return root
}
export function deck(group,g){
  const animate=[],pools=[],pieces=[]
  if(g.chapter){
    const sea=ocean(g.chapter===2)
    sea.position.set(0,-3.48,-56);group.add(sea);pools.push(sea)
  }
  for(const p of g.pads){
    const root=p.event==='end'&&g.chapter!==2?transport(g.chapter,p):platform(p.kind,p.w,p.d)
    addSupport(root,p,g.chapter)
    group.add(root);root.position.set(p.x,p.y,-p.s)
    pieces.push(root)
    if(p.event==='move')animate.push((g)=>root.position.x=px(p,g.t))
    if(p.save){
      const pool=water(p.w-.56,p.d-.56);pool.position.y=.036;root.add(pool);pools.push(pool)
      const post=new T.Group();root.add(post)
      post.position.set(-p.w*.39,0,-p.d*.42)
      box(post,0,.7,0,.08,1.48,.08,ink)
      sign(post,'SAVE',1.52,1.65,'#057c81')
    }
    if(p.event==='end'){
      const finish=new T.Group();root.add(finish);finish.position.z=-1.82
      arch(finish,chapters[g.chapter].goal,p.w*.84)
      animate.push((g,t,shot)=>{
        finish.visible=!g.won&&shot===0
        const drift=shot*shot*(g.chapter===0?.57:.49)
        root.position.z=-p.s-(g.chapter===2?0:drift)
        root.rotation.z=g.chapter===1?Math.sin(t*2)*.013:0
        if(g.chapter===0)root.position.x=.47*Math.sin(shot*1.7)*Math.min(1,shot)
      })
    }
    if(!p.event||p.event==='move')continue
    const a=new T.Group();root.add(a)
    if(p.event==='gold'){
      medal(a);animate.push((g,t)=>{
        a.visible=!g.tokens.has(p.i);a.position.y=1.2+Math.sin(t*3.2)*.12;a.rotation.y=.61*Math.sin(t*2);a.rotation.x=-.16
      })
    }
    if(p.event==='crash'){
      dishes(a);a.position.set(p.w*.255,0,-p.d*.205)
      animate.push(g=>a.visible=!g.broken.has(p.i))
    }
    if(hasHazard(p)){
      ;({knife,melon,gull}[p.event])(a)
      const warn=solid(root,new T.RingGeometry(.79,.86,36),red,0,.052,0,{emissive:red,emissiveIntensity:.55})
      warn.rotation.x=-PI/2;warn.castShadow=false
      animate.push(g=>{
        const h=hazard(p,g.t)
        a.position.set(h.x-p.x,h.y-p.y,0)
        if(p.event==='melon')a.rotation.z=-a.position.x/.72
        if(p.event==='gull'){
          a.rotation.y=Math.atan2(-.2*Math.sin(g.t*2.5),Math.cos(g.t*2.5))
          for(const s of [-1,1])a.getObjectByName(s>0?'WingR':'WingL').rotation.x=s*Math.sin(g.t*10)*.47
        }
        if(g.stand===p.i||g.furthest>p.i)a.visible=false
        else a.visible=true
        warn.visible=a.visible
      })
    }
  }
  return (g,t,shot)=>{
    for(const pool of pools)pool.userData.time.value=t
    for(const f of animate)f(g,t,shot)
    pieces.forEach((obj,i)=>obj.visible=shot>1&&g.chapter===2?i===pieces.length-1:g.pads[i].s>g.s-15&&g.pads[i].s<g.s+69)
  }
}

export function hook(){
  const g=new T.Group()
  const path=new T.CatmullRomCurve3([new T.Vector3(0,1,0),new T.Vector3(0,.15,0),new T.Vector3(.13,0,0),new T.Vector3(.32,.05,0),new T.Vector3(.36,.23,0)])
  solid(g,new T.TubeGeometry(path,32,.026,8),steel,0,0,0,{metalness:.75})
  
  ball(g,0,1.1,0,.19,.25,.19,red)
  ball(g,0,1.02,0,.184,.175,.184,cream)
  return g
}
