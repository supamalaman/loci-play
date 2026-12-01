"use strict";
// The Chef's Welcome, cast (Chef spec, ready-to-review/claude-chef-hotbuild-spec/specs/CHEF.md sections 3, 3c, 3d, 5a, 12;
// slice W2). The room itself is banquet/banquet.js (W1, W3); this file is the technique's class-runtime sub-module:
//   target  - the guest must pass Banquet.welcomeRefusal (section 5a eligibility, sight and reach, the 3-round cooldown,
//             Hospitality rejected, no room or film open, and R-20261121-34: only a foe the game plays; a player's seat is W5)
//   resolve - the costs are already paid (4 ΦF, 25 AP); stamp the cooldown, record the guest's lean (section 3c, with the
//             content tables), open the room; the host plays out the rest of this turn at the table on the AP he has left
//   aiValue - the AI host (section 3d, section 12 "Welcomes"): he predicts the guest's choice with the same rule. A predicted
//             Accept is worth it when the meal feeds him (LF below 70% or ΦF below 50%, his own meals not spent) or when the
//             guest is reasonable and the meal would win it over; a predicted Reject only when the fight pays despite the debuff
//             (50 AP left after the cast and his Strikes reach 25% of the guest's LF). He never welcomes with his last ΦF.
// Sub-module convention (classes/class-runtime.js): each function returns null/false unless the ability is Welcome.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatChef = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const G = () => (typeof self !== "undefined" ? self : globalThis);
  const reqBanquet = () => require("../banquet/banquet.js"), reqMise = () => require("../mise/mise.js"), reqParley = () => require("../insight/parley.js");   // lazy: load order free
  const Banquet = () => (typeof module === "object" && module.exports ? reqBanquet() : G().ConceptCombatBanquet) || null;
  const Mise = () => (typeof module === "object" && module.exports ? reqMise() : G().ConceptCombatMise) || null;
  const Parley = () => (typeof module === "object" && module.exports ? reqParley() : G().ConceptCombatParley) || null;
  const IDS = new Set(["welcome"]);
  // Section 12's provisional picks, flagged for the sim (section 13).
  const RULES = {
    ai: { hurtBelow: 0.7, lowPhiBelow: 0.5, spareAfter: 3, rejectApLeft: 50, rejectDamageShare: 0.25,
      feedValue: 9, winOverValue: 16 },   // on the AI's damage scale: a meal that feeds him ~ a strong Strike; winning the guest over ~ a kill
  };
  const tables = (H) => (H?.C ? { abilities: H.C.abilities, abilitiesOf: (u) => H.abilitiesOf?.(u) || [] } : null);

  function target(s, a, m, tx, ty, H) {
    const id = m.id || m.ability; if (!IDS.has(id)) return null;
    const B = Banquet(); if (!B) return { ok: false, error: "The table cannot be set." };
    if (tx == null || !H.inside(s, tx, ty)) return { ok: false, error: "Choose a guest: a foe within 3 that you can see." };
    const guest = H.actorAt(s, tx, ty);
    const why = B.welcomeRefusal(s, a, guest, H);
    return why ? { ok: false, error: why } : { ok: true, tiles: [[tx, ty]], targets: [guest.id] };
  }

  function resolve(s, a, inst, H) {
    if (!IDS.has(inst.ability)) return false;
    const B = Banquet(), [tx, ty] = inst.tiles?.[0] || [];
    const guest = tx == null ? null : H.actorAt(s, tx, ty);
    const why = B ? B.welcomeRefusal(s, a, guest, H) : "The table cannot be set.";
    if (why) { H.log(s, { kind: "act", actor: a.id, fizzled: true, text: `Welcome fizzles: ${why}` }); return true; }
    const lean = B.guestLean(s, guest, a, tables(H)).choice;
    B.markWelcome(s, a);
    const r = B.open(s, a, guest, H);
    if (!r.ok) { H.log(s, { kind: "act", actor: a.id, fizzled: true, text: `Welcome fizzles: ${r.reason}` }); return true; }
    s.film.lean = { [guest.id]: lean };
    return true;
  }

  function aiValue(s, a, cand, H) {
    if (!IDS.has(cand.ability)) return null;
    const B = Banquet(); if (!B || !cand.target) return 0;
    const guest = H.actorAt(s, cand.target[0], cand.target[1]);
    if (B.welcomeRefusal(s, a, guest, H)) return 0;
    const cost = H.C?.abilities?.welcome?.cost ?? 4, ap = H.C?.abilities?.welcome?.actionCost ?? 25, R = RULES.ai;
    if ((a.pf || 0) - cost < R.spareAfter) return 0;   // never starves: keeps 3 ΦF after the cast
    const lean = B.guestLean(s, guest, a, tables(H));
    if (lean.choice === "accept") {
      const book = s.chef?.[a.id], fedLeft = (book?.hostFed || 0) < B.RULES.hostFedCap;
      const hungry = fedLeft && (a.lf < a.maxLF * R.hurtBelow || (a.maxPF && (a.pf || 0) < a.maxPF * R.lowPhiBelow));
      const winsOver = !!Parley()?.reasonable?.(s, guest) && lean.surrenders === 1;
      return (hungry ? R.feedValue : 0) + (winsOver ? R.winOverValue : 0);
    }
    const left = (a.tempo || 0) - ap;
    if (left < R.rejectApLeft) return 0;
    const strikeAp = s.rules?.actionCosts?.strike || 25, potency = (s.rules?.strike?.potency || 0) + (Mise()?.strikeBonus ? Mise().strikeBonus(s, a) : 0);
    const raw = Math.floor(left / strikeAp) * potency;
    return raw >= guest.lf * R.rejectDamageShare ? raw : 0;   // he never seats a foe he cannot beat
  }

  return { RULES, IDS, target, resolve, aiValue };
});
