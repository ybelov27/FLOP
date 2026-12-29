// WebGL2 adaptation of AMD FidelityFX Super Resolution 1.0 (EASU + RCAS).
// Copyright (c) 2021 Advanced Micro Devices, Inc. MIT, see public/licenses/FSR.txt.
// https://github.com/GPUOpen-Effects/FidelityFX-FSR/blob/master/ffx-fsr/ffx_fsr1.h
// Uses full precision, edge-clamped reads instead of textureGather, RGB after
// tone mapping. HUD stays at CSS/native pixel resolution outside these passes.
import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const common = `
varying vec2 v;
uniform sampler2D inputMap;
uniform vec2 dimensions;
vec3 tap(vec2 ip){
  return texture2D(inputMap,(ip+.5)/dimensions).rgb;
}
float Y(vec3 c){return dot(c,vec3(.5,1.,.5));}
`
const easu =
  common +
  `
void edge(inout vec2 direction,inout float edgeLength,float weight,
          vec3 above,vec3 left,vec3 center,vec3 right,vec3 below){
  vec2 hi=vec2(Y(right),Y(below));
  vec2 lo=vec2(Y(left),Y(above));
  vec2 gradient=hi-lo;
  vec2 range=max(abs(hi-Y(center)),abs(Y(center)-lo));
  vec2 strength=min(abs(gradient)/max(range,vec2(.00001)),vec2(1.));
  direction+=gradient*weight;
  edgeLength+=dot(strength,strength)*weight;
}
void main(){
  vec2 point=v*dimensions-.5;
  vec2 base=floor(point),p=fract(point);
  vec2 uv[12]=vec2[12](
    vec2(0,-1),vec2(1,-1),
    vec2(-1,0),vec2(0,0),vec2(1,0),vec2(2,0),
    vec2(-1,1),vec2(0,1),vec2(1,1),vec2(2,1),
    vec2(0,2),vec2(1,2));
  vec3 c[12];
  for(int i=0;i<12;i++)c[i]=tap(base+uv[i]);
  vec2 dir=vec2(0.);
  float len=0.;
  edge(dir,len,(1.-p.x)*(1.-p.y),c[0],c[2],c[3],c[4],c[7]);
  edge(dir,len,p.x*(1.-p.y),c[1],c[3],c[4],c[5],c[8]);
  edge(dir,len,(1.-p.x)*p.y,c[3],c[6],c[7],c[8],c[10]);
  edge(dir,len,p.x*p.y,c[4],c[7],c[8],c[9],c[11]);
  dir=dot(dir,dir)<.0000305176?vec2(1.,0.):normalize(dir);
  len=.25*len*len;
  float stretch=1./max(abs(dir.x),abs(dir.y));
  vec2 scale=vec2(mix(1.,stretch,len),1.-.5*len);
  float lobe=.5-.29*len;
  mat2 basis=mat2(dir.x,-dir.y,dir.y,dir.x);
  vec3 sum=vec3(0.);
  float weights=0.;
  for(int i=0;i<12;i++){
    vec2 offset=(basis*(uv[i]-p))*scale;
    float d=min(dot(offset,offset),1./lobe);
    float a=lobe*d-1., b=.4*d-1.;
    float w=(1.5625*b*b-.5625)*a*a;
    sum+=w*c[i];weights+=w;
  }
  vec3 mn=min(min(c[3],c[4]),min(c[7],c[8]));
  vec3 mx=max(max(c[3],c[4]),max(c[7],c[8]));
  gl_FragColor=vec4(clamp(sum/max(weights,.00001),mn,mx),1.);
}`
const rcas =
  common +
  `
uniform float sharp;
void main(){
  vec2 ip=floor(v*dimensions);
  vec3 n=tap(ip+vec2(0,1)),s=tap(ip-vec2(0,1));
  vec3 e=tap(ip+vec2(1,0)),w=tap(ip-vec2(1,0));
  vec3 mid=tap(ip);
  vec3 mn=min(min(n,s),min(e,w)),mx=max(max(n,s),max(e,w));
  vec3 limiter=max(-min(mn,mid)/max(4.*mx,vec3(.0001)),
       (1.-max(mx,mid))/min(4.*mn-4.,vec3(-.0001)));
  float lobe=clamp(max(max(limiter.r,limiter.g),limiter.b),-.1875,0.)*sharp;
  vec3 color=(mid+lobe*(n+s+e+w))/(1.+4.*lobe);
  gl_FragColor=vec4(color,1.);
}`
function pass(fragmentShader) {
  return new FullScreenQuad(
    new T.ShaderMaterial({
      toneMapped: false,
      depthWrite: false,
      depthTest: false,
      uniforms: { dimensions: { value: new T.Vector2() }, inputMap: { value: null }, sharp: { value: 0.5 } },
      vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader,
    }),
  )
}

export function reconstruction(renderer) {
  const encoded = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const full = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const scale = pass(easu),
    sharpen = pass(rcas)
  function resize(width, height, outWidth, outHeight) {
    encoded.setSize(width, height)
    full.setSize(outWidth, outHeight)
  }
  function draw(quad, src, dest) {
    const u = quad.material.uniforms
    u.inputMap.value = src.texture
    u.dimensions.value.set(src.width, src.height)
    renderer.setRenderTarget(dest)
    quad.render(renderer)
  }
  function resolve() {
    const upscale = encoded.width < full.width
    if (upscale) draw(scale, encoded, full)
    sharpen.material.uniforms.sharp.value = upscale ? 0.58 : 0.32
    draw(sharpen, upscale ? full : encoded, null)
  }
  return { resize, encoded, resolve }
}
