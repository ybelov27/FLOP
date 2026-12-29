import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'

// HDR throughout. The lens resolves depth of field before the final film curve.
export function lens(canvas) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(50,1,.08,170)
  const env=new RoomEnvironment(), pmrem=new T.PMREMGenerator(renderer)
  scene.environment=pmrem.fromScene(env,.035).texture
  pmrem.dispose(); env.dispose()
  const sun=new T.DirectionalLight(),skyLight=new T.HemisphereLight(),edge=new T.DirectionalLight()
  edge.position.set(-5,4,-7)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.normalBias=.014;sun.shadow.bias=-.00022
  Object.assign(sun.shadow.camera,{left:-13,right:13,top:13,bottom:-13,near:.2,far:52})
  sun.shadow.camera.updateProjectionMatrix()
  scene.add(sun,sun.target,skyLight,edge)
  const hdr=renderer.extensions.has('EXT_color_buffer_float')
  const depth=new T.DepthTexture(1,1,T.UnsignedIntType)
  const buffer=new T.WebGLRenderTarget(1,1,{type:hdr?T.HalfFloatType:T.UnsignedByteType,depthTexture:depth,
    samples:Math.min(4,renderer.capabilities.maxSamples)})
  const bloom=new UnrealBloomPass(new T.Vector2(100,100),.17,.32,1.45)
  const u={frame:{value:buffer.texture},depth:{value:depth},focus:{value:0},pixel:{value:new T.Vector2()},blur:{value:0},fade:{value:1}}
  const quad=new FullScreenQuad(new T.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
    varying vec2 v;
    uniform sampler2D frame,depth;
    uniform float blur,focus,fade;
    uniform vec2 pixel;
    void main(){
      vec3 col=texture2D(frame,v).rgb;
      if(blur>0.01){
        float z=texture2D(depth,v).r;
        float dist=(.08*170.)/(170.-z*(170.-.08));
        float coc=smoothstep(.10,.75,abs(1.-focus/dist))*blur;
        if(coc>.04){
          vec3 avg=col;
          vec2 dir=vec2(1.,0.);
          for(int n=1;n<=18;n++){
            dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
            avg+=texture2D(frame,v+dir*sqrt(float(n)/18.)*pixel*coc).rgb;
          }
          col=avg/19.;
        }
      }
      vec2 p=v*2.-1.;
      col*=1.-.097*dot(p,p);
      col=mix(vec3(dot(col,vec3(.2126,.7152,.0722))),col,1.08);
      gl_FragColor=vec4(max(vec3(0.),col)*fade,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  }))
  const skydome=new T.Mesh(new T.SphereGeometry(138,48,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{top:{value:new T.Color()},base:{value:new T.Color()},light:{value:new T.Vector3()}},
    vertexShader:`varying vec3 pos;void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 pos;uniform vec3 top,base,light;
    void main(){
      vec3 d=normalize(pos);float l=max(0.,dot(d,normalize(light)));
      vec3 c=mix(base,top,smoothstep(-.1,.65,d.y));
      c+=vec3(1.,.73,.37)*(pow(l,18.)*.56+pow(l,700.)*3.+smoothstep(.999,.9992,l)*4.);
      gl_FragColor=vec4(c,1.);
    }`}))
  skydome.renderOrder=-20
  scene.add(skydome)
  const dir=new T.Vector3()
  let quality='high'
  function light(i){
    const sunset=i===2
    dir.set(...[[13,10,-6],[10,17,-8],[10,8,-18]][i]).normalize().multiplyScalar(25)
    sun.color.set([0xffdb9d,0xffead2,0xffac64][i])
    sun.intensity=[2.45,2.85,3.3][i]
    skyLight.color.set(sunset?0x98bfff:0xbbdeff)
    skyLight.groundColor.set([0xffbc86,0xffe3b0,0xf9a4a3][i])
    skyLight.intensity=[1.14,1.36,1.28][i]
    edge.color.set(sunset?0xffcf95:0xbdefff);edge.intensity=i===0?1.18:.65
    scene.environmentIntensity=i===0?.54:.48
    renderer.toneMappingExposure=[1.08,.96,1.05][i]
    scene.fog=new T.FogExp2([0x9bc8c7,0xace4f7,0xfbc3a0][i],[.027,.016,.013][i])
    const s=skydome.material.uniforms
    s.top.value.set(sunset?0x374db9:0x1686ce)
    s.base.value.set(sunset?0xffac77:0xc0f3ff)
    s.light.value.copy(dir)
  }
  function resize(q=quality){
    quality=q
    const w=innerWidth,h=innerHeight,scale=quality==='eco'?.75:quality==='high'?1.6:1.12
    camera.aspect=w/h;camera.updateProjectionMatrix()
    const ratio=Math.min(devicePixelRatio*scale,Math.sqrt((q==='high'?2600000:q==='eco'?780000:1500000)/(w*h)),scale)
    renderer.setPixelRatio(ratio); renderer.setSize(w,h,false)
    const dim=renderer.getDrawingBufferSize(new T.Vector2())
    buffer.setSize(dim.x,dim.y);bloom.setSize(Math.floor(dim.x*.55),Math.floor(dim.y*.55))
    u.pixel.value.set(1/dim.x,1/dim.y)
  }
  function render(s,focus=0,fade=1){
    skydome.position.copy(camera.position)
    sun.target.position.set(0,0,-Math.round((s+4)*8)/8)
    sun.position.copy(sun.target.position).add(dir)
    if(quality==='eco'||!hdr){renderer.setRenderTarget(null);renderer.render(scene,camera);return}
    u.focus.value=focus;u.blur.value=focus?Math.min(buffer.height/115,10):0
    u.fade.value=fade
    renderer.setRenderTarget(buffer);renderer.render(scene,camera)
    if(quality==='high')bloom.render(renderer,null,buffer)
    renderer.setRenderTarget(null);quad.render(renderer)
  }
  light(0); resize()
  return {renderer,scene,camera,light,resize,render}
}

export function water(w,d,sunset=false){
  const mat=new T.MeshPhysicalMaterial({color:sunset?0x098bb1:0x17adc2,roughness:.18,metalness:.12,
    clearcoat:.85,clearcoatRoughness:.08,envMapIntensity:1.5})
  const time={value:0}
  mat.onBeforeCompile=shader=>{
    shader.uniforms.clockT=time
    shader.vertexShader='varying vec3 sea; uniform float clockT;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 transformed=vec3(position);
      sea=(modelMatrix*vec4(position,1.)).xyz;
      transformed.y+=.026*sin(sea.x*1.35+clockT)*sin(sea.z*2.3+clockT);
    `)
    shader.fragmentShader='varying vec3 sea; uniform float clockT;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      float t=clockT;
      vec2 p=sea.xz;
      float a=sin(1.7*p.x+2.3*p.y+t)+sin(2.7*p.x-3.1*p.y-t*.74);
      float b=cos(6.*p.x+1.7*p.y-t)+sin(11.*p.y+a*1.6+t);
      normal=normalize(normal+mat3(viewMatrix)*vec3(.1*a+.044*b,0.,.09*b));
      float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.65,.91,1.),.7*edge+.22*smoothstep(1.5,2.,b));
    `)
  }
  const m=new T.Mesh(new T.PlaneGeometry(w,d,Math.max(5,Math.ceil(w)),Math.ceil(d*1.5)).rotateX(-Math.PI/2),mat)
  m.receiveShadow=true;m.userData.time=time;return m
}
