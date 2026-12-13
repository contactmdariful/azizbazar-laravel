import { FileText, ListChecks } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import DOMPurify from 'dompurify';

function cleanDescription(html: string): string {
  let decoded = html
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  decoded = decoded.replace(/<!--[\s\S]*?-->/g, '');
  decoded = decoded.replace(/<meta[^>]*>/gi, '');
  decoded = decoded.replace(/<\/?section[^>]*>/gi, '');
  return decoded.trim();
}

interface ProductTabsProps {
  description?: string | null;
  specifications?: Array<{ spec_key: string; spec_value: string }>;
}

const SANITIZE_OPTIONS = {
  ALLOWED_TAGS: ['b', 'i', 'u', 'strong', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'ul', 'ol', 'li', 'div', 'span', 'code', 'pre', 'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'section', 'article', 'blockquote', 'figure', 'figcaption', 'sup', 'sub', 'mark', 'del', 'ins', 'dl', 'dt', 'dd'],
  ALLOWED_ATTR: ['class', 'id', 'href', 'target', 'rel', 'src', 'alt', 'width', 'height', 'style', 'colspan', 'rowspan'],
};

/** A titled card used for the product description and specifications. */
const InfoBox = ({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) => (
  <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
    <header className="flex items-center gap-2.5 border-b border-border bg-muted/40 px-4 py-3 sm:px-6 sm:py-4">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary [&_svg]:h-4 [&_svg]:w-4">
        {icon}
      </span>
      <h2 className="text-lg font-bold text-foreground sm:text-xl">{title}</h2>
    </header>
    <div className="px-4 py-4 sm:px-6 sm:py-5">{children}</div>
  </section>
);

/** Product description and specifications, each shown in its own box. */
const ProductTabs = ({ description, specifications = [] }: ProductTabsProps) => {
  const { t } = useLanguage();

  return (
    <div className="space-y-5 md:space-y-6">
      <InfoBox icon={<FileText />} title={t('product.description')}>
        {description ? (
          <div
            className="prose max-w-none product-description"
            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(cleanDescription(description), SANITIZE_OPTIONS) }}
          />
        ) : (
          <p className="text-muted-foreground">No description available</p>
        )}
      </InfoBox>

      {specifications.length > 0 && (
        <InfoBox icon={<ListChecks />} title="Specifications">
          <div className="overflow-hidden rounded-xl border border-border">
            <table className="w-full text-sm sm:text-base">
              <tbody>
                {specifications.map((spec, idx) => (
                  <tr key={idx} className={idx % 2 === 0 ? 'bg-muted/40' : 'bg-background'}>
                    <th
                      scope="row"
                      className="w-2/5 border-b border-border/60 px-3 py-3 text-left align-top font-semibold text-foreground sm:w-1/3 sm:px-4"
                    >
                      {spec.spec_key}
                    </th>
                    <td className="border-b border-border/60 px-3 py-3 align-top text-foreground sm:px-4">
                      {spec.spec_value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </InfoBox>
      )}
    </div>
  );
};

export default ProductTabs;
