"use strict";
// MMA Fighter Alternate (SA4c2 graduate): the hometown brawler. Braces, holds, settles and weathers;
// the cage remembers every blow it refuses to take lying down.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatMmaFighter = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const PAIR = ["antifragility", "settlement"];
  const CAGE_WARD = 3, CAGE_LABEL = "Home Cage";
  const GRANITE_FIRST = 2, COUNTER_BACK = 6, HOME_BACK = 6, SETTLE_MIGHT = 2, HOME_MIGHT = 4;
  const WEATHER_HEAL = 4;

  function def(name, pair, tier, potency, fields) {
    return Object.assign({ name, concepts: pair, pair, tier, potency, range: fields.range ?? 0, damageType: "nigredo", effect: "classEffect",
      classKind: "mma", pairOnly: true, pairs: fields.pairs || [PAIR], dependencies: ["classes/mma-fighter-alternate.js"],
      actionCost: tier === "ultimate" ? 50 : tier === "refined" ? 35 : 25,
      phiForceCost: fields.cost ?? 4, timing: fields.timing || "immediate", expiry: fields.expiry || "Instant.",
      delivery: "self", target: "self", area: { shape: "single" },
      effectCategory: "conditional", price: "", counter: "", teaches: "", newEffect: "" }, fields);
  }
  const abilities = {
    takeRoot: def("Take Root", PAIR, "basic", 0, {
      cost: 3, target: "self", delivery: "self", protection: 2, duration: 1, wardLabel: "Take Root",
      freeFirst: "turn", freeFirstFor: ["mma_fighter_alternate"], prerequisites: "Antifragility + Settlement equipped.",
      reveal: "Brace: +2 Protection until your next turn, and cannot be Pushed.",
      mechanism: "Roots go down: a 2-protection Take Root ward until your next turn, and forced movement is refused while it holds.",
      potencyDefinition: "Ward: 2 protection until your next turn; Push immunity while rooted.",
      targetRule: "Self.",
      price: "3 ΦF, 25 AP; free the first time on its turn.",
      counter: "Hit it harder than 2, or wait the stance out.",
      teaches: "Roots hold against the shove.",
      newEffect: "self ward 2 + push immunity"
    }),
    counterHold: def("Counter Hold", PAIR, "refined", 0, {
      cost: 5, target: "self", delivery: "self", stance: true, prerequisites: "Antifragility + Settlement equipped.",
      reveal: "When an enemy misses it in melee, deal 6 back.",
      mechanism: "A held clinch: until its next turn, the first dodged contact attack against it is answered for 6.",
      potencyDefinition: "6 nigredo back at a dodged contact attacker, once per stance.",
      targetRule: "Self (stance).",
      price: "5 ΦF, 35 AP.",
      counter: "Hit it at range, or make the shot land.",
      teaches: "The missed clinch answers itself.",
      newEffect: "stance: answer one dodged contact attack for 6"
    }),
    settleIn: def("Settle In", PAIR, "basic", 0, {
      cost: 3, target: "self", delivery: "self", claim: true, prerequisites: "Antifragility + Settlement equipped.",
      reveal: "Claim the tile: +2 potency while standing on it; moving abandons the claim.",
      mechanism: "This ground is its corner: it claims its tile; its techniques gain +2 potency while it stands on it. Moving abandons the claim.",
      potencyDefinition: "+2 potency while standing on the claimed tile.",
      targetRule: "Self.",
      price: "3 ΦF, 25 AP.",
      counter: "Move it off the tile.",
      teaches: "Home ground hits harder.",
      newEffect: "tile claim: +2 potency while standing on it"
    }),
    weatherIt: def("Weather It", PAIR, "refined", 0, {
      cost: 6, target: "self", delivery: "self", cleanse: "all", heal: WEATHER_HEAL, oncePerRound: true, prerequisites: "Antifragility + Settlement equipped.",
      reveal: "Cleanse all conditions and every injury, and heal 4, once per round.",
      mechanism: "Shakes the weather off: removes every curable condition and every injury, and heals 4. Once per round.",
      potencyDefinition: "No damage. Cleanse all + heal 4.",
      targetRule: "Self.",
      price: "6 ΦF, 35 AP; once per round.",
      counter: "Hit it twice in the round: the second storm sticks.",
      teaches: "Weather passes.",
      newEffect: "cleanse all + heal 4, once per round"
    }),
    hometownDecision: def("Hometown Decision", PAIR, "ultimate", 0, {
      cost: 16, target: "self", delivery: "self", area: { shape: "single" }, merge: true,
      timing: "announced", announce: "My house. My rules.", prerequisites: "Antifragility AND Settlement equipped, and a claimed tile.",
      reveal: "To next turn, enemies that damage it take 6 back, and its techniques gain +4 potency on its claimed tile.",
      mechanism: "Merge: the whole town watches. Until its next turn, every enemy that damages it takes 6 back; on its claimed tile its techniques gain +4 potency instead of the settle +2.",
      potencyDefinition: "No direct damage. 6 back per damaging enemy; +4 potency on the claimed tile.",
      targetRule: "Self; every hostile that damages it.",
      price: "16 ΦF, 50 AP; announce it and accept the response window.",
      counter: "Do not touch it until the decision lapses.",
      teaches: "The town answers for its own.",
      newEffect: "classEffect: mmaHometownDecision"
    })
  };

  const live = (u) => !!u && !u.defeated;
  const isMma = (a) => !!a && (a.character === "mma_fighter_alternate" || (a.primary === "antifragility" && a.secondary === "settlement") || !!a.passives?.granite_chin || !!a.passives?.home_cage);
  const pair = (a) => !!a && a.primary === "antifragility" && a.secondary === "settlement";
  const active = (st, u) => !!st && st.expiresAt > (u.ownerTurns || 0);
  // Curable conditions Weather It scrubs (live harmful states; wards, stances, merge charge and hidden
  // information states like concealed/marked stay).
  const WEATHERABLE = ["poison", "burning", "wrapped", "infected", "seedLodge", "entangled", "rooted", "stagger", "silenced", "choked", "nigariSlow", "reagentSlow", "slowStart", "grounded", "held", "lockMove", "prone", "afraid", "soothed", "stun", "woozy", "dread", "soaked"];
  function scrub(s, a, H) {
    const gone = [];
    for (const k of WEATHERABLE) if (a.status?.[k] != null) { delete a.status[k]; gone.push(k); }
    return gone;
  }

  function beforeAbility(s, a, m) {
    const id = m.id || m.ability;
    if (!abilities[id]) return null;
    if (id === "hometownDecision") {
      if (!pair(a)) return "Equip Antifragility and Settlement for Hometown Decision.";
      if (!a.settleClaim) return "No claimed tile, no Decision: it needs Settle In down first.";
      return null;
    }
    return pair(a) ? null : "Equip Antifragility and Settlement for this technique.";
  }
  function target(s, a, m, tx, ty, H) {
    const id = m.ability || m.id;
    if (!abilities[id]) return null;
    if (!pair(a)) return { ok: false, error: "Equip Antifragility and Settlement for this technique." };
    return { ok: true, tiles: [[a.x, a.y]], targets: [] };
  }
  // granite_chin: the first damage taken each round is reduced by 2 (min 0). Mirrors Clown.pratfallFlat
  // (per-round stamp, previews never stamp), without its 10-potency floor: the chin answers everything.
  function graniteFlat(s, src, tgt, inst, potency) {
    if (!isMma(tgt)) return 0;
    if (tgt.graniteRound === s.round) return 0;
    if (!s.preview) tgt.graniteRound = s.round;
    return -Math.min(GRANITE_FIRST, potency);
  }
  // Settle In (+2) and Hometown Decision (+4 instead, on the claimed tile only). Triggered answers
  // (Counter Hold, the Hometown retaliation) deal their nominal potency, never stacked.
  // SA4c2p Corner Work: +1 per perkMods.ranks.cornerWork on top of that base (R-20261208-01).
  function settleMight(s, src, tgt, inst, potency) {
    if (!isMma(src) || !src.settleClaim) return 0;
    if (inst && (inst.ability === "hometownDecision" || inst.ability === "counterHold")) return 0;
    if (src.x !== src.settleClaim.tile[0] || src.y !== src.settleClaim.tile[1]) return 0;
    const base = active(src.status?.hometown, src) ? HOME_MIGHT : SETTLE_MIGHT;
    const perk = Math.max(0, Math.floor(src.perkMods?.ranks?.cornerWork || 0));
    return base + perk;
  }
  function counterHoldAnswer(s, d, atk, inst, H) {
    if (!isMma(d) || !active(d.status?.counterHold, d)) return;
    if (!atk || !live(atk) || atk.side === d.side) return;
    if (!inst || inst.delivery !== "contact") return;   // melee only: the live contact marker (R-20261129-12: a miss is a dodge out of the attack)
    H.log(s, { kind: "act", actor: d.id, target: atk.id, text: `${d.name} answers the missed clinch: Counter Hold for ${COUNTER_BACK}.` });
    delete d.status.counterHold;
    H.hit(s, d, atk, { name: "Counter Hold", ability: "counterHold", delivery: "contact", damageType: "nigredo" }, COUNTER_BACK, [`${d.name}'s answer: ${COUNTER_BACK}.`], { label: "Counter Hold" });
  }
  // home_cage: at its turn end beside a wall or the edge, its ward is topped to its cap (R-20261129-12 item 2:
  // a small ward of its own, topped up, leaving a bigger existing ward alone). A wall is the arena edge, a
  // blocking object, or a blocking terrain tile (tileAt from turns.js; a pillar '#' counts).
  function homeCage(s, a, log, T) {
    if (!isMma(a)) return;
    if (!besideWallOrEdge(s, a, T)) return;
    if ((a.status.ward?.protection || 0) >= CAGE_WARD) return;   // a bigger (or full) ward is left alone
    a.status.ward = { label: "Home Cage", owner: a.id, protection: CAGE_WARD, expiresAt: a.ownerTurns + 1 };
    log(s, { kind: "effect", actor: a.id, text: `${a.name} settles against the wall: Home Cage tops its ward to ${CAGE_WARD}.` });
  }
  function besideWallOrEdge(s, a, T) {
    const rows = s.arena.map, W = rows[0].length, Hh = rows.length;
    if (a.x <= 0 || a.y <= 0 || a.x >= W - 1 || a.y >= Hh - 1) return true;
    if ((s.arena.objects || []).some((o) => o.blocksMove && Math.abs(o.x - a.x) <= 1 && Math.abs(o.y - a.y) <= 1 && (o.x !== a.x || o.y !== a.y))) return true;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && T?.tileAt?.(s, a.x + dx, a.y + dy)?.blocksMove) return true;
    return false;
  }
  function turnEnd(s, a, log, T) { homeCage(s, a, log, T); }
  function moved(s, a, from, traversed, H) {
    if (!isMma(a) || !a.settleClaim) return;
    if (a.x !== a.settleClaim.tile[0] || a.y !== a.settleClaim.tile[1]) {
      a.settleClaim = null;
      H?.log?.(s, { kind: "effect", actor: a.id, text: `${a.name} leaves its corner: the Settle In claim is abandoned.` });
    }
  }
  function rooted(t) { return !!t && !!t.status?.takeRoot && active(t.status.takeRoot, t); }
  function resolve(s, a, inst, H) {
    const id = inst.ability || inst.id;
    if (id === "takeRoot") {
      a.status.ward = { label: "Take Root", owner: a.id, protection: 2, expiresAt: a.ownerTurns + 1 };
      a.status.takeRoot = { label: "Rooted", expiresAt: a.ownerTurns + 1 };
      H.log(s, { kind: "effect", actor: a.id, text: `${a.name} takes root: a 2-protection ward, and it cannot be Pushed until its next turn.` });
      return true;
    }
    if (id === "counterHold") {
      a.status.counterHold = { label: "Counter Hold", expiresAt: a.ownerTurns + 1 };
      H.log(s, { kind: "effect", actor: a.id, text: `${a.name} holds the clinch: the first dodged contact attack against it is answered for ${COUNTER_BACK}.` });
      return true;
    }
    if (id === "settleIn") {
      a.settleClaim = { tile: [a.x, a.y] };
      H.log(s, { kind: "effect", actor: a.id, tiles: [[a.x, a.y]], text: `${a.name} settles in at (${a.x},${a.y}): +${SETTLE_MIGHT} potency while standing on it.` });
      return true;
    }
    if (id === "weatherIt") {
      if (a.weatherRound === s.round) return true;   // once per round: the second storm is paid for and fizzles
      a.weatherRound = s.round;
      const gone = scrub(s, a, H), healed = H.Injury?.ease(s, a, a, true) || [];
      a.lf = Math.min(a.maxLF, a.lf + WEATHER_HEAL);
      H.log(s, { kind: "effect", actor: a.id, text: `${a.name} weathers it: ${gone.length ? gone.join(", ") + " end" : healed.length ? "every injury heals" : "nothing to shake"} and heals ${WEATHER_HEAL}.` });
      return true;
    }
    if (id === "hometownDecision") {
      a.status.hometown = { label: "Hometown Decision", expiresAt: a.ownerTurns + 1 };
      H.log(s, { kind: "effect", actor: a.id, text: `${a.name} makes its Hometown Decision: every enemy that damages it takes ${HOME_BACK} back until its next turn.` });
      return true;
    }
    return false;
  }
  function aiValue(s, a, cand, H) {
    const id = cand.ability;
    if (!abilities[id]) return null;
    if (id === "takeRoot") return a.status?.ward ? 0 : 6;
    if (id === "counterHold") return 6;
    if (id === "settleIn") return a.settleClaim ? 0 : 6;
    if (id === "weatherIt") return 5;
    if (id === "hometownDecision") return a.settleClaim ? 12 : 0;
    return null;
  }
  function afterHit(s, src, tgt, inst, dealt, H) {
    if (s.preview || !src || !tgt || !dealt) return;
    if (inst && (inst.ability === "hometownDecision" || inst.ability === "counterHold")) return;   // answers never answer answers: no mirror ping-pong
    if (isMma(tgt) && active(tgt.status?.hometown, tgt) && live(src) && s.actors[src.id] && src.side !== tgt.side) {   // only a unit on the field is answered: a wild force's stand-in has no body (as Spines, 1.3.584)
      H.log(s, { kind: "act", actor: tgt.id, target: src.id, text: `${tgt.name}'s town answers: Hometown Decision for ${HOME_BACK}.` });
      H.hit(s, tgt, src, { name: "Hometown Decision", ability: "hometownDecision", delivery: "contact", damageType: "nigredo" }, HOME_BACK, [`${tgt.name}'s answer: ${HOME_BACK}.`], { label: "Hometown Decision" });
    }
  }
  return { abilities, beforeAbility, target, resolve, afterHit, turnEnd, moved, graniteFlat, settleMight, counterHoldAnswer, rooted, isMma, aiValue };
});
