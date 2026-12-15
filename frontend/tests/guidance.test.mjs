import assert from 'node:assert/strict';
import test from 'node:test';
import { History, priority, rules } from '../src/lib/guidance.js';
import { matches, spice } from '../src/lib/assistance.js';

test('Appendix coverage index is complete and disjoint', () => {
  const cases = Object.values(rules).flatMap(r => r.cases);
  assert.equal(Object.keys(rules).length,60);
  assert.equal(cases.length,189);
  assert.equal(new Set(cases).size,189);
  assert(!cases.some(c=>/^G|D[456]/.test(c)));
});
test('3.4E quiet reading, paused timers, invalid basket and visible progress', () => {
  const s = new History();
  const review = {screen:'cart',valid:true};
  s.tick(20000);
  assert.equal(s.cue(review),undefined);
  s.note('reverse');
  assert.equal(s.cue({...review,valid:false}),undefined);
  assert.equal(s.cue(review),'3.4E');
  s.progress();
  s.note('ineffective');
  s.note('ineffective');
  s.tick(90000,true);
  assert.equal(s.cue(review),undefined);
  s.tick(20000);
  assert.equal(s.cue(review),'3.4E');
  s.tick(1);
  assert.equal(s.cue(review),undefined);
});
test('3.3A exact dish, price taps, time window and 3.10E screen dismissal', () => {
  const s = new History();
  const dish = {screen:'menu',dish:'B'};
  for (const event of ['open','price','price','open']) s.note(event,'A');
  assert.equal(s.cue(dish),undefined);
  assert.equal(s.cue({...dish,dish:'A'}),'3.3A');
  s.silent.add('menu');
  assert.equal(s.cue({...dish,dish:'A'}),undefined);
  s.silent.add('cart');
  s.tick(20000);
  s.note('summary');s.note('summary');
  assert.equal(s.cue({screen:'checkout',valid:true}),undefined);
  s.silent.clear();
  assert.equal(s.cue({screen:'checkout',valid:true}),'3.6D');
  s.tick(1);
  assert.equal(s.cue({...dish,dish:'A'}),undefined);
});
test('3.9B misses on different elements cannot combine and expired misses drop out', () => {
  const s = new History();
  assert(!s.miss('add'));assert(!s.miss('add'));assert(!s.miss('back'));
  s.tick(60001);
  assert(!s.miss('add'));assert(!s.miss('add'));assert(s.miss('add'));
  assert.equal(s.events.length,0);
});
test('3.3F reading alone, fresh category evidence and visit limits', () => {
  const s = new History();
  s.tick(45000);s.signal('dwell');s.category('B','A');s.category('A','B');
  assert.equal(s.food.size,1);
  s.tick(1);s.category('B','A');
  assert.equal(s.food.size,2);
  s.accepted();
  s.tick(179999);s.signal('dwell');assert.equal(s.food.size,0);
  s.tick(1);s.signal('dwell');assert.equal(s.food.size,1);
  s.tick(120001);assert.equal(s.food.size,0);
  s.reset();s.signal('back');assert.equal(s.food.size,0);
  for(let i=0;i<3;i++) s.note('back','dish');
  s.signal('back');assert.equal(s.food.size,1);
  s.accepted();s.tick(180000);s.accepted();s.tick(180000);
  s.signal('dwell');assert.equal(s.food.size,0);
});
test('3.10D automatic assistance priority', () => {
  const flags={blocked:true, help:true, access:true, navigation:true, food:true};
  for (const level of Object.keys(flags)) { assert.equal(priority(flags),level); flags[level]=false; }
  assert.equal(priority(flags),'quiet');
});
test('3.3F filter stock, verified spice, category, budget and cap',()=>{
  const a = {cat_id:'A',price:99,is_available:true};
  const b = {...a,dietary_flags:'spicy'};
  assert.equal(spice(a),'unknown');
  assert.deepEqual(matches([a,b,{...b,is_available:false}],{heat:'spicy',category:'A',budget:100}),[b]);
  assert.equal(matches([a,b],{heat:'mild'}).length,0);
  assert.equal(matches([a,b],{budget:98}).length,0);
  assert.equal(matches([a,b,a,b],{}).length,3);
});
test('3.2A, 3.2B, 3.3B, 3.4C, 3.5B, 3.5D, 3.6A, 3.6C and 3.9A require corroboration', () => {
  for (const [id,screen,events,opts] of [
    ['3.2A','menu',['turn','turn']],
    ['3.2B','menu',['menuTitle','menuTitle','return'],{category:'x'}],
    ['3.3B','menu',['heading','heading'],{dish:'x'}],
    ['3.4C','cart',['swipe','swipe'],{row:'x'}],
    ['3.5B','menu',['recipient','recipient','open','open'],{dish:'x'}],
    ['3.5D','split',['split','split','amount','amount']],
    ['3.6A','cart',['round','round']],
    ['3.6C','checkout',['method','method']],
    ['3.9A','status',['language','language']],
  ]) {
    const h = new History();
    const context = {screen,...opts};
    for(const e of events) {
      assert.equal(h.cue(context),undefined);
      h.note(e,e==='language'?screen:'x');
    }
    if(id==='3.3B')h.tick(10000);
    assert.equal(h.cue(context),id);
  }
});

test('3.4A and 3.6D require activity on the actual summary', () => {
  const h = new History();
  h.note('back','one'); h.note('back','two');
  h.note('subtotal'); h.note('subtotal');
  assert.equal(h.cue({screen:'menu',valid:true}),undefined);
  h.note('back','one');
  assert.equal(h.cue({screen:'menu',valid:true}),'3.4A');
  h.reset();
  h.tick(20000);
  assert.equal(h.cue({screen:'checkout',valid:true}),undefined);
  h.note('summary'); h.note('summary');
  assert.equal(h.cue({screen:'checkout',valid:true}),'3.6D');
});
test('3.10F failed actions are limited to the same control and reset after progress', () => {
  const h = new History();
  const control = {};
  const ctx = { screen:'status',control };
  h.note('failed',control); h.note('failed',control); h.note('failed',{});
  assert.equal(h.cue(ctx),undefined);
  h.tick(10001);
  h.note('failed',control);
  assert.equal(h.cue(ctx),undefined);
  h.note('failed',control); h.note('failed',control);
  assert.equal(h.cue(ctx),'fallback');
  h.progress();
  assert.equal(h.cue(ctx),undefined);
});
