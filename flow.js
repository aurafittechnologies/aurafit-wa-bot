// AuraFit guided flow: handles the predictable steps instantly and accurately without the AI
// (greeting, brochure, product codes, specs, enquiry messages, quotations). Anything else goes to the AI.
const cat = require('./catalog');

const TTL = 6 * 3600 * 1000;
const sessions = new Map();

function dayPart() {
  const h = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })) % 24;
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
function cleanName(n) {
  let s = String(n || '').replace(/[^\p{L}\p{N}\s.'-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (s === s.toUpperCase() || s === s.toLowerCase()) s = s.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  return s.slice(0, 40);
}
function baseUrl() { return (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, ''); }
function brochureUrl() { return process.env.BROCHURE_URL || (baseUrl() ? baseUrl() + '/brochure.pdf' : ''); }

function sess(from, waName, channel) {
  let s = sessions.get(from);
  if (!s || Date.now() - s.t > TTL) {
    s = { from, channel: channel === 'web' ? 'web' : 'wa', name: '', nameGiven: false, phone: '', company: '', project: '', cart: [], queue: [], current: null, draft: {}, awaiting: null, auto: false, brochureAt: 0, greeted: false };
    sessions.set(from, s);
  }
  s.t = Date.now();
  if (!s.nameGiven) s.name = cleanName(waName) || s.name;
  return s;
}

const contactOf = (s) => (s.channel === 'web' ? (s.phone ? `phone ${s.phone}, website chat` : 'website chat') : `+${s.from}`);
const T = (body) => ({ type: 'text', body, raw: true });
const b = (x) => `*${x}*`;
const who = (s) => (s.name ? ` ${b(s.name)}` : '');
const SITE = require('./company.json').website;
const greetLine = (s) => `${dayPart()}${s.name ? ', ' + b(s.name) : ''}. Welcome to AuraFit Technologies${s.channel === 'web' ? '' : ` (${SITE})`}.`;
const withGreeting = (s, body) => { if (s.greeted) return body; s.greeted = true; return `${greetLine(s)}\n\n${body}`; };
const inr = (n) => '\u20B9' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 });
const COLOUR_NAME = { WH: 'White', BLK: 'Black', GBK: 'Black', RG: 'Rose Gold', MBK: 'Matte Black', GLD: 'Gold', SLV: 'Silver', GRY: 'Grey' };
const colourName = (c) => COLOUR_NAME[String(c || '').toUpperCase()] || c;

