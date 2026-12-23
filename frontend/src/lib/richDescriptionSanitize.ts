import DOMPurify from 'dompurify';

/**
 * Sanitizer for the admin product-description editor (RichTextEditor.tsx),
 * used before saving and whenever HTML enters the editor from an untrusted
 * source (paste, the raw-HTML mode). Mirrors the storefront's own allowlist
 * in ProductTabs.tsx / ProductDetail.tsx (not touched here -- storefront
 * files are out of scope for this pass) so nothing allowed here is ever
 * silently stripped when the description is rendered on the product page.
 */
const ALLOWED_TAGS = [
  'b', 'i', 'u', 'strong', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr',
  'ul', 'ol', 'li', 'div', 'span', 'code', 'pre', 'a', 'img', 'table', 'thead', 'tbody',
  'tr', 'th', 'td', 'blockquote', 'figure', 'figcaption', 'sup', 'sub', 'mark', 'del', 'ins',
  'dl', 'dt', 'dd',
];
const ALLOWED_ATTR = ['class', 'id', 'href', 'target', 'rel', 'src', 'alt', 'width', 'height', 'style', 'colspan', 'rowspan'];

/** Sanitize HTML before it is saved or set as editor content. */
export function sanitizeDescriptionHtml(html: string | null | undefined): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR }) as unknown as string;
}
