"use strict";
// Vivipary (spec muse-vivipary-spec, slice VV1): a communed red mangrove ripens a propagule over 2 of its turns
// and drops it within 2 tiles; it roots at once as a young mangrove (8 LF, shrub cover in shallow water; 4 LF, no
// cover on dry ground; never in deep water) that its owner already knows. Cap 2 drops per parent per battle; heirs
// never ripen.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./vegetation.js"), require("./communion.js"));
  else root.ConceptCombatPropagule = factory(root.ConceptCombatVegetationRules, root.ConceptCombatCommunion);
})(typeof self !== "undefined" ? self : this, function (VR, Communion) {
  const rules = {
    species: "mangrove",
    ripenTurns: 2,
    maxDrops: 2,
    range: 2,
    shallow: { hp: 8, cover: 0.25 },
    dry: { hp: 4, cover: 0 },
    youngProps: { blocksMove: false, moveCost: 2, sightHeight: 1 },
  };

  const isMangrove = (a) => !!(a && a.communed && a.communed.type === rules.species);
  const isHeir = (a) => !!(a && a.communed && a.communed.object && a.communed.object.young);
  const canRipen = (a) => isMangrove(a) && !isHeir(a) && !a.defeated && (a.propagulesDropped || 0) < rules.maxDrops;
  const isRipe = (a) => !!(a?.status?.propagule && a.status.propagule.grown >= (a.status.propagule.need || rules.ripenTurns));

  function ripen(a) {
    if (!canRipen(a)) return null;
    a.status ||= {};
    const cur = a.status.propagule;
    if (!cur) a.status.propagule = { label: "Propagule", grown: 1, need: rules.ripenTurns };
    else if (cur.grown < (cur.need || rules.ripenTurns)) cur.grown = Math.min(cur.need || rules.ripenTurns, cur.grown + 1);
    return a.status.propagule;
  }

  function legal(s, a, tx, ty, H) {
    if (!a) return { ok: false, reason: "No actor." };
    if ((a.propagulesDropped || 0) >= rules.maxDrops) return { ok: false, reason: "It has dropped both its propagules this battle." };
    if (!isRipe(a)) return { ok: false, reason: "The propagule is not ripe yet." };
    if (tx == null || ty == null || !H.inside(s, tx, ty)) return { ok: false, reason: "Choose a tile." };
    if (H.dist(s, a.x, a.y, tx, ty) > rules.range) return { ok: false, reason: `Out of drop range (${rules.range}).` };
    const ch = s.arena?.map?.[ty]?.[tx], tile = H.tileAt(s, tx, ty);
    if (ch === "~" || tile?.ch === "~") return { ok: false, reason: "Deep water will not take a propagule." };
    if (tile?.blocksMove) return { ok: false, reason: "That tile is taken." };
    if (H.actorAt(s, tx, ty)) return { ok: false, reason: "That tile is taken." };
    if (H.barrierAt?.(s, tx, ty)) return { ok: false, reason: "That tile is taken." };
    if ((s.arena?.objects || []).some((o) => o.x === tx && o.y === ty && (o.kind === "plant" || o.blocksMove))) return { ok: false, reason: "That tile is taken." };
    return { ok: true, shallow: ch === "w" || tile?.ch === "w" };
  }

  function land(s, a, tx, ty, H) {
    const check = legal(s, a, tx, ty, H);
    if (!check.ok) return check;
    const ownerId = a.communed?.owner || a.id;
    const owner = s.actors?.[ownerId];
    const stats = check.shallow ? rules.shallow : rules.dry;
    const seq = (s.seq = (s.seq || 0) + 1);
    const base = VR.makeObject(rules.species, tx, ty, `-propagule-${seq}`);
    const young = {
      ...base,
      ...rules.youngProps,
      hp: stats.hp,
      maxHp: stats.hp,
      cover: stats.cover,
      young: true,
      stage: 1,
      bornOf: a.id,
      bornOfName: a.name,
      owner: ownerId,
    };
    s.arena.objects = (s.arena.objects || []).concat([young]);
    const prof = Communion?.profile?.(rules.species);
    const need = prof?.need ?? 3;
    if (owner && H.Observation?.plantBook) {
      const book = H.Observation.plantBook(s, owner, true);
      book.familiarity[young.id] = Math.max(book.familiarity[young.id] || 0, need);
    }
    if (a.status) a.status.propagule = null;
    a.propagulesDropped = (a.propagulesDropped || 0) + 1;
    const text = check.shallow
      ? `${a.name} drops a propagule into the shallows at (${tx}, ${ty}): it roots at once (${young.hp} LF).`
      : `${a.name} drops a propagule onto dry ground at (${tx}, ${ty}): it roots weakly (${young.hp} LF, no cover).`;
    return { ok: true, shallow: check.shallow, young, text };
  }

  function standingYoung(s, parentId) {
    return (s.arena?.objects || []).filter((o) => o.kind === "plant" && o.young && o.bornOf === parentId && o.hp > 0 && !o.dead);
  }

  function observeLine(s, a, obj, prof, beforeFamiliarity) {
    if (!obj?.young || !obj.bornOf) return null;
    const parentName = s.actors?.[obj.bornOf]?.name || obj.bornOfName || "Red Mangrove";
    const need = prof?.need ?? 3;
    const alreadyKnown = (beforeFamiliarity || 0) >= need;
    return alreadyKnown
      ? `Young red mangrove, born of ${parentName}. You already know it.`
      : `Young red mangrove, born of ${parentName}.`;
  }

  function chooseDropTiles(s, a, owner, H) {
    if (!isMangrove(a) || !isRipe(a) || (a.propagulesDropped || 0) >= rules.maxDrops) return [];
    const adjacentFoe = Object.values(s.actors || {}).some((u) => !u.defeated && u.side !== a.side && H.dist(s, a.x, a.y, u.x, u.y) <= 1);
    if (adjacentFoe) return [];
    const ref = owner && !owner.defeated ? owner : a;
    const out = [];
    for (let dy = -rules.range; dy <= rules.range; dy++) {
      for (let dx = -rules.range; dx <= rules.range; dx++) {
        const tx = a.x + dx, ty = a.y + dy;
        const chk = legal(s, a, tx, ty, H);
        if (!chk.ok) continue;
        out.push({ at: [tx, ty], shallow: chk.shallow, d: H.dist(s, tx, ty, ref.x, ref.y) });
      }
    }
    out.sort((m, n) => (n.shallow - m.shallow) || (m.d - n.d) || (m.at[1] - n.at[1]) || (m.at[0] - n.at[0]));
    return out.map((x) => x.at);
  }

  return { rules, isMangrove, isHeir, canRipen, isRipe, ripen, legal, land, standingYoung, observeLine, chooseDropTiles };
});
