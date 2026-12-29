// Short-lived disturbances for the two reflective water shaders in light.js.
// Waves alter the surface normal before specular lighting and Fresnel, so the
// environment itself bends in the wake. Only the lifted spray needs a draw.
import * as T from 'three'

const seaLevel = -3.48

// A small, seamless bank of independent smooth noise fields at four scales.
// Mipmaps keep distant crests from sparkling in motion.
function turbulence() {
  const n = 128,
    bytes = new Uint8Array(n * n * 4)
  let seed = 4573
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const smooth = (x) => x * x * (3 - 2 * x)
  for (const [channel, size] of [6, 15, 41, 100].entries()) {
    const field = Float32Array.from({ length: size * size }, random)
    const read = (x, y) => field[(y % size) * size + (x % size)]
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x * size) / n,
          v = (y * size) / n,
          i = Math.floor(u),
          j = Math.floor(v)
        const t = smooth(u - i),
          s = smooth(v - j)
        const low = read(i, j) * (1 - t) + read(i + 1, j) * t
        const high = read(i, j + 1) * (1 - t) + read(i + 1, j + 1) * t
        bytes[(y * n + x) * 4 + channel] = Math.round(255 * ((1 - s) * low + s * high))
      }
  }
  const texture = new T.DataTexture(bytes, n, n)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.generateMipmaps = true
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}

const field = /* glsl */ `
uniform sampler2D eddies;
uniform vec4 splash; // world XZ, seconds after entry, strength/scale


// Return horizontal slope and a mask for entrained air in breaking crests.
vec3 disturb(vec2 world, float clock){
  vec2 delta = world - splash.xy;
  float age = splash.z;
  float scale = splash.w;
  float dist = length(delta);
  float radius = (.26+2.28*age-.38*age*age)*scale;
  if(scale<=0. || dist>radius+.28*scale)return vec3(0.);
  vec2 dir=delta/max(.001,dist);
  vec4 n=texture2D(eddies,(delta-.22*age*dir)/scale*.60+clock*vec2(.017,-.013));
  float offset=(radius-dist)/scale+dot(n.rgb-.5,vec3(.158,.082,.047));
  float wave=offset/(.224+.098*age);
  float falloff=1.-smoothstep(.12,1.76,age);
  float envelope=falloff*smoothstep(-.52,.17,wave)*exp(-max(wave,0.)*.72);
  float crest=sin(6.283*wave+.48);
  float slope=envelope*(.25+.29*n.g)*crest;
  float foam=(.21+max(0.,crest)*.75)*envelope*smoothstep(.35,.68,dot(n,vec4(.36,.17,.22,.25)));
  // Fast, aerated turbulence stays at the entry after the first ring expands.
  float churn=(1.-smoothstep(.02,.98,age))*(1.-smoothstep(.26,.95,dist/scale));
  foam+=churn*smoothstep(.41,.62,dot(n,vec4(.20,.23,.26,.31)));
  return vec3(dir*slope+churn*.25*(n.gb-.5),clamp(foam,0.,1.));
}
`

const boat = /* glsl */ `
uniform vec2 ferry; // boat centre Z, distance travelled
vec3 wake(vec2 p){
  p.y-=ferry.x;
  float path=ferry.y;
  float x=abs(p.x);
  if(path<.001 || p.y< -7.6 || p.y>7.6+path || x>8.)return vec3(0.);
  float thrust=smoothstep(0.,2.,path);
  float endFade=1.-smoothstep(path+5.,path+7.6,p.y);
  // Sweep away from the bow, hug the sides, then peel off at the transom.
  float nose=clamp(-p.y/7.,0.,1.);
  float hull=3.18-1.12*nose-2.08*nose*nose-.025*pow(max(p.y,0.),2.33);
  float side=x-max(0.,hull);
  float wakeLine=x-(3.03+.295*p.y);
  vec4 chop=texture2D(eddies,vec2(p.x*.31,(p.y-.83*path)*.23));
  vec4 spray=texture2D(eddies,vec2(p.x*.57,(p.y-.36*path)*.67)+.14*chop.rg);
  float wiggle=dot(chop.rgb-.5,vec3(.38,.28,.12));
  float spin=dot(spray,vec4(.24,.21,.25,.30));
  float contact=(1.-smoothstep(.04,.53,abs(side+wiggle)))*(1.-smoothstep(6.55,7.37,abs(p.y)));
  float wakeWidth=.65+.055*max(p.y,0.);
  float crossWake=(wakeLine+wiggle)/wakeWidth;
  float swell=exp(-1.24*abs(crossWake))*smoothstep(-2.8,.0,p.y);
  float curl=cos(crossWake*8.+.6);
  float tail=smoothstep(6.4,7.2,p.y)*(1.-smoothstep(1.05,2.1,x-.2*(p.y-6.9)+wiggle));
  float churn=contact*.85+tail*.82+swell*(.64+.32*curl);
  float froth=churn*(.06+.96*smoothstep(.36,.65,spin+.25*(chop.g-.5)));
  vec2 slope=vec2(sign(p.x),-.30)*swell*.22*curl+(spray.bg-.5)*.41*churn;
  return vec3(slope,min(.94,froth))*thrust*endFade*smoothstep(-7.6,-6.7,p.y);
}
`

