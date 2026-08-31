/* Teen Patti Ledger — screens, sheets and state.
 * The money maths lives in assets/ledger.js.
 */

(function () {
  'use strict';

  var KEY = 'teenPattiLedger.v1';

  // ---------------------------------------------------------------- state

  function defaults() {
    return {
      version: 1,
      tokenValue: 10,   // rupees per coin
      startCoins: 10,   // coins handed to a player on buy-in
      borrowStep: 10,   // default size of a top-up borrow
      players: [],      // { id, name }
      events: [],       // see addEvent()
      finalCoins: {},   // playerId -> counted chips (mid-game checkpoint or final)
      preCounted: [],   // playerIds already counted before Close Game was pressed
      status: 'setup',  // setup | playing | closing | closed
      startedAt: null,
      closedAt: null
    };
  }

  var S = load();

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      var parsed = JSON.parse(raw);
      var s = defaults();
      for (var k in s) if (Object.prototype.hasOwnProperty.call(parsed, k)) s[k] = parsed[k];
      return s;
    } catch (err) {
      return defaults();
    }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (err) { /* private mode */ }
  }

  // ---------------------------------------------------------------- helpers

  var uid = function () {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };

  var rupee = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR',
    minimumFractionDigits: 0, maximumFractionDigits: 2
  });

  function money(n) { return rupee.format(Math.round(n * 100) / 100); }

  function signedMoney(n) {
    var v = Math.round(n * 100) / 100;
    if (v === 0) return money(0);
    return (v > 0 ? '+' : '−') + money(Math.abs(v));
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function coins(n) { return n === 1 ? '1 coin' : n + ' coins'; }

  function initials(name) {
    var parts = String(name).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function player(id) {
    for (var i = 0; i < S.players.length; i++) if (S.players[i].id === id) return S.players[i];
    return null;
  }

  function nameOf(id) {
    var p = player(id);
    return p ? p.name : 'Removed player';
  }

  function timeOf(ts) {
    try {
      return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch (err) { return ''; }
  }

  // ---------------------------------------------------------------- ledger

  /* The maths lives in assets/ledger.js so it can be tested without a
   * browser. These wrappers just bind it to the current state.
   *
   * Event shapes:
   *   { id, at, type: 'bank', playerId, coins, note }   coins < 0 = returned to bank
   *   { id, at, type: 'loan', fromId, toId, coins }     fromId hands chips to toId
   *                                                      (a return/repayment is the
   *                                                      same event with the debtor
   *                                                      as fromId — see ledger.js)
   */
  var L = window.TPLedger;

  function addEvent(ev) {
    ev.id = uid();
    ev.at = Date.now();
    S.events.push(ev);
    // Any transaction changes that player's coin count, so a mid-game
    // headcount taken before it is now stale — clear it rather than let
    // Close Game silently reuse a number that's no longer true.
    invalidateCount(ev.playerId);
    invalidateCount(ev.fromId);
    invalidateCount(ev.toId);
    save();
  }

  function invalidateCount(id) {
    if (id !== undefined && S.finalCoins[id] !== undefined) delete S.finalCoins[id];
  }

  function tally() { return L.tally(S); }
  function totalIssued() { return L.totalIssued(S); }
  function countedTotal() { return L.countedTotal(S); }
  function results() { return L.results(S); }
  function settlement(rows) { return L.settlement(rows); }

  // ---------------------------------------------------------------- views

  function header(title, sub, buttons) {
    return '' +
      '<div class="topbar">' +
        '<div class="brand">' +
          '<div class="mark">♠</div>' +
          '<div><h1>' + esc(title) + '</h1>' +
          (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>' +
        '</div>' +
        (buttons || '') +
      '</div>';
  }

  function viewSetup() {
    var buyIn = S.startCoins * S.tokenValue;
    var canStart = S.players.length >= 2;

    var list = S.players.length
      ? '<div class="plist">' + S.players.map(function (p) {
          return '<div class="prow">' +
            '<div class="avatar">' + esc(initials(p.name)) + '</div>' +
            '<div class="name">' + esc(p.name) + '</div>' +
            '<button class="x" data-act="remove-player" data-id="' + p.id + '" aria-label="Remove ' + esc(p.name) + '">×</button>' +
          '</div>';
        }).join('') + '</div>'
      : '<div class="empty">No players yet. Add at least two to deal in.</div>';

    return '' +
      '<div class="hero">' +
        '<div class="mark">♠</div>' +
        '<h1>Teen Patti Ledger</h1>' +
        '<p>Set the table, track every coin, and settle up without an argument.</p>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-title">Table settings</div>' +
        '<div class="row">' +
          '<div class="field">' +
            '<label for="tv">Value of one token</label>' +
            '<div class="prefixed"><span class="prefix">₹</span>' +
            '<input class="input" id="tv" type="number" inputmode="decimal" min="0.5" step="0.5" value="' + S.tokenValue + '" data-act="set-token-value"></div>' +
          '</div>' +
          '<div class="field">' +
            '<label for="sc">Coins at start</label>' +
            '<input class="input" id="sc" type="number" inputmode="numeric" min="1" step="1" value="' + S.startCoins + '" data-act="set-start-coins">' +
          '</div>' +
        '</div>' +
        '<div class="field">' +
          '<label for="bs">Default top-up borrow</label>' +
          '<input class="input" id="bs" type="number" inputmode="numeric" min="1" step="1" value="' + S.borrowStep + '" data-act="set-borrow-step">' +
          '<div class="hint">How many coins a player takes from the bank each time they borrow mid-game. You can always override the amount.</div>' +
        '</div>' +
        '<div class="balance ok">Every player buys in with <b>' + coins(S.startCoins) + '</b> — that is <b>' + money(buyIn) + '</b> each.</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-title"><span>Players</span><span>' + S.players.length + '</span></div>' +
        '<form class="row" data-act="add-player-form" style="margin-bottom:14px">' +
          '<input class="input" name="name" placeholder="Player name" autocomplete="off" enterkeyhint="done" maxlength="24">' +
          '<button class="btn primary grow-0" type="submit">Add</button>' +
        '</form>' +
        list +
      '</div>' +

      '<p class="foot-note">Saved on this device only. Nothing leaves your phone.</p>' +

      '<div class="bar"><div class="inner">' +
        '<button class="btn primary block" data-act="start-game"' + (canStart ? '' : ' disabled') + '>' +
          (canStart ? 'Start game — ' + money(buyIn * S.players.length) + ' on the table' : 'Add at least 2 players') +
        '</button>' +
      '</div></div>';
  }

  function viewGame() {
    var t = tally();
    var issued = totalIssued();

    var cards = S.players.map(function (p) {
      var x = t[p.id];
      var tags = [];

      if (x.bank !== S.startCoins) {
        var extra = x.bank - S.startCoins;
        if (extra > 0) tags.push('<span class="tag">Bank top-ups: ' + coins(extra) + '</span>');
      }
      // One tag per counterparty, netted — borrowing back from someone you
      // lent to earlier shrinks this number rather than adding a second,
      // opposite-facing tag next to it. A pair that's settled up shows nothing.
      Object.keys(x.net).forEach(function (other) {
        var amt = x.net[other];
        if (amt > 0) {
          tags.push('<span class="tag due">' + esc(nameOf(other)) + ' owes ' + money(amt * S.tokenValue) + '</span>');
        } else if (amt < 0) {
          tags.push('<span class="tag owe">Owes ' + esc(nameOf(other)) + ' ' + money(-amt * S.tokenValue) + '</span>');
        }
      });
      if (S.finalCoins[p.id] !== undefined) {
        var cnt = S.finalCoins[p.id];
        tags.push(cnt === x.held
          ? '<span class="tag checked">Counted ' + coins(cnt) + '</span>'
          : '<span class="tag owe">Counted ' + cnt + ' · log says ' + x.held + '</span>');
      }

      return '<div class="pcard">' +
        '<div class="head">' +
          '<div class="avatar">' + esc(initials(p.name)) + '</div>' +
          '<div class="who">' +
            '<div class="nm">' + esc(p.name) + '</div>' +
            '<div class="sub">' + money(x.bank * S.tokenValue) + ' in from the bank</div>' +
          '</div>' +
          '<div class="amt">' +
            '<div class="big">' + x.held + '</div>' +
            '<div class="lbl">coins out</div>' +
          '</div>' +
        '</div>' +
        (tags.length ? '<div class="tags">' + tags.join('') + '</div>' : '') +
        '<div class="acts">' +
          '<button class="btn sm" data-act="borrow" data-id="' + p.id + '">Borrow bank</button>' +
          '<button class="btn sm" data-act="loan" data-id="' + p.id + '">Borrow player</button>' +
          '<button class="btn sm more" data-act="player-menu" data-id="' + p.id + '" aria-label="More options">⋯</button>' +
        '</div>' +
      '</div>';
    }).join('');

    return '' +
      header('Game on', S.players.length + ' players · ' + money(S.tokenValue) + ' a coin',
        '<button class="iconbtn" data-act="history" aria-label="History">↺</button>' +
        '<button class="iconbtn" data-act="settings" aria-label="Settings">⚙</button>') +

      '<div class="stats">' +
        '<div class="stat"><div class="k">Coins out</div><div class="v">' + issued + '</div></div>' +
        '<div class="stat"><div class="k">On the table</div><div class="v gold">' + money(issued * S.tokenValue) + '</div></div>' +
        '<div class="stat"><div class="k">Loans</div><div class="v">' + S.events.filter(function (e) { return e.type === 'loan'; }).length + '</div></div>' +
      '</div>' +

      '<div class="pgrid">' + cards + '</div>' +

      '<button class="btn ghost block" data-act="add-player-mid" style="margin-top:4px">+ Add a player</button>' +

      '<div class="bar"><div class="inner">' +
        '<button class="btn danger grow-0" data-act="abandon" style="flex:0 0 auto">Reset</button>' +
        '<button class="btn primary" data-act="close-game">Close game</button>' +
      '</div></div>';
  }

  function viewClose() {
    var t = tally();
    var issued = totalIssued();
    var counted = countedTotal();
    var diff = counted - issued;

    var rows = S.players.map(function (p) {
      var val = S.finalCoins[p.id];
      var wasCounted = (S.preCounted || []).indexOf(p.id) !== -1;
      return '<div class="count">' +
        '<div class="avatar">' + esc(initials(p.name)) + '</div>' +
        '<div class="who">' +
          '<div class="nm">' + esc(p.name) + '</div>' +
          '<div class="sub">' + (wasCounted ? 'counted mid-game' : 'was handed ' + coins(t[p.id].held)) + '</div>' +
        '</div>' +
        '<div class="stepper">' +
          '<button data-act="count-step" data-id="' + p.id + '" data-by="-1" aria-label="One less">−</button>' +
          '<input type="number" inputmode="numeric" min="0" step="1" value="' + (val === undefined ? '' : val) + '" placeholder="0" data-act="count-set" data-id="' + p.id + '" aria-label="Chips for ' + esc(p.name) + '">' +
          '<button data-act="count-step" data-id="' + p.id + '" data-by="1" aria-label="One more">+</button>' +
        '</div>' +
      '</div>';
    }).join('');

    var bal = diff === 0
      ? '<div class="balance ok">Chips balance. <b>' + counted + '</b> counted, <b>' + issued + '</b> handed out.</div>'
      : '<div class="balance off"><b>' + counted + '</b> counted vs <b>' + issued + '</b> handed out — ' +
        (diff > 0 ? coins(diff) + ' too many' : coins(-diff) + ' missing') +
        '. Recount, or carry on and the gap shows up in the results.</div>';

    return '' +
      header('Final count', 'Chips in front of each player',
        '<button class="iconbtn" data-act="back-to-game" aria-label="Back">←</button>') +
      bal +
      rows +
      '<div class="bar"><div class="inner">' +
        '<button class="btn grow-0" data-act="fill-zeros" style="flex:0 0 auto">Zero all</button>' +
        '<button class="btn primary" data-act="show-results">Settle up</button>' +
      '</div></div>';
  }

  function viewResults() {
    var rows = results().slice().sort(function (a, b) { return b.net - a.net; });
    var moves = settlement(rows);
    var issued = totalIssued();
    var counted = countedTotal();
    var diff = counted - issued;

    var list = rows.map(function (r) {
      var cls = r.net > 0.005 ? 'win' : (r.net < -0.005 ? 'lose' : 'flat');
      var bits = ['paid in ' + money(r.bank * S.tokenValue)];
      if (r.borrowed) bits.push('borrowed ' + coins(r.borrowed));
      if (r.lent) bits.push('lent ' + coins(r.lent));
      bits.push('ended on ' + coins(r.final));
      return '<div class="result ' + cls + '">' +
        '<div class="avatar">' + esc(initials(r.name)) + '</div>' +
        '<div class="who">' +
          '<div class="nm">' + esc(r.name) + '</div>' +
          '<div class="sub">' + esc(bits.join(' · ')) + '</div>' +
        '</div>' +
        '<div class="net ' + cls + '">' + signedMoney(r.net) + '</div>' +
      '</div>';
    }).join('');

    var settleBlock = moves.length
      ? '<div class="settle">' + moves.map(function (m) {
          return '<div class="move">' +
            '<span>' + esc(m.from) + '</span>' +
            '<span class="arrow">→</span>' +
            '<span>' + esc(m.to) + '</span>' +
            '<span class="amt">' + money(m.amt) + '</span>' +
          '</div>';
        }).join('') + '</div>'
      : '<div class="empty">Everyone broke even. Nothing to pay.</div>';

    return '' +
      header('Settlement', 'Bank and player loans already adjusted',
        '<button class="iconbtn" data-act="back-to-count" aria-label="Back">←</button>') +

      (diff !== 0
        ? '<div class="warn">The chip count is off by ' + coins(Math.abs(diff)) + '. ' +
          'The totals below will not add up to zero until that is fixed — go back and recount.</div>'
        : '') +

      '<div class="card">' +
        '<div class="card-title">Who pays whom</div>' +
        settleBlock +
      '</div>' +

      '<div class="card">' +
        '<div class="card-title">Where everyone landed</div>' +
        list +
      '</div>' +

      '<div class="bar"><div class="inner">' +
        '<button class="btn" data-act="copy-summary">Copy summary</button>' +
        '<button class="btn primary" data-act="new-game">New game</button>' +
      '</div></div>';
  }

  function render() {
    save();
    var app = document.getElementById('app');
    var view = S.status === 'setup' ? viewSetup()
      : S.status === 'playing' ? viewGame()
      : S.status === 'closing' ? viewClose()
      : viewResults();
    app.innerHTML = view;
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------- sheets

  function openSheet(html) {
    document.getElementById('modal').innerHTML =
      '<div class="scrim" data-act="scrim"><div class="sheet"><div class="grip"></div>' + html + '</div></div>';
    document.body.style.overflow = 'hidden';
    hideToast();   // a lingering toast would sit on top of the sheet
  }

  function closeSheet() {
    document.getElementById('modal').innerHTML = '';
    document.body.style.overflow = '';
  }

  function amountField(value, presets) {
    return '<div class="field">' +
        '<label for="amt">Coins</label>' +
        '<input class="input" id="amt" name="amount" type="number" inputmode="numeric" min="1" step="1" value="' + value + '">' +
        '<div class="chips" style="margin-top:10px">' +
          presets.map(function (n) {
            return '<button type="button" class="chip" data-act="preset" data-n="' + n + '">' + n + '</button>';
          }).join('') +
        '</div>' +
        '<div class="hint" id="amt-hint">' + money(value * S.tokenValue) + ' at ' + money(S.tokenValue) + ' a coin</div>' +
      '</div>';
  }

  function presets() {
    var base = [5, S.startCoins, S.borrowStep, S.borrowStep * 2, S.startCoins * 2];
    var seen = {};
    return base.filter(function (n) {
      if (n < 1 || seen[n]) return false;
      seen[n] = 1;
      return true;
    }).sort(function (a, b) { return a - b; });
  }

  function sheetBorrow(id) {
    openSheet(
      '<h2>' + esc(nameOf(id)) + ' borrows from the bank</h2>' +
      '<p class="lead">Adds coins to their stack and to what they owe the bank at the end.</p>' +
      '<form data-sheet="borrow" data-id="' + id + '">' +
        amountField(S.borrowStep, presets()) +
        '<div class="foot">' +
          '<button type="button" class="btn ghost" data-act="cancel">Cancel</button>' +
          '<button type="submit" class="btn primary">Borrow</button>' +
        '</div>' +
      '</form>'
    );
  }

  function sheetReturn(id) {
    var held = tally()[id].held;
    openSheet(
      '<h2>' + esc(nameOf(id)) + ' returns coins to the bank</h2>' +
      '<p class="lead">For cashing out early or handing back an unused top-up. Currently holding ' + coins(held) + '.</p>' +
      '<form data-sheet="return" data-id="' + id + '">' +
        amountField(Math.min(S.borrowStep, Math.max(1, held)), presets()) +
        '<div class="foot">' +
          '<button type="button" class="btn ghost" data-act="cancel">Cancel</button>' +
          '<button type="submit" class="btn primary">Return</button>' +
        '</div>' +
      '</form>'
    );
  }

  // A repayment reuses this same picker/amount shape with the direction
  // flipped — see sheetReturnToPlayer below — so `data-act="pick-lender"`
  // and the hidden `lender` field name are shared by both sheets.
  function sheetLoan(borrowerId) {
    var t = tally();
    var others = S.players.filter(function (p) { return p.id !== borrowerId; });
    if (!others.length) {
      toast('No one else at the table yet.');
      return;
    }
    openSheet(
      '<h2>' + esc(nameOf(borrowerId)) + ' borrows from a player</h2>' +
      '<p class="lead">Chips move across the table now; the debt is settled at the end.</p>' +
      '<form data-sheet="loan" data-id="' + borrowerId + '">' +
        '<div class="field">' +
          '<label>Lender</label>' +
          '<div class="picker">' +
            others.map(function (p, i) {
              return '<button type="button" class="opt" data-act="pick-lender" data-id="' + p.id + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '">' +
                '<div class="avatar">' + esc(initials(p.name)) + '</div>' +
                '<div class="nm">' + esc(p.name) + '<div class="sub">holding ' + coins(t[p.id].held) + netHint(t[borrowerId].net[p.id]) + '</div></div>' +
              '</button>';
            }).join('') +
          '</div>' +
          '<input type="hidden" name="lender" value="' + others[0].id + '">' +
        '</div>' +
        amountField(S.borrowStep, presets()) +
        '<div class="foot">' +
          '<button type="button" class="btn ghost" data-act="cancel">Cancel</button>' +
          '<button type="submit" class="btn primary">Record loan</button>' +
        '</div>' +
      '</form>'
    );
  }

  // Suffix like " · owes you ₹50" / " · you owe them ₹50" for a picker row,
  // from the acting player's point of view. Empty once a pair is settled.
  function netHint(amt) {
    amt = amt || 0;
    if (amt > 0) return ' · owes you ' + money(amt * S.tokenValue);
    if (amt < 0) return ' · you owe them ' + money(-amt * S.tokenValue);
    return '';
  }

  function sheetReturnToPlayer(returnerId) {
    var t = tally();
    var others = S.players.filter(function (p) { return p.id !== returnerId; });
    if (!others.length) {
      toast('No one else at the table yet.');
      return;
    }
    // Whoever the returner owes the most surfaces first — most likely who
    // they mean to pay back — but any player can still be picked.
    var rows = others.map(function (p) {
      var net = t[returnerId].net[p.id] || 0;
      return { p: p, owed: net < 0 ? -net : 0 };
    }).sort(function (a, b) { return b.owed - a.owed; });
    var def = rows[0].owed > 0 ? rows[0].owed : S.borrowStep;

    openSheet(
      '<h2>' + esc(nameOf(returnerId)) + ' returns coins to a player</h2>' +
      '<p class="lead">Chips move back across the table now; this settles what ' + esc(nameOf(returnerId)) + ' owes them.</p>' +
      '<form data-sheet="return-player" data-id="' + returnerId + '">' +
        '<div class="field">' +
          '<label>Pay back</label>' +
          '<div class="picker">' +
            rows.map(function (row, i) {
              var sub = row.owed > 0 ? 'owed ' + money(row.owed * S.tokenValue) : 'holding ' + coins(t[row.p.id].held);
              return '<button type="button" class="opt" data-act="pick-lender" data-id="' + row.p.id + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '">' +
                '<div class="avatar">' + esc(initials(row.p.name)) + '</div>' +
                '<div class="nm">' + esc(row.p.name) + '<div class="sub">' + sub + '</div></div>' +
              '</button>';
            }).join('') +
          '</div>' +
          '<input type="hidden" name="lender" value="' + rows[0].p.id + '">' +
        '</div>' +
        amountField(def, presets()) +
        '<div class="foot">' +
          '<button type="button" class="btn ghost" data-act="cancel">Cancel</button>' +
          '<button type="submit" class="btn primary">Return</button>' +
        '</div>' +
      '</form>'
    );
  }

  function sheetCount(id) {
    var t = tally();
    var already = S.finalCoins[id] !== undefined;
    var current = already ? S.finalCoins[id] : t[id].held;
    openSheet(
      '<h2>Count ' + esc(nameOf(id)) + '’s chips</h2>' +
      '<p class="lead">Optional — do this only for players you can count right now. ' +
        'The log currently says ' + coins(t[id].held) + '. If they borrow or lend anything ' +
        'after this, the count is cleared so it can’t go stale.</p>' +
      '<form data-sheet="count" data-id="' + id + '">' +
        '<div class="field">' +
          '<label for="cnt">Chips in front of them</label>' +
          '<input class="input" id="cnt" name="count" type="number" inputmode="numeric" min="0" step="1" value="' + current + '">' +
        '</div>' +
        '<div class="foot">' +
          '<button type="button" class="btn ghost" data-act="cancel">Cancel</button>' +
          (already ? '<button type="button" class="btn danger" data-act="clear-count" data-id="' + id + '">Clear</button>' : '') +
          '<button type="submit" class="btn primary">Save</button>' +
        '</div>' +
      '</form>'
    );
  }

  function sheetPlayerMenu(id) {
    var t = tally();
    var removable = t[id].bank === 0 && t[id].borrowed === 0 && t[id].lent === 0;
    var hasCount = S.finalCoins[id] !== undefined;
    openSheet(
      '<h2>' + esc(nameOf(id)) + '</h2>' +
      '<p class="lead">Holding ' + coins(t[id].held) + ' · ' + money(t[id].bank * S.tokenValue) + ' in from the bank</p>' +
      '<div class="picker">' +
        '<button type="button" class="opt" data-act="rename" data-id="' + id + '"><div class="nm">Rename</div></button>' +
        '<button type="button" class="opt" data-act="count" data-id="' + id + '"><div class="nm">' + (hasCount ? 'Update chip count' : 'Count their chips now') +
          '<div class="sub">Optional — check one player without counting everyone</div></div></button>' +
        '<button type="button" class="opt" data-act="return-bank" data-id="' + id + '"><div class="nm">Return coins to the bank</div></button>' +
        '<button type="button" class="opt" data-act="return-player" data-id="' + id + '"><div class="nm">Return coins to a player</div></button>' +
        (removable
          ? '<button type="button" class="opt" data-act="remove-player" data-id="' + id + '"><div class="nm" style="color:var(--neg)">Remove from the game</div></button>'
          : '<button type="button" class="opt" disabled style="opacity:.5"><div class="nm">Remove from the game<div class="sub">Not while they have money in play</div></div></button>') +
      '</div>' +
      '<div class="foot"><button type="button" class="btn ghost" data-act="cancel">Close</button></div>'
    );
  }

  function sheetRename(id) {
    openSheet(
      '<h2>Rename player</h2>' +
      '<form data-sheet="rename" data-id="' + id + '">' +
        '<div class="field">' +
          '<label for="nm">Name</label>' +
          '<input class="input" id="nm" name="name" value="' + esc(nameOf(id)) + '" maxlength="24" autocomplete="off">' +
        '</div>' +
        '<div class="foot">' +
          '<button type="button" class="btn ghost" data-act="cancel">Cancel</button>' +
          '<button type="submit" class="btn primary">Save</button>' +
        '</div>' +
      '</form>'
    );
  }

  function sheetAddPlayerMid() {
    openSheet(
      '<h2>Add a player</h2>' +
      '<p class="lead">They buy in straight away, same as everyone did at the start.</p>' +
      '<form data-sheet="add-player-mid">' +
        '<div class="field">' +
          '<label for="nm">Name</label>' +
          '<input class="input" id="nm" name="name" placeholder="Player name" maxlength="24" autocomplete="off">' +
        '</div>' +
        amountField(S.startCoins, presets()) +
        '<div class="foot">' +
          '<button type="button" class="btn ghost" data-act="cancel">Cancel</button>' +
          '<button type="submit" class="btn primary">Deal in</button>' +
        '</div>' +
      '</form>'
    );
  }

  function sheetSettings() {
    openSheet(
      '<h2>Table settings</h2>' +
      '<p class="lead">Changing the token value re-prices every coin already in play.</p>' +
      '<form data-sheet="settings">' +
        '<div class="row">' +
          '<div class="field">' +
            '<label for="tv2">Token value</label>' +
            '<div class="prefixed"><span class="prefix">₹</span>' +
            '<input class="input" id="tv2" name="tokenValue" type="number" inputmode="decimal" min="0.5" step="0.5" value="' + S.tokenValue + '"></div>' +
          '</div>' +
          '<div class="field">' +
            '<label for="bs2">Top-up size</label>' +
            '<input class="input" id="bs2" name="borrowStep" type="number" inputmode="numeric" min="1" step="1" value="' + S.borrowStep + '">' +
          '</div>' +
        '</div>' +
        '<div class="foot">' +
          '<button type="button" class="btn ghost" data-act="cancel">Cancel</button>' +
          '<button type="submit" class="btn primary">Save</button>' +
        '</div>' +
      '</form>'
    );
  }

  function sheetHistory() {
    var evs = S.events.slice().reverse();
    var body = evs.length
      ? '<div class="hist">' + evs.map(function (e) {
          var text, sub;
          if (e.type === 'bank') {
            text = e.coins >= 0
              ? esc(nameOf(e.playerId)) + ' took ' + coins(e.coins) + ' from the bank'
              : esc(nameOf(e.playerId)) + ' returned ' + coins(-e.coins) + ' to the bank';
            sub = (e.note || 'Bank') + ' · ' + money(Math.abs(e.coins) * S.tokenValue) + ' · ' + timeOf(e.at);
          } else {
            text = esc(nameOf(e.toId)) + ' borrowed ' + coins(e.coins) + ' from ' + esc(nameOf(e.fromId));
            sub = 'Player loan · ' + money(e.coins * S.tokenValue) + ' · ' + timeOf(e.at);
          }
          return '<div class="ev">' +
            '<div class="txt">' + text + '<div class="t2">' + sub + '</div></div>' +
            '<button class="x" data-act="delete-event" data-id="' + e.id + '" aria-label="Delete">×</button>' +
          '</div>';
        }).join('') + '</div>'
      : '<div class="empty">Nothing recorded yet.</div>';

    openSheet(
      '<h2>History</h2>' +
      '<p class="lead">' + S.events.length + ' entries. Delete one to undo it.</p>' +
      body +
      '<div class="foot"><button type="button" class="btn ghost" data-act="cancel">Close</button></div>'
    );
  }

  function confirmSheet(title, lead, label, act) {
    openSheet(
      '<h2>' + esc(title) + '</h2>' +
      '<p class="lead">' + esc(lead) + '</p>' +
      '<div class="foot">' +
        '<button type="button" class="btn ghost" data-act="cancel">Cancel</button>' +
        '<button type="button" class="btn danger" data-act="' + act + '">' + esc(label) + '</button>' +
      '</div>'
    );
  }

  // ---------------------------------------------------------------- toast

  var toastTimer;
  function hideToast() {
    clearTimeout(toastTimer);
    document.getElementById('toast').classList.remove('show');
  }

  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  // ---------------------------------------------------------------- summary

  function summaryText() {
    var rows = results().slice().sort(function (a, b) { return b.net - a.net; });
    var moves = settlement(rows);
    var lines = ['*Teen Patti — final settlement*',
      money(S.tokenValue) + ' a coin · ' + coins(totalIssued()) + ' in play', ''];
    rows.forEach(function (r) {
      lines.push(r.name + ': ' + signedMoney(r.net));
    });
    if (moves.length) {
      lines.push('', '*Pay up*');
      moves.forEach(function (m) {
        lines.push(m.from + ' → ' + m.to + ': ' + money(m.amt));
      });
    }
    return lines.join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('Summary copied');
      }, function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    document.body.removeChild(ta);
    toast(ok ? 'Summary copied' : 'Could not copy — screenshot it instead');
  }

  // ---------------------------------------------------------------- actions

  function addPlayer(name, buyInCoins) {
    name = String(name || '').trim();
    if (!name) { toast('Give them a name first.'); return false; }
    var clash = S.players.some(function (p) { return p.name.toLowerCase() === name.toLowerCase(); });
    if (clash) { toast(name + ' is already at the table.'); return false; }
    var p = { id: uid(), name: name };
    S.players.push(p);
    if (buyInCoins > 0) addEvent({ type: 'bank', playerId: p.id, coins: buyInCoins, note: 'Buy-in' });
    save();
    return true;
  }

  function num(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : fallback;
  }

  var actions = {

    // ---- setup
    'set-token-value': function (el) {
      S.tokenValue = Math.max(0.5, num(el.value, S.tokenValue));
      save();
      renderSetupSummaryOnly();
    },
    'set-start-coins': function (el) {
      S.startCoins = Math.max(1, Math.round(num(el.value, S.startCoins)));
      save();
      renderSetupSummaryOnly();
    },
    'set-borrow-step': function (el) {
      S.borrowStep = Math.max(1, Math.round(num(el.value, S.borrowStep)));
      save();
    },
    'remove-player': function (el) {
      var id = el.dataset.id;
      var t = tally()[id];
      if (t && (t.bank || t.borrowed || t.lent)) {
        toast('Delete their entries in History first.');
        return;
      }
      S.players = S.players.filter(function (p) { return p.id !== id; });
      delete S.finalCoins[id];
      closeSheet();
      render();
    },
    'start-game': function () {
      if (S.players.length < 2) return;
      S.players.forEach(function (p) {
        addEvent({ type: 'bank', playerId: p.id, coins: S.startCoins, note: 'Buy-in' });
      });
      S.status = 'playing';
      S.startedAt = Date.now();
      render();
      toast('Dealt in — ' + money(S.startCoins * S.tokenValue) + ' from each player.');
    },

    // ---- game
    'borrow': function (el) { sheetBorrow(el.dataset.id); },
    'loan': function (el) { sheetLoan(el.dataset.id); },
    'player-menu': function (el) { sheetPlayerMenu(el.dataset.id); },
    'rename': function (el) { sheetRename(el.dataset.id); },
    'return-bank': function (el) { sheetReturn(el.dataset.id); },
    'return-player': function (el) { sheetReturnToPlayer(el.dataset.id); },
    'count': function (el) { sheetCount(el.dataset.id); },
    'clear-count': function (el) {
      delete S.finalCoins[el.dataset.id];
      save();
      closeSheet();
      render();
      toast('Count cleared.');
    },
    'add-player-mid': function () { sheetAddPlayerMid(); },
    'settings': function () { sheetSettings(); },
    'history': function () { sheetHistory(); },
    'delete-event': function (el) {
      S.events = S.events.filter(function (e) { return e.id !== el.dataset.id; });
      save();
      sheetHistory();
      toast('Entry removed');
    },
    'close-game': function () {
      var t = tally();
      // Remember who already has a live mid-game count so the count screen
      // can tell "already checked" apart from "just defaulted to the log" —
      // then fill in everyone else from the transaction log as before.
      S.preCounted = S.players.filter(function (p) { return S.finalCoins[p.id] !== undefined; }).map(function (p) { return p.id; });
      S.players.forEach(function (p) {
        if (S.finalCoins[p.id] === undefined) S.finalCoins[p.id] = t[p.id].held;
      });
      S.status = 'closing';
      render();
    },
    'abandon': function () {
      confirmSheet('Reset everything?', 'Players, settings and every entry are wiped. This cannot be undone.', 'Wipe it', 'abandon-confirm');
    },
    'abandon-confirm': function () {
      S = defaults();
      closeSheet();
      render();
      toast('Fresh table');
    },

    // ---- closing
    'back-to-game': function () { S.status = 'playing'; render(); },
    'count-step': function (el) {
      var id = el.dataset.id;
      var by = Number(el.dataset.by);
      var next = Math.max(0, (Number(S.finalCoins[id]) || 0) + by);
      S.finalCoins[id] = next;
      save();
      render();
    },
    'fill-zeros': function () {
      S.players.forEach(function (p) { S.finalCoins[p.id] = 0; });
      save();
      render();
    },
    'show-results': function () {
      S.status = 'closed';
      S.closedAt = Date.now();
      render();
    },

    // ---- results
    'back-to-count': function () { S.status = 'closing'; render(); },
    'copy-summary': function () { copyText(summaryText()); },
    'new-game': function () {
      confirmSheet('Start a new game?',
        'Keeps the same players and table settings, clears every entry and buys everyone back in.',
        'Deal again', 'new-game-confirm');
    },
    'new-game-confirm': function () {
      S.events = [];
      S.finalCoins = {};
      S.preCounted = [];
      S.closedAt = null;
      S.startedAt = Date.now();
      S.status = 'playing';
      S.players.forEach(function (p) {
        addEvent({ type: 'bank', playerId: p.id, coins: S.startCoins, note: 'Buy-in' });
      });
      closeSheet();
      render();
      toast('New game — everyone bought back in.');
    },

    // ---- sheet bits
    'cancel': function () { closeSheet(); },
    'preset': function (el) {
      var amt = document.getElementById('amt');
      if (!amt) return;
      amt.value = el.dataset.n;
      syncAmountHint();
    },
    'pick-lender': function (el) {
      var form = el.closest('form');
      form.querySelectorAll('[data-act="pick-lender"]').forEach(function (b) {
        b.setAttribute('aria-pressed', b === el ? 'true' : 'false');
      });
      form.querySelector('[name="lender"]').value = el.dataset.id;
    }
  };

  // The setup screen has live inputs; re-rendering on every keystroke would
  // steal focus, so only the derived buy-in line is refreshed in place.
  function renderSetupSummaryOnly() {
    if (S.status !== 'setup') return;
    var line = document.querySelector('.balance.ok');
    if (line) {
      line.innerHTML = 'Every player buys in with <b>' + coins(S.startCoins) + '</b> — that is <b>' +
        money(S.startCoins * S.tokenValue) + '</b> each.';
    }
    var cta = document.querySelector('[data-act="start-game"]');
    if (cta && S.players.length >= 2) {
      cta.textContent = 'Start game — ' + money(S.startCoins * S.tokenValue * S.players.length) + ' on the table';
    }
  }

  function syncAmountHint() {
    var amt = document.getElementById('amt');
    var hint = document.getElementById('amt-hint');
    if (!amt || !hint) return;
    var n = Math.max(0, num(amt.value, 0));
    hint.textContent = money(n * S.tokenValue) + ' at ' + money(S.tokenValue) + ' a coin';
    document.querySelectorAll('[data-act="preset"]').forEach(function (b) {
      b.setAttribute('aria-pressed', Number(b.dataset.n) === n ? 'true' : 'false');
    });
  }

  // ---------------------------------------------------------------- wiring

  document.addEventListener('click', function (ev) {
    // Tapping the backdrop itself dismisses the sheet. This is checked before
    // the lookup below because the scrim wraps the sheet: anything inside it
    // would otherwise resolve to the scrim and get its default suppressed.
    if (ev.target.classList && ev.target.classList.contains('scrim')) {
      closeSheet();
      return;
    }
    var el = ev.target.closest('[data-act]');
    if (!el) return;
    if (el.tagName === 'INPUT') return;      // inputs fire on change, not click
    var act = el.dataset.act;
    if (act === 'scrim' || !actions[act]) return;
    ev.preventDefault();
    actions[act](el, ev);
  });

  document.addEventListener('input', function (ev) {
    var el = ev.target;
    if (el.id === 'amt') { syncAmountHint(); return; }
    if (!el.dataset || !el.dataset.act) return;
    if (el.dataset.act === 'count-set') {
      var n = Math.max(0, Math.round(num(el.value, 0)));
      S.finalCoins[el.dataset.id] = el.value === '' ? 0 : n;
      save();
      updateBalanceLine();
      return;
    }
    if (actions[el.dataset.act]) actions[el.dataset.act](el, ev);
  });

  function updateBalanceLine() {
    if (S.status !== 'closing') return;
    var issued = totalIssued();
    var counted = countedTotal();
    var diff = counted - issued;
    var box = document.querySelector('.balance');
    if (!box) return;
    box.className = 'balance ' + (diff === 0 ? 'ok' : 'off');
    box.innerHTML = diff === 0
      ? 'Chips balance. <b>' + counted + '</b> counted, <b>' + issued + '</b> handed out.'
      : '<b>' + counted + '</b> counted vs <b>' + issued + '</b> handed out — ' +
        (diff > 0 ? coins(diff) + ' too many' : coins(-diff) + ' missing') +
        '. Recount, or carry on and the gap shows up in the results.';
  }

  document.addEventListener('submit', function (ev) {
    var form = ev.target;
    ev.preventDefault();

    if (form.dataset.act === 'add-player-form') {
      var input = form.querySelector('[name="name"]');
      if (addPlayer(input.value, 0)) {
        render();
        var again = document.querySelector('[data-act="add-player-form"] [name="name"]');
        if (again) again.focus();
      }
      return;
    }

    var kind = form.dataset.sheet;
    var id = form.dataset.id;
    var amountEl = form.querySelector('[name="amount"]');
    var amount = amountEl ? Math.round(num(amountEl.value, 0)) : 0;

    if (kind === 'borrow') {
      if (amount < 1) { toast('Enter at least one coin.'); return; }
      addEvent({ type: 'bank', playerId: id, coins: amount, note: 'Top-up' });
      closeSheet(); render();
      toast(nameOf(id) + ' borrowed ' + money(amount * S.tokenValue) + ' from the bank.');

    } else if (kind === 'return') {
      if (amount < 1) { toast('Enter at least one coin.'); return; }
      addEvent({ type: 'bank', playerId: id, coins: -amount, note: 'Returned' });
      closeSheet(); render();
      toast(nameOf(id) + ' returned ' + coins(amount) + '.');

    } else if (kind === 'loan') {
      var lender = form.querySelector('[name="lender"]').value;
      if (amount < 1) { toast('Enter at least one coin.'); return; }
      if (lender === id) { toast('Pick a different lender.'); return; }
      addEvent({ type: 'loan', fromId: lender, toId: id, coins: amount });
      closeSheet(); render();
      toast(nameOf(id) + ' owes ' + nameOf(lender) + ' ' + money(amount * S.tokenValue) + '.');

    } else if (kind === 'return-player') {
      var to = form.querySelector('[name="lender"]').value;
      if (amount < 1) { toast('Enter at least one coin.'); return; }
      if (to === id) { toast('Pick someone else.'); return; }
      // Physically the same move as a loan — coins cross the table — just
      // fromId is the one paying back, so it nets against what they owed.
      addEvent({ type: 'loan', fromId: id, toId: to, coins: amount });
      closeSheet(); render();
      toast(nameOf(id) + ' returned ' + money(amount * S.tokenValue) + ' to ' + nameOf(to) + '.');

    } else if (kind === 'count') {
      var cntEl = form.querySelector('[name="count"]');
      var n = Math.max(0, Math.round(num(cntEl.value, 0)));
      S.finalCoins[id] = n;
      save(); closeSheet(); render();
      toast(nameOf(id) + ' counted at ' + coins(n) + '.');

    } else if (kind === 'rename') {
      var nm = String(form.querySelector('[name="name"]').value || '').trim();
      if (!nm) { toast('Name cannot be blank.'); return; }
      var p = player(id);
      if (p) p.name = nm;
      save(); closeSheet(); render();

    } else if (kind === 'add-player-mid') {
      if (addPlayer(form.querySelector('[name="name"]').value, Math.max(0, amount))) {
        closeSheet(); render();
      }

    } else if (kind === 'settings') {
      S.tokenValue = Math.max(0.5, num(form.querySelector('[name="tokenValue"]').value, S.tokenValue));
      S.borrowStep = Math.max(1, Math.round(num(form.querySelector('[name="borrowStep"]').value, S.borrowStep)));
      save(); closeSheet(); render();
      toast('Now ' + money(S.tokenValue) + ' a coin.');
    }
  });

  // Escape closes any open sheet.
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && document.getElementById('modal').innerHTML) closeSheet();
  });

  render();

  // Exposed for the browser smoke test in test/ui-smoke.mjs.
  window.__tpl = {
    state: function () { return S; },
    setState: function (next) { S = Object.assign(defaults(), next); render(); },
    results: results,
    settlement: settlement,
    totalIssued: totalIssued
  };
})();
