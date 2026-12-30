import {
  Color,
  CustomBlending,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Texture,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';

/** Grossuras em fração do lado do desenho: contorno, linhas de dentro e fio claro por fora. */
const OUTLINE = 0.015;
const INNER_LINE = 0.005;
/** Sem ele, o contorno preto sumiria no fundo preto. */
const RIM = 0.0078;

const createTarget = (size: number, draft: boolean, mipmaps = false): WebGLRenderTarget => {
  // O rascunho sai com a borda lisa: ele é feito poucas vezes, então o capricho custa pouco.
  const options = { depthBuffer: draft, samples: draft ? 4 : 0, generateMipmaps: mipmaps };
  const target = new WebGLRenderTarget(size, size, options);
  target.texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  return target;
};

/**
 * Mesa de desenho: copia uma malha para uma folha plana, com contorno preto grosso, uma vez só.
 * Daí em diante o show usa a folha, e a placa de vídeo não vê mais a malha.
 */
export class Ink {
  /** Folha de rascunho de cada tamanho: o contorno é passado a limpo a partir dela. */
  private readonly drafts = new Map<number, WebGLRenderTarget>();
  private readonly camera = new OrthographicCamera();
  private readonly desk = new Scene();
  private readonly page: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly clear = new Color();

  constructor(
    private readonly renderer: WebGLRenderer,
    /** Grossura do contorno; 1 é a normal. */
    thickness = 1,
  ) {
    this.page = new Mesh(new PlaneGeometry(2, 2), penMaterial(OUTLINE * thickness));
    this.page.frustumCulled = false;
    this.desk.add(this.page);
  }

  /**
   * Desenha o quadrado de lado `2 * reach` em volta de (0, middle). `sheet` é a folha a
   * reaproveitar. Sem `outlined`, copia como está: é o caso da bolha, que é transparente.
   */
  draw(
    subject: Scene,
    reach: number,
    size: number,
    {
      middle = 0,
      outlined = true,
      mipmaps = false,
      sheet = createTarget(size, false, mipmaps),
    } = {},
  ): WebGLRenderTarget {
    const { renderer, camera, page } = this;
    Object.assign(camera, { left: -reach, right: reach, top: reach, bottom: -reach });
    Object.assign(camera, { near: 0, far: reach * 2 });
    camera.position.set(0, middle, reach);
    camera.updateProjectionMatrix();

    renderer.getClearColor(this.clear);
    const opacity = renderer.getClearAlpha();
    renderer.setClearColor(0, 0);
    renderer.getContext().depthRange(0, 1);
    if (outlined) {
      let draft = this.drafts.get(size);
      if (!draft) this.drafts.set(size, (draft = createTarget(size, true)));
      renderer.setRenderTarget(draft);
      renderer.render(subject, camera);
      page.material.uniforms['uDraft'].value = draft.texture;
      renderer.setRenderTarget(sheet);
      renderer.render(this.desk, camera);
    } else {
      renderer.setRenderTarget(sheet);
      renderer.render(subject, camera);
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.clear, opacity);
    return sheet;
  }

  dispose(): void {
    for (const draft of this.drafts.values()) draft.dispose();
    this.drafts.clear();
    this.page.geometry.dispose();
    this.page.material.dispose();
  }
}

/** Direções em que o contorno procura o corpo. */
const AROUND = Array.from({ length: 20 }, (_, index) => {
  const angle = (index / 20) * Math.PI * 2;
  return `vec2(${Math.cos(angle).toFixed(4)}, ${Math.sin(angle).toFixed(4)})`;
});
const seek = (way: string, distance: number) =>
  `texture2D(uDraft, vAt + ${way} * ${distance.toFixed(5)}).a`;

/** Passa o rascunho a limpo: contorno grosso por fora e linhas finas onde uma parte cobre outra. */
const penMaterial = (outline: number) =>
  new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { uDraft: { value: null } },
    vertexShader: `
      varying vec2 vAt;
      void main() {
        vAt = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D uDraft;
      varying vec2 vAt;
      // No rascunho, a transparência guarda a profundidade: zero é papel em branco.
      // O corpo começa em 0.6; abaixo disso é a beirada, que entra aos poucos para sair lisa.
      float solid(float depth) { return min(depth / 0.6, 1.0); }
      void main() {
        vec4 paint = texture2D(uDraft, vAt);
        float body = solid(paint.a);
        float line = body;
        float rim = body;
        ${AROUND.map(
          (way) => `line = max(line, solid(${seek(way, outline)}));
        rim = max(rim, solid(${seek(way, outline + RIM)}));`,
        ).join('\n        ')}
        float nearer = 0.0;
        ${[0, 5, 10, 15]
          .map((way) => `nearer = max(nearer, ${seek(AROUND[way], INNER_LINE)});`)
          .join('\n        ')}
        float inner = smoothstep(0.018, 0.036, nearer - paint.a) * body;
        vec3 color = paint.rgb * (1.0 - inner * 0.88) * body;
        float edge = max(0.0, rim - line) * 0.75;
        gl_FragColor = vec4(color + edge * vec3(1.0, 0.97, 0.9), max(line, edge));
      }`,
  });

/**
 * Recorte de uma folha pronta. Em lote (`tinted`), cada cópia tem a própria cor. O reflexo no
 * chão (`mirrored`) some dos pés para a cabeça.
 */
export const cutoutMaterial = (
  sheet: Texture | null,
  { tinted = false, mirrored = false } = {},
): ShaderMaterial =>
  new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // A folha virada mostra o mesmo desenho, espelhado.
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    uniforms: { uSheet: { value: sheet }, uOpacity: { value: 1 } },
    vertexShader: `
      varying vec2 vAt;
      varying mediump vec3 vTint;
      void main() {
        vAt = uv;
        vec4 at = vec4(position, 1.0);
        vTint = vec3(1.0);
        ${
          tinted
            ? `vTint = pow(instanceColor, vec3(0.4545));
        at = instanceMatrix * at;`
            : ''
        }
        gl_Position = projectionMatrix * modelViewMatrix * at;
      }`,
    fragmentShader: `
      uniform sampler2D uSheet;
      uniform float uOpacity;
      varying vec2 vAt;
      varying mediump vec3 vTint;
      void main() {
        gl_FragColor = texture2D(uSheet, vAt);
        gl_FragColor.rgb *= vTint;
        ${mirrored ? 'gl_FragColor *= uOpacity * smoothstep(0.75, 0.12, vAt.y);' : ''}
      }`,
  });
