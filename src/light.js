import { resource } from './resource.js'
import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { reconstruction } from './upscale.js'
import { Water } from 'three/addons/objects/Water.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'

// HDR throughout. The lens resolves depth of field before the final film curve.
export function lens(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(50, 1, 0.08, 170)
  function bakeRoom() {
    const env = new RoomEnvironment(),
      pmrem = new T.PMREMGenerator(renderer)
    try {
      return pmrem.fromScene(env, 0.035)
    } finally {
      pmrem.dispose()
      env.dispose()
    }
  }
  let kitchen = bakeRoom()
  scene.environment = kitchen.texture
  const sun = new T.DirectionalLight(),
    skyLight = new T.HemisphereLight(),
    edge = new T.DirectionalLight()
  edge.position.set(-5, 4, -7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.014
  sun.shadow.bias = -0.00022
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.2, far: 52 })
  sun.shadow.camera.updateProjectionMatrix()
  scene.add(sun, sun.target, skyLight, edge)
  const hdr = renderer.extensions.has('EXT_color_buffer_float')
  const depth = new T.DepthTexture(1, 1, T.UnsignedIntType)
  const buffer = new T.WebGLRenderTarget(1, 1, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    depthTexture: depth,
    samples: Math.min(4, renderer.capabilities.maxSamples),
  })
  const bloom = new UnrealBloomPass(new T.Vector2(100, 100), 0.17, 0.32, 1.45)
  const fsr = reconstruction(renderer)
  const u = {
    toneMappingExposure: { value: 1 },
    rays: { value: 0 },
    lightDepth: { value: null },
    camShadow: { value: new T.Matrix4() },
    inverseProjection: { value: camera.projectionMatrixInverse },
    frame: { value: buffer.texture },
    depth: { value: depth },
    focus: { value: 0 },
    pixel: { value: new T.Vector2() },
    blur: { value: 0 },
    fade: { value: 1 },
  }
  const quad = new FullScreenQuad(
    new T.ShaderMaterial({
      uniforms: u,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
    varying vec2 v;
    #include <tonemapping_pars_fragment>
    #include <packing>
    uniform sampler2D frame,depth,lightDepth;
    uniform float rays;
    uniform mat4 camShadow,inverseProjection;
    uniform float blur,focus,fade;
    uniform vec2 pixel;
    float linearDepth(vec2 uv){
      return (.08*170.)/(170.-texture2D(depth,uv).r*(170.-.08));
    }
    // Paired depth samples attenuate concave corners and contacts, rejecting far silhouettes.
    float contact(float z){
      vec2 dir=vec2(.89,.46);
      float r=clamp(.13/max(z,.05),.001,.085);
      float occ=0.;
      for(int n=1;n<=6;n++){
        dir=mat2(.362,-.932,.932,.362)*dir;
        vec2 offset=dir*vec2(pixel.x/pixel.y,1.)*r*(float(n)/6.);
        vec2 delta=vec2(z-linearDepth(v+offset),z-linearDepth(v-offset));
        vec2 near=smoothstep(vec2(.008),vec2(.088),delta)*(1.-smoothstep(vec2(.11),vec2(.51),delta));
        occ+=dot(near,vec2(1.))*smoothstep(.003,.065,delta.x+delta.y);
      }
      return 1.-.047*occ*(1.-smoothstep(8.,21.,z));
    }
    // March view-space samples through the actual shadow map. Camera-space
    // coordinates keep the light shafts registered to moving geometry.
    float shafts(float dist){
      vec4 view=inverseProjection*vec4(v*2.-1.,.5,1.);
      vec3 ray=normalize(view.xyz);
      float lengthToLight=min(dist/max(.001,-ray.z),18.);
      vec3 origin=camShadow[3].xyz;
      vec3 segment=mat3(camShadow)*ray*lengthToLight;
      float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      float visibility=0.;
      for(int i=0;i<15;i++){
        vec3 samplePos=origin+segment*((float(i)+jitter)/15.);
        float extent=max(abs(samplePos.x-.5),abs(samplePos.y-.5));
        if(extent<.5){
          float depthToSun=unpackRGBAToDepth(texture2D(lightDepth,samplePos.xy));
          visibility+=step(samplePos.z,depthToSun)*(1.-smoothstep(.42,.50,extent));
        }
      }
      return visibility*(lengthToLight/15.);
    }
    void main(){
      vec3 col=texture2D(frame,v).rgb;
      if(blur>0.01){
        float z=texture2D(depth,v).r;
        float dist=(.08*170.)/(170.-z*(170.-.08));
        float coc=focus>6.?smoothstep(13.,42.,dist)*blur:smoothstep(.18,.86,abs(1.-focus/dist))*blur;
        if(coc>.04){
          vec3 avg=col;
          float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          vec2 dir=vec2(cos(noise*6.28318),sin(noise*6.28318));
          // Use more samples on close-ups with a shallow depth of field.
          int count=focus<6.?32:12;
          for(int n=1;n<=count;n++){
            dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
            avg+=texture2D(frame,v+dir*sqrt(float(n)/float(count))*pixel*coc).rgb;
          }
          col=avg/float(count+1);
        }
      }
      vec2 p=v*2.-1.;
      float dist=linearDepth(v);
      col*=contact(dist)*(1.-.165*dot(p,p));
      if(rays>.0)col+=vec3(1.,.735,.44)*shafts(dist)*rays;
      col=mix(vec3(dot(col,vec3(.2126,.7152,.0722))),col,.94);
      col=ACESFilmicToneMapping(max(col,vec3(0.)));
      col=sRGBTransferOETF(vec4(col,1.)).rgb;
      // A slight split tone retains neutral mids and cools the shadows.
      float l=dot(col,vec3(.2126,.7152,.0722));
      col+=vec3(-.012,.012,.022)*(1.-smoothstep(.12,.62,l));
      col=(col-.42)*1.07+.42;
      gl_FragColor=vec4(max(vec3(0.),col)*fade,1.);
    }`,
    }),
  )
  const skydome = new T.Mesh(
    new T.SphereGeometry(138, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new T.Color() },
        base: { value: new T.Color() },
        light: { value: new T.Vector3() },
      },
      vertexShader: `varying vec3 pos;void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 pos;uniform vec3 top,base,light;
    void main(){
      vec3 d=normalize(pos);float l=max(0.,dot(d,normalize(light)));
      vec3 c=mix(base,top,smoothstep(-.1,.65,d.y));
      c+=vec3(1.,.73,.37)*(pow(l,18.)*.56+pow(l,700.)*3.+smoothstep(.999,.9992,l)*4.);
      gl_FragColor=vec4(c,1.);
    }`,
    }),
  )
  skydome.renderOrder = -20
  scene.add(skydome)
  const dir = new T.Vector3()
  let quality = 'high',
    chapter = 0,
    maxQuality = true
  const hdris = new Map()
  const environments = ['', 'kloofendal_48d_partly_cloudy_puresky', 'industrial_sunset_puresky']
  function applySky(i) {
    const map = hdris.get(i)
    skydome.visible = !map
    scene.background = map || null
    scene.environment = map || kitchen.texture
    scene.environmentIntensity = map ? (i === 1 ? 0.25 : 0.56) : 0.31
    scene.backgroundIntensity = i === 1 ? 0.66 : 0.97
    scene.backgroundRotation.y = scene.environmentRotation.y = i === 2 ? -1.79 : -1.61
  }
  function light(i) {
    chapter = i
    const sunset = i === 2
    applySky(i)
    if (i && !hdris.has(i)) {
      new HDRLoader().load(resource('./environments/' + environments[i] + '.hdr'), (map) => {
        map.mapping = T.EquirectangularReflectionMapping
        hdris.set(i, map)
        if (chapter === i) applySky(i)
      })
    }
    dir
      .set(
        ...[
          [14, 8, -8],
          [10, 17, -8],
          [10, 8, -18],
        ][i],
      )
      .normalize()
      .multiplyScalar(25)
    sun.color.set([0xffdb9d, 0xffead2, 0xffac64][i])
    sun.intensity = [3.6, 2.6, 3.6][i]
    skyLight.color.set(sunset ? 0x98bfff : 0xbbdeff)
    skyLight.groundColor.set([0xffbc86, 0xffe3b0, 0xf9a4a3][i])
    skyLight.intensity = [0.47, 0.86, 0.76][i]
    edge.color.set(sunset ? 0xffcf95 : 0xbdefff)
    edge.intensity = i === 0 ? 0.44 : 0.48

    renderer.toneMappingExposure = [0.92, 0.94, 1.06][i]
    scene.fog = new T.FogExp2([0x293c42, 0x82aabd, 0xe5a881][i], [0.022, 0.011, 0.012][i])
    const s = skydome.material.uniforms
    s.top.value.set(sunset ? 0x374db9 : 0x1686ce)
    s.base.value.set(sunset ? 0xffac77 : 0xc0f3ff)
    s.light.value.copy(dir)
  }
  function resize(q = quality, photo = false, closeup = false) {
    quality = q
    maxQuality = q === 'native' || q === 'high'
    const w = Math.max(innerWidth, 1),
      h = Math.max(innerHeight, 1)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const limit = q === 'native' ? 8294400 : q === 'high' ? 4400000 : q === 'balanced' ? 2800000 : 1400000
    const pixelRatio = photo
      ? Math.min(Math.sqrt(limit / (w * h)), Math.max(Math.min(devicePixelRatio, 1.5), 1920 / Math.max(w, h)))
      : Math.min(devicePixelRatio, Math.sqrt(limit / (w * h)))
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(w, h, false)
    const out = renderer.getDrawingBufferSize(new T.Vector2())
    const scale =
      q === 'native'
        ? 1
        : Math.min(
            closeup || q === 'high' ? 1 : q === 'balanced' ? 0.77 : 0.59,
            Math.sqrt((q === 'high' ? 2350000 : q === 'eco' ? 680000 : 1330000) / (out.x * out.y)),
          )
    const width = Math.max(1, Math.round(out.x * scale)),
      height = Math.max(1, Math.round(out.y * scale))
    const samples = Math.min(maxQuality ? 4 : q === 'balanced' ? 2 : 0, renderer.capabilities.maxSamples)
    if (buffer.samples !== samples) {
      buffer.dispose()
      buffer.samples = samples
    }
    buffer.setSize(width, height)
    bloom.setSize(Math.floor(width * 0.55), Math.floor(height * 0.55))
    u.pixel.value.set(1 / width, 1 / height)
    fsr.resize(width, height, out.x, out.y)
    canvas.dataset.resolution = hdr ? width + '×' + height + ' → ' + out.x + '×' + out.y : out.x + '×' + out.y
    canvas.dataset.filter = hdr
      ? (samples ? samples + '× MSAA · ' : '') + (width < out.x ? 'FSR 1 · EASU + RCAS' : 'RCAS')
      : 'MSAA'
  }
  function render(s, focus = 0, fade = 1) {
    skydome.position.copy(camera.position)
    sun.target.position.set(0, 0, -Math.round((s + 4) * 8) / 8)
    sun.position.copy(sun.target.position).add(dir)
    if (!hdr) {
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
      return
    }
    u.focus.value = focus || 9
    u.blur.value = focus
      ? focus > 6
        ? Math.min(buffer.height / 320, 3)
        : Math.min(buffer.height / 115, 10)
      : maxQuality
        ? Math.min(buffer.height / 385, 3)
        : 0
    u.fade.value = fade
    u.toneMappingExposure.value = renderer.toneMappingExposure
    u.rays.value = maxQuality && chapter === 0 ? 0.0034 : 0
    renderer.setRenderTarget(buffer)
    renderer.render(scene, camera)
    if (maxQuality) bloom.render(renderer, null, buffer)
    u.camShadow.value.multiplyMatrices(sun.shadow.matrix, camera.matrixWorld)
    u.lightDepth.value = sun.shadow.map.texture
    renderer.setRenderTarget(fsr.encoded)
    quad.render(renderer)
    fsr.resolve()
  }
  // Compile against the same output target as the game. Compiling for the
  // screen would build a second set of programs with different tone mapping.
  async function prepare() {
    renderer.setRenderTarget(hdr ? buffer : null)
    try {
      await renderer.compileAsync(scene, camera)
    } finally {
      renderer.setRenderTarget(null)
    }
  }
  function rebuildLighting() {
    kitchen.dispose()
    kitchen = bakeRoom()
    applySky(chapter)
    sun.shadow.needsUpdate = true
  }
  light(0)
  resize()
  return { renderer, scene, camera, light, resize, render, prepare, rebuildLighting }
}

export function water(w, d, sunset = false) {
  const mat = new T.MeshPhysicalMaterial({
    color: sunset ? 0x234854 : 0x26505a,
    roughness: 0.092,
    metalness: 0.38,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.08,
  })
  const time = { value: 0 }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.clockT = time
    shader.vertexShader =
      'varying vec3 sea; uniform float clockT;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      vec3 transformed=vec3(position);
      sea=(modelMatrix*vec4(position,1.)).xyz;
      transformed.y+=.026*sin(sea.x*1.35+clockT)*sin(sea.z*2.3+clockT);
    `,
      )
    shader.fragmentShader =
      'varying vec3 sea; uniform float clockT;\n' +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
      float t=clockT;
      vec2 p=sea.xz;
      float a=sin(1.7*p.x+2.3*p.y+t)+sin(2.7*p.x-3.1*p.y-t*.74);
      float b=cos(6.*p.x+1.7*p.y-t)+sin(11.*p.y+a*1.6+t);
      normal=normalize(normal+mat3(viewMatrix)*vec3(.031*a+.025*b,0.,.038*b));
      float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.65,.91,1.),.42*edge+.036*smoothstep(1.5,2.,b));
    `,
      )
  }
  const m = new T.Mesh(
    new T.PlaneGeometry(w, d, Math.max(5, Math.ceil(w)), Math.ceil(d * 1.5)).rotateX(-Math.PI / 2),
    mat,
  )
  m.receiveShadow = true
  m.userData.time = time
  return m
}

// Periodic ripples from the gradients of wind-driven waves at several scales.
// Shared by both waterfronts. The planar reflection is rendered from below the surface.
let rippleMap
function seaNormals() {
  if (rippleMap) return rippleMap
  const n = 256,
    pixels = new Uint8Array(n * n * 4)
  const slopes = new Float32Array(n * n * 2)
  for (let i = 1; i <= 48; i++) {
    const length = 2 + Math.floor(i ** 1.12)
    const kx = Math.round(length * Math.sin(7.94 * i) * 0.67),
      ky = Math.round(length * Math.cos(i * 0.47))
    const a = 0.087 / i ** 0.36
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const w = a * Math.cos((2 * Math.PI * (kx * x + ky * y)) / n + 3.782 * i)
        slopes[(y * n + x) * 2] += (w * kx) / length
        slopes[(y * n + x) * 2 + 1] += (w * ky) / length
      }
  }
  for (let i = 0; i < n * n; i++) {
    const x = slopes[i * 2],
      z = slopes[i * 2 + 1],
      s = 127 / Math.hypot(x, z, 1)
    pixels.set([128 + x * s, 128 + z * s, 128 + s, 255], i * 4)
  }
  rippleMap = new T.DataTexture(pixels, n, n, T.RGBAFormat)
  rippleMap.wrapS = rippleMap.wrapT = T.RepeatWrapping
  rippleMap.magFilter = T.LinearFilter
  rippleMap.minFilter = T.LinearMipmapLinearFilter
  rippleMap.generateMipmaps = true
  rippleMap.needsUpdate = true
  return rippleMap
}
export function ocean(sunset) {
  const surface = new Water(new T.PlaneGeometry(340, 390), {
    textureWidth: 768,
    textureHeight: 512,
    waterNormals: seaNormals(),
    sunDirection: new T.Vector3(...(sunset ? [10, 8, -18] : [10, 17, -8])).normalize(),
    sunColor: sunset ? 0xffc28f : 0xfff4dd,
    waterColor: sunset ? 0x00535d : 0x006f75,
    distortionScale: 2.3,
    fog: true,
  })
  surface.material.uniforms.size.value = 12
  surface.material.fragmentShader = surface.material.fragmentShader
    .replace('float rf0 = 0.3;', 'float rf0 = .21;')
    // Soften the edge of the light frustum and let sky scatter reach the
    // water under the piers. Without this, distant shadows end in a hard line.
    .replace(
      'vec3 albedo = mix(',
      `float sunMask=1.;
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        vec4 projected=vDirectionalShadowCoord[0];
        vec2 bounds=abs(projected.xy/projected.w-.5);
        float sampleWeight=.59*(1.-smoothstep(.35,.49,max(bounds.x,bounds.y)));
        sunMask=mix(1.,getShadowMask(),sampleWeight);
      #endif
      vec3 albedo = mix(`,
    )
    .replace('scatter ) * getShadowMask()', 'scatter ) * sunMask')
    .replace('vec3( 0.1 ) + reflectionSample * 0.9', 'vec3(.014,.04,.044) + reflectionSample * 1.3')
    .replace('diffuseLight * 0.3', 'diffuseLight * 0.06')
    .replace('100.0, 2.0, 0.5', '280.0, 5.0, 0.5')
  surface.rotation.x = -Math.PI / 2
  surface.receiveShadow = true
  surface.userData.time = surface.material.uniforms.time
  return surface
}
