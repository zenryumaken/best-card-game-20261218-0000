// TIDEBOUND browser shell: screens, input (mouse + keyboard), campaign
// progress, clash animation, and the deterministic screenshot states.
// Rules live in engine.js, captains in ai.js, drawing in render.js.

import { buildDeck, CAPTAINS } from "./cards.js";
import { newDuel, playCard, recallCard, endTurn, detectCombos, resolveLane } from "./engine.js";
import { commitRivalIntent } from "./ai.js";
import { battleHtml, titleHtml, endHtml } from "./render.js";
import { sounds, toggleMute } from "./audio.js";

const stage = document.getElementById("stage");
const params = new URLSearchParams(location.search);
const shot = params.get("shot");

let unlocked = loadProgress();
let screen = "title"; // title | battle | end
let state = null;
let selected = null;
let message = "";
let clashView = null; // frozen clash frame shown briefly after End Turn
let comboBanner = "";
let previewFlip = false;

function loadProgress() {
  try {
    const saved = Math.floor(Number(localStorage.getItem("tidebound-unlocked")));
    return Number.isFinite(saved) && saved >= 1 ? Math.min(5, saved) : 1;
  } catch { return 1; }
}

function saveProgress() {
  try { localStorage.setItem("tidebound-unlocked", String(unlocked)); } catch { /* private mode */ }
}

// Scale the fixed 1280x800 stage to whatever window it is opened in.
function fitStage() {
  const scale = Math.min(innerWidth / 1280, innerHeight / 800);
  stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
}
addEventListener("resize", fitStage);

function render() {
  if (screen === "title") stage.innerHTML = titleHtml(unlocked);
  else if (screen === "end") stage.innerHTML = endHtml(state, unlocked);
  else {
    const shown = clashView || (previewFlip ? { ...state, tide: state.tide === "high" ? "low" : "high" } : state);
    stage.innerHTML = battleHtml(shown, {
      selected, message, comboBanner,
      clashReport: clashView?.report || null,
      revealAll: Boolean(clashView),
    });
  }
  fitStage();
}

function startDuel(captainIndex) {
  state = newDuel(captainIndex, (Date.now() % 100000000) + captainIndex * 7919);
  commitRivalIntent(state);
  screen = "battle";
  selected = null;
  clashView = null;
  comboBanner = "";
  previewFlip = false;
  message = `${state.captain.name}: “${state.captain.taunt}”`;
  sounds.tide();
  render();
}

function comboHint() {
  const held = [...state.playedThisTurn, ...state.player.hand];
  const rankCounts = {};
  for (const card of held) rankCounts[card.rank] = (rankCounts[card.rank] || 0) + 1;
  const maelstromRank = Object.keys(rankCounts).find((rank) => rankCounts[rank] >= 4);
  if (maelstromRank && !state.playedThisTurn.some((c) => c.rank === maelstromRank)) {
    return `MAELSTROM ready: play one of your four ${maelstromRank}s to wipe every rival lane.`;
  }
  const combos = detectCombos(state.playedThisTurn);
  if (combos.length) return `Combo forming: ${combos.map((c) => c.toUpperCase()).join(" + ")} — end the turn to cash it.`;
  const suits = state.playedThisTurn.map((c) => c.suit);
  if (suits.length === 1) return "One more card of that suit makes a SURGE (+3 damage).";
  return "";
}

function tryPlay(handIndex, laneIndex) {
  const error = playCard(state, handIndex, laneIndex);
  if (error) { message = error; sounds.denied(); }
  else {
    selected = null;
    message = comboHint();
    sounds.play();
  }
  render();
}

