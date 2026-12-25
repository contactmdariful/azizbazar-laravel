import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import SectionPageRenderer from '@/components/landing-pages/SectionPageRenderer';
import type { SectionEditHooks } from '@/components/landing-pages/SectionPageRenderer';
import type { Section, SectionPageContent, SectionTheme } from '@/components/landing-pages/sectionModel';

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(cleanup);

function theme(overrides: Partial<SectionTheme> = {}): SectionTheme {
  return { bg: '#fff', surface: '#f5f5f5', text: '#111', muted: '#666', accent: '#e11', accentText: '#fff', deep: '#000', font: 'hind', radius: 8, ...overrides };
}
function col(id: string, span: number, widgets: any[] = [], style: any = {}): any { return { id, span, widgets, style }; }
function widget(id: string, type: string, props: Record<string, any> = {}, style: any = {}): any { return { id, type, props, style }; }
function section(id: string, columns: any[], style: any = {}): Section { return { id, columns, style, maxW: 1200, gap: 16 }; }
function page(sections: Section[]): SectionPageContent { return { v: 2, theme: theme(), sections }; }

function hooks(overrides: Partial<SectionEditHooks> = {}): SectionEditHooks {
  return { selected: null, onSelect: vi.fn(), onText: vi.fn(), onAction: vi.fn(), onDrop: vi.fn(), ...overrides };
}

describe('SectionPageRenderer -- edit mode (selection, toolbar, drop targets)', () => {
  it('without an `edit` prop, renders no selection affordances at all (plain public page)', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
    const { container } = render(<SectionPageRenderer content={c} />);
    expect(container.querySelector('[data-lp2]')).toBeNull();
    expect(container.querySelector('.lp2-tb')).toBeNull();
  });

  it('clicking a widget selects it (calls onSelect with the widget id) and stops the click reaching its section/column', () => {
    const onSelect = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
    const { container } = render(<SectionPageRenderer content={c} edit={hooks({ onSelect })} />);
    fireEvent.click(screen.getByText('শিরোনাম'));
    expect(onSelect).toHaveBeenCalledWith('w1');
    expect(onSelect).toHaveBeenCalledTimes(1);
    // Confirms the widget box itself (not an ancestor) is what has the click handler / is selected.
    expect(container.querySelector('[data-id="w1"][data-lp2="widget"]')).toBeTruthy();
  });

  it('a selected node gets the lp2-sel outline class and shows its toolbar; an unselected one does not', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
    const { container } = render(<SectionPageRenderer content={c} edit={hooks({ selected: 'w1' })} />);
    const box = container.querySelector('[data-id="w1"]')!;
    expect(box.className).toContain('lp2-sel');
    expect(container.querySelector('.lp2-tb')).toBeTruthy();
  });

  it('the toolbar\'s up/down/duplicate/delete buttons call onAction with the node id and the right action', () => {
    const onAction = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
    render(<SectionPageRenderer content={c} edit={hooks({ selected: 'w1', onAction })} />);
    fireEvent.click(screen.getByTitle('Move up'));
    fireEvent.click(screen.getByTitle('Move down'));
    fireEvent.click(screen.getByTitle('Duplicate'));
    fireEvent.click(screen.getByTitle('Delete'));
    expect(onAction).toHaveBeenNthCalledWith(1, 'w1', 'up');
    expect(onAction).toHaveBeenNthCalledWith(2, 'w1', 'down');
    expect(onAction).toHaveBeenNthCalledWith(3, 'w1', 'dup');
    expect(onAction).toHaveBeenNthCalledWith(4, 'w1', 'del');
  });

  it('clicking a toolbar button does not also select the node underneath it', () => {
    const onSelect = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
    render(<SectionPageRenderer content={c} edit={hooks({ selected: 'w1', onSelect })} />);
    fireEvent.click(screen.getByTitle('Delete'));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('shows an empty-column placeholder only in edit mode, for a column with no widgets', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    const { rerender, queryByText } = render(<SectionPageRenderer content={c} />);
    expect(queryByText('Empty column — add a widget from the left')).toBeNull();
    rerender(<SectionPageRenderer content={c} edit={hooks()} />);
    expect(queryByText('Empty column — add a widget from the left')).toBeTruthy();
  });

  it('dropping a new-widget payload onto a column calls onDrop with that column id and the dropped data', () => {
    const onDrop = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
    const { container } = render(<SectionPageRenderer content={c} edit={hooks({ onDrop })} />);
    const colEl = container.querySelector('[data-id="c1"]')!;
    const data = { kind: 'new', type: 'text' };
    fireEvent.drop(colEl, { dataTransfer: { getData: () => JSON.stringify(data) } });
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onDrop.mock.calls[0][0]).toBe('c1');
    expect(onDrop.mock.calls[0][2]).toEqual(data);
  });

  it('a section, column and widget can each be independently selected', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', {})])])]);
    const { container: cSection } = render(<SectionPageRenderer content={c} edit={hooks({ selected: 's1' })} />);
    expect(cSection.querySelector('[data-id="s1"]')!.className).toContain('lp2-sel');
    cleanup();
    const { container: cCol } = render(<SectionPageRenderer content={c} edit={hooks({ selected: 'c1' })} />);
    expect(cCol.querySelector('[data-id="c1"]')!.className).toContain('lp2-sel');
  });
});