const GREET = /^(hi+|hello+|hey+|hii+|hlo|helo|namaste|namaskar|good\s*(morning|afternoon|evening)|menu|start)[\s!.,]*$/i;
const BROCHURE = /\b(brochure|broture|brocher|catalog(?:ue)?|catalouge|pdf|price\s*list|product\s*list)\b/i;
const CATEGORY = /\b(cob|spot\s*lights?|down\s*lights?|downlights?|cylinders?|track\s*lights?|magnetic|linear|panels?|flood\s*lights?|street\s*lights?|strip|strips|smps|drivers?|chokes?)\b/i;
const PRICEQ = /\b(price|prices|rate|rates|cost|pricing|kitna|kitne|bhav|kimat)\b/i;
const ADD = /\b(add|another|more|aur|next|ek aur)\b/i;
const FINISH = /\b(quot(?:e|ation)|send|prepare|create|proceed|done|bas|finish|final|that'?s all|thats all|nothing|nahi|nope)\b|^\s*no\b/i;
const YES = /^\s*(yes|yeah|yep|ok|okay|sure|haan|han|ha|ji|y)\b/i;

const MORE_PROMPT = `Reply ${b('ADD')} to add another model, or ${b('QUOTE')} to receive your quotation.`;

// ---------- helpers ----------
const optionsText = (o) => { const cc = [...o.cct]; if (o.types.three) cc.push('3-in-1'); if (o.hasTunable) cc.push('Dimmable & Tunable'); return cc; };
function missing(o, d) {
  if (o.watts.length > 1 && !d.watt) return 'watt';
  if (!d.cct && !d.hint && optionsText(o).length) return 'cct';
  if (!d.colour && o.colours.length > 1) return 'colour';
  if (!d.qty) return 'qty';
  return null;
}
function ask(o, what) {
  if (what === 'watt') return `Which wattage would you like? (${o.watts.join(' / ')})`;
  if (what === 'cct') return `Which light colour would you like? (${optionsText(o).join(' / ')})`;
  if (what === 'colour') return `Which body colour would you like? (${o.colours.join(' / ')})`;
  return 'How many pieces do you require?';
}
function cardAction(au, extra) {
  const o = cat.optionsFor(au);
  const body = cat.cardText(au) + (extra ? '\n\n' + extra : '');
  return o.image ? { type: 'image', link: o.image, caption: body, raw: true } : T(body);
}
const lineText = (it) => `${b(cat.labelOf(it.model).replace(' ', '-'))} ${cat.optionsFor(it.model).name}${it.watt ? ', ' + it.watt : ''}${it.cct ? ', ' + it.cct : it.hint === 'three_in_one' ? ', 3-in-1' : it.hint === 'dimmable_tunable' ? ', Dimmable & Tunable' : ''}${it.colour ? ', ' + colourName(it.colour) : ''}, ${it.qty} pcs`;
const CCT_WORDS = [[/warm/i, '3000K'], [/natural|neutral/i, '4000K'], [/cool|day\s*light|daylight/i, '6500K']];

function priceReply(au, watt) {
  const o = cat.optionsFor(au);
  if (!o.priced) return `Thank you. Our team will reach out to you shortly with the price of ${b(au)}.`;
  const ws = watt ? o.watts.filter((w) => w === watt) : o.watts;
  const lines = [`${b(au)} ${o.name} - price per piece`];
  for (const w of ws) {
    const r = cat.quoteFromSpecs([{ model: au, watt: w, qty: 1 }]);
    const parts = [];
    const add = (hint, label) => { const q2 = cat.quoteFromSpecs([{ model: au, watt: w, qty: 1, hint }]); if (q2.lines[0]) parts.push(`${label} ${inr(q2.lines[0].rate)}`); };
    if (r.lines[0]) parts.push(`${inr(r.lines[0].rate)}`);
    add('three_in_one', '3-in-1'); add('dimmable_tunable', 'Tunable');
    lines.push(`${w}: ${parts.join(' | ')}`);
  }
  if (ws.length === 0) lines.push(`Available wattage: ${o.watts.join(' / ')}`);
  lines.push('', 'Share the wattage, light colour and quantity and I will prepare your quotation.');
  return lines.join('\n');
}

// ---------- enquiry parser: website cart messages and long pasted lists of any size ----------
const CODE = /\b(?:AU|QT)\s*[-.]?\s*(\d{2,3}|[A-Z]{2,4})\b/i;
const CODE_G = /\b(?:AU|QT)\s*[-.]?\s*(?:\d{2,3}|[A-Z]{2,4})\b/gi;
const CUSTOMER_FIELDS = [
  ['name', /^\s*(?:customer\s*name|client\s*name|name)\s*[:\-]\s*(.+)$/i],
  ['phone', /^\s*(?:contact(?:\s*(?:number|no\.?))?|phone(?:\s*(?:number|no\.?))?|mobile(?:\s*(?:number|no\.?))?|whatsapp(?:\s*(?:number|no\.?))?)\s*[:\-]\s*(.+)$/i],
  ['company', /^\s*(?:company(?:\s*name)?|firm|organi[sz]ation)\s*[:\-]\s*(.+)$/i],
  ['project', /^\s*(?:project(?:\s*\/\s*site)?|site|city|location|address)\s*[:\-]\s*(.+)$/i],
  ['email', /^\s*e-?mail\s*[:\-]\s*(.+)$/i], ['gst', /^\s*gst(?:in)?(?:\s*(?:no\.?|number))?\s*[:\-]\s*(.+)$/i],
];
const FOOTER = /^\s*(?:please\s+(?:share|send|provide|confirm|let)|kindly|thank(?:s| you)|regards|best regards|warm regards)/i;
const NUMBERED = /^\s*(?:item\s*)?(\d{1,3})\s*[.):\-]\s+(\S.*)$/i;
const KEYS = {
  watt: ['wattage', 'watt', 'watts', 'power'], qty: ['qty', 'quantity', 'qnty', 'nos', 'pcs', 'pieces', 'units'],
  cct: ['cct', 'lightcolour', 'lightcolor', 'colourtemperature', 'colortemperature', 'kelvin', 'temperature'],
  model: ['model', 'modelno', 'modelnumber', 'code', 'productcode'], spec: ['specification', 'specifications', 'spec', 'specs', 'finish', 'colour', 'color'],
};

