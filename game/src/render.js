// TIDEBOUND renderer: turns duel state into the flooded marble table.
// Everything is DOM + inline SVG (no images): suit shapes, portrait medallions,
// the tide gauge and the rising waterline are all drawn here. The high-tide
// inversion is staged to read in a still frame — banner, gauge, tinted cards
// and inverted value badges all say the same thing at once.

import { SUITS, CAPTAINS, COMBOS, LANE_NAMES, suitById } from "./cards.js";
import { effectiveValue, turnsUntilFlip, energyForTurn } from "./engine.js";

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// One suit glyph as inline SVG: shell circle, wave crest, ember triangle,
// storm diamond — shape and colour together, readable at thumbnail size.
export function suitSvg(suitId, size = 34) {
  const suit = suitById(suitId);
  const shapes = {
    shell: `<circle cx="20" cy="20" r="13" fill="none" stroke="${suit.colour}" stroke-width="5"/><circle cx="20" cy="20" r="4.5" fill="${suit.colour}"/>`,
    wave: `<path d="M4 26 Q12 10 20 22 T36 16" fill="none" stroke="${suit.colour}" stroke-width="5.5" stroke-linecap="round"/><path d="M4 34 Q12 22 20 30 T36 26" fill="none" stroke="${suit.colour}" stroke-width="4" stroke-linecap="round" opacity="0.65"/>`,
    ember: `<path d="M20 6 L35 33 L5 33 Z" fill="${suit.colour}"/><path d="M20 19 L27 31 L13 31 Z" fill="#ffe3c2"/>`,
    storm: `<path d="M20 4 L34 20 L20 36 L6 20 Z" fill="${suit.colour}"/><path d="M20 13 L27 20 L20 27 L13 20 Z" fill="#efe4ff"/>`,
  };
  return `<svg class="suit-svg" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">${shapes[suitId]}</svg>`;
}

// A face-up card: huge rank, suit shape, energy cost, and both fighting
// numbers with the one the current tide uses lit up and badged.
export function cardHtml(card, { tide = "low", size = "hand", selected = false, affordable = true, index = -1 } = {}) {
  const suit = suitById(card.suit);
  const fighting = effectiveValue(card, tide);
  const high = tide === "high";
  return `<div class="card card-${size} suit-${card.suit} ${high ? "card-flooded" : ""} ${selected ? "card-selected" : ""} ${affordable ? "" : "card-unaffordable"}"
      style="--suit:${suit.colour};--suit-deep:${suit.deep}" ${index >= 0 ? `data-hand-index="${index}" tabindex="0" role="button"` : `role="img"`}
      aria-label="${esc(card.rank)} of ${esc(suit.name)}, cost ${card.cost}, strength ${card.strength}, guard ${card.guard}">
    <div class="card-top"><span class="card-rank">${card.rank}</span>${suitSvg(card.suit, size === "hand" ? 30 : 24)}
      <span class="card-cost" title="Energy cost">${card.cost}<i>◆</i></span></div>
    <div class="card-centre">${suitSvg(card.suit, size === "hand" ? 42 : 30)}<span class="card-title">${esc(card.title)}</span>
      <span class="card-suit-name">${esc(suit.name).toUpperCase()}</span></div>
    <div class="card-stats">
      <span class="stat ${high ? "" : "stat-active"}">STR <b>${card.strength}</b></span>
      <span class="fight-badge ${high ? "fight-inverted" : ""}" title="Fights with this number now">${fighting}</span>
      <span class="stat ${high ? "stat-active" : ""}">GRD <b>${card.guard}</b></span>
    </div>
  </div>`;
}

// A face-down card back: deep-sea court crest, used for both hands' secrets.
export function cardBackHtml(size = "small") {
  return `<div class="card-back card-back-${size}"><div class="back-crest">≋</div><span>TIDEBOUND</span></div>`;
}

function hullBar(hull, maxHull, colour) {
  const pct = Math.max(0, Math.min(100, (hull / maxHull) * 100));
  return `<div class="hull-bar"><div class="hull-fill" style="width:${pct}%;background:${colour}"></div></div>`;
}

function medallion(captain, size = 64) {
  return `<div class="medallion" style="--cap:${captain.colour};width:${size}px;height:${size}px">
    <span class="medallion-glyph">${captain.glyph}</span>${suitSvg(captain.suit, Math.round(size * 0.42))}</div>`;
}

