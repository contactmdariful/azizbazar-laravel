/** Turns a product description or page (editor HTML, or plain text) into simple blocks a phone can draw natively. */
export type Block = { type: 'p' | 'h' | 'li'; text: string } | { type: 'img'; src: string };

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', bull: '•', taka: '৳' };
export const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, e: string) => {
  if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? all;
  const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

export function blocksOf(source: string | null | undefined): Block[] {
  let html = String(source ?? '').replace(/<!--[\s\S]*?-->|<(script|style)[\s\S]*?<\/\1>/gi, '');
  if (!/<[a-z][^>]*>/i.test(html)) {
    return decode(html).split(/\r?\n+/).map((t) => t.trim()).filter(Boolean).map((text) => ({ type: 'p' as const, text }));
  }
  const out: Block[] = [];
  let type: 'p' | 'h' | 'li' = 'p';
  let text = '';
  const flush = () => {
    const t = decode(text).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
    if (t) out.push({ type, text: t });
    text = ''; type = 'p';
  };
  for (const part of html.replace(/\r?\n/g, ' ').split(/(<[^>]+>)/)) {
    if (!part.startsWith('<')) { text += part; continue; }
    const tag = /^<\s*\/?\s*([a-z0-9]+)/i.exec(part)?.[1]?.toLowerCase();
    const closing = /^<\s*\//.test(part);
    if (tag === 'br') text += '\n';
    else if (tag === 'img') {
      const src = /\ssrc\s*=\s*["']([^"']+)["']/i.exec(part)?.[1];
      if (src) { flush(); out.push({ type: 'img', src: decode(src) }); }
    } else if (tag === 'li') { flush(); if (!closing) type = 'li'; }
    else if (tag && /^h[1-6]$/.test(tag)) { flush(); if (!closing) type = 'h'; }
    else if (tag && /^(p|div|ul|ol|table|tr|blockquote|figure|section)$/.test(tag)) { if (!(type === 'li' && tag === 'p')) flush(); }
    else if (tag === 'td' || tag === 'th') { if (closing) text += '  '; }
  }
  flush();
  return out;
}
