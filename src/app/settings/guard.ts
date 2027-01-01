import { QUALITIES, Quality } from './graphics';

/**
 * Vigia de fechamento. Carregar um nível pesado demais pode fechar o navegador de uma TV ou de
 * um celular de pouca memória, e sem isto a visita seguinte carregaria o mesmo nível e fecharia
 * de novo. Ao começar a desenhar um nível, o site anota qual é; a anotação some quando o show
 * passa um tempo no ar ou a página sai de vista. Se ela ainda estiver lá na visita seguinte, o
 * navegador fechou com aquele nível na tela, e o aparelho passa a ter um teto abaixo dele.
 */
export const GUARD_KEYS = { watch: 'sensorial-guard', ceiling: 'sensorial-ceiling' } as const;

/** Tempo no ar, em milissegundos, para um nível deixar de ser suspeito. */
export const GUARD_MILLISECONDS = 30_000;
/**
 * A anotação leva a hora e é renovada neste intervalo enquanto vale. Uma anotação mais nova que
 * `fresh` é de outra aba aberta agora, e não de um navegador que fechou: o `localStorage` é um
 * só para todas as abas.
 */
export const GUARD_BEAT = { every: 2000, fresh: 6000 } as const;

/** A anotação de que `quality` está na tela em `now`. */
export const markOf = (quality: Quality, now: number): string => `${quality}|${now}`;

const parseQuality = (text: string | null): Quality | undefined =>
  QUALITIES.includes(text as Quality) ? (text as Quality) : undefined;

const below = (quality: Quality): Quality => QUALITIES[Math.max(0, QUALITIES.indexOf(quality) - 1)];

const lower = (first: Quality, second: Quality): Quality =>
  QUALITIES.indexOf(first) <= QUALITIES.indexOf(second) ? first : second;

export interface Recovery {
  /** O nível que estava na tela quando o navegador fechou, se fechou na última visita. */
  crashed?: Quality;
  /** O nível mais pesado que este aparelho pode usar; ausente se não há teto. */
  ceiling?: Quality;
}

/**
 * O que fazer ao abrir o site, pelo que ficou guardado: `watch` é a anotação da última visita,
 * `ceiling` o teto que já valia e `now` a hora atual. Um fechamento novo baixa o teto para um nível abaixo do que
 * fechou, e nunca o sobe.
 */
export function recoveryOf(watch: string | null, ceiling: string | null, now: number): Recovery {
  const [quality, at] = (watch ?? '').split('|');
  const alive = now - Number(at) < GUARD_BEAT.fresh;
  const crashed = alive ? undefined : parseQuality(quality);
  const known = parseQuality(ceiling);
  if (!crashed) return { ceiling: known };
  const fresh = below(crashed);
  return { crashed, ceiling: known ? lower(known, fresh) : fresh };
}

/** Diz se `quality` passa do teto. */
export const above = (quality: Quality, ceiling: Quality | undefined): boolean =>
  !!ceiling && QUALITIES.indexOf(quality) > QUALITIES.indexOf(ceiling);

/** O mais leve entre o palpite do aparelho e o teto. */
export const capped = (guess: Quality, ceiling: Quality | undefined): Quality =>
  ceiling ? lower(guess, ceiling) : guess;
