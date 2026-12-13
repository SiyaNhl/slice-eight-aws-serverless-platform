/* Slice Eight shop: menu, builder, quiz, cart drawer, demo checkout and order tracker. */
(async () => {
  'use strict';
  const C = SliceCatalog, $ = id => document.getElementById(id), money = n => 'NT$' + n;
  const demoMode = !SliceConfig.apiBase;
  const menuState = await C.loadLiveMenu();
  const menuStatus = $('menu-source');
  if (menuStatus) menuStatus.textContent = menuState.live ? `Live AWS menu · Amazon DynamoDB · ${menuState.count} pizzas · ${menuState.ms} ms` : demoMode ? 'Portfolio demo · local catalog and simulated tracking · no AWS requests' : 'Offline catalog · live checkout unavailable.';
  const pretty = s => s.split('-').map(x => x[0].toUpperCase() + x.slice(1)).join(' ');
  const store = { get(k, f) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? f; } catch { return f; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };
  const PROPS = new Set(['value', 'checked', 'disabled', 'hidden', 'htmlFor', 'type', 'id', 'name', 'maxLength']);
  function h(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [a, v] of Object.entries(props || {})) {
      if (v === false || v == null) continue;
      if (a === 'class') n.className = v; else if (a === 'text') n.textContent = v; else if (a.startsWith('on')) n[a] = v; else if (PROPS.has(a)) n[a] = v; else n.setAttribute(a, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(k));
    return n;
  }
  const K = { pending: (demoMode ? 'portfolio-' : 'cloud-') + 's8-pending-v11', cart: (demoMode ? 'portfolio-' : 'cloud-') + 's8-cart-v5', hist: (demoMode ? 'portfolio-' : 'cloud-') + 's8-orders-v5', favs: (demoMode ? 'portfolio-' : 'cloud-') + 's8-favs-v5' };
  let cart = [], hist = [], promoCode = '', view = 'cart', current = null, opener = null, tick = 0;
  let pending = store.get(K.pending, null), busy = false, checkoutError = '';
  const favs = new Set((store.get(K.favs, []) || []).filter(x => typeof x === 'string'));
  const ui = { filter: 'all', q: '', sort: 'rec' }, sel = {}, form = { time: '0', name: '', notes: '' };

  /* ---------- load saved state (validated) ---------- */
  for (const x of (Array.isArray(store.get(K.cart, [])) ? store.get(K.cart, []) : []).slice(0, 100)) try { cart.push(C.line(x.id, x.size, x.crust, x.extras, x.qty)); } catch {}
  for (const r of (Array.isArray(store.get(K.hist, [])) ? store.get(K.hist, []) : []).slice(0, 30)) try {
    if (r.mode === 'cloud-demo' && typeof r.orderId === 'string' && Array.isArray(r.items) && r.items.length && Number.isFinite(r.total)) { hist.push(r); continue; }
    if (r.mode === 'local-demo' && typeof r.orderId === 'string' && typeof r.createdAt === 'string' && Array.isArray(r.items) && r.items.length) {
      const items = r.items.map(x => C.line(x.id, x.size, x.crust, x.extras, x.qty)), subtotal = C.total(items);
      const d = r.discount && typeof r.discount.code === 'string' ? C.promo(r.discount.code, subtotal) : null;
      hist.push({ ...r, items, subtotal, discount: d && d.amount ? d : null, total: subtotal - (d ? d.amount : 0), pickup: String(r.pickup || 'ASAP'), nickname: String(r.nickname || '').slice(0, 30), notes: String(r.notes || '').slice(0, 140) });
    }
  } catch {}

  /* ---------- toast ---------- */
  let tt; function toast(s) { const t = $('toast'); t.textContent = s; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2000); }

  /* ---------- cart core ---------- */
  function persist() { store.set(K.cart, cart); store.set(K.hist, hist); }
  function add(line) {
    if (pending || busy) return toast("Resolve the pending checkout in your cart first.");
    const o = cart.find(x => x.key === line.key);
    if (o) { if (o.qty >= 20) return toast('Maximum 20 per selection'); o.qty++; }
    else { if (cart.length >= 100) return toast('Cart limit reached'); cart.push(line); }
    updateCount(); persist(); if (view === 'cart' && $('drawer').classList.contains('on')) renderDrawer();
    toast(line.name + ' added to cart'); const b = $('cart-btn'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
  }
  function updateCount() { $('cart-count').textContent = cart.reduce((s, x) => s + x.qty, 0); }
  const totals = () => { const subtotal = C.total(cart), d = promoCode ? C.promo(promoCode, subtotal) : null, amount = d ? d.amount : 0; return { subtotal, d, amount, total: subtotal - amount }; };
  const desc = i => pretty(i.size) + ' · ' + pretty(i.crust) + (i.extras.length ? ' · ' + i.extras.join(', ') : '');

  /* ---------- hero: pizza of the day ---------- */
  const potd = C.pizzaOfTheDay();
  $('potd-img').src = 'images/' + potd.id + '.svg'; $('potd-name').textContent = potd.name; $('potd-desc').textContent = potd.desc; $('potd-price').textContent = money(C.line(potd.id, 'medium', 'classic').price);
  $('potd-add').onclick = () => add(C.line(potd.id, 'medium', 'classic'));

  /* ---------- menu ---------- */
  function card(p) {
    const s = sel[p.id] || (sel[p.id] = { size: 'medium', crust: 'classic' });
    const price = h('div', { class: 'price', text: money(C.line(p.id, s.size, s.crust).price) });
    const size = h('select', { id: 'size-' + p.id, onchange: e => { s.size = e.target.value; price.textContent = money(C.line(p.id, s.size, s.crust).price); } },
      Object.entries(C.sizes).map(([k, d]) => h('option', { value: k, text: pretty(k) + ' · ' + money(p.base + d) })));
    size.value = s.size;
    const crust = h('select', { id: 'crust-' + p.id, onchange: e => { s.crust = e.target.value; price.textContent = money(C.line(p.id, s.size, s.crust).price); } },
      Object.entries(C.crusts).map(([k, d]) => h('option', { value: k, text: pretty(k) + (d ? ' + ' + money(d) : '') })));
    crust.value = s.crust;
    const fav = favs.has(p.id);
    const heart = h('button', { class: 'heart', type: 'button', 'aria-pressed': String(fav), 'aria-label': (fav ? 'Remove ' : 'Save ') + p.name + (fav ? ' from favorites' : ' to favorites'), text: fav ? '♥' : '♡',
      onclick: () => { favs.has(p.id) ? favs.delete(p.id) : favs.add(p.id); store.set(K.favs, [...favs]); renderMenu(); } });
    return h('article', { class: 'card pcard' },
      h('div', { class: 'art' }, h('div', { class: 'badges' }, h('span', { class: 'sticker ' + (p.diet === 'veg' ? 'green' : 'red'), text: p.diet === 'veg' ? 'Veg' : 'Meat' }), p.spicy && h('span', { class: 'sticker', text: '🌶 Spicy' })), heart,
        h('img', { src: 'images/' + p.id + '.svg', alt: p.name + ' pizza illustration', loading: 'lazy', width: 150, height: 150 })),
      h('div', { class: 'body' }, h('h3', { text: p.name }), h('p', { text: p.desc }),
        h('label', { htmlFor: 'size-' + p.id, text: 'Size' }), size, h('label', { htmlFor: 'crust-' + p.id, text: 'Crust' }), crust,
        h('div', { class: 'foot' }, price, h('button', { class: 'btn sm', type: 'button', text: 'Add to cart', onclick: () => add(C.line(p.id, s.size, s.crust)) }))));
  }
  function renderMenu() {
    const g = $('menu-grid'); g.replaceChildren();
    let list = C.menu.filter(p => (ui.filter === 'all' || (ui.filter === 'veg' && p.diet === 'veg') || (ui.filter === 'meat' && p.diet === 'meat') || (ui.filter === 'spicy' && p.spicy) || (ui.filter === 'fav' && favs.has(p.id))) && (!ui.q || (p.name + ' ' + p.desc).toLowerCase().includes(ui.q)));
    if (ui.sort === 'low') list = [...list].sort((a, b) => a.base - b.base); else if (ui.sort === 'high') list = [...list].sort((a, b) => b.base - a.base);
    if (!list.length) g.append(h('p', { class: 'empty', text: ui.filter === 'fav' && !favs.size ? 'No favorites yet. Tap the heart on a pizza you love.' : 'No pizzas match. Try another filter or search.' }));
    for (const p of list) g.append(card(p));
  }
  document.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => { ui.filter = b.dataset.filter; document.querySelectorAll('[data-filter]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); renderMenu(); });
  $('menu-search').oninput = e => { ui.q = e.target.value.trim().toLowerCase().slice(0, 40); renderMenu(); };
  $('menu-sort').onchange = e => { ui.sort = e.target.value; renderMenu(); };

  /* ---------- builder ---------- */
  const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const piece = (k, x, y, r) => {
    const g = `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r})">`;
    return ({
      Pepperoni: g + '<circle r="14" fill="#c0301f" stroke="#8d1c10" stroke-width="2"/><circle cx="-4" cy="-3" r="2" fill="#8d1c10" opacity=".7"/><circle cx="5" cy="4" r="2" fill="#8d1c10" opacity=".7"/></g>',
      Mushrooms: g + '<path d="M-12 2A12 11 0 0 1 12 2Z" fill="#efe0c2" stroke="#b79d72" stroke-width="2"/><rect x="-4" y="2" width="8" height="10" rx="2" fill="#e2cfa8" stroke="#b79d72" stroke-width="2"/></g>',
      'Extra cheese': g + '<ellipse rx="16" ry="10" fill="#fff4c4" opacity=".95"/></g>',
      Olives: g + '<circle r="7" fill="none" stroke="#262626" stroke-width="4.5"/></g>',
      Pineapple: g + '<path d="M-10-10H10L6 10H-6Z" fill="#f7d64b" stroke="#cfa51c" stroke-width="2"/></g>',
      Chicken: g + '<rect x="-11" y="-7" width="22" height="14" rx="5" fill="#f2dcae" stroke="#b9955a" stroke-width="2"/></g>',
      'Bell peppers': g + '<path d="M-14 3Q0-14 14 3" fill="none" stroke="#3f9a3f" stroke-width="5" stroke-linecap="round"/></g>',
      'Red onion': g + '<path d="M-13 3Q0-14 13 3" fill="none" stroke="#b3548f" stroke-width="4" stroke-linecap="round"/></g>'
    })[k];
  };
  const bs = { size: 'medium', crust: 'classic', tops: new Set() };
  const radio = (name, entries, val, on) => entries.map(([v, label]) => h('label', { class: 'opt' }, h('input', { type: 'radio', name, value: v, checked: v === val, onchange: () => on(v) }), h('span', { text: label })));
  $('b-size').append(...radio('bsize', Object.entries(C.sizes).map(([k, d]) => [k, pretty(k) + ' · ' + money(260 + d)]), bs.size, v => { bs.size = v; drawBuilder(); }));
  $('b-crust').append(...radio('bcrust', Object.entries(C.crusts).map(([k, d]) => [k, pretty(k) + (d ? ' +' + d : '')]), bs.crust, v => { bs.crust = v; drawBuilder(); }));
  $('b-tops').append(...C.toppings.map(t => h('label', { class: 'opt' }, h('input', { type: 'checkbox', value: t, onchange: e => { e.target.checked ? bs.tops.add(t) : bs.tops.delete(t); drawBuilder(); } }), h('span', { text: t }))));
  function drawBuilder() {
    const tops = C.toppings.filter(t => bs.tops.has(t));
    let s = '<circle cx="150" cy="150" r="143" fill="#e8ab55"/><circle cx="150" cy="150" r="143" fill="none" stroke="#a8641f" stroke-width="3"/><circle cx="150" cy="150" r="124" fill="#cf3a22"/><circle cx="150" cy="150" r="119" fill="#f6c453"/>';
    tops.forEach((t, n) => { const r = rng(97 + n * 31), count = t === 'Extra cheese' ? 9 : t === 'Olives' ? 14 : 10; for (let i = 0; i < count; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 98; s += piece(t, 150 + Math.cos(a) * d, 150 + Math.sin(a) * d, (r() * 360) | 0); } });
    $('b-art').innerHTML = s; $('b-art').style.transform = 'scale(' + ({ small: .82, medium: .92, large: 1 })[bs.size] + ')';
    const l = C.line('custom', bs.size, bs.crust, tops);
    $('b-price').textContent = money(l.price); $('b-name').textContent = pretty(bs.size) + ' ' + (tops.length ? tops.join(', ').toLowerCase() : 'cheese') + (bs.crust === 'classic' ? '' : ' · ' + pretty(bs.crust));
  }
  function syncInputs() { document.querySelectorAll('#b-tops input').forEach(i => i.checked = bs.tops.has(i.value)); document.querySelectorAll('input[name=bsize]').forEach(i => i.checked = i.value === bs.size); document.querySelectorAll('input[name=bcrust]').forEach(i => i.checked = i.value === bs.crust); }
  $('b-add').onclick = () => add(C.line('custom', bs.size, bs.crust, C.toppings.filter(t => bs.tops.has(t))));
  $('b-clear').onclick = () => { bs.tops.clear(); syncInputs(); drawBuilder(); };
  $('b-rand').onclick = () => { bs.tops = new Set([...C.toppings].sort(() => Math.random() - .5).slice(0, 2 + ((Math.random() * 3) | 0))); bs.crust = Object.keys(C.crusts)[(Math.random() * 3) | 0]; syncInputs(); drawBuilder(); $('b-art').style.transform += ' rotate(' + ((Math.random() * 40) | 0) + 'deg)'; };
  drawBuilder();

  /* ---------- quiz ---------- */
  const questions = [
    { q: 'What are you craving?', a: [['classic', 'Classic comfort'], ['bold', 'Bold & savory'], ['smoky', 'Smoky & tangy'], ['sweet', 'Sweet & savory'], ['cheesy', 'All the cheese']] },
    { q: 'Any dietary preference?', a: [['any', 'Anything goes'], ['veg', 'Vegetarian']] },
    { q: 'How do you feel about heat?', a: [['mild', 'Keep it mild'], ['hot', 'Bring the heat']] }
  ];
  const quiz = { step: 0, ans: [] };
  function pick([c, d, hot]) {
    if (d === 'veg') return c === 'classic' ? 'margherita' : c === 'cheesy' ? 'quattro' : c === 'bold' ? 'funghi' : 'garden';
    if (hot === 'hot') return 'diavola';
    return ({ classic: 'margherita', bold: 'pepperoni', smoky: 'bbq', sweet: 'tropical', cheesy: 'quattro' })[c];
  }
  function renderQuiz() {
    const box = $('quiz'); box.replaceChildren();
    if (quiz.step >= questions.length) {
      const p = C.menu.find(x => x.id === pick(quiz.ans));
      box.append(h('div', { class: 'qresult' }, h('img', { src: 'images/' + p.id + '.svg', alt: p.name + ' pizza' }),
        h('div', {}, h('div', { class: 'step', text: 'YOUR MATCH' }), h('h3', { text: p.name }), h('p', { class: 'muted', text: p.desc }),
          h('div', { class: 'btnrow' }, h('button', { class: 'btn', type: 'button', text: 'Add medium · ' + money(p.base), onclick: () => add(C.line(p.id, 'medium', 'classic')) }), h('button', { class: 'btn ghost', type: 'button', text: 'Start over', onclick: () => { quiz.step = 0; quiz.ans = []; renderQuiz(); } })))));
      return;
    }
    const q = questions[quiz.step];
    box.append(h('div', { class: 'step', text: 'QUESTION ' + (quiz.step + 1) + ' OF ' + questions.length }), h('div', { class: 'q', text: q.q }),
      h('div', { class: 'answers' }, q.a.map(([v, l]) => h('button', { class: 'btn ghost', type: 'button', text: l, onclick: () => { quiz.ans.push(v); quiz.step++; renderQuiz(); const f = $('quiz').querySelector('button'); f && f.focus(); } }))));
  }
  renderQuiz();

  /* ---------- drawer ---------- */
  const focusables = () => [...$('drawer').querySelectorAll('button,input,select,textarea,a[href]')].filter(e => !e.disabled && e.offsetParent !== null);
  function openDrawer(v) {
    view = v || view; opener = document.activeElement; renderDrawer();
    $('drawer').classList.add('on'); $('overlay').classList.add('on'); $('drawer').setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden';
    setTimeout(() => { const f = focusables(); (f.find(e => e.id === 'drawer-close') || f[0]).focus(); }, 50);
  }
  function closeDrawer() { trackingGeneration++; $('drawer').classList.remove('on'); $('overlay').classList.remove('on'); $('drawer').setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; clearInterval(tick); if (opener && opener.focus) opener.focus(); }
  $('cart-btn').onclick = () => openDrawer('cart'); $('drawer-close').onclick = closeDrawer; $('overlay').onclick = closeDrawer;
  $('tab-cart').onclick = () => { view = 'cart'; renderDrawer(); }; $('tab-orders').onclick = () => { view = 'orders'; renderDrawer(); };
  document.addEventListener('keydown', e => {
    if (!$('drawer').classList.contains('on')) return;
    if (e.key === 'Escape') closeDrawer();
    if (e.key === 'Tab') { const f = focusables(); if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
  });

  const slots = () => [['0', 'ASAP · about ', 20], ['1', 'In 30 minutes · ', 30], ['2', 'In 45 minutes · ', 45], ['3', 'In 1 hour · ', 60]].map(([v, l, m]) => [v, l + new Date(Date.now() + m * 6e4).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })]);
  function receiptText(r) {
    return ['SLICE EIGHT · DEMO RECEIPT', r.orderId, new Date(r.createdAt).toLocaleString(), '', ...r.items.map(i => `${i.qty} × ${i.name} (${desc(i)}) - ${money(i.qty * i.price)}`), '',
      'Subtotal: ' + money(r.subtotal), ...(r.discount ? ['Promo ' + r.discount.code + ': -' + money(r.discount.amount)] : []), 'Total: ' + money(r.total), 'Pickup: ' + r.pickup, ...(r.nickname ? ['Name: ' + r.nickname] : []), ...(r.notes ? ['Notes: ' + r.notes] : []), '', r.mode === 'cloud-demo' ? 'Classroom order stored in DynamoDB. No payment collected.' : 'Simulated local order: no AWS transaction or payment.'].join('\n');
  }
  const stageOf = r => { if (r.mode === 'cloud-demo') return Math.max(0, ['RECEIVED','BAKING','QUALITY_CHECK','READY'].indexOf(r.status)); const e = Date.now() - Date.parse(r.createdAt); return e < 5000 ? 0 : e < 13000 ? 1 : e < 21000 ? 2 : 3; };
  const STEPS = [['📥', 'Received'], ['🔥', 'Baking'], ['✅', 'Quality check'], ['🛍', 'Ready']];
  function trackerEl(r) { const st = stageOf(r); return h('div', { class: 'tracker', id: 'tracker', role: 'img', 'aria-label': 'Order status: ' + STEPS[st][1] }, STEPS.map(([ic, l], i) => h('div', { class: 'tstep' + (i < st || st === 3 ? ' done' : i === st ? ' now' : '') }, h('i', { text: ic }), l))); }

  let trackingGeneration = 0;
  function renderDrawer() {
    trackingGeneration++;
    clearInterval(tick);
    $('tab-cart').setAttribute('aria-pressed', String(view === 'cart' || view === 'receipt')); $('tab-orders').setAttribute('aria-pressed', String(view === 'orders'));
    const b = $('drawer-body'); b.replaceChildren();
    if (view === 'receipt' && current) return renderReceipt(b);
    if (view === 'orders') return renderOrders(b);
    if (pending || busy) { b.append(h('p',{role:'status',text:busy ? 'Submitting to AWS…' : (checkoutError || 'An order is awaiting confirmation. Retry the same request to avoid duplicates.')}),h('button',{class:'btn',type:'button',disabled:busy,text:'Retry same checkout',onclick:checkout})); return; }
    if (!cart.length) { b.append(h('p', { class: 'muted', text: 'Your cart is empty. Choose a pizza from the menu.' }), h('button', { class: 'btn', type: 'button', text: 'Browse the menu', onclick: () => { closeDrawer(); location.hash = '#menu'; } })); return; }
    const t = totals();
    for (const item of cart) {
      const minus = h('button', { type: 'button', 'aria-label': 'Decrease ' + item.name, text: '−', onclick: () => { item.qty--; if (!item.qty) cart = cart.filter(x => x !== item); after(); } });
      const plus = h('button', { type: 'button', 'aria-label': 'Increase ' + item.name, text: '+', disabled: item.qty >= 20, onclick: () => { item.qty++; after(); } });
      b.append(h('div', { class: 'cartrow' }, h('div', {}, h('strong', { text: item.name }), h('small', { text: desc(item) }), h('small', { text: money(item.price) + ' each' })),
        h('div', { class: 'qty' }, minus, h('span', { text: String(item.qty) }), plus), h('button', { class: 'btn ghost sm', type: 'button', text: 'Remove', onclick: () => { cart = cart.filter(x => x !== item); after(); } }), h('strong', { text: money(item.price * item.qty) })));
    }
    const pm = h('p', { class: 'msg' + (promoCode ? (t.d && t.d.amount ? ' good' : ' bad') : ''), role: 'status', text: promoCode ? (t.d ? (t.d.amount ? '✓ ' + t.d.code + ' applied: ' + t.d.label : t.d.code + ' needs a bigger order (' + t.d.label + ')') : 'That code is not valid.') : 'Try SLICE8 (8% off).' });
    const pin = h('input', { type: 'text', id: 'promo-in', value: promoCode, maxLength: 12, placeholder: 'Promo code', 'aria-label': 'Promo code', autocomplete: 'off' });
    b.append(h('div', { class: 'form' }, h('label', { htmlFor: 'promo-in', text: 'Promo code (demo)' }), h('div', { class: 'promo' }, pin, h('button', { class: 'btn alt sm', type: 'button', text: 'Apply', onclick: () => { promoCode = pin.value.trim().toUpperCase(); renderDrawer(); } })), pm,
      h('label', { htmlFor: 'f-time', text: 'Pickup time' }), (() => { const s = h('select', { id: 'f-time', onchange: e => form.time = e.target.value }, slots().map(([v, l]) => h('option', { value: v, text: l }))); s.value = form.time; return s; })(),
      h('p', { class:'fine', text:'Classroom demo only. No personal information or payment details are requested.' })));
    b.append(h('div', { style: 'margin-top:14px' }, h('div', { class: 'sumrow' }, h('span', { text: 'Subtotal' }), h('span', { text: money(t.subtotal) })),
      t.d && t.d.amount ? h('div', { class: 'sumrow disc' }, h('span', { text: 'Promo ' + t.d.code }), h('span', { text: '−' + money(t.amount) })) : null,
      h('div', { class: 'sumrow' }, h('span', { text: 'Pickup fee' }), h('span', { text: 'NT$0' })), h('div', { class: 'sumrow grand' }, h('span', { text: 'Total' }), h('span', { text: money(t.total) }))),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn', type: 'button', text: demoMode ? 'Place simulated order' : 'Place cloud demo order', onclick: checkout }), h('button', { class: 'btn ghost', type: 'button', text: 'Clear cart', onclick: () => { cart = []; promoCode = ''; after(); } })),
      h('p', { role:'status', class:'fine', text:checkoutError }), h('p', { class: 'fine', text: demoMode ? 'Simulation only. No network requests, real food or payment. Receipt stored in this browser.' : 'Checkout sends pizza selections to AWS. No real food or payment.' }));
  }
  function after() { updateCount(); persist(); renderDrawer(); }
  function uuid() {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const x = Array.from(b, v => v.toString(16).padStart(2, '0')).join('');
    return [x.slice(0,8),x.slice(8,12),x.slice(12,16),x.slice(16,20),x.slice(20)].join('-');
  }
  async function checkout() {
    if (busy) return;
    if (demoMode) {
      if (!cart.length) return;
      if (cart.length > 20 || cart.reduce((n,i)=>n+i.qty,0)>40) { checkoutError='Maximum 20 selections and 40 pizzas.'; return renderDrawer(); }
      if (promoCode && !Object.hasOwn(C.promos,promoCode)) { checkoutError='Remove or correct the invalid promo code.'; return renderDrawer(); }
      const items=cart.map(x=>C.line(x.id,x.size,x.crust,x.extras,x.qty));
      const subtotal=C.total(items), discount=C.promo(promoCode,subtotal);
      const r={orderId:'DEMO-'+uuid(),createdAt:new Date().toISOString(),items,subtotal,discount:discount?.amount?discount:null,total:subtotal-(discount?.amount||0),pickup: [20,30,45,60][Number(form.time)]+' minutes (simulated)',mode:'local-demo'};
      hist=[r,...hist].slice(0,30); cart=[]; promoCode=''; current=r; view='receipt'; persist(); updateCount(); return renderDrawer();
    }
    if (!pending) {
      if (!cart.length) return;
      if (!menuState.live) { checkoutError = 'Live menu unavailable. Refresh before placing a cloud order.'; return renderDrawer(); }
      if (cart.length > 20 || cart.reduce((n,i)=>n+i.qty,0)>40) { checkoutError='Maximum 20 selections and 40 pizzas per order.'; return renderDrawer(); }
      if (promoCode && !Object.hasOwn(C.promos,promoCode)) { checkoutError='Remove or correct the invalid promo code.'; return renderDrawer(); }
      pending = {checkoutId:uuid(), items:cart.map(({id,size,crust,extras,qty})=>({id,size,crust,extras,qty})),promoCode,pickup:form.time};
      if (!store.set(K.pending,pending)) { pending=null; checkoutError='Browser storage unavailable. Enable storage before checkout to protect against duplicate orders.'; return renderDrawer(); }
    }
    busy=true; checkoutError=''; renderDrawer();
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),15000);
    try {
      const res=await fetch(SliceConfig.apiBase + '/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pending),signal:controller.signal});
      const data=await res.json();
      if (res.status===400) { store.set(K.pending,null); pending=null; throw Error(data.message || 'Order rejected. Correct your cart.'); }
      if (![200,201].includes(res.status)) throw Error(data.message || 'HTTP '+res.status);
      const r=data.order;
      if (data.source!=='Amazon DynamoDB' || !r || r.orderId!=='S8-'+pending.checkoutId.replaceAll('-','') || r.mode!=='cloud-demo' || !Array.isArray(r.items) || !Number.isFinite(r.total)) throw Error('Unexpected response; confirmation not verified.');
      hist=[r,...hist.filter(x=>x.orderId!==r.orderId)].slice(0,30);
      cart=[]; promoCode=''; current=r; view='receipt'; updateCount();
      if (store.set(K.hist,hist) && store.set(K.cart,cart)) { store.set(K.pending,null); pending=null; }
      else checkoutError='Receipt confirmed, but local storage failed. Keep your receipt.';
    } catch(error) { checkoutError=(pending?'Confirmation unavailable. Retry the same checkout. ':'')+String(error.message || error); }
    finally {clearTimeout(timer);busy=false;renderDrawer();}
  }
  function renderReceipt(b) {
    const r = current;
    b.append(h('h3', { text: r.mode === 'local-demo' ? 'Simulated order placed 🎉' : 'Order placed 🎉' }), h('p', { class: 'muted', text: r.orderId + (r.mode === 'cloud-demo' ? ' · Stored in Amazon DynamoDB' : ' · simulated local demo') }), trackerEl(r), h('p', { id: 'tracking-message', role: 'status', class: 'fine', text: r.mode === 'cloud-demo' ? 'Last confirmed status · connecting to live AWS tracking…' : 'Simulated tracking · progresses automatically in this browser.' }),
      h('pre', { class: 'receipt', text: receiptText(r) }),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn alt sm', type: 'button', text: 'Download JSON', onclick: () => download(r) }), h('button', { class: 'btn ghost sm', type: 'button', text: 'Copy receipt', onclick: () => { if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(receiptText(r)).then(() => toast('Receipt copied'), () => toast('Use Download JSON instead')); else { const field = h('textarea', { 'aria-label': 'Receipt text' }, receiptText(r)); field.style.position = 'fixed'; field.style.left = '-9999px'; $('drawer').append(field); field.select(); let copied = false; try { copied = document.execCommand('copy'); } catch {} field.remove(); toast(copied ? 'Receipt copied' : 'Use Download JSON instead'); } } }), h('button', { class: 'btn sm', type: 'button', text: 'Order again', onclick: () => { view = 'cart'; closeDrawer(); location.hash = '#menu'; } })));
    if (r.mode === 'cloud-demo') {
      const generation = trackingGeneration;
      let inFlight = false;
      const active = () => generation === trackingGeneration && current === r && view === 'receipt' && $('drawer').classList.contains('on');
      async function pollStatus() {
        if (!active() || document.hidden || inFlight) return;
        inFlight = true;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        try {
          if (!/^S8-[0-9a-f]{32}$/.test(r.orderId)) throw Error('Invalid tracking ID');
          const res = await fetch(SliceConfig.apiBase + '/orders/' + encodeURIComponent(r.orderId), {cache:'no-store', signal:controller.signal});
          if (!res.ok) throw Error('HTTP ' + res.status);
          const data = await res.json();
          if (data.source !== 'Amazon DynamoDB' || data.orderId !== r.orderId || !['RECEIVED','BAKING','QUALITY_CHECK','READY'].includes(data.status)) throw Error('Unexpected tracking response');
          if (!active()) return;
          if (r.status !== data.status) {
            r.status = data.status;
            hist = hist.map(x => x.orderId === r.orderId ? {...x, status:r.status} : x);
            store.set(K.hist, hist);
            $('tracker').replaceWith(trackerEl(r));
          }
          $('tracking-message').textContent = 'Live AWS status: ' + STEPS[stageOf(r)][1] + ' · checked ' + new Date().toLocaleTimeString();
          if (r.status === 'READY') clearInterval(tick);
        } catch (error) {
          if (active()) $('tracking-message').textContent = 'Live tracking unavailable; showing last confirmed status. Retrying automatically.';
        } finally { clearTimeout(timeout); inFlight = false; }
      }
      tick = setInterval(pollStatus, 10000);
      setTimeout(pollStatus, 0);
    }
    if (r.mode !== 'cloud-demo' && stageOf(r) < 3) tick = setInterval(() => { const o = $('tracker'); if (!o) return clearInterval(tick); o.replaceWith(trackerEl(r)); if (stageOf(r) >= 3) clearInterval(tick); }, 1000);
  }
  function renderOrders(b) {
    if (!hist.length) { b.append(h('p', { class: 'muted', text: 'No demo orders yet.' })); return; }
    for (const r of hist) b.append(h('div', { class: 'histrow' }, h('div', {}, h('strong', { text: r.orderId }), h('small', { text: new Date(r.createdAt).toLocaleString() + ' · ' + money(r.total) })), h('button', { class: 'btn ghost sm', type: 'button', text: 'View', onclick: () => { current = r; view = 'receipt'; renderDrawer(); } })));
    b.append(h('div', { class: 'btnrow' }, h('button', { class: 'btn ghost sm', type: 'button', text: 'Clear order history', onclick: () => { hist = []; current = null; persist(); renderDrawer(); toast('History cleared'); } })));
  }
  function download(r) { const u = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' })), a = h('a', { href: u, download: r.orderId + '.json' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 500); }

  renderMenu(); updateCount();
})();
