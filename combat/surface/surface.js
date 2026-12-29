"use strict";
// Forum S1: pure reads for the surface menu. For the unit the player controls,
// answers what the menu should offer: ability entries with signifiers, Advance,
// Withdraw, Guard, End turn, and the response triple. Reads the engine's own
// answers only; applies nothing and mutates nothing it reads. Every offered
// action passes the engine's preview, so a signifier never lies.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(() => require("./surface-parts.js"));
  else root.ConceptCombatSurface = factory(() => root.ConceptCombatSurfaceParts);
})(typeof self !== "undefined" ? self : this, function (built) {
  const liveUnitAt = (s, x, y) => Object.values(s.actors).find((u) => !u.defeated && u.x === x && u.y === y) || null;
  const foesOf = (s, id) => Object.values(s.actors).filter((u) => u.id !== id && u.side !== s.actors[id].side && u.side !== "bystander" && !u.defeated);   // a bystander is never the foe (the engine's rule: ai.js, hires.js)
  const nearestFoe = (E, s, id) => foesOf(s, id)
    .sort((p, q) => E.geometry.dist(s, s.actors[id].x, s.actors[id].y, p.x, p.y) - E.geometry.dist(s, s.actors[id].x, s.actors[id].y, q.x, q.y))[0] || null;
  const accepted = (E, s, action) => { try { return E.preview(s, action).ok; } catch (_) { return false; } };

  // Where a technique aimed at the ground may go: the engine's own legal tiles, each asked through its preview, so none is refused when picked.
  // `first`: stop at one, which is all the menu needs to know.
  function aimChoices(E, s, id, ability, first = false) {
    let legal = []; const out = [];
    try { legal = E.targeting(s, id, ability).legal || []; } catch (_) { return out; }
    for (const t of legal) {
      const action = { type: "ability", actor: id, ability, target: t.at };
      if (!accepted(E, s, action)) { if (!out.length && !out.why) out.why = refusal(E, s, action); continue; }
      out.push({ at: t.at, tiles: t.tiles || [t.at], action });
      if (first) return out;
    }
    return out;
  }

  const refusal = (E, s, action) => { try { return E.preview(s, action).error || ""; } catch (_) { return ""; } };   // the engine's own words for a no
  // `ground: false` leaves out the ground check and the parts check, for a caller that only wants to know whom he could hit.
  function abilityEntries(E, s, id, { ground = true } = {}) {
    const out = [];
    for (const ability of E.availableAbilities(s, id)) {
      const entry = { id: ability.id, name: ability.m.name, apCost: ability.m.tempoCost, pfCost: ability.m.cost, signifier: null, targets: [] };
      if (!ability.affordable) { entry.signifier = "Can't pay"; out.push(entry); continue; }
      if (built().uses(ability.id)) {   // put together by the player first (surface-parts.js)
        const can = ground ? built().ready(E, s, id, ability.id) : { ok: false, why: "" };
        entry.parts = can.ok; entry.signifier = can.ok ? "Ready" : can.why ? "Not now" : "Out of range"; if (can.why) entry.why = can.why;
        out.push(entry); continue;
      }
      if (ability.m.target === "tile") {   // aimed at the ground: the large map asks where (surface-map.js)
        const spot = ground ? aimChoices(E, s, id, ability.id, true) : [];
        entry.ground = spot.length > 0; entry.signifier = entry.ground ? "Ready" : spot.why ? "Not now" : "Out of range"; if (spot.why) entry.why = spot.why;
        out.push(entry); continue;
      }
      let targeting;
      try { targeting = E.targeting(s, id, ability.id); } catch (_) { entry.signifier = "Out of range"; out.push(entry); continue; }
      if (targeting.selfCast) {
        const action = { type: "ability", actor: id, ability: ability.id, target: [s.actors[id].x, s.actors[id].y] };
        if (accepted(E, s, action)) { entry.signifier = "Ready"; entry.targets = [{ unitId: id, name: s.actors[id].name, action }]; }
        else entry.signifier = "Out of range";
        out.push(entry);
        continue;
      }
      const seen = new Set();
      for (const t of targeting.legal || []) {
        const unit = liveUnitAt(s, t.at[0], t.at[1]);
        if (!unit || seen.has(unit.id)) continue;
        const action = { type: "ability", actor: id, ability: ability.id, target: t.at };
        if (!accepted(E, s, action)) continue;
        seen.add(unit.id);
        entry.targets.push({ unitId: unit.id, name: unit.name, action });
      }
      entry.signifier = entry.targets.length ? "In range" : "Out of range";
      out.push(entry);
    }
    return out;
  }

  function gapMove(E, s, id, foe, want) {
    if (!foe) return null;
    const here = s.actors[id];
    const d0 = E.geometry.dist(s, here.x, here.y, foe.x, foe.y);
    let best = null;
    for (const option of E.moveOptions(s, id)) {
      const d1 = E.geometry.dist(s, option.to[0], option.to[1], foe.x, foe.y);
      const better = want === "near" ? d1 < d0 : d1 > d0;
      if (!better) continue;
      const action = { type: "move", actor: id, to: option.to };
      if (!accepted(E, s, action)) continue;
      if (!best || (want === "near" ? d1 < best.d : d1 > best.d)
        || (d1 === best.d && option.tempoCost < best.apCost)) best = { action, apCost: option.tempoCost, d: d1 };
    }
    // A quick step: the nearest or the farthest tile, and the small map picks an exact one. Cost shown is the move's AP (tempoCost), not tiles.
    return best ? { action: best.action, apCost: best.apCost } : null;
  }

  // A held verse, as the map's menu offers it: keep one of the written lines, or let the line go. The Rapper's first time is a redraw.
  function heldLine(E, s, id) {
    const a = s.actors[id], v = a.status?.verse;
    if (!v) return null;
    const redraw = v.freeAp && a.character === "rapper" && !a.status.wordplayUsed, options = [];
    if (!v.id) for (const x of v.choices) options.push({ label: `Keep ${E.manifest(s, id, x).name}`, note: "", action: { type: "chooseVerse", actor: id, ability: x } });
    options.push({ label: redraw ? "Draw another line" : "Discard the line", note: redraw ? "once a battle" : v.freeAp ? "half its ΦF back" : "", action: { type: "discardVerse", actor: id } });
    return { id: v.id, due: !!v.freeAp, options: options.filter((o) => accepted(E, s, o.action)) };
  }

  function menuFor(E, s, id) {
    const foe = nearestFoe(E, s, id);
    const here = s.actors[id];
    const guardAction = { type: "guard", actor: id };
    const endAction = { type: "end", actor: id };
    const terminal = s.arena.terminal && E.actionOptions(s, id, "interact").find((r) => r.act.type === "jackIn" && !r.off);
    const line = heldLine(E, s, id);
    return {
      kind: "turn",
      actor: id,
      foe: foe ? foe.id : null,
      distance: foe ? E.geometry.dist(s, here.x, here.y, foe.x, foe.y) : 0,
      line,
      abilities: abilityEntries(E, s, id).filter((a) => !line?.due || a.id === line.id),   // a Freestyle line is delivered or dropped before anything else (actions.js)
      ...(terminal ? { jackIn: { action: terminal.act, apCost: terminal.price } } : {}),
      advance: gapMove(E, s, id, foe, "near"),
      withdraw: gapMove(E, s, id, foe, "far"),
      guard: accepted(E, s, guardAction) ? { action: guardAction, apCost: E.guardAp?.(s, id) ?? s.rules.actionCosts.guard } : null,
      end: line?.due ? null : { action: endAction },
    };
  }

  function responsesFor(E, s, id) {
    const options = E.responseOptions(s);
    if (s.pending?.inst?.hornChoice) return { kind: "response", actor: id, by: s.pending.inst.name, horns: options.map((horn) => ({ horn, action: { type: "respond", actor: id, response: horn.kind } })) };   // Morton's Fork: one of two prices (FR3)
    const guard = options.some((o) => o.kind === "guard") ? { type: "respond", actor: id, response: "guard" } : null;
    const quick = options.find((o) => o.quick) || null;   // the quick Guard (SA1): half a full one, for an attack nobody announced
    const safe = options.find((o) => o.kind === "reposition" && o.safe) || null;
    return {
      kind: "response",
      actor: id,
      guard: guard && accepted(E, s, guard) ? { action: guard, ...(quick ? { quick: quick.multiplier } : {}) } : null,
      dodge: safe && accepted(E, s, { type: "respond", actor: id, response: "reposition", to: safe.to })
        ? { action: { type: "respond", actor: id, response: "reposition", to: safe.to }, to: safe.to, apCost: safe.apCost } : null,
      takeIt: { action: { type: "respond", actor: id, response: "none" } },
    };
  }

  function surfaceFor(E, s, id) {
    const d = E.decider(s);
    if (!d || d.actor !== id) return null;
    if (d.kind === "response") return responsesFor(E, s, id);
    return d.kind === "turn" ? menuFor(E, s, id) : { kind: "question", asks: d.kind, actor: id };   // a meal, an Answer, a verdict: the engine takes its answer and nothing else, so no turn is offered
  }

  return { menuFor, responsesFor, surfaceFor, abilitiesFor: abilityEntries, aimChoices };
});
