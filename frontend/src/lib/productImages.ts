// The first image (sort_order 0) is the main image across product surfaces.
export const sortProductImages = <T extends { sort_order: number }>(images: readonly T[]): T[] =>
  [...images].sort((a, b) => a.sort_order - b.sort_order);

export const makeMainImage = <T>(images: readonly T[], index: number): T[] => {
  if (!Number.isInteger(index) || index < 0 || index >= images.length) return [...images];
  return [...images.slice(index, index + 1), ...images.slice(0, index), ...images.slice(index + 1)];
};