// The giant tide gauge: a vertical water column between LOW and HIGH marks,
// with the turns-to-flip countdown. The centrepiece of the table.
export function tideGaugeHtml(state) {
  const high = state.tide === "high";
  const flipIn = turnsUntilFlip(state.turn);
  return `<div class="tide-gauge ${high ? "tide-high" : "tide-low"}">
    <div class="tide-gauge-track">
      <span class="tide-mark tide-mark-high">HIGH</span>
      <div class="tide-gauge-water" style="height:${high ? 88 : 22}%"></div>
      <span class="tide-mark tide-mark-low">LOW</span>
    </div>
    <div class="tide-gauge-text">
      <b>${high ? "HIGH TIDE" : "LOW TIDE"}</b>
      <span>${high ? "2s BEAT KINGS — guard fights" : "Kings rule — strength fights"}</span>
      <span class="tide-flip">Tide flips in ${flipIn} turn${flipIn === 1 ? "" : "s"} · Turn ${state.turn}</span>
    </div>
  </div>`;
}

// The whole battle table. `view` carries UI-only facts: selected hand index,
// the last clash report to badge onto the lanes, a combo banner to flash,
// and a message line. Screenshot states pass a staged view through here too.
export function battleHtml(state, view = {}) {
  const captain = state.captain;
  const high = state.tide === "high";
  const clash = view.clashReport;
  const lanes = state.lanes.map((lane, i) => {
    const result = clash?.lanes?.[i];
    const rivalCard = lane.rival
      ? (lane.rivalRevealed || view.revealAll
          ? cardHtml(lane.rival, { tide: state.tide, size: "lane" })
          : cardBackHtml("lane"))
      : `<div class="lane-slot lane-slot-rival">${clash ? "empty" : "rival lane"}</div>`;
    const playerCard = lane.player
      ? cardHtml(lane.player, { tide: state.tide, size: "lane" })
      : `<div class="lane-slot lane-slot-player ${view.selected != null ? "lane-slot-armed" : ""}" data-lane="${i}" tabindex="0" role="button" aria-label="Play selected card in ${LANE_NAMES[i]}">${clash ? "unanswered" : "play here"}</div>`;
    const badge = result
      ? `<div class="clash-badge ${result.winner === "player" ? "clash-won" : result.winner === "rival" ? "clash-lost" : "clash-tied"}">
           ${result.winner === "tie" ? "TIED" : result.winner === "none" ? "—" : result.winner === "player" ? `−${result.toRival} RIVAL HULL` : `−${result.toPlayer} YOUR HULL`}
         </div>`
      : `<div class="clash-badge clash-vs">VS</div>`;
    return `<section class="lane ${state.intent?.lane === i ? "lane-threatened" : ""}">
      <h3>${LANE_NAMES[i]}${state.intent?.lane === i ? ' <span class="lane-threat">⚠ INTENT</span>' : ""}</h3>
      <div class="lane-rival">${rivalCard}</div>${badge}
      <div class="lane-player" data-lane="${i}" ${lane.player ? `tabindex="0" role="button" aria-label="Recall your ${LANE_NAMES[i]} card for a refund"` : ""}>${playerCard}</div>
    </section>`;
  }).join("");

  const hand = state.player.hand.map((card, i) => cardHtml(card, {
    tide: state.tide, size: "hand", index: i,
    selected: view.selected === i,
    affordable: card.cost <= state.player.energy,
  })).join("");

  const energyPips = Array.from({ length: 6 }, (_, i) =>
    `<span class="pip ${i < state.player.energy ? "pip-full" : "pip-empty"}">◆</span>`).join("");

  return `<div class="table ${high ? "table-flooded" : ""}">
    <div class="waterline" aria-hidden="true"><svg viewBox="0 0 1280 60" preserveAspectRatio="none"><path d="M0 34 Q80 10 160 30 T320 30 T480 30 T640 30 T800 30 T960 30 T1120 30 T1280 30 L1280 60 L0 60 Z"/></svg></div>
    <header class="topbar">
      <div class="fighter-panel rival-panel">
        ${medallion(captain)}
        <div class="fighter-text"><b>${esc(captain.name)}</b><span>${esc(captain.epithet)}</span>
          ${hullBar(state.rival.hull, state.rival.maxHull, captain.colour)}</div>
        <div class="hull-total"><span>HULL</span><b>${Math.max(0, state.rival.hull)}</b></div>
      </div>
      ${tideGaugeHtml(state)}
      <div class="fighter-panel player-panel">
        <div class="hull-total"><span>YOUR HULL</span><b>${Math.max(0, state.player.hull)}</b></div>
        <div class="fighter-text"><b>You, the Challenger</b><span>Deck ${state.player.deck.length} · Discard ${state.player.discard.length}</span>
          ${hullBar(state.player.hull, state.player.maxHull, "#ffd166")}</div>
        <div class="medallion medallion-you"><span class="medallion-glyph">✦</span></div>
      </div>
    </header>
    <div class="intent-banner"><span class="intent-label">${clash ? "CLASH" : "RIVAL INTENT"}</span> ${esc(state.intent?.text || "The captain studies the water…")}</div>
    ${high ? `<div class="tide-banner">≋ HIGH TIDE — 2s BEAT KINGS ≋</div>` : ""}
    <div class="rival-hand"><span class="rival-hand-label">Rival hand (${state.rival.hand.length})</span>
      ${state.rival.hand.map(() => cardBackHtml("small")).join("")}</div>
    <aside class="combo-panel"><h4>COMBOS</h4>${COMBOS.map((c) =>
      `<div class="combo-row"><b>${c.name}</b><span>${c.recipe}</span><em>${c.effect}</em></div>`).join("")}
      <div class="combo-row combo-rule"><b>THE TIDE</b><span>Flips every 2 turns</span><em>High tide: guard fights, low cards win</em></div>
    </aside>
    <main class="lanes">${lanes}</main>
    <aside class="log-panel"><h4>COURT RECORD</h4>${state.log.slice(-6).map((line) => `<p>${esc(line)}</p>`).join("")}</aside>
    ${view.comboBanner ? `<div class="combo-banner">${esc(view.comboBanner)}</div>` : ""}
    <footer class="hand-row">
      <div class="energy-panel"><span>ENERGY</span><div class="pips">${energyPips}</div>
        <span class="energy-num">${state.player.energy} / ${energyForTurn(state.turn)}</span></div>
      <div class="hand">${hand || '<p class="hand-empty">Hand empty — end the turn to draw.</p>'}</div>
      <div class="turn-panel">
        <button id="end-turn" class="end-turn" ${state.phase !== "play" ? "disabled" : ""}>${state.phase === "play" ? "END TURN ⏎" : state.phase === "clash" ? "⚔ CLASHING…" : "DUEL OVER"}</button>
        <span class="hint">Click card → lane · Keys 1-5 · T tide preview · M mute</span>
        <span class="message">${esc(view.message || "")}</span>
      </div>
    </footer>
  </div>`;
}

