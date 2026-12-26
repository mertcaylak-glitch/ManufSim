import{H as e,S as t,ft as n,st as r,y as i}from"./three-DoODB6NZ.js";var a=`
float fh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fn3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fh(i), fh(i + vec3(1,0,0)), f.x), mix(fh(i + vec3(0,1,0)), fh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(fh(i + vec3(0,0,1)), fh(i + vec3(1,0,1)), f.x), mix(fh(i + vec3(0,1,1)), fh(i + vec3(1,1,1)), f.x), f.y), f.z);
}
/** Cells of a crumbling block: distance to the border between cells (x) and the centre of the cell (yzw). */
vec4 cells(vec3 p) {
  vec3 b = floor(p); vec3 f = fract(p); float d1 = 9.0; float d2 = 9.0; vec3 c = p;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) for (int k = -1; k <= 1; k++) {
    vec3 g = vec3(float(i), float(j), float(k)); vec3 q = b + g;
    vec3 r = g + 0.15 + 0.7 * vec3(fh(q + 0.5), fh(q + 19.7), fh(q + 41.3)) - f; float d = length(r);
    if (d < d1) { d2 = d1; d1 = d; c = p + r; } else if (d < d2) d2 = d;
  }
  return vec4(d2 - d1, c);
}
float fbm3(vec3 p) { float a = 0.5; float s = 0.0; for (int i = 0; i < 4; i++) { s += a * fn3(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
`,o=e=>Object.entries(e).map(([e,{value:a}])=>`uniform ${a instanceof t?`highp sampler2D`:a instanceof r?`sampler2D`:a instanceof n||a instanceof i?`vec3`:`float`} ${e};`).join(`
`),s=(e,t,n)=>e.replace(`#include <common>`,`#include <common>\nvarying vec3 vOP; varying vec3 vON; varying vec3 vIN;\n${n}\n${a}\n${t.vertexHead??``}`).replace(`#include <begin_vertex>`,`#include <begin_vertex>\nvOP = position; vON = normal; vIN = normal;\n#ifdef USE_INSTANCING\nvOP += instanceMatrix[3].xyz * 1.7; vIN = mat3(instanceMatrix) * normal;\n#endif\n${t.vertexMain??``}`);function c(t,n){let r=o(n.uniforms??{});if(t.onBeforeCompile=e=>{Object.assign(e.uniforms,n.uniforms??{}),e.vertexShader=s(e.vertexShader,n,r),e.fragmentShader=e.fragmentShader.replace(`#include <common>`,`#include <common>\nvarying vec3 vOP; varying vec3 vON; varying vec3 vIN; uniform mat3 normalMatrix;\n${r}\n${a}\n${n.fragmentHead??``}`).replace(`#include <map_fragment>`,`float rough = 1.0; float alpha = 1.0; float shine = 0.0; float relief = 1.0; vec3 glowing = vec3(0.0); vec3 on = normalize(vON);
        ${n.cut?`float edge = 1.0; { ${n.cut} } float cover = clamp(edge / max(fwidth(edge), 1e-5) + 0.5, 0.0, 1.0); if (cover <= 0.0) discard; alpha *= cover;`:``}
        ${n.surface??``}\ndiffuseColor.a *= alpha;`).replace(`#include <roughnessmap_fragment>`,`#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor * rough, 0.04, 1.0);`).replace(`#include <metalnessmap_fragment>`,`#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 1.0, shine);`).replace(`#include <normal_fragment_maps>`,`vec3 bent = on; ${n.bend??``}\nnormal = normalize(normalMatrix * (normalize(vIN) + bent - on));
        #ifdef FLIP_SIDED
        normal = -normal;
        #endif
        #ifdef DOUBLE_SIDED
        normal *= faceDirection;
        #endif`).replace(`#include <emissivemap_fragment>`,`#include <emissivemap_fragment>
totalEmissiveRadiance += glowing;`)},t.customProgramCacheKey=()=>n.key,n.cut&&!t.transparent&&(t.alphaToCoverage=!0),n.cut||n.vertexMain){let i=new e;i.onBeforeCompile=e=>{Object.assign(e.uniforms,n.uniforms??{}),e.vertexShader=s(e.vertexShader,n,r),e.fragmentShader=e.fragmentShader.replace(`#include <common>`,`#include <common>\nvarying vec3 vOP; varying vec3 vON; varying vec3 vIN;\n${r}\n${a}\n${n.fragmentHead??``}`).replace(`#include <map_fragment>`,n.cut?`float edge = 1.0; { ${n.cut} } if (edge < 0.0) discard;`:``)},i.customProgramCacheKey=()=>`depth-${n.key}`,t.userData.depth=i}return t}var l=`
vec3 heatGlow(float T) {
  float x = clamp((T - 470.0) / 1130.0, 0.0, 1.15);
  return vec3(pow(x, 1.6) * 3.7, pow(x, 2.5) * 1.28, pow(x, 5.5) * 0.26);
}
`;export{c as n,l as t};