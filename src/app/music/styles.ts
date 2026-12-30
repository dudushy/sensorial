/** Estilos que a pessoa pode escolher nos ajustes; cada um reúne vários gêneros. */
export const MUSIC_STYLES = {
  kids: 'Infantis',
  pop: 'Pop',
  rock: 'Rock',
  electronic: 'Eletrônicas',
  brazil: 'Brasileiras',
  latin: 'Latinas',
  jazz: 'Jazz',
  folk: 'Folk e country',
  games: 'Videogame',
  classical: 'Clássicas',
  calm: 'Calmas',
} as const;

export type MusicStyle = keyof typeof MUSIC_STYLES;
export const STYLE_KEYS = Object.keys(MUSIC_STYLES) as MusicStyle[];

/**
 * Sem escolha, o show mistura todos os estilos, mas só o que é animado: nem o ninar, nem a
 * pista no talo.
 */
export const AUTOMATIC = { least: 0.55, most: 0.9 } as const;
