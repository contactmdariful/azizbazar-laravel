import { useEffect, useState } from 'react';
import { isImageSizeOk, MAX_IMAGE_SIZE_KB } from "@/lib/file-size";
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { Plus, Save, Trash2, ExternalLink, Upload } from 'lucide-react';
import { ABOUT_ICONS, AboutIcon, AboutPageConfig, useAboutPageConfig, useSaveAboutPageConfig } from '@/hooks/useAboutPage';

const Section = ({ title, toggle, children }: { title: string; toggle?: React.ReactNode; children: React.ReactNode }) => (
  <div className="space-y-3 rounded-lg border border-border p-4">
    <div className="flex items-center justify-between gap-2"><h3 className="font-semibold text-foreground">{title}</h3>{toggle}</div>
    {children}
  </div>
);

const AboutPageTab = () => {
  const { data: cfg, isLoading } = useAboutPageConfig();
  const save = useSaveAboutPageConfig();
  const [f, setF] = useState<AboutPageConfig | null>(null);
  const [uploading, setUploading] = useState(false);
  useEffect(() => { if (cfg) setF(cfg); }, [cfg]);
  if (isLoading || !f) return <Skeleton className="h-96 w-full" />;
  const set = (p: Partial<AboutPageConfig>) => setF({ ...f, ...p });

  const upload = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Choose an image file'); return; }
    if (!isImageSizeOk(file)) return;
    setUploading(true);
    const path = `about/${Date.now()}-${file.name.replace(/[^a-z0-9.]/gi, '_')}`;
    const { error } = await supabase.storage.from('branding').upload(path, file, { upsert: true });
    setUploading(false);
    if (error) { toast.error('Upload failed'); return; }
    set({ hero_image: supabase.storage.from('branding').getPublicUrl(path).data.publicUrl });
  };

  const handleSave = async () => {
    try { await save.mutateAsync(f); toast.success('About page saved'); } catch { toast.error('Failed to save'); }
  };

  const sw = (k: 'show_stats' | 'show_features' | 'show_cta') => (
    <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={f[k]} onCheckedChange={(v) => set({ [k]: v })} />Show</label>
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div><CardTitle>About Page</CardTitle><CardDescription>Everything shown on the public About Us page</CardDescription></div>
        <Button variant="outline" size="sm" asChild><a href="/about-us" target="_blank" rel="noreferrer"><ExternalLink className="w-4 h-4 mr-1" />View page</a></Button>
      </CardHeader>
      <CardContent className="space-y-5">
        <Section title="Top banner">
          <div className="grid md:grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Title</Label><Input value={f.hero_title} onChange={(e) => set({ hero_title: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Subtitle</Label><Input value={f.hero_subtitle} onChange={(e) => set({ hero_subtitle: e.target.value })} /></div>
          </div>
          <Label>Photo (optional)</Label>
          <div className="flex flex-wrap items-center gap-3">
            {f.hero_image && <img src={f.hero_image} alt="" className="h-16 w-24 rounded object-cover border border-border" />}
            <Button variant="outline" size="sm" asChild disabled={uploading}>
              <label className="cursor-pointer"><Upload className="w-4 h-4 mr-1" />{uploading ? 'Uploading...' : 'Upload photo'}<input type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} /></label>
            </Button>
            {f.hero_image && <Button variant="ghost" size="sm" onClick={() => set({ hero_image: '' })}>Remove</Button>}
          </div>
        </Section>

        <Section title="Our story, mission & vision">
          <div className="space-y-1.5"><Label>Heading</Label><Input value={f.story_title} onChange={(e) => set({ story_title: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Story</Label><Textarea rows={5} value={f.story_text} onChange={(e) => set({ story_text: e.target.value })} /></div>
          <div className="grid md:grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Mission</Label><Textarea rows={3} value={f.mission} onChange={(e) => set({ mission: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Vision</Label><Textarea rows={3} value={f.vision} onChange={(e) => set({ vision: e.target.value })} /></div>
          </div>
        </Section>

        <Section title="Numbers" toggle={sw('show_stats')}>
          {f.stats.map((s, i) => (
            <div key={i} className="flex gap-2">
              <Input className="w-36" placeholder="10,000+" value={s.value} onChange={(e) => set({ stats: f.stats.map((x, j) => j === i ? { ...x, value: e.target.value } : x) })} />
              <Input placeholder="Happy customers" value={s.label} onChange={(e) => set({ stats: f.stats.map((x, j) => j === i ? { ...x, label: e.target.value } : x) })} />
              <Button variant="ghost" size="icon" onClick={() => set({ stats: f.stats.filter((_, j) => j !== i) })}><Trash2 className="w-4 h-4" /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => set({ stats: [...f.stats, { value: '', label: '' }] })}><Plus className="w-4 h-4 mr-1" />Add number</Button>
        </Section>

        <Section title="Why choose us" toggle={sw('show_features')}>
          {f.features.map((x, i) => {
            const up = (p: Partial<typeof x>) => set({ features: f.features.map((y, j) => j === i ? { ...y, ...p } : y) });
            return (
              <div key={i} className="grid gap-2 md:grid-cols-[140px_1fr_2fr_auto] items-start">
                <select className="h-10 rounded-md border border-input bg-background px-2 text-sm" value={x.icon} onChange={(e) => up({ icon: e.target.value as AboutIcon })}>
                  {ABOUT_ICONS.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
                </select>
                <Input placeholder="Title" value={x.title} onChange={(e) => up({ title: e.target.value })} />
                <Input placeholder="Short description" value={x.description} onChange={(e) => up({ description: e.target.value })} />
                <Button variant="ghost" size="icon" onClick={() => set({ features: f.features.filter((_, j) => j !== i) })}><Trash2 className="w-4 h-4" /></Button>
              </div>
            );
          })}
          <Button variant="outline" size="sm" onClick={() => set({ features: [...f.features, { icon: 'Star', title: '', description: '' }] })}><Plus className="w-4 h-4 mr-1" />Add item</Button>
        </Section>

        <Section title="Bottom call to action" toggle={sw('show_cta')}>
          <div className="grid md:grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Title</Label><Input value={f.cta_title} onChange={(e) => set({ cta_title: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Text</Label><Input value={f.cta_text} onChange={(e) => set({ cta_text: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Button text</Label><Input value={f.cta_button} onChange={(e) => set({ cta_button: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Button link</Label><Input placeholder="/shop" value={f.cta_link} onChange={(e) => set({ cta_link: e.target.value })} /></div>
          </div>
        </Section>

        <Button onClick={handleSave} disabled={save.isPending}><Save className="w-4 h-4 mr-2" />Save about page</Button>
      </CardContent>
    </Card>
  );
};

export default AboutPageTab;
