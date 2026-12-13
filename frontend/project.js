/* Project page: live HTTP file checks + pricing rule checks. */
'use strict';
(() => {
  const $ = id => document.getElementById(id), C = SliceCatalog;
  let results = [];
  function render() {
    const body = $('results'); body.replaceChildren();
    for (const r of results) {
      const tr = document.createElement('tr');
      for (const v of [r.name, r.observed, r.ms === null ? '-' : r.ms + ' ms', r.pass ? 'PASS' : 'FAIL']) { const td = document.createElement('td'); td.textContent = v; tr.append(td); }
      tr.lastChild.className = r.pass ? 'pass' : 'fail'; body.append(tr);
    }
    if (!results.length) { const row = body.insertRow(), td = row.insertCell(); td.colSpan = 4; td.textContent = 'Click Run checks.'; }
    $('summary').textContent = results.length ? `${results.filter(r => r.pass).length} of ${results.length} checks passed.` : 'Not tested.';
    $('export-checks').disabled = !results.length;
  }
  async function run() {
    results = []; $('run-checks').disabled = $('clear-checks').disabled = true;
    try {
      for (const f of ['index.html', 'project.html', 'style.css', 'catalog.js', 'shop.js', 'festive.js', 'festive.css', 'images/bell.svg', 'project.js', 'cloud.js', ...C.menu.map(p => 'images/' + p.id + '.svg'), 'config.js', 'architecture.svg', 'openapi.json']) {
        const t = performance.now();
        try { const res = await fetch(f, { cache: 'no-store' }); await res.arrayBuffer(); results.push({ name: 'HTTP ' + f, observed: 'HTTP ' + res.status, ms: Math.round(performance.now() - t), pass: res.ok }); }
        catch { results.push({ name: 'HTTP ' + f, observed: 'Request failed', ms: Math.round(performance.now() - t), pass: false }); }
        render();
      }
      const throws = fn => () => { try { fn(); return false; } catch { return true; } };
      const cases = [
        ['Large pepperoni', () => C.line('pepperoni', 'large', 'classic').price, 350],
        ['Stuffed crust surcharge', () => C.line('margherita', 'medium', 'cheese-stuffed').price, 270],
        ['Custom toppings', () => C.line('custom', 'medium', 'thin', ['Extra cheese', 'Olives']).price, 310],
        ['Two pizzas + custom (acceptance test)', () => C.total([C.line('pepperoni', 'large', 'classic', [], 2), C.line('custom', 'medium', 'classic', ['Extra cheese'])]), 985],
        ['Large stuffed Diavola', () => C.line('diavola', 'large', 'cheese-stuffed').price, 450],
        ['Promo SLICE8 on NT$985', () => C.promo('slice8', 985).amount, 79],
        ['Promo XMAS needs NT$300+', () => C.promo('XMAS', 250).amount, 0],
        ['Promo XMAS on NT$350', () => C.promo('XMAS', 350).amount, 30],
        ['Unknown promo rejected', () => C.promo('FREEPIZZA', 500), null],
        ['Pizza of the day is on the menu', () => C.menu.includes(C.pizzaOfTheDay()), true],
        ['Invalid size rejected', throws(() => C.line('bbq', 'giant', 'classic')), true],
        ['Invalid quantity rejected', throws(() => C.line('bbq', 'medium', 'classic', [], 0)), true],
        ['Toppings on a menu pizza rejected', throws(() => C.line('bbq', 'medium', 'classic', ['Olives'])), true]
      ];
      for (const [name, fn, expected] of cases) { let got; try { got = fn(); } catch { got = 'Error'; } results.push({ name, observed: String(got) + ' (expected ' + expected + ')', ms: null, pass: got === expected }); }
    } finally { render(); $('run-checks').disabled = $('clear-checks').disabled = false; }
  }
  $('run-checks').onclick = run; $('clear-checks').onclick = () => { results = []; render(); };
  $('export-checks').onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ date: new Date().toISOString(), scope: 'browser frontend tests', results }, null, 2)], { type: 'application/json' })), a = document.createElement('a');
    a.href = url; a.download = 'slice-eight-test-results.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 500);
  };
})();
