import type { Texture, WebGLRenderer } from 'three';

/** Materiais com mapa de textura próprio, na ordem das camadas do mapa. */
export const SURFACES = [
  'peel',
  'wax',
  'flesh',
  'rough',
  'crumb',
  'crust',
  'wood',
  'metal',
  'plastic',
  'plush',
  'cream',
  'leather',
  'leaf',
  'fabric',
] as const;
export type Surface = (typeof SURFACES)[number];

/** Lado do azulejo, nas unidades do personagem; força do relevo; força do claro e escuro. */
export const SURFACE_LOOK: Record<Surface, [size: number, relief: number, shade: number]> = {
  peel: [70, 0.55, 0.45],
  wax: [90, 0.16, 0.4],
  flesh: [80, 0.4, 0.5],
  rough: [80, 0.6, 0.6],
  crumb: [70, 0.7, 0.65],
  crust: [80, 0.6, 0.6],
  wood: [110, 0.3, 0.8],
  metal: [90, 0.1, 0.25],
  plastic: [90, 0.07, 0.12],
  plush: [46, 0.9, 0.7],
  cream: [80, 0.35, 0.25],
  leather: [60, 0.6, 0.5],
  leaf: [60, 0.45, 0.5],
  fabric: [26, 0.6, 0.5],
};

/** Compartilhados por todos os materiais: os mapas entram aos poucos quando ficam prontos. */
export const surfaceUniforms = {
  uSurfaces: { value: null as Texture | null },
  uSurfaceFade: { value: 0 },
};

let release: (() => void) | undefined;
let request = 0;

/**
 * Desenha os mapas na placa de vídeo. O código só é baixado quando um nível que usa mapas
 * é ligado: os outros níveis não gastam rede nem memória com isto.
 */
export async function loadSurfaces(renderer: WebGLRenderer): Promise<void> {
  const current = ++request;
  if (release) return;
  const { drawSurfaces } = await import('./surface-maps');
  const maps = await drawSurfaces(renderer, () => current === request);
  if (!maps) return;
  release = () => maps.dispose();
  surfaceUniforms.uSurfaces.value = maps.texture;
}

export function clearSurfaces(): void {
  request++;
  release?.();
  release = undefined;
  surfaceUniforms.uSurfaces.value = null;
  surfaceUniforms.uSurfaceFade.value = 0;
}
