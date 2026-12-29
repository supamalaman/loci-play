"use strict";
// Held Fire: a prepared shot that waits (claude-aya-kisaragi-spec AK1; R-20261205-93, -96). It is the record the universal Overwatch keeps, status.overwatch,
// marked source "heldFire", with two differences: her reaction is spent when it fires, not when it is set, and being shoved never fires it.
// AK1 built the one she never pays for: the mercy watch, set by Benevolent Restraint on the foe she has just spared. AK2 adds the one she prepares on a tile
// (Sentinel, the technique heldFire) and Composure's part in a release; AK3 adds Personal.
// Numbers: content.js rules.heldFire.
//   live(u)                 → u's prepared shot, if it still stands: not expired, not moved, not on another side
//   handsFull(u)            → u is on the universal Overwatch, whose reaction is already gone, so no Guard and no dodge (engine/window.js). Held Fire leaves both open
//   composed(u)             → u carries Composure and it isn't peeled off (the price in classes/class-runtime.js reads it too)
//   prepare(s, a, tile, n)  → Sentinel: watch one tile, n potency (classes/class-runtime.js)
//   mercy(s, src, tgt)      → the free watch on a spared foe (engine/damage.js)
//   crossed(s, mover, prev, from) → one step of a move, from prev, of a move that began at from: into a watched tile? (engine/actions-movement.js)
//   entered(s, mover, from) → a foe chose to move: into the ring, or near someone Safe Passage covers (engine/actions-movement.js)
//   answers(s, src, tgt, …) → the named foe's blow is about to land on the bearer: the shot goes first. True when that ended the attacker
//   letsGo(u, t)            → t is somebody u has spared and is watching: no parting strike when they walk off (engine/actions.js)
//   expire(s, a), settle(s) → the end of it: at the bearer's next turn (turns.js), or the moment she moves, falls or changes sides (actions.js)
//   passage(s, a, …)        → Safe Passage's watch over the people it covers
// A part of the Concept Combat engine: engine.js installs it with the host object H.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).heldFire = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  const R = (s) => s.rules.heldFire, SOURCE = "heldFire";
  const record = (u) => (u?.status?.overwatch?.source === SOURCE ? u.status.overwatch : null);
  const stands = (u, w) => !u.defeated && u.side === w.side && u.x === w.at[0] && u.y === w.at[1];
  const live = (u) => { const w = record(u); return w && w.expiresAt > u.ownerTurns && stands(u, w) ? w : null; };
  const handsFull = (u) => { const w = u?.status?.overwatch; return !!w && w.source !== SOURCE && w.expiresAt > u.ownerTurns; };
  const letsGo = (u, t) => !!live(u)?.mercy && live(u).foes.includes(t.id);
  const away = (s, u, t) => H.dist(s, u.x, u.y, t.x, t.y);
  const hidden = (t) => { const c = t.status?.concealed; return !!c && (c.until == null || c.until >= t.ownerTurns); };
  const truce = (s, a, b) => (a.truceWith === b.id && a.truceUntil >= s.round) || (b.truceWith === a.id && b.truceUntil >= s.round);
  // May u shoot t at all, now? Read when the shot would fire, so an old quarrel is never used.
  const canShoot = (s, u, t, [x, y] = [t.x, t.y]) => !u.defeated && !u.soulless && !u.husk && !H.Instinct.lying(u) && !t.defeated && u.side !== t.side && t.side !== "bystander"
    && !truce(s, u, t) && !H.Christmas?.holds(s, u, t) && !hidden(t) && H.hasSight(s, u.x, u.y, x, y);
  const shot = (s, u, t, inst, potency, why) => H.strikeTarget(s, u, t, { concept: "restraint", delivery: "line", damageType: "nigredo", ...inst }, potency, [why]);

  // Seen late (the spec's one provisional rule): the move began out of u's sight, or directly behind cover facing u. The shot is rushed: rules.heldFire.rushed of it, more with Composure.
  const composed = (u) => H.hasTrait(u, "composure");
  const behindCover = (s, u, [x, y]) => H.shooterCover(s, { x, y }, u.x, u.y) > 0;
  const seenLate = (s, u, from) => !H.hasSight(s, u.x, u.y, from[0], from[1]) || behindCover(s, u, from);

  function release(s, u, t, w, why, late) {
    const C = R(s), share = !late ? 1 : composed(u) ? C.composure.rushed : C.rushed;
    u.reaction -= 1; u.status.overwatch = null;
    H.log(s, { kind: "trigger", actor: u.id, target: t.id, ability: SOURCE, ...(w.mercy ? { mercy: "wasted" } : {}), text: `${u.name} fires on ${t.name}: ${why}`, why: ["A prepared shot. It spends their reaction now, and nothing is owed next turn.", ...(late ? [`Seen late (from cover, or out of sight): the shot is rushed and does ${Math.round(share * 100)}%${composed(u) ? ", with Composure" : ""}.`] : [])] });
    shot(s, u, t, { ability: SOURCE, name: "Held Fire", tier: "refined", range: w.range }, w.potency * share, "The shot that had been waiting.");
  }
  const mayRelease = (s, u, t, w) => u.reaction > 0 && (!w.foes || w.foes.includes(t.id)) && canShoot(s, u, t) && away(s, u, t) <= w.range;

  function mercy(s, src, tgt) {
    if (handsFull(src)) return;   // the universal Overwatch already holds her reaction: she keeps that watch
    const { range, personal } = R(s), held = live(src);
    if (held?.mercy) { if (!held.foes.includes(tgt.id)) held.foes.push(tgt.id); }   // one watch, one shot, everybody she has spared this turn. It replaces a shot she had prepared (spec, base kit)
    else src.status.overwatch = { label: "Mercy watch", source: SOURCE, owner: src.id, mode: "personal", foes: [tgt.id], wasted: [], mercy: true, radius: personal.radius, range, potency: personal.potency, at: [src.x, src.y], side: src.side, expiresAt: src.ownerTurns + 1 };
    H.log(s, { kind: "mercy", actor: src.id, target: tgt.id, text: `${src.name} keeps ${tgt.name} in sight and leaves the way out open.`,
      why: [`Until ${src.name}'s next turn: if ${tgt.name} attacks them from within ${range}, or steps within ${personal.radius}, the shot is fired (${personal.potency}).`, "It costs nothing to set. Firing spends the reaction, and moving gives it up.", ...(held?.tiles ? ["It takes the place of the shot they had prepared."] : [])] });
  }
  function prepare(s, a, tile, potency) {
    if (record(a)) H.log(s, { kind: "expire", actor: a.id, text: `${a.name} gives up the old watch for a new one.` });
    a.status.overwatch = { label: "Held Fire", source: SOURCE, owner: a.id, mode: "sentinel", tiles: [[...tile]], range: R(s).range, potency, at: [a.x, a.y], side: a.side, expiresAt: a.ownerTurns + 1 };
  }
  function crossed(s, mover, prev, from) {
    if (mover.defeated || H.Kaipo?.is(mover)) return;
    const on = (x, y, tile) => H.footprint({ ...mover, x, y }).some(([fx, fy]) => fx === tile[0] && fy === tile[1]);
    for (const u of Object.values(s.actors)) {
      const w = u.id !== mover.id && live(u), tile = w && w.tiles?.find((t) => on(mover.x, mover.y, t) && !on(prev[0], prev[1], t));
      if (!tile || !(u.reaction > 0) || (w.foes && !w.foes.includes(mover.id)) || !canShoot(s, u, mover, tile)) continue;
      release(s, u, mover, w, `${mover.name} stepped onto the watched tile.`, seenLate(s, u, from));
      if (mover.defeated) return;
    }
  }
  function entered(s, mover, from) {
    if (mover.defeated || H.Kaipo?.is(mover)) return;
    for (const u of Object.values(s.actors)) {
      const w = u.id !== mover.id && live(u);
      if (w && H.dist(s, from[0], from[1], u.x, u.y) > w.radius && away(s, u, mover) <= w.radius && mayRelease(s, u, mover, w)) release(s, u, mover, w, `${mover.name} came closer.`, seenLate(s, u, from));
      if (mover.defeated) return;
    }
    for (const u of Object.values(s.actors)) {
      const p = u.status?.safePassage;
      if (!p || p.until <= u.ownerTurns || p.hit.includes(mover.id) || !canShoot(s, u, mover)) continue;
      const near = p.covers.map((id) => s.actors[id]).find((m) => m && !m.defeated && m.side === u.side && H.dist(s, from[0], from[1], m.x, m.y) > p.reach && away(s, m, mover) <= p.reach);
      if (!near) continue;
      p.hit.push(mover.id);
      H.log(s, { kind: "trigger", actor: u.id, target: mover.id, ability: "safePassage", text: `${u.name} fires on ${mover.name}, who came within ${p.reach} of ${near.id === u.id ? "her" : near.name}.`, why: ["Safe Passage: one shot at each foe, and it spends no reaction."] });
      shot(s, u, mover, { ability: "safePassage", name: "Safe Passage", tier: "ultimate" }, p.potency, "Someone she had promised to see through.");
      if (mover.defeated) return;
    }
  }
  function answers(s, src, tgt, inst, potency) {
    if (!src || !tgt || !inst || !(potency > 0) || src.id === tgt.id) return false;
    for (const u of Object.values(s.actors)) { const w = record(u); if (w?.mercy && w.foes.includes(src.id) && u.side === tgt.side) w.wasted.push(src.id); }
    const w = live(tgt);
    if (!w?.foes || !(w.mercy || composed(tgt)) || !mayRelease(s, tgt, src, w)) return false;   // the mercy watch answers by itself; any other that names a foe needs Composure
    release(s, tgt, src, w, `${src.name} chose to attack.`, behindCover(s, tgt, [src.x, src.y]));
    return !!src.defeated;
  }
  function kept(s, u, w) {
    const t = w.mercy && w.foes.map((id) => s.actors[id]).find((f) => f && !w.wasted.includes(f.id) && (f.defeated ? f.escaped : away(s, u, f) > w.radius));
    if (!t) return false;
    H.log(s, { kind: "mercy", actor: u.id, target: t.id, kept: true, text: `${t.name} ${t.escaped ? "takes the way out" : "keeps their distance"}, and ${u.name} lets them go.` });
    return true;
  }
  function expire(s, a) {
    const w = record(a); if (!w || w.expiresAt > a.ownerTurns) return;
    a.status.overwatch = null;
    if (!kept(s, a, w)) H.log(s, { kind: "expire", actor: a.id, text: `${a.name}'s Overwatch expired.` });
  }
  function settle(s) {
    for (const u of Object.values(s.actors)) {
      const w = record(u); if (!w) continue;
      const gone = !!w.foes && w.foes.every((id) => !s.actors[id] || s.actors[id].defeated);
      if (stands(u, w) && !gone) continue;
      u.status.overwatch = null;
      if (gone) kept(s, u, w);
      else if (!u.defeated) H.log(s, { kind: "expire", actor: u.id, text: "Overwatch cancelled: position changed." });
    }
  }
  function passage(s, a, { covers, reach, potency }) { a.status.safePassage = { covers, reach, potency, hit: [], until: a.ownerTurns + 1 }; }
  return { HeldFire: { live, handsFull, letsGo, composed, prepare, mercy, crossed, entered, answers, expire, settle, passage } };
});
