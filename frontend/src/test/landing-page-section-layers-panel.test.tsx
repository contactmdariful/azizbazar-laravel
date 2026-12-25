import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SectionLayersPanel } from '@/components/landing-pages/SectionLayersPanel';
import type { Section } from '@/components/landing-pages/sectionModel';

afterEach(cleanup);

function col(id: string, span: number, widgets: any[] = []): any { return { id, span, widgets, style: {} }; }
function widget(id: string, type: string, props: Record<string, any> = {}): any { return { id, type, props, style: {} }; }
function section(id: string, columns: any[]): Section { return { id, columns, style: {}, maxW: 1200, gap: 16 } as any; }

describe('SectionLayersPanel', () => {
  it('shows a placeholder message when there are no sections', () => {
    render(<SectionLayersPanel sections={[]} selectedId={null} onSelect={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByText(/এখনো কোনো সেকশন/)).toBeTruthy();
  });

  it('lists every section, column and widget by name, nested', () => {
    const sections = [section('s1', [col('c1', 6, [widget('w1', 'heading')]), col('c2', 6, [widget('w2', 'text')])])];
    render(<SectionLayersPanel sections={sections} selectedId={null} onSelect={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByText('সেকশন 1')).toBeTruthy();
    expect(screen.getByText('কলাম 1')).toBeTruthy();
    expect(screen.getByText('কলাম 2')).toBeTruthy();
    expect(screen.getByText('Heading')).toBeTruthy();
    expect(screen.getByText('Text')).toBeTruthy();
  });

  it('a single-column section labels its column plainly ("কলাম"), not "কলাম 1"', () => {
    const sections = [section('s1', [col('c1', 12, [])])];
    render(<SectionLayersPanel sections={sections} selectedId={null} onSelect={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByText('কলাম')).toBeTruthy();
    expect(screen.queryByText('কলাম 1')).toBeNull();
  });

  it('clicking a row calls onSelect with that node\'s id', () => {
    const onSelect = vi.fn();
    const sections = [section('s1', [col('c1', 12, [widget('w1', 'button')])])];
    render(<SectionLayersPanel sections={sections} selectedId={null} onSelect={onSelect} onRemove={vi.fn()} />);
    fireEvent.click(screen.getByText('Button'));
    expect(onSelect).toHaveBeenCalledWith('w1');
  });

  it('clicking a row\'s delete icon calls onRemove with that id and does not also select it', () => {
    const onSelect = vi.fn();
    const onRemove = vi.fn();
    const sections = [section('s1', [col('c1', 12, [widget('w1', 'button')])])];
    render(<SectionLayersPanel sections={sections} selectedId={null} onSelect={onSelect} onRemove={onRemove} />);
    const row = screen.getByText('Button').closest('div')!;
    fireEvent.click(row.querySelector('[title="মুছে ফেলুন"]')!);
    expect(onRemove).toHaveBeenCalledWith('w1');
    expect(onSelect).not.toHaveBeenCalled();
  });
});
