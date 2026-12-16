"use strict";
// The Chef's Welcome and Guest Right (Chef spec, ready-to-review/claude-chef-hotbuild-spec/specs/CHEF.md sections 3, 5c, 12;
// slices W2 and W6). The room itself is banquet/banquet.js (W1, W3); this file is the technique's class-runtime sub-module:
//   target  - Welcome: Banquet.welcomeRefusal. Guest Right: an ally within 3, or a foe currently seated as this Chef's guest,
//             never himself, and that unit has not had Guest Right this battle (W7 raises the cap by one).
//   resolve - Welcome: stamp the cooldown, record the lean, open the room. Guest Right: stamp the ledger, put resist-4 /
//             heal-2 on the target for 2 outside rounds (the clock is s.round, which stands still inside the room).
//   aiValue - Welcome: section 12. Guest Right: a hurt ally (below 70% LF); never himself, never a gift to a foe;
//             a totem wake that covers as much as Guest Right on that ally wins (lift return, ingredient-totems-t2).
//   resistHit / turnEnd / turnStart - the first incoming blow each round loses 4 (not from the caster); heal 2 at the
//             receiver's turn end; an expired Guest Right clears.
// Sub-module convention (classes/class-runtime.js): each function returns null/false unless the ability is Welcome or Guest Right.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatChef = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const G = () => (typeof self !== "undefined" ? self : globalThis);
  const reqBanquet = () => require("../banquet/banquet.js"), reqMise = () => require("../mise/mise.js"), reqParley = () => require("../insight/parley.js"), reqCommunion = () => require("../terrain/communion.js");   // lazy: load order free
  const Banquet = () => (typeof module === "object" && module.exports ? reqBanquet() : G().ConceptCombatBanquet) || null;
  const Mise = () => (typeof module === "object" && module.exports ? reqMise() : G().ConceptCombatMise) || null;
  const Parley = () => (typeof module === "object" && module.exports ? reqParley() : G().ConceptCombatParley) || null;
  const Communion = () => (typeof module === "object" && module.exports ? reqCommunion() : G().ConceptCombatCommunion) || null;
  const IDS = new Set(["welcome", "guestRight", "chefsTable"]);
  // Section 12's provisional picks, flagged for the sim (section 13). Guest Right numbers are section 5c / 13.
  const RULES = {
    ai: { hurtBelow: 0.7, lowPhiBelow: 0.5, spareAfter: 3, rejectApLeft: 50, rejectDamageShare: 0.25,
      feedValue: 9, winOverValue: 16 },   // on the AI's damage scale: a meal that feeds him ~ a strong Strike; winning the guest over ~ a kill
    guestRight: { resist: 4, heal: 2, rounds: 2, perUnit: 1, range: 3, cost: 6, ap: 35, spareAfter: 3, hurtBelow: 0.7, hurtValue: 8 },
  };
  const live = (u) => !!u && !u.defeated && !u.escaped && !u.notArrived;
  const book = (s, hostId) => {
    const b = ((s.chef ||= {})[hostId] ||= { fed: {}, hostFed: 0, guestRight: {} });
    b.guestRight ||= {};
    b.fed ||= {};
    return b;
  };
  const usedRight = (s, host, unit) => book(s, host.id).guestRight[unit.id] || 0;
  const rightCap = (s, host, unit) => book(s, host.id).guestRightCap?.[unit.id] ?? RULES.guestRight.perUnit;

  function guestRightRefusal(s, a, t, H) {
    const R = RULES.guestRight;
    if (!live(a)) return "The host cannot grant Guest Right.";
    if (!t || !live(t)) return "Choose an ally within 3, or a guest at your table.";
    if (t.id === a.id) return "Guest Right is never for himself.";
    if (usedRight(s, a, t) >= rightCap(s, a, t)) return `${t.name} has already had Guest Right this battle.`;
    const B = Banquet(), guest = B?.isGuest?.(s, a, t);
    if (guest) return null;
    if (t.side !== a.side) return "Guest Right is for an ally, or a foe seated at your table.";
    if (H?.dist && H.dist(s, a.x, a.y, t.x, t.y) > R.range) return `Out of reach: an ally must be within ${R.range}.`;
    return null;
  }

  function grantGuestRight(s, a, t, H) {
    const R = RULES.guestRight, tea = H?.lensOf?.(a, "hospitality")?.id === "tea", rounds = R.rounds + (tea ? 1 : 0);
    book(s, a.id).guestRight[t.id] = usedRight(s, a, t) + 1;
    t.status ||= {};
    t.status.guestRight = { label: "Guest Right", by: a.id, until: s.round + rounds - 1, spentRound: null };
    H?.log?.(s, { kind: "effect", actor: a.id, target: t.id, text: `${a.name} grants ${t.name} Guest Right: resists ${R.resist} once a round (not from ${a.name}) and heals ${R.heal} at each turn end, for ${rounds} outside rounds.`, why: ["Guest Right: once per unit per battle; the round clock stands still while the table is open."] });
  }

  function resistHit(s, src, tgt, inst) {
    const g = tgt?.status?.guestRight, R = RULES.guestRight;
    if (!g || s.round > g.until) return null;
    if (src && src.id === g.by) return null;
    if (g.spentRound === s.round) return null;
    if (!s.preview) g.spentRound = s.round;
    return { amount: R.resist, note: `${tgt.name} holds Guest Right: the first blow this round is −${R.resist}.` };
  }

  function turnEnd(s, a, log) {
    const g = a?.status?.guestRight, R = RULES.guestRight;
    if (!g || a.defeated || s.round > g.until) return;
    const got = Math.min(R.heal, Math.max(0, a.maxLF - a.lf));
    if (got > 0) { a.lf += got; log?.(s, { kind: "effect", actor: a.id, text: `${a.name} is tended under Guest Right: +${got} LF.`, why: [`Guest Right: heals ${R.heal} at each of its turn ends.`] }); }
  }

  function turnStart(s) {
    for (const u of Object.values(s.actors || {})) {
      const g = u?.status?.guestRight;
      if (g && s.round > g.until) delete u.status.guestRight;
    }
  }
  const tables = (H) => (H?.C ? { abilities: H.C.abilities, abilitiesOf: (u) => H.abilitiesOf?.(u) || [] } : null);

  function target(s, a, m, tx, ty, H) {
    const id = m.id || m.ability; if (!IDS.has(id)) return null;
    if (id === "chefsTable") {
      const Bm = Banquet(); if (!Bm) return { ok: false, error: "The table cannot be set." };
      if (tx == null || !H.inside(s, tx, ty) || tx !== a.x || ty !== a.y) return { ok: false, error: "The table is set where the Chef stands." };
      const why = Bm.tableRefusal(s, a, H);
      return why ? { ok: false, error: why } : { ok: true, tiles: [[tx, ty]], targets: [a.id] };
    }
    if (id === "guestRight") {
      if (tx == null || !H.inside(s, tx, ty)) return { ok: false, error: "Choose an ally within 3, or a guest at your table." };
      const t = H.actorAt(s, tx, ty);
      const why = guestRightRefusal(s, a, t, H);
      return why ? { ok: false, error: why } : { ok: true, tiles: [[tx, ty]], targets: [t.id] };
    }
    const B = Banquet(); if (!B) return { ok: false, error: "The table cannot be set." };
    if (tx == null || !H.inside(s, tx, ty)) return { ok: false, error: "Choose a guest: a foe within 3 that you can see." };
    const guest = H.actorAt(s, tx, ty);
    const why = B.welcomeRefusal(s, a, guest, H);
    return why ? { ok: false, error: why } : { ok: true, tiles: [[tx, ty]], targets: [guest.id] };
  }

  // Chef's Table seating service (W7): every seated unit may have Guest Right once more,
  // and every seated ally keeps Guest Right now.
  function seatTable(s, a, seatedIds, H) {
    const R = RULES.guestRight, bk = book(s, a.id);
    bk.guestRightCap ||= {};
    for (const id of seatedIds) bk.guestRightCap[id] = (bk.guestRightCap[id] ?? R.perUnit) + 1;
    for (const id of seatedIds) {
      const u = s.actors[id];
      if (u && id !== a.id && u.side === a.side && live(u)) grantGuestRight(s, a, u, H);
    }
  }

  function resolve(s, a, inst, H) {
    if (!IDS.has(inst.ability)) return false;
    if (inst.ability === "chefsTable") {
      const Bm = Banquet(); if (!Bm) { H.log(s, { kind: "act", actor: a.id, fizzled: true, text: "Chef's Table fizzles: the table cannot be set." }); return true; }
      const why = Bm.tableRefusal(s, a, H);
      if (why) { H.log(s, { kind: "act", actor: a.id, fizzled: true, text: `Chef's Table fizzles: ${why}` }); return true; }
      const t = Bm.openTable(s, a, H);
      if (!t.ok) { H.log(s, { kind: "act", actor: a.id, fizzled: true, text: `Chef's Table fizzles: ${t.reason}` }); return true; }
      seatTable(s, a, t.seated, H);
      s.film.lean = {};
      for (const gid of t.guests) s.film.lean[gid] = Bm.guestLean(s, s.actors[gid], a, tables(H)).choice;
      return true;
    }
    if (inst.ability === "guestRight") {
      const [tx, ty] = inst.tiles?.[0] || [];
      const t = tx == null ? null : H.actorAt(s, tx, ty);
      const why = guestRightRefusal(s, a, t, H);
      if (why) { H.log(s, { kind: "act", actor: a.id, fizzled: true, text: `Guest Right fizzles: ${why}` }); return true; }
      grantGuestRight(s, a, t, H);
      if (a.side === "player") { s.teaUses ||= { tech: 0, ult: 0 }; s.teaUses.tech += 1; }
      return true;
    }
    const B = Banquet(), [tx, ty] = inst.tiles?.[0] || [];
    const guest = tx == null ? null : H.actorAt(s, tx, ty);
    const why = B ? B.welcomeRefusal(s, a, guest, H) : "The table cannot be set.";
    if (why) { H.log(s, { kind: "act", actor: a.id, fizzled: true, text: `Welcome fizzles: ${why}` }); return true; }
    const lean = B.guestLean(s, guest, a, tables(H)).choice;
    B.markWelcome(s, a);
    const r = B.open(s, a, guest, H);
    if (!r.ok) { H.log(s, { kind: "act", actor: a.id, fizzled: true, text: `Welcome fizzles: ${r.reason}` }); return true; }
    s.film.lean = { [guest.id]: lean };
    if (a.side === "player") { s.teaUses ||= { tech: 0, ult: 0 }; s.teaUses.tech += 1; }
    return true;
  }

  // Chef's Table value (W7, section 6 + R-20261202-18 contact rows): the room for everyone.
  // Gate: a crowd worth seating (2+ eligible foes; or 1 foe + a hurt ally; or 2+ hurt allies),
  // a full ultimate bar, 16 ΦF spare and 50 AP to spend.
  // Value: per eligible foe, the predicted meal (feed + winning over) or the predicted reject
  // brawl (the same strike estimate as Welcome's reject branch); per hurt ally the Guest Right
  // value they keep from the table. A legal totem wake covering the whole table yields it
  // (the same legality walk as Guest Right). Builder's picks (R2): the brawl estimate, the
  // weakest-ally bar (no one-shot on a fresh weakest ally), the crowd gate.
  function tableValue(s, a, H) {
    const B = Banquet(); if (!B) return 0;
    const R = RULES.guestRight, T = RULES.ai;
    const dist = H.dist || ((st, x1, y1, x2, y2) => Math.abs(x1 - x2) + Math.abs(y1 - y2));
    const in3 = (u) => !H.dist || H.dist(s, a.x, a.y, u.x, u.y) <= 3;
    const foes = Object.values(s.actors).filter((u) => u.id !== a.id && live(u) && u.side !== a.side)
      .filter((u) => in3(u) && !B.welcomeRefusal(s, a, u, H, true));
    const hurt = Object.values(s.actors).filter((u) => u.id !== a.id && live(u) && u.side === a.side)
      .filter((u) => in3(u) && u.lf < u.maxLF * R.hurtBelow);
    if (!((foes.length >= 2) || (foes.length >= 1 && hurt.length >= 1) || hurt.length >= 2)) return 0;
    if ((a.ultimateCharge ?? 0) < (s.rules.ultimateChargeMax || 100)) return 0;
    if ((a.pf || 0) - 16 < T.spareAfter) return 0;
    if ((a.tempo || 0) < 50) return 0;
    const C = tables(H);
    const strikeAp = s.rules?.actionCosts?.strike || 25;
    const potency = (s.rules?.strike?.potency || 0) + (Mise()?.strikeBonus ? Mise().strikeBonus(s, a) : 0);
    const raw = Math.floor(((a.tempo || 0) - 50) / strikeAp) * potency;
    const alliesIn = Object.values(s.actors).filter((u) => u.id !== a.id && live(u) && u.side === a.side && in3(u));
    const weakest = alliesIn.length ? Math.min(...alliesIn.map((u) => u.maxLF)) : null;
    let v = hurt.length * R.hurtValue;
    for (const foe of foes) {
      const lean = B.guestLean(s, foe, a, C);
      if (lean.choice === "accept") {
        const winsOver = !!Parley()?.reasonable?.(s, foe) && lean.surrenders === 1;
        v += T.feedValue + (winsOver ? T.winOverValue : 0);
      } else {
        if (raw < foe.lf * T.rejectDamageShare) return 0;   // the reject rule must pay for every rejecter
        const foeTurn = Math.max(foe.tempo || 0, s.rules.actionPointsPerTurn || 100);
        const foeRaw = Math.floor(foeTurn / strikeAp) * (s.rules?.strike?.potency || 0);
        if (weakest != null && foeRaw >= weakest) return 0;   // never face his weakest allies (a fresh turn's strikes must not one-shot the weakest seated ally)
        v += raw;
      }
    }
    const CM = Communion();
    if (CM?.wakeValue && CM.totemOf && CM.canCommuneIngredient && CM.canWakeIngredients?.(a)) {
      const h = { dist, isCook: (u) => u.character === "chef" || u.classId === "chef", reach: () => s.rules.moveBudget ?? 4 };
      const items = (a.inventory || []).map((item) => ({ item, distance: 0 }));
      for (const pk of s.arena?.pickups || []) items.push({ item: pk.item, distance: dist(s, a.x, a.y, pk.x, pk.y) });
      for (const { item, distance } of items) {
        const legal = CM.canCommuneIngredient({ unit: a, item, ap: a.tempo || 0, pf: a.pf || 0, usedThisTurn: a.totemWokeTurn === a.ownerTurns, dist: distance });
        if (legal.ok && CM.wakeValue(s, a, item, h) >= v) return 0;   // a usable wake covers the whole table
      }
    }
    return v;
  }

  function aiValue(s, a, cand, H) {
    if (!IDS.has(cand.ability)) return null;
    if (cand.ability === "guestRight") {
      if (!cand.target) return 0;
      const t = H.actorAt(s, cand.target[0], cand.target[1]);
      if (guestRightRefusal(s, a, t, H)) return 0;
      const R = RULES.guestRight, cost = H.C?.abilities?.guestRight?.cost ?? R.cost;
      if ((a.pf || 0) - cost < R.spareAfter) return 0;
      if (t.side !== a.side) return 0;
      if (t.lf > t.maxLF * R.hurtBelow) return 0;
      const v = R.hurtValue;   // one hurt ally on the damage scale; the 12 LF kit is the effect, not a second add (chargeBuild was beating a 4-ally totem wake)
      const CM = Communion();
      // Yield only when a wake is actually legal (canWakeIngredients; also turn, range, AP, ΦF via canCommuneIngredient).
      if (CM?.wakeValue && CM.totemOf && CM.canCommuneIngredient && CM.canWakeIngredients?.(a)) {
        const dist = H.dist || ((st, x1, y1, x2, y2) => Math.abs(x1 - x2) + Math.abs(y1 - y2));
        const h = { dist, isCook: (u) => u.character === "chef" || u.classId === "chef", reach: () => s.rules?.moveBudget ?? 4 };
        const items = (a.inventory || []).map((item) => ({ item, distance: 0 }));
        for (const pk of s.arena?.pickups || []) items.push({ item: pk.item, distance: dist(s, a.x, a.y, pk.x, pk.y) });
        for (const { item, distance } of items) {
          const legal = CM.canCommuneIngredient({ unit: a, item, ap: a.tempo || 0, pf: a.pf || 0, usedThisTurn: a.totemWokeTurn === a.ownerTurns, dist: distance });
          if (legal.ok && CM.wakeValue(s, a, item, h) >= v) return 0;   // a usable group wake covers more than Guest Right on one ally
        }
      }
      return v;
    }
    if (cand.ability === "chefsTable") return tableValue(s, a, H);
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

  return { RULES, IDS, target, resolve, aiValue, guestRightRefusal, grantGuestRight, resistHit, turnEnd, turnStart, seatTable, tableValue };
});
