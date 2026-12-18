// TIDEBOUND duel engine: pure, deterministic game rules with no DOM access.
// The tide flips every two turns; at high tide a card fights with its guard
// (16 - value) instead of its strength, so low cards beat kings. The browser
// shell and the Node simulation tests both drive these same functions.

import { buildDeck, CAPTAINS, PLAYER_HULL, HAND_SIZE } from "./cards.js";

// Small seeded PRNG so screenshot states and tests are reproducible.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function shuffle(deck, rng) {
  const cards = deck.slice();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

// The tide for a 1-based turn: turns 1-2 low, 3-4 high, 5-6 low, and so on.
export function tideForTurn(turn) {
  const t = Math.max(1, Math.floor(turn) || 1);
  return Math.floor((t - 1) / 2) % 2 === 1 ? "high" : "low";
}

export function turnsUntilFlip(turn) {
  const t = Math.max(1, Math.floor(turn) || 1);
  return 2 - ((t - 1) % 2);
}

// The number a card actually fights with under the given tide. This single
// comparison is the game's signature: high tide inverts the whole ranking.
export function effectiveValue(card, tide) {
  return tide === "high" ? card.guard : card.strength;
}

// Compare two lane cards under a tide: 1 if `a` wins, -1 if `b`, 0 for a tie.
export function compareCards(a, b, tide) {
  const diff = effectiveValue(a, tide) - effectiveValue(b, tide);
  return diff > 0 ? 1 : diff < 0 ? -1 : 0;
}

// Energy refills each turn and grows from 3 to a cap of 6.
export function energyForTurn(turn) {
  return Math.min(6, 2 + Math.max(1, Math.floor(turn) || 1));
}

// Draw without ever bloating a hand past its size (CURRENT included).
function drawUpToHand(side, count) {
  drawCards(side, Math.max(0, Math.min(count, HAND_SIZE - side.hand.length)));
}

function drawCards(side, count) {
  for (let i = 0; i < count; i++) {
    if (side.deck.length === 0 && side.discard.length > 0) {
      side.deck = shuffle(side.discard, side.rng);
      side.discard = [];
    }
    const card = side.deck.pop();
    if (card) side.hand.push(card);
  }
}

function makeSide(deck, hull, rng) {
  const side = { deck: shuffle(deck, rng), hand: [], discard: [], hull, maxHull: hull, energy: 0, rng };
  drawCards(side, HAND_SIZE);
  return side;
}

// Start a duel against one captain. `seed` makes the whole match reproducible.
export function newDuel(captainIndex = 0, seed = 20261218) {
  captainIndex = Math.max(0, Math.min(CAPTAINS.length - 1, Math.floor(captainIndex) || 0));
  const captain = CAPTAINS[captainIndex];
  const rng = makeRng(seed);
  const state = {
    captainIndex,
    captain,
    turn: 1,
    tide: tideForTurn(1),
    phase: "play", // play -> clash -> over
    player: makeSide(buildDeck(null), PLAYER_HULL, rng),
    rival: makeSide(buildDeck(captain.suit), captain.hull, rng),
    lanes: [0, 1, 2].map(() => ({ player: null, rival: null, rivalRevealed: false })),
    intent: null,
    playedThisTurn: [],
    log: [`${captain.name} takes the flooded table. Low tide: high cards rule.`],
    stats: { combos: 0, surges: 0, currents: 0, maelstroms: 0, damageDealt: 0, damageTaken: 0 },
    winner: null,
    rng,
  };
  beginTurn(state);
  return state;
}

// Refill energy, draw back up to a full hand, announce the tide.
export function beginTurn(state) {
  state.tide = tideForTurn(state.turn);
  state.player.energy = energyForTurn(state.turn);
  state.rival.energy = energyForTurn(state.turn);
  state.playedThisTurn = [];
  state.intent = null; // last turn's intent must never label the new turn
  state.lanes = [0, 1, 2].map(() => ({ player: null, rival: null, rivalRevealed: false }));
  drawCards(state.player, Math.max(0, HAND_SIZE - state.player.hand.length));
  drawCards(state.rival, Math.max(0, HAND_SIZE - state.rival.hand.length));
  if (state.turn > 1) {
    state.log.push(state.tide === "high"
      ? "HIGH TIDE — the table floods. Low cards beat kings!"
      : "Low tide — the water drains. High cards rule again.");
  }
  if (state.log.length > 40) state.log = state.log.slice(-40);
  return state;
}

