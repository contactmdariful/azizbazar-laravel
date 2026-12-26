import { supabase } from '@/integrations/supabase/client';
import { functionError } from '@/lib/functionError';
import type { PageContent, Section } from './model';

/** Aziz Bazar's landing-pages / landing-ai actions, called the same way Zabely's editor calls its own API. */
async function call<T = any>(fn: 'landing-pages' | 'landing-ai', body: Record<string, unknown>): Promise<T> {
  const { data, error } = await (supabase as any).functions.invoke(fn, { body });
  if (error) throw await functionError(error);
  if (data?.error) throw new Error(data.error);
  return data as T;
}

export interface AzizPage {
  id: string; slug: string; title: string; status: 'draft' | 'published'; mode: string; tree: any;
  seo_title: string | null; seo_description: string | null; og_image: string | null; noindex: boolean | number;
  combo_price: number | string | null; owner_type: string; custom_css?: string | null;
}
export interface AzizPageProduct { id: string; name_en: string; price: number | string; quantity: number; display_price: number | string | null }
export interface LinkedProduct { product_id: string; name_en: string; price: number; quantity: number; display_price: number | null }

export const lpApi = {
  get: (id: string) => call<{ page: AzizPage; products: AzizPageProduct[] }>('landing-pages', { action: 'get', id }),
  update: (body: Record<string, unknown>) => call<{ page: AzizPage }>('landing-pages', { action: 'update', ...body }),
  setProducts: (id: string, products: LinkedProduct[]) => call('landing-pages', {
    action: 'set_products', id,
    products: products.map((p, i) => ({ product_id: p.product_id, quantity: p.quantity, display_price: p.display_price, sort_order: i })),
  }),
  publish: (id: string) => call<{ page: AzizPage }>('landing-pages', { action: 'publish', id }),
  unpublish: (id: string) => call<{ page: AzizPage }>('landing-pages', { action: 'unpublish', id }),
  revisions: (id: string) => call<{ revisions: { id: string; title: string; status: string; created_at: string }[] }>('landing-pages', { action: 'revisions', id }),
  revision: (id: string) => call<{ revision: { id: string; title: string; content: { tree?: PageContent; custom_css?: string | null } } }>('landing-pages', { action: 'revision', id }),
  blocks: () => call<{ blocks: { id: string; name: string; blocks: any; created_at: string }[] }>('landing-pages', { action: 'blocks_list' }),
  saveBlock: (name: string, section: Section) => call('landing-pages', { action: 'block_save', name, blocks: { v: 2, section } }),
  deleteBlock: (id: string) => call('landing-pages', { action: 'block_delete', id }),
  aiStatus: () => call<{ status: { enabled?: boolean; configured?: boolean } }>('landing-ai', { action: 'status' }),
  aiRewrite: (text: string, instruction: string) => call<{ fields?: { text?: string } }>('landing-ai', { action: 'rewrite', fields: { text }, instruction }),
};

/** A saved block holds a v2 section ({ v: 2, section }); older saved blocks from the old block editor are skipped. */
export const blockSection = (b: any): Section | null => (b && b.v === 2 && b.section && Array.isArray(b.section.columns) ? b.section : null);
