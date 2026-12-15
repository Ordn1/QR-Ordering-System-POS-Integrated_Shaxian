// Use a fresh local table and the documented demo seed.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const env = process.env;

async function run() {
  const url = new URL('/t/' + env.RB99_QR, env.RB99_BASE);
  assert(['127.0.0.1', 'localhost'].includes(url.hostname));
  const browser = await chromium.launch({ channel: env.RB99_BROWSER || 'msedge', headless: true });
  const p = await browser.newPage({ viewport: { width:390, height:844 }, reducedMotion:'reduce' });
  p.setDefaultTimeout(7000);
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  const click = selector => p.locator(selector).first().click();
  const snap = async name => {
    await p.waitForTimeout(600);
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
    if (env.RB99_SCREEN) await p.screenshot({ path: env.RB99_SCREEN + '/' + name + '.png' });
  };
  const recipient = p.locator('[data-action=recipient]');
  try {
    await p.goto(url.href);
    await p.locator('.visit-welcome button').first().press('Enter');
    await p.waitForSelector('.menu-card-add');
    await p.waitForSelector('.popular-card');
    await click('.popular-pager button:last-child');
    await p.waitForSelector('.popular-pager button:first-child:enabled');
    await click('.popular-pager button:first-child');
    await p.waitForSelector('.popular-pager button:first-child:disabled');
    // Food assistance keeps no permanent space; Help me choose opens it in a sheet.
    assert.equal(await p.locator('.menu-discovery').count(),0);
    await click('.help-choose');
    await p.waitForSelector('[role=dialog] .food-tabs');
    assert.equal(await p.locator('[role=dialog] .food-tabs button').count(),3);
    await p.keyboard.press('Escape');
    await p.waitForSelector('[role=dialog]', {state:'detached'});
    await p.locator('.visit-help').first().press('Enter');
    await p.waitForSelector('.guide-help');
    await snap('help');
    await click('.help-actions li:nth-child(3) button');
    await p.fill('[role=dialog] input','Diner B');
    await snap('companion');
    await click('[role=dialog] .primary-btn');
    await p.waitForFunction(() => document.querySelector('[data-action=recipient]')?.value);
    const owner = await recipient.inputValue();
    await click('[data-item-id="MNU-0001"] .menu-card-add');
    await p.waitForSelector('.floating-cart-pill');
    await p.waitForTimeout(1000);
    await p.reload();
    await p.waitForSelector('.floating-cart-pill');
    assert.equal(await recipient.inputValue(), owner);
    // On the menu the Easier Mode banner switches directly; display settings open from Help.
    await click('.visit-help');
    await click('.help-actions li:first-child button');
    await p.waitForSelector('.display-toggles');
    await snap('display');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(600);
    await click('.menu-category-tab:nth-child(2)');
    await p.waitForTimeout(450);
    await click('.menu-category-tab:first-child');
    for(let n=0; n<3; n++) {
      await p.waitForTimeout(450);
      await click('.menu-card-tap');
      await p.waitForTimeout(500);
      if (n === 0) await snap('dish');
      await click('[data-action=back]');
    }
    const toggle = '.food-heading button[aria-expanded]';
    await p.waitForSelector(toggle);
    assert.match(await p.textContent(toggle), /Regular Kimbap/);
    assert.equal(await p.locator('.food-card').count(),0);
    await click(toggle);
    await p.waitForSelector('.food-card');
    assert.doesNotMatch(await p.textContent('.food-card .food-name'), /Regular Kimbap/);
    await snap('pairing');
    await click(toggle);
    assert.equal(await p.locator('.food-card').count(),0);
    await click('.food-heading button:last-child');
    await p.waitForSelector('.food-help', {state:'detached'});
    await recipient.selectOption({index:0});
    await p.waitForFunction(() => document.querySelector('[data-action=recipient]').value === '');
    await p.setViewportSize({width:1366,height:900});
    await snap('desktop-menu');
    await click('.floating-cart-pill');
    await p.waitForSelector('.cart-line');
    assert.match(await p.textContent('.cart-group-title'), /Diner B/);
    assert.equal(await p.locator('.cart-line').count(),1);
    assert.deepEqual(errors,[]);
    console.log('Passed keyboard entry, companion restoration, pairing, collapse, hide, recipient and desktop layout');
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode=1; });
