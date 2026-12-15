// Requires a local disposable database, an unused test table and Playwright.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const env = process.env;
const url = new URL(env.RB99_BASE);
assert(['localhost','127.0.0.1'].includes(url.hostname));
const base = url.origin + '/t/' + env.RB99_QR;
const api = url.origin + '/api/v1';
async function run() {
  const browser = await chromium.launch({ channel: env.RB99_BROWSER || 'msedge', headless: true });
  const errors = [];
  try {
    const options = { viewport: {width: 390, height: 844}, reducedMotion:'reduce' };
    const p = await browser.newPage(options);
    const q = await browser.newPage(options);
    const admin = await browser.newPage({ viewport:{ width:1366, height:960 }, reducedMotion:'reduce' });
    for (const page of [p,q,admin]) {
      page.setDefaultTimeout(7500);
      page.on('pageerror',error => errors.push(error.message));
      page.on('response',res => { if(res.status() >= 500) errors.push(res.url().split('?')[0]); });
    }
    async function request(path,data,method='post') {
      const response = await admin.request[method](api + path,{data});
      assert(response.ok(), path + ' ' + response.status() + ' ' + (response.ok() ? '' : await response.text()));
      return response.status() === 204 ? null : response.json();
    }
    async function shot(page, name, fullPage=false) {
      await page.waitForTimeout(450);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(overflow <= 1, name + ' overflows by ' + overflow);
      if (!env.RB99_SCREEN) return;
      fs.mkdirSync(env.RB99_SCREEN,{recursive:true});
      if (fullPage) await page.evaluate(() => window.scrollTo(0,0));
      await page.screenshot({ style:fullPage ? '.customer-header,.bottom-bar {position:static!important}' : '', path:env.RB99_SCREEN+'/'+name+'.png',fullPage,animations:'disabled' });
    }
    const click = async (page,selector) => page.locator(selector).first().click();
    await request('/auth/login',{username:env.RB99_USER,password:env.RB99_PASSWORD});
    await p.goto(base);
    await p.waitForSelector('.visit-welcome');
    await shot(p,'entry');
    await click(p,'.visit-welcome button');
    await p.waitForSelector('.menu-card-add');
    await shot(p,'menu');
    await click(p,'.visit-call');
    await p.waitForSelector('[role=dialog]');
    await shot(p,'call-staff');
    await click(p,'[role=dialog] .primary-btn');
    await p.getByText('Waiting for staff').waitFor();
    assert.equal(await p.locator('.crew-strip').count(),0);
    await shot(p, 'waiting');
    const call = (await request('/queue/assistance',undefined,'get')).at(-1);
    await admin.goto(url.origin+'/staff/queue');
    await admin.waitForSelector('.assist-alert');
    await shot(admin,'staff-call');
    await request('/queue/assistance/'+call.request_id+'/acknowledge',{});
    await p.getByText('Staff are on the way').waitFor();
    await request('/queue/assistance/'+call.request_id+'/resolve',{});
    await p.getByText('Staff request resolved').waitFor();
    await click(p,'.crew-strip button');
    console.log('Staff lifecycle passed');
    await click(p,'.menu-card-add');
    await click(p,'.floating-cart-pill');
    await p.locator('.priority-picker select').selectOption('senior');
    await p.waitForSelector('.priority-picker select:enabled');
    await shot(p,'review',true);
    await q.goto(base);
    await click(q,'.visit-welcome button:last-of-type');
    await q.waitForSelector('.menu-card-add');
    await shot(q,'easier');
    await click(q,'.menu-card-add');
    await click(q,'.floating-cart-pill');
    await q.waitForSelector('.priority-picker');
    await shot(q,'easier-review',true);
    await q.reload();
    await q.waitForSelector('.cart-line');
    await click(q,'.visit-owner button');
    await q.waitForSelector('.split-share-item-row');
    await shot(q,'split',true);
    await p.waitForSelector('.visit-owner');
    await click(p,'[data-action=checkout]');
    await p.waitForSelector('[data-action=place]:enabled');
    await shot(p,'confirm',true);
    const [response] = await Promise.all([p.waitForResponse(r => /orders\/\d+$/.test(r.url()) && r.request().method()==='POST'),
      click(p,'[data-action=place]')]);
    assert.equal(response.status(),201);
    const ticket = await response.json();
    const tid = ticket.txn_id;
    assert.equal(ticket.shares.length,2);
    assert(ticket.is_priority);
    assert.equal(Number(ticket.discount_amount),0);
    console.log('Two phones, restoration and priority passed');
    const cashier = async () => (await request('/queue/cashier',undefined,'get')).find(x=>x.txn_id===tid);
    const first = await cashier();
    await admin.goto(url.origin+'/staff/cashier');
    await admin.waitForSelector('.checkout-card');
    await shot(admin,'cashier',true);
    await request('/queue/'+tid+'/verification',{log_id:first.pending_verifications[0].log_id,outcome:'verified'});
    const verified = await cashier();
    const mine = verified.shares.find(s=>s.device_id===ticket.shares.find(x=>x.is_me).device_id);
    assert(Number(mine.amount)<Number(ticket.shares.find(x=>x.is_me).amount));
    const second = verified.shares.find(s=>s.payment_id!==mine.payment_id);
    assert.equal(Number(second.amount),Number(ticket.shares.find(x=>!x.is_me).amount));
    await request('/queue/'+tid+'/payment',{payment_id:second.payment_id,tender:'card',amount:second.amount});
    const kitchen = async () => (await request('/queue',undefined,'get')).find(x=>x.txn_id===tid);
    assert(!await kitchen());
    await p.waitForSelector('.payment-card-grid');
    await click(p,'.payment-card-grid button:last-child');
    await p.waitForSelector('.merchant-guide');
    await shot(p,'merchant',true);
    const field = p.locator('.receipt-card form input.text-input').first();
    await field.fill('bad reference!');
    await field.blur();
    assert.equal(await field.getAttribute('aria-invalid'),'true');
    assert(await p.locator('.receipt-card form button[type=submit]').isDisabled());
    await Promise.all([
      p.waitForResponse(r => r.url().includes('/receipt/'+tid) && r.ok()),
      p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))),
    ]);
    await p.getByRole('button',{name:'Yes or unsure'}).click();
    await p.getByText(/Do not send money again/).waitFor();
    assert.equal(await p.locator('.merchant-guide').count(), 0);
    await shot(p,'wallet-return',true);
    const reference = 'TEST-ONLY-'+tid;
    await p.locator('.receipt-card form input.text-input').first().fill(reference);
    await click(p,'.receipt-card form button[type=submit]');
    await p.getByText('Waiting for Cashier Confirmation').first().waitFor();
    assert(!await kitchen());
    await request('/queue/'+tid+'/payment',{payment_id:mine.payment_id,tender:'merchant_qr',amount:mine.amount,reference});
    assert(await kitchen());
    await admin.goto(url.origin+'/staff/queue');
    await admin.waitForTimeout(700);
    await shot(admin,'kitchen');
    console.log('Mock card and QR verification, share barrier and queue passed');
    await click(p,'[data-action=status]');
    await p.waitForSelector('.status-order-card');
    for (const status of ['preparing','ready','completed']) {
      await request('/queue/'+tid+'/status',{status},'patch');
      await p.waitForTimeout(600);
      await shot(p,status,true);
    }
    await click(p,'.status-order-card .ghost-btn');
    await p.waitForSelector('[role=dialog] .primary-btn');
    assert(!(await request('/queue/assistance',undefined,'get')).some(x=>x.txn_id===tid));
    await click(p,'[role=dialog] .primary-btn');
    await p.getByText('Waiting for staff').waitFor();
    const issue = (await request('/queue/assistance',undefined,'get')).find(x=>x.txn_id===tid);
    assert(issue);
    await request('/queue/assistance/'+issue.request_id+'/acknowledge',{});
    await request('/queue/assistance/'+issue.request_id+'/resolve',{});
    const latest = await request('/analytics/summary',undefined,'get');
    assert(latest.headline.orders >= 1);
    await admin.goto(url.origin+'/admin/dashboard');
    await admin.waitForSelector('.data-table');
    await shot(admin,'admin',true);
    assert.deepEqual(errors,[]);
    console.log('Delivery and admin passed');
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
