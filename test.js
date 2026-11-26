// Offline test: simulates Groq and WhatsApp, no keys or internet needed. Run: npm test
process.env.VERIFY_TOKEN = 't'; process.env.ACCESS_TOKEN = 'test-token'; process.env.PHONE_NUMBER_ID = '123';
process.env.OWNER_NUMBER = '919000000000'; process.env.GROQ_API_KEY = 'test-groq'; process.env.PORT = '3999';
process.env.RENDER_EXTERNAL_URL = 'https://aurafit-wa-bot.onrender.com';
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
  // AI failure
  global.fetch = ((orig) => async (u, op) => (String(u).includes('api.groq.com') ? new Response('{"error":"x"}', { status: 404 }) : orig(u, op)))(global.fetch);
  o = await customer('919666666666', 'Anil', 'Do you do custom colours for chandeliers?');
  ok(/team will reach out/i.test(txt(o)), 'AI down -> polite "our team will reach out"');
  const http = await realFetch('http://localhost:3999/brochure.pdf');
  ok(http.status === 200 && (await http.arrayBuffer()).byteLength > 1e6, 'brochure.pdf served');
  process.exit(process.exitCode || 0);
})();
