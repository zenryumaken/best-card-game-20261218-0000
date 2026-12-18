// TIDEBOUND rival captains: readable intent and tide-aware lane play.
// Before the player commits, each captain declares an intent — the lane they
// will strike hardest and the damage it threatens — then secretly commits
// cards to the lanes. Aggression scales how completely they spend energy.

import { effectiveValue, detectCombos } from "./engine.js";
import { LANE_NAMES } from "./cards.js";

// Score a candidate set of lane placements from the rival's point of view:
// expected hull damage, minus wasted energy, plus a combo nudge.
function scorePlacements(state, placements) {
  let score = 0;
  let spent = 0;
  for (const { card, lane } of placements) {
    spent += card.cost;
    const mine = effectiveValue(card, state.tide);
    const theirs = state.lanes[lane].player;
    // Committing blind, a strong fighting number is worth its expected
    // clash margin against an average opposing card, not just its bite.
    if (!theirs) score += mine * 1.5;
    else {
      const diff = mine - effectiveValue(theirs, state.tide);
      score += diff > 0 ? diff * 2 : diff; // winning a lane pays double
    }
  }
  const combos = detectCombos(placements.map((p) => p.card));
  if (combos.includes("surge")) score += 3;
  if (combos.includes("current")) score += 2;
  score -= (state.rival.energy - spent) * (1 - state.captain.aggression);
  return score;
}

// Choose the captain's placements by trying every affordable subset of the
// hand (at most 5 cards) across the three lanes, keeping the best-scoring
// plan the captain's aggression lets them see: timid captains take a
// near-best plan, ruthless ones always take the optimum.
export function planRivalTurn(state) {
  const hand = state.rival.hand;
  const plans = [];
  const subsets = [];
  for (let mask = 0; mask < (1 << hand.length); mask++) {
    const cards = hand.filter((_, i) => mask & (1 << i));
    if (cards.length > 3) continue;
    if (cards.reduce((sum, c) => sum + c.cost, 0) > state.rival.energy) continue;
    subsets.push(cards);
  }
  for (const cards of subsets) {
    // Try each ordering of the chosen cards over the first lanes they fill,
    // plus rotations, so lane assignment is genuinely considered.
    const orders = [cards, cards.slice().reverse()];
    if (cards.length === 3) orders.push([cards[1], cards[2], cards[0]], [cards[2], cards[0], cards[1]]);
    for (const order of orders) {
      for (let offset = 0; offset < 3; offset++) {
        const placements = order.map((card, i) => ({ card, lane: (i + offset) % 3 }));
        if (new Set(placements.map((p) => p.lane)).size !== placements.length) continue;
        plans.push({ placements, score: scorePlacements(state, placements) });
      }
    }
  }
  plans.sort((a, b) => b.score - a.score);
  if (plans.length === 0) return [];
  const slack = Math.floor((1 - state.captain.aggression) * Math.min(6, plans.length));
  const pick = plans[Math.floor(state.rng() * (slack + 1))] || plans[0];
  return pick.placements;
}

// Commit the plan: cards leave the rival hand for the lanes, face down, and
// the intent banner is computed from the strongest threatened lane.
export function commitRivalIntent(state) {
  if (state.intent) return state.intent; // already committed: never double-spend
  const placements = planRivalTurn(state);
  for (const { card, lane } of placements) {
    state.rival.hand = state.rival.hand.filter((c) => c !== card);
    state.rival.energy -= card.cost;
    state.lanes[lane].rival = card;
    state.lanes[lane].rivalRevealed = false;
  }
  let strongest = null;
  for (const { card, lane } of placements) {
    const threat = Math.ceil(effectiveValue(card, state.tide) / 3);
    if (!strongest || threat > strongest.threat) strongest = { lane, threat, card };
  }
  const comboWarning = detectCombos(placements.map((p) => p.card)).includes("surge")
    ? " SURGE brewing: +3 more." : "";
  state.intent = strongest
    ? {
        lane: strongest.lane,
        threat: strongest.threat,
        cards: placements.length,
        text: `${state.captain.name.split(" ")[1]} will strike ${LANE_NAMES[strongest.lane]} — up to ${strongest.threat} hull damage if unanswered (${placements.length} card${placements.length === 1 ? "" : "s"} committed).${comboWarning}`,
      }
    : { lane: -1, threat: 0, cards: 0, text: `${state.captain.name} holds back this turn. Punish the hesitation.` };
  return state.intent;
}
