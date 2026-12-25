import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LayersPanel } from '@/components/landing-pages/LayersPanel';
import type { Block } from '@/components/landing-pages/types';

// Zabely parity (ধাপ ৩২+ "Layers" tab): a navigable outline of the block tree, including the one
// level of nesting Aziz Bazar's architecture actually has (columns/tabs containers).

afterEach(() => cleanup());

function block(id: string, type: Block['type'], props: any = {}): Block {
  return { id, type, props, style: { base: {} } } as Block;
}

describe('LayersPanel', () => {
  it('shows an empty-state message for a page with no blocks', () => {
    render(<LayersPanel tree={[]} selectedId={null} onSelect={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByText(/এখনো কোনো ব্লক যোগ করা হয়নি/)).toBeInTheDocument();
  });

  it('lists every top-level block by its human-readable label', () => {
    const tree = [block('b1', 'text'), block('b2', 'orderform')];
    render(<LayersPanel tree={tree} selectedId={null} onSelect={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByText('Text')).toBeInTheDocument();
    expect(screen.getByText('Order form (auto)')).toBeInTheDocument();
  });

  it('lists blocks nested inside a columns container, labeled by their column number', () => {
    const tree = [
      block('col1', 'columns', { columns: [{ blocks: [block('nested1', 'text')] }, { blocks: [block('nested2', 'image')] }] }),
    ];
    render(<LayersPanel tree={tree} selectedId={null} onSelect={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByText(/কলাম 1 —/)).toBeInTheDocument();
    expect(screen.getByText(/কলাম 2 —/)).toBeInTheDocument();
  });

  it('calls onSelect with the clicked block id', () => {
    const onSelect = vi.fn();
    const tree = [block('b1', 'text')];
    render(<LayersPanel tree={tree} selectedId={null} onSelect={onSelect} onRemove={vi.fn()} />);
    fireEvent.click(screen.getByText('Text'));
    expect(onSelect).toHaveBeenCalledWith('b1');
  });

  it('calls onRemove with the clicked block id when its delete icon is clicked, without triggering select', () => {
    const onSelect = vi.fn();
    const onRemove = vi.fn();
    const tree = [block('b1', 'text')];
    render(<LayersPanel tree={tree} selectedId={null} onSelect={onSelect} onRemove={onRemove} />);
    fireEvent.click(screen.getByTitle('মুছে ফেলুন'));
    expect(onRemove).toHaveBeenCalledWith('b1');
    expect(onSelect).not.toHaveBeenCalled();
  });
});
