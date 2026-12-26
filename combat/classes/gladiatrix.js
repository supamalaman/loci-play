"use strict";
// The Gladiatrix (claude-gladiatrix-spec GL1): Tension + Timing. The crowd holds its breath each time she does something new; a cut spends it.
// Suspense is a list of the tricks that have counted, never a plain number: "The crowd never gasps at the same trick twice."
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatGladiatrix = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const TEN = "tension", TIM = "timing", PAIR = [TEN, TIM];
  const R = { cap: 3, check: 7, guard: 6, guardAp: 10, leap: 6, leapMin: 2, leapMax: 4, cut: 6, cutPer: 4, cutNeeds: 2, ult: 18, ultPer: 4, ultReach: 2 };
  const GUARD = "Laurel Guard";
  const TRICKS = { shieldCheck: "Shield Check", laurelGuard: GUARD, catsLeap: "Cat's Leap", blood: "First blood" };   // the four things that count, as the lamps name them
  const is = (a) => !!a && a.primary === TEN && a.secondary === TIM;   // her kit and her crowd need both concepts, in her order
  const lit = (a) => a?.suspense?.from || [];
  const suspense = (a) => lit(a).length;

  const def = (name, concepts, tier, more) => ({
    name, concepts, tier, range: 1, cost: 4, potency: 0, channel: "nigredo", damageType: "nigredo", delivery: "contact", target: "enemy", area: { shape: "single" },
    effect: "damage", classKind: "gladiatrix", effectCategory: "conditional", actionCost: tier === "ultimate" ? 50 : tier === "refined" ? 35 : 25,
    timing: "immediate", expiry: "Instant.", dependencies: ["classes/gladiatrix.js"], pairOnly: true, pairs: [PAIR], prerequisites: "Tension + Timing equipped.", ...more, phiForceCost: more.cost ?? 4 });
  const abilities = {
    shieldCheck: def("Shield Check", [TEN], "basic", { cost: 3, potency: R.check, oncePerTurn: true, classNeeds: "gladPair",
      reveal: `${R.check} impact. Once a turn.`, mechanism: "The rim of the shield, straight on. The first time it lands since her last cut, the crowd holds its breath: 1 Suspense.",
      potencyDefinition: `${R.check} impact.`, targetRule: "One foe beside you.", price: "3 ΦF, 25 AP; once a turn.", counter: "Step out of reach. A second one tells the crowd nothing new.",
      teaches: "A trick surprises once.", newEffect: "1 Suspense, once until she cuts" }),
    laurelGuard: def(GUARD, [TEN], "refined", { cost: 3, tempoCost: R.guardAp, range: 0, target: "self", delivery: "self", effect: "barrier", protection: R.guard, duration: 1, classNeeds: "guardDown", wardLabel: GUARD, reactive: true, freeFirst: "turn",
      expiry: "Until your next turn, or until it is used up.",
      reveal: `A ward of ${R.guard} until your next turn. The first each turn is free. Answers a shot from 2 or more tiles at half strength.`,
      mechanism: "The laurel shield comes up. The first time it catches a foe's blow since her last cut, the crowd holds its breath: 1 Suspense.",
      potencyDefinition: `A ward of ${R.guard}.`, targetRule: "Yourself. Refused while your shield is still up.", price: "The first each turn is free. As an answer: 3 ΦF, 5 AP and the reaction.",
      counter: "A technique marked to pass through wards, or wait a turn.", teaches: "Being hit well is also a show.", newEffect: "ward; 1 Suspense when it catches a blow, once until she cuts" }),
    catsLeap: def("Cat's Leap", [TIM], "basic", { cost: 4, potency: R.leap, range: R.leapMax, delivery: "line", effect: "classEffect",
      reveal: `Leap beside a foe ${R.leapMin} to ${R.leapMax} tiles away and strike for ${R.leap}.`, mechanism: "She lands on the nearest free, safe tile beside the foe and strikes. The first time it lands since her last cut, the crowd holds its breath: 1 Suspense.",
      potencyDefinition: `${R.leap} impact.`, targetRule: `A foe ${R.leapMin} to ${R.leapMax} tiles away in sight, with a free, safe tile beside it.`, price: "4 ΦF, 25 AP.",
      counter: "Fill the tiles beside you, hold her, or stay more than 4 tiles away.", teaches: "Distance is a promise.", newEffect: "move beside the foe; 1 Suspense, once until she cuts" }),
    measuredCut: def("Measured Cut", [TIM], "refined", { cost: 5, potency: R.cut, channel: "albedo", damageType: "albedo", classNeeds: "suspense",
      reveal: `${R.cut} piercing, +${R.cutPer} for each Suspense. Needs ${R.cutNeeds}, and spends it all.`, mechanism: "The cut the whole stand was waiting for. The first that lands each round earns 1 Inspiration. If you hold 1 when you cut, it is spent, one Suspense stays, and that cut earns none.",
      potencyDefinition: `${R.cut} piercing, +${R.cutPer} for each Suspense. A ward still catches it.`, targetRule: "One foe beside you.", price: "5 ΦF, 35 AP and all your Suspense.",
      counter: "Step away when two lamps are lit.", teaches: "Wait one beat longer than is comfortable.", newEffect: "spends Suspense" }),
    theSandDecides: def("The Sand Decides", PAIR, "ultimate", { cost: 16, potency: R.ult, range: R.ultReach, delivery: "line", channel: "albedo", damageType: "albedo", merge: true, classNeeds: "gladPair", timing: "announced", announce: "Hold your breath.",   // Mala's, R-20261223-56
     
      reveal: `${R.ult} piercing, +${R.ultPer} for each Suspense, within ${R.ultReach}.`, mechanism: "Merge: Tension holds the breath and Timing picks the moment. It spends all her Suspense.",
      potencyDefinition: `${R.ult} piercing, +${R.ultPer} for each Suspense. A ward still catches it.`, targetRule: `One foe within ${R.ultReach}, in a line.`, price: "16 ΦF, 50 AP and a full bar; announce it and accept the response window.",
      counter: "Guard or dodge the announcement.", teaches: "The end is decided before the blow.", newEffect: "spends Suspense" }),
  };

  // One trick, one breath. `from` keeps its order: with Inspiration, the newest stays lit after a cut.
  function gasp(s, a, trick, log) {
    if (!is(a) || a.defeated || lit(a).includes(trick) || suspense(a) >= R.cap) return false;
    (a.suspense ||= { from: [] }).from.push(trick);
    log?.(s, { kind: "effect", actor: a.id, suspense: trick, text: `${TRICKS[trick]}: the crowd holds its breath: ${suspense(a)} of ${R.cap}.` });
    return true;
  }
  // The perk Long Breath (GL2p): 1 more a Suspense, a rank, on the player's own cut. Summons and echoes copy the player's body, so the id is asked too.
  const longBreath = (a) => (a.id === "player" ? Math.max(0, Math.floor(a.perkMods?.ranks?.longBreath || 0)) : 0);
  // Potency at the price hook, so the computer and the card compare the real blow.
  function price(s, a, id, m) {
    if (id === "measuredCut") m.potency += (R.cutPer + longBreath(a)) * suspense(a);
    if (id === "theSandDecides") m.potency += R.ultPer * suspense(a);
  }
  function beforeAbility(s, a, m) {
    const id = m.id || m.ability; if (!abilities[id]) return null;
    if (!is(a)) return "Equip Tension and Timing for this technique.";
    if (id === "laurelGuard" && a.status?.ward?.label === GUARD) return "Your shield is already up.";
    if (id === "measuredCut" && suspense(a) < R.cutNeeds) return `Measured Cut needs ${R.cutNeeds} Suspense.`;
    return null;
  }
  // H.pounceSpot: class-runtime's nearest free tile beside a foe, never a hazard.
  function target(s, a, m, tx, ty, H) {
    if ((m.ability || m.id) !== "catsLeap") return null;
    const no = (error) => ({ ok: false, error });
    if (!is(a)) return no("Equip Tension and Timing for this technique.");
    const foe = tx == null ? null : H.actorAt(s, tx, ty);
    if (!foe || foe.side === a.side) return no("Cat's Leap needs a foe.");
    const d = H.dist(s, a.x, a.y, tx, ty);
    if (d < R.leapMin) return no("Too close to leap.");
    if (d > R.leapMax) return no(`Cat's Leap reaches ${R.leapMax} tiles.`);
    if (!H.hasSight(s, a.x, a.y, tx, ty)) return no("No line of sight.");
    if (!H.pounceSpot(s, a, foe, R.leapMax, H)) return no("There is no open tile beside that foe.");   // held is refused before this (rules.ownFeet)
    return { ok: true, tiles: [[tx, ty]], targets: [foe.id] };
  }
  // Paid at the cast, like every other price: a cut that misses has still used the moment up.
  function commit(s, a, m, H) {
    if (s.preview || !is(a) || (m.id !== "measuredCut" && m.id !== "theSandDecides")) return;
    const had = lit(a), keep = m.id === "measuredCut" && H.spendInspiration(s, a, 1, "perform") && had.length > 0;
    a.suspense = { ...a.suspense, from: keep ? had.slice(-1) : [], kept: keep };
    H.log(s, { kind: "effect", actor: a.id, suspenseSpent: had.length, kept: keep, text: `${abilities[m.id].name}: the crowd breathes out, ${had.length} Suspense${keep ? `. ${a.name} spends 1 Inspiration and one stays lit.` : "."}` });
  }
  function resolve(s, a, inst, H) {
    if ((inst.ability || inst.id) !== "catsLeap") return false;
    const foe = s.actors[inst.targets?.[0]], at = foe && !foe.defeated ? H.pounceSpot(s, a, foe, R.leapMax, H) : null;
    if (!at) { H.log(s, { kind: "miss", actor: a.id, text: `${a.name} springs, but there is nowhere to land.` }); return true; }
    if (at.d > 0) { H.log(s, { kind: "move", actor: a.id, path: [[a.x, a.y], at.at], cost: 0, text: `${a.name} leaps to (${at.at[0]},${at.at[1]}).` }); a.x = at.at[0]; a.y = at.at[1]; }
    H.hit(s, a, foe, { ...inst, delivery: "contact", ignoreCover: true }, inst.potency * (inst.mult || 1), ["She lands beside it."], { label: "Cat's Leap" });
    return true;
  }
  function afterHit(s, src, tgt, inst, dealt, H) {
    if (!src || !tgt || src.side === tgt.side) return;
    if (is(tgt) && dealt > 0 && tgt.suspense?.bloodRound !== s.round) { (tgt.suspense ||= { from: [] }).bloodRound = s.round; gasp(s, tgt, "blood", H.log); }
    if (!is(src)) return;
    if (inst?.ability === "shieldCheck" || inst?.ability === "catsLeap") gasp(s, src, inst.ability, H.log);
    if (inst?.ability === "measuredCut" && !s.preview && !src.suspense?.kept && src.suspense?.cheerRound !== s.round) {
      (src.suspense ||= { from: [] }).cheerRound = s.round;
      H.inspire(s, src, 1, "The crowd roars for the cut.");
    }
  }
  // damage.js, where the ward has just absorbed part of a blow.
  function warded(s, a, ward, src, log) { if (ward?.label === GUARD && src && src.side !== a.side) gasp(s, a, "laurelGuard", log); }
  function aiValue(s, a, cand) { return cand.ability === "catsLeap" ? R.leap + (lit(a).includes("catsLeap") ? 0 : 1) : null; }
  // GL1b, she waits for the third lamp. A trick is ready when it lights a lamp by landing and she can use it now; her shield and first blood need a foe's blow, so they never hold a cut back.
  const usable = (a, id, H) => !lit(a).includes(id) && (!H.abilitiesOf || H.abilitiesOf(a).includes(id)) && a.onceTurns?.[id] !== a.ownerTurns && a.tempo >= abilities[id].actionCost && a.pf >= abilities[id].cost;
  function trickReady(s, a, H) {
    const foes = Object.values(s.actors).filter((u) => !u.defeated && !u.notArrived && u.side !== a.side && u.side !== "bystander");
    return (usable(a, "shieldCheck", H) && foes.some((u) => H.dist(s, a.x, a.y, u.x, u.y) === 1))
      || (usable(a, "catsLeap", H) && !H.bodyHold?.(s, a) && foes.some((u) => target(s, a, { ability: "catsLeap" }, u.x, u.y, H)?.ok));
  }
  const cutNow = (a) => R.cut + R.cutPer * suspense(a);
  // `foe` is the one the cut would hit; a cut that would finish it is never held back. rules.gladiatrixWaits false is the sim's "before" arm.
  const waits = (s, a, foe, H) => is(a) && s.rules?.gladiatrixWaits !== false && suspense(a) === R.cutNeeds && !!foe && foe.lf > cutNow(a) && trickReady(s, a, H);
  // On ai.js's scale for shared class values (v * 1.8 - cost * 0.2): half the cut's damage at its full price (cost * 0.3).
  function cutValue(s, a, cand, H) {
    if (cand.ability !== "measuredCut" || !cand.target) return null;
    const foe = H.actorAt(s, ...cand.target); if (!foe || foe.side === a.side || H.dist(s, a.x, a.y, foe.x, foe.y) > 1) return null;
    return waits(s, a, foe, H) ? (cutNow(a) / 2 - abilities.measuredCut.cost * 0.1) / 1.8 : null;
  }
  // The same cut saved face-down is the early cut again: with two lamps lit and a trick of her own still dark, she doesn't set it, unless it would finish someone. ai.js asks this without H, so no distances here.
  function aiVeto(s, a, cand) {
    if (cand?.type !== "setIntent" || cand.ability !== "measuredCut" || !is(a) || s.rules?.gladiatrixWaits === false || suspense(a) !== R.cutNeeds) return false;
    return ["shieldCheck", "catsLeap"].some((k) => !lit(a).includes(k)) && !Object.values(s.actors).some((u) => !u.defeated && !u.notArrived && u.side !== a.side && u.side !== "bystander" && u.lf <= cutNow(a));
  }
  // The three lamps, for the board mark and the card: what has counted, and what still can.
  function lamps(a) {
    if (!is(a)) return null;
    const on = lit(a);
    return { n: on.length, cap: R.cap, lit: on.map((k) => TRICKS[k]), left: Object.keys(TRICKS).filter((k) => !on.includes(k)).map((k) => TRICKS[k]) };
  }
  return { abilities, RULES: R, TRICKS, is, suspense, price, beforeAbility, target, commit, resolve, afterHit, warded, aiValue, cutValue, aiVeto, lamps };
});
