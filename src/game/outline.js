import * as THREE from 'three';
// Konturen als Nachbearbeitung aus dem Tiefenbild: Linien entstehen nur dort, wo Flächen nicht bündig anschließen
// (Stufen, Kanten, Silhouetten). Nebeneinander liegende Voxel in einer Ebene bekommen keine Linie.
// Die Tiefe einer Ebene ändert sich linear, deshalb ist die zweite Ableitung auf ihr 0.
export function createOutline(renderer, camera) {
  const size = new THREE.Vector2();
  const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1) });
  const mat = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: target.texture }, tDepth: { value: target.depthTexture }, uStep: { value: new THREE.Vector2() }, uRange: { value: 1 }, uPx: { value: 0.03 }, uLight: { value: 0 } },
    vertexShader: 'varying vec2 vUv;\nvoid main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D tColor, tDepth; uniform vec2 uStep; uniform float uRange, uPx, uLight;
      varying vec2 vUv;
      float d(vec2 o){ return texture2D(tDepth, vUv + o * uStep).x * uRange; }
      void main(){
        float c = d(vec2(0.0));
        float a = d(vec2(-1.0, 0.0)) + d(vec2(1.0, 0.0)) - 2.0 * c;
        float b = d(vec2(0.0, -1.0)) + d(vec2(0.0, 1.0)) - 2.0 * c;
        float out_ = max(a, b), inn = -min(a, b);
        // außen (Kante/Silhouette, vordere Seite): volle Linie; Innenecke (kleiner Knick): schwächer
        float e = smoothstep(uPx * 0.25, uPx * 0.6, out_);
        e = max(e, 0.6 * smoothstep(uPx * 0.25, uPx * 0.6, inn) * (1.0 - step(uPx * 4.0, inn)));
        vec4 col = texture2D(tColor, vUv);
        // Linienfarbe = Farbe der Fläche, abgedunkelt (Standard) oder aufgehellt
        vec3 line_ = uLight > 0.5 ? col.rgb * 2.4 + 0.015 : col.rgb * 0.45;
        gl_FragColor = vec4(mix(col.rgb, line_, e), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const scene2 = new THREE.Scene(); scene2.add(quad);
  quad.frustumCulled = false;

  let mode = 'dunkel', width = 1.7;
  const render = function (scene) {
    if (mode === 'aus') { renderer.render(scene, camera); return; }
    renderer.getDrawingBufferSize(size);
    if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
    // Linienbreite in CSS-Pixeln (Einstellung); uPx = Weltgröße dieses Abstands
    const px = Math.max(1, Math.round(renderer.getPixelRatio() * width));
    mat.uniforms.uStep.value.set(px / size.x, px / size.y);
    mat.uniforms.uRange.value = camera.far - camera.near;
    mat.uniforms.uPx.value = ((camera.top - camera.bottom) / camera.zoom / size.y) * px;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(scene2, camera);
  };
  render.setStyle = (m, w) => { mode = m; width = w; mat.uniforms.uLight.value = m === 'hell' ? 1 : 0; };
  return render;
}
