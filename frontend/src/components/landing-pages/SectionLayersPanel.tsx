import { Trash2 } from 'lucide-react';
import type { Section } from './sectionModel';
import { WIDGET_LABELS } from './sectionModel';

// A navigable outline of the page's sections/columns/widgets, adapted from the v1 LayersPanel.tsx
// (which outlines a flat Block[] tree) to the Section-model's three fixed levels instead of a
// generic recursive tree. Same practical capability: click a row to select it (which also drives
// the canvas's own selection, via the same `selected` state SectionPageBuilder already tracks),
// see nesting at a glance, delete a row without having to find and click it on the canvas first.
function Row({ id, label, depth, selectedId, onSelect, onRemove }: {
  id: string; label: string; depth: number; selectedId: string | null; onSelect: (id: string) => void; onRemove: (id: string) => void;
}) {
  const isSelected = id === selectedId;
  return (
    <div
      className={`group flex items-center justify-between gap-1 rounded px-1.5 py-1 text-xs ${isSelected ? 'bg-primary/10 font-medium text-primary' : 'hover:bg-muted'}`}
      style={{ paddingLeft: 6 + depth * 14 }}
    >
      <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => onSelect(id)}>
        {label}
      </button>
      <button
        type="button"
        className="invisible rounded p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive group-hover:visible"
        title="মুছে ফেলুন"
        onClick={(e) => { e.stopPropagation(); onRemove(id); }}
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}

export function SectionLayersPanel({ sections, selectedId, onSelect, onRemove }: {
  sections: Section[]; selectedId: string | null; onSelect: (id: string) => void; onRemove: (id: string) => void;
}) {
  if (!sections.length) {
    return <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">এখনো কোনো সেকশন যোগ করা হয়নি। "+ Section" চেপে শুরু করুন।</p>;
  }
  return (
    <div className="space-y-0.5">
      {sections.map((s, si) => (
        <div key={s.id}>
          <Row id={s.id} label={`সেকশন ${si + 1}`} depth={0} selectedId={selectedId} onSelect={onSelect} onRemove={onRemove} />
          {s.columns.map((col, ci) => (
            <div key={col.id}>
              <Row id={col.id} label={s.columns.length > 1 ? `কলাম ${ci + 1}` : 'কলাম'} depth={1} selectedId={selectedId} onSelect={onSelect} onRemove={onRemove} />
              {col.widgets.map((w) => (
                <Row key={w.id} id={w.id} label={WIDGET_LABELS[w.type] || w.type} depth={2} selectedId={selectedId} onSelect={onSelect} onRemove={onRemove} />
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
