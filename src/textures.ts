import { MaterialPluginBase, Material, Scene, Texture, UniformBuffer } from '@babylonjs/core';

/** Qualidade das texturas (filtragem anisotrópica e relevo só em alta). */
export const texQuality = { high: true };

const cache = new Map<string, Texture>();
/** Textura própria em public/tex, repetida em mosaico. */
export function tex(name: string, scene: Scene): Texture {
  let t = cache.get(name);
  if (t && t.getScene() === scene) return t;
  t = new Texture(`tex/${name}.jpg`, scene);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = texQuality.high ? 8 : 4;
  cache.set(name, t);
  return t;
}

/**
 * Textura projetada pelos três eixos do mundo, misturada pela normal.
 * Serve para volumes redondos (copas) onde as UV ficariam com costuras.
 */
export class TriplanarPlugin extends MaterialPluginBase {
  constructor(material: Material, private t: Texture, private scale: number) {
    super(material, 'Triplanar', 210, { TRIPLANAR: false });
    this._enable(true);
  }
  getClassName() { return 'TriplanarPlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.TRIPLANAR = true; }
  getSamplers(samplers: string[]) { samplers.push('tpTex'); }
  getUniforms() {
    return { ubo: [{ name: 'tpScale', size: 1, type: 'float' }], fragment: '#ifdef TRIPLANAR\nuniform float tpScale;\n#endif\n' };
  }
  bindForSubMesh(ubo: UniformBuffer) {
    ubo.updateFloat('tpScale', this.scale);
    ubo.setTexture('tpTex', this.t);
  }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: '#ifdef TRIPLANAR\nuniform sampler2D tpTex;\n#endif\n',
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#ifdef TRIPLANAR
{
  vec3 bw = pow(abs(normalW), vec3(3.0)); bw /= (bw.x + bw.y + bw.z);
  vec3 p = vPositionW * tpScale;
  vec3 c = texture2D(tpTex, p.zy).rgb * bw.x + texture2D(tpTex, p.xz).rgb * bw.y + texture2D(tpTex, p.xy).rgb * bw.z;
  baseColor.rgb *= c;
}
#endif
`
    };
  }
}
