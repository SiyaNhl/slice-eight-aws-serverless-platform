const assert = require('node:assert/strict');
require('../frontend/config.js');
require('../frontend/catalog.js');
const C = globalThis.SliceCatalog;
(async () => {
 assert.equal(C.menu.length, 8);
 assert.equal(C.line('pepperoni','large','classic').price,350);
 assert.equal(C.line('margherita','medium','cheese-stuffed').price,270);
 assert.equal(C.line('custom','medium','thin',['Extra cheese','Olives']).price,310);
 assert.equal(C.total([C.line('pepperoni','large','classic',[],2),C.line('custom','medium','classic',['Extra cheese'])]),985);
 assert.equal(C.promo('SLICE8',985).amount,79);
 assert.equal(C.promo('XMAS',250).amount,0);
 assert.equal(C.promo('XMAS',350).amount,30);
 assert.throws(()=>C.line('bbq','giant','classic'));
 assert.throws(()=>C.line('bbq','medium','classic',['Olives']));
 let called=false; assert.equal((await C.loadLiveMenu(()=>{called=true;throw Error('Unexpected fetch')})).local,true); assert.equal(called,false);
 console.log('11 catalog and offline-mode checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
