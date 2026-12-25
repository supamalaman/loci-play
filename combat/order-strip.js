"use strict";
// The order strip (muse-initiative-spec IN3, R-20261222-49 "the order shows on screen"): one small face for each turn of this round, in the order the
// engine walks it (s.order and s.turnIndex, engine/true-forms.js advance). It only reads. It shows this round and never guesses at the next one,
// because arrivals, summons and a "they move first" opening can all change that.
(function (root, factory) {
  const api = factory(typeof module === "object" && module.exports ? require("./stealth/stealth.js") : root.ConceptCombatStealth); if (typeof module === "object" && module.exports) module.exports = api; else root.ConceptCombatOrderStrip = api;
})(typeof self !== "undefined" ? self : this, function (Stealth) {
  const TEXT = { label: "Turn order", next: "Next: {name}", last: "Then round {n}", done: "{name}: turn taken", now: "{name}: taking their turn", soon: "{name}: still to come" };
  const say = (line, o) => line.replace(/\{(\w+)\}/g, (_, k) => o[k]);
  // A quick fighter with a second beat stands in the order twice, so a place is a turn and not a fighter. The fallen are passed over, as the engine
  // passes them over, and whoever has not arrived yet has no turn to take.
  // A foe the player hasn't found is left out as well, on their own turn too: one who is Concealed, or one lying still who looks fallen (Fairway AP, 2026-12-24).
  const unfound = (a) => a.side !== "player" && !!(Stealth.concealed(a) || a.status?.playingDead);
  function places(s) {
    if (!s || s.outcome) return [];
    return s.order.map((id, i) => ({ id, a: s.actors[id], state: i < s.turnIndex ? "done" : i === s.turnIndex ? "now" : "soon" }))
      .filter(({ a }) => a && !a.defeated && !a.notArrived && !unfound(a)).map(({ id, a, state }) => ({ id, name: a.name, side: a.side === "player" ? "ally" : a.side === "enemy" ? "enemy" : "other", state }));
  }
  function nextLine(s) {
    const soon = places(s).find((p) => p.state === "soon"); return soon ? say(TEXT.next, { name: soon.name }) : say(TEXT.last, { n: s.round + 1 });
  }
  // faceOf(id) answers { src, w, h, box: [left, top, side] }, or null when no picture is ready: the frame then shows the first letter of the name.
  function markup(s, esc, faceOf) {
    const row = places(s); if (!row.length) return "";
    const face = (p) => {
      const f = faceOf(p.id); if (!f) return `<span class="cc-turn-letter">${esc(p.name.slice(0, 1))}</span>`;
      const pc = (n) => `${Math.round(n * 1000) / 10}%`, [l, t, side] = f.box;
      return `<img src="${esc(f.src)}" alt="" style="width:${pc(f.w / side)};height:${pc(f.h / side)};left:${pc(-l / side)};top:${pc(-t / side)}">`;
    };
    return `<span class="cc-turn-label" aria-hidden="true">${TEXT.label}</span><ol aria-label="${TEXT.label}">${row.map((p) => { const line = esc(say(TEXT[p.state], p));
      return `<li><button type="button" class="cc-turn is-${p.side} is-${p.state}" data-turn="${esc(p.id)}" title="${line}" aria-label="${line}"${p.state === "now" ? ' aria-current="step"' : ""}>${face(p)}</button></li>`; }).join("")}</ol><span class="cc-turn-next">${esc(nextLine(s))}</span>`;
  }
  return { TEXT, places, nextLine, markup };
});
