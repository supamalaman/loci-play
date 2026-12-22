"use strict";
// Insect Kaiju (loop 1a2769d15a1, R-20261214-19, R-20261221-32).
// The normal field pipeline owns responses, strikes, terrain damage and displacement.
// Only the additional boss effects live here. Brood Mites and the learned forms have their own kits.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).kaijuMoves = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  const { log, key, inside } = H;
  const sheet = () => H.bossRules.data.bosses.kaiju;
  const MOLT = "boss_kaiju_molt", LARVAE = "kaijuLarvae";

  // The nearest face is depth zero. Continue through a near aim to full length.
  // Dragon cone convention: one tile wider per side every second row. Wrap
  // diagonal rows around the corner of each ring so a tile belongs to only one row.
  function fan(s, a, area, tx, ty) {
    const [ox, oy] = H.nearTile(a, tx, ty);
    const dx = tx - ox, dy = ty - oy;
    if (!dx && !dy) return [];
    const across = Math.abs(dx) >= Math.abs(dy);
    const forward = across ? dx : dy, side = across ? dy : dx, out = [];
    for (let depth = 1; depth <= area.length; depth++) {
      const center = Math.sign(side) * Math.round(depth * Math.abs(side / forward));
      const spread = area.shape === "cone" ? Math.floor(depth / 2) : 0;
      for (let offset = center - spread; offset <= center + spread; offset++) {
        const overflow = Math.max(0, Math.abs(offset) - depth);
        const along = Math.sign(forward) * (depth - overflow);
        const lateral = Math.max(-depth, Math.min(depth, offset));
        const x = ox + (across ? along : lateral), y = oy + (across ? lateral : along);
        // Breach cannot use a diagonal to escape the same distance limit the aim reports.
        if (area.shape === "line" && H.dist(s, ox, oy, x, y) > area.length) break;
        if (inside(s, x, y)) out.push([x, y]);
      }
    }
    return out;
  }

  const wallEdge = (inst, target) => H.GraphLive?.edges.find(e =>
    e.source === inst.concept && e.target === target && e.op.kind === "structureDamage");
  function crack(s, a, inst) {
    // A Drafted Wall is an object. Let the ordinary hit consume its ward and
    // apply area and material modifiers once, with the same wall multiplier.
    const built = wallEdge(inst, "barrier");
    if (built && s.arena.objects?.some(o => o.type === "draftedWall" && o.hp > 0 && !o.protected &&
        inst.tiles.some(([x, y]) => x === o.x && y === o.y))) {
      inst.wallMul = built.op.mul;
      H.edgeUsed(s, built.id);
    }
    for (const wall of s.barriers) {
      if (!(wall.protection > 0) || !inst.tiles.some(([x, y]) => x === wall.x && y === wall.y)) continue;
      const edge = wallEdge(inst, wall.concept);
      if (!edge) continue;
      const amount = Math.round(inst.potency * inst.mult * edge.op.mul);
      wall.protection -= amount;
      if (wall.protection <= 0) s.barriers = s.barriers.filter(w => w !== wall);
      H.edgeUsed(s, edge.id);
      log(s, { kind: "effect", actor: a.id, ability: inst.ability, tiles: [[wall.x, wall.y]],
        text: `Wing Drone rings through the wall at (${wall.x},${wall.y}). ${wall.protection > 0 ? wall.protection + " protection left." : "It breaks."}`,
        why: [`Resonance ×${edge.op.mul} against structures, ${amount} damage [${edge.id}].`] });
    }
  }
  function shake(s, a, t) {
    if (t.wild || t.defeated || s.outcome) return;
    // GraphLive.damageMods already dampens the Rubedo hit. Inertia also stops its timing rider.
    if (!s.rules.graphLiveOff && (t.status?.anchor || t.status?.immovable)) {
      log(s, { kind: "resist", actor: a.id, target: t.id, text: `${t.name} is anchored and keeps their timing.` });
      return;
    }
    H.bossRules.formRider(a, t, H.C.abilities.chitinDrone.formRider, H.formCtx(s, a, t));
  }

  function scoured(s, x, y) {
    const k = key(x, y);
    return H.waterAt(s, x, y) || s.water?.highwater?.[k] || s.wildWet?.[k] >= s.round ||
      s.wild?.some(m => m.kind === "brushfire" && !m.done && m.tiles && k in m.tiles);
  }
  function clear(s) {
    for (const field of s.terrainEffects) {
      if (field.kind !== LARVAE) continue;
      const gone = field.tiles.filter(([x, y]) => scoured(s, x, y));
      if (!gone.length) continue;
      field.tiles = field.tiles.filter(t => !gone.includes(t));
      if (!field.tiles.length) s.terrainEffects = s.terrainEffects.filter(e => e !== field);
      log(s, { kind: "terrain", actor: field.owner, tiles: gone, text: "Fire or water clears the crawling larvae." });
    }
  }
  function seed(s, a, inst) {
    const { damage, rounds } = sheet().abilities.broodSpray.larvae;
    const tiles = inst.tiles.filter(([x, y]) => !scoured(s, x, y));
    if (!tiles.length) return;
    // A fresh spray renews the ground it touches without doubling its bite.
    const renewed = new Set(tiles.map(([x, y]) => key(x, y)));
    for (const e of s.terrainEffects) if (e.kind === LARVAE) e.tiles = e.tiles.filter(([x, y]) => !renewed.has(key(x, y)));
    s.terrainEffects = s.terrainEffects.filter(e => e.kind !== LARVAE || e.tiles.length);
    s.terrainEffects.push({ kind: LARVAE, label: "Crawling larvae", tiles, owner: a.id, damage, expiresRound: s.round + rounds });
    log(s, { kind: "terrain", actor: a.id, ability: inst.ability, tiles,
      text: `The ground crawls for ${rounds} rounds. Entering or starting a turn here costs ${damage} LF. Burn or flood the tiles to clear them.` });
  }
  function larvaeAt(s, t, from = null) {
    // A broad body can still cover the same ground after a step. Only a newly
    // occupied tile bites on entry. At turn start every tile underfoot counts.
    const was = from && { x: from[0], y: from[1], size: t.size };
    return s.terrainEffects.find(e => e.kind === LARVAE && s.round < e.expiresRound &&
      e.tiles.some(([x, y]) => H.coversTile(t, x, y) && !(was && H.coversTile(was, x, y)) && !scoured(s, x, y)));
  }
  function crawl(s, t, cause, from = null) {
    if (t.defeated || t.status?.buried || t.form?.golden || t.passives?.hazardImmune || H.ClassRuntime?.flies(t)) return false;
    const field = larvaeAt(s, t, from);
    if (!field) return false;
    H.hit(s, s.actors[field.owner] || t, t, null, field.damage, [`${t.name} ${cause} the crawling larvae.`],
      { label: "Crawling larvae", damageType: "citrinitas" });
    return t.defeated || !!s.outcome;
  }

  function molt(s, a) {
    const { heal, steps, damageTakenMul } = sheet().enragedUnlocks.molt.shed;
    const gain = Math.min(heal, a.maxLF - a.lf);
    a.lf += gain;
    a.conditions.enraged.damageTakenMul = damageTakenMul;
    a.conditions.enraged.shed = { steps, turn: a.ownerTurns, spent: 0 };
    log(s, { kind: "heal", actor: a.id, target: a.id, ability: MOLT, amount: gain,
      text: `${a.name} sheds its shell and heals ${gain} LF. It now moves ${steps} free steps farther each turn and takes ×${damageTakenMul} damage.` });
    return true;
  }
  function steps(a) {
    const shed = a?.conditions?.enraged?.shed;
    return shed ? Math.max(0, shed.steps - (shed.turn === a.ownerTurns ? shed.spent : 0)) : 0;
  }
  function stepped(a) {
    const shed = a.conditions.enraged.shed;
    if (shed.turn !== a.ownerTurns) { shed.turn = a.ownerTurns; shed.spent = 0; }
    if (shed.spent < shed.steps) shed.spent++;
  }
  function resolve(s, a, inst) {
    if (a.boss !== "kaiju") return;
    if (inst.ability === MOLT) return molt(s, a);
    if (inst.ability === "boss_kaiju_wingDrone") crack(s, a, inst);
    if (inst.ability === "boss_kaiju_broodSpray") seed(s, a, inst);
  }
  function aiAction(s, a) {
    if (a.boss !== "kaiju" || !a.conditions?.enraged || a.conditions.enraged.shed || !a.bossAbilityIds?.includes(MOLT)) return null;
    const act = { type: "ability", actor: a.id, ability: MOLT, target: [a.x, a.y] };
    return H.preview(s, act).ok ? act : null;
  }
  return { KaijuMoves: { fan, shake, clear, larvaeAt, crawl, steps, stepped, resolve, aiAction } };
});