// Play a hand card into a lane. Returns an error string, or null on success.
export function playCard(state, handIndex, laneIndex) {
  if (state.phase !== "play") return "The clash is already under way.";
  if (!state.lanes[laneIndex]) return "No lane there.";
  const card = state.player.hand[handIndex];
  if (!card) return "No card there.";
  if (state.lanes[laneIndex].player) return "That lane already holds your card.";
  if (card.cost > state.player.energy) return `Needs ${card.cost} energy; you have ${state.player.energy}.`;
  state.player.hand.splice(handIndex, 1);
  state.player.energy -= card.cost;
  state.lanes[laneIndex].player = card;
  state.playedThisTurn.push(card);
  return null;
}

// Undo the last card played this turn (before the clash) for a full refund.
export function recallCard(state, laneIndex) {
  const card = state.lanes[laneIndex]?.player;
  if (!card || state.phase !== "play") return null;
  state.lanes[laneIndex].player = null;
  // Refund in full, but never above this turn's energy allowance.
  state.player.energy = Math.min(energyForTurn(state.turn), state.player.energy + card.cost);
  state.player.hand.push(card);
  state.playedThisTurn = state.playedThisTurn.filter((c) => c !== card);
  return card;
}

// Which combos a set of cards forms. Surge: a same-suit pair. Current: three
// ranks in a run. Maelstrom: four cards of one rank.
export function detectCombos(cards) {
  const found = [];
  const suitCounts = {};
  const rankCounts = {};
  for (const card of cards) {
    suitCounts[card.suit] = (suitCounts[card.suit] || 0) + 1;
    rankCounts[card.rank] = (rankCounts[card.rank] || 0) + 1;
  }
  if (Object.values(suitCounts).some((n) => n >= 2)) found.push("surge");
  if (Object.values(rankCounts).some((n) => n >= 4)) found.push("maelstrom");
  const values = [...new Set(cards.map((c) => c.value))].sort((a, b) => a - b);
  // Runs follow deck order (2..9,J,Q,K,A), so J follows 9 with no 10 between.
  const order = [2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14];
  const positions = values.map((v) => order.indexOf(v)).sort((a, b) => a - b);
  for (let i = 0; i + 2 < positions.length; i++) {
    if (positions[i + 1] === positions[i] + 1 && positions[i + 2] === positions[i] + 2) {
      found.push("current");
      break;
    }
  }
  return found;
}

// Resolve one lane: winner deals the difference of the fighting numbers;
// an unopposed card deals a third of its fighting number, rounded up.
export function resolveLane(playerCard, rivalCard, tide) {
  if (!playerCard && !rivalCard) return { winner: "none", toRival: 0, toPlayer: 0 };
  if (playerCard && !rivalCard) {
    return { winner: "player", toRival: Math.ceil(effectiveValue(playerCard, tide) / 3), toPlayer: 0 };
  }
  if (!playerCard && rivalCard) {
    return { winner: "rival", toRival: 0, toPlayer: Math.ceil(effectiveValue(rivalCard, tide) / 3) };
  }
  const p = effectiveValue(playerCard, tide);
  const r = effectiveValue(rivalCard, tide);
  if (p === r) return { winner: "tie", toRival: 0, toPlayer: 0 };
  // Lane damage is capped at 5 so one perfect tide read swings a duel
  // without ending it: hulls fall over several clashes, not one.
  return p > r
    ? { winner: "player", toRival: Math.min(5, p - r), toPlayer: 0 }
    : { winner: "rival", toRival: 0, toPlayer: Math.min(5, r - p) };
}

