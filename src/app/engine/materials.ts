import { Color, Matrix3 } from './math';
import { Resource, Texture } from './textures';

export const NoBlending = 'none';
/** Tinta comum: cobre o fundo conforme a transparência. */
export const NormalBlending = 'normal';
/** Luz: soma ao que já está na tela. */
export const AdditiveBlending = 'additive';
/** Fatores escolhidos em `blendSrc` e `blendDst`. */
export const CustomBlending = 'custom';
export type Blending =
  typeof NoBlending | typeof NormalBlending | typeof AdditiveBlending | typeof CustomBlending;

export const ZeroFactor = 'zero';
export const OneFactor = 'one';
export const SrcAlphaFactor = 'alpha';
export const OneMinusSrcAlphaFactor = 'rest';
export type BlendFactor =
  typeof ZeroFactor | typeof OneFactor | typeof SrcAlphaFactor | typeof OneMinusSrcAlphaFactor;

export const FrontSide = 'front';
export const DoubleSide = 'double';
export type Side = typeof FrontSide | typeof DoubleSide;

/** Valor que vai para o shader; quem o escreve muda `value` a qualquer hora. */
export interface IUniform<T = any> {
  value: T;
}
export type Uniforms = Record<string, IUniform>;

/** Código de um material antes de virar programa: `onBeforeCompile` pode mexer nele. */
export interface ShaderSource {
  uniforms: Uniforms;
  vertexShader: string;
  fragmentShader: string;
}

export interface MaterialOptions {
  transparent?: boolean;
  depthTest?: boolean;
  depthWrite?: boolean;
  blending?: Blending;
  blendSrc?: BlendFactor;
  blendDst?: BlendFactor;
  blendSrcAlpha?: BlendFactor;
  blendDstAlpha?: BlendFactor;
  side?: Side;
  vertexColors?: boolean;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
  polygonOffsetUnits?: number;
  toneMapped?: boolean;
}

/** Como uma malha é pintada. */
export class Material extends Resource {
  transparent = false;
  depthTest = true;
  depthWrite = true;
  blending: Blending = NormalBlending;
  blendSrc: BlendFactor = SrcAlphaFactor;
  blendDst: BlendFactor = OneMinusSrcAlphaFactor;
  /** Sem eles, a transparência usa os mesmos fatores da cor. */
  blendSrcAlpha?: BlendFactor;
  blendDstAlpha?: BlendFactor;
  side: Side = FrontSide;
  /** Usa a cor gravada em cada vértice. */
  vertexColors = false;
  /** Empurra a profundidade: é o que cola um adesivo na superfície sem ela aparecer por cima. */
  polygonOffset = false;
  polygonOffsetFactor = 0;
  polygonOffsetUnits = 0;
  /** Passa pela curva que leva o HDR para as cores da tela. */
  toneMapped = true;
  /** Chamado uma vez, antes de o código virar programa. */
  onBeforeCompile?: (shader: ShaderSource) => void;
  /** Não é mais preciso: os programas são reconhecidos pelo código. */
  customProgramCacheKey?: () => string;

  protected assign(options: object): void {
    for (const [key, value] of Object.entries(options)) {
      if (value === undefined) continue;
      const own = (this as Record<string, unknown>)[key];
      if (own instanceof Color) own.set(value as string | number | Color);
      else (this as Record<string, unknown>)[key] = value;
    }
  }
}

export interface ShaderMaterialOptions extends MaterialOptions {
  uniforms?: Uniforms;
  vertexShader: string;
  fragmentShader: string;
}

/** Material com shader escrito à mão. */
export class ShaderMaterial extends Material {
  uniforms: Uniforms = {};
  vertexShader = '';
  fragmentShader = '';

  constructor(options: ShaderMaterialOptions) {
    super();
    // Só o que pede passa pela curva do HDR.
    this.toneMapped = false;
    this.assign(options);
  }
}

/** Jeitos de iluminar das malhas comuns. */
export type Shading = 'physical' | 'vertex' | 'lambert' | 'basic' | 'depth';

export interface LitOptions extends MaterialOptions {
  color?: string | number | Color;
  /** 0 é espelhado, 1 é fosco. */
  roughness?: number;
  metalness?: number;
  map?: Texture | null;
  emissive?: string | number | Color;
  emissiveMap?: Texture | null;
  /** Verniz por cima, de 0 a 1, e quão fosco ele é. */
  clearcoat?: number;
  clearcoatRoughness?: number;
}

/** Material iluminado pelas luzes da cena, com o shader do próprio motor. */
export class LitMaterial extends Material {
  readonly color = new Color(1, 1, 1);
  roughness = 1;
  metalness = 0;
  map: Texture | null = null;
  readonly emissive = new Color(0, 0, 0);
  emissiveMap: Texture | null = null;
  clearcoat = 0;
  clearcoatRoughness = 0;
  /** Parte da textura que é usada. */
  readonly mapTransform = new Matrix3();

  constructor(
    readonly shading: Shading,
    options: LitOptions = {},
  ) {
    super();
    this.assign(options);
  }
}

/** Superfície com rugosidade e metal, como a maioria das coisas. */
export class MeshStandardMaterial extends LitMaterial {
  constructor(options: LitOptions = {}) {
    super('physical', options);
  }
}

/** A mesma, com uma camada de verniz. */
export class MeshPhysicalMaterial extends LitMaterial {
  readonly varnished = true;

  constructor(options: LitOptions = {}) {
    super('physical', options);
  }
}

/**
 * A mesma superfície com a luz calculada por vértice: para placa de vídeo fraca, onde a conta
 * por pixel é o que pesa. Sem verniz e sem sombra de holofote.
 */
export class MeshVertexLitMaterial extends LitMaterial {
  constructor(options: LitOptions = {}) {
    super('vertex', options);
  }
}

/** Sem luz: mostra a cor e a textura como são. */
export class MeshBasicMaterial extends LitMaterial {
  constructor(options: LitOptions = {}) {
    super('basic', options);
  }
}

/** Só a profundidade, para os mapas de sombra. */
export class MeshDepthMaterial extends LitMaterial {
  constructor() {
    super('depth');
  }
}