function finishTurn() {
  if (!state || state.phase !== "play" || clashView) return;
  previewFlip = false; // a tide preview must not leak into the next turn
  const report = endTurn(state);
  sounds.clash();
  if (report.combos.length) {
    comboBanner = report.combos.map((c) => c.toUpperCase()).join(" + ") + "!";
    sounds.combo();
  }
  if (report.lanes.some((l) => l.toPlayer > 0)) setTimeout(() => sounds.hurt(), 250);
  // Freeze the clash frame (revealed cards + damage badges) before moving on.
  clashView = {
    ...state,
    tide: report.tide,
    turn: report.turn,
    phase: "clash",
    lanes: report.lanes.map((l) => ({ player: l.playerCard, rival: l.rivalCard, rivalRevealed: true })),
    player: { ...state.player, hull: report.playerHull },
    rival: { ...state.rival, hull: report.rivalHull },
    report,
  };
  selected = null;
  message = "";
  render();
  setTimeout(() => {
    clashView = null;
    comboBanner = "";
    if (state.phase === "over") {
      screen = "end";
      if (state.winner === "player") {
        unlocked = Math.max(unlocked, Math.min(5, state.captainIndex + 2));
        saveProgress();
        sounds.win();
      } else sounds.loss();
    } else {
      commitRivalIntent(state);
      message = state.tide === "high" ? "HIGH TIDE — your low cards are weapons now." : "";
      if (state.turn % 2 === 1) sounds.tide();
    }
    render();
  }, shot ? 0 : 1900);
}

stage.addEventListener("click", (event) => {
  const captainButton = event.target.closest("[data-captain]");
  if (captainButton && screen === "title") { startDuel(Number(captainButton.dataset.captain)); return; }
  if (event.target.id === "end-turn") { finishTurn(); return; }
  if (event.target.id === "retry-duel") { startDuel(state.captainIndex); return; }
  if (event.target.id === "next-captain") { startDuel(state.captainIndex + 1); return; }
  if (event.target.id === "back-title") { screen = "title"; render(); return; }
  if (screen !== "battle" || clashView) return;

  const handCard = event.target.closest("[data-hand-index]");
  if (handCard) {
    const index = Number(handCard.dataset.handIndex);
    selected = selected === index ? null : index;
    message = selected != null ? "Now click a lane to play it." : "";
    sounds.select();
    render();
    return;
  }
  const laneEl = event.target.closest("[data-lane]");
  if (laneEl) {
    const laneIndex = Number(laneEl.dataset.lane);
    if (selected != null) tryPlay(selected, laneIndex);
    else if (state.lanes[laneIndex].player) {
      recallCard(state, laneIndex);
      message = "Card recalled, energy refunded.";
      sounds.recall();
      render();
    }
  }
});

addEventListener("keydown", (event) => {
  if (screen === "battle" && !clashView && (event.key === "Enter" || event.key === " ")) {
    const focusedHand = event.target.closest?.("[data-hand-index]");
    const focusedLane = event.target.closest?.("[data-lane]");
    if (focusedHand) {
      event.preventDefault();
      const index = Number(focusedHand.dataset.handIndex);
      selected = selected === index ? null : index;
      message = selected != null ? "Now click a lane (or press Q/W/E) to play it." : "";
      sounds.select(); render();
      stage.querySelector(`[data-hand-index="${index}"]`)?.focus();
      return;
    }
    if (focusedLane) {
      event.preventDefault();
      const laneIndex = Number(focusedLane.dataset.lane);
      if (selected != null) tryPlay(selected, laneIndex);
      else if (state.lanes[laneIndex].player) {
        recallCard(state, laneIndex);
        message = "Card recalled, energy refunded."; sounds.recall(); render();
      }
      stage.querySelector(`[data-lane="${laneIndex}"]`)?.focus();
      return;
    }
  }
  if (event.key === "m" || event.key === "M") { message = toggleMute() ? "Sound muted." : "Sound on."; render(); return; }
  if (screen === "title" && /^[1-5]$/.test(event.key)) {
    const index = Number(event.key) - 1;
    if (index < unlocked) startDuel(index);
    return;
  }
  if (screen === "end" && event.key === "Enter") {
    if (state.winner === "player" && CAPTAINS[state.captainIndex + 1]) startDuel(state.captainIndex + 1);
    else startDuel(state.captainIndex);
    return;
  }
  if (screen !== "battle" || clashView) return;
  if (/^[1-5]$/.test(event.key)) {
    const index = Number(event.key) - 1;
    if (state.player.hand[index]) {
      selected = selected === index ? null : index;
      message = selected != null ? "Now click a lane (or press Q/W/E) to play it." : "";
      sounds.select();
      render();
    }
  } else if (["q", "w", "e"].includes(event.key.toLowerCase()) && selected != null) {
    tryPlay(selected, "qwe".indexOf(event.key.toLowerCase()));
  } else if (event.key === "Enter") finishTurn();
  else if (event.key === "t" || event.key === "T") {
    previewFlip = !previewFlip;
    message = previewFlip ? "Tide preview: this is how the cards fight after the flip. Press T again." : "";
    sounds.tide();
    render();
  } else if (event.key === "Escape") { selected = null; previewFlip = false; render(); }
});