// Title screen: named world, countable depth, the five-captain ladder and a
// how-to-play panel — the whole game explained before the first duel.
export function titleHtml(unlocked = 1) {
  const ladder = CAPTAINS.map((captain, i) => `
    <button class="captain-row ${i < unlocked ? "" : "captain-locked"}" data-captain="${i}" ${i < unlocked ? "" : "disabled"}>
      ${medallion(captain, 52)}
      <span class="captain-text"><b>${i + 1}. ${esc(captain.name)}</b><span>${esc(captain.epithet)} · Hull ${captain.hull}</span>
      <em>“${esc(captain.taunt)}”</em></span>
      <span class="captain-state">${i < unlocked ? "DUEL ▸" : "🔒 LOCKED"}</span>
    </button>`).join("");
  const suits = SUITS.map((suit) => `<div class="suit-chip" style="--suit:${suit.colour}">${suitSvg(suit.id, 40)}
    <b>${suit.name}</b><span>${suit.motto}</span></div>`).join("");
  return `<div class="title-screen">
    <div class="waterline waterline-title" aria-hidden="true"><svg viewBox="0 0 1280 60" preserveAspectRatio="none"><path d="M0 34 Q80 10 160 30 T320 30 T480 30 T640 30 T800 30 T960 30 T1120 30 T1280 30 L1280 60 L0 60 Z"/></svg></div>
    <section class="title-left">
      <p class="title-kicker">DUEL OF THE DROWNED COURT</p>
      <h1 class="game-title">TIDE<span>BOUND</span></h1>
      <p class="title-depth"><b>48 cards</b> · <b>4 suits</b> · <b>5 rival captains</b> · <b>3 lanes</b> · <b>1 rising tide</b></p>
      <p class="title-hook">Every two turns the flooded court fills — and at <b>HIGH TIDE the ranking flips</b>:
        a humble 2 (guard 14) beats a Sunken King (guard 3). Read the rival's intent, time your low cards, and sink five captains.</p>
      <div class="how-to">
        <h3>HOW TO PLAY</h3>
        <p><b>1.</b> Spend ◆ energy to play cards into 3 lanes (click a card, then a lane; keys 1-5 select).</p>
        <p><b>2.</b> The rival's <b>intent banner</b> names their hardest strike before you commit. Answer it or eat it.</p>
        <p><b>3.</b> End turn: lanes clash. Winner deals the difference to the loser's <b>Hull</b> (24). Unopposed cards still bite.</p>
        <p><b>4.</b> Combos: <b>SURGE</b> same-suit pair +3 damage · <b>CURRENT</b> 3-run draws 2, mends 3 · <b>MAELSTROM</b> four of a rank held (one played) wipes rival lanes.</p>
        <p><b>5.</b> Watch the <b>tide gauge</b>: low tide strength fights, high tide guard fights. Press <b>T</b> to preview the flip.</p>
      </div>
      <div class="suit-strip">${suits}</div>
    </section>
    <section class="title-right">
      <h2 class="ladder-title">THE CAPTAINS' LADDER</h2>
      <p class="ladder-sub">Beat a captain to unlock the next. The Admiral waits at the top, in deep water.</p>
      ${ladder}
      <p class="title-foot">Keyboard + mouse · Sound on for splashes (M mutes) · Progress saved on this device</p>
    </section>
  </div>`;
}

