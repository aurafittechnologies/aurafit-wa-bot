// Website chat API for the AuraFit chat widget (widget.js). Uses the same brain as WhatsApp.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const flow = require('./flow');
const ai = require('./ai');
const Q = require('./quote');

const files = new Map(); // quotation PDFs offered as download links (kept in memory for 2 hours)
const hits = new Map();
const chains = new Map();

const origins = () => String(process.env.WEB_ORIGINS || 'https://www.aurafittechnologies.com,https://aurafittechnologies.com').split(',').map((s) => s.trim()).filter(Boolean);
function cors(req, res) {
  const o = req.headers.origin, list = origins(), any = list.includes('*');
  if (!o || !(any || list.includes(o))) return false;
  res.setHeader('Access-Control-Allow-Origin', any ? '*' : o);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  return true;
}
function limited(key, max, windowMs) {
  const now = Date.now(); const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) { hits.set(key, arr); return true; }
  arr.push(now); hits.set(key, arr); if (hits.size > 5000) hits.clear();
  return false;
}
function runQueued(key, fn) { // one visitor's messages are handled in order
  const prev = chains.get(key) || Promise.resolve();
  const run = prev.catch(() => {}).then(fn);
  const tail = run.catch(() => {});
  chains.set(key, tail); tail.then(() => { if (chains.get(key) === tail) chains.delete(key); });
  return run;
}
function baseUrl(req) { return (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `https://${req.headers.host}`).replace(/\/$/, ''); }

function toWeb(a, name, base) {
  if (a.type === 'text') return { type: 'text', text: a.raw ? a.body : ai.plain(a.body, { name }) };
  if (a.type === 'image') return { type: 'image', url: a.link, caption: a.caption ? (a.raw ? a.caption : ai.plain(a.caption, { name })) : '' };
  if (a.type === 'document') return { type: 'file', url: a.link, name: a.filename, caption: a.caption || '' };
  if (a.type === 'quote') {
    const fname = `AuraFit-Quotation-${a.meta.number.replace(/\//g, '-')}.pdf`;
    const token = crypto.randomBytes(16).toString('hex');
    for (const [k, v] of files) if (v.exp < Date.now()) files.delete(k);
    if (files.size > 300) files.clear();
    files.set(token, { buf: Q.quotePdf(a.q, a.meta, a.cust), name: fname, exp: Date.now() + 2 * 3600 * 1000 });
    return { type: 'file', url: `${base}/file?t=${token}`, name: fname, caption: `Quotation ${a.meta.number}` };
  }
  return null;
}

function mount(app, brain, notifyOwner) {
  app.get('/widget.js', (_req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(fs.readFileSync(path.join(__dirname, 'widget.js'), 'utf8'));
  });
  app.options('/api/chat', (req, res) => { cors(req, res); res.sendStatus(204); });
  app.get('/api/ping', (req, res) => { cors(req, res); res.json({ ok: true }); });
  app.get('/file', (req, res) => {
    const f = files.get(String(req.query.t || ''));
    if (!f || f.exp < Date.now()) return res.status(404).send('This link has expired. Please ask the AuraFit assistant for a new quotation.');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${f.name}"`);
    res.setHeader('Cache-Control', 'private, max-age=600');
    res.end(f.buf);
  });
  app.post('/api/chat', async (req, res) => {
    if (!cors(req, res)) return res.status(403).json({ error: 'origin_not_allowed' });
    const ip = String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim();
    const { sid, text } = req.body || {};
    if (!/^[a-z0-9]{16,40}$/.test(String(sid || '')) || typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'bad_request' });
    if (limited('ip:' + ip, 40, 10 * 60 * 1000) || limited('sid:' + sid, 80, 3600 * 1000)) return res.status(429).json({ error: 'too_many_requests' });
    const from = 'web:' + sid;
    try {
      const r = await runQueued(from, () => brain({ from, name: '', text: text.trim().slice(0, 6000), channel: 'web' }));
      const name = flow.nameFor(from), base = baseUrl(req);
      const messages = r.actions.map((a) => toWeb(a, name, base)).filter(Boolean);
      res.json({ messages });
      for (const n of r.notices || []) await notifyOwner(n);
    } catch (e) {
      console.error('Web chat error:', e);
      res.status(500).json({ error: 'server_error' });
    }
  });
}

module.exports = { mount };
