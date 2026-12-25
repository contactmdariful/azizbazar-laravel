import { Button } from '@/components/ui/button';
import { Trash2 } from 'lucide-react';
import { Block, BLOCK_LABELS } from './types';

// Zabely parity (ধাপ ৩২+ "Layers" tab): a navigable outline of the page's blocks, mirroring the
// practical capability of Zabely's own Layers tab (click a row to select/scroll to it, see nesting
// at a glance) without copying its exact Section/12-column visual model, which doesn't exist in
// Aziz Bazar's architecture -- here a top-level entry is just a block, and the only nesting is a
// 'columns' block's columns or a 'tabs' block's tabs (see CONTAINER_TYPES in types.ts).

function Row({
  block, depth, selectedId, onSelect, onRemove, label,
}: {
  block: Block; depth: number; selectedId: string | null; onSelect: (id: string) => void; onRemove: (id: string) => void; label?: string;
}) {
  const isSelected = block.id === selectedId;
  return (
    <div>
      <div
        className={`group flex items-center justify-between gap-1 rounded px-1.5 py-1 text-xs ${isSelected ? 'bg-primary/10 font-medium text-primary' : 'hover:bg-muted'}`}
        style={{ paddingLeft: 6 + depth * 14 }}
      >
        <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => onSelect(block.id)} title={BLOCK_LABELS[block.type] || block.type}>
          {label ? <span className="text-muted-foreground">{label} — </span> : null}
          {BLOCK_LABELS[block.type] || block.type}
        </button>
        <button
          type="button"
          className="invisible rounded p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive group-hover:visible"
          title="মুছে ফেলুন"
          onClick={(e) => { e.stopPropagation(); onRemove(block.id); }}
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
      {block.type === 'columns' && (block.props.columns || []).map((c: { blocks?: Block[] }, i: number) => (
        <div key={i}>
          {(c.blocks || []).map((child) => (
            <Row key={child.id} block={child} depth={depth + 1} selectedId={selectedId} onSelect={onSelect} onRemove={onRemove} label={`কলাম ${i + 1}`} />
          ))}
        </div>
      ))}
      {block.type === 'tabs' && (block.props.tabs || []).map((t: { title?: string; blocks?: Block[] }, i: number) => (
        <div key={i}>
          {(t.blocks || []).map((child) => (
            <Row key={child.id} block={child} depth={depth + 1} selectedId={selectedId} onSelect={onSelect} onRemove={onRemove} label={t.title || `ট্যাব ${i + 1}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function LayersPanel({
  tree, selectedId, onSelect, onRemove,
}: {
  tree: Block[]; selectedId: string | null; onSelect: (id: string) => void; onRemove: (id: string) => void;
}) {
  if (!tree.length) {
    return <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">এখনো কোনো ব্লক যোগ করা হয়নি। "Add" ট্যাবে গিয়ে ব্লক যোগ করুন।</p>;
  }
  return (
    <div className="space-y-0.5">
      {tree.map((b) => (
        <Row key={b.id} block={b} depth={0} selectedId={selectedId} onSelect={onSelect} onRemove={onRemove} />
      ))}
    </div>
  );
}
