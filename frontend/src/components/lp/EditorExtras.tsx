import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, Check, Loader2, Sparkles, Trash2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { blockSection, lpApi, type AiOp } from '@/lib/lp/azizApi';
import { applyAiOps, describeOps, outlineOf } from '@/lib/lp/aiOps';
import { Textarea } from '@/components/ui/textarea';
import type { AuditItem } from '@/lib/lp/audit';
import type { PageContent, Section } from '@/lib/lp/model';

const when = (iso: string) => new Date(/[zZ]$|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' });

/** Checklist before going live, plus "publish now" or "schedule" (the time is Bangladesh time). */
export function PublishDialog({ open, onClose, items, busy, onPublish }: {
  open: boolean; onClose: () => void; items: AuditItem[]; busy: boolean;
  onPublish: (status: 'published' | 'scheduled', publishAt?: string) => void;
}) {
  const [at, setAt] = useState('');
  const errors = items.filter((i) => i.level === 'error'), warns = items.filter((i) => i.level === 'warn');
  const iso = at ? new Date(`${at}:00+06:00`).toISOString() : '';
  const future = !!iso && new Date(iso).getTime() > Date.now();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Before you publish</DialogTitle></DialogHeader>
        {items.length === 0 ? <p className="flex items-center gap-2 text-sm text-green-700"><Check className="h-4 w-4" />Everything looks good.</p> : (
          <ul className="max-h-64 space-y-1.5 overflow-y-auto text-sm">
            {errors.map((i, n) => <li key={`e${n}`} className="flex gap-2 text-destructive"><XCircle className="mt-0.5 h-4 w-4 flex-none" />{i.text}</li>)}
            {warns.map((i, n) => <li key={`w${n}`} className="flex gap-2 text-amber-700"><AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />{i.text}</li>)}
          </ul>
        )}
        {errors.length > 0 && <p className="text-xs text-muted-foreground">Fix the red items before publishing. You can still save as a draft.</p>}
        <div className="space-y-2 rounded-lg border p-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><CalendarClock className="h-4 w-4" />Or publish later</p>
          <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className="h-9" />
          <p className="text-xs text-muted-foreground">Bangladesh time. The page goes live by itself at that time.</p>
          <Button size="sm" variant="outline" disabled={busy || !future || errors.length > 0} onClick={() => onPublish('scheduled', iso)}>Schedule</Button>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || errors.length > 0} onClick={() => onPublish('published')}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{warns.length ? 'Publish anyway' : 'Publish now'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Earlier saved versions of the page. Restoring puts the old version in the editor, where it can be undone. */
export function HistoryDialog({ open, onClose, pageId, onRestore }: { open: boolean; onClose: () => void; pageId: string; onRestore: (r: { content: PageContent; custom_css: string | null }) => void }) {
  const { data, isLoading } = useQuery({ queryKey: ['landing-revisions', pageId], queryFn: () => lpApi.revisions(pageId), enabled: open, staleTime: 0, gcTime: 0 });
  const restore = useMutation({
    mutationFn: (id: string) => lpApi.revision(id),
    onSuccess: (r) => {
      const tree = r.revision.content?.tree as any;
      if (!tree || tree.v !== 2) { toast.error('This version was made with the old editor and cannot be opened here.'); return; }
      onRestore({ content: tree, custom_css: r.revision.content?.custom_css ?? null });
      toast.success('Old version loaded. Press Save to keep it, or Undo to go back.'); onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Version history</DialogTitle></DialogHeader>
        {isLoading ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : (data?.revisions.length ?? 0) === 0 ? <p className="text-sm text-muted-foreground">No earlier versions yet. A version is kept each time you save a change.</p> : (
          <ul className="max-h-80 space-y-1 overflow-y-auto">
            {data!.revisions.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded border p-2 text-sm">
                <span>{when(r.created_at)}<span className="block text-xs text-muted-foreground">{r.title}{r.status === 'published' ? ' · live' : ''}</span></span>
                <Button size="sm" variant="outline" disabled={restore.isPending} onClick={() => { if (confirm('Load this version into the editor?')) restore.mutate(r.id); }}>Restore</Button>
              </li>))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** "My blocks": sections the team saved to reuse on any page. */
export function BlocksPanel({ selectedSection, onInsert, canSave }: { selectedSection: Section | null; onInsert: (s: Section) => void; canSave: boolean }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['landing-blocks-v2'], queryFn: lpApi.blocks, staleTime: 30_000, enabled: canSave });
  const [name, setName] = useState('');
  const blocks = (data?.blocks || []).map((b) => ({ ...b, section: blockSection(b.blocks) })).filter((b) => b.section);
  const refresh = () => qc.invalidateQueries({ queryKey: ['landing-blocks-v2'] });
  const save = useMutation({ mutationFn: () => lpApi.saveBlock(name.trim(), selectedSection!), onSuccess: () => { refresh(); setName(''); toast.success('Block saved'); }, onError: (e: Error) => toast.error(e.message) });
  const del = useMutation({ mutationFn: lpApi.deleteBlock, onSuccess: refresh, onError: (e: Error) => toast.error(e.message) });
  if (!canSave) return null;
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">My blocks</p>
      {blocks.length === 0 && <p className="mb-2 text-xs text-muted-foreground">Save a section you like, then reuse it on any page.</p>}
      <div className="space-y-1">
        {blocks.map((b) => (
          <div key={b.id} className="flex items-center gap-1">
            <button type="button" className="min-w-0 flex-1 truncate rounded border bg-card px-2 py-1.5 text-left text-xs hover:border-primary" onClick={() => onInsert(b.section!)}>{b.name}</button>
            <button type="button" title="Delete block" className="p-1 text-muted-foreground hover:text-destructive" onClick={() => { if (confirm(`Delete the block “${b.name}”?`)) del.mutate(b.id); }}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>))}
      </div>
      <div className="mt-2 space-y-1">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={selectedSection ? 'Name for the selected section' : 'Select a section first'} className="h-8 text-xs" disabled={!selectedSection} />
        <Button size="sm" variant="outline" className="h-7 w-full text-xs" disabled={!selectedSection || !name.trim() || save.isPending} onClick={() => save.mutate()}>Save selected section as block</Button>
      </div>
    </div>
  );
}

/** The assistant tab: describe a change, look at the suggested edits, then apply them. */
export function AiAssistant({ content, selected, onApply }: { content: PageContent; selected: string | null; onApply: (fn: (c: PageContent) => PageContent) => void }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<{ summary: string; ops: AiOp[] } | null>(null);
  const ask = useMutation({
    mutationFn: () => lpApi.aiAssist({ instruction: text.trim(), outline: outlineOf(content), selected }),
    onSuccess: (r) => setResult({ summary: r.summary, ops: r.ops }),
    onError: (e: Error) => toast.error(e.message),
  });
  const lines = result ? describeOps(content, result.ops) : [];
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Tell the assistant what to change, for example “make the heading smaller on mobile” or “move the offer section up”. You review its edits before they are applied.</p>
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="What should change?" className="text-sm" />
      <Button size="sm" className="w-full" disabled={!text.trim() || ask.isPending} onClick={() => { setResult(null); ask.mutate(); }}>{ask.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1 h-4 w-4" />}Ask the assistant</Button>
      {result && (
        <div className="space-y-2 rounded-lg border bg-muted/40 p-2">
          <p className="text-sm">{result.summary}</p>
          {lines.length > 0 ? <ul className="list-disc space-y-0.5 pl-4 text-xs">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul> : <p className="text-xs text-muted-foreground">No edits suggested.</p>}
          {lines.length > 0 && (
            <div className="flex gap-2">
              <Button size="sm" className="h-7 flex-1" onClick={() => { const n = result.ops.length; onApply((c) => applyAiOps(c, result.ops).content); setResult(null); setText(''); toast.success(`${n} edit${n > 1 ? 's' : ''} applied. Use Undo to go back.`); }}>Apply</Button>
              <Button size="sm" variant="outline" className="h-7 flex-1" onClick={() => setResult(null)}>Discard</Button>
            </div>)}
        </div>)}
    </div>
  );
}

/** Rewrite the selected heading / text / button with the AI. */
export function AiRewrite({ text, onText }: { text: string; onText: (v: string) => void }) {
  const [instr, setInstr] = useState('');
  const run = useMutation({
    mutationFn: (i: string) => lpApi.aiRewrite(text, i),
    onSuccess: (r) => { const t = r.fields?.text; if (t) { onText(t); toast.success('Rewritten. Undo to go back.'); } else toast.error('The AI sent nothing back'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const go = (i: string) => i.trim() && run.mutate(i.trim());
  return (
    <div className="mx-3 mt-2 space-y-1.5 rounded-lg border border-primary/30 bg-primary/5 p-2">
      <p className="flex items-center gap-1 text-xs font-semibold"><Sparkles className="h-3.5 w-3.5" />Rewrite with AI</p>
      <div className="flex flex-wrap gap-1">{[['More attractive', 'আরও আকর্ষণীয় করো'], ['Shorter', 'ছোট করো'], ['Simpler language', 'আরও সহজ ভাষায়']].map(([label, c]) => <button key={c} type="button" disabled={run.isPending} onClick={() => go(c)} className="rounded-full border bg-background px-2 py-0.5 text-[11px] hover:border-primary">{label}</button>)}</div>
      <div className="flex gap-1"><Input value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="Or say what you want" className="h-7 text-xs" onKeyDown={(e) => e.key === 'Enter' && go(instr)} /><Button size="sm" className="h-7" disabled={run.isPending || !instr.trim()} onClick={() => go(instr)}>{run.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Go'}</Button></div>
    </div>
  );
}
