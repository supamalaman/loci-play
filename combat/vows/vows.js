"use strict";
// Vows (Mala, 2026-10-08): "Right now we mostly use AP as a currency for efficacy in techniques, but maybe to modify
// conditions we should have drop down menus that give options for vows and restrictions. Lets start with Auras and
// Dreams, but I'd really like more dials on techniques as well."
//
// A vow = one BOON bought with up to two RESTRICTIONS. Each boon has a price; each restriction is worth something; the
// restrictions must cover the price. Restrictions hold while the thing you swore on lasts (the aura, the dream), except
// one-off costs (paid at once) and Burned Bridge (the rest of the battle). Sworn restrictions are enforced: the engine
// refuses actions that would break them. Being FORCED to break one (knocked off a Rooted spot) breaks the vow: the boon
// ends and you lose 25 AP.
//
//   options(target)                       → { boons, restrictions } for the dropdowns ("aura" | "dream" | "imbue"; techniques next)
//   validate(target, vow)                 → reason | null          vow = { boon, restrictions: [ids] }
//   swear(s, a, target, vow, H)           applies one-off costs, records the vow, returns the boon's effect for the caller
//   refuses(s, a, kind, ability?)         → reason | null   kind: "move" | "guard" | "ability"
//   turnStart(s, a, H)                    ends vows whose source ended; Spent Tomorrow; Rooted breach check
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatVows = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const BOONS = {
    widerRing:   { for: ["aura"], name: "Wider Ring", price: 1, text: "The aura reaches 1 tile farther (radius 3).", effect: { radiusAdd: 1 } },
    slowBurn:    { for: ["aura"], name: "Slow Burn", price: 1, text: "The aura drains 5 a turn instead of 10.", effect: { drain: 5 } },
    intensify:   { for: ["aura", "imbue"], name: "Intensify", price: 2, text: "The aura's effect is 50% stronger.", effect: { power: 1.5 } },
    secondPulse: { for: ["imbue"], name: "Second Pulse", price: 3, text: "The imbued dream holds one more turn: two field-wide pulses before it ends.", effect: { pulses: 2 } },
    steadyDream: { for: ["dream"], name: "Steady Dream", price: 2, text: "The dream drains 10 less each turn: it holds longer.", effect: { drainLess: 10 } },
    earlyDream:  { for: ["dream"], name: "Early Dream", price: 3, text: "Open the dream with 25 less ultimate charge than it would need.", effect: { openLess: 25 } },
    // The Actor's three (Mala, 2026-10-16; docs/actor-respec-rulings.md): sworn on the audition, read while the part plays.
    stayInCharacter: { for: ["role"], name: "Stay in Character", price: 1, text: "The run holds one turn longer.", effect: { rolePlus: 1 } },
    stealTheScene:   { for: ["role"], name: "Steal the Scene", price: 2, text: "The Look lands 15% more often and Typecast counts one stack higher.", effect: { lookBonus: 0.15, typecastPlus: 1 } },
    showMustGoOn:    { for: ["role"], name: "The Show Must Go On", price: 2, text: "Each turn the part plays opens behind a 4-LF ward: perform through the pain.", effect: { roleWard: 4 } },
    // Technique stances (Muse-2, 2026-10-21): sworn as their own free action, read on every cast until the end of the
    // next turn. The "dials on techniques" Mala asked for when vows were built.
    farShot:      { for: ["technique"], name: "Far Shot", price: 1, text: "Your techniques reach 1 farther until the end of your next turn.", effect: { rangeAdd: 1, stanceTurns: 1 } },
    vowOfTheRing: { for: ["technique"], name: "Vow of the Ring", price: 2, text: "Your technique shoves carry 1 tile farther until the end of your next turn: the ring itself pushes with you.", effect: { shoveAdd: 1, stanceTurns: 1 } },
    dustToSoil:   { for: ["technique"], name: "Dust to Soil", price: 1, text: "Until the end of your next turn, Place Fill can make soil from dust in the air when your earth stock is empty.", effect: { dustToSoil: true, stanceTurns: 1 } },
    heavyHands:   { for: ["technique"], name: "Heavy Hands", price: 1, text: "Your techniques hit +2 potency until the end of your next turn.", effect: { potencyAdd: 2, stanceTurns: 1 } },
    piercingOath: { for: ["technique"], name: "Piercing Oath", price: 2, text: "Your techniques gain piercing until the end of your next turn.", effect: { piercing: true, stanceTurns: 1 } },
    // Instantaneous Regeneration IR2 (R-20261122-82, R-20261123-02): the one vow a player can poison with. Taking it costs Fame and
    // Talk for the battle (account/fame.js "dirty", insight/parley.js persuasion); the poison def is content.js rules.taint.
    taintedBlade: { for: ["technique"], name: "Tainted Blade", price: 1, text: "Until the end of your next turn, your techniques that draw blood also poison their target (never a dream monster: the undead and every other dream monster are immune to poison): Tainted, 2 LF a turn for 2 turns (a poison of another kind already there is kept instead, and lasts at least 2 more turns). Fighting dirty costs Fame, and your words carry less for the rest of the battle.", effect: { taint: true, stanceTurns: 1 } },
    dazingBlow:   { for: ["technique"], name: "Dazing Blow", price: 2, text: "Your first qualifying hit attempts 30 AP of Stun. Requires Restrained Force; Inspiration cannot replace this price.", effect: { stunAttempt: 30, stanceTurns: 1 }, requires: "restrainedForce" },
    neverPour: { for: ["technique"], name: "Never Pour", price: 1, text: "The plain cup: +2 potency on the first technique that draws your rite ink this battle.", effect: { plainCup: 2 }, binding: "noTea" },
    fullObservance: { for: ["technique"], name: "Full Observance", price: 1, text: "A rite whose last step is tea gains 1 charge while you keep this vow.", effect: { observanceCharge: 1 }, binding: "sealTea" },
    // Charity IV2 (claude-the-investor-spec): read by classes/charity.js. Only someone who holds Charity can swear them (needsConcept).
    anonymousBenefactor: { for: ["technique"], name: "Anonymous Benefactor", price: 1, text: "Directed Giving reaches 6 tiles instead of 4 while you keep this vow.", effect: { giftRange: 6 }, binding: "noParley", needsConcept: "charity" },
    giveUntilItMatters: { for: ["technique"], name: "Give Until It Matters", price: 1, text: "Helping Hand can give up to 10 Life Force instead of 6. You still pay every point.", effect: { handCap: 10 }, binding: "noGuard", needsConcept: "charity" },
    // Rama's word (Mala, 2026-10-24; docs/rama-build.md): sworn once a battle by a character who keeps one (swearsWord), and it
    // holds the whole battle. Forced to break it, he loses the boon, the usual AP and every point of ultimate charge.
    steadyAim:    { for: ["word"], name: "Steady Aim", price: 1, text: "Your techniques reach 1 farther for the whole battle.", effect: { rangeAdd: 1 } },
    dharmasBow:   { for: ["word"], name: "Dharma's Bow", price: 2, text: "Your techniques hit +3 potency for the whole battle.", effect: { potencyAdd: 3 } },
    // Widening vows WV1 (claude-widening-vows-spec, R-20261129-06/07): one generic cast option, not a stance, so it never takes the one-vow slot.
    // It reads the technique's own `widen` record (applyWiden below); the price is paid in ΦF on that cast (priceKind "pf"), never by a restriction.
    broadReading: { for: ["cast"], name: "Broad Reading", priceKind: "pf", price: 0, text: "Cast a technique whose target or setup is missing, read broadly: its declared substitute stands in, for more ΦF and less power.", effect: { widen: true } },
    ramasName:    { for: ["word"], name: "Rama's Name", price: 3, text: "Your techniques reach 1 farther and hit +3 potency for the whole battle.", effect: { rangeAdd: 1, potencyAdd: 3 } },
    // The Investor IV1: Compound Interest vows (INVESTOR-DESIGN §COMPOUND INTEREST VOWS; T32).
    theLongHold: { for: ["investment"], name: "The Long Hold", price: 1, text: "Seed Capital begins at 5 capital; you may not spend capital until three accruals pass.", effect: { longHoldStart: 5 }, binding: "holdUntilMature" },
    marginOfSafety: { for: ["investment"], name: "Margin of Safety", price: 2, text: "The ledger has 20 LF; Seed Capital costs 2 more ΦF and places at range 1.", effect: { marginLf: 20, seedCostAdd: 2, seedRange: 1 } },
  };
  const RESTRICTIONS = {
    noTea:   { name: "Swear off ceremony", worth: 1, text: "Banking a tea step breaks this vow. It lasts for the battle.", lasts: "battle", boundOnly: true },
    sealTea: { name: "Always seal", worth: 1, text: "Seal each tea step you bank before battle ends. Losing unsealed tea breaks this vow.", lasts: "battle", boundOnly: true },
    holdUntilMature: { name: "Hold until mature", worth: 1, text: "Voluntary capital expenditure is forbidden until three accrual opportunities have elapsed.", lasts: "battle", boundOnly: true },
    noParley: { name: "No thanks asked", worth: 1, text: "Starting a Talk breaks this vow. It lasts for the battle.", lasts: "battle", boundOnly: true },
    noGuard:  { name: "Open hands", worth: 1, text: "Guarding breaks this vow. It lasts for the battle.", lasts: "battle", boundOnly: true },
    rooted:        { name: "Rooted", worth: 2, text: "You can't move, jump or climb while it lasts. Being forced off your spot breaks the vow.", lasts: "while" },
    singleMind:    { name: "Single Mind", worth: 1, text: "Only techniques of your primary concept while it lasts.", lasts: "while" },
    openGuard:     { name: "Open Guard", worth: 1, text: "You can't Guard while it lasts.", lasts: "while" },
    bloodPrice:    { name: "Blood Price", worth: 1, text: "Pay 15% of your max LF now.", lasts: "once" },
    spentTomorrow: { name: "Spent Tomorrow", worth: 1, text: "Your next turn starts with 30 fewer AP.", lasts: "once" },
    burnedBridge:  { name: "Burned Bridge", worth: 2, text: "No ultimate techniques for the rest of this battle.", lasts: "battle" },
    restrainedForce: { name: "Restrained Force", worth: 2, text: "Deal 40% attack potency while this oath lasts. Technique stances only.", lasts: "while", techniqueOnly: true },
  };
  const MAX_RESTRICTIONS = 2, BREACH_AP = 25;

  const mayHold = (b, a) => !b.needsConcept || (!!a && (a.primary === b.needsConcept || a.secondary === b.needsConcept));   // a concept's own vows are offered only to its holder
  const options = (target, a = null) => ({
    boons: Object.entries(BOONS).filter(([, b]) => b.for.includes(target) && mayHold(b, a)).map(([id, b]) => ({ id, ...b })),
    restrictions: Object.entries(RESTRICTIONS).filter(([, r]) => !r.boundOnly && (target === "technique" || !r.techniqueOnly)).map(([id, r]) => ({ id, ...r })),
  });
  const restrictionsOf = (vow) => {
    const binding = BOONS[vow?.boon]?.binding;
    return binding ? [binding] : (vow?.restrictions || []).filter(Boolean);
  };
  const worth = (ids) => (ids || []).reduce((n, id) => n + (RESTRICTIONS[id]?.worth || 0), 0);
  // Inspiration (Mala, 2026-10-12): a vow's price can be paid in Inspiration instead of taking a restriction, one point
  // of price per point spent (rules.inspiration.vowPoint). Whole points, no debt, nothing back for overpaying.
  // vow.inspiration = points offered; `a` is the one swearing, R = s.rules.inspiration.
  const paid = (vow, R) => Math.max(0, Math.floor(vow?.inspiration || 0)) * (R?.vowPoint ?? 1);
  function validate(target, vow, a = null, R = null, S = null) {
    if (!vow || !vow.boon) return null;   // no vow is always fine
    const b = BOONS[vow.boon];
    if (!b || !b.for.includes(target)) return "That boon can't be sworn on this.";
    if (a && !mayHold(b, a)) return `${b.name} is sworn by someone who holds Charity.`;
    const price = Math.max(1, b.price - (S?.dreamSpace ? 1 : 0));   // dreams ease oaths (Muse-2: the dream seam)
    const rs = (vow.restrictions || []).filter(Boolean);
    if (rs.length > MAX_RESTRICTIONS) return `At most ${MAX_RESTRICTIONS} restrictions.`;
    if (new Set(rs).size !== rs.length) return "Each restriction can be sworn once.";
    if (rs.some((id) => !RESTRICTIONS[id] || RESTRICTIONS[id].boundOnly)) return "Unknown restriction.";
    if (rs.some((id) => RESTRICTIONS[id].techniqueOnly && target !== "technique")) return `${RESTRICTIONS[rs.find((id) => RESTRICTIONS[id].techniqueOnly)].name} can only be sworn on a technique stance.`;
    if (b.binding && (rs.length || vow.inspiration)) return `${b.name} requires its own restriction as payment.`;
    const binding = restrictionsOf(vow);
    const n = Math.max(0, Math.floor(vow.inspiration || 0));
    if (b.requires && !rs.includes(b.requires)) return `${b.name} requires ${RESTRICTIONS[b.requires].name}; Inspiration cannot replace this price.`;
    if (b.requires && n) return `${b.name} requires ${RESTRICTIONS[b.requires].name}; Inspiration cannot replace this price.`;
    if (n && !R) return "Inspiration cannot pay for this.";
    if (n > (a?.inspiration || 0)) return `That takes ${n} Inspiration; you have ${a?.inspiration || 0}.`;
    if (n && paid({ inspiration: n - 1 }, R) + worth(rs) >= price) return `${b.name} costs ${price}: that is more Inspiration than it needs.}`;
    if (worth(binding) + paid(vow, R) < price) return n ? `${b.name} costs ${price}; your restrictions and Inspiration cover ${worth(binding) + paid(vow, R)}.` : `${b.name} costs ${price}; your restrictions are worth ${worth(binding)}.`;
    return null;
  }

  // Crossings V1: Orders hears a vow (respect deeds). Lazy, as the engine parts load it.
  const Orders = () => { try { return (typeof module === "object" && module.exports ? require("../spirit/orders.js") : globalThis.ConceptCombatOrders) || null; } catch { return null; } };
  function swear(s, a, target, vow, H) {
    if (!vow?.boon) return null;
    const b = BOONS[vow.boon], rs = restrictionsOf(vow);
    a.vows ||= [];
    (s.declarations ||= []).push({ actor: a.id, on: target, boon: vow.boon, round: s.round, consent: !!vow.consent });
    if (b?.effect?.taint) { a.foughtDirty = true; if (a.side === "player") H?.Rep?.noteDeed?.(s, "dirty", { actor: a, why: `${a.name} swore the Tainted Blade.` }); }   // IR2: lasts the battle, whether or not the stance does (parley.js persuasion reads it)   // W4.4: the declaration ledger (Collective Promise reads this; W4.6: AI declarations consent)
    a.vows.push({ on: target, boon: vow.boon, consent: !!vow.consent, restrictions: rs.filter((id) => RESTRICTIONS[id].lasts === "while" || RESTRICTIONS[id].lasts === "battle"), at: [a.x, a.y], round: s.round,
      ...(target === "technique" && !b.binding ? { untilTurn: a.ownerTurns + (b.effect.stanceTurns ?? 1) } : {}) });
    { const v = a.vows[a.vows.length - 1]; if (v.restrictions.length) Orders()?.onVow(s, a.id, "swear", v); }   // V1: a lasting restriction, sworn in front of the side
    for (const id of rs) {
      if (id === "bloodPrice") { const pay = Math.round(a.maxLF * 0.15); a.lf = Math.max(1, a.lf - pay); }
      if (id === "spentTomorrow") a.vowApTax = (a.vowApTax || 0) + 30;
      if (id === "burnedBridge") a.burnedBridge = true;
    }
    const n = Math.max(0, Math.floor(vow.inspiration || 0)); if (n) a.inspiration = Math.max(0, (a.inspiration || 0) - n);
    const bound = rs.length ? `bound by ${rs.map((id) => RESTRICTIONS[id].name).join(" and ")}` : "bound by nothing";
    H.log(s, { kind: "vow", actor: a.id, boon: vow.boon, inspiration: n, text: `${a.name} swears a vow: ${b.name}, ${bound}${n ? `, paid with ${n} Inspiration (${a.inspiration} left)` : ""}.`,
      why: [b.text, ...rs.map((id) => `${RESTRICTIONS[id].name}: ${RESTRICTIONS[id].text}`), ...(n ? [`Inspiration pays ${n} of the price in place of a restriction.`] : [])] });
    return b.effect;
  }

  const sourceLasts = (s, a, v) => v.on === "aura" ? !!a.aura && !a.aura.imbued
    : v.on === "imbue" ? !!a.aura?.imbued
    : v.on === "dream" ? s.dreamSpace?.owner === a.id
    : v.on === "technique" ? !!BOONS[v.boon]?.binding || (v.untilTurn ?? -1) >= a.ownerTurns
    : v.on === "role" ? !!a.role
    : v.on === "word" || v.on === "investment" ? true : false;   // a word / Investor investment vow holds until it is broken
  const live = (s, a) => (a.vows || []).filter((v) => sourceLasts(s, a, v));
  const holds = (s, a, id) => live(s, a).some((v) => v.restrictions.includes(id));
  // Merged technique-stance boons, for manifest: ranges and potencies add across stances, piercing needs one oath.
  // Dazing Blow stays out: its price is a harmful-payload factor and a post-hit stun attempt, not an additive bonus.
  const techBoon = (s, a) => {
    const stances = live(s, a).filter((v) => ((v.on === "technique" && !BOONS[v.boon]?.binding && v.boon !== "dazingBlow" && !BOONS[v.boon]?.effect?.taint) || v.on === "word"));   // Dazing Blow and Tainted Blade add nothing to a cast's numbers: both are post-hit riders (tryDazing, tryTaint)
    if (!stances.length) return null;
    const out = { rangeAdd: 0, potencyAdd: 0, shoveAdd: 0, piercing: false, names: [] };
    for (const v of stances) { const e = BOONS[v.boon]?.effect || {}; out.rangeAdd += e.rangeAdd || 0; out.potencyAdd += e.potencyAdd || 0; out.shoveAdd += e.shoveAdd || 0; out.piercing ||= !!e.piercing; out.names.push(BOONS[v.boon]?.name || v.boon); }
    return out;
  };

  function refuses(s, a, kind, ability = null) {
    if (!a) return null;
    if (kind === "teaStepBanked" && holds(s, a, "noTea")) return "Banking tea breaks Never Pour.";
    if (kind === "teaStepAbandoned" && live(s, a).some((v) => v.teaPending)) return "Abandoning unsealed tea breaks Full Observance.";
    if (kind === "parley" && holds(s, a, "noParley")) return "Starting a Talk breaks Anonymous Benefactor.";
    if (kind === "guard" && holds(s, a, "noGuard")) return "Guarding breaks Give Until It Matters.";
    if (kind === "move" && holds(s, a, "rooted")) return "You swore Rooted: you can't move while the vow lasts.";
    if (kind === "guard" && holds(s, a, "openGuard")) return "You swore Open Guard: no Guard while the vow lasts.";
    if (kind === "ability" && ability) {
      if (a.burnedBridge && ability.tier === "ultimate") return "You swore Burned Bridge: no ultimates this battle.";
      if (holds(s, a, "singleMind") && !(ability.concepts || []).includes(a.primary)) return "You swore Single Mind: only techniques of your primary concept.";
    }
    return null;
  }

  // Stunning Restraint (SR1): a live Restrained Force vow weakens the swearer's own harmful output.
  // The factor applies once per hit: commit-time paths (manifest, Strike) stamp inst.restrained, and the
  // resolution paths (strikeTarget, hit) skip stamped instances and only price unstamped ones live.
  const restrainedLive = (s, a) => !!(a && live(s, a).some((v) => (v.restrictions || []).includes("restrainedForce")));
  const restraintMul = (s, a) => (restrainedLive(s, a) ? 0.4 : 1);
  const restrainPotency = (p) => Math.max(1, Math.round(p * 0.4));
  const dazingQualifies = (inst) => {
    if (!inst || inst.card) return false;
    if (inst.ability === "strike") return true;   // ordinary Strike: contact, single, direct
    if (inst.effect !== "damage" || inst.target !== "enemy") return false;
    if (inst.area && inst.area.shape !== "single") return false;
    if (inst.delivery === "field") return false;   // fields pulse; only aimed single-target techniques qualify
    return true;
  };
  // Returns the stun points to apply (30) or 0. Marks the origin spent before calling: resistance still spends it.
  function tryDazing(s, src, tgt, inst, dealt, H) {
    if (!src || src.defeated || !tgt || tgt.defeated || tgt.wild) return 0;
    if (!(dealt >= 1)) return 0;   // misses and zero-LF/fully absorbed hits do not spend the rider
    if (!tgt || tgt.side === src.side || tgt.side === "bystander" || src.side === "bystander" || tgt.companion?.key === "kaipo") return 0;
    if (tgt.side === "civilian" && !((H && H.preHitHostile) || []).includes(src.side)) return 0;   // Stunning Restraint: actual hostility at impact, not side !== side — hit marking runs before the rider, so the mark from THIS hit does not count (spec contact row)
    if (tgt.truce && tgt.truce.side === src.side && tgt.truce.until >= s.round) return 0;   // a live mediator truce toward the striker's side never triggers the rider either
    if ((tgt.truceWith === src.id && tgt.truceUntil >= s.round) || (src.truceWith === tgt.id && src.truceUntil >= s.round)) return 0;   // nor the observe-effect pair truce (Befriend, oil buy-out: truceWith/truceUntil), the same pair test as states.js truce()
    if (src.dazingSpent) return 0;   // one attempt per origin per battle; no reset on expiry, breach or toggle
    if (!live(s, src).some((v) => v.boon === "dazingBlow" && v.on === "technique")) return 0;
    if (!dazingQualifies(inst)) return 0;
    src.dazingSpent = true;
    if (H && H.log) H.log(s, { kind: "vow", actor: src.id, target: tgt.id, text: `${src.name}'s restraint breaks into violence: Dazing Blow attempts to stun ${tgt.name} (30 AP).`, why: ["One Dazing Blow attempt per oath; resistance still spends it."] });
    return 30;
  }

  // IR2 Tainted Blade: a live stance poisons the target of each of the swearer's techniques that takes LF from a hostile.
  // Returns the poison def for applyPoison (damage.js hit), or null. A plain Strike is not a technique; cards are not either.
  function tryTaint(s, src, tgt, inst, dealt, H) {
    if (!src || src.defeated || !tgt || tgt.defeated || !(dealt >= 1)) return null;
    if (!inst || inst.card || !inst.ability || inst.ability === "strike" || inst.effect === "strike") return null;
    if (tgt.side === src.side || tgt.side === "bystander" || src.side === "bystander") return null;
    if (tgt.side === "civilian" && !((H && H.preHitHostile) || []).includes(src.side)) return null;
    if (!live(s, src).some((v) => v.on === "technique" && BOONS[v.boon]?.effect?.taint)) return null;
    return s.rules?.taint ? { poison: s.rules.taint } : null;
  }

  function vowForKind(s, a, kind, ability) {
    if (kind === "teaStepBanked") return live(s, a).find((v) => v.restrictions.includes("noTea"));
    if (kind === "teaStepAbandoned") return live(s, a).find((v) => v.teaPending);
    if (kind === "parley") return live(s, a).find((v) => v.restrictions.includes("noParley")) || null;
    if (kind === "move") return live(s, a).find((v) => v.restrictions.includes("rooted")) || null;
    if (kind === "guard") return live(s, a).find((v) => v.restrictions.includes("openGuard") || v.restrictions.includes("noGuard")) || null;
    if (kind === "ability" && ability) {
      if (a.burnedBridge && ability.tier === "ultimate") return live(s, a).find((x) => x.restrictions.includes("burnedBridge")) || null;
      if (holds(s, a, "singleMind") && !(ability.concepts || []).includes(a.primary)) return live(s, a).find((x) => x.restrictions.includes("singleMind")) || null;
    }
    return null;
  }

  function confirmLine(v) {
    if (!v) return "";
    const name = BOONS[v.boon]?.name || "vow";
    return `This breaks your ${name}: lose ${BREACH_AP} AP${v.on === "word" ? " and all ultimate charge" : ""}. Are you sure?`;
  }

  function applyBreach(s, a, v, H, elected = false, cause = "was forced off the Rooted spot") {
    v.broken = true; a.tempo = Math.max(0, a.tempo - BREACH_AP);
    Orders()?.onVow(s, a.id, "broken", v);   // V1: forced or chosen, the side saw the word break
    if (v.on === "word") a.ultimateCharge = 0;
    if (v.on === "aura" || v.on === "imbue") { if (a.aura) { delete a.aura.radiusAdd; delete a.aura.drain; delete a.aura.power; delete a.aura.powerWhile; delete a.aura.rechargeMul; } }
    if (v.on === "dream" && s.dreamSpace && v.drainBefore != null) s.dreamSpace.drain = v.drainBefore;
    if (v.restrictions.includes("burnedBridge")) a.burnedBridge = false;
    const vowName = BOONS[v.boon]?.name || "vow";
    const price = `${a.name} loses ${BREACH_AP} AP${v.on === "word" ? " and all ultimate charge (a broken word)" : ""}`;
    const cardPrice = `Lose ${BREACH_AP} AP${v.on === "word" ? " and all ultimate charge" : ""}`;
    H.log(s, { kind: "vow", actor: a.id, breach: true, vow: vowName, price: cardPrice, elected: !!elected, text: elected
      ? `${a.name} breaks ${vowName}: the vow ends and ${price}.`
      : `${a.name} ${cause}: the vow breaks. ${vowName} ends and ${price}.` });
  }

  function recordBreach(s, a, v, H, elected, cause) {
    applyBreach(s, a, v, H, elected, cause);
    (s.vowsBroken ||= []).push({ actor: a.id, round: v.round, consent: !!v.consent });
    a.vows = a.vows.filter((x) => x !== v);
  }

  function gate(s, a, kind, ability, act, H) {
    const reason = refuses(s, a, kind, ability);
    if (!reason) return null;
    const v = vowForKind(s, a, kind, ability);
    if (a.side === "player" && v) s.vowConfirm = confirmLine(v);
    else if (a.side === "player" && kind === "ability" && a.burnedBridge && ability?.tier === "ultimate") s.vowConfirm = `This breaks your Burned Bridge: lose ${BREACH_AP} AP. Are you sure?`;
    if (!act?.breakVow || a.side !== "player") return reason;
    if (v && H?.log) {
      recordBreach(s, a, v, H, true);
      return null;
    }
    if (kind === "ability" && a.burnedBridge && ability?.tier === "ultimate" && H?.log) {
      a.burnedBridge = false;
      a.tempo = Math.max(0, a.tempo - BREACH_AP);
      Orders()?.onVow(s, a.id, "broken", (a.burnedBridgeWitness ||= {}));   // V1: Burned Bridge outlives the vow it was sworn with; breaking it later is still a broken word
      H.log(s, { kind: "vow", actor: a.id, breach: true, vow: "Burned Bridge", price: `Lose ${BREACH_AP} AP`, elected: true, text: `${a.name} breaks Burned Bridge: the restriction ends and ${a.name} loses ${BREACH_AP} AP.` });
      return null;
    }
    return reason;
  }

  function riteEvent(s, a, event, H, detail) {
    const v = live(s, a).find((x) => x.restrictions.includes("sealTea"));
    if (!v) return 0;
    if (event === "teaStepBanked") v.teaPending = true;
    if (event === "teaStepAbandoned" && v.teaPending) recordBreach(s, a, v, H, false, detail);
    if (event === "teaRiteSealed") {
      delete v.teaPending;
      return detail ? BOONS[v.boon].effect.observanceCharge : 0;
    }
    return 0;
  }

  function finishTeaVows(s, H) {
    for (const a of Object.values(s.actors)) {
      if (a.vows?.some((v) => v.teaPending)) riteEvent(s, a, "teaStepAbandoned", H, "left tea unsealed when battle ended");
    }
  }

  function applyPlainCup(s, a, m) {
    if (!a.riteAugment?.checked?.[m.ability] || a.riteAugment.charges <= 0 || !plainCupReady(s, a)) return;
    const bonus = BOONS.neverPour.effect.plainCup;
    m.potency += bonus;
    m.plainCup = bonus;
    m.notes.push(`Never Pour (the plain cup): +${bonus} potency.`);
  }

  function plainCupReady(s, a) {
    return !s.plainCupSpent?.[a.id] && live(s, a).some((v) => v.boon === "neverPour");
  }

  function turnStart(s, a, H) {
    if (a.vowApTax) {
      const lost = Math.min(a.tempo, a.vowApTax); a.tempo -= lost; a.vowApTax = 0;
      H.log(s, { kind: "vow", actor: a.id, text: `Spent Tomorrow: ${a.name} starts the turn ${lost} AP short.` });
    }
    if (!a.vows?.length) return;
    for (const v of live(s, a)) if (v.restrictions.includes("rooted") && (a.x !== v.at[0] || a.y !== v.at[1])) {
      applyBreach(s, a, v, H, false);
    }
    const kept = [];
    for (const v of a.vows) {   // kept and broken vows certify here (W6.1, W4.4); battle end reads these plus the live records
      if (!v.broken && v.restrictions.length && !sourceLasts(s, a, v)) Orders()?.onVow(s, a.id, "kept", v);   // V1: a lasting restriction kept to its natural end, on any side (a statement of its own: the if/else below certifies)
      if (v.broken) (s.vowsBroken ||= []).push({ actor: a.id, round: v.round, consent: !!v.consent });
      else if (!sourceLasts(s, a, v) && a.side === "player") { kept.push(v); (s.vowsKept ||= []).push({ actor: a.id, round: v.round, consent: !!v.consent }); }   // round: when it was sworn (the stipend reads it)
    }
    if (kept.length) H.log(s, { kind: "vow", actor: a.id, text: `${a.name} kept the vow${kept.length === 1 ? "" : "s"}: a discovery earned.` });
    a.vows = a.vows.filter((v) => !v.broken && sourceLasts(s, a, v));
  }

  // Widening vows WV1: a cast read broadly (act.widen). The record is the technique's own `widen` field:
  //   { from, to, pfAdd = 2, potencyMul = 0.6, effect?, idle, text }   (spec Part A; defaults are R-20261129-17's starting dials)
  // applyWiden(m, def) marks the manifest: cost + pfAdd, potency x potencyMul, m.widened = the record (with its defaults filled), and the
  // substitute effect when the record names one. A technique with no record is refused (m.widenRefused): there is nothing to read broadly.
  // Whether the plain cast is idle (the only time the option is legal) is the engine's call (actions-technique.js widenIdle).
  const WIDEN_PF = 2, WIDEN_MUL = 0.6;
  const widenOf = (def) => (def?.widen ? { pfAdd: WIDEN_PF, potencyMul: WIDEN_MUL, ...def.widen } : null);
  function applyWiden(m, def) {
    const w = widenOf(def);
    if (!w) { m.widenRefused = `${m.name} has no broad reading.`; return m; }
    m.widened = w;
    m.cost += w.pfAdd;
    if (m.potency > 0) m.potency *= w.potencyMul;
    if (w.effect) m.effect = w.effect;
    m.notes?.push(`${BOONS.broadReading.name}: ${w.to} for ${w.from}, +${w.pfAdd} ΦF${m.potency > 0 ? `, ${Math.round(w.potencyMul * 100)}% power` : ""}.`);
    return m;
  }
  const widenLine = (a, m) => `${a.name} reads ${m.name} broadly: ${m.widened.to} for ${m.widened.from}, +${m.widened.pfAdd} ΦF.`;
  // Margin of Safety, sworn on this cast or still held: Seed Capital costs more and is planted closer (engine.js manifest,
  // so the menu, the lit tiles and the price all agree).
  function applyInvestment(s, a, m, vow) {
    if (m.ability !== "seedCapital") return;
    const held = [vow, ...live(s, a)].find((v) => BOONS[v?.boon]?.effect?.seedRange), e = held && BOONS[held.boon].effect;
    if (!e) return;
    m.cost += e.seedCostAdd; m.range = e.seedRange;
    m.notes?.push(`${BOONS[held.boon].name}: +${e.seedCostAdd} ΦF, range ${e.seedRange}.`);
  }

  // Every vow that changes one cast's numbers, in order (engine.js manifest).
  function applyCast(s, a, m, d, options) {
    if (!options.copySource) applyPlainCup(s, a, m);
    if (options.widen) applyWiden(m, d);
    applyInvestment(s, a, m, options.vow);
  }

  return { applyCast, BOONS, RESTRICTIONS, widenOf, applyWiden, widenLine, MAX_RESTRICTIONS, BREACH_AP, options, worth, validate, swear, refuses, turnStart, live, techBoon, tryTaint, gate, confirmLine, restrictionsOf, riteEvent, finishTeaVows, applyPlainCup, plainCupReady, restraintMul, restrainPotency, tryDazing, dazingQualifies, restrainedLive };
});
