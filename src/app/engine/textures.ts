import { ColorSpace, LinearSRGBColorSpace, SRGBColorSpace, Vector2 } from './math';

export const LinearFilter = 'linear';
export const LinearMipmapLinearFilter = 'trilinear';
export type Filter = typeof LinearFilter | typeof LinearMipmapLinearFilter;

export const ClampToEdgeWrapping = 'clamp';
export const RepeatWrapping = 'repeat';
export type Wrapping = typeof ClampToEdgeWrapping | typeof RepeatWrapping;

export const UnsignedByteType = 'byte';
/** Cores além do branco da tela, com 16 bits por canal: é o HDR. */
export const HalfFloatType = 'half';
export type TextureType = typeof UnsignedByteType | typeof HalfFloatType;

let nextId = 0;

/** Algo que ocupa memória na placa de vídeo e avisa quando pode ser solto. */
export class Resource {
  readonly id = nextId++;
  readonly onDispose = new Set<() => void>();

  dispose(): void {
    for (const release of this.onDispose) release();
    this.onDispose.clear();
  }
}

export class Texture extends Resource {
  /** Muda quando a imagem precisa ser mandada de novo. */
  version = 0;
  colorSpace: ColorSpace = LinearSRGBColorSpace;
  anisotropy = 1;
  minFilter: Filter = LinearMipmapLinearFilter;
  wrapS: Wrapping = ClampToEdgeWrapping;
  wrapT: Wrapping = ClampToEdgeWrapping;
  generateMipmaps = true;
  /** Parte da imagem que é usada: tamanho e começo, de 0 a 1. */
  readonly repeat = new Vector2(1, 1);
  readonly offset = new Vector2(0, 0);
  /** A imagem de destino de que esta textura faz parte. */
  target?: RenderTarget;
  /** Camadas, se for uma pilha de imagens. */
  layers = 0;

  constructor(public image: TexImageSource | null = null) {
    super();
  }

  set needsUpdate(changed: boolean) {
    if (changed) this.version++;
  }
}

/** Textura desenhada em um canvas 2D: a primeira linha do desenho fica em cima. */
export class CanvasTexture extends Texture {
  constructor(canvas: TexImageSource) {
    super(canvas);
    this.colorSpace = SRGBColorSpace;
    this.version = 1;
  }
}

export interface TargetOptions {
  type?: TextureType;
  /** Amostras por pixel para alisar as bordas; 0 é sem. */
  samples?: number;
  depthBuffer?: boolean;
  generateMipmaps?: boolean;
  minFilter?: Filter;
  wrapS?: Wrapping;
  wrapT?: Wrapping;
  anisotropy?: number;
}

/** Imagem em que a cena é desenhada, para ser usada depois como textura. */
export class RenderTarget extends Resource {
  readonly texture = new Texture();
  readonly type: TextureType;
  readonly samples: number;
  readonly depthBuffer: boolean;

  constructor(
    public width = 1,
    public height = 1,
    { type = UnsignedByteType, samples = 0, depthBuffer = true, ...look }: TargetOptions = {},
  ) {
    super();
    this.type = type;
    this.samples = samples;
    this.depthBuffer = depthBuffer;
    const { generateMipmaps = false, minFilter = LinearFilter } = look;
    const { wrapS = ClampToEdgeWrapping, wrapT = ClampToEdgeWrapping, anisotropy = 1 } = look;
    Object.assign(this.texture, { generateMipmaps, minFilter, wrapS, wrapT, anisotropy });
    this.texture.target = this;
  }

  setSize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    // A imagem antiga é solta; a nova é criada no próximo uso.
    this.release();
  }

  private release(): void {
    for (const release of this.onDispose) release();
    this.onDispose.clear();
  }
}

/** Pilha de imagens do mesmo tamanho, desenhadas uma camada por vez. */
export class ArrayRenderTarget extends RenderTarget {
  constructor(width: number, height: number, depth: number, options: TargetOptions = {}) {
    super(width, height, options);
    this.texture.layers = depth;
  }
}

/** Mapa de profundidade de uma sombra. */
export class DepthTarget extends Resource {
  readonly texture = new Texture();

  constructor(readonly size: number) {
    super();
  }
}
