"use strict";
// Marine Chemist (gemini-marine-chemist-spec MC1): Swale + Homology. The swales catch the shot, and a promise kept while they do pays Inspiration.
// Field Protocol is a trait and travels to any bearer; the two passives and the techniques answer the pair, never a name.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(() => require("../vows/vows.js"));
  else root.ConceptCombatMarineChemist = factory(() => root.ConceptCombatVows);
})(typeof self !== "undefined" ? self : this, function (Vows) {
  const SW = "swale", HO = "homology", PAIR = [SW, HO];
  const R = { beam: 8, beamRange: 4, slow: 1, bomb: 7, bombRange: 4, ult: 12, ultRange: 4, ultRadius: 2, ultMark: 4, reagent: 2, near: 1, turns: 2, extra: 1, cap: 2, lay: 2 };
  const is = (a) => !!a && a.primary === SW && a.secondary === HO;
  const has = (a, id, H) => (a?.traits || []).some((t) => (typeof t === "string" ? t : t?.id) === id) && !H?.States?.traitIgnored?.(a, id);   // a peeled trait is off, as the engine's own reader has it
  const sworn = (s, a) => !!Vows()?.live(s, a).some((v) => !v.broken);
  const isSwale = (b) => b?.concept === SW && !!b.absorbsLine;
  const swales = (s, a) => (s.barriers || []).filter((b) => isSwale(b) && b.owner === a.id);
  const kindly = (s, a, b) => s.actors[b.owner]?.side === a.side;

  const def = (name, concepts, tier, more) => ({
    name, concepts, tier, channel: "rubedo", damageType: "rubedo", area: { shape: "single" }, effect: "damage", classKind: "marine_chemist", effectCategory: "conditional",
    actionCost: tier === "ultimate" ? 50 : tier === "basic" ? 25 : 35, timing: "immediate", expiry: "Instant.", dependencies: ["classes/marine-chemist.js"],
    pairOnly: true, pairs: [PAIR], prerequisites: "Swale + Homology equipped.", ...more, phiForceCost: more.cost });
  const abilities = {
    reagentBeam: def("Reagent Beam", [SW], "basic", { cost: 4, range: R.beamRange, potency: R.beam, delivery: "line", target: "enemy",
      reveal: `${R.beam} resonance in a line, range ${R.beamRange}. A foe standing in water, or on your side's swale, has ${R.slow} less movement on its next turn.`,
      mechanism: "A reagent carries further through wet ground.", potencyDefinition: `${R.beam} resonance.`, expiry: "The slow ends with the target's next turn, and does not stack.",
      targetRule: "One foe in a clear line.", price: "4 ΦF, 25 AP.", counter: "Block the line, or keep your feet dry.", teaches: "What the ground holds, it carries.", newEffect: "a slow on wet ground" }),
    reagentCatalyst: def("Reagent Catalyst", PAIR, "refined", { cost: 0, range: 0, potency: 0, channel: null, damageType: null, delivery: "self", target: "self", effect: "classEffect",
      crescendo: { free: ["bioswale", "reagentBeam"], answer: true },
      reveal: "Spend 1 Inspiration. This turn your first Bioswale and your first Reagent Beam cost no AP and no ΦF. If you know an answer technique, your next one by the end of next round is whole and spends no reaction.",
      mechanism: "One logged sample starts the whole reaction.", potencyDefinition: "No damage.", expiry: "The free casts last this turn; the answer lasts until the end of next round.",
      targetRule: "Yourself, with 1 Inspiration and no Crescendo in force.", price: "35 AP and 1 Inspiration.", counter: "Deny the Inspiration: shoot around the swale, or break the vow.",
      teaches: "Work logged now is speed later.", newEffect: "a Crescendo that frees a swale and a beam" }),
    chemBomb: def("Chem Bomb", [SW], "refined", { cost: 6, range: R.bombRange, potency: R.bomb, delivery: "placed", target: "tile", area: { shape: "plus" }, needsSight: true,
      reveal: `Hits everyone on a tile and the four beside it for ${R.bomb} resonance, you and your allies too. If the middle tile is open ground, it leaves a swale there. You can hold ${R.cap} swales; a third drains your oldest.`,
      mechanism: "The burst clears the ground, and the hollow it leaves catches the next shot.", potencyDefinition: `${R.bomb} resonance to everyone caught.`, expiry: `The swale lasts ${R.turns} of your turns (${R.turns + R.extra} if you lay it from the water or under a vow), or until it absorbs a line.`,
      targetRule: `A tile you can see, within ${R.bombRange}.`, price: "6 ΦF, 35 AP.", counter: "Spread out, then spend the swale with a cheap line.", teaches: "A blast can leave shelter behind it.", newEffect: "a swale left by a blast" }),
    tidalSynthesis: def("Tidal Synthesis", PAIR, "ultimate", { cost: 16, range: R.ultRange, potency: R.ult, delivery: "field", target: "tile", groundTargeting: false, area: { shape: "burst", radius: R.ultRadius }, areaText: `every tile within ${R.ultRadius} of the one you pick`, needsSight: true,
      merge: true, timing: "announced", announce: "Every compound obeys the same tide.",
      reveal: `${R.ult} resonance to every foe within ${R.ultRadius} of the tile you pick, and ${R.ultMark} more to a foe carrying your side's Correspondence mark, which it uses up. It spares you and your allies. It also leaves swales on the first ${R.lay} open tiles on the way to that tile.`,
      mechanism: "Merge: Homology says which compounds share a source, and Swale brings the water that moves them all.", potencyDefinition: `${R.ult} resonance, +${R.ultMark} on a marked foe.`,
      expiry: `The swales last ${R.turns} of your turns (${R.turns + R.extra} if you lay them from the water or under a vow), or until each absorbs a line.`, targetRule: `A tile you can see, within ${R.ultRange}.`, price: "16 ΦF, 50 AP and a full bar; announce it and accept the response window.",
      counter: "Leave the marked ground during the announcement, and clear the mark first.", teaches: "Related things move together.", newEffect: "a field that spends a Correspondence mark and lays swales" }),
  };

  // Field Protocol: +1 Inspiration for a verified CONSERVED match or a foe's line caught by your own swale, while a vow you swore still holds.
  // The once-a-round limit and the cap are the ledger's (engine/ledgers.js cash).
  function logged(s, a, cash, H) { return has(a, "fieldProtocol", H) && !a.defeated && sworn(s, a) ? cash(s, a, "Sample logged.") : 0; }
  // Asked where a swale is spent on a line. `foe`: the live war check, so a friend's stray shot or a truce pays nothing.
  function absorbed(s, owner, src, inst, b, H) {
    if (isSwale(b) && inst?.delivery === "line" && H.waveFoe(s, owner, src)) logged(s, owner, (...x) => H.Inspiration.cash(...x), H);
  }
  const verified = (s, a, H) => logged(s, a, H.cash, H);

  // Tidal Containment: one more turn on a swale she lays from the water, or while her vow holds.
  const hold = (s, a, H) => (is(a) && has(a, "swimmer", H) && (H.waterAt(s, a.x, a.y) || sworn(s, a)) ? R.extra : 0);
  // Synthesis kit (MC2), on whoever wears it: the first swale laid each battle lasts longer. Spent by asking, so ask only as one is laid.
  function kit(s, a, H) {
    const n = a.passives?.firstSwaleAdd || 0; if (!n || a.firstSwaleLaid) return 0;
    a.firstSwaleLaid = true;
    H.log(s, { kind: "effect", actor: a.id, text: `Synthesis kit: ${a.name}'s first swale this battle lasts ${n} more turn${n === 1 ? "" : "s"}.` });
    return n;
  }
  function trim(s, a, H) {   // the pair keeps two; other holders of Bioswale are not counted
    if (!is(a)) return;
    const own = swales(s, a), out = own.slice(0, Math.max(0, own.length - R.cap)); if (!out.length) return;
    s.barriers = s.barriers.filter((b) => !out.includes(b));
    for (const b of out) H.log(s, { kind: "effect", actor: a.id, tiles: [[b.x, b.y]], text: `${a.name}'s oldest swale at (${b.x},${b.y}) drains away.`, why: [`A Marine Chemist can hold ${R.cap} swales at once.`] });
  }
  const open = (s, x, y, H) => H.inside(s, x, y) && !H.tileAt(s, x, y).blocksMove && !H.actorAt(s, x, y) && !H.barrierAt(s, x, y);
  function lay(s, a, tiles, name, H) {
    const at = tiles.filter(([x, y]) => open(s, x, y, H)); if (!at.length) return;
    const turns = R.turns + hold(s, a, H), more = kit(s, a, H);
    for (const [i, [x, y]] of at.entries()) { const last = turns + (i ? 0 : more); s.barriers.push({ id: "b" + (++s.seq), owner: a.id, x, y, protection: 0, duration: last, expiresAt: a.ownerTurns + last, concept: SW,
      blocksSight: false, blocksMove: false, blocksRoute: false, passable: false, heightDelta: 0, coverFraction: 0, absorbsLine: true, returnFraction: 0 }); }
    H.log(s, { kind: "effect", actor: a.id, tiles: at, text: `${name} leaves ${at.length === 1 ? "a swale" : `${at.length} swales`} at ${at.map(([x, y]) => `(${x},${y})`).join(" and ")} for ${at.length === 1 ? turns + more : turns} turns${more && at.length > 1 ? `, the first for ${turns + more}` : ""}.`,
      why: ["Each absorbs the first enemy line that crosses it, then is spent."] });
    trim(s, a, H);
  }
  // After the blast has landed, whoever it caught.
  function landed(s, a, inst, H) {
    if (s.outcome || a.defeated) return;
    if (inst.ability === "chemBomb") lay(s, a, [inst.aim || inst.tiles[0]], "Chem Bomb", H);
    if (inst.ability === "tidalSynthesis") lay(s, a, H.line(a.x, a.y, ...inst.aim).slice(1).filter(([x, y]) => open(s, x, y, H)).slice(0, R.lay), "Tidal Synthesis", H);
  }

  const wet = (s, a, t, H) => H.waterAt(s, t.x, t.y) || (s.barriers || []).some((b) => isSwale(b) && b.x === t.x && b.y === t.y && kindly(s, a, b));
  const damp = (s, a, t, H) => H.waterAt(s, t.x, t.y) || swales(s, a).some((b) => H.dist(s, b.x, b.y, t.x, t.y) <= R.near);
  // `spent`: the mark's bonus this hit already took (graph/homology-rules.js strikeBonus), so Conserved Reagent fires once a mark and only with it.
  function beforeStrike(s, src, tgt, inst, spent, mark, H) {
    if (!is(src) || !tgt) return null;
    if (inst?.ability === "tidalSynthesis" && mark && mark.side === src.side) {
      tgt.status.correspondence = null;
      return { add: R.ultMark, why: `Tidal Synthesis: +${R.ultMark} on the marked fighter, and the mark is used up.` };
    }
    if (spent && has(src, "fieldProtocol", H) && inst?.concept === SW && damp(s, src, tgt, H)) return { add: R.reagent, why: `Conserved Reagent: +${R.reagent} potency on the marked compound.` };
    return null;
  }
  function afterHit(s, src, tgt, inst, dealt, H) {
    if (inst?.ability !== "reagentBeam" || !src || !tgt || tgt.defeated || !wet(s, src, tgt, H)) return;
    tgt.status.reagentSlow = { label: "Reagent", owner: src.id, amount: R.slow, expiresAt: tgt.ownerTurns + 2 };   // through its next turn, whoever's turn it is now
    H.log(s, { kind: "effect", actor: src.id, target: tgt.id, text: `The reagent clings to ${tgt.name}: ${R.slow} less movement on its next turn.`, why: ["It was standing on wet ground."] });
  }
  const slowOf = (a) => (a?.status?.reagentSlow?.expiresAt > a?.ownerTurns ? a.status.reagentSlow.amount : 0);

  const resolve = (s, a, inst) => inst.ability === "reagentCatalyst";   // the Crescendo itself is the ledger's (engine/ledgers.js crescendoArm)
  const target = (s, a, m) => ((m.ability || m.id) === "reagentCatalyst" ? { ok: true, tiles: [[a.x, a.y]], targets: [a.id] } : null);
  const beforeAbility = (s, a, m) => (abilities[m.id || m.ability] && !is(a) ? "Equip Swale and Homology for this technique." : null);

  return { abilities, RULES: R, PAIR, is, has, sworn, swales, absorbed, verified, hold, kit, trim, landed, beforeStrike, afterHit, slowOf, resolve, target, beforeAbility };
});
