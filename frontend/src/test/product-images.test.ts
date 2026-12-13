import { describe, expect, it } from 'vitest';
import { makeMainImage, sortProductImages } from '@/lib/productImages';

describe('main product image selection', () => {
  it('makes any selected image main while preserving all other images and their order', () => {
    const images = ['first-upload', 'second-upload', 'chosen-image', 'last-upload'];
    expect(makeMainImage(images, 2)).toEqual(['chosen-image', 'first-upload', 'second-upload', 'last-upload']);
    expect(images).toEqual(['first-upload', 'second-upload', 'chosen-image', 'last-upload']);
  });

  it('keeps the saved main image first when database rows arrive out of order', () => {
    const savedImages = [{ image_url: 'old-main', sort_order: 1 }, { image_url: 'new-main', sort_order: 0 }];
    expect(sortProductImages(savedImages).map((image) => image.image_url)).toEqual(['new-main', 'old-main']);
    expect(savedImages[0].image_url).toBe('old-main');
  });

  it('keeps the current main image when it is selected again', () => {
    expect(makeMainImage(['main', 'other'], 0)).toEqual(['main', 'other']);
  });

  it('ignores invalid selections without losing images', () => {
    expect(makeMainImage(['main', 'other'], 9)).toEqual(['main', 'other']);
    expect(makeMainImage([], 0)).toEqual([]);
  });
});