/* Slice Eight catalog + pricing rules (shared by the shop and the project test page). */
(function (root) {
  'use strict';
  const menu = [
    { id: 'margherita', name: 'Margherita', desc: 'Tomato, mozzarella & fresh basil', base: 220, diet: 'veg', spicy: false, tag: 'The classic' },
    { id: 'pepperoni', name: 'Pepperoni', desc: 'Crispy pepperoni & melted mozzarella', base: 260, diet: 'meat', spicy: false, tag: 'Crowd favorite' },
    { id: 'bbq', name: 'BBQ Chicken', desc: 'Smoky BBQ sauce, chicken & red onion', base: 290, diet: 'meat', spicy: false, tag: 'Smoky & sweet' },
    { id: 'tropical', name: 'Hawaiian', desc: 'Ham, pineapple & mozzarella', base: 250, diet: 'meat', spicy: false, tag: 'Sweet & savory' },
    { id: 'garden', name: 'Garden Veggie', desc: 'Mushrooms, peppers, olives & greens', base: 240, diet: 'veg', spicy: false, tag: 'Fresh & colorful' },
    { id: 'quattro', name: 'Four Cheese', desc: 'Mozzarella, cheddar, gorgonzola & parmesan', base: 300, diet: 'veg', spicy: false, tag: 'Extra cheesy' },
    { id: 'diavola', name: 'Diavola', desc: 'Spicy salami, chili & mozzarella', base: 310, diet: 'meat', spicy: true, tag: 'Brings the heat' },
    { id: 'funghi', name: 'Funghi', desc: 'Mushrooms, thyme & mozzarella', base: 260, diet: 'veg', spicy: false, tag: 'Earthy & rich' }
  ];
  const sizes = { small: -70, medium: 0, large: 90 };
  const crusts = { classic: 0, thin: 0, 'cheese-stuffed': 50 };
  const toppings = ['Pepperoni', 'Mushrooms', 'Extra cheese', 'Olives', 'Pineapple', 'Chicken', 'Bell peppers', 'Red onion'];
  const promos = { SLICE8: { label: '8% off', calc: s => Math.round(s * 0.08) }, XMAS: { label: 'NT$30 off orders of NT$300+', calc: s => s >= 300 ? 30 : 0 } };
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  function line(id, size, crust, extras = [], qty = 1) {
    const product = id === 'custom' ? { id: 'custom', name: 'Build your own', base: 260 } : menu.find(x => x.id === id);
    if (!product || !own(sizes, size) || !own(crusts, crust) || !Array.isArray(extras) ||
        extras.some(x => !toppings.includes(x)) || new Set(extras).size !== extras.length ||
        !Number.isInteger(qty) || qty < 1 || qty > 20 || (id !== 'custom' && extras.length)) throw Error('Invalid pizza selection');
    const sorted = [...extras].sort();
    return { key: JSON.stringify([id, size, crust, sorted]), id, name: product.name, size, crust, extras: sorted,
      price: product.base + sizes[size] + crusts[crust] + 25 * sorted.length, qty };
  }
  function total(items) { return items.reduce((sum, x) => sum + line(x.id, x.size, x.crust, x.extras, x.qty).price * x.qty, 0); }
  function promo(code, subtotal) {
    const c = String(code || '').trim().toUpperCase();
    if (!own(promos, c)) return null;
    const amount = Math.min(promos[c].calc(subtotal), subtotal);
    return amount > 0 ? { code: c, label: promos[c].label, amount } : { code: c, label: promos[c].label, amount: 0 };
  }
  function pizzaOfTheDay(date = new Date()) {
    const day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 864e5);
    return menu[day % menu.length];
  }
  async function loadLiveMenu(fetcher = globalThis.fetch) {
    if (!globalThis.SliceConfig?.apiBase) return {live:false, local:true, count:menu.length};
    const start = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetcher(SliceConfig.apiBase + '/menu', {cache: 'no-store', signal: controller.signal});
      if (!res.ok) throw Error('HTTP ' + res.status);
      const data = await res.json();
      if (data.source !== 'Amazon DynamoDB' || !Array.isArray(data.pizzas) || data.count !== menu.length || data.pizzas.length !== menu.length) throw Error('Incomplete catalog');
      const records = new Map(data.pizzas.map(x => [x.pizzaId, x]));
      const next = menu.map(p => {
        const x = records.get(p.id);
        if (!x || x.available !== true || !Number.isSafeInteger(x.price) || x.price < 70 || x.price > 100000 || !['veg','meat'].includes(x.diet) || typeof x.spicy !== 'boolean' || ![x.name,x.description,x.tag].every(v => typeof v === 'string' && v.length > 0 && v.length <= 500)) throw Error('Catalog does not match supported demo menu');
        return {id:p.id, name:x.name, desc:x.description, base:x.price, diet:x.diet, spicy:x.spicy, tag:x.tag};
      });
      menu.splice(0, menu.length, ...next);
      return {live:true, count:next.length, ms:Math.round(performance.now()-start)};
    } catch (error) {
      return {live:false, reason:String(error)};
    } finally { clearTimeout(timer); }
  }
  root.SliceCatalog = { loadLiveMenu, menu, sizes, crusts, toppings, promos, line, total, promo, pizzaOfTheDay };
})(globalThis);
