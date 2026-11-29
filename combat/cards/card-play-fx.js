// Battle Cards C7c (Fretboard BD, 2026-11-23; Mala: "when a card is played it should have an animation on the screen where we see the card art", R-20261123-46):
// a played card rises over the arena showing its art, holds, and fades. Its own file (CONVENTIONS C10); ui.js has one mount line in act().
//
//   cuesFor(E, s, entries, viewerId, UI) -> [{ kind: "art"|"back"|"plain", src?, name, caption }]   pure: what this viewer may see for the new log entries
//   play(doc, host, cues, { motion })    draws the cues one after another inside `host` (the .cc-arena); motion false shows each card still, without movement
//
// Who sees what is the cards awareness rule (CARDS.md section 18), read through the engine's own `cards.logFor`: the owner and the owner's side see the card's
// art; an aware foe who perceived the play sees it when the log names the card for them, and the card back when it does not (a set placed face-down); an
// unaware viewer, or one who did not perceive it, gets no cue at all, so the animation never tells them more than their log line does.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./cards.js"), require("./card-art.js"));
  else root.ConceptCombatCardPlayFx = factory(root.ConceptCombatCards, root.ConceptCombatCardArt);
})(typeof self !== "undefined" ? self : this, function (Cards, CA) {
  const ART_BASE = "combat/cards/";
  const HOLD_MS = 1500, STILL_MS = 1200;   // a moving card: rise, hold, fade inside HOLD_MS; a still one (reduced motion) just shows for STILL_MS
  const firstSentence = (t) => String(t || "").split(/\.\s/)[0].replace(/\.$/, "");
  function cuesFor(E, s, entries, viewerId, UI) {
    const out = [];
    if (!E?.cards?.logFor || !s) return out;
    for (const e of entries || []) {
      if (e?.kind !== "cardPlay") continue;
      const v = E.cards.logFor(s, e, viewerId);
      if (!v) continue;   // unaware, or did not perceive it: no cue (the log line they read is the generic one)
      const caption = firstSentence(v.text);
      if (!v.id) { out.push(CA?.back ? { kind: "back", src: ART_BASE + CA.back, name: "", caption } : { kind: "plain", name: "", caption }); continue; }
      const card = Cards?.byId?.(v.id), A = card && UI?.art ? UI.art(card) : null;
      out.push(A ? { kind: "art", src: ART_BASE + A.src, name: card.name, caption } : { kind: "plain", name: card?.name || "", caption });
    }
    return out;
  }
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function play(doc, host, cues, { motion = true } = {}) {
    if (!doc || !host || !cues?.length) return 0;
    const queue = (host.__cardPlayQueue ||= []);
    queue.push(...cues);
    if (host.__cardPlayBusy) return queue.length;
    const next = () => {
      const cue = queue.shift();
      if (!cue) { host.__cardPlayBusy = false; return; }
      host.__cardPlayBusy = true;
      const el = doc.createElement("div");
      el.className = `cc-cardplay is-${cue.kind}${motion ? "" : " is-still"}`;
      el.setAttribute("role", "status");
      el.innerHTML = (cue.src ? `<img src="${esc(cue.src)}" alt="" draggable="false">` : `<span class="cc-cardplay-plain">${esc(cue.name || "A card")}</span>`)
        + `<span class="cc-cardplay-caption">${esc(cue.caption)}</span>`;
      host.appendChild(el);
      setTimeout(() => { el.remove(); next(); }, motion ? HOLD_MS : STILL_MS);
    };
    next();
    return queue.length + 1;
  }
  return { cuesFor, play, HOLD_MS, STILL_MS };
});
