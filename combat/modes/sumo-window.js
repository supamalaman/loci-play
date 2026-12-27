"use strict";
// The Sumo Match pick window, TR2 (claude-sumo-triangle-spec; Mala, R-20261226-16). The rules are modes/sumo-picks.js; this file only
// draws what its view(s) lets a player know, so neither the rival's coming pick nor an unnamed habit can reach the page.
//
//   parts(view, who)   → { rival, title, ring, result, picks } as HTML text (Node reads the same words the player does)
//                        who: { you, them } names, faces: { you, them } HTML, crowd: null | { label, off, why }, end: null | { out: "you"|"them"|null, reason }
//   create(deps)       → { sync(s), key(event), holdMs(s) } for ui.js. deps: { overlay(), sumoView(s), face(unit, right), afterDraw(el), act(action),
//                        crowd(s), hidden(), still() }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./sumo-picks.js"));
  else root.ConceptCombatSumoWindow = factory(root.ConceptCombatSumoPicks);
})(typeof self !== "undefined" ? self : this, function (SP) {
  const esc = (s) => String(s ?? "").replace(/[&<>\x22]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const MOVES = Object.keys(SP.BEATS), nameOf = (m) => SP.NAMES[m], losesTo = (m) => MOVES.find((o) => SP.BEATS[o] === m);
  const LAST_LOOK = 1900;   // ms the last pick stays on screen before the result
  // Three drawn signs: a shoulder driving in, two hands on the belt, a step to the side.
  const ICON = {
    charge: '<path d="M4 24h14M8 16h12M12 8h6"/><path d="M20 6l10 10-10 10"/>',
    grip: '<path d="M5 12c5-6 9-6 12 0v8c-3 6-7 6-12 0z"/><path d="M29 12c-5-6-9-6-12 0v8c3 6 7 6 12 0z"/><path d="M2 16h3M29 16h3"/>',
    sidestep: '<path d="M8 27V15c0-5 3-7 8-7h10"/><path d="M20 2l7 6-7 6"/><path d="M15 27h2M22 27h2"/>',
  };
  const icon = (m) => `<svg class="cc-sumo-icon" viewBox="0 0 34 32" aria-hidden="true">${ICON[m]}</svg>`;

  // The clay as one line, you on the left whichever way the bout faces on the map. Places are counted from your end of the clay.
  function line(v) {
    const gap = Math.abs(v.you.at[0] - v.them.at[0]) + Math.abs(v.you.at[1] - v.them.at[1]);
    return { you: v.you.behind, them: v.you.behind + gap, tiles: v.you.behind + gap + 1 + v.them.behind };
  }
  function edgeText(v) {
    if (!v.you.behind) return v.you.holds ? "You are at the edge. Lose this pick and Dohyō Edge holds you, once." : "You are at the edge. Lose this pick and you are out.";
    if (!v.them.behind) return v.them.holds ? "They are at the edge, and Dohyō Edge can hold them once." : "They are at the edge. Win this pick and they are out.";
    return "";
  }
  const saidWon = (won) => (won > 0 ? "you won it" : won < 0 ? "they won it" : "nobody moved");

  function parts(v, who) {
    const L = line(v), last = v.history[v.history.length - 1], end = who.end || null, edge = end ? "" : edgeText(v);
    const wrestler = (side, place) => `<div class="cc-sumo-man is-${side}${end?.out === side ? " is-out" : ""}" style="--at:${place}" data-place="${place}">${who.faces?.[side] || ""}<b>${side === "you" ? "You" : "Them"}</b></div>`;
    const card = (side, move) => `<div class="cc-sumo-card is-${side}${last && (side === "you" ? last.won > 0 : last.won < 0) ? " is-winner" : ""}">${move ? `${icon(move)}<strong>${nameOf(move)}</strong>` : '<strong aria-hidden="true">?</strong>'}</div>`;
    const ring = `<div class="cc-sumo-ring" role="img" aria-label="${esc(`The clay is ${L.tiles} tiles long. Behind you: ${v.you.behind}. Behind them: ${v.them.behind}.`)}" style="--tiles:${L.tiles}">
        <div class="cc-sumo-clay" aria-hidden="true">${Array.from({ length: L.tiles }, (_, i) => `<i${i === 0 || i === L.tiles - 1 ? ' class="is-edge"' : ""}></i>`).join("")}</div>${wrestler("you", L.you)}${wrestler("them", L.them)}</div>
      <div class="cc-sumo-shown" aria-hidden="true">${card("you", last?.you)}<span>${last ? "met" : "meets"}</span>${card("them", last?.them)}</div>`;
    const result = v.said.map((t) => `<p>${esc(t)}</p>`).join("") + (end ? `<p class="is-end">${esc(end.reason)}</p>` : "");
    const picks = `${edge ? `<p class="cc-sumo-edge">${edge}</p>` : ""}
      <div class="cc-mind-prompt"><h3>${end ? "The bout is over" : "Pick your move"}</h3>${end ? "" : "<p>Both of you pick at once. Win, and they give ground.</p>"}</div>
      <div class="cc-mind-choices cc-sumo-choices">${MOVES.map((m, i) => `<button type="button" data-pick="${m}" aria-keyshortcuts="${i + 1}"${end ? " disabled" : ""}><small>${i + 1}</small>${icon(m)}<strong>${nameOf(m)}</strong><span>Beats ${nameOf(SP.BEATS[m])}. Loses to ${nameOf(losesTo(m))}.</span></button>`).join("")}</div>
      ${v.habit ? `<p class="cc-sumo-habit"><b>Their habit</b> ${esc(v.habit.text)}</p>` : ""}
      ${v.history.length ? `<div class="cc-sumo-past"><h3>Past picks</h3><ol>${v.history.map((h, i) => `<li class="${h.won > 0 ? "is-won" : h.won < 0 ? "is-lost" : "is-tie"}" aria-label="Pick ${i + 1}: you ${nameOf(h.you)}, they ${nameOf(h.them)}, ${saidWon(h.won)}"><small>${i + 1}</small>${icon(h.you)}${icon(h.them)}</li>`).join("")}</ol><p aria-hidden="true">Yours above, theirs below.</p></div>` : ""}
      ${who.crowd && !end ? `<button type="button" class="cc-sumo-crowd" data-crowd${who.crowd.off ? " disabled" : ""}>${esc(who.crowd.label)}</button>${who.crowd.off ? `<small class="cc-sumo-why">${esc(who.crowd.why)}</small>` : ""}` : ""}`;
    return { rival: `against ${esc(who.them)}`, title: end ? `${v.history.length} pick${v.history.length === 1 ? "" : "s"}` : `Pick ${v.pick} of ${v.cap}`, ring, result, picks };
  }

  function create(d) {
    let drawn = "", seen = 0, mine = false;
    const open = (s) => !!s?.sumoBout && (s.phase === "bout" || !!s.outcome) && !d.hidden();
    function close(ov) { if (mine && ov) { ov.hidden = true; ov.innerHTML = ""; ov.classList.remove("cc-sumo-host"); } mine = false; drawn = ""; }
    function trap(e, box) {
      if (e.key !== "Tab") return;
      const stops = [...box.querySelectorAll("button:not(:disabled)")], first = stops[0], last = stops[stops.length - 1], on = box.ownerDocument.activeElement;
      if (!first) return e.preventDefault();
      if (on === box || (e.shiftKey ? on === first : on === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    }
    function sync(s) {
      const ov = d.overlay(); if (!ov) return;
      if (!open(s)) { if (!s?.sumoBout) seen = 0; return close(ov); }
      const v = d.sumoView(s), you = s.actors[v.you.id], them = s.actors[v.them.id], out = you.defeated ? "you" : them.defeated ? "them" : null;
      const p = parts(v, { you: you.name, them: them.name, faces: { you: d.face(you, true), them: d.face(them, false) }, crowd: d.crowd(s), end: s.outcome ? { out, reason: s.outcome.reason || "" } : null });
      let box = mine && ov.querySelector(".cc-sumo-dialog"); const key = JSON.stringify(p);
      if (box && key === drawn) return;
      if (!box) {   // the shell stays put between picks, so the result line is one live region and is read out each time
        ov.innerHTML = `<section class="cc-card cc-mind-dialog cc-sumo-dialog" role="dialog" aria-modal="true" aria-labelledby="ccSumoTitle" tabindex="-1"><header class="cc-mind-header"><div><h2 id="ccSumoTitle">Sumo Match</h2><p class="cc-sumo-rival" data-sumo="rival"></p></div><span class="cc-sumo-count" data-sumo="title"></span></header><div data-sumo="ring"></div><div class="cc-sumo-result" data-sumo="result" role="status" aria-live="polite"></div><div data-sumo="picks"></div></section>`;
        box = ov.querySelector(".cc-sumo-dialog"); box.onkeydown = (e) => trap(e, box);
        box.onclick = (e) => { const b = e.target.closest("button"); if (!b || b.disabled) return; if (b.dataset.pick) pick(b.dataset.pick); else if (Object.hasOwn(b.dataset, "crowd")) d.act({ type: "perform", actor: "player" }); };
        ov.classList.add("cc-sumo-host"); ov.hidden = false; mine = true;
      }
      const held = box.ownerDocument.activeElement?.dataset?.pick, before = [...box.querySelectorAll(".cc-sumo-man")].map((m) => m.dataset.place);
      for (const k of Object.keys(p)) { const el = box.querySelector(`[data-sumo="${k}"]`); if (el.innerHTML !== p[k]) el.innerHTML = p[k]; }
      const fresh = v.history.length > seen; seen = v.history.length; drawn = key;
      box.querySelector(".cc-sumo-shown").classList.toggle("is-fresh", fresh && !d.still());
      if (fresh && !d.still()) box.querySelectorAll(".cc-sumo-man").forEach((m, i) => { if (before[i] != null) { m.style.setProperty("--from", before[i]); m.classList.add("is-sliding"); } });
      d.afterDraw(box);
      (box.querySelector(`[data-pick="${held || MOVES[0]}"]:not(:disabled)`) || box).focus({ preventScroll: true });
    }
    const pick = (move) => d.act({ type: "sumoPick", actor: "player", move });
    // 1, 2 and 3 pick. A held key is one press. True when the bout owns the keyboard, so no battle command hears the key.
    function key(e, s) {
      if (!open(s)) return false;
      const move = s.phase === "bout" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && MOVES[+e.key - 1];
      if (move) { e.preventDefault(); pick(move); }
      return true;
    }
    // How long the finished bout still wants the screen: once, for its last pick.
    let looked = null;
    function holdMs(s) { if (!s?.sumoBout || !s.outcome || looked === s.sumoBout) return 0; looked = s.sumoBout; return LAST_LOOK; }
    return { sync, key, holdMs };
  }

  return { parts, create, LAST_LOOK };
});
