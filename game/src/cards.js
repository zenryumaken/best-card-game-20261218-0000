// TIDEBOUND card data: the 48-card drowned-court deck, its four shape-and-colour
// suits, the five rival captains of the campaign ladder, and the combo catalogue.
// Every name, title and flavour line here is original to this game.

export const SUITS = [
  { id: "shell", name: "Shell", shape: "circle", colour: "#19c2a6", deep: "#0b5f52", motto: "What the reef keeps, it keeps" },
  { id: "wave", name: "Wave", shape: "wave", colour: "#2f9df4", deep: "#14507f", motto: "The court drowned standing up" },
  { id: "ember", name: "Ember", shape: "triangle", colour: "#ff8a3d", deep: "#8a3d0e", motto: "A lantern under nine fathoms" },
  { id: "storm", name: "Storm", shape: "diamond", colour: "#b07fe8", deep: "#4d2a7a", motto: "Thunder, filed and sealed" },
];

// Twelve ranks per suit make the 48-card deck: 2-9, then J, Q, K, A.
export const RANKS = [
  { label: "2", value: 2 }, { label: "3", value: 3 }, { label: "4", value: 4 },
  { label: "5", value: 5 }, { label: "6", value: 6 }, { label: "7", value: 7 },
  { label: "8", value: 8 }, { label: "9", value: 9 }, { label: "J", value: 11 },
  { label: "Q", value: 12 }, { label: "K", value: 13 }, { label: "A", value: 14 },
];

// Court titles printed on each card, one per rank, shared across the suits.
export const RANK_TITLES = {
  "2": "Puddle Page", "3": "Bilge Squire", "4": "Tide Clerk", "5": "Harbour Guard",
  "6": "Lantern Keeper", "7": "Reef Herald", "8": "Salt Knight", "9": "Wreck Warden",
  "J": "Drowned Jester", "Q": "Brine Duchess", "K": "Sunken King", "A": "First Flood",
};

// Energy cost of a card: cheap low cards are the high-tide weapons.
export function cardCost(value) {
  if (value <= 4) return 1;
  if (value <= 7) return 2;
  if (value <= 11) return 3;
  return 4;
}

// A card's printed strength (low tide) and guard (high tide). They always sum
// to 16, so the card that is weakest at low tide is strongest at high tide.
export function cardStats(value) {
  return { strength: value, guard: 16 - value };
}

// Build one fresh 48-card deck. `favouredSuit` duplicates that suit's court
// cards in place of another suit's, giving each captain a deck flavour.
export function buildDeck(favouredSuit = null) {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      const stats = cardStats(rank.value);
      deck.push({
        id: `${suit.id}-${rank.label}`,
        suit: suit.id,
        rank: rank.label,
        value: rank.value,
        cost: cardCost(rank.value),
        strength: stats.strength,
        guard: stats.guard,
        title: RANK_TITLES[rank.label],
      });
    }
  }
  if (favouredSuit && SUITS.some((s) => s.id === favouredSuit)) {
    // Swap the two lowest cards of the suit opposite the favourite for second
    // copies of the favourite's queen and ace: same 48 cards, skewed flavour.
    const favourite = SUITS.find((s) => s.id === favouredSuit);
    const opposite = SUITS[(SUITS.indexOf(favourite) + 2) % SUITS.length];
    for (const label of ["Q", "A"]) {
      const donor = deck.find((c) => c.suit === opposite.id && c.rank === (label === "Q" ? "2" : "3"));
      const rank = RANKS.find((r) => r.label === label);
      const stats = cardStats(rank.value);
      Object.assign(donor, {
        id: `${favourite.id}-${label}-echo`, suit: favourite.id, rank: label,
        value: rank.value, cost: cardCost(rank.value),
        strength: stats.strength, guard: stats.guard, title: RANK_TITLES[label],
      });
    }
  }
  return deck;
}

export function suitById(id) {
  return SUITS.find((s) => s.id === id);
}

// The five rival captains, weakest first. Aggression drives how hard the AI
// spends energy and hunts combos; hull grows up the ladder.
export const CAPTAINS = [
  { id: "mirelle", name: "Captain Mirelle Voss", epithet: "Keeper of the Shallows", suit: "shell", hull: 20, aggression: 0.35, colour: "#19c2a6", glyph: "M", taunt: "Mind the puddles, challenger." },
  { id: "corin", name: "Captain Corin Hale", epithet: "The Harbour Ghost", suit: "wave", hull: 22, aggression: 0.5, colour: "#2f9df4", glyph: "C", taunt: "Every harbour keeps one ghost." },
  { id: "sable", name: "Captain Sable Thorn", epithet: "Lantern of the Deep Stair", suit: "ember", hull: 24, aggression: 0.65, colour: "#ff8a3d", glyph: "S", taunt: "Come down. The light is lovely." },
  { id: "odessa", name: "Captain Odessa Crane", epithet: "Storm-Chancellor of the Court", suit: "storm", hull: 26, aggression: 0.8, colour: "#b07fe8", glyph: "O", taunt: "The court is in session. Drown quietly." },
  { id: "thessaly", name: "Admiral Thessaly Rook", epithet: "Sovereign of the Drowned Court", suit: "wave", hull: 28, aggression: 0.95, colour: "#ffd166", glyph: "T", taunt: "I flooded this court. I can flood you." },
];

// The three combos, named for the water that powers them.
export const COMBOS = [
  { id: "surge", name: "SURGE", recipe: "Two cards of one suit in a turn", effect: "+3 damage to the rival hull" },
  { id: "current", name: "CURRENT", recipe: "Three ranks in a run in a turn", effect: "Draw 2 cards and mend 3 hull" },
  { id: "maelstrom", name: "MAELSTROM", recipe: "Four of a rank held, one played", effect: "Wipe every rival lane card" },
];

export const LANE_NAMES = ["West Arch", "Throne Steps", "East Arch"];
export const PLAYER_HULL = 24;
export const HAND_SIZE = 5;
