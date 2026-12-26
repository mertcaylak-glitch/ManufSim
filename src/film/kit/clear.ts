/** Clear plastic, glass and water: the picture behind shines through, the lamps are mirrored at full strength. */
import * as THREE from 'three';
import type { Uniforms } from '../shading';
import type { MatOpts } from '../studio';
import type { Kit } from './set';

export interface ClearOpts extends Pick<MatOpts, 'vertexHead' | 'vertexMain' | 'fragmentHead' | 'bend' | 'side' | 'cut' | 'rough'> {
  tint: readonly [number, number, number];
  /** Cover seen straight and at a flat angle. */
  body: number; edge: number;
  uniforms?: Uniforms;
  /** Extra code; may change `tone` (vec3), `body` and `edge`. */
  more?: string;
}
export function clear(kit: Kit, key: string, o: ClearOpts): THREE.MeshStandardMaterial {
  const f = (x: number) => x.toFixed(4);
  const m = kit.studio.steel('#ffffff', {
    metal: 0, rough: o.rough ?? 0.07, wear: 0, bump: 0, transparent: true, side: o.side, key: `clear-${key}`, uniforms: o.uniforms, cut: o.cut,
    vertexHead: o.vertexHead, vertexMain: o.vertexMain, fragmentHead: o.fragmentHead, bend: o.bend ?? 'bent = on;',
    after: `rough = 1.0; vec3 tone = vec3(${o.tint.map(f).join(', ')}); float body = ${f(o.body)}; float edge2 = ${f(o.edge)}; ${o.more ?? ''}
      float slant = 1.0 - abs(dot(normalize(normalMatrix * vIN), normalize(vViewPosition))); alpha *= mix(body, edge2, slant * slant * slant); diffuseColor.rgb = tone * alpha;`,
  });
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.depthWrite = false;
  return m;
}
