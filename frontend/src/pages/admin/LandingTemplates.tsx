import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { SectionTemplatePicker } from '@/components/landing-pages/SectionTemplatePicker';
import type { SectionPageContent } from '@/components/landing-pages/sectionModel';

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

/**
 * The "Templates" sidebar item under Landing Pages. Used to list the old v1 template catalog
 * (templates_list / create_from_template); since that catalog has been retired (its rows were
 * deleted — see the delete_landing_page_templates_v1 migration), this now shows the same
 * Zabely-cloned Section-model catalog as the "নতুন পেজ" creation flow (SectionTemplatePicker),
 * so clicking "Templates" is never a dead, empty page again. Picking a template here creates the
 * page the same way the main list's "নতুন পেজ" button does, then opens straight into the builder.
 */
export default function AdminLandingTemplates() {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);

  const onPick = async (content: SectionPageContent, title: string, productId?: string) => {
    setBusy(true);
    try {
      const r = await fn('create', { title, mode: 'builder2', tree: content });
      if (productId) {
        try { await fn('set_products', { id: r.page.id, products: [{ product_id: productId, quantity: 1 }] }); } catch { /* non-fatal */ }
      }
      nav(`/admin/landing-pages?edit=${r.page.id}`);
    } catch (e: any) {
      alert(e?.message || 'পেজ তৈরি করা যায়নি');
      setBusy(false);
    }
  };

  return (
    <AdminLayout>
      <AdminPageHeader
        title="Landing page templates"
        description="একটি টেমপ্লেট বেছে নিন — তৈরির পর বিল্ডারে প্রতিটি সেকশন সম্পূর্ণ এডিট করা যাবে।"
      />
      <SectionTemplatePicker onPick={onPick} busy={busy} />
    </AdminLayout>
  );
}
