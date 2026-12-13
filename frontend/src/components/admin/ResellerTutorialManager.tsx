import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookOpen, ExternalLink, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useResellerTutorials, type ResellerTutorial } from '@/hooks/useResellerTutorials';
import { parseYouTubeVideoId, youtubeWatchUrl } from '@/lib/youtube';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';
import { toast } from 'sonner';

const emptyForm = { title: '', url: '', order: '1', published: true };

export default function ResellerTutorialManager() {
  const { data: lessons = [], isLoading, isError, refetch } = useResellerTutorials(true);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ResellerTutorial | null>(null);
  const [removing, setRemoving] = useState<ResellerTutorial | null>(null);
  const [form, setForm] = useState(emptyForm);
  const videoId = parseYouTubeVideoId(form.url);
  const valid = form.title.trim().length > 0 && videoId !== null && Number.isInteger(Number(form.order)) && Number(form.order) >= 0;
  const refresh = () => qc.invalidateQueries({ queryKey: ['reseller-tutorials'] });

  const save = useMutation({
    mutationFn: async () => {
      if (!valid || !videoId) throw new Error('Enter a title, valid YouTube link and lesson order.');
      const payload = { title: form.title.trim(), youtube_video_id: videoId, sort_order: Number(form.order), is_published: form.published };
      const query = editing ? supabase.from('reseller_tutorials').update(payload).eq('id', editing.id) : supabase.from('reseller_tutorials').insert(payload);
      const { error } = await query.select('id').single();
      if (error) throw error;
    },
    onSuccess: () => { void refresh(); setOpen(false); toast.success(form.published ? 'Tutorial published' : 'Draft saved'); },
    onError: (error: Error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('reseller_tutorials').delete().eq('id', id).select('id').single();
      if (error) throw error;
    },
    onSuccess: () => { void refresh(); setRemoving(null); toast.success('Tutorial removed'); },
    onError: (error: Error) => toast.error(error.message),
  });
  const edit = (lesson?: ResellerTutorial) => {
    setEditing(lesson || null);
    setForm(lesson ? { title: lesson.title, url: youtubeWatchUrl(lesson.youtube_video_id), order: String(lesson.sort_order), published: lesson.is_published } : { ...emptyForm, order: String(lessons.reduce((max, row) => Math.max(max, row.sort_order), 0) + 1) });
    setOpen(true);
  };

  return <section className="min-w-0 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
      <p className="text-sm text-muted-foreground">{lessons.length} lessons · {lessons.filter(row => row.is_published).length} published</p>
      <Button onClick={() => edit()}><Plus />Add tutorial</Button>
    </div>
    {isLoading ? <div role="status" className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : isError ? <div className="space-y-3 py-10 text-center"><p className="text-destructive">Tutorials could not be loaded.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div> : lessons.length === 0 ? <div className="py-16 text-center"><BookOpen className="mx-auto mb-3 h-9 w-9 text-muted-foreground" /><p className="font-medium">No tutorials yet</p></div> : <ol className="divide-y border-y">
      {lessons.map(lesson => <li key={lesson.id} className="flex flex-wrap items-center gap-3 py-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-sm font-semibold text-primary">{lesson.sort_order}</span>
        <div className="min-w-0 flex-1"><p className="break-words font-medium">{lesson.title}</p><Badge className="mt-1" variant={lesson.is_published ? 'secondary' : 'outline'}>{lesson.is_published ? 'Published' : 'Draft'}</Badge></div>
        <div className="flex shrink-0 gap-1">
          <Button asChild size="icon" variant="ghost" title="Open YouTube"><a href={youtubeWatchUrl(lesson.youtube_video_id)} target="_blank" rel="noopener noreferrer" aria-label={`Open YouTube for ${lesson.title}`}><ExternalLink /></a></Button>
          <Button size="icon" variant="ghost" title="Edit tutorial" aria-label={`Edit ${lesson.title}`} onClick={() => edit(lesson)}><Pencil /></Button>
          <Button size="icon" variant="ghost" title="Delete tutorial" aria-label={`Delete ${lesson.title}`} onClick={() => setRemoving(lesson)}><Trash2 className="text-destructive" /></Button>
        </div>
      </li>)}
    </ol>}
    <Dialog open={open} onOpenChange={value => { if (!save.isPending) setOpen(value); }}>
      <DialogContent aria-describedby={undefined} className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
        <DialogHeader><DialogTitle>{editing ? 'Edit tutorial' : 'Add tutorial'}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (!save.isPending) save.mutate(); }}>
          <div className="space-y-2"><Label htmlFor="tutorial-title">Lesson title</Label><Input id="tutorial-title" maxLength={160} required value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} /></div>
          <div className="space-y-2"><Label htmlFor="tutorial-url">YouTube link</Label><Input id="tutorial-url" type="url" required placeholder="https://www.youtube.com/watch?v=…" value={form.url} aria-invalid={Boolean(form.url && !videoId)} onChange={event => setForm({ ...form, url: event.target.value })} />{form.url && !videoId && <p className="text-xs text-destructive">Enter a valid YouTube video link.</p>}</div>
          <div className="space-y-2"><Label htmlFor="tutorial-order">Lesson order</Label><Input id="tutorial-order" type="number" min={0} step={1} required value={form.order} onChange={event => setForm({ ...form, order: event.target.value })} /></div>
          <div className="flex items-center gap-2"><Checkbox id="tutorial-published" checked={form.published} onCheckedChange={value => setForm({ ...form, published: value === true })} /><Label htmlFor="tutorial-published">Published</Label></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={save.isPending} onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={!valid || save.isPending}>{save.isPending && <Loader2 className="animate-spin" />}{form.published ? 'Publish tutorial' : 'Save draft'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
    <AlertDialog open={Boolean(removing)} onOpenChange={value => { if (!value && !remove.isPending) setRemoving(null); }}>
      <AlertDialogContent className="w-[calc(100%-2rem)] rounded-lg"><AlertDialogHeader><AlertDialogTitle>Delete tutorial?</AlertDialogTitle><AlertDialogDescription>“{removing?.title}” will be removed from the lesson list.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel><AlertDialogAction disabled={remove.isPending} onClick={event => { event.preventDefault(); if (removing) remove.mutate(removing.id); }}>{remove.isPending ? 'Deleting…' : 'Delete tutorial'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </section>;
}