"use strict";
// Presence path (W2.1 build): win without a blow. Declare (Rituals), break
// every standing enemy's willpower to 0 with zero LF dealt by your hands,
// take a knee (Rest) for a personal victory (ledger: overawed). The
// restriction is Glamour's law worn as a vow: deal LF and the path shatters
// (declaration void + 25 breach AP + ledger note). Commanded summons count
// as your hands; allies' damage doesn't. Talk/mind-duel openers strike
// first: while held, the declarer opens every round.
//   RULES                          → tunables (costs, breach, gates, caps)
//   beautyOf(actor)                  → glamour equipped + glamourAdd + display shine
//   pressure(att, def)               → 2 + max(0, beauty gap), willpower only
//   declare(s, H, id)                → opens s.presence { declarer, declRound }
//   noteLf(s, H, srcId, dealt)       → shatters on the declarer's LF (hands + commanded)
//   objectiveMet(s)                  → all standing enemies broken, 0 LF, unshattered
//   breakWill(s, H, foe, by)         → stand down or shake for one turn, award inspiration
//   roundHook(s, H)                  → the held declarer opens the round
//   kneel(s, H, id)                  → personal victory by presence (overawed)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatPresence = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // Crossings V1: Orders hears the Presence vow (respect deeds), lazily.
  const Orders = () => { try { return (typeof module === "object" && module.exports ? require("../spirit/orders.js") : globalThis.ConceptCombatOrders) || null; } catch { return null; } };
  const RULES = {
    declareAp: 20, displayAp: 25, displayPf: 2, deathVisionAp: 40, deathVisionPf: 6, kneeAp: 10,
    shakenAp: 25, safeRounds: 2,
    displayBase: 2, displayBeautyCap: 3, breachAp: 25,
    deathVisionBase: 5, deathVisionMaxWpGap: 4, mindlessCap: 1, bypassBeauty: 3,
  };
  const GLAMOUR = "glamour";
  function beautyOf(a) {
    if (!a) return 0;
    const worn = (a.primary === GLAMOUR || a.secondary === GLAMOUR) ? 1 : 0;
    return worn + (a.passives?.glamourAdd || 0) + Math.min(RULES.displayBeautyCap, a.status?.displayBeauty || 0);
  }
  function pressure(att, def) {
    return RULES.displayBase + Math.max(0, beautyOf(att) - beautyOf(def));
  }
  const isMindless = (t) => (t?.traits || []).some((x) => (typeof x === "string" ? x : x?.id) === "mindless" || (typeof x === "string" ? x : x?.id) === "beast");
  const state = (s) => s.presence || null;
  const standingFoes = (s, id) => Object.values(s.actors || {}).filter((u) => !u.defeated && u.side === "enemy" && u.id !== id);

  function declare(s, H, id) {
    const a = s.actors[id];
    if (!a || a.defeated) return { ok: false, error: "No one left to declare." };
    s.presence = { declarer: id, declRound: s.round, lfDealt: 0, shattered: false };
    Orders()?.onVow(s, id, "swear", s.presence);   // V1: zero blows, sworn in front of the side
    H.log(s, { kind: "presence", actor: id, text: `${a.name} declares Presence: they will kneel. Zero blows; the will breaks or the path does.` });
    return { ok: true };
  }
  const commandedBy = (s, srcId) => s.actors[srcId]?.summon?.owner || null;
  function noteLf(s, H, srcId, dealt) {
    const p = state(s);
    if (!p || p.shattered || !(dealt > 0)) return;
    if (srcId !== p.declarer && commandedBy(s, srcId) !== p.declarer) return;   // allies' damage isn't yours; commanded hands are
    p.lfDealt += dealt;
    p.shattered = true;
    const a = s.actors[p.declarer];
    if (a && !a.defeated) a.tempo = Math.max(0, (a.tempo || 0) - RULES.breachAp);
    (s.vowsBroken ||= []).push({ actor: p.declarer, round: s.round, path: "presence" });
    Orders()?.onVow(s, p.declarer, "broken", p);   // V1: the path shattered
    H.log(s, { kind: "presence", actor: p.declarer, text: `The path shatters: ${a?.name || "the declarer"} dealt harm. The declaration is void (−${RULES.breachAp} AP).` });
  }
  function objectiveMet(s) {
    const p = state(s);
    if (!p || p.shattered || p.lfDealt > 0) return false;
    const foes = standingFoes(s, p.declarer);
    return foes.length > 0 && foes.every((u) => (u.willpower ?? 10) <= 0);
  }
  // HS5. The local seat and its allies keep playing. An explicitly human opposing side
  // has the same protection. A normal AI opponent still stands down for Presence.
  function playsOn(s, t) {
    // The neutral sim has no implicit human side. An explicit controller
    // still carries their allies, whichever side names the setup uses.
    // A boss whose row says shakenNotBroken fights on too: standing down for good left a battle nobody could finish (R-20261227-31).
    return !!t.shakenNotBroken || (!s.rules?.evenSides && t.side === "player") || Object.values(s.actors).some(u => u.side === t.side && u.controller === "player");
  }
  // Keep these alongside willpower. Cleansing a removable status must not
  // cancel the recovery at turn end or strip the two safe rounds.
  const protectedWill = (s, t) => t.willSafeThrough != null && s.round <= t.willSafeThrough;
  function aimRefusal(a, t) {
    if (!a?.shakenWill || !t || a.shakenWill.by !== t.id) return null;
    return `${a.name} is shaken and cannot attack or aim a technique at ${t.name} this turn.`;
  }
  function willNote(s, t) {
    const shaken = t.shakenWill;
    if (shaken) {
      const name = s.actors[shaken.by]?.name || "the fighter who broke their will";
      const when = shaken.active ? "this turn" : "next turn";
      const reward = shaken.rewarded ? `${name} gains 1 inspiration.` : "No inspiration gained.";
      return `Shaken. ${RULES.shakenAp} fewer AP ${when}. Cannot attack or aim a technique at ${name} until it ends. Can still move, guard, observe, help allies or fight others. Half will returns at turn end, then ${RULES.safeRounds} rounds safe from Presence breaks. ${reward}`;
    }
    if (protectedWill(s, t)) return `Safe from another Presence break through round ${t.willSafeThrough}.`;
    return t.status?.brokenWill && t.standDownUntil >= s.round ? "Will broken. Standing down." : "";
  }
  // The next owner turn pays once, before a fast fighter splits their budget.
  function startShaken(s, H, a) {
    const mark = a.shakenWill;
    if (!mark || mark.active) return;
    mark.active = true;
    const loss = Math.min(RULES.shakenAp, Math.max(0, a.tempo));
    a.tempo -= loss;
    H.log(s, { kind: "presence", phase: "shakenTurn", apLost: loss, actor: a.id, target: mark.by, text: `${a.name} is shaken and opens with ${loss} fewer AP. ${s.actors[mark.by]?.name || "The breaker"} is off limits until turn end.` });
  }
  function endShaken(s, H, a) {
    // A speedster can hold the rest of this turn's AP for a second beat.
    // A break between beats still waits for the next whole owner turn.
    if (!a?.shakenWill?.active || a.secondBeat || a.defeated) return;
    delete a.shakenWill;
    a.willpower = Math.max(1, Math.ceil((a.maxWillpower ?? 10) / 2));
    a.willSafeThrough = s.round + RULES.safeRounds;
    H.log(s, { kind: "presence", phase: "recoverWill", safeThrough: a.willSafeThrough, actor: a.id, text: `${a.name} regains half their will (${a.willpower}/${a.maxWillpower ?? 10}). Safe from another Presence break through round ${a.willSafeThrough}.` });
  }
  // Predict the same +1 shine the action adds before it applies pressure.
  function displayPressure(a, t, step = 1) {
    const shine = Math.max(0, Math.min(step, RULES.displayBeautyCap - (a.status?.displayBeauty || 0)));
    const beauty = beautyOf(a) + shine;
    const p = RULES.displayBase + Math.max(0, beauty - beautyOf(t)) + (t.status?.dread ? 2 : 0);
    return isMindless(t) && beauty < RULES.bypassBeauty ? Math.min(p, RULES.mindlessCap) : p;
  }
  // Share the target preview with the order, including shine with no sight.
  function displayAim(s, a, t, geometry) {
    const no = aimRefusal(a, t) || geometry.TitanSlayer?.unseen(s, a, t) || (geometry.dist(s, a.x, a.y, t.x, t.y) > 6 ? "Display needs them within 6." : null);
    const sight = !no && geometry.hasSight(s, a.x, a.y, t.x, t.y);
    const remaining = Math.max(0, (t.willpower ?? 10) - (protectedWill(s, t) ? 1 : 0));
    return { no, sight, loss: sight ? Math.min(displayPressure(a, t), remaining) : 0 };
  }
  function press(s, t, amount) {
    const before = t.willpower ?? 10;
    t.willpower = Math.min(before, Math.max(protectedWill(s, t) ? 1 : 0, before - amount));
    return before - t.willpower;
  }
  function breakWill(s, H, foe, by) {
    if (!foe || foe.defeated || foe.status?.brokenWill || foe.shakenWill || protectedWill(s, foe)) return false;
    foe.status = foe.status || {};
    const dec = s.actors[by];
    const before = dec?.inspiration || 0;
    if (dec && !dec.defeated) dec.inspiration = Math.max(before, Math.min(s.rules?.inspiration?.cap ?? 3, before + 1));   // J6: a gain never trims a crown
    const rewarded = !!dec && dec.inspiration > before;
    if (playsOn(s, foe)) {
      foe.shakenWill = { by, rewarded };
      H.log(s, { kind: "presence", phase: "shaken", actor: by, target: foe.id, text: `${foe.name} loses their will. ${willNote(s, foe)}` });
    } else {
      const reward = rewarded ? `${dec.name} gains 1 inspiration.` : "No inspiration gained.";
      foe.status.brokenWill = { by, round: s.round };
      foe.standDownUntil = 9999;
      H.log(s, { kind: "presence", phase: "standDown", actor: by, target: foe.id, text: `${foe.name} breaks: willpower 0. They stand down. ${reward}` });
    }
    return true;
  }
  function roundHook(s, H) {
    for (const a of Object.values(s.actors)) if (a.willSafeThrough != null && !protectedWill(s, a)) delete a.willSafeThrough;
    const p = state(s);
    if (!p || p.shattered) return;
    const d = s.actors[p.declarer];
    if (!d || d.defeated || !s.order.includes(p.declarer)) return;
    s.order = [p.declarer, ...s.order.filter((id) => id !== p.declarer)];
    H.log(s, { kind: "presence", actor: p.declarer, text: "Presence goes before argument: the declarer opens the round." });
  }
  function kneel(s, H, id) {
    const p = state(s);
    if (!p || p.declarer !== id) return { ok: false, error: "No held path to kneel on." };
    if (p.shattered || p.lfDealt > 0) return { ok: false, error: "The path is shattered: harm was dealt." };
    if (!objectiveMet(s)) return { ok: false, error: "Not all standing enemies are broken." };
    (s.vowsKept ||= []).push({ actor: id, round: p.declRound });
    Orders()?.onVow(s, id, "kept", p);   // V1: the path held to the knee
    s.presenceWon = { declRound: p.declRound, mark: "overawed" };
    s.outcome = { winner: "player", how: "presence", reason: "presence", text: `${s.actors[id]?.name || "The presenter"} takes a knee: every enemy broken, not a blow dealt. Victory by presence.` };
    s.phase = "over";
    H.log(s, { kind: "presence", actor: id, text: s.outcome.text });
    return { ok: true };
  }
  return { RULES, aimRefusal, willNote, protectedWill, startShaken, endShaken, displayPressure, displayAim, press, beautyOf, pressure, isMindless, declare, noteLf, objectiveMet, breakWill, roundHook, kneel };
});
