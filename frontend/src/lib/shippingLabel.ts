// Builds a self-contained 2in x 2.2in shipping label HTML document.
// The same HTML is used for the on-screen preview and printing so they always match.
import JsBarcode from 'jsbarcode';
import qrcode from 'qrcode-generator';

export interface ShippingLabelData {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: { name: string; quantity: number }[];
  subtotal: number;
  total: number;
  advancePaid?: number;
  consignmentId?: string | null;
  trackingCode?: string | null;
  courierName?: string | null;
  storeName: string;
  storePhone?: string;
  logoUrl?: string | null;
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const money = (v: number) =>
  Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Amount the courier must collect: total minus any advance already paid, never below 0. */
export const codAmount = (total: number, advancePaid = 0) => Math.max(0, Number(total || 0) - Number(advancePaid || 0));

const barcodeSvg = (value: string) => {
  try {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    JsBarcode(svg, value, { format: 'CODE128', width: 2, height: 60, displayValue: false, margin: 0 });
    svg.setAttribute('preserveAspectRatio', 'none');
    return svg.outerHTML;
  } catch {
    return '';
  }
};

const qrSvg = (value: string) => {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    return qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
  } catch {
    return '';
  }
};

export const buildShippingLabelHtml = (d: ShippingLabelData) => {
  const parcel = d.consignmentId || d.trackingCode || d.orderNumber;
  const shown = d.items.slice(0, 2);
  const more = d.items.length - shown.length;
  const cod = codAmount(d.total, d.advancePaid);

  const brand = d.logoUrl
    ? `<img src="${esc(d.logoUrl)}" alt="${esc(d.storeName)}" class="logo"/>`
    : `<div class="brand">${esc(d.storeName)}</div>`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Label - ${esc(d.orderNumber)}</title>
<style>
@page { size: 2in 2.2in; margin: 0; }
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: 2in; height: 2.2in; background: #fff; overflow: hidden; }
body { font-family: Arial, Helvetica, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.label { width: 2in; height: 2.2in; padding: 5pt 6pt 4pt; overflow: hidden; display: flex; flex-direction: column; }
.top { text-align: center; border-bottom: 0.8pt solid #000; padding-bottom: 2pt; }
.brand { font-size: 8.5pt; font-weight: 700; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.logo { max-height: 15pt; max-width: 1.3in; object-fit: contain; display: block; margin: 0 auto; }
.sphone { font-size: 6pt; color: #222; line-height: 1.2; }
.bc { margin-top: 4pt; height: 17pt; }
.bc svg { width: 100%; height: 100%; display: block; }
.mid { display: flex; align-items: center; gap: 5pt; margin-top: 4pt; }
.qr { width: 18pt; height: 18pt; flex-shrink: 0; }
.qr svg { width: 100%; height: 100%; display: block; }
.pid { font-size: 7pt; font-weight: 700; line-height: 1.2; word-break: break-all; }
.cour { display: inline-block; margin-top: 2pt; font-size: 6pt; font-weight: 700; border: 0.8pt solid #000; padding: 0.5pt 3pt; }
.sec { font-size: 5pt; font-weight: 700; color: #555; letter-spacing: .3pt; margin-top: 4pt; }
.name { font-size: 8.5pt; font-weight: 700; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.phone { font-size: 8pt; font-weight: 700; line-height: 1.2; }
.addr { font-size: 6pt; line-height: 1.25; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.items { border-top: 0.6pt dashed #777; margin-top: 2pt; font-size: 6pt; }
.row { display: flex; justify-content: space-between; gap: 4pt; line-height: 1.2; padding-top: 1pt; }
.row span:first-child { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.row span:last-child { white-space: nowrap; }
.sub { border-top: 0.6pt dashed #777; margin-top: 1pt; }
.cod { display: flex; justify-content: space-between; align-items: baseline; border-top: 1pt solid #000; margin-top: auto; padding-top: 1.5pt; font-size: 9pt; font-weight: 700; }
.foot { display: flex; justify-content: space-between; align-items: baseline; border-top: 0.6pt dashed #777; margin-top: 1.5pt; padding-top: 1pt; font-size: 5pt; color: #555; }
.foot b { color: #000; }
</style></head><body><div class="label">
<div class="top">${brand}${d.storePhone ? `<div class="sphone">${esc(d.storePhone)}</div>` : ''}</div>
<div class="bc">${barcodeSvg(parcel)}</div>
<div class="mid"><div class="qr">${qrSvg(parcel)}</div><div><div class="pid">${esc(parcel)}</div>${d.courierName ? `<span class="cour">${esc(d.courierName)}</span>` : ''}</div></div>
<div class="sec">RECIPIENT</div>
<div class="name">${esc(d.customerName)}</div>
<div class="phone">${esc(d.customerPhone)}</div>
<div class="addr">${esc(d.customerAddress)}</div>
<div class="items">
${shown.map((i) => `<div class="row"><span>${esc(i.name)}</span><span>x${i.quantity}</span></div>`).join('')}
${more > 0 ? `<div class="row"><span>+${more} more item${more > 1 ? 's' : ''}</span><span></span></div>` : ''}
<div class="row sub"><span>Subtotal</span><span>${money(d.subtotal)}</span></div>
</div>
<div class="cod"><span>COD</span><span>৳ ${money(cod)}</span></div>
<div class="foot"><span>#${esc(d.orderNumber)}</span>${d.logoUrl ? '' : `<b>${esc(d.storeName)}</b>`}</div>
</div></body></html>`;
};

/** Prints the label via a hidden iframe so the page size stays exactly 2in x 2.2in. */
export const printShippingLabel = (html: string) => {
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow!.document;
  doc.open();
  doc.write(html);
  doc.close();
  const go = () => {
    iframe.contentWindow!.focus();
    iframe.contentWindow!.print();
    setTimeout(() => iframe.remove(), 1000);
  };
  const imgs = Array.from(doc.images);
  if (imgs.length === 0) setTimeout(go, 150);
  else Promise.all(imgs.map((im) => (im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; })))).then(() => setTimeout(go, 100));
};
