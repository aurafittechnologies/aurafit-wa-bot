// AuraFit catalog: product search, price lookup and quotation maths.
// All prices come from prices.json (MRP per piece). The AI never does price maths itself.
const products = require('./products.json'); // website specs + photos
const variants = require('./prices.json');   // priced variants (MRP tiers only)

const DISCOUNT = Number(process.env.QUOTE_DISCOUNT || 40); // % off MRP for every customer quotation
const TIERS = ['single_piece', 'three_in_one', 'dimmable_tunable'];
const TIER_LABEL = {
  single_piece: 'Single colour (fixed CCT)',
  three_in_one: '3-in-1 CCT (switchable)',
  dimmable_tunable: 'Dimmable & Tunable',
};

const normWatt = (w) => String(w || '').replace(/\s+/g, ' ').replace(/\s*-\s*/g, '-').replace(/\u00D7/g, 'x').replace(/(\d)\s+(?=W\b)/gi, '$1').trim().toUpperCase(); // display label
const canonWatt = (w) => {
  const x = String(w || '').toUpperCase().replace(/\s+/g, '').replace(/\u00D7/g, 'X'); let m;
  if ((m = x.match(/^(\d+(?:\.\d+)?)W-?X(\d+)$/))) return `${m[2]}X${m[1]}W`;
  if ((m = x.match(/^(\d+)X(\d+(?:\.\d+)?)W$/))) return `${m[1]}X${m[2]}W`;
  return x;
};
const wattMatches = (want, have) => { const a = canonWatt(want), b = canonWatt(have); return a === b || (b.startsWith(a) && /^[^0-9.]/.test(b.slice(a.length))); };
const colourClasses = (t) => {
  const u = String(t || '').toUpperCase(); const c = new Set();
  if (/\bGBK\b|\bGBLK\b|GREY|GRAY|SHIN+ING|GLOSSY|\bGRY\b/.test(u)) c.add('G');
  if (/\bRG\b|\bRGD\b|ROSE\s*GOLD|ROSEGOLD|SILVER|\bSLV\b/.test(u)) c.add('R');
  if (/\bBK\b|\bBLK\b|BLACK|\bMB\b|\bMBK\b|MATT/.test(u)) c.add('B');
  if (/\bWH\b|WHITE|\bMW\b/.test(u)) c.add('W');
  return c;
};
const variantClass = (label) => { const u = String(label || '').toUpperCase(); return /GBLK|GBK|SHIN|GREY/.test(u) ? 'G' : /RGD|ROSE|SILVER/.test(u) ? 'R' : 'STD'; };
const CLASS_NAME = { G: 'Grey-Black', R: 'Rose Gold / Silver', STD: 'Black / White' };
// "12W x 2" is the dual-LED 12W only if the product has that variant, otherwise it means 2 pieces of 12W
const resolveWatt = (sp, list) => (sp.wattAlt && (list || []).some((l) => wattMatches(sp.wattAlt, l)) ? { watt: sp.wattAlt, qty: sp.qty } : { watt: sp.watt, qty: sp.qty != null ? sp.qty : sp.qtyAlt });
const findWatt = (list, want) => (list || []).find((l) => wattMatches(want, l));
const tidyColour = (c) => String(c || '').replace(/\s*\/\s*/g, '/').replace(/\s*\+\s*/g, '+').replace(/\s+/g, ' ').trim();
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const money = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const offer = (mrp) => money(mrp - money((mrp * DISCOUNT) / 100));

// ---- group priced variants by product ----
const groups = new Map();
for (const v of variants) {
  const key = v.code + '|' + v.name;
  if (!groups.has(key)) groups.set(key, { code: v.code, web_model: v.web_model, name: v.name, category: v.category, variants: [], aliases: new Set() });
  const g = groups.get(key);
  g.variants.push(v);
  (v.aliases || []).forEach((a) => g.aliases.add(norm(a)));
}
// price-list rows that have no QT code but do exist on the website
const WEB_LINK = {
  'LED|FLOOD': 'AU-FL', 'LED|STREET LIGHT': 'AU-SL', 'LED|STRIP': 'Premium',
  'CHOKE|COMPACT PRO PREMIUM SMPS 12V': '12V/24V Series', 'CHOKE|X1 SERIES / PRO SERIES': 'SMPS Series',
};
for (const [key, g] of groups) if (!g.web_model && WEB_LINK[key]) g.web_model = WEB_LINK[key];
const pricedGroups = [...groups.values()];
const byVariantId = new Map(variants.map((v) => [v.id, v]));

