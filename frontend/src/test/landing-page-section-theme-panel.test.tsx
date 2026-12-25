import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SectionThemePanel from '@/components/landing-pages/SectionThemePanel';
import type { SectionTheme } from '@/components/landing-pages/sectionModel';

afterEach(cleanup);

function theme(overrides: Partial<SectionTheme> = {}): SectionTheme {
  return { bg: '#ffffff', surface: '#f5f5f5', text: '#111111', muted: '#666666', accent: '#e11111', accentText: '#ffffff', deep: '#000000', font: 'hind', radius: 8, ...overrides };
}

describe('SectionThemePanel', () => {
  it('editing a colour swatch calls onChange with just that one token', () => {
    const onChange = vi.fn();
    render(<SectionThemePanel theme={theme()} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue('#e11111'), { target: { value: '#f97316' } });
    expect(onChange).toHaveBeenCalledWith({ accent: '#f97316' });
  });

  it('editing the font select calls onChange with the new font', () => {
    const onChange = vi.fn();
    render(<SectionThemePanel theme={theme()} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue('Hind Siliguri'), { target: { value: 'anek' } });
    expect(onChange).toHaveBeenCalledWith({ font: 'anek' });
  });

  it('editing the radius field commits a number', () => {
    const onChange = vi.fn();
    render(<SectionThemePanel theme={theme({ radius: 8 })} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue('8'), { target: { value: '20' } });
    expect(onChange).toHaveBeenCalledWith({ radius: 20 });
  });
});