// Batch a thin water sheet and airborne beads into one mesh. Each 3D bead
// gets its own angle and launch energy, encoded in its negative UV range.
function sprayGeometry() {
  const ring = new T.PlaneGeometry(1, 1, 178, 9)
  const bead = new T.OctahedronGeometry(1, 0)
  const points = [...ring.attributes.position.array]
  const uvs = [...ring.attributes.uv.array]
  const indices = [...ring.index.array]
  for (let i = 1; i <= 226; i++) {
    const angle = (i * 0.61803398875) % 1,
      energy = (i * 0.41356237) % 1
    for (let k = 0; k < bead.attributes.position.count; k++) {
      indices.push(uvs.length / 2)
      uvs.push(angle, -energy)
    }
    points.push(...bead.attributes.position.array)
  }
  const shape = new T.BufferGeometry()
  shape.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  shape.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  shape.setIndex(indices)
  return shape
}

// Short, translucent, hollow crown. Vary launch speed around the rim so
// neighbouring lobes fall under gravity at different times.
function crown(eddies) {
  const material = new T.ShaderMaterial({
    uniforms: { eddies, phase: { value: 0 }, amplitude: { value: 1 } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: /* glsl */ `
      uniform float phase,amplitude;
      varying vec3 foamCoord;
      void main(){
        float a=6.283185*uv.x;
        vec2 ray=vec2(cos(a),sin(a));
        float h=uv.y;
        float kick=.78+.13*cos(11.*a)+.07*sin(23.*a)+.16*cos(5.*a)+.066*sin(37.*a);
        vec3 point;
        if(h>=0.){
          float height=max(0.,3.72*kick*phase-7.48*phase*phase);
          float radius=.21+.51*phase+(.09+.48*phase)*h*h+kick*.123;
          ray+=vec2(-ray.y,ray.x)*h*.09*sin(16.*a);
          point=vec3(ray.x*radius,height*h-.022,ray.y*radius);
          foamCoord=vec3(ray*(.25+.38*h),h);
        }else{
          float age=max(0.,phase-.057*fract(a*4.02));
          float speed=2.9*kick-2.48*h;
          float height=age*(speed-8.55*age);
          float radial=.58+1.84*fract(5.098*h+1.814*a);
          float radius=.27+radial*age;
          vec3 path=vec3(ray.x*radial,speed-17.1*age,ray.y*radial);
          vec3 stretched=position+.09*dot(position,path)*path;
          point=vec3(ray.x*radius,height-.03,ray.y*radius)+stretched*(.004+.009*fract(24.513*h));
          foamCoord=vec3(h,position.y,-1.);
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(amplitude*point,1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D eddies;
      uniform float phase;
      varying vec3 foamCoord;
      void main(){
        float fade=smoothstep(0.,.045,phase)*(1.-smoothstep(.31,.61,phase));
        if(foamCoord.z<0.){
          vec3 light=mix(vec3(.38,.72,.87),vec3(2.5,2.68,2.65),.5+.5*foamCoord.y);
          gl_FragColor=vec4(light,fade*(.52-.25*foamCoord.x));
        }else{
          vec4 n=texture2D(eddies,foamCoord.xy+vec2(0.,.1*phase));
          float h=foamCoord.z;
          float film=smoothstep(.22+.29*h,.75,dot(n,vec4(.23,.25,.19,.33)));
          gl_FragColor=vec4(mix(vec3(.28,.65,.73),vec3(1.45,1.67,1.76),n.g),film*fade*.68);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.Mesh(sprayGeometry(), material)
  mesh.visible = false
  mesh.frustumCulled = false
  return mesh
}

export function ripples(scene) {
  const eddies = { value: turbulence() }
  const basin = { value: new T.Vector4() },
    sea = { value: new T.Vector4() },
    ferry = { value: new T.Vector2() }
  const spray = crown(eddies)
  scene.add(spray)
  const pulses = [basin.value, sea.value]
  const bound = new WeakSet()
  let initialized = false

  // Each stage keeps its own materials between chapter replays. Bind them
  // once, after reset has put the new chapter's scenery in the scene.
  function attach(mesh) {
    const m = mesh.material
    if (!mesh.userData.time || !m || bound.has(m)) return
    if (mesh.isWater) {
      Object.assign(m.uniforms, { eddies, ferry, splash: sea })
      m.fragmentShader =
        field +
        boat +
        m.fragmentShader
          .replace(
            'vec3 diffuseLight =',
            `
          vec3 activity=vec3(0.);
          if(splash.w>0.)activity=disturb(worldPosition.xz,time);
          if(ferry.y>0.)activity+=wake(worldPosition.xz);
          if(splash.w>0. || ferry.y>0.)
            surfaceNormal=normalize(surfaceNormal+vec3(activity.x,0.,activity.y));
          vec3 diffuseLight =`,
          )
          .replace(
            'vec3 outgoingLight = albedo;',
            `
          vec3 foamColor=mix(vec3(.54,.82,.91),vec3(1.13,1.20,1.19),sunMask);
          vec3 outgoingLight=mix(albedo,foamColor,min(.94,activity.z));`,
          )
    } else if (m.isMeshPhysicalMaterial) {
      const base = m.onBeforeCompile
      m.onBeforeCompile = (shader, renderer) => {
        base.call(m, shader, renderer)
        Object.assign(shader.uniforms, { eddies, splash: basin })
        shader.fragmentShader =
          field +
          shader.fragmentShader.replace(
            '#include <clearcoat_normal_fragment_maps>',
            `
            #include <clearcoat_normal_fragment_maps>
            if(splash.w>0.){
              vec3 flurry=disturb(sea.xz,clockT);
              vec3 turn=mat3(viewMatrix)*vec3(flurry.x,0.,flurry.y);
              normal=normalize(normal+turn);
              #ifdef USE_CLEARCOAT
                clearcoatNormal=normalize(clearcoatNormal+turn);
              #endif
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.86,.87),flurry.z);
              totalEmissiveRadiance+=vec3(.22,.38,.41)*flurry.z;
            }
          `,
          )
      }
    } else return
    m.needsUpdate = true
    bound.add(m)
  }

  function clear() {
    initialized = false
    basin.value.w = sea.value.w = ferry.value.y = 0
    spray.visible = false
  }
  function event(g, e) {
    if (e.type === 'land' && e.p.save) {
      // A valid landing can overhang the porcelain. Keep the base of the
      // displaced sheet inside the basin even for a corner landing.
      const { x, y, s, w, d } = e.p
      const cx = x + T.MathUtils.clamp(g.x - x, -w / 2 + 0.74, w / 2 - 0.74)
      const cz = -s + T.MathUtils.clamp(s - g.s, -d / 2 + 0.74, d / 2 - 0.74)
      basin.value.set(cx, cz, 0, 0.87)
      spray.position.set(cx, y + 0.036, cz)
    }
    if (e.type === 'fall' && g.chapter > 0) sea.value.set(g.x, -g.s, 0, 1.08)
    if (e.type === 'restore') basin.value.w = sea.value.w = 0
  }
  function update(g, _t, dt, shot) {
    if (!initialized) {
      scene.traverse(attach)
      initialized = true
    }
    for (const pulse of pulses) {
      if (pulse.w > 0 && (pulse.z += dt) > 1.76) pulse.w = 0
    }
    // Movie cues use absolute shot time. A skip or a dropped frame should
    // never delay an impact or flash the whole effect on the results screen.
    if (shot > 0) {
      const z = -g.pads.at(-1).s
      if (g.chapter === 1) {
        const drift = 0.49 * Math.min(shot, 4.45) ** 2
        ferry.value.set(z - drift, drift)
      } else if (g.chapter === 2) {
        if (shot >= 5 && shot < 6.76) sea.value.set(6.2, z - 1, shot - 5, 1.54)
        else if (shot >= 4.42 && shot < 5) sea.value.set(4.72, z + 0.32, shot - 4.42, 0.54)
        else if (shot >= 3.04 && shot < 4.42) sea.value.set(6.02, z + 0.55, shot - 3.04, 0.35)
        else if (shot >= 1.68 && shot < 3.04) sea.value.set(4.95, z + 0.35, shot - 1.68, 1.02)
        else sea.value.w = 0
      }
    }
    const pulse = sea.value.w > 0 ? sea.value : basin.value
    spray.visible = pulse.w > 0.42 && pulse.z < 0.61
    if (!spray.visible) return
    if (pulse === sea.value) spray.position.set(pulse.x, seaLevel, pulse.y)
    spray.material.uniforms.phase.value = pulse.z
    spray.material.uniforms.amplitude.value = pulse.w
  }
  return { clear, event, update }
}
