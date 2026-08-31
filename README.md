# Teen Patti Ledger

A mobile-, tablet- and desktop-friendly web app for running the money side of
a Teen Patti night: who
bought in, who topped up from the bank, who borrowed from whom, and — when the
last hand is done — exactly who pays whom and how much.

No accounts, no server, no network. Everything lives in the browser's
`localStorage`, so the phone that runs it is the only place the game exists.

## How it works

Coins are the unit of play; rupees are coins × the token value. Every coin a
player holds came from one of two places — **the bank** (their buy-in plus any
top-up) or **another player** (a loan across the table). That is the whole model,
and everything else falls out of it.

### Setting the table

| Setting | Default | What it does |
| --- | --- | --- |
| Value of one token | ₹10 | Price of a single coin |
| Coins at start | 10 | What each player is handed on buy-in — so ₹100 in |
| Default top-up borrow | 10 | The amount pre-filled when someone borrows mid-game |

Add players by name, hit **Start game**, and everyone is dealt in at once.

### During the game

Each player's card shows how many coins they have been handed and, as a single
netted tag per person, what they currently owe or are owed — two actions handle
most of the game, the rest live under **⋯**:

- **Borrow bank** — a top-up. Adds coins to their stack and to their bill. Any
  amount; the default is pre-filled and the presets are one tap.
- **Borrow player** — pick a lender and an amount. Chips move across the table
  now, the debt is remembered for the settlement, and both cards show it.
- **⋯** — rename; **return coins to the bank** or **to a player** (paying
  someone back — or handing back an unused top-up); **count their chips now**,
  a spot check for one player without having to count everyone; or remove a
  player who has no money in play.

A repayment isn't tracked as a separate kind of debt — it's a loan running the
other way, so it nets straight against whatever that pair already owed each
other. Borrow 10 from someone, pay back 4, and the tag reads "owes ₹120" (at
₹20 a coin), not two tags fighting each other; pay back the rest and the tag
disappears — that pair is settled.

**Count their chips now** is for the moment mid-game when you happen to know
exactly what's in front of one player and want it on record, without stopping
to count the whole table. It shows up as a gold "Counted" tag — coral instead
if it disagrees with what the transaction log says — and clears itself
automatically the moment that player borrows or lends anything again, so a
stale headcount never gets mistaken for a current one.

Players can be added mid-game (they buy in on the spot), the token value can be
changed at any time, and **History** lists every entry with a delete button, so
a mistake is one tap to undo.

### Closing the game

**Close game** asks for the chips in front of each player. Anyone counted mid-game
keeps that number; everyone else is pre-filled from the transaction log and
checked against what the bank issued — if the total is off, it says so and by
how much, so you recount before the arguments start.

Then **Settle up** gives you two things: what each player is up or down after
the buy-in, the top-ups and the loans are all adjusted for, and the shortest
list of payments that squares everyone off. **Copy summary** puts it on the
clipboard, formatted for the group chat.

## The maths

For each player at the end of the night:

```
net coins = counted chips
          − taken from the bank
          − borrowed from other players
          + lent to other players

net rupees = net coins × token value
```

Worked example at ₹10 a coin. Asha and Bilal each buy in for 10 coins. Mid-game
Asha borrows 10 coins from Bilal. They finish on 15 chips and 5.

| | counted | from bank | borrowed | lent | net |
| --- | --- | --- | --- | --- | --- |
| Asha | 15 | 10 | 10 | 0 | −5 coins = **−₹50** |
| Bilal | 5 | 10 | 0 | 10 | +5 coins = **+₹50** |

Which is right: Asha put in ₹100, holds ₹150 of chips, and owes Bilal ₹100 — so
she is ₹50 down, and Bilal is ₹50 up. Note that going by chip count alone she
looks like a winner; the loan is what flips it.

Loans cancel out across the table, so the nets always sum to zero as long as the
chips are counted correctly. When they don't, that is a miscount, and the app
says so rather than quietly spreading the error across everyone.

The settlement list then matches the biggest debtor to the biggest creditor
repeatedly, which clears everybody — direct player-to-player loans included — in
at most *n − 1* payments rather than one payment per debt.

## Running it

It is plain HTML, CSS and JavaScript with no build step and no dependencies.
Open `index.html`, or serve the folder:

```sh
npm start          # http-server on :8080
```

To host it, point GitHub Pages (or Netlify, or any static host) at the repo root.
There is a web manifest, so **Add to Home Screen** gives it an icon and runs it
fullscreen.

## Tests

```sh
npm test           # settlement maths, no browser needed
npm run test:ui    # drives the real UI in Chromium via Playwright
npm run test:all
```

`test/ledger.test.js` covers the money model — buy-ins, top-ups, returns, player
loans and repayments netting against each other, mixed token values, miscounts,
and that the settlement actually squares everyone off. `test/ui-smoke.mjs` plays
full games through the real interface, including a mid-game repayment and a
per-player chip count, and checks the numbers that come out the other end.

The maths lives in `assets/ledger.js` with no DOM in it, which is what makes it
testable on its own; `assets/app.js` is the screens and the state.

## Files

```
index.html              markup shell
assets/ledger.js        the money model — pure functions, no DOM
assets/app.js           screens, sheets, state, persistence
assets/styles.css       responsive dark theme
test/ledger.test.js     unit tests
test/ui-smoke.mjs       end-to-end browser test
```

## Licence

MIT.
