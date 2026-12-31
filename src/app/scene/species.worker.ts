/// Monta as malhas dos personagens longe da página, para a estreia de ninguém travar o show.
import { clearAccessories, packAccessory } from './accessories';
import { HelperDelivery, HelperOrder, packSpecies } from './character-model';
import { setDetail } from './geometry';
import { setOcclusion } from './occlusion';

let current = '';

addEventListener('message', ({ data }: MessageEvent<HelperOrder>) => {
  const { finish } = data;
  if (finish !== current) {
    current = finish;
    const [detail, occlusion] = finish.split(' ').map(Number);
    setDetail(detail);
    setOcclusion(occlusion);
    // Os acessórios guardados eram do acabamento antigo.
    clearAccessories();
  }
  const buffers: ArrayBuffer[] = [];
  let delivery: HelperDelivery;
  if ('accessory' in data) {
    const { accessory } = data;
    delivery = { finish, accessory, geometry: packAccessory(accessory, buffers) };
  } else {
    const packed = packSpecies(data.index);
    buffers.push(...packed.buffers);
    delivery = { finish, index: data.index, parts: packed.parts };
  }
  postMessage(delivery, { transfer: buffers });
});
