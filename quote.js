// AuraFit quotation: PDF laid out like the AuraFit quotation generator (A4, Inter, logo, QR, watermark),
// plus a plain-text version used only if the PDF cannot be sent.
const zlib = require('zlib');
const A = require('./pdfassets');
const company = require('./company.json');

const inr = (n) => '\u20B9' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n) => Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const IST = { timeZone: 'Asia/Kolkata' };
const dmy = (d) => d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', ...IST }).replace(/\//g, '.');
const SHOW_MRP = String(process.env.SHOW_MRP || '').toLowerCase() === 'true'; // default: MRP and discount stay hidden from customers

function newQuoteMeta() {
  const now = new Date();
  const year = now.toLocaleDateString('en-CA', IST).slice(0, 4);
  // 7000-9999 keeps WhatsApp quotations apart from the numbers issued by the quotation generator
  const seq = String(7000 + Math.floor(Math.random() * 3000));
  const valid = new Date(now.getTime() + (company.quote_validity_days || 30) * 86400000);
  return { number: `AFT/QT/${year}/${seq}`, date: dmy(now), valid_until: dmy(valid) };
}

function inWords(amount) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (n) => (n < 20 ? a[n] : b[Math.floor(n / 10)] + (n % 10 ? ' ' + a[n % 10] : ''));
  const three = (n) => (n >= 100 ? a[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + two(n % 100) : '') : two(n));
  let r = Math.floor(amount);
  const paise = Math.round((amount - r) * 100);
  const parts = [];
  const crore = Math.floor(r / 1e7); r %= 1e7;
  const lakh = Math.floor(r / 1e5); r %= 1e5;
  const th = Math.floor(r / 1e3); r %= 1e3;
  if (crore) parts.push(three(crore) + ' Crore');
  if (lakh) parts.push(two(lakh) + ' Lakh');
  if (th) parts.push(two(th) + ' Thousand');
  if (r) parts.push(three(r));
  return 'Rupees ' + (parts.join(' ') || 'Zero') + (paise ? ' and ' + two(paise) + ' Paise' : '') + ' Only';
}

const fmtPhone = (p) => {
  const d = String(p || '').replace(/\D/g, '');
  if (d.length === 10) return '+91 ' + d.slice(0, 5) + ' ' + d.slice(5);
  if (d.length === 12 && d.startsWith('91')) return '+91 ' + d.slice(2, 7) + ' ' + d.slice(7);
  return p || '';
};
const shortPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 12 && d.startsWith('91') ? d.slice(2) : d; };

// ---------- WhatsApp text version (fallback only). Prices shown are the customer's prices; MRP is never shown. ----------
function quoteText(q, meta, cust) {
  const L = [];
  L.push('QUOTATION - AuraFit Technologies');
  L.push(`No: ${meta.number}`);
  L.push(`Date: ${meta.date} | Valid till: ${meta.valid_until}`);
  L.push('');
  L.push(`Customer: *${cust.name || 'Customer'}*${cust.city ? ', ' + cust.city : ''}`);
  L.push('');
  q.lines.forEach((l, i) => {
    L.push(`${i + 1}. *${l.model_label}* ${l.product}`);
    L.push(`   ${l.description}`);
    L.push(`   ${l.qty} x ${inr(l.rate)} = ${inr(l.amount)}`);
  });
  L.push('');
  L.push(`Grand Total: ${inr(q.grand_total)}`);
  L.push('');
  company.terms.forEach((t) => L.push('\u2022 ' + t));
  L.push('');
  L.push(`${company.website} | +91 ${company.phone}`);
  return L.join('\n');
}

