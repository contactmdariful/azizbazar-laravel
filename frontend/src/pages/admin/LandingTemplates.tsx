import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import { TemplatePreviewModal, type LpTemplate } from '@/components/landing-pages/LandingPageTemplatePicker';

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

/**
 * A dedicated, directly-clickable "Templates" page under Landing Pages — matching Zabely's
 * admin nav, which lists Templates as its own sidebar item rather than only surfacing it inside
 * the "New Page" creation flow. Picking a template here does the same thing picking it mid-create
 * does (a deep-copied, fully editable page via `create_from_template`), then opens straight into
 * the real builder.
 */
export default function AdminLandingTemplates() {
  const nav = useNavigate();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<LpTemplate | null>(null);
  const { data, isLoading, error } = useQuery<{ templates: LpTemplate[] }>({
    queryKey: ['landing-page-templates'],
    queryFn: () => fn('templates_list'),
  });

  const use = async (t: LpTemplate) => {
    setBusyId(t.id);
    try {
      const r = await fn('create_from_template', { template_id: t.id, title: t.name });
      nav(`/admin/landing-pages?edit=${r.page.id}`);
    } catch (e: any) {
      alert(e?.message || 'টেমপ্লেট থেকে পেজ তৈরি করা যায়নি');
      setBusyId(null);
    }
  };

  return (
    <AdminLayout>
      <AdminPageHeader
        title="Landing page templates"
        description="একটি টেমপ্লেট বেছে নিন — তৈরির পর বিল্ডারে প্রতিটি সেকশন সম্পূর্ণ এডিট করা যাবে।"
      />
      {isLoading ? (
        <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          টেমপ্লেট লোড করা যায়নি: {(error as Error).message}
        </p>
      ) : !data?.templates?.length ? (
        <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">এখনো কোনো টেমপ্লেট নেই।</p>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {data.templates.map((t) => (
            <div key={t.id} className="overflow-hidden rounded-xl border bg-card">
              <div
                className="flex h-28 w-full flex-col items-start justify-center gap-0.5 overflow-hidden px-3 py-2"
                style={{ background: t.preview?.background || t.swatch_color, color: t.preview?.color || '#fff' }}
              >
                {t.preview?.eyebrow && (
                  <span className="text-[9px] font-semibold uppercase tracking-wide opacity-80">{t.preview.eyebrow}</span>
                )}
                <span className="line-clamp-2 text-xs font-bold leading-tight">{t.preview?.heading || t.name}</span>
                {t.preview?.subheading && (
                  <span className="line-clamp-1 text-[10px] opacity-85">{t.preview.subheading}</span>
                )}
              </div>
              <div className="space-y-2 p-3">
                <div>
                  <p className="text-sm font-semibold leading-tight">{t.name}</p>
                  <p className="text-xs text-muted-foreground">{t.category}</p>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 flex-1"
                    onClick={() => setPreviewing(t)}
                  >
                    Preview
                  </Button>
                  <Button
                    size="sm"
                    className="h-8 flex-1"
                    disabled={busyId === t.id}
                    onClick={() => use(t)}
                  >
                    {busyId === t.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'ব্যবহার করুন'}
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {previewing && (
        <TemplatePreviewModal
          template={previewing}
          onClose={() => setPreviewing(null)}
          onUse={(t) => {
            setPreviewing(null);
            use(t);
          }}
        />
      )}
    </AdminLayout>
  );
}
