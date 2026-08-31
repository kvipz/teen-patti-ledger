/* Unit tests for the settlement maths. Run: node test/ledger.test.js */

const assert = require('assert');
const L = require('../assets/ledger.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok   ' + name);
  } catch (err) {
    console.error('  FAIL ' + name + '\n       ' + err.message);
    process.exitCode = 1;
  }
}

/* Builds a state the same shape the app stores. */
function game(opts) {
  const s = {
    tokenValue: opts.tokenValue || 10,
    startCoins: opts.startCoins || 10,
    players: opts.names.map((n, i) => ({ id: 'p' + i, name: n })),
    events: [],
    finalCoins: {}
  };
  s.players.forEach(p => {
    s.events.push({ type: 'bank', playerId: p.id, coins: s.startCoins, note: 'Buy-in' });
  });
  s.id = name => s.players.find(p => p.name === name).id;
  s.bank = (name, coins) => { s.events.push({ type: 'bank', playerId: s.id(name), coins }); return s; };
  s.loan = (lender, borrower, coins) => {
    s.events.push({ type: 'loan', fromId: s.id(lender), toId: s.id(borrower), coins });
    return s;
  };
  s.count = counts => { Object.keys(counts).forEach(n => { s.finalCoins[s.id(n)] = counts[n]; }); return s; };
  return s;
}

const netOf = (rows, name) => rows.find(r => r.name === name).net;

console.log('\nledger');

test('buy-in alone puts every player at zero', () => {
  const s = game({ names: ['Asha', 'Bilal'] }).count({ Asha: 10, Bilal: 10 });
  const rows = L.results(s);
  assert.strictEqual(netOf(rows, 'Asha'), 0);
  assert.strictEqual(netOf(rows, 'Bilal'), 0);
});

test('a straight win and loss, no borrowing', () => {
  const s = game({ names: ['Asha', 'Bilal'] }).count({ Asha: 15, Bilal: 5 });
  const rows = L.results(s);
  assert.strictEqual(netOf(rows, 'Asha'), 50);
  assert.strictEqual(netOf(rows, 'Bilal'), -50);
});

test('the worked example from ledger.js: a player loan flips the result', () => {
  // Asha holds more chips than she started with, but 10 of them are Bilal's.
  const s = game({ names: ['Asha', 'Bilal'] })
    .loan('Bilal', 'Asha', 10)
    .count({ Asha: 15, Bilal: 5 });
  const rows = L.results(s);
  assert.strictEqual(netOf(rows, 'Asha'), -50, 'Asha is down ₹50 once she repays Bilal');
  assert.strictEqual(netOf(rows, 'Bilal'), 50);
});

test('a bank top-up is money in, so it raises the bar for breaking even', () => {
  const s = game({ names: ['Asha', 'Bilal'] })
    .bank('Asha', 10)              // Asha tops up: ₹200 in, not ₹100
    .count({ Asha: 20, Bilal: 10 });
  const rows = L.results(s);
  assert.strictEqual(netOf(rows, 'Asha'), 0, '20 chips against ₹200 paid in is level');
  assert.strictEqual(netOf(rows, 'Bilal'), 0);

  // Same top-up, but she does not win it back.
  const lost = game({ names: ['Asha', 'Bilal'] })
    .bank('Asha', 10)
    .count({ Asha: 12, Bilal: 18 });
  assert.strictEqual(netOf(L.results(lost), 'Asha'), -80);
  assert.strictEqual(netOf(L.results(lost), 'Bilal'), 80);
});

test('returning coins to the bank reduces what you owe it', () => {
  const s = game({ names: ['Asha', 'Bilal'] })
    .bank('Asha', 10)
    .bank('Asha', -10)             // took a top-up, gave it straight back
    .count({ Asha: 10, Bilal: 10 });
  assert.strictEqual(netOf(L.results(s), 'Asha'), 0);
  assert.strictEqual(L.totalIssued(s), 20);
});

test('loans do not change how many chips are on the table', () => {
  const s = game({ names: ['Asha', 'Bilal', 'Chetan'] }).loan('Chetan', 'Asha', 25);
  assert.strictEqual(L.totalIssued(s), 30);
});

test('nets sum to zero whenever the chip count balances', () => {
  const s = game({ names: ['Asha', 'Bilal', 'Chetan', 'Divya'], tokenValue: 20 })
    .bank('Asha', 10).bank('Chetan', 20)
    .loan('Divya', 'Bilal', 15).loan('Asha', 'Divya', 5)
    .count({ Asha: 3, Bilal: 44, Chetan: 12, Divya: 11 });
  assert.strictEqual(L.countedTotal(s), L.totalIssued(s), 'fixture must balance');
  const total = L.results(s).reduce((sum, r) => sum + r.net, 0);
  assert.strictEqual(Math.round(total * 100) / 100, 0);
});

test('a five-rupee token prices coins at five rupees', () => {
  const s = game({ names: ['Asha', 'Bilal'], tokenValue: 5 }).count({ Asha: 14, Bilal: 6 });
  assert.strictEqual(netOf(L.results(s), 'Asha'), 20);
});

test('a miscount shows up as a non-zero total rather than being hidden', () => {
  const s = game({ names: ['Asha', 'Bilal'] }).count({ Asha: 15, Bilal: 8 });  // 3 too many
  const total = L.results(s).reduce((sum, r) => sum + r.net, 0);
  assert.strictEqual(total, 30);
  assert.strictEqual(L.countedTotal(s) - L.totalIssued(s), 3);
});