// ================= minimal PDF engine with embedded TrueType fonts =================
class TTF {
  constructor(b64) {
    const b = (this.b = Buffer.from(b64, 'base64'));
    const n = b.readUInt16BE(4); this.t = {};
    for (let i = 0; i < n; i++) this.t[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = { off: b.readUInt32BE(20 + i * 16), len: b.readUInt32BE(24 + i * 16) };
    const h = this.t.head.off;
    this.upem = b.readUInt16BE(h + 18);
    this.bbox = [b.readInt16BE(h + 36), b.readInt16BE(h + 38), b.readInt16BE(h + 40), b.readInt16BE(h + 42)];
    const hh = this.t.hhea.off;
    this.asc = b.readInt16BE(hh + 4); this.desc = -b.readInt16BE(hh + 6); this.nh = b.readUInt16BE(hh + 34);
    this.k = (this.asc - this.desc) / 2 / this.upem; // baseline offset from the centre of the line, per unit of font size
    this.cap = Math.round(0.727 * this.upem);
    // cmap, format 4 (BMP)
    const cm = this.t.cmap.off; const nt = b.readUInt16BE(cm + 2); let sub = -1;
    for (let i = 0; i < nt; i++) {
      const pid = b.readUInt16BE(cm + 4 + i * 8), eid = b.readUInt16BE(cm + 6 + i * 8), o = cm + b.readUInt32BE(cm + 8 + i * 8);
      if (b.readUInt16BE(o) === 4 && ((pid === 3 && eid === 1) || pid === 0)) { sub = o; break; }
    }
    if (sub < 0) throw new Error('font cmap not supported');
    this.sub = sub; this.seg = b.readUInt16BE(sub + 6) / 2; this.cache = new Map();
  }
  gid(code) {
    if (this.cache.has(code)) return this.cache.get(code);
    const b = this.b, s = this.sub, sc = this.seg; let g = 0;
    for (let i = 0; i < sc; i++) {
      if (code <= b.readUInt16BE(s + 14 + 2 * i)) {
        const start = b.readUInt16BE(s + 16 + sc * 2 + 2 * i);
        if (code < start) break;
        const delta = b.readUInt16BE(s + 16 + sc * 4 + 2 * i), roAddr = s + 16 + sc * 6 + 2 * i, ro = b.readUInt16BE(roAddr);
        if (ro === 0) g = (code + delta) & 0xffff;
        else { const v = b.readUInt16BE(roAddr + ro + 2 * (code - start)); g = v ? (v + delta) & 0xffff : 0; }
        break;
      }
    }
    this.cache.set(code, g); return g;
  }
  adv(g) { const i = Math.min(g, this.nh - 1); return this.b.readUInt16BE(this.t.hmtx.off + 4 * i) / this.upem; }
}

const FONT_KEYS = ['regular', 'medium', 'semibold', 'bold'];
const FONTS = {}; for (const k of FONT_KEYS) FONTS[k] = new TTF(A.fonts[k]);
const PT = 0.75; // CSS px -> PDF points
const PW = 793.7, PH = 1122.5;

const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((v) => +v.toFixed(3)).join(' '); };
const f2 = (n) => (+n).toFixed(2);