// ---- Deterministic screenshot states (?shot=cover|title|win|loss) ----
// Staged from the real engine and renderer with fixed cards, so the four
// screenshots are honest renders of the game at its most readable moments.
function cardOf(suit, rank) {
  return buildDeck(null).find((c) => c.suit === suit && c.rank === rank);
}

function stageShot(name) {
  if (name === "title") { unlocked = 3; screen = "title"; render(); return; }
  if (name === "cover") {
    state = newDuel(2, 424242); // Captain Sable Thorn
    state.turn = 4;
    state.tide = "high";
    state.player.hull = 17;
    state.rival.hull = 19;
    state.player.energy = 3;
    state.player.hand = [cardOf("shell", "2"), cardOf("wave", "3"), cardOf("ember", "K"), cardOf("storm", "Q"), cardOf("shell", "5")];
    state.rival.hand = [cardOf("ember", "8"), cardOf("storm", "J")];
    state.lanes = [
      { player: cardOf("shell", "4"), rival: cardOf("wave", "K"), rivalRevealed: true },
      { player: cardOf("shell", "6"), rival: cardOf("storm", "9"), rivalRevealed: true },
      { player: null, rival: cardOf("ember", "7"), rivalRevealed: true },
    ];
    state.playedThisTurn = [state.lanes[0].player, state.lanes[1].player];
    state.intent = { lane: 2, threat: 3, cards: 3, text: "Sable will strike East Arch — up to 3 hull damage if unanswered (3 cards committed)." };
    state.log = [
      "Sable Thorn takes the flooded table.",
      "Low tide: the King's strength ruled.",
      "HIGH TIDE — the table floods. Low cards beat kings!",
      "SURGE! A matched suit slams the rival hull for 3.",
    ];
    const report = {
      tide: "high", turn: 4, combos: ["surge"],
      lanes: state.lanes.map((lane) => ({ ...resolveLane(lane.player, lane.rival, "high"), playerCard: lane.player, rivalCard: lane.rival })),
    };
    clashView = { ...state, phase: "clash", report };
    comboBanner = "SURGE! +3";
    screen = "battle";
    render();
    return;
  }
  if (name === "win" || name === "loss") {
    const won = name === "win";
    state = newDuel(won ? 1 : 3, 777);
    state.turn = won ? 9 : 11;
    state.phase = "over";
    state.winner = won ? "player" : "rival";
    state.player.hull = won ? 11 : 0;
    state.rival.hull = won ? 0 : 8;
    state.stats = won
      ? { combos: 4, surges: 2, currents: 2, maelstroms: 0, damageDealt: 27, damageTaken: 13 }
      : { combos: 2, surges: 1, currents: 1, maelstroms: 0, damageDealt: 18, damageTaken: 24 };
    unlocked = won ? 3 : 4;
    screen = "end";
    render();
  }
}

if (shot) stageShot(shot);
else render();