// End the player's turn: apply combos, reveal the rival's intent cards, clash
// every lane, then either finish the duel or advance to the next turn.
// Returns a report the renderer animates: per-lane results and combo names.
export function endTurn(state) {
  const report = { lanes: [], combos: [], rivalCombos: [], tide: state.tide, turn: state.turn };
  if (state.phase !== "play") return report; // a second call must not re-clash
  state.phase = "clash";

  const held = [...state.playedThisTurn, ...state.player.hand];
  const combos = detectCombos(state.playedThisTurn);
  // MAELSTROM needs all four of a rank held AND one of them committed this
  // turn; otherwise the same four cards would wipe the lanes every turn.
  const heldRanks = {};
  for (const card of held) heldRanks[card.rank] = (heldRanks[card.rank] || 0) + 1;
  const maelstromRank = Object.keys(heldRanks).find((rank) => heldRanks[rank] >= 4);
  if (maelstromRank && state.playedThisTurn.some((c) => c.rank === maelstromRank)
      && !combos.includes("maelstrom")) {
    combos.push("maelstrom");
  }
  report.combos = combos;
  for (const combo of combos) {
    state.stats.combos += 1;
    if (combo === "surge") {
      state.stats.surges += 1;
      state.rival.hull -= 3;
      state.stats.damageDealt += 3;
      state.log.push("SURGE! A matched suit slams the rival hull for 3.");
    } else if (combo === "current") {
      state.stats.currents += 1;
      state.player.hull = Math.min(state.player.maxHull, state.player.hull + 3);
      drawUpToHand(state.player, 2);
      state.log.push("CURRENT! The run mends 3 hull and draws 2 cards.");
    } else if (combo === "maelstrom") {
      state.stats.maelstroms += 1;
      for (const lane of state.lanes) {
        if (lane.rival) state.rival.discard.push(lane.rival);
        lane.rival = null;
      }
      state.log.push("MAELSTROM! Four of a rank wipes every rival lane card.");
    }
  }

  // The captain's combos pay off too, from the cards still standing in
  // their lanes: surge bites your hull, current mends and draws for them.
  const rivalCombos = detectCombos(state.lanes.map((l) => l.rival).filter(Boolean));
  report.rivalCombos = rivalCombos;
  for (const combo of rivalCombos) {
    if (combo === "surge") {
      state.player.hull -= 3;
      state.stats.damageTaken += 3;
      state.log.push(`Rival SURGE! ${state.captain.name} slams your hull for 3.`);
    } else if (combo === "current") {
      state.rival.hull = Math.min(state.rival.maxHull, state.rival.hull + 3);
      drawUpToHand(state.rival, 2);
      state.log.push("Rival CURRENT! The captain mends 3 hull and draws 2.");
    }
  }

  for (let i = 0; i < 3; i++) {
    const lane = state.lanes[i];
    lane.rivalRevealed = true;
    const result = resolveLane(lane.player, lane.rival, state.tide);
    report.lanes.push({ ...result, playerCard: lane.player, rivalCard: lane.rival });
    state.rival.hull -= result.toRival;
    state.player.hull -= result.toPlayer;
    state.stats.damageDealt += result.toRival;
    state.stats.damageTaken += result.toPlayer;
    if (lane.player) state.player.discard.push(lane.player);
    if (lane.rival) state.rival.discard.push(lane.rival);
  }
  report.playerHull = state.player.hull;
  report.rivalHull = state.rival.hull;

  if (state.rival.hull <= 0 || state.player.hull <= 0) {
    state.phase = "over";
    state.winner = state.rival.hull <= 0 && state.player.hull > 0 ? "player"
      : state.player.hull <= 0 && state.rival.hull > 0 ? "rival"
      : state.player.hull >= state.rival.hull ? "player" : "rival";
    state.log.push(state.winner === "player"
      ? `${state.captain.name} strikes their colours. The court is yours.`
      : "Your hull goes under. The court keeps another challenger.");
  } else {
    state.turn += 1;
    state.phase = "play";
    beginTurn(state);
  }
  return report;
}
