"use strict";
// Clown SA4a (claude-twice-stated-applied-spec): Folding + Collage kit, Slapstick and Pratfall Timing.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatClown = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FOLD = "folding", COLL = "collage", DEC = "deception";
  const PAIR = [FOLD, COLL], JACK_PAIR = [FOLD, DEC];
  const POCKET = [-99, -99];
  const FOLD_RANGE = 4, PIE_RANGE = 4, TRIP_RANGE = 1, PROP_RANGE = 3, SINK_R = 4, JACK_R = 2;
  const PIE_POT = 4, PIE_STUN = 20, PROP_POT = 8, PROP_PF = 6, PROP_STEP = 2;
  const SINK_POT = 10, SINK_PUSH = 2, SINK_HEAL = 6, JACK_POT = 8;
  const SLAP_MOVE = 2, PRATFALL = 2, PRATFALL_MIN = 10;
  const live = (u) => !!u && !u.defeated && !u.notArrived && !u.escaped && !u.status?.foldedAway;
  const pair = (a) => a && a.primary === FOLD && a.secondary === COLL;
  const jackPair = (a) => a && a.primary === FOLD && a.secondary === DEC;
  const isClown = (a) => !!a && (a.character === "clown" || pair(a) || !!a.passives?.slapstick || !!a.passives?.pratfall_timing);
  const occupant = (s, tx, ty) => Object.values(s.actors || {}).find((u) => live(u) && u.x === tx && u.y === ty) || null;
  const dist = (s, x1, y1, x2, y2, H) => (H?.dist ? H.dist(s, x1, y1, x2, y2) : Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)));
  const def = (name, concepts, tier, range, more) => ({
    name, concepts, tier, range, cost: more.cost ?? 4, potency: more.potency ?? 0, channel: more.channel ?? null,
    delivery: more.delivery || "line", target: more.target || "enemy", area: more.area || { shape: "single" },
    effect: more.effect || "classEffect", classKind: "clown", effectCategory: more.effectCategory || "conditional",
    mechanism: more.mechanism, targetRule: more.targetRule, prerequisites: more.prerequisites || "Folding + Collage equipped.",
    actionCost: more.actionCost ?? (tier === "ultimate" ? 50 : tier === "refined" ? 35 : 25),
    phiForceCost: more.cost ?? 4, potencyDefinition: more.potencyDefinition, timing: more.timing || "immediate",
    expiry: more.expiry || "Instant.",
    dependencies: ["classes/clown.js"],
    price: more.price, counter: more.counter, teaches: more.teaches, newEffect: more.newEffect || more.mechanism,
    pairOnly: more.pairOnly !== false, pairs: more.pairs || [PAIR], ...more
  });
  const abilities = {
    foldAway: def("Fold Away", [FOLD], "basic", FOLD_RANGE, {
      cost: 5, potency: 0, target: "ally", delivery: "placed", effect: "classEffect",
      reactive: true, freeFirst: "turn", freeFirstFor: ["clown"],
      reveal: "A willing ally leaves the board until your next turn start, then pops out adjacent. Stun or drop you and the pocket spills at once.",
      mechanism: "Fold a willing ally into a pocket: they leave the board until your next turn start, then pop out adjacent, or at once if the Clown falls.",
      potencyDefinition: "No damage. The body is gone from occupancy until it pops adjacent to you, or at once if you are Stunned.",
      targetRule: "One living allied body within 4, same Dream, not already pocketed. Yourself is not a legal fold.",
      price: "5 ΦF, 25 AP; the first Fold Away you cast on your own turn each round is free (answers pay full).",
      counter: "Stun the Clown: the pocket pops early. Occupied tiles around the Clown leave nowhere to land.",
      teaches: "A body can be a napkin: folded away, then snapped back beside the gag.",
      newEffect: "status.foldedAway pocket; occupancy at an off-board tile until pop"
    }),
    pie: def("Pie", [FOLD], "refined", PIE_RANGE, {
      cost: 4, potency: PIE_POT, channel: "albedo", damageType: "albedo", effect: "damage",
      delivery: "line", target: "enemy", stunTempo: PIE_STUN,
      reveal: "A pie in the face: 4 albedo and Dazed (20 AP).",
      mechanism: "Throw a pie at range 4: 4 damage and the target is Dazed 1 (20 AP queued).",
      potencyDefinition: "4 albedo. Dazed is 20 stun tempo, not a skip-turn Stun.",
      targetRule: "One visible hostile within 4.",
      price: "4 ΦF, 35 AP.",
      counter: "Stay outside 4, Guard, or break sight.",
      teaches: "A pie is a joke with a number: it staggers, it does not pocket.",
      newEffect: "damage 4 albedo + stunTempo 20"
    }),
    slapstickTrip: def("Slapstick", [COLL], "basic", TRIP_RANGE, {
      cost: 3, potency: 0, target: "enemy", delivery: "contact", effect: "classEffect",
      reveal: "Trip an adjacent enemy: Pushed 1 and Prone.",
      mechanism: "A planted foot and a pulled rug: one tile of knock and they hit the floor.",
      potencyDefinition: "No damage. Knock 1 and Prone until their next turn start.",
      targetRule: "One adjacent hostile.",
      price: "3 ΦF, 25 AP.",
      counter: "Stay off the adjacent tile; resist the shove.",
      teaches: "The fall is the gag: Prone is a real skip-move, and a Clown who falls this way gets the Slapstick bonus.",
      newEffect: "knock 1 + status.prone"
    }),
    propComedy: def("Prop Comedy", [COLL], "refined", PROP_RANGE, {
      cost: PROP_PF, potency: PROP_POT, channel: "nigredo", damageType: "nigredo", effect: "damage",
      delivery: "line", target: "enemy",
      reveal: "A junk cannon in a line of 3: 8 nigredo. Each extra cast this battle costs +2 ΦF unless you spend 1 Inspiration.",
      mechanism: "Assemble a prop cannon from battlefield junk: 8 damage in a line of 3.",
      potencyDefinition: "8 nigredo, line 3. Escalates +2 ΦF per extra cast; 1 Inspiration skips the escalate for that cast.",
      targetRule: "One hostile in a line of 3.",
      price: "6 ΦF the first time, then +2 ΦF each extra cast, 35 AP. Spend 1 Inspiration to keep the 6.",
      counter: "Step off the line; drain Inspiration so the price climbs.",
      teaches: "The same gag costs more each time you tell it, unless the room is already laughing.",
      newEffect: "line 8; escalate +2 ΦF or spend 1 Inspiration"
    }),
    kitchenSink: def("Kitchen Sink", [FOLD, COLL], "ultimate", 0, {
      cost: 16, potency: SINK_POT, channel: "nigredo", damageType: "nigredo", effect: "classEffect",
      merge: true, delivery: "field", target: "self", area: { shape: "radius", radius: SINK_R },
      timing: "announced", announce: "And now... EVERYTHING!",
      reveal: "It only reaches 4 tiles; the tent has walls.",
      mechanism: "Merge: the pocket turns out and the assembled junk lands on everyone at once.",
      potencyDefinition: "All enemies within 4 take 10, are Pushed 2 and Prone; all allies within 4 heal 6.",
      targetRule: "All enemies and allies within 4 tiles of the Clown.",
      price: "16 ΦF, 50 AP; announce it and accept the response window.",
      counter: "Spread out; Stun the Clown before the bar fills.",
      teaches: "Everything, everywhere, all at once, all within arm's reach.",
      newEffect: "classEffect: clownKitchenSink",
      prerequisites: "Folding AND Collage equipped."
    }),
    jackInTheBox: def("Jack in the Box", [FOLD, DEC], "ultimate", 0, {
      cost: 16, potency: JACK_POT, channel: "nigredo", damageType: "nigredo", effect: "classEffect",
      merge: true, delivery: "field", target: "self", area: { shape: "radius", radius: JACK_R },
      timing: "announced", announce: "Surprise!",
      pairOnly: true, pairs: [JACK_PAIR],
      prerequisites: "Folding AND Deception equipped.",
      reveal: "Pocketed bodies pop on the tiles they land, 8 in radius 2; an empty box still bursts at your feet.",
      mechanism: "Wheelhouse merge: the pocket is a jack-in-the-box. Folding hides the body, Deception times the pop.",
      potencyDefinition: "Each pocketed ally pops adjacent and deals 8 nigredo in radius 2. No pocket: 8 in radius 2 around you.",
      targetRule: "Self. Pops this Clown's folded-away bodies, or bursts at your tile if the pocket is empty.",
      price: "16 ΦF, 50 AP; announce it and accept the response window.",
      counter: "Stun the Clown before the bar fills; stand outside 2 of the landing tile.",
      teaches: "The same fold, told as a lie: they thought the box was empty.",
      newEffect: "classEffect: clownJackInTheBox"
    })
  };

  function emptyAdj(s, x, y, H) {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (H?.inside && !H.inside(s, nx, ny)) continue;
      if (H?.tileAt?.(s, nx, ny)?.blocksMove) continue;
      if (H?.actorAt ? H.actorAt(s, nx, ny) : occupant(s, nx, ny)) continue;
      if (H?.barrierAt?.(s, nx, ny)?.blocksMove) continue;
      return [nx, ny];
    }
    return null;
  }
  function grantSlapstick(s, a, H) {
    if (!isClown(a) || a.defeated || s?.preview) return;
    const until = (a.ownerTurns || 0) + 2;
    const already = a.status.moveAdd?.label === "Slapstick" && a.status.moveAdd.expiresAt >= until;
    a.status.moveAdd = { label: "Slapstick", owner: a.id, amount: SLAP_MOVE, expiresAt: until };
    if (!already) H?.inspire?.(s, a, 1, "The gag landed.");
    H?.log?.(s, { kind: "effect", actor: a.id, text: `${a.name} turns the fall into a run: +${SLAP_MOVE} move on their next turn${already ? "" : ", +1 Inspiration"}.`,
      why: ["Slapstick: Pushed or knocked Prone grants +2 movement on the next turn only, and +1 Inspiration once per gag."] });
  }
  function setProne(s, u, H) {
    if (!u || u.defeated) return;
    u.status.prone = { label: "Prone", owner: u.id, expiresAt: (u.ownerTurns || 0) + 1 };
    H?.log?.(s, { kind: "status", actor: u.id, text: `${u.name} is Prone: they cannot move until their next turn.`,
      why: ["Prone skips move until the owner's next turn start."] });
    if (isClown(u)) grantSlapstick(s, u, H);
  }
  function pocketOf(s, clownId) {
    return Object.values(s.actors || {}).filter((u) => u?.status?.foldedAway?.by === clownId);
  }
  function foldIn(s, a, t, H) {
    t.status.foldedAway = { label: "Folded Away", by: a.id, from: [t.x, t.y], expiresAt: (a.ownerTurns || 0) + 1 };
    t.x = POCKET[0]; t.y = POCKET[1];
    H?.log?.(s, { kind: "effect", actor: a.id, target: t.id, text: `${a.name} folds ${t.name} into a pocket.`,
      why: ["Fold Away: the body leaves occupancy until the Clown's next turn start, or until the Clown is Stunned."] });
  }
  function popOne(s, a, t, H, why) {
    if (!t?.status?.foldedAway) return null;
    const at = emptyAdj(s, a.x, a.y, H) || [a.x, a.y];
    t.x = at[0]; t.y = at[1];
    delete t.status.foldedAway;
    H?.log?.(s, { kind: "effect", actor: a.id, target: t.id, tiles: [at],
      text: `${t.name} pops out beside ${a.name}${why === "stun" ? " (the Stun popped the pocket)" : why === "fell" ? " (the Clown is down)" : ""}.`,
      why: [why === "stun" ? "Stun on the Clown pops every pocket early." : why === "fell" ? "The pocket dies with its Clown: every pocketed body pops at once." : why === "sink" ? "Kitchen Sink pops every pocket now." : why === "jack" ? "Jack in the Box pops every pocket now." : "Fold Away returns the body adjacent at the Clown's next turn start."] });
    return at;
  }
  function popAll(s, a, H, why) {
    const out = [];
    for (const t of pocketOf(s, a.id)) { const at = popOne(s, a, t, H, why); if (at) out.push({ id: t.id, at }); }
    return out;
  }
  function onOwnerFell(s, u, H) {
    if (!u || !isClown(u) || s?.preview) return;
    popAll(s, u, H, "fell");
  }
  function popFell(s, a, H) {
    if (!a?.status?.foldedAway) return;
    const from = a.status.foldedAway.from || [a.x, a.y];
    const at = (!occupant(s, from[0], from[1]) ? from : null) || emptyAdj(s, from[0], from[1], H) || from;
    a.x = at[0]; a.y = at[1];
    delete a.status.foldedAway;
    H?.log?.(s, { kind: "effect", actor: a.id, tiles: [at],
      text: `${a.name} spills out of the pocket where they were folded: the Clown is down.`,
      why: ["The pocket dies with its Clown: the body lands where it was folded."] });
  }
  function burst(s, a, x, y, r, pot, inst, H) {
    for (const u of Object.values(s.actors || {})) {
      if (!live(u) || u.id === a.id || u.side === a.side) continue;
      if (dist(s, x, y, u.x, u.y, H) > r) continue;
      H.hit(s, a, u, inst, pot, [`${inst.name}: ${pot} in radius ${r}.`], { label: inst.name, damageType: inst.damageType || "nigredo" });
    }
  }

  function manifest(s, a, m) {
    if (!a || !m) return;
    if ((m.ability || m.id) === "propComedy") {
      const n = a.propComedyCount || 0;
      if ((a.inspiration || 0) >= 1) {
        m.cost = PROP_PF; m.clownSkipEscalate = true;
        (m.notes ||= []).push("Inspiration: Prop Comedy stays 6 ΦF and does not escalate.");
      } else {
        m.cost = PROP_PF + PROP_STEP * n; m.clownSkipEscalate = false;
        if (n) (m.notes ||= []).push(`The cannon has been told ${n} time${n === 1 ? "" : "s"}: +${PROP_STEP * n} ΦF.`);
      }
    }
  }
  function price(s, a, abilityId, m) {
    if (!m.ability) m.ability = abilityId;
    manifest(s, a, m);
  }
  function beforeAbility(s, a, m) {
    const id = m.id || m.ability;
    if (a?.status?.foldedAway) return "Folded away: that body is in the pocket.";
    if (!abilities[id]) return null;
    if (id === "jackInTheBox") {
      if (!jackPair(a)) return "Equip Folding and Deception for Jack in the Box.";
      return null;
    }
    if (!pair(a) && id !== "pie" && id !== "foldAway" && id !== "slapstickTrip" && id !== "propComedy" && id !== "kitchenSink") return null;
    if ((id === "foldAway" || id === "pie" || id === "slapstickTrip" || id === "propComedy" || id === "kitchenSink") && !pair(a))
      return "Equip Folding and Collage for this technique.";
    return null;
  }
  function beforeMove(s, a) {
    if (a?.status?.foldedAway) return "Folded away: that body is in the pocket.";
    if (a?.status?.prone) return "Prone: you cannot run the gag from the floor.";
    return null;
  }
  function target(s, a, m, tx, ty, H) {
    const id = m.ability || m.id;
    if (id === "foldAway") {
      if (!pair(a)) return { ok: false, error: "Equip Folding and Collage for this technique." };
      const t = occupant(s, tx, ty);
      if (!t || t.id === a.id || t.side !== a.side || t.status?.foldedAway) return { ok: false, error: "Fold a willing ally within 4." };
      if (dist(s, a.x, a.y, t.x, t.y, H) > FOLD_RANGE) return { ok: false, error: `Fold Away reaches ${FOLD_RANGE} tiles.` };
      if (H.dreamSame && !H.dreamSame(s, a.x, a.y, t.x, t.y)) return { ok: false, error: "Same Dream." };
      return { ok: true, tiles: [[tx, ty]], targets: [t.id] };
    }
    if (id === "slapstickTrip") {
      if (!pair(a)) return { ok: false, error: "Equip Folding and Collage for this technique." };
      const t = occupant(s, tx, ty);
      if (!t || t.id === a.id || t.side === a.side) return { ok: false, error: "Trip an adjacent enemy." };
      if (dist(s, a.x, a.y, t.x, t.y, H) > TRIP_RANGE) return { ok: false, error: "Slapstick is adjacent." };
      return { ok: true, tiles: [[tx, ty]], targets: [t.id] };
    }
    if (id === "kitchenSink" || id === "jackInTheBox") {
      if (id === "kitchenSink" && !pair(a)) return { ok: false, error: "Equip Folding and Collage for Kitchen Sink." };
      if (id === "jackInTheBox" && !jackPair(a)) return { ok: false, error: "Equip Folding and Deception for Jack in the Box." };
      return { ok: true, tiles: [[a.x, a.y]], targets: [a.id] };
    }
    return null;
  }
  function resolve(s, a, inst, H) {
    const id = inst.ability || inst.id;
    if (id === "foldAway") {
      const t = s.actors[(inst.targets || [])[0]];
      if (!t || !live(t) || t.side !== a.side) {
        H.log(s, { kind: "miss", actor: a.id, text: `${a.name}'s Fold Away finds no willing body.` });
        return true;
      }
      foldIn(s, a, t, H);
      return true;
    }
    if (id === "slapstickTrip") {
      const t = s.actors[(inst.targets || [])[0]] || occupant(s, ...(inst.aim || inst.target || []));
      if (!t || t.defeated) {
        H.log(s, { kind: "miss", actor: a.id, text: `${a.name}'s trip finds no feet.` });
        return true;
      }
      H.knock?.(s, a, t, 1, inst);
      setProne(s, t, H);
      H.log(s, { kind: "effect", actor: a.id, target: t.id, text: `${a.name} trips ${t.name}: Pushed 1 and Prone.` });
      return true;
    }
    if (id === "kitchenSink") {
      popAll(s, a, H, "sink");
      for (const u of Object.values(s.actors || {})) {
        if (!live(u) || u.id === a.id) continue;
        if (dist(s, a.x, a.y, u.x, u.y, H) > SINK_R) continue;
        if (u.side === a.side) {
          const healed = Math.min(SINK_HEAL, Math.max(0, (u.maxLF || 0) - (u.lf || 0)));
          if (healed) { u.lf += healed; H.log(s, { kind: "heal", actor: a.id, target: u.id, text: `${u.name} is hit by a friendly prop: heals ${healed}.` }); }
        } else {
          H.hit(s, a, u, inst, SINK_POT, ["Kitchen Sink: 10, Push 2, Prone."], { label: "Kitchen Sink", damageType: "nigredo" });
          H.knock?.(s, a, u, SINK_PUSH, inst);
          setProne(s, u, H);
        }
      }
      return true;
    }
    if (id === "jackInTheBox") {
      const popped = popAll(s, a, H, "jack");
      if (!popped.length) burst(s, a, a.x, a.y, JACK_R, JACK_POT, inst, H);
      else for (const p of popped) burst(s, a, p.at[0], p.at[1], JACK_R, JACK_POT, inst, H);
      return true;
    }
    return false;
  }
  function afterHit(s, src, tgt, inst, dealt, H) {
    if (inst?.ability === "propComedy" && src && !s.preview) {
      if (inst.clownSkipEscalate) H.spendInspiration?.(s, src, 1, "perform");
      else src.propComedyCount = (src.propComedyCount || 0) + 1;
    }
    if (tgt && isClown(tgt) && tgt.status?.stun) popAll(s, tgt, H, "stun");
    if (tgt && isClown(tgt) && tgt.status?.prone && !s.preview) grantSlapstick(s, tgt, H);
  }
  function forcedMove(s, mover, unit, H) {
    if (!unit || s?.preview || !isClown(unit) || unit.defeated) return;
    grantSlapstick(s, unit, H);
  }
  function turnStart(s, a, H) {
    if (!a) return;
    if (a.status?.foldedAway) {
      const by = a.status.foldedAway.by && s.actors[a.status.foldedAway.by];
      if (!by || by.defeated) { popFell(s, a, H); return; }   // the pocket died with its Clown (a non-hit death): fall out where folded
      a.tempo = 0; return;
    }
    if (a.status?.prone) a.status.prone = null;
    if (isClown(a)) {
      if (a.status?.stun) popAll(s, a, H, "stun");
      else popAll(s, a, H, "turn");
    }
  }
  function pratfallFlat(s, src, tgt, inst, potency) {
    if (!tgt || !isClown(tgt)) return 0;
    if ((inst?.ability || inst?.id) === "strike") return 0;
    const pot = inst?.potency ?? potency ?? 0;
    if (pot < PRATFALL_MIN) return 0;
    if (tgt.pratfallRound === s.round) return 0;
    if (!s.preview) tgt.pratfallRound = s.round;
    return -PRATFALL;
  }
  function aiValue(s, a, cand, H) {
    const id = cand.ability;
    if (!abilities[id]) return null;
    if (id === "foldAway") {
      const t = cand.target && occupant(s, cand.target[0], cand.target[1]);
      if (!t || t.side !== a.side) return 0;
      const foes = Object.values(s.actors || {}).filter((u) => live(u) && u.side !== a.side);
      const threat = foes.some((u) => dist(s, t.x, t.y, u.x, u.y, H) <= 2);
      return threat ? 8 : 2;
    }
    if (id === "slapstickTrip") return 6;
    if (id === "kitchenSink") {
      const n = Object.values(s.actors || {}).filter((u) => live(u) && u.side !== a.side && dist(s, a.x, a.y, u.x, u.y, H) <= SINK_R).length;
      return n >= 2 ? 12 : n === 1 ? 4 : 0;
    }
    if (id === "jackInTheBox") return pocketOf(s, a.id).length ? 10 : 3;
    return null;
  }

  return {
    abilities, PAIR, JACK_PAIR, isClown, pair, jackPair, grantSlapstick, setProne, foldIn, popAll, forcedMove,
    manifest, price, beforeAbility, beforeMove, target, resolve, afterHit, turnStart, onOwnerFell, pratfallFlat, aiValue, live
  };
});