function webProduct(model) {
  const m = norm(model);
  return products.find((p) => norm(p.model) === m) || null;
}

const CATEGORY_HINTS = [
  [/cob|spot/, ['COB Spot Light']],
  [/down/, ['Downlight']],
  [/cylind/, ['Cylinder Light']],
  [/\b(track|linear|linea)\b/, ['Track / Linear Light']],
  [/pvc/, ['PVC Panel']],
  [/frost/, ['Frosted Panel', 'Frosted Surface Panel']],
  [/jelly/, ['Jelly Panel', 'Jelly Surface Panel']],
  [/dob|surface/, ['Surface Panel (DOB)']],
  [/panel/, ['PVC Panel', 'Surface Panel (DOB)', 'Frosted Panel', 'Jelly Panel']],
  [/flood|street|strip/, ['Flood / Street / Strip Light']],
  [/smps|choke|driver|power/, ['Choke / Driver / SMPS']],
];

function variantView(v) {
  const prices = {};
  for (const t of TIERS) if (v.prices[t]) prices[t] = offer(v.prices[t]); // customer price per piece; MRP is never exposed
  return { watt: normWatt(v.watt), colour: tidyColour(v.colour) || undefined, price_per_piece: prices };
}

function summarize(g, withVariants) {
  const out = { code: g.code, web_model: g.web_model || undefined, name: g.name, category: g.category, priced: true };
  if (withVariants) out.variants = g.variants.map(variantView);
  else out.watts = [...new Set(g.variants.map((v) => v.watt))].join(', ');
  return out;
}

