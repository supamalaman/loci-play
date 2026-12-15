"use strict";
// Verb techniques, batch 1 (verb:NODES heal/care/scrap): MEND heals the living,
// TEND raises the downed (once each), SALVAGE strips adjacent corpses for kiln parts.
// Default dials only (dial tuning is a later build — loop:1a17ce1c47e); verbs are universal —
// everyone can try one, no ownership (NODES.md names no ownership rule).
// Costs are charged by the action handlers; these fns validate + execute.
//
//   BODIED                → verbs with executable techniques (the rest mint, but have no body yet — loop:1a17cfb2680)
//   RULES                 → costs + yields (all provisional; Mala tunes)
//   mend(s, a, t)         → { ok, healed, text } | { ok: false, error }
//   tend(s, a, t)         → { ok, text } | { ok: false, error }
//   salvage(s, a, id)     → { ok, corpse, parts, text } | { ok: false, error }
//   finishHaul(s)         → the player side's salvaged parts { common, uncommon, rare }
//   settleHaul(s, account) → { account, lines } with the haul in account.parts; the settle path calls this
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./salvage.js"));
  else root.ConceptCombatVerbTech = factory(root.ConceptCombatSalvage);
})(typeof self !== "undefined" ? self : this, function (Salvage) {
  const TIERS = ["common", "uncommon", "rare"];
  const BODIED = new Set([9, 10, 14]);   // TEND, MEND, SALVAGE: the only executable verbs (loop:1a17cfb2680 batches the rest)
  const RULES = {
    mendAp: 25, mendPhi: 4, mendHeal: 8,       // MEND (verb 10): contact care for the living
    tendAp: 40, tendPhi: 8,                    // TEND (verb 9): raise a downed ally at 1 LF, once each
    salvageAp: 30, haulCap: 10,                // SALVAGE (verb 14): strip an adjacent corpse for kiln parts, at most haulCap a side a battle
    usesPerBattle: 4,                          // D12 (R-20261121-38): MEND, TEND and SALVAGE together, per unit, both sides
    apFloor: 15, mendHealCap: 14,              // I-06 / S2: Field Medic + Gentle Hands share the floor and heal cap
  };
  const has = (a, id) => !!(a && ((a.traits || []).some((t) => (typeof t === "string" ? t : t?.id) === id) || a.traitIds?.includes?.(id)));
  const rank = (a, id) => Math.max(0, a?.perkMods?.ranks?.[id] || a?.perks?.[id] || 0);
  // I-06 / S2: heal and AP from perks + biology. Field Medic +2 LF and −3 AP per rank; Gentle Hands +4 LF and −5 AP; Marrow Bank raises at 25%.
  function mendHealFor(a) {
    return Math.min(RULES.mendHealCap, RULES.mendHeal + 2 * rank(a, "fieldMedicsHabit") + (has(a, "gentleHands") ? 4 : 0));
  }
  function mendApFor(a) {
    return Math.max(RULES.apFloor, RULES.mendAp - 3 * rank(a, "fieldMedicsHabit") - (has(a, "gentleHands") ? 5 : 0));
  }
  function tendApFor(a) {
    return Math.max(RULES.apFloor, RULES.tendAp - 3 * rank(a, "fieldMedicsHabit") - (has(a, "gentleHands") ? 5 : 0));
  }
  function tendPhiFor(a) {
    return Math.max(1, RULES.tendPhi - (has(a, "gentleHands") ? 2 : 0));
  }
  function tendRaiseLf(a, t) {
    if (has(a, "marrowBank")) return Math.max(1, Math.floor((t.maxLF || 1) * 0.25));
    return 1;
  }
  const usesLeft = (a) => Math.max(0, RULES.usesPerBattle - (a?.verbUses || 0));
  const spentText = (a) => usesLeft(a) > 0 ? null : `${a.name} has no MEND, TEND or SALVAGE left: each of you can work on the hurt and the fallen only ${RULES.usesPerBattle} times a battle.`;
  const noteUse = (a) => { a.verbUses = (a.verbUses || 0) + 1; };
  const beside = (s, a, x, y) => Math.max(Math.abs(x - a.x), Math.abs(y - a.y)) <= 1;
  function mend(s, a, t, skipWhole = false) {
    if (!t || t.defeated) return { ok: false, error: "MEND needs a standing ally (the downed need TEND)." };
    if (t.kind === "asset") return { ok: false, error: "MEND is care for the living, not for an investment." };
    if (t.side !== a.side && t.id !== a.id) return { ok: false, error: "MEND is care, not war: allies and self only." };
    if (t.id !== a.id && !beside(s, a, t.x, t.y)) return { ok: false, error: `${t.name} is too far to reach.` };
    const whole = (t.lf ?? 0) >= (t.maxLF ?? 0);
    if (whole && !skipWhole) return { ok: false, error: `${t.name} is already whole.` };
    const heal = mendHealFor(a);
    const healed = whole ? 0 : Math.min(heal, t.maxLF - t.lf);
    t.lf += healed;
    return whole
      ? { ok: true, healed, text: `${a.name} works over ${t.id === a.id ? "their own wounds" : t.name} (already at full LF).` }
      : { ok: true, healed, text: `${a.name} mends ${t.id === a.id ? "their own wounds" : t.name}: +${healed} LF.` };
  }
  function tend(s, a, t) {
    if (!t || !t.defeated) return { ok: false, error: "TEND needs a downed ally (the standing need MEND)." };
    if (t.kind === "asset" || t.escaped || t.notArrived || t.knockedOut || t.summon || t.summonBinding || t.clone || t.dream || t.companion || t.communed) return { ok: false, error: `${t.name} is gone, not down — there is nothing left to tend.` };   // the no-corpse family (conditions.js corpseSweep): never dead, never raised
    if (t.side !== a.side || t.id === a.id) return { ok: false, error: "TEND raises allies — the fallen beside you, not foes." };
    if (!beside(s, a, t.x, t.y)) return { ok: false, error: `${t.name} is too far to reach.` };
    if (t.sacrifice) return { ok: false, error: `${t.name} gave their life on purpose: TEND does not take it back.` };   // a sacrifice stays given (1.3.455 audit)
    if (s.corpseMade?.[t.id] && !(s.corpses || []).some((c) => c.of === t.id)) return { ok: false, error: `${t.name}'s body is gone (salvaged or buried): there is nothing left to tend.` };   // one body pays once (merge check, 1.3.455)
    s.tendRaised ||= {};
    if (s.tendRaised[t.id]) return { ok: false, error: `${t.name} has been raised once already — death keeps the receipt.` };
    s.tendRaised[t.id] = 1;
    const raised = tendRaiseLf(a, t);
    t.defeated = false; t.spent = false; t.lf = raised;
    s.corpses = (s.corpses || []).filter((c) => c.of !== t.id);   // raised: no body left to bury or salvage (conversion.js revive)
    return { ok: true, text: `${a.name} tends ${t.name}, who sits back up at ${raised} LF. No body left behind. Once is mercy; twice is bookkeeping.` };
  }
  // SALVAGE pays kiln parts (R-20261214-01): one pull a body from the salvage store (a carcass keeps the better of two rolls), plus a
  // common part per rank of Salvager's Eye and one for Scavenger's Gut. A side carries home at most haulCap parts a battle.
  const salvageApFor = (a) => Math.max(RULES.apFloor, RULES.salvageAp - 5 * rank(a, "salvagersEye") - (has(a, "scavengersGut") ? 10 : 0));
  const salvageReach = (a) => (has(a, "scavengersGut") ? 2 : 1);
  const salvageExtra = (a) => rank(a, "salvagersEye") + (has(a, "scavengersGut") ? 1 : 0);
  const inSalvageReach = (a, c) => Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y)) <= salvageReach(a);
  const haulOf = (s, side) => s.salvageHaul?.[side] || { common: 0, uncommon: 0, rare: 0 };
  const haulCount = (s, side) => TIERS.reduce((n, t) => n + haulOf(s, side)[t], 0);
  const salvageYield = (s, a) => Math.min(1 + salvageExtra(a), RULES.haulCap - haulCount(s, a.side));   // what the next body brings: the menu and the verb read this one number
  const haulFull = (s, a) => haulCount(s, a.side) >= RULES.haulCap ? `Your side already holds ${RULES.haulCap} salvaged parts, the most it can carry out of one battle.` : null;
  const partsText = (parts) => TIERS.filter((t) => parts[t] > 0).map((t) => `${parts[t]} ${t}`).join(", ") + (TIERS.reduce((n, t) => n + parts[t], 0) === 1 ? " part" : " parts");
  function salvage(s, a, id) {
    const corpses = s.corpses || [];
    const c = id ? corpses.find((x) => x.id === id) : [...corpses].sort((p, q) => (p.id < q.id ? -1 : 1)).find((x) => inSalvageReach(a, x));
    if (!c) return { ok: false, error: "SALVAGE needs a body beside you." };
    if (!inSalvageReach(a, c)) return { ok: false, error: "That body is too far to reach." };
    const full = haulFull(s, a); if (full) return { ok: false, error: full };
    const store = (s.salvageStore ||= Salvage.createStore((Number(s.seed) || 0) ^ 0x5a17));
    Salvage.register(store, { id: c.id, kind: "carcass" });   // a body gives one pull, ever: a second register is refused and the pull below says so
    const got = Salvage.pull(store, { source: c.id, battle: s.round || 0 });
    if (got.error) return { ok: false, error: `${c.name || "The fallen"} has nothing left to strip.` };
    const parts = { common: salvageYield(s, a) - 1, uncommon: 0, rare: 0 };
    parts[got.item.tier] += 1;
    s.corpses = corpses.filter((x) => x.id !== c.id);   // stripped: no burial after (the rite yields to the ledger)
    const haul = { ...haulOf(s, a.side) }; for (const t of TIERS) haul[t] += parts[t];
    s.salvageHaul = { ...(s.salvageHaul || {}), [a.side]: haul };
    return { ok: true, corpse: c.id, parts, text: `${a.name} salvages ${c.name || "the fallen"}: ${partsText(parts)} for the kiln. The body is spent.` };
  }
  const finishHaul = (s) => haulOf(s, "player");
  function settleHaul(s, account) {
    const haul = finishHaul(s); if (!haulCount(s, "player")) return { account, lines: [] };
    const parts = { common: 0, uncommon: 0, rare: 0, ...(account?.parts || {}) }; for (const t of TIERS) parts[t] += haul[t];
    return { account: { ...account, parts }, lines: [`SALVAGE haul: +${partsText(haul)} for the kiln.`] };
  }
  return { BODIED, RULES, mend, tend, salvage, finishHaul, settleHaul, mendHealFor, mendApFor, tendApFor, tendPhiFor, tendRaiseLf, usesLeft, spentText, noteUse, salvageApFor, salvageYield, inSalvageReach, haulFull };
});
