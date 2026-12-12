// Offline test: simulates Groq and WhatsApp, no keys or internet needed. Run: npm test
process.env.VERIFY_TOKEN = 't'; process.env.ACCESS_TOKEN = 'test-token'; process.env.PHONE_NUMBER_ID = '123';
process.env.OWNER_NUMBER = '919000000000'; process.env.GROQ_API_KEY = 'test-groq'; process.env.PORT = '3999';
process.env.RENDER_EXTERNAL_URL = 'https://aurafit-wa-bot.onrender.com'; process.env.WEB_ORIGINS = 'https://www.aurafittechnologies.com,http://localhost:4000';
const realFetch = global.fetch;
const sent = []; const groqSeen = []; let script = [];
global.fetch = async (url, opts = {}) => {
  url = String(url);
  if (url.includes('api.groq.com')) {
    const step = script.shift(); if (!step) return new Response('{"error":"no step"}', { status: 500 });
    const body = JSON.parse(opts.body); groqSeen.push(body);
    return new Response(JSON.stringify({ choices: [{ message: typeof step === 'function' ? step(body) : step }] }), { status: 200 });
  }
  if (url.includes('graph.facebook.com')) {
    if (url.endsWith('/media')) { sent.push({ media_upload: true }); return new Response(JSON.stringify({ id: 'MEDIA1' }), { status: 200 }); }
    sent.push(JSON.parse(opts.body)); return new Response('{}', { status: 200 });
  }
  return realFetch(url, opts);
};
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const tools = (...c) => ({ role: 'assistant', content: null, tool_calls: c });
const say = (t) => ({ role: 'assistant', content: t });
require('./server');
let n = 0;
async function customer(from, name, text, steps = []) {
  script = steps; sent.length = 0;
  await realFetch('http://localhost:3999/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: from, profile: { name } }], messages: [{ id: 'm' + ++n, from, type: 'text', text: { body: text } }] } }] }] }) });
  await new Promise((r) => setTimeout(r, 350));
  return sent.filter((s) => (s.type || s.media_upload) && s.to !== '919000000000');
}
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok  ', m); };
const txt = (o) => o.filter((s) => s.type === 'text').map((s) => s.text.body).join('\n');
(async () => {
  await new Promise((r) => setTimeout(r, 300));
  const A = '919111111111';
  let o = await customer(A, 'RAHUL SHARMA', 'Hi');
  ok(/Rahul Sharma/.test(txt(o)) && /Welcome to AuraFit/.test(txt(o)) && !/\*\*/.test(txt(o)), 'greeting personalised, no double stars');
  ok(o.some((s) => s.type === 'document' && /brochure\.pdf$/.test(s.document.link)) && /aurafittechnologies\.com/.test(txt(o)) && /brochure is attached/i.test(txt(o)), 'greeting attaches the brochure PDF and mentions the website');
  o = await customer(A, 'RAHUL SHARMA', 'I want COB');
  ok(!o.some((s) => s.type === 'document') && /product code/.test(txt(o)), 'brochure already sent in the greeting is not sent twice');
  o = await customer('919888888888', 'Neha', 'I want COB');
  ok(o.some((s) => s.type === 'document' && /brochure\.pdf$/.test(s.document.link)) && /product code/.test(txt(o)), 'COB -> brochure first, then asks for product code');
  o = await customer(A, 'RAHUL SHARMA', '101');
  ok(o.some((s) => s.type === 'image' && /AU-101/.test(s.image.caption)), '"101" -> AU-101 product card with photo');
  await customer(A, 'RAHUL SHARMA', '12w'); await customer(A, 'RAHUL SHARMA', '4000k'); await customer(A, 'RAHUL SHARMA', 'white');
  o = await customer(A, 'RAHUL SHARMA', '10');
  ok(/ADD/.test(txt(o)) && /QUOTE/.test(txt(o)), 'asks ADD or QUOTE after specs');
  o = await customer(A, 'RAHUL SHARMA', 'quote');
  const doc = o.find((s) => s.type === 'document' && s.document.id === 'MEDIA1');
  ok(o.some((s) => s.media_upload) && doc && /3,780\.00/.test(doc.document.caption) && !/MRP/i.test(doc.document.caption), 'quotation PDF sent, total 3,780.00, no MRP in caption');
  const enq = 'Hello AuraFit team, I would like to enquire about the following products:\n\n1. Nova (Model AU-107) \u2014 COB Spot Light\n    Wattage: 7W | CCT: 4000K | Colour: RG-BLK | Qty: 7\n2. Wave (Model AU-118) \u2014 COB Spot Light\n    Wattage: 7W | CCT: 5000K | Colour: WH | Qty: 7\n\nCustomer Name: Faizan\nContact Number: 93453184348\n\nPlease share pricing and availability. Thank you.';
  o = await customer('919222222222', 'faizan', enq);
  const d2 = o.find((s) => s.type === 'document' && s.document.id === 'MEDIA1');
  ok(d2 && /7,434\.00/.test(d2.document.caption) && /Faizan/.test(txt(o)), 'website enquiry -> instant quotation PDF, total 7,434.00');
  o = await customer('919333333333', 'Ravi', 'AU-999');
  ok(/team will reach out/i.test(txt(o)) && !/sorry/i.test(txt(o)), 'unknown code -> "team will reach out", never "sorry"');
  // AI path
  groqSeen.length = 0;
  o = await customer('919444444444', 'Meena', 'Which light is best for a kitchen?', [
    tools(call('a', 'search_products', { query: 'downlight' })),
    tools(call('b', 'notify_team', { kind: 'lead', details: 'kitchen lighting' })),
    (b) => { const r = JSON.parse(b.messages.filter((m) => m.role === 'tool').pop().content); return say(`Thank you, **Meena**. For a kitchen I suggest **AU-201**. Ref ${r.reference}.\n\n- Neutral white\n- Dimmable`); },
  ]);
  const toolText = JSON.stringify(groqSeen.flatMap((b) => b.messages.filter((m) => m.role === 'tool')));
  ok(!/mrp|special/i.test(toolText), 'MRP never reaches the AI');
  ok(/\*Meena\*/.test(txt(o)) && !/\*\*/.test(txt(o)) && /\u2022 Dimmable/.test(txt(o)), 'AI reply cleaned: single-star name highlight, bullets, no **');
  // AI create_quotation
  o = await customer('919555555555', 'Sunil', 'Please prepare a quotation for 5 pieces of the Glow spot light 7W 3000K white', [
    tools(call('c', 'create_quotation', { customer_name: 'Sunil', items: [{ model: 'AU-103', watt: '7W', cct: '3000K', colour: 'WH', quantity: 5 }] })),
    say('Your quotation is attached. Our team will confirm availability.'),
  ]);
  ok(o.some((s) => s.media_upload) && /attached/.test(txt(o)), 'AI create_quotation sends the PDF');
  o = await customer('919777777777', 'Vikram', 'quote 5 pcs AU-103 7W 3000K white');
  ok(o.some((s) => s.media_upload) && !/ADD/.test(txt(o)), 'message with code, specs and "quote" -> quotation immediately');
  // large enquiry: quote everything possible in one go, list the rest
  const rows = [['AU-101', '12W', 'BODY COL-WH', 3], ['AU-103', '7W', 'BODY COL-BK', 5], ['AU-107', '12W', 'BODY COL-GBK', 2], ['AU-110', '3W', 'BODY COL-BK', 6], ['AU-112', '12W', 'BODY COL-GBK', 2], ['AU-118', '12W', 'BODY COL-BK, REFLECTOR COL.-MB', 4], ['AU-132', '7W', 'BODY COL-BK', 2], ['AU-138', '2X12W', 'BODY COL-BK', 2], ['AU-203', '18W', 'BODY COL-WH, REFLECTOR COL.-GBK', 3], ['AU-205', '12W', 'BODY COL-BK', 2], ['AU-ZB', '15W', 'BODY COL-BK', 2], ['AU-503', '10W', 'BODY COL-BK', 2], ['LED STRIP', '', '', 2], ['LED STRIP', '', '', 1], ['M05 TR03 CONCEAL', '', '', 3], ['ALUMINIUM CHANNEL', '', '', 4], ['AU-118', '18W', 'BODY COL-WH', 1], ['AU-101', '', 'BODY COL-WH', 4]];
  let big = 'Hello AuraFit team, I would like to enquire about the following products:\n\n';
  rows.forEach((r, i) => { big += `${i + 1}.  ${r[0]}\nWattage: ${r[1] || '-'} | Specification: ${r[2] || '-'} | Qty: ${r[3]}\n\n`; });
  big += 'Customer Name: Faizan\nContact Number: 9345318434\n\nPlease share pricing and availability. Thank you.';
  o = await customer('919121212121', 'faizan', big);
  const bq = o.find((s) => s.type === 'document' && s.document.id === 'MEDIA1');
  ok(bq && /19,692\.00/.test(bq.document.caption), 'big enquiry (18 items): one quotation, total 19,692.00 (' + (bq && bq.document.caption.split('\n')[1]) + ')');
  ok(/11 of 18 items/.test(txt(o)) && /AU-ZB/.test(txt(o)) && /LED STRIP \(2 items\)/.test(txt(o)) && /AU-118: 18W is not available/.test(txt(o)) && /AU-101: please confirm the wattage/.test(txt(o)), 'big enquiry: team items and items to confirm are listed, nothing is dropped');
  ok(!/Which light colour/.test(txt(o)), 'big enquiry: no question blocks the quotation');
  o = await customer('919131313131', 'Amit', 'Customer Name: Amit\nContact: 9876501234\n1. AU-110 | Wattage: 3W | Specification: RG | Qty: 2\n2. AU-130 | Wattage: 12W | Specification: BODY COL-GBK | Qty: 1\n3. AU-110 | Wattage: 3W | Qty: 1');
  ok(/colour/.test(txt(o)) && o.some((s) => s.media_upload), 'finish decides the price: AU-110 RG and AU-130 GBK quoted, missing colour is asked');
  // website chat API
  const SITE = 'https://www.aurafittechnologies.com'; const sidW = 'a1b2c3d4e5f6a7b8c9d0e1f2';
  const web = async (text, origin = SITE, sid = sidW) => { const r = await realFetch('http://localhost:3999/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ sid, text }) }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
  const wtxt = (r) => (r.json.messages || []).filter((m) => m.type === 'text').map((m) => m.text).join('\n');
  let w = await web('Hi');
  ok(w.status === 200 && (w.json.messages || []).some((m) => m.type === 'file' && /brochure\.pdf$/.test(m.url)) && /May I know your name/.test(wtxt(w)), 'website chat: greeting + brochure + asks the name');
  w = await web('Hi', 'https://evil.example.com'); ok(w.status === 403, 'website chat: other websites are blocked');
  w = await web('Rahul Sharma'); ok(/Thank you, \*Rahul Sharma\*/.test(wtxt(w)), 'website chat: name captured and used');
  w = await web('AU-101 12w 4000k white 10 pcs quote'); ok(/mobile number/.test(wtxt(w)), 'website chat: asks the mobile number before the quotation');
  sent.length = 0;
  w = await web('98765 43210');
  const qf = (w.json.messages || []).find((m) => m.type === 'file');
  ok(qf && /\/file\?t=[a-f0-9]{32}$/.test(qf.url), 'website chat: quotation returned as a download link');
  const pdfRes = await realFetch(qf.url.replace('https://aurafit-wa-bot.onrender.com', 'http://localhost:3999'));
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  ok(pdfRes.status === 200 && pdfBuf.slice(0, 4).toString() === '%PDF' && pdfBuf.length > 50000, 'website chat: quotation PDF downloads (' + pdfBuf.length + ' bytes)');
  await new Promise((r) => setTimeout(r, 300));
  ok(sent.some((s) => s.to === '919000000000' && /website chat/.test(s.text.body) && /Quotation AFT/.test(s.text.body)), 'website chat: owner alert says "website chat" with the mobile number');
  w = await web('x', SITE, 'bad'); ok(w.status === 400, 'website chat: invalid session rejected');
  const wj = await realFetch('http://localhost:3999/widget.js'); const wjt = await wj.text();
  ok(wj.status === 200 && /aurafitChat/.test(wjt), 'widget.js served');
  // AI failure
  global.fetch = ((orig) => async (u, op) => (String(u).includes('api.groq.com') ? new Response('{"error":"x"}', { status: 404 }) : orig(u, op)))(global.fetch);
  o = await customer('919666666666', 'Anil', 'Do you do custom colours for chandeliers?');
  ok(/team will reach out/i.test(txt(o)), 'AI down -> polite "our team will reach out"');
  const http = await realFetch('http://localhost:3999/brochure.pdf');
  ok(http.status === 200 && (await http.arrayBuffer()).byteLength > 1e6, 'brochure.pdf served');
  process.exit(process.exitCode || 0);
})();
