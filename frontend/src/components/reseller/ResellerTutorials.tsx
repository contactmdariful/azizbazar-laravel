import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, ExternalLink, Loader2, PlayCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useResellerTutorials } from '@/hooks/useResellerTutorials';
import { youtubeEmbedUrl, youtubeWatchUrl } from '@/lib/youtube';

const lessonUrl = (id: string) => `/reseller?section=tutorials&lesson=${encodeURIComponent(id)}`;

export default function ResellerTutorials() {
  const { data: lessons = [], isLoading, isError, refetch } = useResellerTutorials();
  const [params] = useSearchParams();
  const lessonId = params.get('lesson');
  const index = lessons.findIndex(row => row.id === lessonId);
  const current = lessons[index];
  const previous = lessons[index - 1];
  const next = lessons[index + 1];

  if (isLoading) return <div role="status" className="flex justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  if (isError) return <div className="space-y-4 py-16 text-center"><p className="text-destructive">Tutorials could not be loaded.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>;
  if (lessonId && !current) return <div className="space-y-4 py-16 text-center"><BookOpen className="mx-auto h-9 w-9 text-muted-foreground" /><h2 className="text-lg font-semibold">Lesson unavailable</h2><Button asChild variant="outline"><Link to="/reseller?section=tutorials"><ArrowLeft />All lessons</Link></Button></div>;

  const list = <ol className="divide-y border-y">
    {lessons.map((lesson, position) => <li key={lesson.id}>
      <Button asChild variant="ghost" className={`h-auto w-full justify-start gap-3 whitespace-normal rounded-none px-2 py-4 text-left ${lesson.id === lessonId ? 'bg-primary/10 text-primary' : ''}`}>
        <Link to={lessonUrl(lesson.id)} aria-current={lesson.id === lessonId ? 'page' : undefined}>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-semibold text-muted-foreground">{String(position + 1).padStart(2, '0')}</span>
          <span className="min-w-0 flex-1 break-words text-sm leading-relaxed">{lesson.title}</span>
          <ChevronRight className="shrink-0 text-muted-foreground" />
        </Link>
      </Button>
    </li>)}
  </ol>;

  if (!current) return <section className="mx-auto max-w-4xl space-y-6">
    <div className="flex items-center gap-3 border-b pb-5"><span className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary"><BookOpen className="h-6 w-6" /></span><div><h2 className="text-xl font-semibold">Reseller tutorials</h2><p className="mt-1 text-sm text-muted-foreground">{lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'}</p></div></div>
    {lessons.length ? list : <div className="py-16 text-center"><PlayCircle className="mx-auto mb-3 h-10 w-10 text-muted-foreground" /><p className="font-medium">No tutorials published yet</p></div>}
  </section>;

  return <section className="space-y-5">
    <Button asChild variant="ghost" className="px-0"><Link to="/reseller?section=tutorials"><ArrowLeft />All lessons</Link></Button>
    <div className="grid min-w-0 gap-8 xl:grid-cols-[minmax(0,1fr)_300px]">
      <article className="min-w-0 space-y-5">
        <div><p className="mb-2 text-xs font-medium uppercase text-muted-foreground">Lesson {index + 1} of {lessons.length}</p><h2 className="break-words text-xl font-semibold leading-relaxed sm:text-2xl">{current.title}</h2></div>
        <div className="aspect-video w-full overflow-hidden rounded-lg bg-muted">
          <iframe key={current.id} src={youtubeEmbedUrl(current.youtube_video_id)} title={current.title} className="h-full w-full border-0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        </div>
        <Button asChild variant="outline"><a href={youtubeWatchUrl(current.youtube_video_id)} target="_blank" rel="noopener noreferrer"><ExternalLink />Open YouTube</a></Button>
        <div className="flex flex-wrap justify-between gap-3 border-t pt-5">
          {previous ? <Button asChild variant="ghost"><Link to={lessonUrl(previous.id)}><ArrowLeft />Previous lesson</Link></Button> : <span />}
          {next && <Button asChild><Link to={lessonUrl(next.id)}>Next lesson<ArrowRight /></Link></Button>}
        </div>
      </article>
      <aside className="min-w-0"><h3 className="mb-4 font-semibold">Lessons</h3>{list}</aside>
    </div>
  </section>;
}