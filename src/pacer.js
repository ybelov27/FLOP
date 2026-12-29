import * as T from 'three'

// A local best run is only a visual guide. No part of the replay takes part
// in collision detection, the lighting rig, medal collection or the timer.
export function makePacer(scene, fish) {
  const uniforms = { phase: { value: 0 }, opacity: { value: 0.33 } }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float phase;
      varying float rim;
      void main(){
        vec3 p=position;
        p.x+=sin(phase-3.4*p.z)*.19*smoothstep(-.47,1.05,p.z);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        rim=pow(1.-abs(dot(normalize(normalMatrix*normal),normalize(eye.xyz))),1.7);
        gl_Position=projectionMatrix*eye;
      }
    `,
    fragmentShader: `
      uniform float opacity;
      varying float rim;
      void main(){
        vec3 color=mix(vec3(.15,.72,.74),vec3(.64,1.68,1.5),rim);
        gl_FragColor=vec4(color,opacity*(.48+rim*.8));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const models = new Map()
  let visible
  function hide() {
    if (visible) visible.visible = false
  }
  function update(g, frame) {
    hide()
    if (!frame || !frame.pose) return
    const { skin, pose } = frame
    const gap = Math.hypot(g.x - pose.x, g.y - pose.y, g.s - pose.s)
    if (gap < 0.39 || gap > 35 || pose.s < g.s - 5) return
    if (!models.has(skin)) {
      const clone = fish[skin].model.clone()
      clone.scale.setScalar(1)
      clone.traverse((obj) => {
        if (!obj.isMesh) return
        obj.castShadow = obj.receiveShadow = false
        obj.customDepthMaterial = undefined
        obj.material = material
      })
      scene.add(clone)
      models.set(skin, clone)
    }
    visible = models.get(skin)
    visible.visible = true
    uniforms.phase.value = g.t * 12
    uniforms.opacity.value = 0.61 * T.MathUtils.smoothstep(gap, 0.39, 1.43)
    visible.position.set(pose.x, pose.y + [0.155, 0.405, 0.211][skin], -pose.s)
    visible.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ')
  }
  return { hide, update }
}