// Victory / defeat screen over the flooded table, with duel statistics.
export function endHtml(state, unlocked = 1) {
  const won = state.winner === "player";
  const next = CAPTAINS[state.captainIndex + 1];
  const stats = [
    ["Turns fought", state.turn],
    ["Combos landed", state.stats.combos],
    ["Damage dealt", state.stats.damageDealt],
    ["Damage taken", state.stats.damageTaken],
    ["Your hull left", `${Math.max(0, state.player.hull)} / ${state.player.maxHull}`],
    ["Rival hull left", `${Math.max(0, state.rival.hull)} / ${state.rival.maxHull}`],
  ];
  return `<div class="end-screen ${won ? "end-won" : "end-lost"}">
    <div class="waterline waterline-end" aria-hidden="true"><svg viewBox="0 0 1280 60" preserveAspectRatio="none"><path d="M0 34 Q80 10 160 30 T320 30 T480 30 T640 30 T800 30 T960 30 T1120 30 T1280 30 L1280 60 L0 60 Z"/></svg></div>
    <div class="end-panel">
      ${medallion(state.captain, 92)}
      <p class="end-kicker">${won ? "THE COURT ACKNOWLEDGES YOU" : "THE COURT KEEPS ANOTHER"}</p>
      <h1 class="end-title">${won ? "VICTORY" : "DEFEAT"}</h1>
      <p class="end-line">${won
        ? `${esc(state.captain.name)} strikes their colours and sinks, saluting. ${next ? `Next: <b>${esc(next.name)}</b>, ${esc(next.epithet)} — now unlocked.` : "The Drowned Court is yours. Admiral, the tide salutes you."}`
        : `Your hull goes under against ${esc(state.captain.name)}. “${esc(state.captain.taunt)}” The tide will turn — come back with lower cards.`}</p>
      <div class="end-stats">${stats.map(([label, value]) =>
        `<div class="end-stat"><span>${label}</span><b>${value}</b></div>`).join("")}</div>
      <div class="end-actions">
        ${won && next ? `<button id="next-captain" class="end-button end-button-primary">DUEL ${esc(next.name.split(" ").slice(-1)[0].toUpperCase())} ▸</button>` : ""}
        <button id="retry-duel" class="end-button ${won && next ? "" : "end-button-primary"}">${won ? "REMATCH" : "RETRY THE DUEL"}</button>
        <button id="back-title" class="end-button">CAPTAINS' LADDER</button>
      </div>
      <div class="end-ladder">${CAPTAINS.map((c, i) =>
        `<span class="end-pip ${i < unlocked - 1 || (won && i === state.captainIndex) ? "end-pip-beaten" : i === unlocked - 1 ? "end-pip-next" : ""}" title="${esc(c.name)}">${c.glyph}</span>`).join("")}</div>
      <p class="end-foot">Captains unlocked: ${Math.min(unlocked, 5)} of 5 · Press Enter to continue</p>
    </div>
  </div>`;
}
