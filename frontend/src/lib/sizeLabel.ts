/** Children's sizes are ages ("2-3"), so they get the age word; other sizes (M, XL, 42) are shown as they are. */
export function sizeLabel(size: string | null | undefined, years = 'years'): string {
  const s = (size ?? '').trim();
  return /^(1[0-6]|\d)(\s*-\s*(1[0-6]|\d))?$/.test(s) ? `${s} ${years}` : s;
}
