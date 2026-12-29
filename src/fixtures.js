import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { water } from './light.js'
import { hazard, hasHazard, px } from './sim.js'
import { chapters } from './story.js'
import { platform } from './props.js'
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
  c.fillStyle='#fff6cf';c.font='126px "Luckiest Guy"';c.textAlign='center';c.textBaseline='middle'
  c.fillText(label,384,113,690)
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
function medal(g){
  solid(g,new T.CylinderGeometry(.54,.54,.15,40),gold,0,0,0,{metalness:.58,emissive:0xff8500,emissiveIntensity:.46}).rotation.x=PI/2
  for(const s of [-1,1]){
    solid(g,new T.TorusGeometry(.455,.048,8,32),0xffdd3a,0,0,s*.072,{metalness:.35,emissive:0xffa400,emissiveIntensity:1.2})
    ball(g,.06,.025,s*.085,.227,.151,.066,0xfff1a1)
    solid(g,new T.ConeGeometry(.18,.27,3),0xfff1a1,-.205,.025,s*.086).rotation.z=-PI*.5
    ball(g,.17,.055,s*.144,.036,.039,.018,0x994317)
  }
}
function dishes(g){
  for(let i=0;i<5;i++){
    const m=solid(g,new T.CylinderGeometry(.61,.45,.119,28),i%2?cream:0xc4dfe7,0,.06+i*.126,0)
    m.rotation.z=Math.sin(i)*.058
    solid(g,new T.TorusGeometry(.55,.024,5,28),0x138092,0,.122+i*.126,0).rotation.x=PI/2
  }
}
function knife(g){
  box(g,0,.55,0,2.75,1.1,.142,steel,.07,{metalness:.86,roughness:.23})
  box(g,0,.084,0,2.72,.15,.149,0xfafeff,.05,{metalness:.65})
  box(g,2.1,.9,0,1.61,.32,.28,0x552a20,.13)
  for(let i=0;i<3;i++)ball(g,1.67+i*.43,.91,.135,.076,.076,.025,gold)
  ball(g,-1.067,.86,.07,.11,.11,.022,ink)
}
function melon(g){
  const m=ball(g,0,0,0,.72,.72,.72,0x40852b)
  for(let j=0;j<9;j++){
    const arc=solid(g,new T.TorusGeometry(.68,.056,6,16,PI),0xa6d94a,0,0,0)
    arc.rotation.order='YXZ';arc.rotation.z=Math.PI/2;arc.rotation.y=2*PI*j/9
  }
  m.material.roughness=.52
}
export function gull(g){
  ball(g,0,0,0,.58,.32,.34,cream);ball(g,.42,.26,0,.3,.29,.29,0xffffff)
  box(g,.755,.23,0,.42,.126,.22,gold,.06)
  for(const s of [-1,1]){
    ball(g,.53,.33,.244*s,.055,.065,.05,ink)
    box(g,.54,.42,.24*s,.21,.042,.06,ink).rotation.z=-.29
    const wing=new T.Group();g.add(wing);wing.name='wing'+s
    ball(wing,0,.08,.61*s,.3,.085,.62,0xebeff0)
    ball(wing,-.088,.08,s,.215,.08,.38,ink)
    box(g,-.41,-.19,s*.14,.39,.075,.145,gold)
  }
}
export function deck(group,g){
  const animate=[],pools=[],pieces=[]
  if(g.chapter){
    const sea=water(120,212,g.chapter===2)
    sea.position.set(0,-3.48,-56);group.add(sea);pools.push(sea)
  }
  for(const p of g.pads){
    const root=platform(p.kind,p.w,p.d)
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
    }
    if(!p.event||p.event==='move')continue
    const a=new T.Group();root.add(a)
    if(p.event==='gold'){
      medal(a);animate.push((g,t)=>{
        a.visible=!g.tokens.has(p.i);a.position.y=1.2+Math.sin(t*3.2)*.12;a.rotation.y=t*2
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
          a.rotation.y=Math.cos(g.t*2.5)>0?0:PI
          for(const s of [-1,1])a.getObjectByName('wing'+s).rotation.x=s*Math.sin(g.t*11)*.58
        }
        if(g.stand===p.i||g.furthest>p.i)a.visible=false
        else a.visible=true
        warn.visible=a.visible
      })
    }
  }
  return (g,t)=>{
    for(const pool of pools)pool.userData.time.value=t
    for(const f of animate)f(g,t)
    pieces.forEach((obj,i)=>obj.visible=g.pads[i].s>g.s-15&&g.pads[i].s<g.s+69)
  }
}

export function hook(){
  const g=new T.Group()
  const path=new T.CatmullRomCurve3([new T.Vector3(0,1,0),new T.Vector3(0,.15,0),new T.Vector3(.13,0,0),new T.Vector3(.32,.05,0),new T.Vector3(.36,.23,0)])
  solid(g,new T.TubeGeometry(path,32,.026,8),steel,0,0,0,{metalness:.75})
  solid(g,new T.CylinderGeometry(.008,.008,9,6),cream,0,5.5,0)
  ball(g,0,1.1,0,.19,.25,.19,red)
  ball(g,0,1.02,0,.184,.175,.184,cream)
  return g
}
