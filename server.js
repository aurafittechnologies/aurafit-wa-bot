// AuraFit WhatsApp bot - webhook server for the WhatsApp Cloud API (Meta).
// Order of work for every customer message: guided flow (instant) -> Groq AI -> polite team follow-up.
const express = require('express');
const path = require('path');
const flow = require('./flow');
const ai = require('./ai');
const Q = require('./quote');

const {
  VERIFY_TOKEN, ACCESS_TOKEN, PHONE_NUMBER_ID,
  OWNER_NUMBER, // your own WhatsApp number (country code, no +) to get quotation and lead alerts
  GROQ_API_KEY, GRAPH_VERSION = 'v21.0', PORT = 3000,
} = process.env;

const app = express();
app.use(express.json());

const seen = new Set();   // message ids already handled (Meta can retry)
const queues = new Map(); // phone -> promise chain, so one customer's messages run in order
const API = () => `https://graph.facebook.com/${GRAPH_VERSION}/${PHONE_NUMBER_ID}`;

async function graph(payload, quiet) {
  const res = await fetch(`${API()}/messages`, {
    method: 'POST', headers: { Authorization: `Bearer ${ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
  });
  if (!res.ok && !quiet) console.error('Send failed', res.status, await res.text());
  return res.ok;
}

async function uploadMedia(buffer, filename, mime) {
  const fd = new FormData();
  fd.append('messaging_product', 'whatsapp'); fd.append('type', mime);
  fd.append('file', new Blob([buffer], { type: mime }), filename);
  const res = await fetch(`${API()}/media`, { method: 'POST', headers: { Authorization: `Bearer ${ACCESS_TOKEN}` }, body: fd });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.id) throw new Error('Media upload failed ' + res.status + ' ' + JSON.stringify(j));
  return j.id;
}

function chunks(text, max = 3800) {
  const out = []; let rest = String(text);
  while (rest.length > max) { let cut = rest.lastIndexOf('\n', max); if (cut < max / 2) cut = max; out.push(rest.slice(0, cut)); rest = rest.slice(cut).replace(/^\n/, ''); }
  if (rest.trim()) out.push(rest);
  return out;
}

async function sendQuote(to, a) {
  const fname = `AuraFit-Quotation-${a.meta.number.replace(/\//g, '-')}.pdf`;
  try {
    const id = await uploadMedia(Q.quotePdf(a.q, a.meta, a.cust), fname, 'application/pdf');
    const ok = await graph({ to, type: 'document', document: { id, filename: fname, caption: `Quotation ${a.meta.number}\nGrand Total: ${Q.inr(a.q.grand_total)}\nValid till ${a.meta.valid_until}` } });
    if (ok) return;
  } catch (e) { console.error('Quotation PDF failed, sending as text:', e.message); }
  for (const c of chunks(Q.quoteText(a.q, a.meta, a.cust))) await graph({ to, type: 'text', text: { body: c, preview_url: false } });
}

// raw: true = message written by our own code (already clean); everything from the AI is cleaned by ai.plain
async function send(to, a, name) {
  const tidy = (t) => (a.raw ? t : ai.plain(t, { name: flow.cleanName(name) }));
  if (a.type === 'text') { for (const c of chunks(tidy(a.body))) await graph({ to, type: 'text', text: { body: c, preview_url: false } }); return; }
  if (a.type === 'image') return graph({ to, type: 'image', image: { link: a.link, ...(a.caption ? { caption: tidy(a.caption).slice(0, 1000) } : {}) } });
  if (a.type === 'document') return graph({ to, type: 'document', document: { link: a.link, filename: a.filename, ...(a.caption ? { caption: a.caption } : {}) } });
  if (a.type === 'quote') return sendQuote(to, a);
}

async function notifyOwner(text) {
  console.log('TEAM ALERT:', text.replace(/\n/g, ' | '));
  if (!OWNER_NUMBER) return;
  // WhatsApp only delivers this if the owner messaged the bot in the last 24 hours.
  await send(OWNER_NUMBER, { type: 'text', body: `AuraFit alert\n${text}`, raw: true }).catch(() => {});
}

app.get('/', (_req, res) => res.send('AuraFit WhatsApp bot is running'));
app.get('/brochure.pdf', (_req, res) => res.sendFile(path.join(__dirname, 'brochure.pdf')));

app.get('/webhook', (req, res) => { // Meta calls this once to verify the webhook
  if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === VERIFY_TOKEN) return res.status(200).send(req.query['hub.challenge']);
  res.sendStatus(403);
});

function enqueue(key, fn) {
  const next = (queues.get(key) || Promise.resolve()).then(fn).catch((e) => console.error(e));
  queues.set(key, next);
  next.finally(() => { if (queues.get(key) === next) queues.delete(key); });
}

app.post('/webhook', (req, res) => {
  res.sendStatus(200); // answer Meta right away, then work
  try {
    for (const ch of (req.body.entry || []).flatMap((e) => e.changes || [])) {
      const msgs = (ch.value && ch.value.messages) || [];
      const names = {};
      ((ch.value && ch.value.contacts) || []).forEach((c) => (names[c.wa_id] = c.profile && c.profile.name));
      for (const m of msgs) {
        if (seen.has(m.id)) continue;
        seen.add(m.id); if (seen.size > 5000) seen.clear();
        const from = m.from;
        const text = m.type === 'text' ? m.text.body
          : m.type === 'interactive' ? (m.interactive.button_reply || m.interactive.list_reply || {}).title
          : m.type === 'button' ? m.button.text
          : m.type === 'image' && m.image && m.image.caption ? m.image.caption : '';
        enqueue(from, () => process_(from, names[from], text, m.type, m.id));
      }
    }
  } catch (e) { console.error(e); }
});

// The brain: guided flow first (instant), then Groq AI, then a polite team follow-up. Used by WhatsApp and the website chat.
async function brain({ from, name, text, channel }) {
  try {
    const r = flow.handle({ from, waName: name, text, channel });
    if (r.handled) { console.log(`[${from}] FLOW "${text.slice(0, 60).replace(/\n/g, ' ')}" -> ${r.actions.length} messages`); return { actions: r.actions, notices: r.notices }; }
  } catch (e) { console.error('Flow error:', e); }
  if (GROQ_API_KEY) {
    try {
      const r = await ai.respond({ from, name, text, channel });
      console.log(`[${from}] AI "${text.slice(0, 60).replace(/\n/g, ' ')}" -> ${r.actions.length} attachments + reply`);
      return { actions: [...r.actions, ...(r.reply ? [{ type: 'text', body: r.reply }] : [])], notices: r.notices };
    } catch (e) { console.error('AI failed:', e.message); }
  }
  return {
    actions: [{ type: 'text', raw: true, body: `Thank you for your message${name ? ', ' + flow.cleanName(name) : ''}. Our team will reach out to you shortly.` }],
    notices: [`[follow_up] ${flow.cleanName(name) || 'Customer'} (${flow.contactFor(from)}) wrote: "${text.slice(0, 300)}"`],
  };
}

async function process_(from, name, text, type, msgId) {
  graph({ status: 'read', message_id: msgId, typing_indicator: { type: 'text' } }, true).catch(() => {});
  if (!text) {
    await send(from, { type: 'text', raw: true, body: 'Thank you for your message. At present I can read text messages only. Please type your requirement, such as the product code, quantity and city, and I will assist you.' });
    await notifyOwner(`Customer ${name || ''} (+${from}) sent a ${type} message. Please check WhatsApp.`);
    return;
  }
  const r = await brain({ from, name, text, channel: 'wa' });
  for (const a of r.actions) await send(from, a, name);
  for (const n of r.notices || []) await notifyOwner(n);
}

require('./web').mount(app, brain, notifyOwner); // website chat widget API

app.listen(PORT, () => {
  console.log(`AuraFit bot listening on ${PORT}`);
  console.log(`AI: ${GROQ_API_KEY ? 'Groq enabled (' + (process.env.GROQ_MODEL || 'openai/gpt-oss-120b') + ')' : 'OFF - set GROQ_API_KEY'} | team alerts: ${OWNER_NUMBER ? 'on' : 'OFF - set OWNER_NUMBER'} | quotation shows MRP: ${String(process.env.SHOW_MRP).toLowerCase() === 'true' ? 'yes' : 'no'}`);
});
