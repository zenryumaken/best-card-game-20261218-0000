// Headless verification for TIDEBOUND: tide inversion, combo detection, and
// hundreds of full AI-vs-AI duels (the player side uses the captain planner
// mirrored) asserting every duel ends with a winner and combos really fire.

import assert from "node:assert";
import { buildDeck, CAPTAINS } from "../game/src/cards.js";
import {
  newDuel, playCard, recallCard, endTurn, detectCombos, compareCards, effectiveValue,
  tideForTurn, resolveLane, makeRng,
} from "../game/src/engine.js";
import { commitRivalIntent } from "../game/src/ai.js";

const deck = buildDeck(null);
assert.equal(deck.length, 48, "deck is 48 cards");
assert.equal(new Set(deck.map((c) => c.suit)).size, 4, "four suits");
for (const captain of CAPTAINS) assert.equal(buildDeck(captain.suit).length, 48);

const two = deck.find((c) => c.rank === "2");
const king = deck.find((c) => c.rank === "K");
assert.equal(compareCards(king, two, "low"), 1, "low tide: king beats 2");
assert.equal(compareCards(two, king, "high"), 1, "high tide: 2 beats king");
assert.equal(effectiveValue(two, "high"), 14);
assert.equal(effectiveValue(king, "high"), 3);
assert.deepEqual([1, 2, 3, 4, 5, 6].map(tideForTurn),
  ["low", "low", "high", "high", "low", "low"], "tide flips every two turns");
assert.equal(resolveLane(two, king, "high").toRival, 5, "2 vs K at high tide deals the capped 5");

const of = (suit, rank) => deck.find((c) => c.suit === suit && c.rank === rank);
assert.ok(detectCombos([of("shell", "4"), of("shell", "6")]).includes("surge"), "surge pair");
assert.ok(detectCombos([of("shell", "4"), of("wave", "5"), of("ember", "6")]).includes("current"), "current run");
assert.ok(detectCombos([of("shell", "9"), of("wave", "J"), of("ember", "Q")]).includes("current"), "run across 9-J-Q");
assert.ok(detectCombos([of("shell", "7"), of("wave", "7"), of("ember", "7"), of("storm", "7")]).includes("maelstrom"), "maelstrom four");
assert.equal(detectCombos([of("shell", "2"), of("wave", "8")]).length, 0, "no false combo");

// Regression checks: invalid lanes, recall energy cap, double rival commit,
// and MAELSTROM needing a committed card of the rank.
{
  const s = newDuel(0, 99);
  commitRivalIntent(s);
  const rivalHand = s.rival.hand.length;
  commitRivalIntent(s);
  assert.equal(s.rival.hand.length, rivalHand, "rival intent commits only once");
  assert.ok(playCard(s, 0, 9), "invalid lane is rejected, not a crash");
  assert.equal(recallCard(s, 9), null, "recalling an invalid lane is a no-op");
  s.player.hand = [of("shell", "2")];
  s.player.energy = 3;
  assert.equal(playCard(s, 0, 0), null);
  s.player.energy = 3; // staged full: refund must not exceed the allowance
  recallCard(s, 0);
  assert.equal(s.player.energy, 3, "recall refund is capped at the turn allowance");
  const m = newDuel(0, 7);
  commitRivalIntent(m);
  m.player.hand = [of("shell", "7"), of("wave", "7"), of("ember", "7"), of("storm", "7"), of("shell", "2")];
  m.player.energy = 6;
  const report = endTurn(m); // held four, none played: no wipe
  assert.ok(!report.combos.includes("maelstrom"), "held-only maelstrom does not fire");
  const over = newDuel(0, 11);
  over.phase = "over";
  assert.equal(endTurn(over).lanes.length, 0, "endTurn after the duel is a no-op");
}

// A greedy tide-aware player policy: play the best affordable cards into the
// lanes where they win biggest (or bite unopposed), cheapest first on ties.
function playerTurn(state) {
  for (;;) {
    let best = null;
    state.player.hand.forEach((card, handIndex) => {
      if (card.cost > state.player.energy) return;
      for (let lane = 0; lane < 3; lane++) {
        if (state.lanes[lane].player) continue;
        const result = resolveLane(card, state.lanes[lane].rival, state.tide);
        const combos = detectCombos([...state.playedThisTurn, card]).length;
        const gain = result.toRival * 2 - result.toPlayer - card.cost * 0.1 + combos * 4;
        if (!best || gain > best.gain) best = { handIndex, lane, gain };
      }
    });
    if (!best || best.gain <= 0) break;
    assert.equal(playCard(state, best.handIndex, best.lane), null);
  }
}

let wins = 0, losses = 0, totalTurns = 0, comboGames = 0, surges = 0, currents = 0;
const GAMES = 400;
for (let game = 0; game < GAMES; game++) {
  const captainIndex = game % CAPTAINS.length;
  const state = newDuel(captainIndex, 1000 + game * 37);
  commitRivalIntent(state);
  let guard = 0;
  while (state.phase !== "over") {
    assert.ok(++guard < 200, `duel ${game} terminates`);
    playerTurn(state);
    endTurn(state);
    if (state.phase !== "over") commitRivalIntent(state);
  }
  assert.ok(state.winner === "player" || state.winner === "rival");
  if (state.winner === "player") wins++; else losses++;
  totalTurns += state.turn;
  if (state.stats.combos > 0) comboGames++;
  surges += state.stats.surges;
  currents += state.stats.currents;
}
assert.ok(wins > 0 && losses > 0, "both victory and defeat are reachable");
assert.ok(comboGames > GAMES * 0.5, "combos fire in most duels");
console.log(`sim-test OK: ${GAMES} duels, player wins ${wins}, losses ${losses}, ` +
  `avg turns ${(totalTurns / GAMES).toFixed(1)}, surges ${surges}, currents ${currents}, ` +
  `combo duels ${comboGames}/${GAMES}`);
