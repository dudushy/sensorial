import { litChunks, litSource, resolveIncludes } from './shaders';

const SETUP = { spots: 2, spotShadows: true, sunShadow: true };
const PLAIN = { map: false, emissiveMap: false, clearcoat: false };

const programOf = (shading: 'physical' | 'vertex', features = PLAIN) => {
  const source = litSource(shading);
  const { defines, chunks } = litChunks(shading, SETUP, features);
  return {
    defines,
    vertex: resolveIncludes(source.vertexShader, chunks),
    fragment: resolveIncludes(source.fragmentShader, chunks),
  };
};

describe('material com a luz por vértice', () => {
  it('não faz conta de luz nem de textura calculada em nenhum pixel', () => {
    const { fragment } = programOf('vertex');
    for (const heavy of ['studioLight', 'gloss(', 'shadowLight', 'pow(', 'exp(', 'normalize(']) {
      expect(fragment).not.toContain(heavy);
    }
    // O material completo faz tudo isso por pixel: é a diferença que a TV sente.
    expect(programOf('physical').fragment).toContain('studioLight');
  });

  it('usa as mesmas luzes do material completo, no vértice', () => {
    const { vertex, defines } = programOf('vertex');
    for (const light of ['hemiSky', 'sunDirection', 'studioLight', 'spotColor[1]', 'gloss(']) {
      expect(vertex).toContain(light);
    }
    expect(defines).toContain('#define NUM_SPOTS 2');
  });

  it('nunca lê mapa de sombra, mesmo com as sombras da cena ligadas', () => {
    const { vertex, fragment, defines } = programOf('vertex');
    expect(defines).not.toContain('SHADOW');
    // O mapa do sol fica atrás de um `#ifdef` que este material nunca define.
    expect(vertex + fragment).not.toContain('spotShadowMap');
    expect(programOf('physical').fragment).toContain('spotShadowMap1');
  });

  it('com textura, o pixel só a multiplica pela luz que veio do vértice', () => {
    const { fragment, defines } = programOf('vertex', { ...PLAIN, map: true });
    expect(defines).toContain('#define USE_MAP');
    expect(fragment).toContain('vShade * texel.rgb + vGloss');
  });
});
