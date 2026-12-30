/** Começa e termina parado, para nada ter tranco. */
export const smooth = (value: number): number => {
  const clamped = Math.min(1, Math.max(0, value));
  return clamped * clamped * (3 - 2 * clamped);
};

/** Sobe, segura e desce, de 0 a 1 e de volta a 0. */
export const plateau = (progress: number, ramp: number): number =>
  smooth(progress / ramp) * smooth((1 - progress) / ramp);
