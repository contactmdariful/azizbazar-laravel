import { describe, expect, it } from 'vitest';
import { sizeLabel } from './sizeLabel';

describe('sizeLabel', () => {
  it('adds the age word to children sizes only', () => {
    expect(sizeLabel('2-3')).toBe('2-3 years');
    expect(sizeLabel('8', 'বছর')).toBe('8 বছর');
    expect(sizeLabel('XL')).toBe('XL');
    expect(sizeLabel('42')).toBe('42');
    expect(sizeLabel('')).toBe('');
    expect(sizeLabel(null)).toBe('');
  });
});
