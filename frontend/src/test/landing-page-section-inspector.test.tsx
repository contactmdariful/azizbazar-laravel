import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SectionInspector from '@/components/landing-pages/SectionInspector';
import type { Section, SectionPageContent, SectionTheme } from '@/components/landing-pages/sectionModel';

afterEach(cleanup);

function theme(overrides: Partial<SectionTheme> = {}): SectionTheme {
  return { bg: '#fff', surface: '#f5f5f5', text: '#111', muted: '#666', accent: '#e11', accentText: '#fff', deep: '#000', font: 'hind', radius: 8, ...overrides };
}
function col(id: string, span: number, widgets: any[] = []): any { return { id, span, widgets, style: {} }; }
function widget(id: string, type: string, props: Record<string, any> = {}): any { return { id, type, props, style: {} }; }
function section(id: string, columns: any[]): Section { return { id, columns, style: {}, maxW: 1200, gap: 16 } as any; }
function page(sections: Section[]): SectionPageContent { return { v: 2, theme: theme(), sections }; }

describe('SectionInspector', () => {
  it('shows a prompt when nothing is selected', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    render(<SectionInspector content={c} selectedId={null} onProp={vi.fn()} />);
    expect(screen.getByText(/Select something on the canvas/)).toBeTruthy();
  });

  it('shows a placeholder for a selected section/column (not yet editable here)', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    render(<SectionInspector content={c} selectedId="c1" onProp={vi.fn()} />);
    expect(screen.getByText(/aren't editable here yet/)).toBeTruthy();
  });

  it('heading: editing the text field or heading-level select calls onProp with the widget id, path and new value', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'পুরনো', tag: 'h2' })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('পুরনো'), { target: { value: 'নতুন' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'text', 'নতুন');
    fireEvent.change(screen.getByDisplayValue('H2'), { target: { value: 'h1' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'tag', 'h1');
  });

  it('image: editing the URL and alt-text fields updates the right props', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'image', { src: 'old.jpg', alt: 'old alt' })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('old.jpg'), { target: { value: 'new.jpg' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'src', 'new.jpg');
    fireEvent.change(screen.getByDisplayValue('old alt'), { target: { value: 'new alt' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'alt', 'new alt');
  });

  it('button: the destination field is hidden for the default "order" action, and appears for "call" with the right label', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'button', { text: 'অর্ডার করুন', action: 'order' })])])]);
    const { rerender } = render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    expect(screen.queryByText('Phone number')).toBeNull();

    const c2 = page([section('s1', [col('c1', 12, [widget('w1', 'button', { text: 'কল করুন', action: 'call', href: '' })])])]);
    rerender(<SectionInspector content={c2} selectedId="w1" onProp={onProp} />);
    expect(screen.getByText('Phone number')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue(''), { target: { value: '01700000000' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'href', '01700000000');
  });

  it('a widget type with no inspector fields yet shows a named "not built yet" placeholder', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'faq', {})])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} />);
    expect(screen.getByText(/FAQ.*aren't built yet/)).toBeTruthy();
  });
});
