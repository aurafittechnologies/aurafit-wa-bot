/* AuraFit website chat widget - "Aura".
   Add one line to your site:  <script src="https://aurafit-wa-bot.onrender.com/widget.js" defer></script>
   Options (data- attributes): data-api, data-phone, data-bottom-mobile                                   */
(function () {
  if (window.__aurafitChat) return;
  window.__aurafitChat = true;
  var me = document.currentScript || (function () { var s = document.getElementsByTagName('script'); return s[s.length - 1]; })();
  var API = (me && me.getAttribute('data-api')) || (me && me.src ? new URL(me.src).origin : '');
  var PHONE = (me && me.getAttribute('data-phone')) || '+91 93564 47844';
  var BM = parseInt((me && me.getAttribute('data-bottom-mobile')) || '16', 10) || 16;
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function rid() { var a = new Uint8Array(12); (window.crypto || window.msCrypto).getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  var sid; try { sid = localStorage.getItem('af_sid'); if (!sid) { sid = rid(); localStorage.setItem('af_sid', sid); } } catch (e) { sid = rid(); }
  var msgs = []; try { msgs = JSON.parse(sessionStorage.getItem('af_msgs') || '[]'); } catch (e) { msgs = []; }
  var busy = false, opened = false, greeted = msgs.length > 0, lastRole = '';
  try { fetch(API + '/api/ping', { mode: 'cors' }).catch(function () {}); } catch (e) { /* wakes the server before the visitor opens the chat */ }

  var LOGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1b8"/><stop offset=".55" stop-color="#d7aa3a"/><stop offset="1" stop-color="#8f6a14"/></linearGradient></defs><path d="M12 2 21.5 21.5h-4.3L12 10.6 6.8 21.5H2.5z" fill="url(#g)"/></svg>';
  var ICONS = {
    'COB': '<circle cx="12" cy="6.5" r="3"/><path d="M8.5 10.5 4 21h16l-4.5-10.5"/><path d="M12 12v5" opacity=".5"/>',
    'Downlight': '<rect x="6" y="3" width="12" height="3" rx="1.5"/><path d="M7.5 8 3 21M16.5 8 21 21M12 8v13" opacity=".9"/>',
    'Cylinder': '<rect x="8" y="3" width="8" height="12" rx="2"/><path d="M9.5 18 7 22M14.5 18 17 22M12 18v4"/>',
    'Track Light': '<path d="M3 4.5h18"/><path d="M7 4.5V8M17 4.5V8"/><circle cx="7" cy="11" r="3"/><circle cx="17" cy="11" r="3"/><path d="M5 16l-1.5 5M9 16l1.5 5M15 16l-1.5 5M19 16l1.5 5" opacity=".6"/>',
    'Panel': '<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M8 10h8M8 14h8" opacity=".7"/>',
    'Flood Light': '<rect x="5" y="3.5" width="14" height="9" rx="2"/><path d="M12 12.5V16M7 21l5-5 5 5M4 17l2 1M20 17l-2 1" opacity=".85"/>'
  };
  var CATS = ['COB', 'Downlight', 'Cylinder', 'Track Light', 'Panel', 'Flood Light'];

  var host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483000;right:0;bottom:0;';
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<style>' +
    ':host{--gold:#d7aa3a;--gold2:#f3d98b;--ink:#09090b;--glow:255,225,170;--bm:' + BM + 'px}' +
    '*{box-sizing:border-box;font-family:Montserrat,Inter,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;-webkit-tap-highlight-color:transparent}' +
    'button{font:inherit;cursor:pointer}' +
    /* launcher orb */
    '.orb{position:fixed;right:24px;bottom:24px;width:66px;height:66px;border:0;border-radius:50%;background:transparent;padding:0;z-index:3;transition:transform .35s cubic-bezier(.2,.9,.2,1.3)}' +
    '.orb:hover{transform:scale(1.1) rotate(-4deg)}.orb:active{transform:scale(.95)}' +
    '.orb .core{position:absolute;inset:5px;border-radius:50%;background:radial-gradient(circle at 50% 35%,#1f1a0b,#050505 70%);display:flex;align-items:center;justify-content:center;box-shadow:inset 0 0 18px rgba(var(--glow),.25),0 8px 28px rgba(0,0,0,.55)}' +
    '.orb .core svg{width:30px;height:30px;filter:drop-shadow(0 0 6px rgba(var(--glow),.8))}' +
    '.orb .ring{position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 0deg,#fff1b8,#d7aa3a,#5b430a,#d7aa3a,#fff1b8);animation:spin 5s linear infinite;-webkit-mask:radial-gradient(circle,transparent 57%,#000 59%);mask:radial-gradient(circle,transparent 57%,#000 59%)}' +
    '.orb .halo{position:absolute;inset:-6px;border-radius:50%;box-shadow:0 0 28px 6px rgba(var(--glow),.35);animation:breathe 3.2s ease-in-out infinite}' +
    '.orb .pulse{position:absolute;inset:0;border-radius:50%;border:2px solid rgba(var(--glow),.7);animation:ping 2.8s cubic-bezier(.2,.6,.3,1) infinite}' +
    '.orb .dot{position:absolute;right:2px;top:2px;width:15px;height:15px;border-radius:50%;background:#2fd06b;border:2px solid #09090b;display:none}' +
    '.orb.alert .dot{display:block}' +
    '@keyframes spin{to{transform:rotate(360deg)}}@keyframes breathe{50%{box-shadow:0 0 38px 12px rgba(var(--glow),.5)}}' +
    '@keyframes ping{0%{transform:scale(1);opacity:.8}100%{transform:scale(1.9);opacity:0}}' +
    /* teaser */
    '.teaser{position:fixed;right:24px;bottom:104px;max-width:260px;background:rgba(14,14,16,.92);color:#f4f1ea;border:1px solid rgba(215,170,58,.45);border-radius:18px 18px 4px 18px;padding:12px 34px 12px 14px;font-size:13px;line-height:1.45;box-shadow:0 14px 40px rgba(0,0,0,.5),0 0 30px rgba(var(--glow),.15);backdrop-filter:blur(10px);cursor:pointer;opacity:0;transform:translateY(10px) scale(.96);pointer-events:none;transition:all .45s cubic-bezier(.2,.9,.2,1.2);z-index:3}' +
    '.teaser.on{opacity:1;transform:none;pointer-events:auto}.teaser b{color:var(--gold2);font-weight:600}' +
    '.teaser .tx{position:absolute;top:6px;right:8px;border:0;background:none;color:#9a968c;font-size:18px;line-height:1}' +
    /* window */
    '.win{position:fixed;right:24px;bottom:104px;width:396px;height:630px;max-width:calc(100vw - 24px);max-height:calc(100vh - 124px);display:flex;flex-direction:column;border-radius:24px;background:linear-gradient(180deg,rgba(18,17,14,.97),rgba(8,8,9,.98));color:#f4f1ea;overflow:hidden;opacity:0;visibility:hidden;transform-origin:calc(100% - 40px) 100%;transform:translateY(24px) scale(.6);transition:transform .5s cubic-bezier(.2,.9,.2,1.15),opacity .3s,width .35s,height .35s,visibility 0s .5s;box-shadow:0 30px 90px rgba(0,0,0,.65),0 0 0 1px rgba(215,170,58,.28),0 0 70px rgba(var(--glow),.10);z-index:2}' +
    '.win.on{opacity:1;visibility:visible;transform:none;transition-delay:0s}' +
    '.win.xl{width:600px;height:min(86vh,780px)}' +
    '.win::before{content:"";position:absolute;inset:0;border-radius:24px;padding:1px;background:linear-gradient(135deg,rgba(255,241,184,.7),rgba(215,170,58,.05) 35%,rgba(215,170,58,.05) 65%,rgba(255,241,184,.5));-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none;z-index:6}' +
    '.win>*{position:relative;z-index:1}.win>.dust{position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none}' +
    '.win>.fx{position:absolute;inset:0;width:100%;height:100%;z-index:5;pointer-events:none}' +
    /* header */
    '.hd{display:flex;align-items:center;gap:12px;padding:16px 14px 14px 18px;background:linear-gradient(180deg,rgba(215,170,58,.14),rgba(215,170,58,0));overflow:hidden}' +
    '.hd .beam{position:absolute;top:0;bottom:0;width:90px;left:-120px;background:linear-gradient(100deg,transparent,rgba(var(--glow),.22),transparent);transform:skewX(-18deg);animation:sweep 6s ease-in-out infinite;z-index:0;pointer-events:none}' +
    '@keyframes sweep{0%,55%{left:-120px}100%{left:110%}}' +
    '.av{position:relative;width:46px;height:46px;flex:none;border-radius:50%;background:radial-gradient(circle at 50% 30%,#2a2210,#050505 70%);display:flex;align-items:center;justify-content:center;box-shadow:0 0 22px rgba(var(--glow),.35)}' +
    '.av svg{width:22px;height:22px;filter:drop-shadow(0 0 5px rgba(var(--glow),.9))}' +
    '.av::after{content:"";position:absolute;inset:-2px;border-radius:50%;background:conic-gradient(#fff1b8,#d7aa3a,#5b430a,#d7aa3a,#fff1b8);animation:spin 6s linear infinite;-webkit-mask:radial-gradient(circle,transparent 62%,#000 64%);mask:radial-gradient(circle,transparent 62%,#000 64%)}' +
    '.id{min-width:0}.nm{font-size:17px;font-weight:700;letter-spacing:.04em;color:var(--gold2)}' +
    '.sb{font-size:11px;color:#b9b4a6;margin-top:2px;display:flex;align-items:center;gap:6px;letter-spacing:.03em}' +
    '.st{width:7px;height:7px;border-radius:50%;background:#2fd06b;box-shadow:0 0 0 0 rgba(47,208,107,.7);animation:live 2s infinite}@keyframes live{70%{box-shadow:0 0 0 7px rgba(47,208,107,0)}100%{box-shadow:0 0 0 0 rgba(47,208,107,0)}}' +
    '.ibs{margin-left:auto;display:flex;gap:6px}.ib{width:34px;height:34px;border-radius:50%;border:1px solid rgba(215,170,58,.3);background:rgba(255,255,255,.04);color:#f4f1ea;display:flex;align-items:center;justify-content:center;transition:all .2s}' +
    '.ib:hover{background:rgba(215,170,58,.18);border-color:var(--gold);transform:rotate(8deg)}.ib svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}' +
    /* mood light */
    '.mood{display:flex;align-items:center;gap:10px;padding:8px 18px 10px;font-size:10.5px;letter-spacing:.12em;color:#9a968c;text-transform:uppercase;border-bottom:1px solid rgba(215,170,58,.12)}' +
    '.mood svg{width:15px;height:15px;stroke:rgb(var(--glow));fill:none;stroke-width:2;stroke-linecap:round;filter:drop-shadow(0 0 4px rgba(var(--glow),.8))}' +
    '.mood input{flex:1;-webkit-appearance:none;appearance:none;height:5px;border-radius:5px;background:linear-gradient(90deg,#ffae4d,#ffe7c2 45%,#a9cdff);outline:none}' +
    '.mood input::-webkit-slider-thumb{-webkit-appearance:none;width:17px;height:17px;border-radius:50%;background:rgb(var(--glow));border:2px solid #09090b;box-shadow:0 0 12px rgba(var(--glow),.95)}' +
    '.mood input::-moz-range-thumb{width:15px;height:15px;border-radius:50%;background:rgb(var(--glow));border:2px solid #09090b;box-shadow:0 0 12px rgba(var(--glow),.95)}' +
    '.mood .kv{min-width:78px;text-align:right;color:rgb(var(--glow));font-weight:600}' +
    /* messages */
    '.ms{flex:1;overflow-y:auto;padding:16px 14px 8px;display:flex;flex-direction:column;gap:7px;scroll-behavior:smooth}' +
    '.ms::-webkit-scrollbar{width:6px}.ms::-webkit-scrollbar-thumb{background:rgba(215,170,58,.3);border-radius:6px}' +
    '.row{display:flex;gap:8px;align-items:flex-end;animation:pop .38s cubic-bezier(.2,.9,.2,1.15) both}.row.me{justify-content:flex-end}' +
    '@keyframes pop{from{opacity:0;transform:translateY(10px) scale(.96)}to{opacity:1;transform:none}}' +
    '.mini{width:26px;height:26px;flex:none;border-radius:50%;background:radial-gradient(circle at 50% 30%,#2a2210,#050505 70%);box-shadow:0 0 0 1px rgba(215,170,58,.5),0 0 12px rgba(var(--glow),.3);display:flex;align-items:center;justify-content:center}.mini svg{width:13px;height:13px}.mini.sp{visibility:hidden}' +
    '.b{max-width:80%;padding:10px 14px;border-radius:18px;font-size:13.5px;line-height:1.55;overflow-wrap:anywhere}.b a{color:var(--gold2)}' +
    '.b.bot{background:rgba(255,255,255,.06);border:1px solid rgba(215,170,58,.16);border-bottom-left-radius:5px;backdrop-filter:blur(6px)}.b.bot strong{color:var(--gold2);font-weight:700}' +
    '.b.me{background:linear-gradient(135deg,#f6dd92,#d7aa3a 55%,#a9801f);color:#1a1403;font-weight:500;border-bottom-right-radius:5px;white-space:pre-wrap;box-shadow:0 6px 20px rgba(215,170,58,.25)}' +
    '.card{padding:6px!important;max-width:78%;overflow:hidden}.card .im{position:relative;border-radius:14px;overflow:hidden;cursor:zoom-in;background:#111}' +
    '.card img{display:block;width:100%;height:auto;max-height:230px;object-fit:cover;transition:transform .5s}.card .im:hover img{transform:scale(1.06)}' +
    '.card .im::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 55%,rgba(0,0,0,.55));pointer-events:none}' +
    '.card .zm{position:absolute;right:8px;bottom:8px;z-index:2;width:26px;height:26px;border-radius:50%;background:rgba(0,0,0,.55);border:1px solid rgba(215,170,58,.6);display:flex;align-items:center;justify-content:center}.card .zm svg{width:13px;height:13px;stroke:var(--gold2);fill:none;stroke-width:2}' +
    '.card .cp{padding:9px 8px 5px;font-size:12.5px;line-height:1.55}.card .cp strong{color:var(--gold2)}' +
    '.file{display:flex;align-items:center;gap:12px;text-decoration:none!important;color:#f4f1ea;position:relative;padding:2px}' +
    '.file .ic{width:44px;height:52px;flex:none;border-radius:9px;background:linear-gradient(160deg,#2b230f,#0b0b0b);border:1px solid rgba(215,170,58,.6);color:var(--gold2);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;letter-spacing:.06em;box-shadow:0 0 18px rgba(var(--glow),.25)}' +
    '.file .tx2{min-width:0;flex:1}.file .n{font-size:12.5px;font-weight:600;word-break:break-all;line-height:1.35}.file .o{font-size:11.5px;color:#b9b4a6;margin-top:3px}' +
    '.file .go{flex:none;border-radius:20px;padding:7px 12px;font-size:11px;font-weight:700;letter-spacing:.06em;background:linear-gradient(135deg,#f6dd92,#d7aa3a);color:#1a1403}' +
    '.b.done{border-color:rgba(215,170,58,.55);box-shadow:0 0 0 1px rgba(215,170,58,.2),0 0 34px rgba(var(--glow),.18);background:linear-gradient(135deg,rgba(215,170,58,.14),rgba(255,255,255,.04))}' +
    '.ok{display:inline-block;margin-bottom:6px;font-size:10px;font-weight:700;letter-spacing:.14em;color:#2fd06b;text-transform:uppercase}' +
    /* typing */
    '.tp{display:flex;align-items:center;gap:10px;padding:9px 14px!important}.tp svg{width:20px;height:20px;overflow:visible}.tp .bulb{fill:rgba(var(--glow),.2);stroke:var(--gold2);stroke-width:1.6;animation:bulb 1.2s ease-in-out infinite;filter:drop-shadow(0 0 5px rgba(var(--glow),.9))}' +
    '@keyframes bulb{50%{fill:rgba(var(--glow),.9);filter:drop-shadow(0 0 10px rgba(var(--glow),1))}}' +
    '.tp i{width:6px;height:6px;border-radius:50%;background:var(--gold);animation:j 1s infinite}.tp i:nth-child(3){animation-delay:.15s}.tp i:nth-child(4){animation-delay:.3s}@keyframes j{0%,60%,100%{transform:translateY(0);opacity:.4}30%{transform:translateY(-5px);opacity:1}}' +
    /* quick replies */
    '.quick{padding:2px 14px 6px}.quick:empty{display:none}' +
    '.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;animation:pop .45s both}' +
    '.tile{position:relative;border:1px solid rgba(215,170,58,.25);background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.02));color:#f4f1ea;border-radius:16px;padding:8px 4px 7px;display:flex;flex-direction:column;align-items:center;gap:6px;font-size:11px;font-weight:600;letter-spacing:.04em;transition:all .25s cubic-bezier(.2,.9,.2,1.3);overflow:hidden}' +
    '.tile svg{width:24px;height:24px;stroke:var(--gold2);fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;transition:filter .25s}' +
    '.tile::before{content:"";position:absolute;left:50%;top:-30%;width:80%;height:80%;transform:translateX(-50%);background:radial-gradient(circle,rgba(var(--glow),.45),transparent 70%);opacity:0;transition:opacity .3s}' +
    '.tile:hover{transform:translateY(-4px) scale(1.04);border-color:var(--gold);box-shadow:0 10px 24px rgba(0,0,0,.5),0 0 22px rgba(var(--glow),.25)}.tile:hover::before{opacity:1}.tile:hover svg{filter:drop-shadow(0 0 7px rgba(var(--glow),1))}' +
    '.pills{display:flex;gap:8px;animation:pop .4s both}.pill{flex:1;border-radius:22px;padding:11px;font-size:12px;font-weight:700;letter-spacing:.1em;border:1px solid var(--gold);background:rgba(215,170,58,.08);color:var(--gold2);transition:all .2s}' +
    '.pill.pri{background:linear-gradient(135deg,#f6dd92,#d7aa3a);color:#1a1403;box-shadow:0 8px 22px rgba(215,170,58,.3)}.pill:hover{transform:translateY(-2px);box-shadow:0 8px 22px rgba(var(--glow),.3)}' +
    /* input */
    '.in{display:flex;align-items:flex-end;gap:8px;padding:10px 12px 8px;background:linear-gradient(0deg,rgba(0,0,0,.45),transparent)}' +
    '.in textarea{flex:1;resize:none;height:44px;max-height:120px;border-radius:22px;border:1px solid rgba(215,170,58,.3);background:rgba(255,255,255,.06);color:#f4f1ea;padding:12px 16px;font-size:13.5px;line-height:1.35;outline:none;transition:all .25s}' +
    '.in textarea::placeholder{color:#8d8878}.in textarea:focus{border-color:var(--gold);box-shadow:0 0 0 3px rgba(215,170,58,.15),0 0 24px rgba(var(--glow),.18)}' +
    '.rb{width:44px;height:44px;flex:none;border-radius:50%;border:0;display:flex;align-items:center;justify-content:center;transition:all .25s}' +
    '.mic{background:rgba(255,255,255,.07);border:1px solid rgba(215,170,58,.3);color:var(--gold2);display:none}.mic.show{display:flex}.mic.rec{background:#c0392b;border-color:#e74c3c;color:#fff;animation:ping2 1.2s infinite}@keyframes ping2{0%{box-shadow:0 0 0 0 rgba(231,76,60,.6)}100%{box-shadow:0 0 0 14px rgba(231,76,60,0)}}' +
    '.sd{background:linear-gradient(135deg,#f6dd92,#d7aa3a 60%,#a9801f);color:#1a1403;box-shadow:0 6px 20px rgba(var(--glow),.35)}.sd:hover{transform:scale(1.08) rotate(-8deg)}.sd:disabled,.in textarea:disabled{opacity:.5;cursor:default}' +
    '.rb svg{width:19px;height:19px;stroke:currentColor;fill:none;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}' +
    '.ft{text-align:center;font-size:9px;letter-spacing:.32em;color:#6d695e;padding:0 0 10px}' +
    /* lightbox */
    '.lb{position:absolute;inset:0;z-index:8;background:rgba(0,0,0,.82);backdrop-filter:blur(8px);display:none;align-items:center;justify-content:center;padding:18px;cursor:zoom-out}.lb.on{display:flex;animation:pop .25s both}.lb img{max-width:100%;max-height:100%;border-radius:14px;box-shadow:0 0 60px rgba(var(--glow),.3)}' +
    /* phones */
    '@media(max-width:520px){.win{right:0;bottom:0;width:100%;max-width:100%;height:100%;max-height:100%;border-radius:0;transform-origin:50% 100%;transform:translateY(40px) scale(.96)}.win::before{border-radius:0}.orb{right:16px;bottom:var(--bm)}.teaser{right:16px;bottom:calc(var(--bm) + 80px)}.hd{padding-top:calc(16px + env(safe-area-inset-top))}.ft{padding-bottom:calc(10px + env(safe-area-inset-bottom))}.ib.xl{display:none}.b{max-width:86%}}' +
    '@media(prefers-reduced-motion:reduce){*{animation:none!important;transition-duration:.01s!important}}' +
    '</style>' +
    '<div class="teaser" role="button" tabindex="0"><span class="tt"></span><button class="tx" aria-label="Dismiss">&times;</button></div>' +
    '<button class="orb" aria-label="Chat with the AuraFit assistant"><span class="halo"></span><span class="pulse"></span><span class="ring"></span><span class="core">' + LOGO + '</span><span class="dot"></span></button>' +
    '<section class="win" role="dialog" aria-label="AuraFit assistant">' +
    '<canvas class="dust"></canvas>' +
    '<header class="hd"><div class="beam"></div><div class="av">' + LOGO + '</div><div class="id"><div class="nm">Aura</div><div class="sb"><i class="st"></i>AuraFit Assistant &middot; Online</div></div>' +
    '<div class="ibs"><button class="ib xl" aria-label="Expand chat"><svg viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg></button><button class="ib cl" aria-label="Close chat"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div></header>' +
    '<div class="mood"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg><input type="range" min="2700" max="6500" step="100" value="4000" aria-label="Mood light temperature"/><span class="kv">4000K</span></div>' +
    '<div class="ms" aria-live="polite"></div><div class="quick"></div>' +
    '<div class="in"><button class="rb mic" aria-label="Speak your message"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button><textarea rows="1" placeholder="Type or paste your enquiry..." aria-label="Type your message"></textarea><button class="rb sd" aria-label="Send"><svg viewBox="0 0 24 24"><path d="M4 12 20 4l-4 16-4-6.5z"/><path d="M12 13.5 20 4"/></svg></button></div>' +
    '<div class="ft">AURAFIT &middot; THE ARCHITECTURE OF LIGHT</div><canvas class="fx"></canvas><div class="lb"><img alt="Product photo"/></div></section>';

  // keep hidden during the site intro animation, but never longer than 4 seconds
  host.style.setProperty('display', 'none', 'important');
  (function reveal(t0) {
    var locked = document.documentElement.classList.contains('intro-lock');
    if (!locked || Date.now() - t0 > 4000) { host.style.removeProperty('display'); scheduleTeaser(); } else setTimeout(function () { reveal(t0); }, 300);
  })(Date.now());
  document.body.appendChild(host);

  var $ = function (s) { return root.querySelector(s); };
  var win = $('.win'), list = $('.ms'), quick = $('.quick'), input = $('.in textarea'), sendBtn = $('.sd'), orb = $('.orb'), teaser = $('.teaser'), mic = $('.mic'), dust = $('.dust'), fx = $('.fx');

  /* ---------- mood light: colour temperature tints the glow ---------- */
  function k2rgb(k) {
    var t = k / 100, r, g, b, c = function (v) { return Math.max(0, Math.min(255, Math.round(v))); };
    r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = t >= 66 ? 255 : (t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307);
    return [c(r), c(g), c(b)];
  }
  var moodEl = $('.mood input'), kv = $('.kv'), tint = [255, 225, 170];
  function setMood(k) {
    var rgb = k2rgb(k); tint = rgb;
    host.style.setProperty('--glow', rgb.join(','));
    kv.textContent = k + 'K ' + (k < 3400 ? 'Warm' : k < 4800 ? 'Neutral' : 'Cool');
    try { localStorage.setItem('af_k', String(k)); } catch (e) { /* ignore */ }
  }
  var k0 = 4000; try { k0 = parseInt(localStorage.getItem('af_k') || '4000', 10) || 4000; } catch (e) { /* ignore */ }
  moodEl.value = k0; setMood(k0);
  moodEl.addEventListener('input', function () { setMood(parseInt(moodEl.value, 10)); });

  /* ---------- gold dust + celebration canvases ---------- */
  var parts = [], raf = 0;
  function fit(c) { var r = win.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2); c.width = r.width * d; c.height = r.height * d; return d; }
  function dustLoop() {
    if (!opened || REDUCED || document.hidden) { raf = 0; return; }
    var d = fit(dust), ctx = dust.getContext('2d'), w = dust.width, h = dust.height;
    if (!parts.length) for (var i = 0; i < 34; i++) parts.push({ x: Math.random(), y: Math.random(), r: .5 + Math.random() * 1.6, vx: (Math.random() - .5) * .00012, vy: -.00008 - Math.random() * .00014, p: Math.random() * 6.28 });
    ctx.clearRect(0, 0, w, h);
    parts.forEach(function (p) {
      p.x += p.vx * 16; p.y += p.vy * 16; p.p += .03; if (p.y < -.02) { p.y = 1.02; p.x = Math.random(); }
      var a = .15 + .55 * (.5 + .5 * Math.sin(p.p));
      ctx.beginPath(); ctx.arc(p.x * w, p.y * h, p.r * d, 0, 6.283);
      ctx.fillStyle = 'rgba(' + (p.r > 1.1 ? '255,224,150' : tint.join(',')) + ',' + a + ')'; ctx.shadowBlur = 8 * d; ctx.shadowColor = 'rgba(' + tint.join(',') + ',.8)'; ctx.fill();
    });
    raf = requestAnimationFrame(dustLoop);
  }
  function celebrate(el) {
    if (REDUCED) return;
    var d = fit(fx), ctx = fx.getContext('2d'), wr = win.getBoundingClientRect(), er = el.getBoundingClientRect();
    var ox = (er.left + er.width / 2 - wr.left) * d, oy = (er.top + er.height / 2 - wr.top) * d, sp = [];
    for (var i = 0; i < 90; i++) { var a = Math.random() * 6.283, v = 2 + Math.random() * 7 * d; sp.push({ x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3 * d, r: (1 + Math.random() * 2.6) * d, life: 1, c: i % 3 ? '255,224,150' : '215,170,58' }); }
    (function step() {
      ctx.clearRect(0, 0, fx.width, fx.height); var alive = 0;
      sp.forEach(function (s) { if (s.life <= 0) return; alive++; s.x += s.vx; s.y += s.vy; s.vy += .22 * d; s.vx *= .985; s.life -= .014; ctx.globalAlpha = Math.max(s.life, 0); ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fillStyle = 'rgb(' + s.c + ')'; ctx.shadowBlur = 10 * d; ctx.shadowColor = 'rgba(' + s.c + ',.9)'; ctx.fill(); });
      ctx.globalAlpha = 1; if (alive) requestAnimationFrame(step); else ctx.clearRect(0, 0, fx.width, fx.height);
    })();
    try { if (navigator.vibrate) navigator.vibrate([18, 40, 30]); } catch (e) { /* ignore */ }
  }

  /* ---------- rendering ---------- */
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function fmt(t) {
    var h = esc(t).replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>');
    h = h.replace(/((?:https?:\/\/|www\.)[^\s<]+[^\s<.,;:!?)])/g, function (u) { var href = /^www\./.test(u) ? 'https://' + u : u; return '<a href="' + href + '" target="_blank" rel="noopener">' + u + '</a>'; });
    return h.replace(/\n/g, '<br>');
  }
  function row(m, fresh) {
    var r = document.createElement('div'), me = m.r === 'me';
    r.className = 'row' + (me ? ' me' : ''); if (!fresh) r.style.animation = 'none';
    var d = document.createElement('div');
    if (me) { d.className = 'b me'; d.textContent = m.text; r.appendChild(d); lastRole = 'me'; return r; }
    var av = document.createElement('div'); av.className = 'mini' + (lastRole === 'bot' ? ' sp' : ''); av.innerHTML = LOGO; r.appendChild(av); lastRole = 'bot';
    if (m.type === 'image') {
      d.className = 'b bot card';
      var im = document.createElement('div'); im.className = 'im';
      var i = document.createElement('img'); i.src = m.url; i.alt = 'Product photo'; i.loading = 'lazy'; im.appendChild(i);
      var z = document.createElement('span'); z.className = 'zm'; z.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4M11 8v6M8 11h6"/></svg>'; im.appendChild(z);
      im.onclick = function () { var lb = $('.lb'); lb.querySelector('img').src = m.url; lb.classList.add('on'); };
      d.appendChild(im);
      if (m.caption) { var c = document.createElement('div'); c.className = 'cp'; c.innerHTML = fmt(m.caption); d.appendChild(c); }
    } else if (m.type === 'file') {
      var quote = /^Quotation/i.test(m.caption || '');
      d.className = 'b bot card' + (quote ? ' done' : ''); d.style.padding = '12px';
      var l = document.createElement('a'); l.className = 'file'; l.href = m.url; l.target = '_blank'; l.rel = 'noopener';
      l.innerHTML = '<span class="ic">PDF</span><span class="tx2">' + (quote ? '<span class="ok">&#10003; Quotation ready</span><br>' : '') + '<span class="n">' + esc(m.name || 'Document') + '</span><br><span class="o">' + esc(m.caption || 'Tap to open') + '</span></span><span class="go">OPEN</span>';
      d.appendChild(l); if (fresh && quote) setTimeout(function () { celebrate(d); }, 250);
    } else { d.className = 'b bot'; d.innerHTML = fmt(m.text || ''); }
    r.appendChild(d); return r;
  }
  function scroll() { list.scrollTop = list.scrollHeight; }
  function save() { try { sessionStorage.setItem('af_msgs', JSON.stringify(msgs.slice(-60))); } catch (e) { /* private mode */ } }
  function setQuick() {
    quick.innerHTML = '';
    var last = ''; for (var i = msgs.length - 1; i >= 0; i--) { if (msgs[i].r === 'bot' && msgs[i].type === 'text') { last = msgs[i].text; break; } if (msgs[i].r === 'me') break; }
    if (/Which product are you looking for/.test(last)) {
      var g = document.createElement('div'); g.className = 'tiles';
      CATS.forEach(function (c) { var b = document.createElement('button'); b.className = 'tile'; b.innerHTML = '<svg viewBox="0 0 24 24">' + ICONS[c] + '</svg><span>' + c + '</span>'; b.onclick = function () { send(c); }; g.appendChild(b); });
      quick.appendChild(g);
    } else if (/Reply \*?ADD\*? to add/.test(last)) {
      var p = document.createElement('div'); p.className = 'pills';
      [['ADD', ''], ['QUOTE', ' pri']].forEach(function (o) { var b = document.createElement('button'); b.className = 'pill' + o[1]; b.textContent = o[0] === 'ADD' ? '+ ADD MODEL' : 'GET QUOTATION'; b.onclick = function () { send(o[0]); }; p.appendChild(b); });
      quick.appendChild(p);
    }
  }
  function add(m) { msgs.push(m); list.appendChild(row(m, true)); save(); scroll(); }
  function typing(on) {
    var t = list.querySelector('.tprow');
    if (on && !t) {
      t = document.createElement('div'); t.className = 'row tprow';
      t.innerHTML = '<div class="mini">' + LOGO + '</div><div class="b bot tp"><svg viewBox="0 0 24 24"><path class="bulb" d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg><i></i><i></i><i></i></div>';
      list.appendChild(t); scroll();
    }
    if (!on && t) t.remove();
  }
  function lock(v) { busy = v; input.disabled = v; sendBtn.disabled = v; if (!v && opened && window.innerWidth > 520) input.focus(); }
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  async function send(text, hidden) {
    text = String(text || '').trim(); if (!text || busy) return;
    lock(true); quick.innerHTML = '';
    if (!hidden) add({ r: 'me', text: text.length > 400 ? text.slice(0, 400) + '...' : text });
    typing(true);
    try {
      var ctrl = new AbortController(), to = setTimeout(function () { ctrl.abort(); }, 80000);
      var res = await fetch(API + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sid: sid, text: text }), signal: ctrl.signal });
      clearTimeout(to);
      if (!res.ok) throw new Error('http ' + res.status);
      var j = await res.json(), arr = j.messages || [];
      for (var i = 0; i < arr.length; i++) { if (i) { typing(true); await sleep(520); } typing(false); add(Object.assign({ r: 'bot' }, arr[i])); }
    } catch (e) {
      typing(false);
      add({ r: 'bot', type: 'text', text: 'We are unable to connect at the moment. Please try again shortly, or call us on ' + PHONE + '.' });
    }
    typing(false); lock(false); setQuick();
  }

  /* ---------- open / close / teaser ---------- */
  function open() {
    opened = true; win.classList.add('on'); orb.style.opacity = window.innerWidth <= 520 ? '0' : '1'; orb.style.pointerEvents = window.innerWidth <= 520 ? 'none' : ''; orb.classList.remove('alert'); hideTeaser(true);
    if (!list.childNodes.length) { lastRole = ''; msgs.forEach(function (m) { list.appendChild(row(m, false)); }); }
    scroll(); setQuick(); if (!raf) raf = requestAnimationFrame(dustLoop);
    if (!greeted) { greeted = true; send('Hi', true); } else if (window.innerWidth > 520) input.focus();
  }
  function close() { opened = false; win.classList.remove('on'); win.classList.remove('xl'); orb.style.opacity = '1'; orb.style.pointerEvents = ''; $('.lb').classList.remove('on'); }
  var tdone = false; try { tdone = sessionStorage.getItem('af_teaser') === '1'; } catch (e) { /* ignore */ }
  function hideTeaser(remember) { teaser.classList.remove('on'); if (remember) { tdone = true; try { sessionStorage.setItem('af_teaser', '1'); } catch (e) { /* ignore */ } } }
  function scheduleTeaser() {
    if (tdone || msgs.length) return;
    setTimeout(function () {
      if (opened || tdone) return;
      var tt = $('.tt'), full = 'Hi, I am Aura. Need help choosing the right light?', i = 0; tt.innerHTML = ''; teaser.classList.add('on'); orb.classList.add('alert');
      (function type() { i += 2; tt.innerHTML = fmt(full.slice(0, i).replace('Aura', '*Aura*')); if (i < full.length && teaser.classList.contains('on')) setTimeout(type, 28); })();
      setTimeout(function () { hideTeaser(false); }, 14000);
    }, 5500);
  }
  orb.onclick = function () { opened ? close() : open(); };
  teaser.onclick = function (e) { if (e.target.className === 'tx') { hideTeaser(true); return; } open(); };
  $('.cl').onclick = close;
  $('.xl').onclick = function () { win.classList.toggle('xl'); setTimeout(scroll, 360); };
  $('.lb').onclick = function () { $('.lb').classList.remove('on'); };
  sendBtn.onclick = function () { var v = input.value; input.value = ''; input.style.height = '44px'; send(v); };
  input.addEventListener('input', function () { input.style.height = '44px'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendBtn.onclick(); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && opened) { var lb = $('.lb'); if (lb.classList.contains('on')) lb.classList.remove('on'); else close(); } });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && opened && !raf) raf = requestAnimationFrame(dustLoop); });

  /* ---------- voice input (where the browser supports it) ---------- */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    mic.classList.add('show'); var rec = null;
    mic.onclick = function () {
      if (rec) { rec.stop(); return; }
      rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = true; rec.continuous = false; var base = input.value ? input.value + ' ' : '';
      rec.onresult = function (e) { var t = ''; for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; input.value = base + t; input.dispatchEvent(new Event('input')); };
      rec.onend = function () { mic.classList.remove('rec'); rec = null; }; rec.onerror = function () { mic.classList.remove('rec'); rec = null; };
      mic.classList.add('rec'); try { rec.start(); } catch (e) { mic.classList.remove('rec'); rec = null; }
    };
  }
})();
