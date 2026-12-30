import { Object3D, WebGLRenderer } from 'three';
import { MAX_ACTORS } from './formations';

/** Fundo, uma fatia por personagem e frente. */
const SLOTS = MAX_ACTORS + 2;
export const FRONT_SLOT = SLOTS - 1;

/**
 * Cada camada do palco usa a própria fatia do buffer de profundidade: quem está na frente
 * nunca atravessa a malha de quem está atrás. Faz o papel de limpar o buffer entre uma
 * personagem e outro, que em placa de vídeo de TV custa uma tela inteira por personagem.
 */
export function sliceDepth(object: Object3D, slot: () => number): void {
  object.onBeforeRender = (renderer) => {
    const far = 1 - Math.min(FRONT_SLOT, slot()) / SLOTS;
    renderer.getContext().depthRange(far - 1 / SLOTS, far);
  };
}

/** Volta à profundidade inteira, para as sombras e os efeitos. */
export const wholeDepth = (renderer: WebGLRenderer): void => renderer.getContext().depthRange(0, 1);

interface Drawable {
  id: number;
  groupOrder: number;
  renderOrder: number;
  z: number;
  material: { id: number };
}

/**
 * Opacos da frente para trás: com as fatias de profundidade, o que está coberto, parede
 * inclusive, nem chega a ser calculado. Os transparentes seguem de trás para a frente.
 */
export const nearestFirst = (a: Drawable, b: Drawable): number =>
  b.groupOrder - a.groupOrder ||
  a.renderOrder - b.renderOrder ||
  a.material.id - b.material.id ||
  a.z - b.z ||
  a.id - b.id;