function kvOf(parts) {
  const kv = {};
  for (const p of parts) {
    const m = p.match(/^\s*([A-Za-z][A-Za-z .\/()]{0,28}?)\s*[:=]\s*(.+?)\s*$/); if (!m) continue;
    const k = m[1].toLowerCase().replace(/[^a-z]/g, ''); if (!(k in kv)) kv[k] = m[2].trim();
  }
  return kv;
}
const pickKey = (kv, list) => { for (const k of list) if (kv[k]) return kv[k]; return ''; };

function parseBlock(blockLines, n) {
  const head = blockLines[0].replace(NUMBERED, '$2');
  const text = blockLines.join(' | ');
  const kv = kvOf(text.split(/\s*\|\s*/));
  const km = pickKey(kv, KEYS.model);
  const mm = (km && km.match(CODE)) || head.match(CODE) || text.match(CODE);
  const model = mm ? cat.toAU(mm[0]) : null;
  const name = head.replace(/\(?\s*model\s*[:\-]?\s*[^)|]*\)?/ig, ' ').replace(CODE_G, ' ').split(/\s[\u2014\u2013-]\s|\(|\||:/)[0].replace(/[^A-Za-z0-9+.\- ]/g, ' ').replace(/\s+/g, ' ').trim();
  const sp = cat.parseSpecs(text, false);
  const wv = pickKey(kv, KEYS.watt); const wsp = wv ? cat.parseSpecs(wv, false) : null; const watt = (wsp && wsp.watt) || sp.watt;
  const qv = pickKey(kv, KEYS.qty); const qm = qv && qv.match(/\d{1,6}/); const qty = qm ? parseInt(qm[0], 10) : sp.qty;
  const specParts = [];
  const sv = pickKey(kv, KEYS.spec); if (sv) specParts.push(sv);
  for (const k of Object.keys(kv)) if (/^(body|reflector|size|length|finish)/.test(k) && !KEYS.spec.includes(k)) specParts.push(`${k.toUpperCase()} ${kv[k]}`);
  return { n, model, name, watt, wattAlt: sp.wattAlt, qtyAlt: sp.qtyAlt, cct: sp.cct, hint: sp.hint, qty, spec: specParts.join(', ').replace(/[\s,.;]+$/, '').toUpperCase(), raw: head };
}

