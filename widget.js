/* AuraFit website chat widget. Add one line to your site:
   <script src="https://aurafit-wa-bot.onrender.com/widget.js" defer></script>            */
(function () {
  if (window.__aurafitChat) return;
  window.__aurafitChat = true;
  var me = document.currentScript || (function () { var s = document.getElementsByTagName('script'); return s[s.length - 1]; })();
  var API = (me && me.getAttribute('data-api')) || (me && me.src ? new URL(me.src).origin : '');
  var PHONE = (me && me.getAttribute('data-phone')) || '+91 93564 47844';
  var BM = parseInt((me && me.getAttribute('data-bottom-mobile')) || '14', 10) || 14; // lift the bubble on phones if the page has a bottom bar
  var GOLD = '#d7aa3a', INK = '#0b0b0b';

  function rid() { var a = new Uint8Array(12); (window.crypto || window.msCrypto).getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  var sid; try { sid = localStorage.getItem('af_sid'); if (!sid) { sid = rid(); localStorage.setItem('af_sid', sid); } } catch (e) { sid = rid(); }
  var msgs = []; try { msgs = JSON.parse(sessionStorage.getItem('af_msgs') || '[]'); } catch (e) { msgs = []; }
  var busy = false, opened = false, greeted = msgs.length > 0;

  try { fetch(API + '/api/ping', { mode: 'cors' }).catch(function () {}); } catch (e) { /* wakes the server before the visitor opens the chat */ }

  var host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483000;right:0;bottom:0;';
  var root = host.attachShadow({ mode: 'open' });
  var logo = '<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path d="M12 2 21.5 21.5h-4.3L12 10.6 6.8 21.5H2.5z" fill="' + GOLD + '"/></svg>';
  root.innerHTML = '<style>' +
    '*{box-sizing:border-box;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif}' +
    '.fab{position:fixed;right:20px;bottom:20px;width:60px;height:60px;border-radius:50%;border:2px solid ' + GOLD + ';background:' + INK + ';cursor:pointer;padding:15px;box-shadow:0 6px 22px rgba(0,0,0,.28);transition:transform .15s}' +
    '.fab:hover{transform:scale(1.06)}' +
    '.win{position:fixed;right:20px;bottom:92px;width:370px;max-width:calc(100vw - 24px);height:560px;max-height:calc(100vh - 110px);background:#fff;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.28);display:none;flex-direction:column;overflow:hidden}' +
    '.win.on{display:flex}' +
    '.hd{background:' + INK + ';color:#fff;padding:14px 16px;display:flex;align-items:center;gap:12px;border-bottom:3px solid ' + GOLD + '}' +
    '.lg{width:34px;height:34px;flex:none}.t{font-weight:600;font-size:15px;letter-spacing:.02em;color:' + GOLD + '}.s{font-size:11.5px;color:#cfcfcf;margin-top:1px}' +
    '.x{margin-left:auto;background:none;border:0;color:#fff;font-size:24px;line-height:1;cursor:pointer;padding:4px 8px}' +
    '.ms{flex:1;overflow-y:auto;padding:14px;background:#faf9f6;display:flex;flex-direction:column;gap:9px}' +
    '.b{max-width:84%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.45;word-wrap:break-word;overflow-wrap:anywhere}' +
    '.b a{color:inherit;text-decoration:underline}' +
    '.bot{align-self:flex-start;background:#f0eee8;color:#1b1b1b;border-bottom-left-radius:4px}' +
    '.me{align-self:flex-end;background:' + INK + ';color:#fff;border-bottom-right-radius:4px;white-space:pre-wrap}' +
    '.img{padding:6px}.img img{display:block;max-width:100%;border-radius:10px;margin-bottom:6px;cursor:pointer}.img .c{padding:2px 6px 4px}' +
    '.file{display:flex;align-items:center;gap:10px;text-decoration:none!important;color:#1b1b1b}' +
    '.file .ic{width:38px;height:44px;background:' + INK + ';color:' + GOLD + ';border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex:none}' +
    '.file .n{font-size:13px;font-weight:600;word-break:break-all}.file .o{font-size:12px;color:#6a5a1f}' +
    '.dots{display:flex;gap:4px;padding:12px 14px}.dots i{width:7px;height:7px;border-radius:50%;background:#9a9a9a;animation:j 1s infinite}.dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}' +
    '@keyframes j{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-4px);opacity:1}}' +
    '.ch{display:flex;flex-wrap:wrap;gap:7px;padding:8px 12px 2px;background:#faf9f6}' +
    '.ch button{border:1px solid ' + INK + ';background:#fff;color:' + INK + ';border-radius:18px;padding:6px 12px;font-size:12.5px;cursor:pointer}.ch button:hover{background:' + INK + ';color:' + GOLD + '}' +
    '.in{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #e6e3da;background:#fff}' +
    '.in textarea{flex:1;border:1px solid #d9d5c9;border-radius:18px;padding:10px 14px;font-size:14px;outline:none;resize:none;height:42px;max-height:120px;font-family:inherit}.in textarea:focus{border-color:' + INK + '}' +
    '.in button{border:0;background:' + INK + ';color:' + GOLD + ';border-radius:22px;padding:0 16px;font-weight:600;font-size:13px;cursor:pointer}.in button:disabled,.in textarea:disabled{opacity:.5;cursor:default}' +
    '.ft{text-align:center;font-size:10.5px;color:#8a8a8a;padding:0 0 8px;background:#fff;letter-spacing:.14em}' +
    '@media(max-width:520px){.win{right:0;bottom:0;width:100%;max-width:100%;height:100%;max-height:100%;border-radius:0}.fab{right:14px;bottom:' + BM + 'px}}' +
    '</style>' +
    '<button class="fab" aria-label="Chat with AuraFit">' + logo + '</button>' +
    '<div class="win" role="dialog" aria-label="AuraFit chat"><div class="hd"><div class="lg">' + logo + '</div><div><div class="t">AURAFIT ASSISTANT</div><div class="s">Products, quotations and support</div></div><button class="x" aria-label="Close chat">&times;</button></div>' +
    '<div class="ms" aria-live="polite"></div><div class="ch"></div>' +
    '<div class="in"><textarea rows="1" placeholder="Type your message..." aria-label="Type your message"></textarea><button class="sd">Send</button></div><div class="ft">AURAFIT TECHNOLOGIES</div></div>';
  // keep the bubble hidden during the site's intro animation, but never for more than 4 seconds
  host.style.setProperty('display', 'none', 'important');
  (function reveal(t0) {
    var locked = document.documentElement.classList.contains('intro-lock');
    if (!locked || Date.now() - t0 > 4000) host.style.removeProperty('display'); else setTimeout(function () { reveal(t0); }, 300);
  })(Date.now());
  document.body.appendChild(host);

  var $ = function (s) { return root.querySelector(s); };
  var win = $('.win'), list = $('.ms'), chips = $('.ch'), input = $('.in textarea'), sendBtn = $('.sd');

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function fmt(t) {
    var h = esc(t).replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>');
    h = h.replace(/((?:https?:\/\/|www\.)[^\s<]+[^\s<.,;:!?)])/g, function (u) { var href = /^www\./.test(u) ? 'https://' + u : u; return '<a href="' + href + '" target="_blank" rel="noopener">' + u + '</a>'; });
    return h.replace(/\n/g, '<br>');
  }
  function node(m) {
    var d = document.createElement('div');
    if (m.r === 'me') { d.className = 'b me'; d.textContent = m.text; return d; }
    if (m.type === 'image') {
      d.className = 'b bot img';
      var a = document.createElement('a'); a.href = m.url; a.target = '_blank'; a.rel = 'noopener';
      var im = document.createElement('img'); im.src = m.url; im.alt = 'Product photo'; im.loading = 'lazy'; a.appendChild(im); d.appendChild(a);
      if (m.caption) { var c = document.createElement('div'); c.className = 'c'; c.innerHTML = fmt(m.caption); d.appendChild(c); }
      return d;
    }
    if (m.type === 'file') {
      d.className = 'b bot';
      var l = document.createElement('a'); l.className = 'file'; l.href = m.url; l.target = '_blank'; l.rel = 'noopener';
      l.innerHTML = '<span class="ic">PDF</span><span><span class="n">' + esc(m.name || 'Document') + '</span><br><span class="o">' + esc(m.caption || 'Document') + ' - tap to open</span></span>';
      d.appendChild(l); return d;
    }
    d.className = 'b bot'; d.innerHTML = fmt(m.text || ''); return d;
  }
  function scroll() { list.scrollTop = list.scrollHeight; }
  function save() { try { sessionStorage.setItem('af_msgs', JSON.stringify(msgs.slice(-60))); } catch (e) { /* private mode */ } }
  function setChips() {
    chips.innerHTML = '';
    var last = ''; for (var i = msgs.length - 1; i >= 0; i--) { if (msgs[i].r === 'bot' && msgs[i].type === 'text') { last = msgs[i].text; break; } if (msgs[i].r === 'me') break; }
    var opts = /Reply \*?ADD\*? to add/.test(last) ? ['ADD', 'QUOTE'] : /Which product are you looking for/.test(last) ? ['COB', 'Downlight', 'Cylinder', 'Track Light', 'Panel', 'Flood Light'] : [];
    opts.forEach(function (o) { var b = document.createElement('button'); b.textContent = o; b.onclick = function () { send(o); }; chips.appendChild(b); });
  }
  function add(m) { msgs.push(m); list.appendChild(node(m)); save(); scroll(); }
  function typing(on) {
    var t = list.querySelector('.tp');
    if (on && !t) { t = document.createElement('div'); t.className = 'b bot tp dots'; t.innerHTML = '<i></i><i></i><i></i>'; list.appendChild(t); scroll(); }
    if (!on && t) t.remove();
  }
  function lock(v) { busy = v; input.disabled = v; sendBtn.disabled = v; if (!v && opened) input.focus(); }
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  async function send(text, hidden) {
    text = String(text || '').trim(); if (!text || busy) return;
    lock(true); chips.innerHTML = '';
    if (!hidden) add({ r: 'me', text: text.length > 400 ? text.slice(0, 400) + '...' : text });
    typing(true);
    try {
      var ctrl = new AbortController(), to = setTimeout(function () { ctrl.abort(); }, 80000);
      var res = await fetch(API + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sid: sid, text: text }), signal: ctrl.signal });
      clearTimeout(to);
      if (!res.ok) throw new Error('http ' + res.status);
      var j = await res.json(), arr = j.messages || [];
      for (var i = 0; i < arr.length; i++) { if (i) { typing(true); await sleep(450); } typing(false); add(Object.assign({ r: 'bot' }, arr[i])); }
    } catch (e) {
      typing(false);
      add({ r: 'bot', type: 'text', text: 'We are unable to connect at the moment. Please try again shortly, or call us on ' + PHONE + '.' });
    }
    typing(false); lock(false); setChips();
  }

  function open() {
    opened = true; win.classList.add('on'); $('.fab').style.display = window.innerWidth <= 520 ? 'none' : 'block';
    if (!list.childNodes.length) msgs.forEach(function (m) { list.appendChild(node(m)); });
    scroll(); setChips();
    if (!greeted) { greeted = true; send('Hi', true); } else input.focus();
  }
  function close() { opened = false; win.classList.remove('on'); $('.fab').style.display = 'block'; }
  $('.fab').onclick = function () { opened ? close() : open(); };
  $('.x').onclick = close;
  sendBtn.onclick = function () { var v = input.value; input.value = ''; input.style.height = '42px'; send(v); };
  input.addEventListener('input', function () { input.style.height = '42px'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendBtn.onclick(); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && opened) close(); });
})();
