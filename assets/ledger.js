/* Teen Patti Ledger — the money maths, with no DOM in sight.
 *
 * Coins are the unit of play; rupees are coins x tokenValue. Every coin a
 * player holds came from exactly one of two places: the bank (their buy-in
 * plus any top-up) or another player (a loan across the table). So at the
 * end of the night:
 *
 *   net coins = counted chips
 *             - taken from the bank
 *             - borrowed from other players
 *             + lent to other players
 *
 * Worked example, ₹10 a coin. Asha and Bilal each buy in for 10 coins.
 * Mid-game Asha borrows 10 coins from Bilal. They finish on 15 and 5.
 *   Asha  = 15 - 10 - 10 + 0  = -5 coins = -₹50
 *   Bilal =  5 - 10 -  0 + 10 = +5 coins = +₹50
 * Which is right: Asha put in ₹100, holds ₹150 of chips, and owes Bilal
 * ₹100 — so she is ₹50 down, and Bilal is ₹50 up.
 *
 * Loans cancel out across the table, so the nets always sum to zero as
 * long as the chips are counted correctly.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TPLedger = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Per player: coins taken from the bank, borrowed, lent, and a single
   * running net with each other player (positive = they owe you, negative
   * = you owe them, absent or zero = settled up).
   *
   * A "return" is not a separate primitive — paying someone back is just a
   * loan running the other way, so it lands in the same net[] tally and
   * cancels down against whatever debt already existed between that pair
   * instead of piling up as a second, opposite-facing debt to track. */
  function tally(state) {
    var t = {};
    state.players.forEach(function (p) {
      t[p.id] = { bank: 0, borrowed: 0, lent: 0, net: {} };
    });
    state.events.forEach(function (e) {
      if (e.type === 'bank') {
        if (t[e.playerId]) t[e.playerId].bank += e.coins;
      } else if (e.type === 'loan') {
        if (t[e.fromId]) {
          t[e.fromId].lent += e.coins;
          t[e.fromId].net[e.toId] = (t[e.fromId].net[e.toId] || 0) + e.coins;
        }
        if (t[e.toId]) {
          t[e.toId].borrowed += e.coins;
          t[e.toId].net[e.fromId] = (t[e.toId].net[e.fromId] || 0) - e.coins;
        }
      }
    });
    // "held" is what the player was handed — their stack before a hand is played.
    Object.keys(t).forEach(function (id) {
      t[id].held = t[id].bank + t[id].borrowed - t[id].lent;
    });
    return t;
  }

  /* Loans move chips sideways, so only bank events change the number of
   * chips on the table. */
  function totalIssued(state) {
    return state.events.reduce(function (sum, e) {
      return e.type === 'bank' ? sum + e.coins : sum;
    }, 0);
  }

  function countedTotal(state) {
    return state.players.reduce(function (sum, p) {
      return sum + (Number(state.finalCoins[p.id]) || 0);
    }, 0);
  }

  function results(state) {
    var t = tally(state);
    return state.players.map(function (p) {
      var x = t[p.id];
      var final = Number(state.finalCoins[p.id]) || 0;
      var netCoins = final - x.bank - x.borrowed + x.lent;
      return {
        id: p.id,
        name: p.name,
        bank: x.bank,
        borrowed: x.borrowed,
        lent: x.lent,
        held: x.held,
        final: final,
        netCoins: netCoins,
        net: netCoins * state.tokenValue
      };
    });
  }

  /* Fewest-transfer settlement: repeatedly match the biggest debtor to the
   * biggest creditor. Player-to-player loans are already folded into each
   * net, so this single list clears those too. */
  function settlement(rows) {
    var EPS = 0.005;
    var debtors = rows.filter(function (r) { return r.net < -EPS; })
      .map(function (r) { return { name: r.name, amt: -r.net }; })
      .sort(function (a, b) { return b.amt - a.amt; });
    var creditors = rows.filter(function (r) { return r.net > EPS; })
      .map(function (r) { return { name: r.name, amt: r.net }; })
      .sort(function (a, b) { return b.amt - a.amt; });

    var moves = [];
    var i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      var amt = Math.min(debtors[i].amt, creditors[j].amt);
      if (amt > EPS) {
        moves.push({ from: debtors[i].name, to: creditors[j].name, amt: Math.round(amt * 100) / 100 });
      }
      debtors[i].amt -= amt;
      creditors[j].amt -= amt;
      if (debtors[i].amt <= EPS) i++;
      if (creditors[j].amt <= EPS) j++;
    }
    return moves;
  }

  return {
    tally: tally,
    totalIssued: totalIssued,
    countedTotal: countedTotal,
    results: results,
    settlement: settlement
  };
}));