test('who-owes-whom is tracked as one net per pair of players', () => {
  const s = game({ names: ['Asha', 'Bilal', 'Chetan'] })
    .loan('Bilal', 'Asha', 10)
    .loan('Bilal', 'Asha', 5)
    .loan('Chetan', 'Asha', 20);
  const t = L.tally(s);
  // Positive net[x] = x owes you; negative = you owe x.
  assert.strictEqual(t[s.id('Asha')].net[s.id('Bilal')], -15, 'Asha owes Bilal 15 across two loans');
  assert.strictEqual(t[s.id('Asha')].net[s.id('Chetan')], -20);
  assert.strictEqual(t[s.id('Bilal')].net[s.id('Asha')], 15, 'the same debt, seen from Bilal\'s side');
  assert.strictEqual(t[s.id('Asha')].held, 45);
});

test('borrowing back from someone you already lent to nets against that debt, not on top of it', () => {
  // Asha lends Bilal 10, then later borrows 4 back from him.
  const s = game({ names: ['Asha', 'Bilal'] })
    .loan('Asha', 'Bilal', 10)
    .loan('Bilal', 'Asha', 4);
  const t = L.tally(s);
  assert.strictEqual(t[s.id('Bilal')].net[s.id('Asha')], -6, 'Bilal still owes Asha 6, not two separate debts');
  assert.strictEqual(t[s.id('Asha')].net[s.id('Bilal')], 6);
});

test('a full repayment settles a pair to exactly zero', () => {
  // Asha lends Bilal 10; Bilal pays all 10 back (a "return" is just a loan the other way).
  const s = game({ names: ['Asha', 'Bilal'] })
    .loan('Asha', 'Bilal', 10)
    .loan('Bilal', 'Asha', 10)
    .count({ Asha: 10, Bilal: 10 });
  const t = L.tally(s);
  assert.strictEqual(t[s.id('Asha')].net[s.id('Bilal')], 0, 'nothing left owing either way');
  assert.strictEqual(t[s.id('Bilal')].net[s.id('Asha')], 0);
  assert.strictEqual(netOf(L.results(s), 'Asha'), 0);
  assert.strictEqual(netOf(L.results(s), 'Bilal'), 0);
});

test('overpaying a debt flips who owes whom', () => {
  // Asha lends Bilal 10; Bilal pays back 15 — now Asha owes Bilal the extra 5.
  const s = game({ names: ['Asha', 'Bilal'] })
    .loan('Asha', 'Bilal', 10)
    .loan('Bilal', 'Asha', 15);
  const t = L.tally(s);
  assert.strictEqual(t[s.id('Asha')].net[s.id('Bilal')], -5);
  assert.strictEqual(t[s.id('Bilal')].net[s.id('Asha')], 5);
});

console.log('\nsettlement');

test('settles a simple two-way result in one payment', () => {
  const moves = L.settlement([{ name: 'Asha', net: 50 }, { name: 'Bilal', net: -50 }]);
  assert.deepStrictEqual(moves, [{ from: 'Bilal', to: 'Asha', amt: 50 }]);
});

test('never needs more payments than there are players', () => {
  const rows = [
    { name: 'Asha', net: 300 }, { name: 'Bilal', net: -120 },
    { name: 'Chetan', net: -180 }, { name: 'Divya', net: 0 }
  ];
  const moves = L.settlement(rows);
  assert.ok(moves.length <= rows.length - 1, 'got ' + moves.length + ' payments');
});

test('every payment clears exactly what each player is owed or owes', () => {
  const rows = [
    { name: 'Asha', net: 340 }, { name: 'Bilal', net: -125 },
    { name: 'Chetan', net: -215 }, { name: 'Divya', net: 60 },
    { name: 'Esha', net: -60 }
  ];
  const paid = {};
  L.settlement(rows).forEach(m => {
    paid[m.from] = (paid[m.from] || 0) - m.amt;
    paid[m.to] = (paid[m.to] || 0) + m.amt;
  });
  rows.forEach(r => {
    assert.strictEqual(Math.round((paid[r.name] || 0) * 100) / 100, r.net, r.name + ' is not squared up');
  });
});

test('leaves players who broke even out of the payment list', () => {
  const moves = L.settlement([{ name: 'Asha', net: 0 }, { name: 'Bilal', net: 0 }]);
  assert.deepStrictEqual(moves, []);
});

test('runs the full flow end to end', () => {
  // ₹20 a coin. Chetan borrows twice from the bank and once from Asha.
  const s = game({ names: ['Asha', 'Bilal', 'Chetan'], tokenValue: 20 })
    .bank('Chetan', 10).bank('Chetan', 10)
    .loan('Asha', 'Chetan', 5)
    .count({ Asha: 22, Bilal: 4, Chetan: 24 });

  assert.strictEqual(L.totalIssued(s), 50);
  assert.strictEqual(L.countedTotal(s), 50);

  const rows = L.results(s);
  assert.strictEqual(netOf(rows, 'Asha'), 340);    // 22 - 10 - 0 + 5 = +17 coins
  assert.strictEqual(netOf(rows, 'Bilal'), -120);  //  4 - 10        =  -6 coins
  assert.strictEqual(netOf(rows, 'Chetan'), -220); // 24 - 30 - 5    = -11 coins

  const moves = L.settlement(rows);
  assert.strictEqual(moves.reduce((sum, m) => sum + m.amt, 0), 340);
});

console.log('\n' + passed + ' passing' + (process.exitCode ? ', see failures above' : '') + '\n');
