/* End-to-end smoke test: drives the real UI in Chromium and plays a full
 * game — buy-ins, two bank top-ups, a player loan, the final count and the
 * settlement. Run: node test/ui-smoke.mjs
 */

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert';
import { chromium } from 'playwright';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
                '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
  const file = path.join(root, rel);
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});

await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });   // iPhone-ish

const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

let passed = 0;
const step = async (name, fn) => {
  await fn();
  passed++;
  console.log('  ok   ' + name);
};

try {
  await page.goto(base);

  await step('opens on the setup screen', async () => {
    await page.waitForSelector('.hero h1');
    assert.strictEqual(await page.textContent('.hero h1'), 'Teen Patti Ledger');
    assert.ok((await page.textContent('.balance')).includes('₹100'), 'defaults to 10 coins at ₹10');
  });

  await step('token value re-prices the buy-in live', async () => {
    await page.fill('#tv', '20');
    assert.ok((await page.textContent('.balance')).includes('₹200'));
  });

  await step('adds players by name', async () => {
    for (const name of ['Asha', 'Bilal', 'Chetan']) {
      await page.fill('[data-act="add-player-form"] [name="name"]', name);
      await page.click('[data-act="add-player-form"] button[type="submit"]');
    }
    assert.strictEqual(await page.locator('.plist .prow').count(), 3);
  });

  await step('refuses to add the same player twice', async () => {
    await page.fill('[data-act="add-player-form"] [name="name"]', 'asha');
    await page.click('[data-act="add-player-form"] button[type="submit"]');
    assert.strictEqual(await page.locator('.plist .prow').count(), 3);
    assert.ok((await page.textContent('#toast')).includes('already at the table'));
  });

  await step('starts the game and deals everyone in', async () => {
    await page.click('[data-act="start-game"]');
    await page.waitForSelector('.pcard');
    const stats = await page.locator('.stat .v').allTextContents();
    assert.strictEqual(stats[0], '30', '3 players x 10 coins');
    assert.strictEqual(stats[1], '₹600');
  });

  // Match on the name heading only: once loans exist, one player's card
  // mentions another by name in its tags.
  const card = name =>
    page.locator('.pcard').filter({ has: page.getByText(name, { exact: true }) });

  await step('a player borrows from the bank twice', async () => {
    for (let i = 0; i < 2; i++) {
      await card('Chetan').getByText('Borrow bank').click();
      await page.fill('#amt', '10');
      await page.click('button[type="submit"]');
      await page.waitForSelector('.scrim', { state: 'detached' });
    }
    assert.strictEqual((await page.locator('.stat .v').allTextContents())[0], '50');
    assert.ok((await card('Chetan').textContent()).includes('₹600 in from the bank'));
  });

  await step('a player borrows from another player', async () => {
    await card('Chetan').getByText('Borrow player').click();
    await page.click('[data-act="pick-lender"]:has-text("Asha")');
    await page.fill('#amt', '5');
    await page.click('button[type="submit"]');
    await page.waitForSelector('.scrim', { state: 'detached' });

    assert.ok((await card('Chetan').textContent()).includes('Owes Asha ₹100'));
    assert.ok((await card('Asha').textContent()).includes('Chetan owes ₹100'));
    assert.strictEqual((await page.locator('.stat .v').allTextContents())[0], '50',
      'a loan moves chips sideways, it does not add any');
  });

  await step('the history lists every entry', async () => {
    await page.click('[data-act="history"]');
    await page.waitForSelector('.hist');
    assert.strictEqual(await page.locator('.hist .ev').count(), 6);   // 3 buy-ins + 2 top-ups + 1 loan
    assert.ok((await page.textContent('.hist')).includes('Chetan borrowed 5 coins from Asha'));
    await page.click('[data-act="cancel"]');
  });

  await step('survives a reload', async () => {
    await page.reload();
    await page.waitForSelector('.pcard');
    assert.strictEqual((await page.locator('.stat .v').allTextContents())[0], '50');
  });

  await step('flags a chip count that does not balance', async () => {
    await page.click('[data-act="close-game"]');
    await page.waitForSelector('.count');
    const inputs = page.locator('[data-act="count-set"]');
    await inputs.nth(0).fill('22');
    await inputs.nth(1).fill('4');
    await inputs.nth(2).fill('99');
    assert.ok(await page.locator('.balance.off').count(), 'should warn while chips do not add up');
    await inputs.nth(2).fill('24');
    assert.ok(await page.locator('.balance.ok').count(), 'warning clears once they do');
  });

  await step('settles the game correctly', async () => {
    await page.click('[data-act="show-results"]');
    await page.waitForSelector('.result');
    const line = name => page.locator('.result', { hasText: name }).textContent();

    assert.ok((await line('Asha')).includes('+₹340'), await line('Asha'));
    assert.ok((await line('Bilal')).includes('−₹120'), await line('Bilal'));
    assert.ok((await line('Chetan')).includes('−₹220'), await line('Chetan'));
  });

  await step('tells everyone who pays whom', async () => {
    const moves = await page.locator('.settle .move').allTextContents();
    assert.strictEqual(moves.length, 2, 'three players settle in two payments: ' + moves);
    const joined = moves.join(' | ');
    assert.ok(joined.includes('Chetan') && joined.includes('Asha') && joined.includes('₹220'), joined);
    assert.ok(joined.includes('Bilal') && joined.includes('₹120'), joined);
  });

  await step('starts a fresh game with the same players', async () => {
    await page.click('[data-act="new-game"]');
    await page.click('[data-act="new-game-confirm"]');
    await page.waitForSelector('.pcard');
    assert.strictEqual(await page.locator('.pcard').count(), 3);
    assert.strictEqual((await page.locator('.stat .v').allTextContents())[0], '30', 'back to just the buy-ins');
  });

  await step('a repayment nets against the original loan instead of stacking a second tag', async () => {
    // Fresh game from the previous step: Asha, Bilal, Chetan at 10 coins each, ₹20/coin.
    await card('Chetan').getByText('Borrow player').click();
    await page.click('[data-act="pick-lender"]:has-text("Asha")');
    await page.fill('#amt', '10');
    await page.click('button[type="submit"]');
    await page.waitForSelector('.scrim', { state: 'detached' });

    assert.ok((await card('Asha').textContent()).includes('Chetan owes ₹200'));
    assert.ok((await card('Chetan').textContent()).includes('Owes Asha ₹200'));

    // Chetan pays back 4 of the 10 — the tag should shrink to the new net,
    // not sit alongside a second "owes" tag running the other way.
    await card('Chetan').locator('[data-act="player-menu"]').click();
    await page.click('.opt:has-text("Return coins to a player")');
    await page.waitForSelector('#amt');
    assert.strictEqual(await page.inputValue('#amt'), '10', 'defaults to the full amount owed');
    await page.fill('#amt', '4');
    await page.click('button[type="submit"]');
    await page.waitForSelector('.scrim', { state: 'detached' });

    const asha1 = await card('Asha').textContent();
    const chetan1 = await card('Chetan').textContent();
    assert.ok(asha1.includes('Chetan owes ₹120'), asha1);
    assert.ok(!asha1.includes('Chetan owes ₹200'), 'the old amount should not linger: ' + asha1);
    assert.ok(chetan1.includes('Owes Asha ₹120'), chetan1);

    // Pay back the remaining 6 — the pair should settle to no tag at all.
    await card('Chetan').locator('[data-act="player-menu"]').click();
    await page.click('.opt:has-text("Return coins to a player")');
    await page.waitForSelector('#amt');
    assert.strictEqual(await page.inputValue('#amt'), '6', 'defaults to what is left owing');
    await page.click('button[type="submit"]');
    await page.waitForSelector('.scrim', { state: 'detached' });

    const asha2 = await card('Asha').textContent();
    const chetan2 = await card('Chetan').textContent();
    assert.ok(!asha2.includes('Chetan owes'), 'fully repaid: ' + asha2);
    assert.ok(!chetan2.includes('Owes Asha'), 'fully repaid: ' + chetan2);
  });

  await step('counts one player\'s chips mid-game without touching the others', async () => {
    await card('Bilal').locator('[data-act="player-menu"]').click();
    await page.click('.opt:has-text("Count their chips now")');
    await page.waitForSelector('#cnt');
    assert.strictEqual(await page.inputValue('#cnt'), '10', 'pre-fills from the log');
    await page.click('button[type="submit"]');
    await page.waitForSelector('.scrim', { state: 'detached' });

    assert.ok((await card('Bilal').textContent()).includes('Counted 10 coins'));
    assert.ok(!(await card('Asha').textContent()).includes('Counted'), 'only Bilal was counted');
    assert.ok(!(await card('Chetan').textContent()).includes('Counted'), 'only Bilal was counted');
  });

  await step('a stale count clears itself once that player transacts again', async () => {
    await card('Bilal').getByText('Borrow bank').click();
    await page.fill('#amt', '5');
    await page.click('button[type="submit"]');
    await page.waitForSelector('.scrim', { state: 'detached' });

    assert.ok(!(await card('Bilal').textContent()).includes('Counted'),
      'borrowing after the checkpoint should invalidate it');
  });

  await step('Close Game keeps a live count and only recomputes everyone else', async () => {
    // Asha says she can only count 9 right now, though the log says 10 —
    // a deliberate mismatch, which should also flag itself on her card.
    await card('Asha').locator('[data-act="player-menu"]').click();
    await page.click('.opt:has-text("Count their chips now")');
    await page.waitForSelector('#cnt');
    await page.fill('#cnt', '9');
    await page.click('button[type="submit"]');
    await page.waitForSelector('.scrim', { state: 'detached' });
    assert.ok((await card('Asha').textContent()).includes('Counted 9 · log says 10'));

    await page.click('[data-act="close-game"]');
    await page.waitForSelector('.count');

    const row = name => page.locator('.count').filter({ has: page.getByText(name, { exact: true }) });
    assert.ok((await row('Asha').textContent()).includes('counted mid-game'));
    const ashaInput = row('Asha').locator('[data-act="count-set"]');
    assert.strictEqual(await ashaInput.inputValue(), '9', 'keeps the value she entered, not the log figure');

    assert.ok((await row('Bilal').textContent()).includes('was handed 15 coins'),
      'his earlier checkpoint was invalidated by the bank borrow, so this is freshly computed');
    assert.ok((await row('Chetan').textContent()).includes('was handed 10 coins'));
  });

  await step('logged no console or page errors', () => {
    assert.deepStrictEqual(errors, []);
  });

  console.log('\n' + passed + ' passing\n');
} catch (err) {
  console.error('\n  FAIL  ' + err.message + '\n');
  if (errors.length) console.error('  page errors: ' + errors.join('\n                '));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
