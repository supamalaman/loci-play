"use strict";
// Magenta Trickster MT1. One thread per owner; Loose Wrist is trait-owned; Witnessed Opening is Playfulness + pair.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatMagenta = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const DEC = "deception", ELA = "elasticity";
  const PAIR = [DEC, ELA];
  const THREAD_MAX = 6, TENSION_CAP = 3, PALM_RANGE = 4;
  const SNAP_BASE = 8, SNAP_PER = 4, SNAP_CAP = 20;
  const RETURN_BASE = 16, RETURN_PER = 4, RETURN_CAP = 28, RETURN_PULL = 2;
  const OPEN_AP = 25, OPEN_PF = 3, PALM_AP = 35, PALM_PF = 4;
  const LOOK_LINE = "You look more interesting";
  const has = (u, t) => (u?.traits || []).some((x) => (typeof x === "string" ? x : x.id) === t);
  const live = (u) => !!u && !u.defeated && !u.notArrived && !u.escaped;
  const pair = (a) => a && a.primary === DEC && a.secondary === ELA;
  const idsOf = (u) => (typeof u === "string" ? u : u?.id);
  const def = (name, concepts, tier, range, more) => ({
    name, concepts, tier, range, cost: more.cost ?? 4, potency: more.potency ?? 0, channel: more.channel ?? null,
    delivery: more.delivery || "line", target: more.target || "enemy", area: { shape: "single" },
    effect: more.effect || "classEffect", classKind: "magenta", effectCategory: more.effectCategory || "conditional",
    mechanism: more.mechanism, targetRule: more.targetRule, prerequisites: more.prerequisites || "Deception + Elasticity equipped.",
    actionCost: more.actionCost ?? (tier === "ultimate" ? 50 : tier === "refined" ? 35 : 25),
    phiForceCost: more.cost ?? 4, potencyDefinition: more.potencyDefinition, timing: more.timing || "immediate",
    expiry: more.expiry || "Thread: owner turn N+2 start; opening: owner turn end.",
    dependencies: ["classes/magenta-trickster.js", "engine/window.js", "engine/actions.js"],
    price: more.price, counter: more.counter, teaches: more.teaches, newEffect: more.newEffect || more.mechanism,
    pairOnly: true, pairs: [PAIR], ...more
  });
  const abilities = {
    palmTheThread: def("Palm the Thread", [DEC], "refined", PALM_RANGE, {
      cost: PALM_PF, potency: 0, channel: null, effect: "classEffect",
      reveal: "Attach one thread. Stretch it by moving farther apart. Breaks beyond 6 tiles or when sight is lost.",
      mechanism: "Palm an elastic thread onto one visible hostile, or onto the unique biggest threat even if they stand with you.",
      potencyDefinition: "No damage. One owner thread at current distance; replacement on a successful new Palm.",
      targetRule: "One visible hostile, or the unique biggest-threat ally, within 4, same Dream, line of sight.",
      price: "35 AP and 4 ΦF, or 25 AP and 3 ΦF with a Witnessed Opening against that target.",
      counter: "Stay out of 4, break sight, or approach so the thread stays slack.",
      teaches: "A thread stores distance, not travel.",
      newEffect: "threadAttach"
    }),
    snapTheThread: def("Snap the Thread", [ELA], "refined", THREAD_MAX, {
      cost: 6, potency: SNAP_BASE, channel: "nigredo", damageType: "nigredo", effect: "damage",
      reveal: "Snap for 8+4t potency. Consumes the thread.",
      mechanism: "Release stored tension as a nigredo line at the linked mark.",
      potencyDefinition: "8 + 4×tension nigredo, maximum 20. Consumes the thread at paid commitment. No pull.",
      targetRule: "The owner's live linked mark within 6 and sight (hostile, or unique biggest-threat ally).",
      price: "35 AP and 6 ΦF. Invalid commands spend nothing.",
      counter: "Approach to slacken, break sight or range 6, or dodge the committed tile.",
      teaches: "Tension is current distance minus attach distance, never path length.",
      newEffect: "threadSnap", pull: 0
    }),
    theLastCardReturns: def("The Last Card Returns", [DEC, ELA], "ultimate", THREAD_MAX, {
      cost: 16, potency: RETURN_BASE, channel: "nigredo", damageType: "nigredo", effect: "damage", merge: true,
      timing: "announced", announce: "The last card comes back along the thread.",
      reveal: "The last card comes back along the thread.",
      mechanism: "Announced line at the linked mark's committed tile; ordinary pull 2 on a resolved hit.",
      potencyDefinition: "16 + 4×tension nigredo, maximum 28, ordinary announcement multiplier once, pull 2 on a resolved hit. Consumes the thread at paid commitment.",
      targetRule: "The owner's live linked mark within 6 and sight (hostile, or unique biggest-threat ally). Ordinary merge charge also applies.",
      price: "50 AP and 16 ΦF plus a full ultimate bar.",
      counter: "Dodge the committed tile, Guard, or break the thread before payment.",
      teaches: "A snapshot freezes tension; walking closer after commitment does not soften it.",
      newEffect: "threadReturn", pull: RETURN_PULL
    })
  };

  function book(s) {
    s.magentaThreads ||= { byOwner: {} };
    s.magentaOpenings ||= { byOwner: {} };
    s.magentaAwards ||= { byOwner: {} };
    s.magentaHunt ||= { byOwner: {} };
    return s;
  }
  function threadOf(s, ownerId) { return s.magentaThreads?.byOwner?.[ownerId] || null; }
  function announceHunt(s, a, t, H) {
    if (!s || s.preview || !pair(a) || !live(a) || !live(t) || t.id === a.id || !H?.log) return;
    book(s);
    if (s.magentaHunt.byOwner[a.id] === t.id) return;
    s.magentaHunt.byOwner[a.id] = t.id;
    H.log(s, {
      kind: "stateScene", actor: a.id, target: t.id, title: t.name, said: a.name, line: LOOK_LINE,
      text: `${a.name}: “${LOOK_LINE}.”`,
      why: [`Next mark: ${t.name}.`]
    });
  }
  function openingOf(s, ownerId) { return s.magentaOpenings?.byOwner?.[ownerId] || null; }
  function tensionOf(s, owner, th, H) {
    if (!th || !owner) return 0;
    const t = s.actors[th.targetId];
    if (!live(t) || !live(owner)) return 0;
    const d = H.dist(s, owner.x, owner.y, t.x, t.y);
    return Math.max(0, Math.min(TENSION_CAP, d - th.d0));
  }
  function hostile(s, a, b, H) {
    return live(b) && a.id !== b.id && a.side !== b.side && !["civilian", "bystander"].includes(a.side) && !["civilian", "bystander"].includes(b.side)
      && !H.Factions?.blocked(s, a, b) && !H.Factions?.blocked(s, b, a) && !H.Parley?.blocks(s, a, b) && !H.Parley?.blocks(s, b, a);
  }
  function betrayLegal(s, a, t) {
    if (!pair(a) || !live(a) || !live(t) || t.id === a.id || a.side !== t.side) return false;
    if (["civilian", "bystander"].includes(a.side) || ["civilian", "bystander"].includes(t.side)) return false;
    const bodies = Object.values(s.actors || {}).filter((u) => live(u) && !["civilian", "bystander"].includes(u.side));
    const top = Math.max(0, ...bodies.map((u) => u.lf || 0));
    return (t.lf || 0) === top && bodies.filter((u) => (u.lf || 0) === top).length === 1;
  }
  function sight(s, a, b, H) {
    return live(a) && live(b) && H.dreamSame(s, a.x, a.y, b.x, b.y) && H.hasSight(s, a.x, a.y, b.x, b.y) && !b.status?.concealed;
  }
  function linkLegal(s, a, t, H, maxRange) {
    if (!live(a) || !live(t) || !pair(a) || (!hostile(s, a, t, H) && !betrayLegal(s, a, t)) || !sight(s, a, t, H)) return false;
    return H.dist(s, a.x, a.y, t.x, t.y) <= maxRange;
  }
  function occupant(s, tx, ty) {
    return Object.values(s.actors || {}).find((u) => live(u) && u.x === tx && u.y === ty) || null;
  }
  function clearThread(s, ownerId, why, H) {
    const th = threadOf(s, ownerId);
    if (!th) return;
    delete s.magentaThreads.byOwner[ownerId];
    const a = s.actors[ownerId];
    if (a && H?.log) H.log(s, { kind: "effect", actor: ownerId, target: th.targetId, text: `${a.name}'s thread ${why}.` });
  }
  function clearOpening(s, ownerId) {
    if (s.magentaOpenings?.byOwner?.[ownerId]) delete s.magentaOpenings.byOwner[ownerId];
  }

  function applyRange(a, m) {
    if (!a || !m || m.magentaLooseWrist) return;
    if (!has(a, "looseWrist")) return;
    if (m.ability === "snapTheThread" || m.ability === "theLastCardReturns") return;
    if (m.delivery !== "line" || (m.area && m.area.shape && m.area.shape !== "single")) return;
    if ((m.target && m.target !== "enemy")) return;
    if ((m.pull || 0) <= 0) return;
    if ((m.effect && m.effect !== "damage")) return;
    const ch = m.damageType || m.channel;
    if (ch !== "nigredo") return;
    if (!(m.range > 0) || (m.tempoCost === 0 && m.cost === 0)) return;
    m.range += 1;
    m.magentaLooseWrist = true;
    (m.notes ||= []).push("Loose Wrist: single-target nigredo line techniques that pull reach 1 tile farther.");
  }

  function manifest(s, a, m, options) {
    if (!a || !m) return;
    applyRange(a, m);
    const id = m.ability;
    const aim = options?.target;
    const occ = Array.isArray(aim) ? occupant(s, aim[0], aim[1]) : null;
    if (id === "palmTheThread") {
      const op = openingOf(s, a.id);
      if (op && occ && op.targetId === occ.id && has(a, "playfulness") && pair(a) && (a.ownerTurns || 0) <= (op.expiresOwnerTurn || 0)) {
        m.tempoCost = OPEN_AP;
        m.cost = OPEN_PF;
        m.magentaOpening = true;
        (m.notes ||= []).push(`Opening: Palm costs ${OPEN_AP} AP / ${OPEN_PF} PF against ${occ.name} this turn.`);
      }
    }
    if (id === "snapTheThread" || id === "theLastCardReturns") {
      const th = threadOf(s, a.id);
      const ten = th ? tensionOf(s, a, th, { dist: (st, x1, y1, x2, y2) => Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)) }) : 0;
      const base = id === "snapTheThread" ? SNAP_BASE : RETURN_BASE;
      const cap = id === "snapTheThread" ? SNAP_CAP : RETURN_CAP;
      m.potency = Math.min(cap, base + SNAP_PER * ten);
      m.magentaTension = ten;
      (m.notes ||= []).push(`Tension ${ten}/3 · snapshotted potency ${m.potency}.`);
      if (id === "theLastCardReturns") (m.notes ||= []).push("Snapshot freezes on commit; dodge its tile or defend.");
    }
  }

  function price(s, a, abilityId, m, options) {
    if (!m.ability) m.ability = abilityId;
    manifest(s, a, m, options || {});
  }

  function beforeAbility(s, a, m) {
    const id = m.id || m.ability;
    if (!abilities[id] && id !== "palmTheThread" && id !== "snapTheThread" && id !== "theLastCardReturns") return null;
    if (abilities[id] && !pair(a)) return "Equip Deception and Elasticity for this technique.";
    if ((id === "snapTheThread" || id === "theLastCardReturns") && !threadOf(s, a.id)) return "No live thread to spend.";
    if (id === "theLastCardReturns" && !pair(a)) return "The last card needs both concepts.";
    return null;
  }

  function gateTarget(s, a, m, tx, ty, H) {
    const id = m.ability || m.id;
    if (id !== "snapTheThread" && id !== "theLastCardReturns") return null;
    if (!pair(a)) return "Equip Deception and Elasticity for this technique.";
    const th = threadOf(s, a.id);
    if (!th) return "No live thread to spend.";
    const t = occupant(s, tx, ty);
    if (!t || t.id !== th.targetId) return "Snap only the linked body.";
    if (!linkLegal(s, a, t, H, THREAD_MAX)) return "The thread does not reach: stay within 6, keep sight, same Dream; the mark must be a hostile or the unique biggest threat.";
    return null;
  }

  function target(s, a, m, tx, ty, H) {
    const id = m.ability || m.id;
    if (id !== "palmTheThread") return null;
    if (!pair(a)) return { ok: false, error: "Equip Deception and Elasticity for this technique." };
    const t = occupant(s, tx, ty);
    if (!t) return { ok: false, error: "Palm a visible hostile, or the unique biggest threat even if they stand with you." };
    if (!hostile(s, a, t, H) && !betrayLegal(s, a, t)) return { ok: false, error: "Palm a hostile, or the unique biggest threat even if they stand with you." };
    if (!sight(s, a, t, H)) return { ok: false, error: "Need a clear view of a visible mark in the same Dream." };
    if (H.dist(s, a.x, a.y, t.x, t.y) > PALM_RANGE) return { ok: false, error: `Palm reaches ${PALM_RANGE} tiles.` };
    return { ok: true, tiles: [[tx, ty]], targets: [t.id] };
  }

  function resolve(s, a, inst, H) {
    if ((inst.ability || inst.id) !== "palmTheThread") return false;
    const t = s.actors[(inst.targets || [])[0]];
    if (!t || !linkLegal(s, a, t, H, PALM_RANGE)) {
      H.log(s, { kind: "miss", actor: a.id, text: `${a.name}'s Palm finds no legal mark; the old thread stays.` });
      return true;
    }
    book(s);
    const d0 = H.dist(s, a.x, a.y, t.x, t.y);
    s.magentaThreads.byOwner[a.id] = { targetId: t.id, d0, expiresOwnerTurn: (a.ownerTurns || 0) + 2 };
    announceHunt(s, a, t, H);
    string(s, a, t, H);
    const betray = betrayLegal(s, a, t);
    H.log(s, { kind: "effect", actor: a.id, target: t.id, tiles: [[t.x, t.y]],
      text: `${a.name} palms a thread onto ${t.name} at distance ${d0}. Stretch it by moving farther apart. Breaks beyond ${THREAD_MAX} tiles or when sight is lost.`,
      why: betray
        ? ["The biggest threat, even on his own side.", "One owner, one thread. Tension is clamp(distance − d0, 0, 3)."]
        : ["One owner, one thread. Tension is clamp(distance − d0, 0, 3)."] });
    return true;
  }

  function commit(s, a, m, H) {
    if (!a || !m || s.preview) return;
    const id = m.id || m.ability;
    book(s);
    if (id === "palmTheThread" && m.magentaOpening) {
      clearOpening(s, a.id);
      H.log?.(s, { kind: "effect", actor: a.id, text: `${a.name} spends the Witnessed Opening: Palm is 25 AP / 3 PF.` });
    }
    if (id === "snapTheThread" || id === "theLastCardReturns") {
      const th = threadOf(s, a.id);
      if (th) {
        m.magentaConsumed = { targetId: th.targetId, tension: m.magentaTension ?? 0, d0: th.d0 };
        clearThread(s, a.id, "is spent with the committed snap", H);
      }
    }
    const mark = s.actors[(m.targets || [])[0]] || s.actors[m.magentaConsumed?.targetId];
    if (mark) announceHunt(s, a, mark, H);
  }

  function onRespond(s, d, act, p, H) {
    if (!p || s.preview || act.response === "none") return;
    if ((s.pendingStack || []).length) return;
    const atk = s.actors[p.attacker];
    const inst = p.inst || {};
    if (!atk || !live(atk) || inst.ability !== "feint" || !inst.announced) return;
    if (!has(atk, "playfulness") || !pair(atk)) return;
    const designated = (inst.targets && inst.targets[0]) || (p.targetId) || occupant(s, ...(inst.aim || inst.target || []))?.id;
    if (!designated || d.id !== designated) return;
    if (act.response === "technique" && act.coverFor && act.coverFor !== designated) return;
    book(s);
    const award = s.magentaAwards.byOwner[atk.id];
    if (award && award.ownerTurn === (atk.ownerTurns || 0) && award.used) return;
    s.magentaAwards.byOwner[atk.id] = { ownerTurn: atk.ownerTurns || 0, used: true };
    s.magentaOpenings.byOwner[atk.id] = { targetId: d.id, expiresOwnerTurn: atk.ownerTurns || 0 };
    H.log?.(s, { kind: "effect", actor: atk.id, target: d.id,
      text: `Opening: Palm costs ${OPEN_AP} AP / ${OPEN_PF} PF against ${d.name} this turn.`,
      why: ["Witnessed Opening: an accepted non-none response to this owner's announced Feint, once per owner turn."] });
  }

  function reconcile(s, H) {
    if (!s) return;
    book(s);
    settleStrings(s, H);
    for (const ownerId of Object.keys(s.magentaThreads.byOwner)) {
      const a = s.actors[ownerId], th = s.magentaThreads.byOwner[ownerId], t = s.actors[th.targetId];
      if (!live(a) || !pair(a) || !live(t) || !linkLegal(s, a, t, H, THREAD_MAX)) clearThread(s, ownerId, "breaks", H);
    }
    for (const ownerId of Object.keys(s.magentaOpenings.byOwner)) {
      const a = s.actors[ownerId], op = s.magentaOpenings.byOwner[ownerId], t = s.actors[op.targetId];
      if (!live(a) || !pair(a) || !has(a, "playfulness") || !live(t) || (!hostile(s, a, t, H) && !betrayLegal(s, a, t))) clearOpening(s, ownerId);
    }
  }

  function turnStart(s, a, H) {
    if (!a) return;
    book(s);
    const th = threadOf(s, a.id);
    if (th && (a.ownerTurns || 0) >= th.expiresOwnerTurn) clearThread(s, a.id, "expires at the second following turn", H);
    const op = openingOf(s, a.id);
    if (op && (a.ownerTurns || 0) > op.expiresOwnerTurn) clearOpening(s, a.id);
    const award = s.magentaAwards.byOwner[a.id];
    if (award && award.ownerTurn !== (a.ownerTurns || 0)) delete s.magentaAwards.byOwner[a.id];
    reconcile(s, H);
  }

  // ── Invisible Strings (MS2; R-20261205-31). What he strikes, shoves, grabs, palms or hits with a technique is strung; the first
  // one each round is a charge; a charge slips one attack he can see. Numbers: content.js rules.invisibleStrings.
  const stringRules = (s) => s?.rules?.invisibleStrings || null;
  const stringer = (s, a, H) => !!stringRules(s) && live(a) && has(a, "invisibleStrings") && !(H?.hasTrait ? !H.hasTrait(a, "invisibleStrings") : (a.traitsOff || []).includes("invisibleStrings"));   // a peeled trait goes quiet
  const stringsOf = (s, id) => s?.magentaStrings?.byOwner?.[id] || null;
  const strungThing = (s, e) => (e.object != null ? (s.arena?.objects || []).find((o) => o.id === e.object && (o.hp == null || o.hp > 0)) : s.actors[e.id] || (s.wild || []).find((w) => w.id === e.id)) || null;
  function string(s, a, t, H, object = false) {
    if (!s || s.preview || s.outcome || !stringer(s, a, H) || !t || t.id == null || t.id === a.id || (object ? t.hp != null && t.hp <= 0 : !live(t) || t.lf <= 0)) return;
    const R = stringRules(s), book = ((s.magentaStrings ||= { byOwner: {} }).byOwner[a.id] ||= { charges: 0, strung: [] });
    const known = book.strung.some((e) => (object ? e.object : e.id) === t.id), gains = book.gainedRound !== s.round && book.charges < R.charges;
    book.strung = [...book.strung.filter((e) => (object ? e.object : e.id) !== t.id), object ? { object: t.id } : { id: t.id, side: t.side }].slice(-R.strings);
    if (gains) book.charges += 1;
    if (book.gainedRound !== s.round) book.gainedRound = s.round;
    if (gains || !known) H.log(s, { kind: "effect", actor: a.id, target: object ? null : t.id, tiles: [[t.x, t.y]], text: `${a.name} strings ${object ? `the ${t.name || t.type}` : t.name}${gains ? ` and holds ${book.charges} charge${book.charges === 1 ? "" : "s"}` : ""}.`,
      why: [`Invisible Strings: up to ${R.strings} strings, one charge a round, ${R.charges} at most. A charge slips one attack he can see.`] });
  }
  // Nobody slips a blow from inside a hold, a stun, a grave, a feigned death or a lullaby (Soothed is this game's sleep, R-20261227-06; the blow that lands wakes him).
  const bound = (s, d) => !!((d.status?.grappled && !(d.status.grappled.untilRound < s.round)) || d.status?.held || d.status?.submission || d.status?.detained || d.status?.stun || d.status?.soothed || d.status?.asleep || d.status?.buried || d.status?.playingDead || d.status?.foldedAway || (d.status?.petrified && !(d.status.petrified.until < d.ownerTurns)) || d.soulless || d.husk);
  // One attack on him alone: a blow or a shot with no area of its own, a technique that covers one target and names him, a card's blow, or a parry's return fire.
  function aimedAt(d, inst, opts) {
    if (opts?.returnFire || opts?.aimed) return true;   // aimed: a card's blow, which has no area to read (engine/cards.js)
    if (!inst || inst.directHit || inst.fromHiding || opts?.bleedOut) return false;
    if (!inst.area) return inst.delivery === "contact" || inst.delivery === "line";
    return inst.area.shape === "single" && ((inst.targets || []).includes(d.id) || (!!inst.aim && inst.aim[0] === d.x && inst.aim[1] === d.y));
  }
  // Would he slip it? Never in a preview: the computer, and a player reading a forecast, see the blow as if it lands, so his charges can be drained.
  function slips(s, src, d, inst, potency, H, opts) {
    const book = stringsOf(s, d?.id);
    return !!book && !s.preview && book.charges > 0 && !book.hold && potency > 0 && !!src && (s.actors[src.id] === src || src.form === "unit") && src.id !== d.id
      && stringer(s, d, H) && aimedAt(d, inst, opts) && !bound(s, d) && sight(s, d, src, H);
  }
  const slipped = (inst, d) => !!inst?.slippedBy?.includes(d?.id);
  function slip(s, src, d, inst, potency, H, opts) {
    if (slipped(inst, d)) return true;   // the rest of the same attack: one charge covers all its parts
    if (!slips(s, src, d, inst, potency, H, opts)) return false;
    const book = stringsOf(s, d.id), R = stringRules(s);
    book.charges -= 1;
    if (inst) (inst.slippedBy ||= []).push(d.id);
    if (s.actors[src.id] === src) src.ego = Math.min(1, Math.max(0, (src.ego ?? 0.5) - R.whiff));   // an animal has no nerve to lose
    H.log(s, { kind: "effect", slip: true, actor: d.id, target: src.id, tiles: [[d.x, d.y]], text: `${d.name} slips ${inst?.name ? `${src.name}'s ${inst.name}` : s.actors[src.id] === src ? "the blow" : `${src.name}'s attack`} along a string (${book.charges} charge${book.charges === 1 ? "" : "s"} left).`,
      why: ["Invisible Strings: a charge slips one attack on him alone from someone he can see, for no action points and no reaction.", "Areas, direct hits, lasting harm and unseen attackers get through, and so does anything while he is held, stunned or otherwise helpless."] });
    return true;
  }
  // An animal's attack on him alone, seen from the tile it came from: the animal may have moved on or left since. A burst is an area, and an ambush from cover is one he never saw. The animals' phase has already moved
  // him by the time its blows reach the fight, so a slipped shove is taken back, unless something else has stepped onto his tile since.
  function slipAnimal(s, animal, d, ev, H) {
    if (animal?.form !== "unit" || ev.burst || ev.unseen || !slip(s, { ...animal, x: ev.from[0], y: ev.from[1] }, d, null, ev.damage, H, { aimed: true })) return false;
    if (ev.push && ev.stood) {
      const x = d.x - ev.push[0] + ev.stood[0], y = d.y - ev.push[1] + ev.stood[1];
      if (!H.actorAt(s, x, y) && !(s.wild || []).some((w) => w.form === "unit" && H.footprint(w).some(([wx, wy]) => wx === x && wy === y))) { d.x = x; d.y = y; H.refreshDrowning?.(s, d, "stands in water"); }
    }
    return true;
  }
  function breakStrings(s, ownerId, gone, why, H) {
    const book = stringsOf(s, ownerId), a = s.actors[ownerId]; if (!book) return;
    for (const e of book.strung.filter(gone)) {
      const t = strungThing(s, e); book.strung = book.strung.filter((x) => x !== e);
      if (a && t && !t.defeated) H?.log?.(s, { kind: "effect", actor: ownerId, target: e.id ?? null, text: `${a.name}'s string on ${e.object != null ? `the ${t.name || t.type}` : t.name} ${why}.` });
    }
  }
  function settleStrings(s, H) {
    for (const ownerId of Object.keys(s.magentaStrings?.byOwner || {})) {
      const a = s.actors[ownerId];
      if (!stringer(s, a, H)) { delete s.magentaStrings.byOwner[ownerId]; continue; }
      breakStrings(s, ownerId, (e) => { const t = strungThing(s, e); return !t || (e.id != null && (!live(t) || t.side !== e.side)) || !H.dreamSame(s, a.x, a.y, t.x, t.y); }, "comes loose", H);
    }
  }
  function turnEnd(s, a, H) {   // out of his sight at the end of his turn
    if (!a || !stringsOf(s, a.id) || s.preview) return;
    breakStrings(s, a.id, (e) => { const t = strungThing(s, e); return !t || (e.id != null && !!t.status?.concealed) || !H.hasSight(s, a.x, a.y, t.x, t.y); }, "breaks: out of sight", H);
  }
  function roundEnd(s, H) {   // stretched too far when the round ends
    for (const ownerId of Object.keys(s.magentaStrings?.byOwner || {})) { const a = s.actors[ownerId];
      if (a) breakStrings(s, ownerId, (e) => { const t = strungThing(s, e); return !t || H.dist(s, a.x, a.y, t.x, t.y) > stringRules(s).reach; }, "snaps: stretched too far", H); }
  }
  // Everything `by` could cut from where they stand: a hostile Magenta's string on them or on something beside them.
  function cuttable(s, by, H) {
    const out = [];
    for (const [ownerId, book] of Object.entries(s.magentaStrings?.byOwner || {})) { const a = s.actors[ownerId];
      if (!live(a) || !live(by) || a.side === by.side) continue;
      for (const e of book.strung) { const t = strungThing(s, e); if (t && H.dist(s, by.x, by.y, t.x, t.y) <= 1) out.push({ owner: ownerId, ...(e.object != null ? { object: e.object } : { target: e.id }), name: e.object != null ? `the ${t.name || t.type}` : t.id === by.id ? "yourself" : t.name, by: a.name }); }
    }
    return out;
  }
  function cut(s, by, act, H) {
    const hit = cuttable(s, by, H).find((c) => c.owner === act.owner && (act.object != null ? c.object === act.object : c.target === act.target));
    if (!hit) return "Stand beside what is strung to cut its string.";
    const no = H.spendTempo(s, by, stringRules(s).cutAp, "Cut a string"); if (no) return no;
    const book = stringsOf(s, hit.owner);
    book.strung = book.strung.filter((e) => (hit.object != null ? e.object !== hit.object : e.id !== hit.target));
    H.log(s, { kind: "act", actor: by.id, target: hit.owner, text: `${by.name} cuts ${hit.by}'s string on ${hit.target === by.id ? "their own body" : hit.name}.`, why: [`Cut a string: ${stringRules(s).cutAp} AP from beside what is strung. His charges stay.`] });
  }
  function hold(s, a, act, H) {
    if (!stringer(s, a, H)) return "Only someone with Invisible Strings can do that.";
    const book = ((s.magentaStrings ||= { byOwner: {} }).byOwner[a.id] ||= { charges: 0, strung: [] });
    if (!!book.hold === !!act.hold) return act.hold ? "The charges are already held back." : "The charges are already in use.";
    if (act.hold) book.hold = true; else delete book.hold;
    return null;
  }
  // MS3, the pull (R-20261205-37): one charge and pullAp put him beside what is strung, or a strung unit beside him. Nothing between counts.
  const bodyOf = (t, H) => (H.footprint ? H.footprint(t) : [[t.x, t.y]]);
  const gap = (s, a, t, H) => Math.min(...bodyOf(t, H).map(([x, y]) => H.dist(s, a.x, a.y, x, y)));
  // The open tiles a pull can land on: beside the strung thing for him, beside him for a strung unit.
  function landings(s, a, t, self, H) {
    const mover = self ? a : t, still = self ? bodyOf(t, H) : [[a.x, a.y]], out = [];
    for (const [cx, cy] of still) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx, y = cy + dy;
      if (H.dist(s, cx, cy, x, y) !== 1 || !H.inside(s, x, y) || (x === mover.x && y === mover.y) || out.some((p) => p[0] === x && p[1] === y)) continue;
      const wall = H.barrierAt(s, x, y), who = H.actorAt(s, x, y);
      if (H.tileAt(s, x, y).blocksMove || (wall && !wall.passable) || (who && who.id !== mover.id) || (s.wild || []).some((w) => w.form === "unit" && w.id !== mover.id && bodyOf(w, H).some(([bx, by]) => bx === x && by === y))) continue;
      if (!H.dreamSame(s, mover.x, mover.y, x, y) || (H.sized(mover) && !H.footOpen(s, mover, x, y, "move"))) continue;
      if (self && Orgonite()?.teleportBlocked(s, [a.x, a.y], [x, y])) continue;
      out.push([x, y]);
    }
    return out;
  }
  // A live orgonite tower grounds a leap he chooses, at either end (OT1); being dragged is nobody's leap.
  const reqOrgonite = () => require("../orgonite/orgonite.js"), Orgonite = () => (typeof module === "object" && module.exports ? reqOrgonite() : globalThis.ConceptCombatOrgonite) || null;   // read lazily: the page loads it later
  // Why this string can't be pulled now, or null. Nothing is spent on a refusal.
  function pullRefusal(s, a, e, self, H) {
    const R = stringRules(s), t = strungThing(s, e), book = stringsOf(s, a.id), on = (k) => a.status?.[k] && (a.status[k].until == null || a.status[k].until >= a.ownerTurns);
    if (on("detained")) return "Detained: no actions until the hold ends.";   // as for his Strike and his techniques; roots, tangles and grapples don't stop a pull
    if (on("petrified")) return "Petrified: stone cannot move.";
    if (!t) return "That string holds nothing any more.";
    if (!(book.charges > 0)) return "No charge left: string something in a new round for one.";
    if (t.status?.buried) return `${t.name} is buried: dig them out first.`;
    if (a.status?.warpRun) return `${a.name} is committed to the Alcubierre Run and cannot move until it lands.`;
    if (gap(s, a, t, H) > R.pull) return `A pull reaches ${R.pull} tiles.`;
    if (e.object != null ? !H.hasSight(s, a.x, a.y, t.x, t.y) || !H.dreamSame(s, a.x, a.y, t.x, t.y) : !sight(s, a, t, H)) return "You need to see what is on the string.";
    if (!self) {
      if (e.object != null) return "An object stays put: pull yourself to it.";
      if (t.side !== a.side) {   // dragging a foe is an attack: what stops a Shove stops this
        const no = H.Parley?.blocks(s, a, t) || H.Parley?.blocks(s, t, a) || (hostile(s, a, t, H) ? null : `${t.name} is not in this fight with you.`)
          || (a.status?.soothed ? "Soothed: hostile actions are unavailable this turn." : null) || H.Courtroom?.violenceGate(s, H, a) || H.holdFireRefusal?.(s, a, true) || H.Presence?.aimRefusal(a, t)
          || (on("crownEntranced") ? "Held in place: you cannot attack until it ends." : null);
        if (no) return no;
      }
    }
    return landings(s, a, t, self, H).length ? null : self && Orgonite()?.teleportBlocked(s, [a.x, a.y], [t.x, t.y]) ? Orgonite().COPY.leapRefusal : self ? `There is no open tile beside ${e.object != null ? "it" : t.name}.` : "There is no open tile beside you.";
  }
  function pull(s, a, act, H) {
    if (!stringer(s, a, H)) return "Only someone with Invisible Strings can do that.";
    const self = !!act.self, R = stringRules(s), book = stringsOf(s, a.id), e = (book?.strung || []).find((x) => (act.object != null ? x.object === act.object : x.id === act.target));
    if (!e) return "Nothing of yours is strung there.";
    const no = pullRefusal(s, a, e, self, H); if (no) return no;
    const t = strungThing(s, e), name = e.object != null ? `the ${t.name || t.type}` : t.name;
    const to = landings(s, a, t, self, H).find((p) => p[0] === act.to?.[0] && p[1] === act.to?.[1]);
    if (!to) return `Choose an open tile beside ${self ? name : "you"}.`;
    const spent = H.spendTempo(s, a, R.pullAp, "Pull a string"); if (spent) return spent;
    book.charges -= 1;
    const mover = self ? a : t, from = [mover.x, mover.y], before = gap(s, a, t, H), left = `${book.charges} charge${book.charges === 1 ? "" : "s"} left`;
    H.log(s, { kind: "act", actor: a.id, target: e.object != null ? null : t.id, tiles: [from, to], text: self ? `${a.name} pulls along the string to ${name} (${left}).` : `${a.name} pulls ${name}'s string (${left}).`,
      why: [`Invisible Strings: one charge and ${R.pullAp} AP. Walls, bodies and ground between don't matter, and nobody gets a swing at the one who leaves. The tile they land on still does what it does.`] });
    if (self) {
      a.x = to[0]; a.y = to[1]; a.relocatedRound = s.round;
      H.applyEntryEffects(s, a, a, to[0], to[1], "lands on", from);
      return null;
    }
    H.carry(s, a, t, to[0], to[1], { distance: H.dist(s, from[0], from[1], to[0], to[1]), via: { name: "the string", done: "pulled", channel: "nigredo", inst: { ability: "pullString" } } });
    const reach = H.strikeRange(s, a);
    if (!live(a) || !live(t) || t.lf <= 0 || before <= reach || gap(s, a, t, H) > reach || !hostile(s, a, t, H)) return null;
    H.log(s, { kind: "trigger", actor: a.id, target: t.id, ability: "opportunity", text: `${a.name} reels ${t.name} in and takes a free swing.` });
    H.strikeTarget(s, a, t, { name: "Reeling swing", ability: "opportunity", concept: null, delivery: "contact", damageType: "nigredo", range: reach }, s.rules.opportunity?.potency ?? 6, ["Pulled into reach: one free swing, for no action points and no reaction."]);
    return null;
  }
  // Menu rows (ui.js): the charge count with its switch for whoever has the trait, and a cut for whoever stands beside a string.
  function rows(s, p, H) {
    const R = stringRules(s), out = []; if (!R || !p) return out;
    if (stringer(s, p, H)) { const book = stringsOf(s, p.id), n = book?.charges || 0, held = !!book?.hold;
      out.push({ id: "strings:hold", ap: 0, label: `Strings: ${n} of ${R.charges} charges · ${held ? "held back" : n ? "slipping blows" : "nothing to slip with"}`, act: { type: "holdStrings", actor: p.id, hold: !held },
        why: `${held ? "You take hits and keep your charges. Choose this to slip attacks again." : "Each charge slips the next attack on you alone from someone you can see. Choose this to hold them back."} Free. Strike, shove, grab, Palm or hit with a technique for one charge a round. ${book?.strung.length || 0} of ${R.strings} strings out.` }); }
    if (stringer(s, p, H)) (stringsOf(s, p.id)?.strung || []).forEach((e, i) => { const t = strungThing(s, e); if (!t) return;
      const name = e.object != null ? `the ${t.name || t.type}` : t.name, foe = e.object == null && t.side !== p.side;
      for (const self of e.object != null ? [true] : [true, false]) {
        const no = pullRefusal(s, p, e, self, H) || (p.tempo < R.pullAp ? `Needs ${R.pullAp} AP; you have ${p.tempo}.` : null);
        out.push({ id: `strings:pull:${i}:${self ? "self" : "them"}`, ap: R.pullAp, label: `${self ? `Pull yourself to ${name}` : `Pull ${name} to you`} · ${R.pullAp} AP, 1 charge`, off: !!no, tiles: no ? [] : landings(s, p, t, self, H),
          act: { type: "pullString", actor: p.id, self, ...(e.object != null ? { object: e.object } : { target: e.id }) },
          why: `${self ? `Land on an open tile beside ${name}, past anything between.` : `${name} lands on an open tile beside you, past anything between.${foe ? " From outside your reach, you get one free swing." : ""}`}${no ? ` ${no}` : ""}` });
      } });
    cuttable(s, p, H).forEach((c, i) => out.push({ id: `strings:cut:${i}`, ap: R.cutAp, label: `Cut ${c.by}'s string on ${c.name} · ${R.cutAp} AP`, off: p.tempo < R.cutAp, act: { type: "cutString", actor: p.id, owner: c.owner, ...(c.object != null ? { object: c.object } : { target: c.target }) },
      why: `The string comes off ${c.name}.${p.tempo < R.cutAp ? ` Needs ${R.cutAp} AP; you have ${p.tempo}.` : ""}` }));
    return out;
  }

  function threatOf(u) { return (u.lf || 0) + (u.maxLF || 0) * 0.01; }
  function aiValue(s, a, cand, H) {
    const id = cand.ability;
    if (id !== "palmTheThread") return null;
    if (!pair(a) || !live(a)) return 0;
    const t = cand.target && occupant(s, cand.target[0], cand.target[1]);
    if (!t || !linkLegal(s, a, t, H, PALM_RANGE)) return 0;
    const foes = Object.values(s.actors).filter((u) => live(u) && hostile(s, a, u, H));
    const lethal = foes.some((u) => u.lf <= 8 && H.dist(s, a.x, a.y, u.x, u.y) <= 4);
    if (lethal) return 0;
    const existing = threadOf(s, a.id);
    if (existing && existing.targetId === t.id) return 1;
    const attachable = Object.values(s.actors).filter((u) => linkLegal(s, a, u, H, PALM_RANGE));
    const biggest = attachable.reduce((best, u) => (threatOf(u) > threatOf(best) ? u : best), attachable[0]);
    const room = 6 - H.dist(s, a.x, a.y, t.x, t.y);
    const canSnap = a.tempo >= 60 && a.pf >= 10;
    const base = canSnap && room >= 1 ? 10 + room : 4;
    const hunt = biggest && t.id === biggest.id ? 8 : 0;
    const retarget = existing && existing.targetId !== t.id && biggest && t.id === biggest.id ? 6 : 0;
    return base + hunt + retarget;
  }

  function view(s, viewer, H) {
    const out = [];
    for (const [ownerId, th] of Object.entries(s.magentaThreads?.byOwner || {})) {
      const a = s.actors[ownerId], t = s.actors[th.targetId];
      if (!live(a) || !live(t)) continue;
      const vis = (!H || !viewer) || (H.hasSight(s, viewer.x, viewer.y, a.x, a.y) && H.hasSight(s, viewer.x, viewer.y, t.x, t.y));
      if (!vis) continue;
      out.push({ ownerId, targetId: th.targetId, from: [a.x, a.y], to: [t.x, t.y], tension: tensionOf(s, a, th, H || { dist: (st, x1, y1, x2, y2) => Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)) }), expiresOwnerTurn: th.expiresOwnerTurn });
    }
    return out;
  }

  return { abilities, PAIR, THREAD_MAX, TENSION_CAP, LOOK_LINE, has, pair, threadOf, announceHunt, openingOf, tensionOf, applyRange, manifest, price, beforeAbility, gateTarget, target, resolve, commit, onRespond, reconcile, turnStart, aiValue, view, book, betrayLegal, hostile, linkLegal,
    stringsOf, string, slips, slip, slipAnimal, slipped, turnEnd, roundEnd, cuttable, cut, hold, landings, pull, rows };
});
