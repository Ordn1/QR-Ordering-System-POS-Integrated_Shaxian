// Simulates a slow connection and one failed menu request without modifying server data.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const env = process.env;

async function run() {
  const url = new URL('/t/' + env.RB99_QR, env.RB99_BASE);
  assert(['127.0.0.1','localhost'].includes(url.hostname));
  const browser = await chromium.launch({ channel:env.RB99_BROWSER || 'msedge', headless:true });
  const p = await browser.newPage({ viewport:{width:375,height:812}, reducedMotion:'reduce' });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.setDefaultTimeout(7000);
  const visit = url.href;
  try {
    await p.goto(url.origin+'/t/00000000-0000-4000-8000-000000000000');
    await p.getByText(/QR code is not recognised/).first().waitFor();
    assert.equal(await p.locator('.menu-card-add').count(),0);
    await p.goto(visit + '/receipt?txn_id=1');
    await p.getByText('This visit has ended').waitFor();
    await p.clock.install();
    let resume;
    const ready = new Promise(done => { resume = done; });
    await p.route('**/api/v1/sessions', async route => { await ready; await route.continue(); });
    await p.route('**/api/v1/menu/items*', route => route.abort('failed'));
    await p.goto(visit);
    await p.waitForSelector('.entry-spinner');
    await p.clock.runFor(5100);
    await p.getByText(/Still opening/).waitFor();
    await p.clock.runFor(10000);
    await p.getByText(/Check the restaurant Wi-Fi/).waitFor();
    resume();
    await p.locator('.visit-welcome button').first().click();
    await p.getByText(/menu could not load/).waitFor();
    assert.equal(await p.locator('.food-help,.guide-tip,.assist-offer').count(),0);
    await p.unroute('**/api/v1/menu/items*');
    await p.click('main[role=alert] button');
    await p.waitForSelector('.menu-card-add');
    await p.click('[data-action=search]');
    await p.fill('.search-overlay-input','xxxx-no-match');
    await p.clock.runFor(650);
    await p.waitForSelector('.search-overlay-empty');
    await p.fill('.search-overlay-input','Regular Kimbap');
    await p.click('.search-result-item');
    await p.waitForSelector('[role=dialog] [data-action=add]');
    assert.equal(await p.locator('.floating-cart-pill').count(),0);
    await p.click('[data-action=back]');
    await p.waitForSelector('[role=dialog]', {state:'detached'});
    await p.evaluate(() => window.dispatchEvent(new Event('offline')));
    await p.waitForSelector('.visit-notice[role=alert]');
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await p.waitForSelector('.visit-notice[role=alert]',{state:'detached'});
    await p.click('.visit-help');
    await p.click('.help-actions li:first-child button');
    await p.locator('.display-toggles input').first().check();
    await p.locator('.display-toggles input').last().check();
    await p.click('[role=dialog] .primary-btn');
    await p.waitForSelector('[role=dialog]',{state:'detached'});
    await p.clock.runFor(700);
    assert.equal(await p.locator('html').getAttribute('data-contrast'),'high');
    for (const width of [320,390]) {
      await p.setViewportSize({width,height:844});
      await p.waitForTimeout(350);
      const targets = '.menu-category-tab, .menu-card-add, .visit-call, .visit-help, .visit-language, .header-icon-btn, .popular-add, .help-choose, .table-order-bar';
      const failures = await p.locator(targets).evaluateAll(nodes =>
        nodes.filter(n => n.scrollWidth > n.clientWidth + 1 || n.offsetWidth < 60 || n.offsetHeight < 60)
          .map(n => n.className));
      assert.deepEqual(failures,[]);
    }
    if (env.RB99_SCREEN) await p.screenshot({path:env.RB99_SCREEN+'/contrast.png'});
    assert.deepEqual(errors,[]);
    console.log('Passed invalid QR, missing visit, delayed start, failed menu and retry, search, reconnection, high contrast and Steady Taps sizes');
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode=1; });
