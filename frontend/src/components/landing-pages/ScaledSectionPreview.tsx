// Thumbnail renderer for the Section-model (v2) template picker -- draws a real page at a fixed
// layout width with SectionPageRenderer and scales it down to fit a box, so a whole template design
// shows as a small preview instead of just a color swatch. Ported in spirit from Zabely's own
// `ScaledPreview` (frontend/src/components/landing/editor/TemplatePreview.tsx), adapted to Aziz
// Bazar's SectionPageRenderer/LpProduct types.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import SectionPageRenderer from './SectionPageRenderer';
import type { SectionPageContent } from './sectionModel';
import type { LpProduct } from './LandingPageRenderer';

/** A stand-in product so a template preview looks finished before a real product is attached. */
export const MOCK_SECTION_PRODUCT: LpProduct = {
  id: 'mock', name_en: 'আপনার পণ্য', slug: '', price: 990, compare_price: 1490, quantity: 1, display_price: 990, effective_price: 990,
};

export function ScaledSectionPreview({ content, layoutWidth = 1000, height, className, style }: {
  content: SectionPageContent; layoutWidth?: number; height: number; className?: string; style?: CSSProperties;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(300);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 300));
    ro.observe(el); setW(el.clientWidth || 300);
    return () => ro.disconnect();
  }, []);
  const k = w / layoutWidth;
  return (
    <div ref={box} className={className} style={{ height, overflow: 'hidden', position: 'relative', pointerEvents: 'none', ...style }} aria-hidden>
      <div style={{ width: layoutWidth, transform: `scale(${k})`, transformOrigin: 'top left' }}>
        <SectionPageRenderer content={content} products={[MOCK_SECTION_PRODUCT]} width={layoutWidth} />
      </div>
    </div>
  );
}