function searchProducts(query, limit = 6) {
  const q = String(query || '');
  const nq = norm(q);
  if (!nq) return { matches: [] };
  const words = q.toLowerCase().split(/[^a-z0-9+]+/).filter((w) => w.length > 1);
  const scored = [];

  for (const g of pricedGroups) {
    let s = 0;
    const codeN = norm(g.code);
    const webN = norm(g.web_model);
    if (codeN.length > 3 && nq.includes(codeN)) s += 100;
    if (webN.length > 3 && nq.includes(webN)) s += 100;
    const nameN = norm(g.name);
    if (nameN.length > 2 && nq.includes(nameN)) s += 70;
    for (const a of g.aliases) if (a.length > 3 && nq.includes(a)) { s += 40; break; }
    const nameWords = g.name.toLowerCase().split(/[^a-z0-9+]+/).filter((w) => w.length > 2 && !['light', 'lights', 'the', 'and'].includes(w));
    s += nameWords.filter((w) => words.includes(w)).length * 12;
    const magnetic = /magnet|nano|micro|mini|\btr\b|slim|25mm|16mm|11mm/.test(q.toLowerCase());
    for (const [re, cats] of CATEGORY_HINTS) if (re.test(q.toLowerCase()) && cats.includes(g.category) && !(magnetic && cats.includes('Track / Linear Light'))) s += 15;
    if (s > 0) scored.push([s, g]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const top = scored.length ? scored.filter((x) => x[0] >= scored[0][0] * 0.5) : [];
  const wantDetail = top.length <= 3;
  const matches = top.slice(0, limit).map(([, g]) => summarize(g, wantDetail));

  // website-only products (no price in the list): magnetic track range, wire, etc.
  const pricedWeb = new Set(pricedGroups.map((g) => norm(g.web_model)));
  const extraScored = [];
  for (const p of products) {
    if (pricedWeb.has(norm(p.model))) continue;
    const nm = norm(p.name);
    let sc = 0;
    if (nm.length > 3 && nq.includes(nm)) sc += 50;
    if (norm(p.model).length > 3 && nq.includes(norm(p.model))) sc += 50;
    const hay = (p.name + ' ' + p.category).toLowerCase();
    sc += words.filter((w) => w.length > 2 && !['light', 'lights', 'the', 'and', 'for'].includes(w) && hay.includes(w)).length * 10;
    if (sc >= 10) extraScored.push([sc, { model: p.model, name: p.name, category: p.category, priced: false }]);
  }
  extraScored.sort((a, b) => b[0] - a[0]);
  const extra = extraScored.map((x) => x[1]);
  const res = { matches };
  if (extra.length && matches.length < limit) res.catalogue_only = extra.slice(0, limit - matches.length);
  if (extra.length > (res.catalogue_only || []).length) res.more_catalogue_items = extra.length - (res.catalogue_only || []).length;
  if (res.catalogue_only) res.note = 'catalogue_only items have no price in the list: say the team will confirm the price.';
  return res;
}

function getProductDetails(codeOrName) {
  const found = searchProducts(codeOrName, 1);
  const g = found.matches[0];
  const model = g ? (g.web_model || g.code) : codeOrName;
  const web = webProduct(model) || (found.catalogue_only && webProduct(found.catalogue_only[0].model)) ||
    products.find((p) => norm(p.name) === norm(codeOrName));
  const out = {};
  if (g) {
    const full = pricedGroups.find((x) => x.code === g.code && x.name === g.name);
    out.priced_product = summarize(full, true);
  }
  if (web) {
    out.website_model = web.model;
    out.name = web.name;
    out.category = web.category;
    out.specs = web.specs.map(([k, v]) => `${k}: ${v}`).join(' | ').slice(0, 1400);
    out.photos_available = web.images.length;
  }
  if (!g && !web) out.error = 'No product found. Ask the customer for the product name/code or use search_products.';
  if (!g && web) out.note = 'No price in list: the team will confirm the price.';
  return out;
}

// ---- quotation maths ----
function buildQuotation({ customer, items }) {
  const lines = [];
  const problems = [];
  for (const it of items || []) {
    const v = byVariantId.get(String(it.variant_id));
    const qty = Math.floor(Number(it.quantity));
    if (!v) { problems.push(`Unknown variant_id ${it.variant_id}. Use search_products to get valid variant_id values.`); continue; }
    if (!(qty >= 1) || qty > 100000) { problems.push(`Invalid quantity for ${v.name} ${v.watt}.`); continue; }
    let tier = TIERS.includes(it.tier) ? it.tier : (v.prices.single_piece ? 'single_piece' : Object.keys(v.prices)[0]);
    if (!v.prices[tier]) { problems.push(`${v.name} ${v.watt} has no ${tier} price. Available: ${Object.keys(v.prices).join(', ')}.`); continue; }
    const mrp = v.prices[tier];
    const discountAmt = money((mrp * DISCOUNT) / 100);
    const rate = money(mrp - discountAmt);
    lines.push({
      product: v.name, code: v.code, watt: v.watt, colour: v.colour, tier, tier_label: TIER_LABEL[tier],
      qty, mrp, discount_pct: DISCOUNT, rate, amount: money(rate * qty),
    });
  }
  if (problems.length) return { error: problems.join(' ') };
  if (!lines.length) return { error: 'No items to quote.' };
  const subtotal = money(lines.reduce((s, l) => s + l.mrp * l.qty, 0));
  const grand = money(lines.reduce((s, l) => s + l.amount, 0));
  return { customer, lines, subtotal, total_discount: money(subtotal - grand), grand_total: grand };
}

const nice = (n) => String(n).toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())
  .replace(/\bCob\b/g, 'COB').replace(/\bSmps\b/g, 'SMPS').replace(/\bLed\b/g, 'LED').replace(/\bPvc\b/g, 'PVC')
  .replace(/\bDob\b/g, 'DOB').replace(/\bAurafit\b\s*/g, '').replace(/\b3in1\b/gi, '3-in-1').replace(/(\d)W\b/gi, '$1W')
  .replace(/\((\d)X(\d)\)/gi, '($1x$2)').replace(/(\d)v\b/gi, '$1V').replace(/\s\+/g, '+').replace(/\s+/g, ' ').trim();

// Compact list of every product the AI must know, built from the real data (no guessing).
function catalogIndex() {
  const byCat = new Map();
  for (const g of pricedGroups) {
    const label = /^LED$/i.test(g.code) ? 'LED ' + nice(g.name).replace(/^LED /, '')
      : /^(AU|QT)-/i.test(g.web_model || g.code) && !/^PNL|^CHOKE/i.test(g.code) ? `${g.web_model || g.code} ${nice(g.name)}` : nice(g.name);
    if (!byCat.has(g.category)) byCat.set(g.category, []);
    byCat.get(g.category).push(label);
  }
  const lines = [];
  for (const [c, arr] of byCat) lines.push(`${c} (${arr.length}): ${arr.join(', ')}`);
  const pricedWebModels = new Set(pricedGroups.map((g) => norm(g.web_model)));
  const other = products.filter((p) => !pricedWebModels.has(norm(p.model)));
  const mag = other.filter((p) => /magnetic/i.test(p.category));
  const rest = other.filter((p) => !/magnetic/i.test(p.category));
  if (rest.length) lines.push('Catalogue only, price through the team: ' + rest.map((p) => `${p.model} ${p.name}`).join(', '));
  if (mag.length) lines.push(`Magnetic track systems, price through the team (${mag.length} items: lights, channels, drivers, accessories): series Nano 05mm, Micro 11mm, Mini 16mm, Slim, 25mm Traditional, 25mm Round, White Body. Use search_products for exact items.`);
  return lines.join('\n');
}


// ---------------- model resolution, options and quotation from specs ----------------
const webModels = new Set(products.map((p) => norm(p.model)));
const MODEL_RE = /\b(?:AU|QT)\s*[-.]?\s*(\d{2,3}|[A-Z]{2,4})\b/gi;

function toAU(code) {
  const t = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  let m = t.match(/^(?:AU|QT)?(\d{2,3})$/); if (m) return 'AU-' + m[1];
  m = t.match(/^(?:AU|QT)([A-Z]{2,4}\d{0,3})$/); if (m) return 'AU-' + m[1];
  return null;
}
function modelExists(au) {
  if (!au) return false;
  return webModels.has(norm(au)) || pricedGroups.some((g) => norm(g.web_model) === norm(au) || norm(g.code) === norm(au.replace(/^AU/, 'QT')));
}
// Find product codes in free text. bare=true also accepts a lone number like "101" as AU-101.
function findModels(text, bare) {
  const out = [], unknown = [];
  const t = String(text || '');
  let m; MODEL_RE.lastIndex = 0;
  while ((m = MODEL_RE.exec(t))) { const au = toAU(m[0]); if (!au) continue; (modelExists(au) ? out : unknown).push(au); }
  if (!out.length && !unknown.length && bare) {
    const b = t.trim().match(/^(?:model|code|number|no\.?)?\s*#?\s*(\d{2,3})\s*$/i);
    if (b && modelExists('AU-' + b[1])) out.push('AU-' + b[1]);
  }
  return { models: [...new Set(out)], unknown: [...new Set(unknown)] };
}
function groupsFor(au) {
  return pricedGroups.filter((g) => norm(g.web_model) === norm(au) || norm(g.code) === norm(au.replace(/^AU/, 'QT')));
}
const specOf = (p, re) => { const r = p && p.specs.find((s) => re.test(s[0])); return r ? r[1] : ''; };
const labelOf = (au) => String(au).replace('-', ' ');

function optionsFor(au) {
  const web = webProduct(au);
  const gs = groupsFor(au);
  const vs = gs.flatMap((g) => g.variants);
  const watts = [...new Set(vs.map((v) => normWatt(v.watt)))];
  const types = { single: vs.some((v) => v.prices.single_piece), three: vs.some((v) => v.prices.three_in_one), dim: vs.some((v) => v.prices.dimmable_tunable) };
  const cctRaw = specOf(web, /^cct/i);
  const cct = cctRaw ? cctRaw.split('/').map((x) => x.trim()).filter((x) => /^\d{4}k?$/i.test(x.replace(/\s/g, ''))).map((x) => x.toUpperCase().replace(/K?$/, 'K')) : [];
  const colours = specOf(web, /^body colou?r/i) ? specOf(web, /^body colou?r/i).split(/[,/]/).map((x) => x.trim()).filter(Boolean) : [];
  return {
    model: au, name: web ? web.name : (gs[0] ? nice(gs[0].name) : au), category: web ? web.category : (gs[0] ? gs[0].category : ''),
    priced: vs.length > 0, watts: watts.length ? watts : (specOf(web, /^wattage/i) ? specOf(web, /^wattage/i).split('/').map((x) => normWatt(x)) : []),
    cct, colours, types, hasTunable: /tunable/i.test(cctRaw) || types.dim, image: web && web.images[0] ? web.images[0] : null, web,
  };
}

// Short product card for WhatsApp (plain text; only the model code is highlighted with single asterisks)
function cardText(au) {
  const o = optionsFor(au);
  const L = [`*${o.model}* ${o.name}${o.category ? ' - ' + o.category : ''}`, ''];
  if (o.watts.length) L.push(`Wattage: ${o.watts.join(' / ')}`);
  const cc = [...o.cct];
  if (o.types.three) cc.push('3-in-1');
  if (o.hasTunable) cc.push('Dimmable & Tunable');
  if (cc.length) L.push(`Light colour: ${cc.join(' / ')}`);
  if (o.colours.length) L.push(`Body colour: ${o.colours.join(' / ')}`);
  const cri = specOf(o.web, /^cri/i), beam = specOf(o.web, /^beam/i), cut = specOf(o.web, /^cut ?out/i);
  if (cut) L.push(`Cut out: ${cut}`);
  if (beam) L.push(`Beam angle: ${beam}`);
  if (cri) L.push(`CRI: ${cri}`);
  return L.join('\n');
}

// ---- parsing customer specs out of free text ----
const COLOUR_WORDS = [[/grey[\s-]*black|gray[\s-]*black|\bgbk\b|\bgblk\b|shin+ing/i, 'GBK'], [/rose\s*gold|\brg\b|\brgd\b/i, 'RG'], [/matte\s*black|matt\s*black|\bmbk\b/i, 'MBK'], [/black|\bblk\b|\bbk\b/i, 'BLK'], [/white|\bwh\b/i, 'WH'], [/gold/i, 'GLD'], [/silver/i, 'SLV'], [/grey|gray/i, 'GBK']];
function parseSpecs(text, awaitingQty) {
  const t = String(text || '');
  const o = {};
  let m;
  const WATT_RES = [/(\d+(?:\.\d+)?)\s*w\s*[x\u00D7]\s*(\d+)\b/i, /\b(\d+)\s*[x\u00D7]\s*(\d+(?:\.\d+)?)\s*w(?:att)?s?\b/i, /(\d+\s*\+\s*\d+)\s*w\b/i, /(\d+(?:\.\d+)?)\s*(?:w|watt|watts)\b/i];
  if ((m = t.match(WATT_RES[0]))) { o.watt = `${m[1]}W`; o.wattAlt = `${m[2]}X${m[1]}W`; o.qtyAlt = parseInt(m[2], 10); }
  else if ((m = t.match(WATT_RES[1]))) { o.watt = `${m[2]}W`; o.wattAlt = `${m[1]}X${m[2]}W`; o.qtyAlt = parseInt(m[1], 10); }
  else if ((m = t.match(WATT_RES[2]))) o.watt = m[1].replace(/\s+/g, '') + 'W';
  else if ((m = t.match(WATT_RES[3]))) o.watt = m[1] + 'W';
  const ks = [...new Set([...t.matchAll(/(\d{4})\s*k\b/gi)].map((x) => x[1] + 'K'))];
  if (ks.length === 1) o.cct = ks[0]; else if (ks.length > 1) { o.cct = ks.join('/'); o.hint = 'three_in_one'; }
  if (/3\s*[- ]?\s*in\s*[- ]?\s*1|3in1|tri[\s-]?colou?r/i.test(t)) o.hint = 'three_in_one';
  else if (/dimmable|tunable|tunnable/i.test(t)) o.hint = 'dimmable_tunable';
  m = t.match(/colou?r\s*[:\-]?\s*([A-Za-z][A-Za-z\- \/+]*?)(?:\s*[|,;]|\s+qty|\s+quantity|$)/i);
  if (m) o.colour = m[1].trim().toUpperCase();
  else for (const [re, c] of COLOUR_WORDS) if (re.test(t)) { o.colour = c; break; }
  let rest = t.replace(/(\d+(?:\.\d+)?)\s*w\s*[x\u00D7]\s*\d+\b/ig, ' ').replace(/\b\d+\s*[x\u00D7]\s*\d+(?:\.\d+)?\s*w(?:att)?s?\b/ig, ' ').replace(/(\d+(?:\.\d+)?)\s*(?:w|watt|watts)\b/ig, ' ').replace(/\d{4}\s*k\b/ig, ' ').replace(/\b(?:AU|QT)\s*[-.]?\s*\d{2,3}\b/ig, ' ');
  m = rest.match(/\b(?:qty|quantity|qnty)\s*[:\-]?\s*(\d{1,6})\b/i) || rest.match(/\b(\d{1,6})\s*(?:pcs|pc|piece|pieces|nos|no|units|unit|numbers|number)\b/i) || rest.match(/\bx\s*(\d{1,6})\b/i);
  if (m) o.qty = parseInt(m[1], 10);
  else if (awaitingQty) { m = rest.match(/\b(\d{1,6})\b/); if (m) o.qty = parseInt(m[1], 10); }
  return o;
}

// ---- build a quotation from {model, watt, cct, colour, qty, hint} items ----
function quoteFromSpecs(items) {
  const lines = [], unresolved = [];
  (items || []).forEach((it, idx) => {
    const au = toAU(it.model) || (it.model ? String(it.model) : null);
    const label = au ? labelOf(au) : String(it.model || '');
    const gs = au ? groupsFor(au) : [];
    const U = (reason, options) => unresolved.push({ i: idx, model: au || it.model, name: it.name, reason, options });
    if (!gs.length) return U('price_not_available');
    if (gs.some((g) => /strip/i.test(g.name))) return U('team_confirm'); // strips: unit and size need the team
    let vs = gs.flatMap((g) => g.variants.map((v) => ({ v, g })));
    const allW = [...new Set(vs.map((x) => normWatt(x.v.watt)))];
    const rw = resolveWatt({ watt: it.watt, wattAlt: it.wattAlt, qty: it.qty, qtyAlt: it.qtyAlt }, allW); it = { ...it, watt: rw.watt, qty: rw.qty };
    if (it.watt) { const f = vs.filter((x) => wattMatches(it.watt, x.v.watt)); if (!f.length) return U('watt_not_available', allW); vs = f; }
    else if (allW.length > 1) return U('watt_needed', allW);
    if (vs.length > 1 && new Set(vs.map((x) => JSON.stringify(x.v.prices))).size > 1) { // same wattage, price depends on the finish
      const cls = colourClasses(`${it.spec || ''} ${it.colour || ''}`);
      const opts = [...new Set(vs.map((x) => CLASS_NAME[variantClass(x.v.colour)]))];
      if (!cls.size) return U('colour_needed', opts);
      const want = cls.has('G') ? 'G' : cls.has('R') ? 'R' : 'STD';
      const f = vs.filter((x) => variantClass(x.v.colour) === want);
      if (!f.length) return U('colour_not_available', opts);
      vs = f;
    }
    const { v, g } = vs[0];
    let tier = it.hint;
    if (!tier) tier = /tunable|dimmable/i.test(`${it.cct || ''} ${it.colour || ''}`) ? 'dimmable_tunable' : /\//.test(it.cct || '') ? 'three_in_one' : 'single_piece';
    if (!v.prices[tier]) return U('type_not_available', Object.keys(v.prices));
    const qty = Math.floor(Number(it.qty));
    if (!(qty >= 1) || qty > 100000) return U('quantity_needed');
    const mrp = v.prices[tier], disc = money((mrp * DISCOUNT) / 100), rate = money(mrp - disc);
    const spec = it.spec ? String(it.spec).toUpperCase() : (it.colour ? String(it.colour).toUpperCase() : tidyColour(v.colour).toUpperCase());
    const cct = it.cct && !/\//.test(it.cct) ? String(it.cct).toUpperCase() : (tier === 'three_in_one' ? '3-IN-1' : tier === 'dimmable_tunable' ? 'TUNABLE' : '');
    const product = nice(g.name).toUpperCase();
    lines.push({
      i: idx, product, code: g.code, model_label: label, watt: normWatt(v.watt), colour: spec, cct, tier, qty, mrp, discount_pct: DISCOUNT, rate, amount: money(rate * qty),
      cctMissing: !it.cct && !it.hint,
      description: [product, normWatt(v.watt), spec, cct].filter(Boolean).join(' \u2014 '),
    });
  });
  const subtotal = money(lines.reduce((s, l) => s + l.mrp * l.qty, 0)), grand = money(lines.reduce((s, l) => s + l.amount, 0));
  return { lines, unresolved, subtotal, total_discount: money(subtotal - grand), grand_total: grand };
}

// find a product from its name only (enquiries that have no code), e.g. "LED STRIP" or "Delta"
const nn = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9+]/g, '');
function findByName(name) {
  const n = nn(name); if (n.length < 3) return null;
  const g = pricedGroups.filter((x) => nn(x.name) === n);
  const codes = [...new Set(g.map((x) => x.web_model || toAU(x.code) || x.code))];
  if (codes.length === 1) return codes[0];
  if (codes.length > 1) return null;
  const w = products.filter((p) => nn(p.name) === n);
  const m = [...new Set(w.map((p) => p.model))];
  return m.length === 1 ? m[0] : null;
}

const CATEGORY_OVERVIEW = [...new Set(variants.map((v) => v.category))].join('; ');

module.exports = { resolveWatt, findByName, findWatt, wattMatches, findModels, optionsFor, cardText, parseSpecs, quoteFromSpecs, toAU, labelOf, normWatt, catalogIndex, searchProducts, getProductDetails, webProduct, buildQuotation, offer, DISCOUNT, TIER_LABEL, CATEGORY_OVERVIEW, money, products };