function parseEnquiry(text) {
  const raw = String(text || '').replace(/[*_~`]/g, '').replace(/[\u2022\u25CF\u25AA\u2023]/g, '-');
  const lines = raw.split(/\r?\n/);
  const cust = {};
  const isField = (l) => CUSTOMER_FIELDS.some(([, re]) => re.test(l)) || FOOTER.test(l);
  for (const l of lines) for (const [k, re] of CUSTOMER_FIELDS) { const m = l.match(re); if (m && m[1].trim()) cust[k] = m[1].trim(); }
  let blocks = []; let cur = null;
  for (const l of lines) {
    if (isField(l)) { if (cur) { blocks.push(cur); cur = null; } continue; }
    if (NUMBERED.test(l)) { if (cur) blocks.push(cur); cur = [l.trim()]; }
    else if (cur && l.trim()) cur.push(l.trim());
  }
  if (cur) blocks.push(cur);
  let items = blocks.map((bl, i) => parseBlock(bl, i + 1));
  const hasCustomer = Object.keys(cust).length > 0;
  const enquiryWords = /enquir|inquir|quotation|quote|pricing|price|following products/i.test(text);
  let ok = items.length >= 2 || (items.length === 1 && (items[0].model || hasCustomer || enquiryWords));
  if (!ok) { // no numbering: several product codes with quantities in one message
    const segs = []; const body = lines.filter((l) => !isField(l)).join('\n'); let m; const re = new RegExp(CODE_G.source, 'gi'); const pos = [];
    while ((m = re.exec(body))) pos.push(m.index);
    pos.forEach((p, i) => segs.push(body.slice(p, i + 1 < pos.length ? pos[i + 1] : body.length).trim()));
    const parsed = segs.map((sg, i) => parseBlock([sg], i + 1));
    if (parsed.length >= 2 && parsed.filter((x) => x.qty || x.watt).length >= 2) { items = parsed; ok = true; }
  }
  if (!ok) return null;
  return { customer: cust, items };
}

// ---------- flow engine ----------
function finishDraft(s, out) {
  // current draft complete: validate, add to cart, ask ADD / QUOTE (or move to the next queued item)
  const d = s.draft, item = { model: s.current, watt: d.watt, cct: d.cct, colour: d.colour, qty: d.qty, hint: d.hint };
  const chk = cat.quoteFromSpecs([item]);
  if (!chk.lines.length) {
    const u = chk.unresolved[0] || {};
    if (u.reason === 'type_not_available') { const was = d.hint || d.cct; d.cct = null; d.hint = null; s.awaiting = 'cct'; out.actions.push(T(`That light colour option is not available${item.watt ? ' in ' + item.watt : ''} for ${b(s.current)}.\n\n${ask(cat.optionsFor(s.current), 'cct')}`)); return false; }
    if (u.reason === 'watt_not_available') { d.watt = null; s.awaiting = 'watt'; out.actions.push(T(`That wattage is not available for ${b(s.current)}. ${ask(cat.optionsFor(s.current), 'watt')}`)); return false; }
    out.actions.push(T(`Thank you. Our team will reach out to you shortly regarding ${b(s.current)}.`)); out.notices.push(`[price_on_request] ${s.name || ''} wants ${lineText(item)}`);
    s.current = null; s.draft = {}; s.awaiting = null; return advance(s, out, true);
  }
  s.cart.push(item); s.noted = lineText(item);
  s.current = null; s.draft = {}; s.awaiting = null;
  return advance(s, out, false);
}
// move to the next queued item; when nothing is left, ask ADD / QUOTE (or auto-quote for enquiry messages)
function advance(s, out, skipped) {
  while (s.queue.length) {
    const it = s.queue.shift();
    s.current = it.model; s.draft = { watt: it.watt, cct: it.cct, colour: it.colour, qty: it.qty, hint: it.hint };
    if (!applyDefaults(s)) continue;
    const m = missing(cat.optionsFor(s.current), s.draft);
    if (m) { s.awaiting = m; out.actions.push(T(`For ${b(s.current)} ${cat.optionsFor(s.current).name}: ${ask(cat.optionsFor(s.current), m)}`)); return true; }
    if (!finishDraft(s, out)) return true; // asked a question
    return advance(s, out, false);
  }
  if (!s.cart.length) return true;
  if (s.auto) return makeQuote(s, out);
  s.awaiting = 'more';
  out.actions.push(T(`${s.noted ? 'Noted: ' + s.noted + '.\n\n' : ''}${MORE_PROMPT}`)); s.noted = '';
  return true;
}
function applyDefaults(s) {
  const o = cat.optionsFor(s.current);
  if (!o.priced) { s.pendingTeam = true; return false; }
  if (o.colours.length === 1 && !s.draft.colour) s.draft.colour = o.colours[0].toUpperCase().slice(0, 3) === 'BLA' ? 'BLK' : o.colours[0].toUpperCase();
  return true;
}

// when the customer already said "quote", skip the ADD / QUOTE question and send the quotation
function finishAndQuote(s, out, t) {
  finishDraft(s, out);
  if (/\bquot(?:e|ation)\b/i.test(t) && s.awaiting === 'more' && s.cart.length) { out.actions.pop(); s.noted = ''; makeQuote(s, out); }
}

function makeQuote(s, out) {
  if (!s.cart.length) return false;
  if (!s.name) { s.awaiting = 'name'; out.actions.push(T('May I have your name for the quotation, please?')); return true; }
  if (s.channel === 'web' && !s.phone) { s.awaiting = 'phone'; out.actions.push(T('May I have your mobile number, please? Our team will use it to follow up on your quotation.')); return true; }
  const q = cat.quoteFromSpecs(s.cart);
  const Q = require('./quote');
  const meta = Q.newQuoteMeta();
  const cust = { name: s.name, company: s.company, phone: s.phone || s.waPhone, project: s.project };
  s.cart = []; s.auto = false; s.awaiting = null;
  if (q.unresolved.length) {
    out.actions.push(T(`Our team will reach out to you shortly regarding ${q.unresolved.map((u) => b(u.model)).join(', ')}.`));
    out.notices.push(`[price_on_request] ${s.name} (${contactOf(s)}) needs a team follow-up: ${q.unresolved.map((u) => `${u.model} (${u.reason})`).join(', ')}`);
  }
  if (q.lines.length) {
    out.actions.unshift({ type: 'quote', q, meta, cust });
    out.actions.push(T(`Thank you, ${b(s.name)}. Your quotation ${b(meta.number)} is attached.\n\nTotal: ${inr(q.grand_total)} (inclusive of taxes). Valid until ${meta.valid_until}.\n\nOur team will confirm availability and delivery. Is there anything else I can help you with?`));
    out.notices.push(`Quotation ${meta.number}\n${s.name}${s.project ? ', ' + s.project : ''} (${contactOf(s)})\n` + q.lines.map((l) => `- ${l.qty} x ${l.description} @ ${inr(l.rate)}`).join('\n') + `\nTotal: ${inr(q.grand_total)}`);
  }
  return true;
}

// ---------- big enquiry: quote everything that can be quoted in one go, list the rest ----------
function reasonText(u, it) {
  if (u.reason === 'watt_needed') return `please confirm the wattage (${u.options.join(' / ')})`;
  if (u.reason === 'watt_not_available') return `${it.watt} is not available (available: ${u.options.join(' / ')})`;
  if (u.reason === 'type_not_available') return `that light colour option is not available${it.watt ? ' in ' + it.watt : ''}`;
  if (u.reason === 'quantity_needed') return 'please confirm the quantity';
  if (u.reason === 'colour_needed') return `please confirm the body colour (${u.options.join(' / ')})`;
  if (u.reason === 'colour_not_available') return `that colour is not available (available: ${u.options.join(' / ')})`;
  return null; // price_not_available, team_confirm, variant_unclear -> the team follows up
}
function resume(s, out) { if (s.held) { const e = s.held; s.held = null; return processEnquiry(s, e, out); } return makeQuote(s, out); }

function processEnquiry(s, enq, out) {
  if (!s.name) { s.held = enq; s.awaiting = 'name'; out.actions.push(T('May I have your name for the quotation, please?')); return true; }
  if (s.channel === 'web' && !s.phone) { s.held = enq; s.awaiting = 'phone'; out.actions.push(T('May I have your mobile number, please? Our team will use it to follow up on your quotation.')); return true; }
  const team = new Map(), qItems = [];
  const toTeam = (label) => team.set(label, (team.get(label) || 0) + 1);
  const label = (it) => (it.model && /^AU-/.test(it.model) ? it.model : (it.name ? it.name.toUpperCase() : (it.model || `Item ${it.n}`)));
  for (const it of enq.items) {
    const model = it.model || cat.findByName(it.name);
    if (!model) { toTeam(label(it)); continue; }
    if (!cat.optionsFor(model).priced) { toTeam(label({ ...it, model })); continue; }
    qItems.push({ ...it, model });
  }
  const r = cat.quoteFromSpecs(qItems);
  const pending = [];
  for (const u of r.unresolved) { const it = qItems[u.i]; const t = reasonText(u, it); if (t) pending.push(`${label(it)}: ${t}`); else toTeam(label(it)); }
  const total = enq.items.length;
  const teamList = [...team.entries()].map(([k, n]) => (n > 1 ? `${k} (${n} items)` : k));
  const Q = require('./quote');
  const parts = [];
  if (r.lines.length) {
    const meta = Q.newQuoteMeta();
    out.actions.push({ type: 'quote', q: r, meta, cust: { name: s.name, company: s.company, phone: s.phone || s.waPhone, project: s.project } });
    parts.push(`Thank you, ${b(s.name)}. Your quotation ${b(meta.number)} is attached (${r.lines.length === total ? r.lines.length + (total > 1 ? ' items' : ' item') : r.lines.length + ' of ' + total + ' items'}).`, '', `Total: ${inr(r.grand_total)} (inclusive of taxes). Valid until ${meta.valid_until}.`);
    out.notices.push(`Quotation ${meta.number}\n${s.name}${s.project ? ', ' + s.project : ''} (${contactOf(s)})\n` + r.lines.map((l) => `- ${l.qty} x ${l.description} @ ${inr(l.rate)}`).join('\n') + `\nTotal: ${inr(r.grand_total)}`);
  } else parts.push(`Thank you, ${b(s.name)}. Your enquiry for ${total} item${total > 1 ? 's' : ''} has been received.`);
  if (teamList.length) { parts.push('', `Our team will reach out to you shortly with the price for: ${teamList.slice(0, 10).join(', ')}${teamList.length > 10 ? ` and ${teamList.length - 10} more` : ''}.`); }
  if (pending.length) parts.push('', 'To complete these items, please confirm:', ...pending.slice(0, 8).map((x) => '\u2022 ' + x), ...(pending.length > 8 ? [`\u2022 and ${pending.length - 8} more`] : []));
  if (r.lines.some((l) => l.cctMissing)) parts.push('', 'Where the light colour was not mentioned, the quotation is based on single colour. Please tell me if any item should be 3-in-1 or tunable.');
  if (r.lines.length) parts.push('', 'Our team will also confirm availability and delivery.');
  out.actions.push(T(parts.join('\n')));
  if (teamList.length || pending.length) out.notices.push(`[price_on_request] ${s.name} (${contactOf(s)}) enquiry follow-up\nTeam: ${teamList.join(', ') || '-'}\nCustomer to confirm: ${pending.join(' | ') || '-'}`);
  s.cart = []; s.awaiting = null; s.current = null; s.draft = {}; s.greeted = true;
  return true;
}

function handle({ from, waName, text, brochureLink, channel }) {
  const s = sess(from, waName, channel); s.waPhone = s.channel === 'web' ? '' : from;
  const out = { handled: true, actions: [], notices: [] };
  const t = String(text || '').trim();
  if (!t) return { handled: false };

  // 1. enquiry message (website cart or a long pasted list)
  const enq = parseEnquiry(t);
  if (enq) {
    const c = enq.customer;
    if (c.name) { s.name = cleanName(c.name) || s.name; s.nameGiven = true; }
    const digits = String(c.phone || '').replace(/\D/g, ''); const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    if (/^[6-9]\d{9}$/.test(ten)) s.phone = ten;
    if (c.company) s.company = c.company; if (c.project) s.project = c.project;
    processEnquiry(s, enq, out);
    return out;
  }

  // 2a. website chat: mobile number requested before the quotation
  if (s.awaiting === 'phone') {
    const d = t.replace(/\D/g, ''); const ten = d.length === 12 && d.startsWith('91') ? d.slice(2) : d;
    if (/^[6-9]\d{9}$/.test(ten)) { s.phone = ten; s.awaiting = null; resume(s, out); return out; }
    out.actions.push(T('Please enter a valid 10-digit mobile number, for example 9876543210.')); return out;
  }
  // 2b. website chat: the greeting asked for the visitor's name
  if (s.awaiting === 'webname') {
    s.awaiting = null;
    const nm = cleanName(t.replace(/^(my name is|i am|i'm|this is|mera naam|naam)\s+/i, ''));
    const isName = nm && nm.split(' ').length <= 4 && !/\d/.test(nm) && !/[?]/.test(t) && !GREET.test(t) && !BROCHURE.test(t) && !CATEGORY.test(t) && !PRICEQ.test(t);
    if (isName) { s.name = nm; s.nameGiven = true; out.actions.push(T(`Thank you, ${b(s.name)}. Which product are you looking for? For example: COB, Downlight, Cylinder, Track Light, Panel or Flood Light. If you have already chosen a model, please send its code, for example ${b('AU-101')}.`)); return out; }
  }
  // 2. awaiting the customer's name for the quotation
  if (s.awaiting === 'name') {
    const nm = cleanName(t.replace(/^(my name is|i am|i'm|this is|mera naam|naam)\s+/i, ''));
    if (nm && nm.split(' ').length <= 4 && !/\d/.test(nm)) { s.name = nm; s.nameGiven = true; s.awaiting = null; resume(s, out); return out; }
  }

  // 3. plain greeting
  if (GREET.test(t)) {
    if (!s.greeted) {
      s.greeted = true;
      const url = brochureLink || brochureUrl();
      if (url) { out.actions.push({ type: 'document', link: url, filename: 'AuraFit-Catalogue-2026.pdf', caption: 'AuraFit Lights - Catalogue 2026' }); s.brochureAt = Date.now(); }
      const intro = `${greetLine(s)}\n\nI am Aura, your virtual assistant for products, quotations and support.${url ? ' Our brochure is attached for your reference.' : ''}`;
      if (s.channel === 'web' && !s.name) { s.awaiting = 'webname'; out.actions.push(T(`${intro}\n\nMay I know your name, please?`)); }
      else out.actions.push(T(`${intro}\n\nWhich product are you looking for? For example: COB, Downlight, Cylinder, Track Light, Panel or Flood Light. If you have already chosen a model, please send its code, for example ${b('AU-101')}.`));
    }
    else out.actions.push(T(`Hello${who(s)}, how may I assist you?`));
    return out;
  }

  // 4. product codes
  const bareOk = !s.awaiting || s.awaiting === 'more';
  const f = cat.findModels(t, bareOk);
  if (f.models.length || f.unknown.length) {
    if (f.unknown.length && !f.models.length) {
      out.actions.push(T(withGreeting(s, `Thank you. Our team will reach out to you shortly regarding ${f.unknown.map(b).join(', ')}.`)));
      out.notices.push(`[lead] ${s.name || from} (${contactOf(s)}) asked about ${f.unknown.join(', ')}: "${t.slice(0, 120)}"`);
      return out;
    }
    const sp = cat.parseSpecs(t, false);
    if (f.models.length === 1) { const rw = cat.resolveWatt(sp, cat.optionsFor(f.models[0]).watts); sp.watt = rw.watt; sp.qty = rw.qty; }
    if (PRICEQ.test(t)) { f.models.slice(0, 3).forEach((m, i) => out.actions.push(T((i === 0 ? '' : '') + priceReply(m, sp.watt ? cat.normWatt(sp.watt) : null)))); if (s.cart.length) out.actions.push(T(MORE_PROMPT)); return out; }
    if (f.models.length === 1 && (sp.qty || sp.watt || sp.cct || sp.hint)) {
      s.current = f.models[0]; s.draft = { watt: sp.watt, cct: sp.cct, colour: sp.colour, qty: sp.qty, hint: sp.hint };
      if (!applyDefaults(s)) { out.actions.push(T(`Thank you. Our team will reach out to you shortly regarding ${b(s.current)}.`)); out.notices.push(`[price_on_request] ${s.name || from} (${contactOf(s)}) asked about ${s.current}`); s.current = null; return out; }
      const m = missing(cat.optionsFor(s.current), s.draft);
      if (m) { s.awaiting = m; out.actions.push(cardAction(s.current, ask(cat.optionsFor(s.current), m))); return out; }
      finishAndQuote(s, out, t); return out;
    }
    const shown = f.models.slice(0, 3);
    shown.forEach((m, i) => {
      const o = cat.optionsFor(m);
      const last = i === shown.length - 1;
      out.actions.push(cardAction(m, last ? (o.priced ? 'Please share the wattage, light colour, body colour and quantity you need.' : 'Our team will share the price shortly. Please share the quantity you need.') : ''));
    });
    if (shown.length === 1) { s.current = shown[0]; s.draft = {}; s.awaiting = 'specs'; if (!cat.optionsFor(s.current).priced) { s.pendingTeam = true; out.notices.push(`[price_on_request] ${s.name || from} (${contactOf(s)}) asked about ${s.current}`); s.current = null; s.awaiting = null; } }
    else { s.current = null; out.actions.push(T('Please tell me which model you would like to proceed with.')); }
    if (f.unknown.length) out.actions.push(T(`Our team will reach out to you shortly regarding ${f.unknown.map(b).join(', ')}.`));
    if (!s.greeted) { s.greeted = true; out.actions.unshift(T(greetLine(s))); }
    return out;
  }

  // 5. brochure request
  if (BROCHURE.test(t)) { brochure(s, out, brochureLink); return out; }

  // 6. ADD / QUOTE after a model was noted
  if (s.awaiting === 'more' && s.cart.length) {
    if (ADD.test(t) && !/quot/i.test(t)) { s.awaiting = null; out.actions.push(T('Please send me the next product code, for example AU-102.')); return out; }
    if (FINISH.test(t)) { makeQuote(s, out); return out; }
    if (YES.test(t)) { out.actions.push(T(MORE_PROMPT)); return out; }
  }

  // 7. specs for the current product
  if (s.current) {
    const o = cat.optionsFor(s.current);
    const sp = cat.parseSpecs(t, s.awaiting === 'qty' || (s.draft.watt && (s.draft.cct || s.draft.hint || !optionsText(o).length)));
    { const rw = cat.resolveWatt(sp, o.watts); sp.watt = rw.watt; sp.qty = rw.qty; }
    if (!sp.watt && /^\s*\d+(\.\d+)?\s*w?\s*$/i.test(t) && s.awaiting === 'watt') { const w = String(parseFloat(t)) + 'W'; if (cat.findWatt(o.watts, w)) sp.watt = w; }
    if (!sp.cct && !sp.hint && s.awaiting === 'cct') for (const [re, k] of CCT_WORDS) if (re.test(t) && (!o.cct.length || o.cct.includes(k) || (k === '6500K' && o.cct.includes('6000K')))) { sp.cct = o.cct.includes(k) ? k : o.cct.find((x) => x === '6000K'); break; }
    if (sp.watt || sp.cct || sp.colour || sp.qty || sp.hint) {
      const d = s.draft;
      if (sp.watt) { if (o.watts.length && !cat.findWatt(o.watts, sp.watt)) { out.actions.push(T(`${sp.watt} is not available for ${b(s.current)}. ${ask(o, 'watt')}`)); return out; } d.watt = sp.watt; }
      if (sp.cct) { if (!/\//.test(sp.cct) && o.cct.length && !o.cct.includes(sp.cct)) { out.actions.push(T(`${sp.cct} is not available for ${b(s.current)}. ${ask(o, 'cct')}`)); return out; } d.cct = sp.cct; d.hint = sp.hint || d.hint; }
      else if (sp.hint) { if ((sp.hint === 'three_in_one' && !o.types.three) || (sp.hint === 'dimmable_tunable' && !o.hasTunable)) { out.actions.push(T(`That option is not available for ${b(s.current)}. ${ask(o, 'cct')}`)); return out; } d.hint = sp.hint; d.cct = null; }
      if (sp.colour) d.colour = sp.colour;
      if (sp.qty) d.qty = sp.qty;
      applyDefaults(s);
      const m = missing(o, d);
      if (m) { s.awaiting = m; out.actions.push(T(ask(o, m))); return out; }
      finishAndQuote(s, out, t); return out;
    }
  }

  // 8. category interest -> brochure first
  if (CATEGORY.test(t) && !/\?/.test(t) && t.split(/\s+/).length <= 12 && !PRICEQ.test(t)) { brochure(s, out, brochureLink); return out; }

  return { handled: false };
}

function brochure(s, out, link) {
  const url = link || brochureUrl();
  const first = !s.brochureAt || Date.now() - s.brochureAt > 30 * 60 * 1000;
  if (url && first) { out.actions.push({ type: 'document', link: url, filename: 'AuraFit-Catalogue-2026.pdf', caption: 'AuraFit Lights - Catalogue 2026' }); s.brochureAt = Date.now(); }
  const body = first && url
    ? `Please go through our brochure and select the product you like.\n\nKindly send me the product code, for example ${b('AU-101')} or ${b('AU-102')}, and I will share the available options.`
    : `Kindly send me the product code, for example ${b('AU-101')} or ${b('AU-102')}, and I will share the available options.`;
  out.actions.push(T(withGreeting(s, body)));
}

// short summary of the session for the AI when it has to take over
function context(from) {
  const s = sessions.get(from); if (!s) return '';
  const bits = [];
  if (s.current) bits.push(`Current product: ${s.current}${Object.keys(s.draft).length ? ' draft ' + JSON.stringify(s.draft) : ''}`);
  if (s.cart.length) bits.push('Items noted for the quotation: ' + s.cart.map(lineText).join('; ').replace(/\*/g, ''));
  bits.push(s.brochureAt ? 'Brochure already sent' : 'Brochure not sent yet');
  return bits.join('. ');
}
function setCurrent(from, model) { const s = sessions.get(from); if (s) { s.current = model; s.draft = {}; s.awaiting = 'specs'; } }
const markGreeted = (from) => { const s = sessions.get(from); if (s) s.greeted = true; };
const isFirst = (from) => { const s = sessions.get(from); return !s || !s.greeted; };

const nameFor = (from) => { const s = sessions.get(from); return s ? s.name : ''; };
const contactFor = (from) => { const s = sessions.get(from); return s ? contactOf(s) : `+${from}`; };
module.exports = { nameFor, contactFor, handle, cardAction, setCurrent, context, cleanName, dayPart, brochureUrl, markGreeted, isFirst, parseEnquiry, sessions };