class Doc {
  constructor() { this.pages = []; this.used = {}; this.cur = null; for (const k of FONT_KEYS) this.used[k] = new Map(); }
  newPage() { this.cur = []; this.pages.push(this.cur); }
  rect(x, y, w, h, color) { this.cur.push(`${rgb(color)} rg ${f2(x * PT)} ${f2((PH - y - h) * PT)} ${f2(w * PT)} ${f2(h * PT)} re f`); }
  circle(cx, cy, r, color) {
    const k = 0.5523 * r, X = (v) => f2(v * PT), Y = (v) => f2((PH - v) * PT);
    this.cur.push(`${rgb(color)} rg ${X(cx + r)} ${Y(cy)} m ${X(cx + r)} ${Y(cy - k)} ${X(cx + k)} ${Y(cy - r)} ${X(cx)} ${Y(cy - r)} c ` +
      `${X(cx - k)} ${Y(cy - r)} ${X(cx - r)} ${Y(cy - k)} ${X(cx - r)} ${Y(cy)} c ${X(cx - r)} ${Y(cy + k)} ${X(cx - k)} ${Y(cy + r)} ${X(cx)} ${Y(cy + r)} c ` +
      `${X(cx + k)} ${Y(cy + r)} ${X(cx + r)} ${Y(cy + k)} ${X(cx + r)} ${Y(cy)} c f`);
  }
  image(name, x, y, w, h) { this.cur.push(`q ${f2(w * PT)} 0 0 ${f2(h * PT)} ${f2(x * PT)} ${f2((PH - y - h) * PT)} cm /${name} Do Q`); }
  width(str, o) {
    const f = FONTS[o.font || 'regular']; let w = 0;
    for (const ch of String(str)) w += f.adv(f.gid(ch.codePointAt(0))) * o.size + (o.ls || 0);
    return w;
  }
  // baseline y in px; align: left | right | center (right/center ignore trailing letter-spacing)
  text(str, x, y, o) {
    const key = o.font || 'regular', f = FONTS[key], size = o.size, ls = o.ls || 0;
    let hex = '';
    for (const ch of String(str)) {
      const g = f.gid(ch.codePointAt(0)); if (!g && ch !== ' ') continue;
      hex += g.toString(16).padStart(4, '0'); this.used[key].set(g, Math.round(f.adv(g) * 1000));
    }
    if (!hex) return;
    let w = this.width(str, o) - ls;
    let px = x; if (o.align === 'right') px = x - w; else if (o.align === 'center') px = x - w / 2;
    const skew = o.italic ? 0.21 : 0;
    this.cur.push(`BT ${rgb(o.color || '#222222')} rg /${key} ${f2(size * PT)} Tf ${f2(ls * PT)} Tc 1 0 ${skew} 1 ${f2(px * PT)} ${f2((PH - y) * PT)} Tm <${hex}> Tj ET`);
  }
  build() {
    const objs = []; const add = (b) => { objs.push(Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1')); return objs.length; };
    const stream = (dict, data, compress = true) => {
      const body = compress ? zlib.deflateSync(data) : data;
      return Buffer.concat([Buffer.from(`<< ${dict}${compress ? ' /Filter /FlateDecode' : ''} /Length ${body.length} >>\nstream\n`, 'latin1'), body, Buffer.from('\nendstream', 'latin1')]);
    };
    add(''); add(''); // 1 catalog, 2 pages (filled below)
    const fontRes = [];
    for (const k of FONT_KEYS) {
      const f = FONTS[k], used = [...this.used[k].entries()].sort((a, b) => a[0] - b[0]);
      if (!used.length) continue;
      const ff = add(stream(`/Length1 ${f.b.length}`, f.b));
      const name = 'AFInter-' + k;
      const fd = add(`<< /Type /FontDescriptor /FontName /${name} /Flags 32 /FontBBox [${f.bbox.map((v) => Math.round(v * 1000 / f.upem)).join(' ')}] /ItalicAngle 0 /Ascent ${Math.round(f.asc * 1000 / f.upem)} /Descent -${Math.round(f.desc * 1000 / f.upem)} /CapHeight 727 /StemV 90 /FontFile2 ${ff} 0 R >>`);
      const w = used.map(([g, v]) => `${g} [${v}]`).join(' ');
      const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${fd} 0 R /DW 600 /W [${w}] /CIDToGIDMap /Identity >>`);
      const t0 = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] >>`);
      fontRes.push(`/${k} ${t0} 0 R`);
    }
    const img = (name, dict, data, compress) => { const id = add(stream(dict, data, compress)); return `/${name} ${id} 0 R`; };
    const xobj = [
      img('logo', `/Type /XObject /Subtype /Image /Width ${A.logo.w} /Height ${A.logo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, Buffer.from(A.logo.jpg, 'base64'), false),
      img('mark', `/Type /XObject /Subtype /Image /Width ${A.mark.w} /Height ${A.mark.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, Buffer.from(A.mark.jpg, 'base64'), false),
      img('qr', `/Type /XObject /Subtype /Image /Width ${A.qr.w} /Height ${A.qr.h} /ColorSpace /DeviceGray /BitsPerComponent 8`, zlib.inflateSync(Buffer.from(A.qr.z, 'base64')), true),
      ...Object.entries(A.icons).map(([n, b]) => img('ic_' + n, `/Type /XObject /Subtype /Image /Width 120 /Height 120 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, Buffer.from(b, 'base64'), false)),
    ];
    const res = `<< /Font << ${fontRes.join(' ')} >> /XObject << ${xobj.join(' ')} >> >>`;
    const kids = [];
    for (const ops of this.pages) {
      const c = add(stream('', Buffer.from(ops.join('\n'), 'latin1')));
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f2(PW * PT)} ${f2(PH * PT)}] /Resources ${res} /Contents ${c} 0 R >>`) + ' 0 R');
    }
    objs[0] = Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1');
    objs[1] = Buffer.from(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`, 'latin1');
    const parts = [Buffer.from('%PDF-1.5\n%\xE2\xE3\xCF\xD3\n', 'latin1')]; const offs = []; let pos = parts[0].length;
    objs.forEach((o, i) => { const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), o, Buffer.from('\nendobj\n', 'latin1')]); offs.push(pos); pos += b.length; parts.push(b); });
    let x = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    x += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF`;
    parts.push(Buffer.from(x, 'latin1'));
    return Buffer.concat(parts);
  }
}

// ================= the quotation page (CSS px, same numbers as the generator's stylesheet) =================
const INK = '#0a0a0a', LINE = '#e4e4e4';
const CW = PW - 62, X0 = 31;
const LH = 12.83; // normal line height of Inter at 10.6px

function wrapText(doc, text, width, o) {
  const out = []; let cur = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const t = cur ? cur + ' ' + word : word;
    if (doc.width(t, o) <= width || !cur) cur = t; else { out.push(cur); cur = word; }
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}
const asciiName = (s) => String(s || '').replace(/[^\x20-\x7E\u2013\u2014\u2022\u20B9]/g, '').replace(/\s+/g, ' ').trim();

function quotePdf(q, meta, cust, opts = {}) {
  const showMrp = opts.showMrp != null ? opts.showMrp : SHOW_MRP;
  const doc = new Doc();
  const widths = showMrp ? [4.8, 16.6, 7.7, 29.6, 6.4, 8.8, 5.9, 9.4, 10.8] : [5.6, 20, 9.5, 36.5, 7.4, 0, 0, 10.5, 10.5];
  const TW = CW + 24, TX = X0 - 12;
  const colX = []; let acc = TX; widths.forEach((p) => { colX.push(acc); acc += TW * p / 100; }); colX.push(acc);
  const cols = widths.map((p, i) => ({ i, w: TW * p / 100, x: colX[i] })).filter((c) => c.w > 0);
  const HEAD = ['SR.\nNO.', 'PRODUCT', 'MODEL', 'DESCRIPTION / SPECIFICATION', 'QTY.', 'MRP PER\nPIECE (\u20B9)', 'DISC.\n(%)', 'RATE PER\nPIECE (\u20B9)', 'AMOUNT (\u20B9)'];
  const CENTER = [0, 2, 4, 5, 6, 7, 8];
  const rows = q.lines.map((l, i) => ({
    sr: String(i + 1), product: asciiName(l.product).toUpperCase(), model: l.model_label, desc: asciiName(l.description), qty: String(l.qty),
    mrp: '\u20B9' + num(l.mrp), disc: l.discount_pct + '%', rate: '\u20B9' + num(l.rate), amount: '\u20B9' + num(l.amount),
  }));
  const body = { font: 'regular', size: 10.6 };
  const cellLines = (r, c) => {
    if (c.i === 1) return wrapText(doc, r.product, c.w - 12, { font: 'bold', size: 10.6 });
    if (c.i === 3) return wrapText(doc, r.desc, c.w - 12, body);
    return [[r.sr, null, r.model, null, r.qty, r.mrp, r.disc, r.rate, r.amount][c.i]];
  };
  rows.forEach((r) => { r.h = Math.max(33.5, 6 + LH * Math.max(...cols.map((c) => cellLines(r, c).length))); });

  const totalQty = q.lines.reduce((s, l) => s + l.qty, 0);
  const sumRows = showMrp
    ? [['Total Quantity', String(totalQty)], ['Subtotal (\u20B9 MRP)', num(q.subtotal)], ['Total Discount', num(q.total_discount)]]
    : [['Total Quantity', String(totalQty)]];
  const sumH = sumRows.length * 36 + 41;
  const termFont = { font: 'regular', size: 11.4 };
  const termLines = company.terms.map((t) => wrapText(doc, t, 365, termFont));
  const termsH = 41.65 + termLines.reduce((s, l) => s + l.length * 15.6 + 9, 0);
  const lowerH = Math.max(termsH, sumH + 14 + 185 + 12 + 14.04);

  // customer block (same on every page)
  const nameLines = wrapText(doc, asciiName(cust.name) || 'Customer', 318, { font: 'semibold', size: 20 });
  const infoLines = [asciiName(cust.company), cust.phone ? shortPhone(cust.phone) : '', asciiName(cust.address)].filter(Boolean);
  const partiesH = Math.max(116, 14.04 + 11 + nameLines.length * 24 + 5 + infoLines.length * 21);
  const tableTop = 235.5 + partiesH + 24;
  const rowsTop = tableTop + 46;
  const FOOT_RULE = 1006;

  // pagination: same approach as the generator (fill pages, keep at least one row for the totals page)
  const fitsLast = (chunk) => rowsTop + chunk.reduce((s, r) => s + r.h, 0) + 38 + lowerH <= FOOT_RULE - 14;
  const fitsMid = (chunk) => rowsTop + chunk.reduce((s, r) => s + r.h, 0) + 10 + 14 <= FOOT_RULE - 14;
  const pages = []; let i = 0;
  while (true) {
    const rest = rows.slice(i);
    if (fitsLast(rest)) { pages.push(rest); break; }
    let k = 1; while (k < rest.length && fitsMid(rest.slice(0, k + 1))) k++;
    if (k >= rest.length) k = Math.max(1, rest.length - 1);
    pages.push(rest.slice(0, k)); i += k;
  }

  const K = (f) => FONTS[f].k;
  const base = (top, lh, size, f) => top + lh / 2 + K(f) * size; // baseline for text centred in a line box

  pages.forEach((chunk, pi) => {
    const last = pi === pages.length - 1;
    doc.newPage();
    doc.image('mark', -34, PH - 128 - 292.9, 318, 292.9);
    if (pages.length > 1) doc.text(`Page ${pi + 1} of ${pages.length}`, PW - 31, base(14, 10.9, 9, 'regular'), { size: 9, color: '#888888', align: 'right' });
    // header
    doc.image('logo', X0, 40, 160, 128);
    doc.rect(219, 40, 1.5, 128, INK);
    const tagO = { font: 'medium', size: 13.5, ls: 13.5 * 0.3 };
    const tag = wrapText(doc, String(company.tagline).toUpperCase(), 220, tagO);
    tag.forEach((t, n) => doc.text(t, 248.5, base(68.07 + n * 20.925, 20.925, 13.5, 'medium'), { ...tagO, color: '#222222' }));
    doc.text('QUOTATION', 512.7, base(44, 25, 25, 'bold'), { font: 'bold', size: 25, ls: 25 * 0.34, color: INK });
    doc.rect(512.7, 80, 250, 1.5, INK);
    [['Quotation No.', meta.number], ['Quotation Date', meta.date], ['Valid Upto', meta.valid_until]].forEach(([k, v], n) => {
      const y = base(90.5 + n * 23, 23, 12.3, 'regular');
      doc.text(k, 512.7, y, { size: 12.3, color: '#333333' });
      doc.text(':', 512.7 + 101, y, { size: 12.3, color: '#333333' });
      doc.text(v, 512.7 + 117, y, { size: 12.3, color: '#222222' });
    });
    doc.rect(X0, 204, CW, 1.5, INK);
    // customer / project
    const lab = { font: 'bold', size: 11.6, ls: 11.6 * 0.24, color: INK };
    doc.text('CUSTOMER DETAILS', X0, base(235.5, 14.04, 11.6, 'bold'), lab);
    nameLines.forEach((t, n) => doc.text(t, X0, base(260.54 + n * 24, 24, 20, 'semibold'), { font: 'semibold', size: 20, color: INK }));
    infoLines.forEach((t, n) => doc.text(t, X0, base(260.54 + nameLines.length * 24 + 5 + n * 21, 21, 14, 'regular'), { size: 14, color: '#222222' }));
    doc.rect(371, 235.5, 1.5, partiesH, INK);
    doc.text('PROJECT / SITE', 402.5, base(235.5, 14.04, 11.6, 'bold'), lab);
    if (cust.project) wrapText(doc, asciiName(cust.project), 350, { font: 'bold', size: 15.5 }).forEach((t, n) => doc.text(t, 402.5, base(262.54 + n * 20.9, 20.9, 15.5, 'bold'), { font: 'bold', size: 15.5, color: INK }));
    // table header
    doc.rect(TX, tableTop, TW, 46, '#000000');
    cols.forEach((c) => {
      const lines = HEAD[c.i].split('\n'); const top = tableTop + (46 - lines.length * 12.75) / 2;
      lines.forEach((t, n) => {
        const o = { font: 'bold', size: 10.2, color: '#ffffff' };
        const y = base(top + n * 12.75, 12.75, 10.2, 'bold');
        if (CENTER.includes(c.i)) doc.text(t, c.x + c.w / 2, y, { ...o, align: 'center' }); else doc.text(t, c.x + 4, y, o);
      });
    });
    // rows
    let y = rowsTop;
    chunk.forEach((r) => {
      cols.forEach((c) => {
        const ls = cellLines(r, c); const top = y + (r.h - ls.length * LH) / 2;
        ls.forEach((t, n) => {
          const bold = c.i === 1 || c.i === 8; const o = { font: bold ? 'bold' : 'regular', size: 10.6, color: '#111111' };
          const yy = base(top + n * LH, LH, 10.6, o.font);
          if (CENTER.includes(c.i)) doc.text(t, c.x + c.w / 2, yy, { ...o, align: 'center' }); else doc.text(t, c.x + 6, yy, o);
        });
      });
      doc.rect(TX, y + r.h - 1, TW, 1, LINE);
      colX.forEach((cx, n) => { if (n === 0 || n === colX.length - 1 || widths[n] > 0 || widths[n - 1] > 0) doc.rect(cx - (n === colX.length - 1 ? 1 : 0), y, 1, r.h, LINE); });
      y += r.h;
    });
    if (!last) {
      doc.text('Continued on next page\u2026', X0 + CW, base(y + 10, 12.7, 10.5, 'regular'), { size: 10.5, color: '#777777', align: 'right', italic: true });
    } else {
      const lt = y + 38;
      doc.text('TERMS & CONDITIONS', X0, base(lt, 18.15, 15, 'bold'), { font: 'bold', size: 15, ls: 15 * 0.22, color: INK });
      doc.rect(X0, lt + 26.15, 392, 1.5, INK);
      let ty = lt + 41.65;
      termLines.forEach((ls) => {
        doc.circle(X0 + 7.25, ty + 8.25, 2.25, '#111111');
        ls.forEach((t, n) => doc.text(t, X0 + 27, base(ty + n * 15.6, 15.6, 11.4, 'regular'), { ...termFont, color: '#222222' }));
        ty += ls.length * 15.6 + 9;
      });
      const rx = X0 + 392 + 30, rw = CW - 392 - 30;
      doc.rect(rx, lt, rw, sumH, LINE); doc.rect(rx + 1, lt + 1, rw - 2, sumH - 2, '#f5f5f5');
      sumRows.forEach(([k, v], n) => {
        const top = lt + n * 36;
        doc.text(k, rx + 12, base(top, 36, 14, 'regular'), { size: 14, color: '#222222' });
        doc.text(v, rx + rw - 12, base(top, 36, 16.5, 'semibold'), { font: 'semibold', size: 16.5, color: '#222222', align: 'right' });
        doc.rect(rx + 1, top + 35, rw - 2, 1, LINE);
      });
      const gt = lt + sumRows.length * 36;
      doc.rect(rx, gt, rw, 41, '#000000');
      doc.text('GRAND TOTAL (\u20B9)', rx + 12, base(gt, 41, 16.5, 'bold'), { font: 'bold', size: 16.5, color: '#ffffff' });
      doc.text(num(q.grand_total), rx + rw - 12, base(gt, 41, 19, 'bold'), { font: 'bold', size: 19, color: '#ffffff', align: 'right' });
      const qy = lt + sumH + 14;
      doc.image('qr', X0 + CW - 185, qy, 185, 185);
      doc.text('VISIT OUR WEBSITE', X0 + CW, base(qy + 185 + 12, 14.04, 11.6, 'bold'), { font: 'bold', size: 11.6, ls: 11.6 * 0.24, color: INK, align: 'right' });
    }
    // footer
    doc.rect(X0, 1006, CW, 1.5, INK);
    const cy = 1040.5, ft = { size: 11.5, color: '#111111' };
    const items = [['globe', company.website], ['insta', company.instagram], ['fb', company.facebook || 'Aurafit Technologies'], ['phone', fmtPhone(company.phone)]];
    const wOf = (t, first, lastItem) => (first ? 2 : 14) + 21 + 10 + doc.width(t, ft) + (lastItem ? 6 : 14);
    let cx = X0; const lastW = wOf(items[3][1], false, true);
    items.forEach(([ic, t], n) => {
      const first = n === 0, lastItem = n === 3;
      let x = lastItem ? X0 + CW - lastW : cx;
      if (!first) doc.rect(x, cy - 17, 1.5, 34, INK);
      const ix = x + (first ? 2 : 14) + (first ? 0 : 1.5);
      doc.image('ic_' + ic, ix, cy - 10.5, 21, 21);
      doc.text(t, ix + 31, cy + K('regular') * 11.5, ft);
      if (!lastItem) cx = x + wOf(t, first, false) + (first ? 0 : 1.5);
    });
    const by = 1087, nm = { font: 'medium', size: 11.2, ls: 11.2 * 0.3, color: '#111111' };
    doc.text(String(company.name).toUpperCase().replace('TECHNOLOGIES', 'TECHNOLOGIES'), X0, by + K('medium') * 11.2, nm);
    const emW = 19 + 8 + doc.width(company.email, { size: 11.2 });
    const nmW = doc.width(String(company.name).toUpperCase(), nm);
    doc.rect(X0 + nmW + 20, by, X0 + CW - emW - 20 - (X0 + nmW + 20), 1, '#222222');
    doc.image('ic_mail', X0 + CW - emW, by - 9.5, 19, 19);
    doc.text(company.email, X0 + CW - emW + 27, by + K('regular') * 11.2, { size: 11.2, color: '#111111' });
  });
  return doc.build();
}

module.exports = { newQuoteMeta, quoteText, quotePdf, inr, inWords, fmtPhone };
